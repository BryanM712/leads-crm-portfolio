/**
 * Equipo de marketing — administración de la tabla equipo_usuarios.
 *
 * Sustituye al panel que vivía en forms.allitechgroup.com/admin-users/, que era
 * una página estática llamando a tres webhooks de n8n. La tabla ya estaba en
 * marketing-db, la misma base que usa el hub, así que no hay que mover datos:
 * solo dejar de dar el rodeo por n8n.
 *
 * n8n sigue leyendo equipo_usuarios para repartir las solicitudes. Por eso aquí
 * no se cambia la forma de la tabla: solo se escriben las mismas columnas que
 * escribía el panel anterior.
 */
const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('../middleware');

const router = express.Router();

// Las áreas son una lista cerrada: son las mismas del desplegable del panel
// anterior. Validarlas aquí evita que un área escrita a mano rompa los filtros
// de n8n, que agrupa por este campo.
const AREAS = [
  'Activaciones', 'DSI', 'Gerencia', 'IT', 'Marketing',
  'Procesamiento', 'Q&A', 'Selección', 'TH', 'Ventas',
];

/**
 * Acceso al sistema de solicitudes.
 *
 * No se usa adminOnly a propósito: el equipo de marketing debe administrar su
 * propia lista sin ver los leads. usuario_permisos_sistemas es el mecanismo que
 * el hub ya trae para alojar varios sistemas con roles independientes — hasta
 * ahora solo tenía el slug 'gestion_leads'.
 *
 * El permiso se comprueba contra la base en cada petición, nunca contra lo que
 * venga en el token: un permiso revocado deja de valer al momento, sin esperar
 * a que caduque la sesión de 12 horas.
 */
async function accesoSolicitudes(req, res, next) {
  try {
    // El rol de administrador NO vive en usuarios.rol_global: ahi casi todo el
    // mundo es 'user'. Vive en usuario_permisos_sistemas, con el slug
    // 'gestion_leads' y rol_sistema 'admin' o 'administrador' (conviven las dos
    // formas escritas). Comprobarlo contra rol_global dejaba fuera incluso a
    // los administradores del hub.
    const result = await query(
      `SELECT u.rol_global,
              (SELECT COUNT(*) FROM usuario_permisos_sistemas p
                WHERE p.usuario_id = u.id
                  AND p.sistema_slug = 'solicitudes'
                  AND p.activo = TRUE) AS tiene_permiso,
              (SELECT COUNT(*) FROM usuario_permisos_sistemas p
                WHERE p.usuario_id = u.id
                  AND p.sistema_slug = 'gestion_leads'
                  AND p.rol_sistema IN ('admin', 'administrador')
                  AND p.activo = TRUE) AS es_admin_hub
         FROM usuarios u
        WHERE u.id = $1 AND u.activo = TRUE`,
      [req.user.id]
    );

    const fila = result.rows[0];
    if (!fila) return res.status(403).json({ error: 'Usuario no encontrado o inactivo' });

    const tienePermiso = Number(fila.tiene_permiso) > 0;

    // Los administradores del hub entran aunque no tengan el permiso de
    // solicitudes. No es por comodidad: sin esta salida, un error al sembrar
    // los permisos deja la pantalla inaccesible para todos y solo se puede
    // arreglar entrando a la base a mano.
    const esAdminHub = Number(fila.es_admin_hub) > 0 || fila.rol_global === 'admin';

    if (!tienePermiso && !esAdminHub) {
      return res.status(403).json({ error: 'Sin acceso al sistema de solicitudes' });
    }

    next();
  } catch (err) {
    console.error('[EQUIPO] Error comprobando permiso:', err.message);
    res.status(500).json({ error: 'Error de servidor' });
  }
}

// Los tres campos de texto son varchar(100) en la base. Se validan aquí con ese
// mismo límite: pasarse devuelve un 400 explicando qué campo es, en vez de que
// PostgreSQL corte la petición con un error 500 que no dice nada al usuario.
const MAX_TEXTO = 100;

// Normaliza y valida lo que llega del formulario. Devuelve { datos } o { error }.
function validarEntrada(body) {
  const nombre = (body.nombre || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const area = (body.area || '').trim();

  if (!nombre) return { error: 'El nombre es obligatorio' };
  if (nombre.length > MAX_TEXTO) {
    return { error: `El nombre no puede pasar de ${MAX_TEXTO} caracteres` };
  }

  // Comprobación deliberadamente simple: solo descarta lo que no puede ser un
  // correo. Validar direcciones a fondo con una expresión regular rechaza
  // correos válidos y no aporta seguridad.
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'El correo no tiene un formato válido' };
  }

  if (email.length > MAX_TEXTO) {
    return { error: `El correo no puede pasar de ${MAX_TEXTO} caracteres` };
  }

  if (!AREAS.includes(area)) {
    return { error: `El área debe ser una de: ${AREAS.join(', ')}` };
  }

  return { datos: { nombre, email, area } };
}

// GET /api/equipo — lista completa, con los mismos filtros que el panel anterior
router.get('/', authMiddleware, accesoSolicitudes, async (req, res) => {
  try {
    const condiciones = [];
    const params = [];

    if (req.query.area) {
      params.push(req.query.area);
      condiciones.push(`area = $${params.length}`);
    }

    if (req.query.estado === 'activo' || req.query.estado === 'inactivo') {
      params.push(req.query.estado === 'activo');
      condiciones.push(`activo = $${params.length}`);
    }

    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

    const result = await query(
      `SELECT id, nombre, email, area, activo
         FROM equipo_usuarios
         ${where}
        ORDER BY activo DESC, nombre ASC`,
      params
    );

    res.json({ equipo: result.rows, areas: AREAS });
  } catch (err) {
    console.error('[EQUIPO] Error listando:', err.message);
    res.status(500).json({ error: 'Error de servidor' });
  }
});

// POST /api/equipo — alta
router.post('/', authMiddleware, accesoSolicitudes, async (req, res) => {
  const { datos, error } = validarEntrada(req.body);
  if (error) return res.status(400).json({ error });

  try {
    // La tabla no tiene índice único sobre email: la unicidad se comprueba aquí.
    // Con un solo administrador a la vez basta, pero si algún día se añade el
    // índice en la base, este control pasa a ser la primera línea y el índice
    // la garantía real.
    const existe = await query('SELECT id FROM equipo_usuarios WHERE LOWER(email) = $1', [datos.email]);
    if (existe.rows.length) {
      return res.status(409).json({ error: 'Ya hay alguien con ese correo en el equipo' });
    }

    const result = await query(
      `INSERT INTO equipo_usuarios (nombre, email, area, activo)
       VALUES ($1, $2, $3, TRUE)
       RETURNING id, nombre, email, area, activo`,
      [datos.nombre, datos.email, datos.area]
    );

    res.status(201).json({ persona: result.rows[0] });
  } catch (err) {
    console.error('[EQUIPO] Error creando:', err.message);
    res.status(500).json({ error: 'Error de servidor' });
  }
});

// PUT /api/equipo/:id — edición
router.put('/:id', authMiddleware, accesoSolicitudes, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador inválido' });

  const { datos, error } = validarEntrada(req.body);
  if (error) return res.status(400).json({ error });

  try {
    const existe = await query(
      'SELECT id FROM equipo_usuarios WHERE LOWER(email) = $1 AND id <> $2',
      [datos.email, id]
    );
    if (existe.rows.length) {
      return res.status(409).json({ error: 'Ese correo ya lo tiene otra persona del equipo' });
    }

    const result = await query(
      `UPDATE equipo_usuarios
          SET nombre = $1, email = $2, area = $3
        WHERE id = $4
        RETURNING id, nombre, email, area, activo`,
      [datos.nombre, datos.email, datos.area, id]
    );

    if (!result.rows.length) return res.status(404).json({ error: 'No existe esa persona' });

    res.json({ persona: result.rows[0] });
  } catch (err) {
    console.error('[EQUIPO] Error actualizando:', err.message);
    res.status(500).json({ error: 'Error de servidor' });
  }
});

/**
 * PATCH /api/equipo/:id/activo — alta y baja.
 *
 * No hay borrado. n8n filtra por activo = true al repartir solicitudes, así que
 * desactivar basta para sacar a alguien del reparto, y borrar la fila dejaría
 * sin nombre las solicitudes que ya tiene asignadas.
 */
router.patch('/:id/activo', authMiddleware, accesoSolicitudes, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador inválido' });

  if (typeof req.body.activo !== 'boolean') {
    return res.status(400).json({ error: 'Se espera activo: true o false' });
  }

  try {
    const result = await query(
      `UPDATE equipo_usuarios SET activo = $1 WHERE id = $2
       RETURNING id, nombre, email, area, activo`,
      [req.body.activo, id]
    );

    if (!result.rows.length) return res.status(404).json({ error: 'No existe esa persona' });

    res.json({ persona: result.rows[0] });
  } catch (err) {
    console.error('[EQUIPO] Error cambiando estado:', err.message);
    res.status(500).json({ error: 'Error de servidor' });
  }
});

module.exports = router;
