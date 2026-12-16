const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('../middleware');

const router = express.Router();

// Un asesor se marca Ausente solo si no interactúa en este tiempo. La cuenta la
// lleva el navegador con teclado/ratón, no el simple hecho de tener la pestaña
// abierta: una sesión olvidada late igual pero no atiende a nadie.
const MIN_INACTIVIDAD = 10;

// GET /api/presence/me — estado propio
router.get('/presence/me', authMiddleware, async (req, res) => {
  try {
    const r = await query('SELECT disponible, last_seen_at FROM usuarios WHERE id = $1', [req.user.id]);
    res.json(r.rows[0] || { disponible: false, last_seen_at: null });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando el estado' });
  }
});

// POST /api/presence — fijar Disponible / Ausente
router.post('/presence', authMiddleware, async (req, res) => {
  try {
    const disponible = req.body?.disponible === true;
    await query(
      'UPDATE usuarios SET disponible = $1, last_seen_at = NOW() WHERE id = $2',
      [disponible, req.user.id]
    );
    res.json({ disponible });
  } catch (err) {
    res.status(500).json({ error: 'Error cambiando el estado' });
  }
});

// POST /api/presence/heartbeat — el panel avisa que hubo interacción real
router.post('/presence/heartbeat', authMiddleware, async (req, res) => {
  try {
    await query('UPDATE usuarios SET last_seen_at = NOW() WHERE id = $1', [req.user.id]);
    const r = await query('SELECT disponible FROM usuarios WHERE id = $1', [req.user.id]);
    res.json({ disponible: r.rows[0]?.disponible === true });
  } catch (err) {
    res.status(500).json({ error: 'Error registrando actividad' });
  }
});

// GET /api/notificaciones — no leídas del usuario
router.get('/notificaciones', authMiddleware, async (req, res) => {
  try {
    const r = await query(`
      SELECT n.id, n.lead_id, n.tipo, n.mensaje, n.leida, n.created_at,
             l.full_name, l.phone
      FROM notificaciones n
      LEFT JOIN leads l ON l.id = n.lead_id
      WHERE n.usuario_id = $1 AND n.leida = FALSE
      ORDER BY n.created_at DESC
      LIMIT 30
    `, [req.user.id]);
    res.json({ notificaciones: r.rows, total: r.rowCount });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando notificaciones' });
  }
});

// POST /api/notificaciones/leer — marcar como leídas
router.post('/notificaciones/leer', authMiddleware, async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (Array.isArray(ids) && ids.length) {
      const limpios = ids.map(n => parseInt(n)).filter(Number.isInteger);
      await query('UPDATE notificaciones SET leida = TRUE WHERE usuario_id = $1 AND id = ANY($2::int[])',
        [req.user.id, limpios]);
    } else {
      await query('UPDATE notificaciones SET leida = TRUE WHERE usuario_id = $1', [req.user.id]);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Error marcando notificaciones' });
  }
});

module.exports = { router, MIN_INACTIVIDAD };
