// Bandeja de tickets de hub: /api/tickets/*.
//
// Aquí llegan todos los casos para resolver, venga de donde venga:
// - origen 'reporte': el botón "Reportar problema" del menú (public/js/reportar.js). Ese botón
//   sigue creando además la tarea en ClickUp, como antes; aquí queda la copia con su estado.
// - origen 'lip': una pregunta que Lip no pudo responder y que el líder mandó a revisión
//   (routes/lip.js, POST /api/lip/revision).
//
// Quién ve la bandeja: el menú "Tickets" (slug crm_tickets) de Usuarios y Accesos, con la misma
// regla de permisos efectivos que /api/accesos/mis-permisos. Por defecto, solo administradores.
const express = require('express');
const { authMiddleware } = require('../middleware');
const { query } = require('../db');

const ORIGENES = ['reporte', 'lip'];
const ESTADOS = ['pendiente', 'en_revision', 'resuelto'];
const MAX_DESCRIPCION = 5000;
const MAX_NOTA = 2000;
const MAX_LISTA = 500;

// Se crea al arrancar (db.js) y, por si la base no respondía en ese momento, también con el primer uso.
const SQL_TABLA = [
  `CREATE TABLE IF NOT EXISTS tickets (
    id SERIAL PRIMARY KEY,
    origen VARCHAR(20) NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    urgente BOOLEAN NOT NULL DEFAULT FALSE,
    descripcion TEXT NOT NULL,
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
    usuario_id INT,
    usuario_nombre VARCHAR(255),
    usuario_email VARCHAR(255),
    seccion VARCHAR(160),
    adjuntos INT NOT NULL DEFAULT 0,
    clickup BOOLEAN,
    nota TEXT,
    atendido_por INT,
    atendido_por_nombre VARCHAR(255),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    resuelto_en TIMESTAMPTZ
  )`,
  'CREATE INDEX IF NOT EXISTS tickets_estado_creado_idx ON tickets (estado, creado_en DESC)',
];

// Una preparación por conexión (en las pruebas cada base es otra conexión).
const preparadas = new WeakMap();
function asegurarTabla(consulta = query) {
  if (!preparadas.has(consulta)) {
    const p = (async () => { for (const sql of SQL_TABLA) await consulta(sql); })();
    p.catch(() => preparadas.delete(consulta));
    preparadas.set(consulta, p);
  }
  return preparadas.get(consulta);
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Crea un ticket y devuelve { id, creado_en }. Si falta el nombre o el correo de quien lo envía,
// se toman de usuarios. "detalle" guarda lo que sirve para diagnosticar (contexto técnico, o la
// pregunta y la respuesta de Lip).
async function crearTicket(consulta, { origen, descripcion, detalle = {}, usuario = {}, seccion = null, urgente = false, adjuntos = 0, clickup = null }) {
  if (!ORIGENES.includes(origen)) throw new Error(`origen de ticket no válido: ${origen}`);
  await asegurarTabla(consulta);
  let { nombre = null, email = null } = usuario;
  const id = Number.isInteger(Number(usuario.id)) ? Number(usuario.id) : null;
  if (id && (!nombre || !email)) {
    const u = await consulta('SELECT nombre, email FROM usuarios WHERE id = $1', [id]);
    if (u.rows[0]) { nombre = nombre || u.rows[0].nombre; email = email || u.rows[0].email; }
  }
  const r = await consulta(
    `INSERT INTO tickets (origen, descripcion, detalle, usuario_id, usuario_nombre, usuario_email, seccion, urgente, adjuntos, clickup)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10) RETURNING id, creado_en`,
    [origen, descripcion, JSON.stringify(detalle || {}), id, nombre, email, seccion, Boolean(urgente), adjuntos, clickup]
  );
  return r.rows[0];
}

// Permiso efectivo de un menú: misma regla que GET /api/accesos/mis-permisos
// (plantilla del rol + excepciones del usuario). Sin fila, no hay acceso.
async function permisoMenu(consulta, usuarioId, slug) {
  const id = parseInt(usuarioId, 10);
  if (!id) return false;
  const u = await consulta(
    `SELECT u.rol_global, p.rol_sistema AS crm_role
       FROM usuarios u
       LEFT JOIN usuario_permisos_sistemas p
              ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
      WHERE u.id = $1`,
    [id]
  );
  if (!u.rows[0]) return false;
  const { rol_global: global, crm_role: crm } = u.rows[0];
  const rol = global === 'admin' ? 'administrador'
    : (crm === 'team_leader' ? 'team_leader'
    : (crm === 'asesor' || !crm ? 'asesor' : 'administrador'));
  const excepcion = await consulta('SELECT allowed FROM usuario_overrides WHERE usuario_id = $1 AND menu_slug = $2', [id, slug]);
  if (excepcion.rows[0]) return Boolean(excepcion.rows[0].allowed);
  const plantilla = await consulta('SELECT allowed FROM role_menu_perm WHERE role_slug = $1 AND menu_slug = $2', [rol, slug]);
  return Boolean(plantilla.rows[0] && plantilla.rows[0].allowed);
}

const asincrono = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function crearRouterTickets({ consulta = query, auth = authMiddleware, log = console } = {}) {
  const router = express.Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(auth);

  const conBandeja = asincrono(async (req, res, next) => {
    if (!(await permisoMenu(consulta, req.user && req.user.id, 'crm_tickets'))) {
      return res.status(403).json({ ok: false, error: 'No tienes acceso a Tickets. Pídelo en Usuarios y Accesos.' });
    }
    return next();
  });

  // Nuevo ticket desde "Reportar problema". Cualquier usuario con sesión.
  router.post('/', asincrono(async (req, res) => {
    const b = req.body || {};
    const descripcion = texto(b.descripcion, MAX_DESCRIPCION);
    if (descripcion.length < 10) return res.status(400).json({ ok: false, error: 'Escribe qué pasó, aunque sea en una línea.' });
    const u = req.user || {};
    const detalle = {};
    // Contexto técnico que arma reportar.js; solo textos cortos y conocidos.
    for (const k of ['rol', 'grupo', 'version', 'url', 'navegador', 'ultimo_error']) {
      const v = texto(b.contexto && b.contexto[k], 600);
      if (v) detalle[k] = v;
    }
    if (u.preview_of) detalle.vista_previa_de = u.preview_admin || `admin ${u.preview_of}`;
    const adjuntos = Math.max(0, Math.min(50, parseInt(b.adjuntos, 10) || 0));
    const t = await crearTicket(consulta, {
      origen: 'reporte', descripcion, detalle, seccion: texto(b.seccion, 160) || null,
      urgente: b.urgente === true, adjuntos,
      usuario: { id: u.id, nombre: u.nombre || null, email: u.email || null },
    });
    log.log(`[tickets] nuevo #${t.id} (reporte) de ${u.id}`);
    return res.json({ ok: true, id: t.id });
  }));

  // reportar.js avisa si ClickUp lo recibió. Solo quien lo creó, y solo para sus reportes.
  router.post('/:id/clickup', asincrono(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ ok: false, error: 'Ticket no válido.' });
    await asegurarTabla(consulta);
    const r = await consulta(
      "UPDATE tickets SET clickup = $1 WHERE id = $2 AND usuario_id = $3 AND origen = 'reporte' RETURNING id",
      [req.body && req.body.enviado === true, id, parseInt(req.user && req.user.id, 10) || 0]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'Ticket no encontrado.' });
    return res.json({ ok: true });
  }));

  // Bandeja: los tickets (más nuevos primero) y cuántos hay en cada estado.
  router.get('/', conBandeja, asincrono(async (req, res) => {
    await asegurarTabla(consulta);
    const estado = ESTADOS.includes(req.query.estado) ? req.query.estado : null;
    const origen = ORIGENES.includes(req.query.origen) ? req.query.origen : null;
    const [lista, conteo] = await Promise.all([
      consulta(
        `SELECT id, origen, estado, urgente, descripcion, detalle, usuario_id, usuario_nombre, usuario_email, seccion,
                adjuntos, clickup, nota, atendido_por_nombre, creado_en, actualizado_en, resuelto_en
           FROM tickets
          WHERE ($1::text IS NULL OR estado = $1) AND ($2::text IS NULL OR origen = $2)
          ORDER BY (estado = 'resuelto'), urgente DESC, creado_en DESC
          LIMIT ${MAX_LISTA}`,
        [estado, origen]
      ),
      consulta('SELECT estado, count(*)::int AS n FROM tickets WHERE ($1::text IS NULL OR origen = $1) GROUP BY estado', [origen]),
    ]);
    const totales = Object.fromEntries(ESTADOS.map((e) => [e, 0]));
    conteo.rows.forEach((r) => { totales[r.estado] = r.n; });
    return res.json({ ok: true, tickets: lista.rows, totales });
  }));

  // Cambiar el estado o la nota de un ticket.
  router.put('/:id', conBandeja, asincrono(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    if (!id) return res.status(400).json({ ok: false, error: 'Ticket no válido.' });
    if (b.estado !== undefined && !ESTADOS.includes(b.estado)) return res.status(400).json({ ok: false, error: 'Estado no válido.' });
    if (b.nota !== undefined && typeof b.nota !== 'string') return res.status(400).json({ ok: false, error: 'Nota no válida.' });
    await asegurarTabla(consulta);
    const u = req.user || {};
    const r = await consulta(
      `UPDATE tickets SET
          estado = COALESCE($2, estado),
          nota = CASE WHEN $3::boolean THEN NULLIF($4, '') ELSE nota END,
          atendido_por = $5, atendido_por_nombre = $6, actualizado_en = now(),
          resuelto_en = CASE WHEN COALESCE($2, estado) = 'resuelto' THEN COALESCE(resuelto_en, now()) ELSE NULL END
        WHERE id = $1
        RETURNING id, estado, nota, atendido_por_nombre, actualizado_en, resuelto_en`,
      [id, b.estado || null, b.nota !== undefined, texto(b.nota, MAX_NOTA), parseInt(u.id, 10) || null, u.nombre || null]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'Ticket no encontrado.' });
    return res.json({ ok: true, ticket: r.rows[0] });
  }));

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    log.error(`[tickets] ${req.method} ${req.originalUrl}: ${err && (err.stack || err.message)}`);
    res.status(500).json({ ok: false, error: 'No se pudo completar. Intenta de nuevo.' });
  });
  return router;
}

const router = crearRouterTickets();
module.exports = router;
Object.assign(module.exports, { crearRouterTickets, crearTicket, asegurarTabla, permisoMenu, SQL_TABLA, ESTADOS, ORIGENES });
