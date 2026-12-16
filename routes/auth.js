const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { JWT_SECRET } = require('../middleware');

const router = express.Router();

// Cache en memoria de los OTP de administrador (el envio lo hace n8n/Office365)
const adminOtpStore = {};
// Intentos fallidos de codigo de recuperacion, por correo
const resetIntentos = {};

const OTP_TTL_MS = 10 * 60 * 1000;
const RESET_TTL_MS = 15 * 60 * 1000;
const MAX_INTENTOS = 5;
const PASSWORD_MIN = 8;

// ---------------------------------------------------------------------------
// Helpers de seguridad
// ---------------------------------------------------------------------------

// Los codigos se generaban con Math.random(), que no es criptografico: su
// estado interno se puede reconstruir observando salidas, y entonces el
// siguiente codigo deja de ser una incognita. crypto.randomInt usa el CSPRNG
// del sistema.
function generarCodigo() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

// Comparacion en tiempo constante: con === el tiempo de respuesta delata
// cuantos digitos iniciales acerto quien lo intenta.
function codigoCoincide(recibido, esperado) {
  const a = Buffer.from(String(recibido == null ? '' : recibido));
  const b = Buffer.from(String(esperado == null ? '' : esperado));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// El rol se recalcula siempre contra la base de datos. Nunca se deduce del
// endpoint que se este usando ni se acepta el que venga en la peticion.
async function resolverRol(user) {
  const permRes = await query(
    'SELECT rol_sistema FROM usuario_permisos_sistemas WHERE usuario_id = $1 AND sistema_slug = $2 AND activo = true LIMIT 1',
    [user.id, 'gestion_leads']
  );
  if (permRes.rowCount > 0) return permRes.rows[0].rol_sistema;
  return user.rol_global === 'admin' ? 'administrador' : 'asesor';
}

function esAdmin(user, rol) {
  return user.rol_global === 'admin' || user.rol_global === 'administrador'
      || rol === 'administrador' || rol === 'admin';
}

function firmarToken(user, rol) {
  return jwt.sign(
    {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      rol: rol,
      rol_global: user.rol_global,
      lead_rep: user.lead_rep || null,
      prioridad_cola: user.prioridad_cola || 'Prioridad 1'
    },
    JWT_SECRET,
    { expiresIn: '12h', algorithm: 'HS256' }
  );
}

function datosPublicos(user, rol) {
  return {
    id: user.id,
    nombre: user.nombre,
    email: user.email,
    rol: rol,
    rol_global: user.rol_global,
    lead_rep: user.lead_rep || null,
    prioridad_cola: user.prioridad_cola || 'Prioridad 1',
    foto_url: user.foto_url || null,
    foto_thumb_url: user.foto_thumb_url || null,
    mkt_dashboard_secciones: user.mkt_dashboard_secciones || ['marketing', 'teamSales', 'metas', 'fastgem', 'fastgemLeads', 'ringCentral', 'email'],
    mkt_dashboard_filtros: user.mkt_dashboard_filtros || {}
  };
}

async function enviarPorWebhook(payload) {
  if (!process.env.N8N_WEBHOOK_URL) return;
  try {
    await fetch(process.env.N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (webhookErr) {
    console.error('[WEBHOOK] Error enviando código:', webhookErr.message);
  }
}

// Los OTP caducados se quedaban en memoria para siempre. Se barren de vez en
// cuando para que el store no crezca sin limite.
function limpiarCaducados() {
  const ahora = Date.now();
  for (const [k, v] of Object.entries(adminOtpStore)) {
    if (v.expiresAt < ahora) delete adminOtpStore[k];
  }
  for (const [k, v] of Object.entries(resetIntentos)) {
    if (v.hasta < ahora) delete resetIntentos[k];
  }
}

async function emitirOtpAdmin(user, emailClean) {
  limpiarCaducados();
  const otp = generarCodigo();
  adminOtpStore[emailClean] = { code: otp, expiresAt: Date.now() + OTP_TTL_MS, intentos: 0 };
  await enviarPorWebhook({ email: emailClean, otp, tipo: 'admin_otp', nombre: user.nombre });
}

// ---------------------------------------------------------------------------
// POST /api/auth/login - Asesores, Team Leaders y Admins
// ---------------------------------------------------------------------------
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Ingresa correo corporativo y contraseña' });
    }

    const emailClean = email.toLowerCase().trim();

    // 1. Fetch user from PostgreSQL
    const userRes = await query(
      'SELECT * FROM usuarios WHERE LOWER(email) = $1 AND activo = true LIMIT 1',
      [emailClean]
    );

    // Mismo mensaje para "no existe", "inactivo" y "contrasena incorrecta":
    // distinguirlos permitia comprobar desde fuera que correos estan dados de
    // alta en la empresa.
    const credencialesInvalidas = { error: 'Credenciales incorrectas' };
    if (userRes.rowCount === 0) {
      return res.status(401).json(credencialesInvalidas);
    }

    const user = userRes.rows[0];

    // 2. Verify password
    if (!user.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json(credencialesInvalidas);
    }

    // 3. Rol del sistema 'gestion_leads'
    const rol = await resolverRol(user);

    // Si el usuario es admin, requerir OTP como segunda capa (salvo bypass_otp)
    if (esAdmin(user, rol) && !user.bypass_otp) {
      await emitirOtpAdmin(user, emailClean);
      return res.json({ status: 'otp_required', email: emailClean, message: 'Código de verificación enviado a tu correo.' });
    }

    // Determine redirect path based on role
    //
    // Faltaba el caso del administrador: solo se contemplaba team_leader, asi
    // que cualquier otro rol -incluido el de administrador- acababa en la vista
    // de asesor y no habia forma de llegar al panel desde el login.
    let redirect = '/leads-user';
    if (esAdmin(user, rol)) redirect = '/leads-admin';
    else if (rol === 'team_leader') redirect = '/leads-group';

    res.json({ token: firmarToken(user, rol), user: datosPublicos(user, rol), redirect });
  } catch (err) {
    console.error('[AUTH ERROR]', err);
    res.status(500).json({ error: 'Error procesando inicio de sesión' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/request-otp (acceso de administrador por codigo)
// ---------------------------------------------------------------------------
router.post('/request-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email requerido' });

    const emailClean = email.toLowerCase().trim();

    // Respuesta identica exista o no la cuenta: el 403 anterior confirmaba
    // desde fuera que correos estan registrados y activos.
    const respuesta = {
      status: 'ok',
      message: 'Si el correo corresponde a un administrador, recibirás un código de 6 dígitos.'
    };

    const userRes = await query('SELECT * FROM usuarios WHERE LOWER(email) = $1 AND activo = true LIMIT 1', [emailClean]);
    if (userRes.rowCount === 0) return res.json(respuesta);

    const user = userRes.rows[0];
    const rol = await resolverRol(user);

    // El OTP es la segunda capa del acceso de administrador. Emitirlo para
    // cualquier usuario activo permitia que un asesor pidiera un codigo a su
    // propio correo y lo canjeara por un token de administrador.
    if (!esAdmin(user, rol)) {
      console.warn(`[SECURITY] OTP de admin solicitado por cuenta sin ese rol: ${emailClean}`);
      return res.json(respuesta);
    }

    await emitirOtpAdmin(user, emailClean);
    res.json(respuesta);
  } catch (err) {
    res.status(500).json({ error: 'Error generando OTP' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/verify-otp
// ---------------------------------------------------------------------------
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    const emailClean = (email || '').toLowerCase().trim();
    const generico = { error: 'Código de verificación incorrecto o expirado' };

    const record = adminOtpStore[emailClean];
    if (!record) return res.status(401).json(generico);

    if (Date.now() > record.expiresAt) {
      delete adminOtpStore[emailClean];
      return res.status(401).json(generico);
    }

    // Un codigo de 6 digitos se agota por fuerza bruta si se permiten intentos
    // ilimitados dentro de su ventana de 10 minutos.
    record.intentos += 1;
    if (record.intentos > MAX_INTENTOS) {
      delete adminOtpStore[emailClean];
      return res.status(429).json({ error: 'Demasiados intentos. Solicita un código nuevo.' });
    }

    if (!codigoCoincide(String(otp || '').trim(), record.code)) {
      return res.status(401).json(generico);
    }

    delete adminOtpStore[emailClean];

    const userRes = await query('SELECT * FROM usuarios WHERE LOWER(email) = $1 AND activo = true LIMIT 1', [emailClean]);
    if (userRes.rowCount === 0) return res.status(401).json(generico);

    const user = userRes.rows[0];
    const rol = await resolverRol(user);

    // El token salia siempre con rol 'administrador' fijo, sin mirar quien era
    // el usuario. Ahora se firma el rol real y se corta si no es admin.
    if (!esAdmin(user, rol)) {
      console.warn(`[SECURITY] verify-otp de cuenta sin rol admin: ${emailClean}`);
      return res.status(403).json({ error: 'Acceso reservado únicamente a Administradores' });
    }

    res.json({ token: firmarToken(user, rol), user: datosPublicos(user, rol), redirect: '/leads-admin' });
  } catch (err) {
    res.status(500).json({ error: 'Error verificando OTP' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/request-password-reset (Olvide mi contrasena)
// ---------------------------------------------------------------------------
router.post('/request-password-reset', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Ingresa tu correo corporativo' });

    const emailClean = email.toLowerCase().trim();
    const userRes = await query('SELECT id, nombre FROM usuarios WHERE LOWER(email) = $1 AND activo = true', [emailClean]);

    if (userRes.rowCount === 0) {
      // Return ok to prevent user enumeration
      return res.json({ status: 'ok', message: 'Si el correo está registrado, recibirás un código de recuperación.' });
    }

    const code = generarCodigo();
    const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();

    await query(
      'INSERT INTO password_resets (email, code, expires_at) VALUES ($1, $2, $3)',
      [emailClean, code, expiresAt]
    );

    delete resetIntentos[emailClean];
    await enviarPorWebhook({ email: emailClean, otp: code, tipo: 'password_reset', nombre: userRes.rows[0].nombre });

    res.json({
      status: 'ok',
      message: 'Hemos enviado un código de 6 dígitos a tu correo corporativo para restablecer tu contraseña.'
    });
  } catch (err) {
    res.status(500).json({ error: 'Error procesando la solicitud' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/confirm-password-reset
// ---------------------------------------------------------------------------
router.post('/confirm-password-reset', async (req, res) => {
  try {
    const { email, code, new_password } = req.body;
    if (!email || !code || !new_password) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios' });
    }
    if (String(new_password).length < PASSWORD_MIN) {
      return res.status(400).json({ error: `La nueva contraseña debe tener al menos ${PASSWORD_MIN} caracteres` });
    }

    const emailClean = email.toLowerCase().trim();
    const invalido = { error: 'Código de recuperación inválido o ya utilizado' };

    // Contador de intentos por correo: el codigo son 6 digitos y antes se podia
    // probar tantas veces como aguantara el rate limit general.
    limpiarCaducados();
    const intento = resetIntentos[emailClean] || { n: 0, hasta: Date.now() + RESET_TTL_MS };
    if (intento.n >= MAX_INTENTOS) {
      return res.status(429).json({ error: 'Demasiados intentos. Solicita un código nuevo.' });
    }

    // Se busca por correo y la comparacion del codigo se hace en tiempo
    // constante, en vez de dejar que el motor filtre por code.
    const resetRes = await query(
      'SELECT * FROM password_resets WHERE LOWER(email) = $1 AND used = false ORDER BY created_at DESC LIMIT 1',
      [emailClean]
    );

    const registrarFallo = () => {
      intento.n += 1;
      resetIntentos[emailClean] = intento;
    };

    if (resetRes.rowCount === 0) {
      registrarFallo();
      return res.status(400).json(invalido);
    }

    const reset = resetRes.rows[0];
    if (!codigoCoincide(String(code).trim(), reset.code)) {
      registrarFallo();
      return res.status(400).json(invalido);
    }

    if (new Date() > new Date(reset.expires_at)) {
      return res.status(400).json({ error: 'El código de recuperación ha expirado' });
    }

    // Update password
    const hash = await bcrypt.hash(new_password, 10);
    const userRes = await query('SELECT id FROM usuarios WHERE LOWER(email) = $1', [emailClean]);
    if (userRes.rowCount > 0) {
      await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [hash, userRes.rows[0].id]);
    }

    // Mark reset code as used
    await query('UPDATE password_resets SET used = true WHERE email = $1 AND code = $2', [emailClean, reset.code]);
    delete resetIntentos[emailClean];

    res.json({ status: 'ok', message: '¡Contraseña actualizada exitosamente! Ya puedes iniciar sesión.' });
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar la contraseña' });
  }
});

// ---------------------------------------------------------------------------
// Preview User (impersonar temporalmente para probar cambios)
// ---------------------------------------------------------------------------
//
// Flujo: el admin pide un token para ver la app como X (otro usuario o un rol
// generico). El JWT nuevo lleva los datos del usuario simulado, con dos claims
// extra que marcan que es un preview y recuerdan quien lo abrio:
//   preview_of        -> id del admin original (para poder regresar)
//   preview_admin     -> nombre del admin (para pintar el banner)
// Al salir, se regenera el token del admin a partir del claim preview_of.
//
// Reglas de seguridad: solo lo abre un admin con token valido. No se puede
// anidar previews (si el token ya tiene preview_of, se niega). El rol que
// recibe el token nuevo se resuelve del lado del servidor contra la base,
// nunca se acepta el que llegue en el body.
const { authMiddleware, adminOnly, tieneRolAdmin } = require('../middleware');

function firmarTokenPreview(target, rolTarget, admin) {
  return jwt.sign(
    {
      id: target.id,
      nombre: target.nombre,
      email: target.email,
      rol: rolTarget,
      rol_global: target.rol_global,
      lead_rep: target.lead_rep || null,
      prioridad_cola: target.prioridad_cola || 'Prioridad 1',
      preview_of: admin.id,
      preview_admin: admin.nombre
    },
    JWT_SECRET,
    { expiresIn: '2h', algorithm: 'HS256' }
  );
}

function datosPreview(target, rolTarget, admin) {
  return {
    ...datosPublicos(target, rolTarget),
    preview_of: admin.id,
    preview_admin: admin.nombre
  };
}

router.post('/preview-as', authMiddleware, adminOnly, async (req, res) => {
  try {
    if (req.user.preview_of) {
      return res.status(400).json({ error: 'Ya estas en un preview. Sal antes de iniciar otro.' });
    }

    const { userId, rol } = req.body || {};
    if (!userId && !rol) {
      return res.status(400).json({ error: 'Indica userId o rol para el preview.' });
    }

    let target;
    if (userId) {
      const r = await query('SELECT * FROM usuarios WHERE id = $1 AND activo = true LIMIT 1', [parseInt(userId)]);
      if (r.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado o inactivo' });
      target = r.rows[0];
    } else {
      // Busca el primer usuario activo con el rol pedido, para que el preview
      // vea datos reales en lugar de un usuario sintetico sin leads asignados.
      // Si el rol pedido es administrador, se rechaza: previsualizar como admin
      // seria indistinguible de la sesion normal y no aporta nada.
      const rolLimpio = String(rol).toLowerCase();
      if (!['asesor', 'team_leader'].includes(rolLimpio)) {
        return res.status(400).json({ error: 'Rol valido: asesor o team_leader' });
      }
      const sistema = 'gestion_leads';
      const r = await query(
        `SELECT u.* FROM usuarios u
         JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id
         WHERE u.activo = true AND p.sistema_slug = $1 AND LOWER(p.rol_sistema) = $2
         ORDER BY u.id ASC LIMIT 1`,
        [sistema, rolLimpio]
      );
      if (r.rowCount === 0) return res.status(404).json({ error: `No hay usuarios activos con rol ${rolLimpio}` });
      target = r.rows[0];
    }

    const rolTarget = await resolverRol(target);

    // Guardamos trazabilidad minima para que exista registro de quien
    // suplanto a quien, por si algo se modifica durante el preview.
    try {
      await query(
        `INSERT INTO audit_events(actor_id, action, target_id, details, created_at)
         VALUES ($1, 'preview_start', $2, $3, NOW())`,
        [req.user.id, target.id, JSON.stringify({ rol: rolTarget })]
      );
    } catch (_) { /* la tabla puede no existir en entornos legacy; no bloquea */ }

    const admin = { id: req.user.id, nombre: req.user.nombre };
    const redirect = tieneRolAdmin({ rol: rolTarget }) ? '/leads-admin'
                   : rolTarget === 'team_leader' ? '/leads-group' : '/leads-user';

    res.json({
      token: firmarTokenPreview(target, rolTarget, admin),
      user: datosPreview(target, rolTarget, admin),
      redirect
    });
  } catch (err) {
    console.error('[preview-as]', err);
    res.status(500).json({ error: 'Error iniciando preview' });
  }
});

router.post('/exit-preview', authMiddleware, async (req, res) => {
  try {
    const adminId = req.user.preview_of;
    if (!adminId) {
      return res.status(400).json({ error: 'La sesion actual no es un preview.' });
    }

    const r = await query('SELECT * FROM usuarios WHERE id = $1 AND activo = true LIMIT 1', [adminId]);
    if (r.rowCount === 0) {
      return res.status(401).json({ error: 'La cuenta original ya no esta activa. Inicia sesion de nuevo.' });
    }

    const admin = r.rows[0];
    const rol = await resolverRol(admin);
    if (!esAdmin(admin, rol)) {
      return res.status(403).json({ error: 'La cuenta original ya no es administrador.' });
    }

    try {
      await query(
        `INSERT INTO audit_events(actor_id, action, target_id, details, created_at)
         VALUES ($1, 'preview_exit', $2, $3, NOW())`,
        [admin.id, req.user.id, JSON.stringify({ rol_preview: req.user.rol })]
      );
    } catch (_) { /* idem */ }

    res.json({ token: firmarToken(admin, rol), user: datosPublicos(admin, rol), redirect: '/leads-admin' });
  } catch (err) {
    console.error('[exit-preview]', err);
    res.status(500).json({ error: 'Error saliendo del preview' });
  }
});

module.exports = router;
