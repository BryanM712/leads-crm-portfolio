const express = require('express');
const jwt = require('jsonwebtoken');
const { query } = require('../db');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;

let cachedData = null;
let lastCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 60 segundos de caché en memoria

/**
 * GET /api/leads-meta/data
 * Devuelve todos los registros estructurados de Leads de Meta en PostgreSQL
 * para alimentar de forma interactiva el Dashboard Leads Meta (estilo Fastgem).
 */
router.get('/data', async (req, res) => {
  try {
    let user = null;
    const authHeader = req.headers['authorization'];
    const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;
    if (token && JWT_SECRET) {
      try {
        user = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
      } catch (e) {
        // Token expirado o no verificado: permitir lectura pública del tablero
      }
    }

    const isTeamLeader = user && user.rol === 'team_leader';
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();

    // Si no es team leader específico y el caché sigue vigente, devolver caché
    if (!forceRefresh && !isTeamLeader && cachedData && (now - lastCacheTime < CACHE_TTL_MS)) {
      return res.json({ ok: true, ...cachedData, cached: true });
    }

    let filterClause = '';
    const params = [];

    if (isTeamLeader && user && user.lead_rep) {
      const parenMatch = user.lead_rep.match(/\(([^)]+)\)/);
      const grupoMatch = user.lead_rep.match(/GRUPO\s+\w+/i);
      const tag = parenMatch ? parenMatch[1].trim() : (grupoMatch ? grupoMatch[0].trim() : null);
      if (tag) {
        params.push(user.lead_rep, `%${tag}%`);
        filterClause = `WHERE (u.lead_rep = $1 OR u.lead_rep ILIKE $2 OR l.assigned_to = ${parseInt(user.id, 10)})`;
      } else {
        params.push(user.lead_rep);
        filterClause = `WHERE (u.lead_rep = $1 OR l.assigned_to = ${parseInt(user.id, 10)})`;
      }
    }

    const sql = `
      SELECT
        l.id,
        TO_CHAR(COALESCE(l.lead_date, (l.fecha_meta || ' ' || COALESCE(l.hora_meta, '00:00:00'))::timestamp, l.created_at) AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') as d,
        TO_CHAR(COALESCE(l.lead_date, (l.fecha_meta || ' ' || COALESCE(l.hora_meta, '00:00:00'))::timestamp, l.created_at) AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota', 'HH24:00') as hr,
        EXTRACT(ISODOW FROM COALESCE(l.lead_date, (l.fecha_meta || ' ' || COALESCE(l.hora_meta, '00:00:00'))::timestamp, l.created_at) AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota')::int as dow,
        COALESCE(NULLIF(TRIM(l.cuenta), ''), 'Sin cuenta') as cta,
        COALESCE(NULLIF(TRIM(l.campaign), ''), 'Sin campaña') as cmp,
        COALESCE(NULLIF(TRIM(l.city), ''), 'Sin ciudad') as ci,
        COALESCE(l.attempt_status, 'sin_llamar') as st,
        COALESCE(l.numero_intento, 'sin_intento') as intnt,
        COALESCE(l.estado, 'pendiente') as est,
        COALESCE(l.resultado, 'sin_resultado') as res,
        COALESCE(l.sale_amount, 0)::float as amt,
        COALESCE(u.nombre, 'Sin asignar') as rep,
        u.foto_url as pic,
        COALESCE(NULLIF(TRIM(u.lead_rep), ''), 'Sin grupo') as grp,
        COALESCE(NULLIF(TRIM(u.ubicacion), ''), 'No asignada') as loc
      FROM public.leads l
      LEFT JOIN public.usuarios u ON l.assigned_to = u.id
      ${filterClause}
      ORDER BY d DESC NULLS LAST, l.id DESC;
    `;

    const result = await query(sql, params);
    const rows = result.rows;

    const payload = {
      ok: true,
      total: rows.length,
      records: rows,
      generatedAt: new Date().toISOString()
    };

    if (!isTeamLeader) {
      cachedData = payload;
      lastCacheTime = now;
    }

    res.json(payload);
  } catch (err) {
    console.error('[leads-meta/data] Error obteniendo datos:', err);
    res.status(500).json({ ok: false, error: 'Error al consultar datos de Leads Meta' });
  }
});

module.exports = router;
