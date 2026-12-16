const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../db');
const { JWT_SECRET, authMiddleware, adminOnly } = require('../middleware');
const { listarCuentas, invalidateCache } = require('../cuenta_lookup');
const { processEtlUpload, analyzeEtlData, refreshCatalogoOpciones, listEtlHistory, undoEtlUpload } = require('../etl_processor');

function resolveActorName(req) {
  try {
    const authHeader = req.headers && req.headers['authorization'];
    if (authHeader) {
      const token = authHeader.split(' ')[1];
      if (token && JWT_SECRET) {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        if (decoded && (decoded.nombre || decoded.name || decoded.email)) {
          return String(decoded.nombre || decoded.name || decoded.email).trim();
        }
      }
    }
  } catch (_) {}
  if (req.body && req.body.uploadedBy) return String(req.body.uploadedBy).trim();
  return 'Administrador';
}

function invalidateAllEtlCaches() {
  try { invalidateCache(); } catch (_) {}
  try { analyticsCache.clear(); } catch (_) {}
  try { dayHourCache.clear(); } catch (_) {}
  cachedFg = null;
  lastFgTime = 0;
  cachedFl = null;
  lastFlTime = 0;
  cachedRc = null;
  lastRcTime = 0;
}

const analyticsCache = new Map();

let _aliasVigenciaReady = false;
async function ensureAliasVigenciaTable() {
    if (_aliasVigenciaReady) return;
    await pool.query(`
        CREATE TABLE IF NOT EXISTS analisis_marketing.etl_alias_vigencia (
            id SERIAL PRIMARY KEY,
            mapeo_id INTEGER NOT NULL REFERENCES analisis_marketing.etl_mapeo_cuentas(id) ON DELETE CASCADE,
            fuente VARCHAR(30) NOT NULL,
            alias TEXT NOT NULL,
            desde DATE,
            hasta DATE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_etl_alias_vig_lookup
          ON analisis_marketing.etl_alias_vigencia (fuente, LOWER(TRIM(alias)), desde, hasta);
        CREATE INDEX IF NOT EXISTS idx_etl_alias_vig_mapeo
          ON analisis_marketing.etl_alias_vigencia (mapeo_id);
    `);
    _aliasVigenciaReady = true;
}

// Extrae la hora local (Miami / EST) normalizada para RingCentral across las 3 épocas:
// - Hasta 2026-09-29: Call Start Time venía en UTC y extra_data->>'Hora' ya tenía el ajuste -5h correcto.
// - Desde 2026-09-30 en adelante: Call Start Time ya viene en hora local Miami/EST, mientras que entre
//   2026-09-30 y 2026-11-25 extra_data->>'Hora' aplicó un doble -5h erróneo.
function rcLocalHourSql(alias = 'r') {
    return `
      CASE
        WHEN ${alias}.fecha >= DATE '2026-09-30'
             AND ${alias}.extra_data->>'Call Start Time' ~* '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}\\s+[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?\\s*(AM|PM)$' THEN
          EXTRACT(HOUR FROM to_timestamp(${alias}.extra_data->>'Call Start Time', 'MM/DD/YYYY HH12:MI:SS AM'))::int
        WHEN ${alias}.fecha >= DATE '2026-09-30'
             AND ${alias}.extra_data->>'Call Start Time' ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}\\s+[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$' THEN
          EXTRACT(HOUR FROM to_timestamp(${alias}.extra_data->>'Call Start Time', 'MM/DD/YYYY HH24:MI:SS'))::int
        WHEN ${alias}.fecha >= DATE '2026-09-30'
             AND ${alias}.extra_data->>'Call Start Time' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T\\s]+[0-9]{1,2}:[0-9]{2}' THEN
          EXTRACT(HOUR FROM to_timestamp(SUBSTRING(${alias}.extra_data->>'Call Start Time' FROM 1 FOR 19), 'YYYY-MM-DD HH24:MI:SS'))::int
        ELSE
          COALESCE(NULLIF(regexp_replace(${alias}.extra_data->>'Hora', '[^0-9]', '', 'g'), '')::int, EXTRACT(HOUR FROM ${alias}.hora)::int, 12)
      END
    `;
}

function buildMappingCtes() {
    return `
      MapGoogle AS (
        SELECT sub.cuenta, sub.campana,
               LOWER(TRIM(sub.alias)) AS alias_clean,
               COALESCE(v.desde, DATE '1900-01-01') AS desde,
               COALESCE(v.hasta, DATE '2999-12-31') AS hasta
        FROM (
          SELECT id, cuenta, campana, jsonb_array_elements_text(alias_google_ads) AS alias
          FROM analisis_marketing.etl_mapeo_cuentas
          WHERE alias_google_ads IS NOT NULL AND jsonb_array_length(alias_google_ads) > 0
        ) sub
        LEFT JOIN analisis_marketing.etl_alias_vigencia v
          ON v.mapeo_id = sub.id AND v.fuente = 'google' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
      ),
      MapFastgem AS (
        SELECT sub.cuenta, sub.campana,
               LOWER(TRIM(sub.alias)) AS alias_clean,
               COALESCE(v.desde, DATE '1900-01-01') AS desde,
               COALESCE(v.hasta, DATE '2999-12-31') AS hasta
        FROM (
          SELECT id, cuenta, campana, jsonb_array_elements_text(alias_fastgem) AS alias
          FROM analisis_marketing.etl_mapeo_cuentas
          WHERE alias_fastgem IS NOT NULL AND jsonb_array_length(alias_fastgem) > 0
        ) sub
        LEFT JOIN analisis_marketing.etl_alias_vigencia v
          ON v.mapeo_id = sub.id AND v.fuente = 'fastgem' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
      ),
      MapRing AS (
        SELECT sub.cuenta, sub.campana,
               LOWER(TRIM(sub.alias)) AS alias_clean,
               COALESCE(v.desde, DATE '1900-01-01') AS desde,
               COALESCE(v.hasta, DATE '2999-12-31') AS hasta
        FROM (
          SELECT id, cuenta, campana, jsonb_array_elements_text(alias_ring_central) AS alias
          FROM analisis_marketing.etl_mapeo_cuentas
          WHERE alias_ring_central IS NOT NULL AND jsonb_array_length(alias_ring_central) > 0
        ) sub
        LEFT JOIN analisis_marketing.etl_alias_vigencia v
          ON v.mapeo_id = sub.id AND v.fuente = 'ringcentral' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
      ),
      MapMeta AS (
        SELECT sub.cuenta, sub.campana,
               LOWER(TRIM(sub.alias)) AS alias_clean,
               sub.prio,
               COALESCE(v.desde, DATE '1900-01-01') AS desde,
               COALESCE(v.hasta, DATE '2999-12-31') AS hasta
        FROM (
          SELECT id, cuenta, campana, jsonb_array_elements_text(alias_meta) AS alias, 1 AS prio
          FROM analisis_marketing.etl_mapeo_cuentas
          WHERE alias_meta IS NOT NULL AND jsonb_array_length(alias_meta) > 0
          UNION ALL
          SELECT id, cuenta, campana, jsonb_array_elements_text(alias_google_ads) AS alias, 2 AS prio
          FROM analisis_marketing.etl_mapeo_cuentas
          WHERE alias_google_ads IS NOT NULL AND jsonb_array_length(alias_google_ads) > 0
        ) sub
        LEFT JOIN analisis_marketing.etl_alias_vigencia v
          ON v.mapeo_id = sub.id AND v.fuente = 'google' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
      ),
      MapUserFastgem AS (
        SELECT a.usuario_id, u.nombre AS user_name, u.lead_rep AS default_lead_rep,
               LOWER(TRIM(a.alias)) AS alias_clean,
               COALESCE(a.desde, DATE '1900-01-01') AS desde,
               COALESCE(a.hasta, DATE '2999-12-31') AS hasta
        FROM public.etl_asesor_alias a
        JOIN public.usuarios u ON u.id = a.usuario_id
        WHERE a.fuente = 'fastgem' AND a.usuario_id IS NOT NULL
      ),
      MapUserRing AS (
        SELECT a.usuario_id, u.nombre AS user_name, u.lead_rep AS default_lead_rep,
               LOWER(TRIM(a.alias)) AS alias_clean,
               COALESCE(a.desde, DATE '1900-01-01') AS desde,
               COALESCE(a.hasta, DATE '2999-12-31') AS hasta
        FROM public.etl_asesor_alias a
        JOIN public.usuarios u ON u.id = a.usuario_id
        WHERE a.fuente = 'ringcentral' AND a.usuario_id IS NOT NULL
      ),
      MapUserLeadRep AS (
        SELECT v.usuario_id, TRIM(v.lead_rep) AS lead_rep,
               COALESCE(v.desde, DATE '1900-01-01') AS desde,
               COALESCE(v.hasta, DATE '2999-12-31') AS hasta
        FROM public.etl_usuario_leadrep_vigencia v
        WHERE v.lead_rep IS NOT NULL AND TRIM(v.lead_rep) <> ''
      )
    `;
}

// GET /api/etl/analytics
router.get('/analytics', async (req, res) => {
  try {
    await ensureAliasVigenciaTable();
    const { account, group = 'day', refresh } = req.query;
    // Default range to last 120 days if omitted to prevent scanning multi-year tables
    const todayIso = new Date().toISOString().slice(0, 10);
    const defaultFrom = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
    const from = req.query.from || defaultFrom;
    const to = req.query.to || todayIso;
    
    // Validate temporal grouping to prevent SQL injection
    const validGroups = { 'day': 'day', 'week': 'week', 'month': 'month', 'quarter': 'quarter', 'year': 'year' };
    const timeGroup = validGroups[group] || 'day';

    const cacheKey = `${timeGroup}|${from}|${to}|${account || ''}`;
    const cached = analyticsCache.get(cacheKey);
    if (refresh !== '1' && cached && (Date.now() - cached.ts < 600000)) {
      return res.json(cached.payload);
    }

    // Build the giant CTE to unify all data sources with the ETL Mapping Dictionary
    let query = `
      WITH 
      -- 1. Unnest Mappings with date ranges (SCD Type 2)
      ${buildMappingCtes()},
      
      -- 2. Extract and Map Google Ads (Llamadas telefónicas proceden de Google Ads)
      AdsData AS (
        SELECT DISTINCT ON (g.id)
          g.fecha AS fecha_agrupacion,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          g.costo,
          g.clics,
          g.impresiones,
          COALESCE(NULLIF(regexp_replace(g.extra_data->>'Llamadas telefónicas', '[^0-9]', '', 'g'), '')::int, 0) AS llamadas
        FROM analisis_marketing.google_ads g
        LEFT JOIN MapGoogle m ON m.alias_clean = COALESCE(
          NULLIF(LOWER(TRIM(g.campana)), ''),
          LOWER(TRIM(COALESCE(g.extra_data->>'Campaña', '')))
        ) AND g.fecha BETWEEN m.desde AND m.hasta
        WHERE g.fecha BETWEEN $2 AND $3
        ORDER BY g.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC
      ),
      
      -- 3. Extract and Map Fastgem (Regla Looker: Install Date no vacío, Cant. Productos, excluye OTRO)
      FastgemData AS (
        SELECT DISTINCT ON (f.id)
          f.fecha AS fecha_agrupacion,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          CASE
            WHEN NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Productos', ''), '[^0-9]', '', 'g'), '') IS NOT NULL
              THEN regexp_replace(f.extra_data->>'Cant. Productos', '[^0-9]', '', 'g')::int
            WHEN UPPER(COALESCE(f.extra_data->>'Provider', '')) = 'AT&T WIRELESS'
                 AND COALESCE(f.extra_data->>'Package', '') ~ '^[0-9]+'
              THEN COALESCE(NULLIF(regexp_replace(LEFT(f.extra_data->>'Package', 2), '[^0-9]', '', 'g'), '')::int, 1)
            ELSE 1
          END AS venta,
          f.revenue AS revenue,
          CASE WHEN uf.usuario_id IS NOT NULL THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), 'OTRO') ELSE 'OTRO' END AS lead_rep,
          COALESCE(uf.user_name, 'OTRO') AS fg_rep
        FROM analisis_marketing.fastgem f
        LEFT JOIN MapFastgem m ON m.alias_clean = COALESCE(
          NULLIF(LOWER(TRIM(f.campana)), ''),
          NULLIF(LOWER(TRIM(COALESCE(f.extra_data->>'Campaign', ''))), ''),
          LOWER(TRIM(COALESCE(f.campana_cruda, '')))
        ) AND f.fecha BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
          AND f.fecha::date BETWEEN uf.desde AND uf.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
          AND f.fecha::date BETWEEN lr.desde AND lr.hasta
        WHERE f.fecha BETWEEN $2 AND $3
          AND COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
          AND COALESCE(TRIM(f.cuenta), '') NOT IN ('OTRO', 'Desconocida', 'Unknown', '')
          AND f.cliente_id ~ '^[0-9]+$'
        ORDER BY f.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
      ),
      
      -- 3b. Extract and Map Meta Ads (inversión y clics; Resultados son LEADS, NO llamadas)
      MetaData AS (
        SELECT DISTINCT ON (mt.id)
          mt.fecha AS fecha_agrupacion,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          mt.costo,
          mt.clics,
          mt.impresiones,
          mt.resultados
        FROM analisis_marketing.meta_ads mt
        LEFT JOIN MapMeta m ON m.alias_clean = LOWER(TRIM(mt.campaign))
          AND mt.fecha BETWEEN m.desde AND m.hasta
        WHERE mt.fecha BETWEEN $2 AND $3
        ORDER BY mt.id, m.prio ASC, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC
      ),

      -- 4. Extract and Map RingCentral
      -- Dos vistas en paralelo, ambas pasan a Consolidado como UNION ALL:
      --   • SESIÓN: una fila por Session Id. Da el volumen (llamada_rc) y el %
      --     contestación a nivel de campaña — una transferencia sigue siendo UNA
      --     llamada (como Looker).
      --   • TRAMO: una fila por cada registro crudo del CSV. Da la carga de
      --     trabajo del asesor (cada tramo cuenta para quien lo atendió).
      -- Perdida de sesión = sesión Inbound que NO tuvo ningún tramo Answered o
      -- Connected. Así el KPI de perdidas deja de depender de Google Ads.
      RingBase AS (
        SELECT DISTINCT ON (r.id)
          r.id,
          r.fecha,
          r.hora,
          COALESCE(NULLIF(r.extra_data->>'Session Id', ''), r.id::text) AS session_key,
          r.extra_data->>'Result' AS result,
          r.extra_data->>'Call Direction' AS direction,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          CASE WHEN COALESCE(ur1.usuario_id, ur2.usuario_id) IS NOT NULL
               THEN COALESCE(lr.lead_rep, NULLIF(TRIM(COALESCE(ur1.default_lead_rep, ur2.default_lead_rep)), ''), 'OTRO')
               ELSE 'OTRO'
          END AS lead_rep,
          COALESCE(ur1.user_name, ur2.user_name, 'OTRO') AS rep
        FROM analisis_marketing.ring_central r
        LEFT JOIN MapRing m ON m.alias_clean = LOWER(TRIM(r.extra_data->>'Queue'))
          AND r.fecha BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserRing ur1 ON ur1.alias_clean = LOWER(TRIM(r.nombre))
          AND r.fecha::date BETWEEN ur1.desde AND ur1.hasta
        LEFT JOIN MapUserRing ur2 ON ur1.usuario_id IS NULL
          AND ur2.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(r.asesor), ''), r.extra_data->>'Rep')))
          AND r.fecha::date BETWEEN ur2.desde AND ur2.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = COALESCE(ur1.usuario_id, ur2.usuario_id)
          AND r.fecha::date BETWEEN lr.desde AND lr.hasta
        WHERE r.fecha BETWEEN $2 AND $3
          AND (r.extra_data->>'Queue') IS NOT NULL AND (r.extra_data->>'Queue') != ''
          AND COALESCE(NULLIF(TRIM(r.extra_data->>'Call Direction'), ''), 'Inbound') IN ('Inbound', 'Ring out')
        ORDER BY r.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (COALESCE(ur1.hasta, ur2.hasta) - COALESCE(ur1.desde, ur2.desde)) ASC,
                 COALESCE(ur1.desde, ur2.desde) DESC,
                 (lr.hasta - lr.desde) ASC, lr.desde DESC
      ),
      RingSessionAgg AS (
        SELECT
          session_key,
          MIN(fecha) AS fecha_sesion,
          BOOL_OR(result IN ('Answered', 'Connected')) AS any_answered
        FROM RingBase
        GROUP BY session_key
      ),
      RingSessionFirst AS (
        SELECT DISTINCT ON (session_key)
          session_key, cuenta, campana, rep, lead_rep
        FROM RingBase
        ORDER BY session_key, hora ASC NULLS LAST, id ASC
      ),
      RingData AS (
        -- Modo SESIÓN: una fila por llamada única (atribución a la 1ª cola)
        SELECT
          agg.fecha_sesion AS fecha_agrupacion,
          rsf.cuenta,
          rsf.campana,
          1 AS llamada_rc,
          CASE WHEN agg.any_answered THEN 1 ELSE 0 END AS llamada_contestada,
          CASE WHEN agg.any_answered THEN 0 ELSE 1 END AS llamada_perdida,
          0 AS tramo_total,
          0 AS tramo_answered,
          0 AS tramo_missed,
          rsf.rep,
          rsf.lead_rep
        FROM RingSessionFirst rsf
        JOIN RingSessionAgg agg USING (session_key)
        UNION ALL
        -- Modo TRAMO: cada fila del CSV para los KPIs del asesor/grupo
        SELECT
          fecha AS fecha_agrupacion,
          cuenta,
          campana,
          0 AS llamada_rc,
          0 AS llamada_contestada,
          0 AS llamada_perdida,
          1 AS tramo_total,
          CASE WHEN result IN ('Answered', 'Connected') THEN 1 ELSE 0 END AS tramo_answered,
          CASE WHEN result IN ('Missed', 'VM/Missed') THEN 1 ELSE 0 END AS tramo_missed,
          rep,
          lead_rep
        FROM RingBase
      ),
      
      -- 5. Consolidate ALL
      Consolidado AS (
        SELECT fecha_agrupacion, cuenta, campana,
               costo AS total_costo, clics AS total_clics, impresiones AS total_impresiones,
               0 AS total_ventas, llamadas AS total_llamadas,
               0 AS total_llamadas_rc, 0 AS contestadas, 0 AS perdidas,
               0 AS tramo_total, 0 AS tramo_answered, 0 AS tramo_missed,
               0 AS total_costo_meta, 0 AS total_clics_meta, 0 AS total_impr_meta, 0 AS total_leads_meta,
               NULL::text AS rep, NULL::text AS lead_rep, NULL::text AS fg_rep
        FROM AdsData
        UNION ALL
        SELECT fecha_agrupacion, cuenta, campana,
               0, 0, 0,
               venta, 0,
               0, 0, 0,
               0, 0, 0,
               0, 0, 0, 0,
               NULL::text, lead_rep, fg_rep
        FROM FastgemData
        UNION ALL
        SELECT fecha_agrupacion, cuenta, campana,
               0, 0, 0,
               0, 0,
               llamada_rc, llamada_contestada, llamada_perdida,
               tramo_total, tramo_answered, tramo_missed,
               0, 0, 0, 0,
               rep, lead_rep, rep
        FROM RingData
        UNION ALL
        SELECT fecha_agrupacion, cuenta, campana,
               0, 0, 0,
               0, 0,
               0, 0, 0,
               0, 0, 0,
               costo, clics, impresiones, resultados,
               NULL::text, NULL::text, NULL::text
        FROM MetaData
      )

      -- 6. Final Aggregation
      SELECT
        DATE_TRUNC($1, fecha_agrupacion)::DATE AS periodo,
        cuenta,
        campana,
        SUM(total_costo) AS costo_google,
        SUM(total_ventas) AS ventas_fastgem,
        SUM(total_llamadas) AS llamadas_google,
        SUM(total_llamadas_rc) AS llamadas_rc,
        SUM(contestadas) AS llamadas_contestadas_rc,
        SUM(perdidas) AS llamadas_perdidas_rc,
        SUM(tramo_total) AS llamadas_tramos_rc,
        SUM(tramo_answered) AS llamadas_tramos_answered_rc,
        SUM(tramo_missed) AS llamadas_tramos_missed_rc,
        COUNT(DISTINCT rep) AS reps_activos,
        SUM(total_clics) AS clics_google,
        SUM(total_impresiones) AS impresiones_google,
        SUM(total_costo_meta) AS costo_meta,
        SUM(total_clics_meta) AS clics_meta,
        SUM(total_impr_meta) AS impresiones_meta,
        SUM(total_leads_meta) AS leads_meta,
        (SUM(total_costo) + SUM(total_costo_meta)) AS costo_total,
        array_agg(DISTINCT lead_rep) FILTER (WHERE lead_rep IS NOT NULL) AS lead_reps,
        array_agg(DISTINCT fg_rep) FILTER (WHERE fg_rep IS NOT NULL) AS fg_reps
      FROM Consolidado
      WHERE 1=1
    `;
    
    const params = [timeGroup, from, to];
    
    if (account && account !== 'Todas') {
        params.push(account);
        query += ` AND cuenta = $${params.length}`;
    }
    
    query += ` GROUP BY periodo, cuenta, campana ORDER BY periodo ASC, cuenta ASC, campana ASC;`;

    const result = await pool.query(query, params);
    const payload = {
        success: true,
        lastUpdated: new Date().toISOString(),
        data: result.rows
    };
    analyticsCache.set(cacheKey, { ts: Date.now(), payload });
    res.json(payload);

  } catch (error) {
    console.error("Error fetching analytics:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/etl/report-data-error - Notifica al encargado por Telegram cuando el frontend detecta fallo/atraso de datos
router.post('/report-data-error', async (req, res) => {
  try {
    const { section = 'Marketing', error = 'Error desconocido', maxDate = 'N/A', user = 'Usuario HUB', url = '' } = req.body || {};
    const msg = `📌 [Gestión Team Marketing | Alerta de Datos HUB]\n⚠️ Sección: ${section}\n• Problema: ${error}\n• Última fecha visible: ${maxDate}\n• Reportado por: ${user}\n• Fecha: ${new Date().toISOString()}${url ? `\n• URL: ${url}` : ''}`;
    console.error('[HUB DATA ALERT]', msg);

    let telegramSent = false;
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = (process.env.TELEGRAM_ADMIN_CHAT_ID || process.env.ALLOWED_USER_IDS || '9248387070').split(',')[0].trim();
    if (botToken && chatId) {
      try {
        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: msg })
        });
        telegramSent = tgRes.ok;
      } catch (tgErr) {
        console.warn('[HUB DATA ALERT] Telegram send error:', tgErr.message);
      }
    }
    res.json({ ok: true, logged: true, telegramSent });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// GET /api/etl/day-hour - Matrix data grouped by DOW (0-6) and Hour (0-23)
const dayHourCache = new Map();
router.get('/day-hour', async (req, res) => {
  try {
    await ensureAliasVigenciaTable();
    const { from, to, prevFrom, prevTo, refresh } = req.query;
    if (!from || !to) {
      return res.status(400).json({ success: false, error: 'Parámetros from y to requeridos' });
    }

    const cacheKey = `${from}|${to}|${prevFrom || ''}|${prevTo || ''}`;
    if (!refresh && dayHourCache.has(cacheKey)) {
      const cached = dayHourCache.get(cacheKey);
      if (Date.now() - cached.ts < 5 * 60 * 1000) {
        return res.json(cached.payload);
      }
    }

    const hasPrev = !!(prevFrom && prevTo);
    const query = `
      WITH 
      ${buildMappingCtes()},
      AdsData AS (
        SELECT DISTINCT ON (g.id)
          g.fecha,
          EXTRACT(DOW FROM g.fecha)::int AS dow,
          COALESCE(g.hora, 12)::int AS hora,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          NULL::text AS lead_rep,
          NULL::text AS rep,
          g.costo,
          g.clics,
          g.impresiones,
          0 AS ventas,
          COALESCE(NULLIF(regexp_replace(g.extra_data->>'Llamadas telefónicas', '[^0-9]', '', 'g'), '')::int, 0) AS llamadas_google,
          0 AS llamadas_rc,
          0 AS contestadas
        FROM analisis_marketing.google_ads g
        LEFT JOIN MapGoogle m ON m.alias_clean = COALESCE(
          NULLIF(LOWER(TRIM(g.campana)), ''),
          LOWER(TRIM(COALESCE(g.extra_data->>'Campaña', '')))
        ) AND g.fecha BETWEEN m.desde AND m.hasta
        WHERE ((g.fecha BETWEEN $1 AND $2) ${hasPrev ? `OR (g.fecha BETWEEN $3 AND $4)` : ''})
        ORDER BY g.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC
      ),
      FastgemData AS (
        SELECT DISTINCT ON (f.id)
          f.fecha,
          EXTRACT(DOW FROM f.fecha)::int AS dow,
          CASE 
            WHEN f.extra_data->>'Modified Date' ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4} [0-9]{1,2}:[0-9]{2} (AM|PM)$' THEN
              EXTRACT(HOUR FROM to_timestamp(f.extra_data->>'Modified Date', 'MM/DD/YYYY HH12:MI AM'))::int
            WHEN f.extra_data->>'Modified Date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{1,2}:[0-9]{2}:[0-9]{2}$' THEN
              EXTRACT(HOUR FROM to_timestamp(f.extra_data->>'Modified Date', 'YYYY-MM-DD HH24:MI:SS'))::int
            ELSE 12
          END AS hora,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          CASE WHEN uf.usuario_id IS NOT NULL THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), 'OTRO') ELSE 'OTRO' END AS lead_rep,
          COALESCE(uf.user_name, 'OTRO') AS rep,
          0 AS costo,
          0 AS clics,
          0 AS impresiones,
          CASE
            WHEN NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Productos', ''), '[^0-9]', '', 'g'), '') IS NOT NULL
              THEN regexp_replace(f.extra_data->>'Cant. Productos', '[^0-9]', '', 'g')::int
            WHEN UPPER(COALESCE(f.extra_data->>'Provider', '')) = 'AT&T WIRELESS'
                 AND COALESCE(f.extra_data->>'Package', '') ~ '^[0-9]+'
              THEN COALESCE(NULLIF(regexp_replace(LEFT(f.extra_data->>'Package', 2), '[^0-9]', '', 'g'), '')::int, 1)
            ELSE 1
          END AS ventas,
          0 AS llamadas_google,
          0 AS llamadas_rc,
          0 AS contestadas
        FROM analisis_marketing.fastgem f
        LEFT JOIN MapFastgem m ON m.alias_clean = COALESCE(
          NULLIF(LOWER(TRIM(f.campana)), ''),
          NULLIF(LOWER(TRIM(COALESCE(f.extra_data->>'Campaign', ''))), ''),
          LOWER(TRIM(COALESCE(f.campana_cruda, '')))
        ) AND f.fecha BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
          AND f.fecha::date BETWEEN uf.desde AND uf.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
          AND f.fecha::date BETWEEN lr.desde AND lr.hasta
        WHERE COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
          AND COALESCE(TRIM(f.cuenta), '') NOT IN ('OTRO', 'Desconocida', 'Unknown', '')
          AND f.cliente_id ~ '^[0-9]+$'
          AND ((f.fecha BETWEEN $1 AND $2) ${hasPrev ? `OR (f.fecha BETWEEN $3 AND $4)` : ''})
        ORDER BY f.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
      ),
      RingData AS (
        SELECT DISTINCT ON (r.id)
          r.fecha,
          EXTRACT(DOW FROM r.fecha)::int AS dow,
          ${rcLocalHourSql('r')} AS hora,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS campana,
          CASE WHEN COALESCE(ur1.usuario_id, ur2.usuario_id) IS NOT NULL
               THEN COALESCE(lr.lead_rep, NULLIF(TRIM(COALESCE(ur1.default_lead_rep, ur2.default_lead_rep)), ''), 'OTRO')
               ELSE 'OTRO'
          END AS lead_rep,
          COALESCE(ur1.user_name, ur2.user_name, 'OTRO') AS rep,
          0 AS costo,
          0 AS clics,
          0 AS impresiones,
          0 AS ventas,
          0 AS llamadas_google,
          1 AS llamadas_rc,
          CASE WHEN r.extra_data->>'Result' IN ('Answered', 'Connected') THEN 1 ELSE 0 END AS contestadas
        FROM analisis_marketing.ring_central r
        LEFT JOIN MapRing m ON m.alias_clean = LOWER(TRIM(r.extra_data->>'Queue'))
          AND r.fecha BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserRing ur1 ON ur1.alias_clean = LOWER(TRIM(r.nombre))
          AND r.fecha::date BETWEEN ur1.desde AND ur1.hasta
        LEFT JOIN MapUserRing ur2 ON ur1.usuario_id IS NULL
          AND ur2.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(r.asesor), ''), r.extra_data->>'Rep')))
          AND r.fecha::date BETWEEN ur2.desde AND ur2.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = COALESCE(ur1.usuario_id, ur2.usuario_id)
          AND r.fecha::date BETWEEN lr.desde AND lr.hasta
        WHERE (r.extra_data->>'Queue') IS NOT NULL AND (r.extra_data->>'Queue') != ''
          AND COALESCE(NULLIF(TRIM(r.extra_data->>'Call Direction'), ''), 'Inbound') IN ('Inbound', 'Ring out')
          AND ((r.fecha BETWEEN $1 AND $2) ${hasPrev ? `OR (r.fecha BETWEEN $3 AND $4)` : ''})
        ORDER BY r.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (COALESCE(ur1.hasta, ur2.hasta) - COALESCE(ur1.desde, ur2.desde)) ASC,
                 COALESCE(ur1.desde, ur2.desde) DESC,
                 (lr.hasta - lr.desde) ASC, lr.desde DESC
      ),
      Consolidado AS (
        SELECT * FROM AdsData
        UNION ALL
        SELECT * FROM FastgemData
        UNION ALL
        SELECT * FROM RingData
      )
      SELECT 
        CASE WHEN fecha BETWEEN $1 AND $2 THEN 'current' ELSE 'previous' END AS period,
        dow,
        LEAST(23, GREATEST(0, COALESCE(hora, 12))) AS hora,
        cuenta,
        campana,
        SUM(costo) AS costo,
        SUM(clics) AS clics,
        SUM(impresiones) AS impresiones,
        SUM(ventas) AS ventas,
        SUM(llamadas_google) AS llamadas_google,
        SUM(llamadas_rc) AS llamadas_rc,
        CASE WHEN SUM(llamadas_google) > 0 THEN SUM(llamadas_google) ELSE SUM(llamadas_rc) END AS llamadas,
        SUM(contestadas) AS contestadas,
        GREATEST(0, (CASE WHEN SUM(llamadas_rc) > 0 THEN SUM(llamadas_rc) ELSE SUM(llamadas_google) END) - SUM(contestadas)) AS perdidas,
        array_agg(DISTINCT lead_rep) FILTER (WHERE lead_rep IS NOT NULL) AS lead_reps,
        array_agg(DISTINCT rep) FILTER (WHERE rep IS NOT NULL) AS reps
      FROM Consolidado
      GROUP BY 1, 2, 3, 4, 5
      ORDER BY 1, 2, 3;
    `;

    const params = hasPrev ? [from, to, prevFrom, prevTo] : [from, to];
    const result = await pool.query(query, params);

    const current = [];
    const previous = [];
    for (const r of result.rows) {
      if (r.period === 'current') current.push(r);
      else previous.push(r);
    }

    const payload = {
      success: true,
      data: {
        current,
        previous
      }
    };
    dayHourCache.set(cacheKey, { ts: Date.now(), payload });
    res.json(payload);
  } catch (error) {
    console.error("Error fetching day-hour analytics:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/etl/analyze - Pre-flight validation, cleaning & summary without writing to DB
router.post('/analyze', async (req, res) => {
  try {
    const { platform, filename, csvText, xlsxBase64, customColumnMap, records } = req.body;
    if (!platform) {
      return res.status(400).json({ success: false, error: 'Debe especificar la plataforma origen' });
    }
    if (!csvText && !xlsxBase64 && (!records || !Array.isArray(records) || records.length === 0)) {
      return res.status(400).json({ success: false, error: 'No se recibieron datos para analizar (archivo o texto requerido)' });
    }

    const analysis = await analyzeEtlData({
      platform,
      filename,
      csvText,
      xlsxBase64,
      customColumnMap,
      records,
      pool
    });

    res.json(analysis);
  } catch (error) {
    console.error('Error in /api/etl/analyze:', error);
    res.status(400).json({ success: false, error: error.message || 'Error analizando datos ETL' });
  }
});

// POST /api/etl/upload
router.post('/upload', async (req, res) => {
  try {
    const { platform, filename, csvText, xlsxBase64, customColumnMap, records } = req.body;
    if (!platform) {
      return res.status(400).json({ success: false, error: 'Debe especificar la plataforma origen' });
    }
    if (!csvText && !xlsxBase64 && (!records || !Array.isArray(records) || records.length === 0)) {
      return res.status(400).json({ success: false, error: 'No se recibieron datos para procesar (csvText, xlsxBase64 o records requerido)' });
    }

    const uploadedBy = resolveActorName(req);
    const result = await processEtlUpload({
      platform,
      filename,
      csvText,
      xlsxBase64,
      customColumnMap,
      records,
      uploadedBy,
      pool
    });

    analyticsCache.clear();
    dayHourCache.clear();
    cachedFg = null;
    cachedRc = null;
    cachedFl = null;

    res.json(result);
  } catch (error) {
    console.error('Error in /api/etl/upload:', error);
    res.status(500).json({ success: false, error: error.message || 'Error procesando archivo ETL' });
  }
});

// GET /api/etl/history - Últimas 30 versiones / 30 días de cargas ETL
router.get('/history', async (req, res) => {
  try {
    const history = await listEtlHistory(pool, req.query.limit || 30);
    res.json({ success: true, history });
  } catch (error) {
    console.error('Error in /api/etl/history:', error);
    res.status(500).json({ success: false, error: error.message || 'Error consultando historial ETL' });
  }
});

// POST /api/etl/undo/:id - Revertir una carga ETL (Ctrl + Z)
router.post('/undo/:id', async (req, res) => {
  try {
    const historyId = parseInt(req.params.id, 10);
    if (isNaN(historyId)) return res.status(400).json({ success: false, error: 'ID de historial inválido' });
    const undoneBy = resolveActorName(req);
    const result = await undoEtlUpload(historyId, pool, undoneBy);
    analyticsCache.clear();
    dayHourCache.clear();
    cachedFg = null;
    cachedRc = null;
    cachedFl = null;
    res.json(result);
  } catch (error) {
    console.error('Error in /api/etl/undo:', error);
    res.status(400).json({ success: false, error: error.message || 'Error revirtiendo carga ETL' });
  }
});



// GET /api/etl/options
router.get('/options', async (req, res) => {
    try {
        const lr = await pool.query("SELECT DISTINCT extra_data->>'Lead Rep' AS name FROM analisis_marketing.fastgem WHERE extra_data->>'Lead Rep' IS NOT NULL AND extra_data->>'Lead Rep' != '' ORDER BY 1");
        const rp = await pool.query("SELECT DISTINCT extra_data->>'Rep' AS name FROM analisis_marketing.fastgem WHERE extra_data->>'Rep' IS NOT NULL AND extra_data->>'Rep' != '' ORDER BY 1");
        const fg = await pool.query('SELECT DISTINCT campana AS name FROM analisis_marketing.fastgem WHERE campana IS NOT NULL ORDER BY 1');
        const rc = await pool.query("SELECT DISTINCT extra_data->>'Queue' AS name FROM analisis_marketing.ring_central WHERE extra_data->>'Queue' IS NOT NULL AND extra_data->>'Queue' != '' ORDER BY 1");
        const ga = await pool.query('SELECT DISTINCT campana AS name FROM analisis_marketing.google_ads WHERE campana IS NOT NULL ORDER BY 1');
        
        res.json({
            success: true,
            data: {
                fastgem: fg.rows.map(r => r.name),
                ring_central: rc.rows.map(r => r.name),
                google_ads: ga.rows.map(r => r.name),
                lead_reps: lr.rows.map(r => r.name),
                reps: rp.rows.map(r => r.name)
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// GET /api/etl/mapping
router.get('/mapping', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM analisis_marketing.etl_mapeo_cuentas ORDER BY id ASC');
        res.json({ success: true, data: result.rows });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// POST /api/etl/mapping
router.post('/mapping', async (req, res) => {
    try {
        const { mappings } = req.body;
        if (!Array.isArray(mappings)) {
            return res.status(400).json({ success: false, error: "Formato inválido" });
        }

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            await client.query('TRUNCATE TABLE analisis_marketing.etl_mapeo_cuentas RESTART IDENTITY');
            
            for (const m of mappings) {
                if (!m.cuenta && !m.campana) continue;
                const team = m.team_a_cargo || (m.marketing_cali ? 'Marketing Cali' : 'Otro');
                await client.query(
                    'INSERT INTO analisis_marketing.etl_mapeo_cuentas (cuenta, campana, alias_fastgem, alias_ring_central, alias_google_ads, marketing_cali, logo_url, dirigido_a, team_a_cargo, numero_campana) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
                    [
                        m.cuenta || '',
                        m.campana || '',
                        JSON.stringify(m.alias_fastgem || []),
                        JSON.stringify(m.alias_ring_central || []),
                        JSON.stringify(m.alias_google_ads || []),
                        team === 'Marketing Cali',
                        m.logo_url || null,
                        m.dirigido_a || null,
                        team,
                        m.numero_campana || null
                    ]
                );
            }
            
            await client.query('COMMIT');
            invalidateAllEtlCaches();
            res.json({ success: true, message: "Diccionario guardado con éxito" });
        } catch(e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }

    } catch (error) {
        console.error("Error saving mapping:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// GET /api/etl/options/cruce — Opciones dinámicas desde tabla catálogo resumida (<10ms, sin caché obsoleto)
router.get('/options/cruce', async (req, res) => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS analisis_marketing.etl_catalogo_opciones (
                tipo VARCHAR(50) NOT NULL,
                valor TEXT NOT NULL,
                updated_at TIMESTAMPTZ DEFAULT NOW(),
                PRIMARY KEY (tipo, valor)
            )
        `);
        let catRes = await pool.query(`
            SELECT tipo, valor FROM analisis_marketing.etl_catalogo_opciones
            WHERE tipo <> 'ringcentral_from_number'
            ORDER BY valor ASC
        `);
        if (catRes.rows.length === 0 || !catRes.rows.some(r => r.tipo === 'ringcentral_to_number') || !catRes.rows.some(r => r.tipo === 'ringcentral_queue_number') || !catRes.rows.some(r => r.tipo === 'google_ads_adgroup') || !catRes.rows.some(r => r.tipo === 'meta_ads_ad_name')) {
            await refreshCatalogoOpciones(pool, ['ringcentral_to_number', 'ringcentral_queue_number', 'google_ads_adgroup', 'meta_ads_ad_name']);
            catRes = await pool.query(`
                SELECT tipo, valor FROM analisis_marketing.etl_catalogo_opciones
                WHERE tipo <> 'ringcentral_from_number'
                ORDER BY valor ASC
            `);
        }

        const byTipo = {
            ubicacion: [],
            fastgem_campaign: [],
            ringcentral_queue: [],
            ringcentral_to_number: [],
            ringcentral_to_name: [],
            ringcentral_queue_number: [],
            google_ads_campaign: [],
            google_ads_adgroup: [],
            meta_ads_ad_name: []
        };
        catRes.rows.forEach(r => {
            if (byTipo[r.tipo]) byTipo[r.tipo].push(r.valor);
        });
        const ringcentral_queue_numbers = {};
        byTipo.ringcentral_queue_number.forEach(v => {
            const sep = v.indexOf('|||');
            if (sep > 0) ringcentral_queue_numbers[v.slice(0, sep)] = v.slice(sep + 3);
        });

        const defaultUbicaciones = ['Cali', 'Salvador', 'Peru', 'Venezuela', 'España', 'GBS', 'OCR'];
        const ubicaciones = Array.from(new Set([...defaultUbicaciones, ...byTipo.ubicacion])).sort((a, b) => a.localeCompare(b, 'es'));
        const fastgem_campaigns = byTipo.fastgem_campaign;
        const ringcentral_queues = byTipo.ringcentral_queue;
        const ringcentral_to_numbers = byTipo.ringcentral_to_number;
        const ringcentral_from_numbers = byTipo.ringcentral_to_number;
        const ringcentral_to_names = byTipo.ringcentral_to_name;
        const google_ads_campaigns = byTipo.google_ads_campaign;
        const google_ads_adgroups = byTipo.google_ads_adgroup;
        const meta_ads_ad_names = byTipo.meta_ads_ad_name;

        // 7. Dirigido A options
        const defaultDirigido = ['Cali', 'Salvador', 'Peru', 'Venezuela'];
        const rDir = await pool.query(`
            SELECT DISTINCT TRIM(dirigido_a) as val
            FROM analisis_marketing.etl_mapeo_cuentas
            WHERE dirigido_a IS NOT NULL AND TRIM(dirigido_a) <> ''
        `);
        const dirSet = new Set(defaultDirigido);
        rDir.rows.forEach(r => { if (r.val) dirSet.add(r.val); });
        const dirigido_a_options = Array.from(dirSet);

        // 8. Teams a cargo options
        await ensureCuentasTeamColumn();
        const defaultTeams = ['Marketing Cali'];
        const rTeams = await pool.query(`
            SELECT DISTINCT TRIM(val) AS val FROM (
                SELECT team_a_cargo AS val FROM analisis_marketing.etl_cuentas
                UNION ALL
                SELECT team_a_cargo AS val FROM analisis_marketing.etl_mapeo_cuentas
            ) t
            WHERE val IS NOT NULL AND TRIM(val) <> '' AND TRIM(val) <> 'Otro'
        `);
        const teamSet = new Set(defaultTeams);
        rTeams.rows.forEach(r => { if (r.val) teamSet.add(r.val); });
        const teams_a_cargo = Array.from(teamSet);

        // 8b. Plataformas options
        await pool.query(`ALTER TABLE analisis_marketing.etl_mapeo_cuentas ADD COLUMN IF NOT EXISTS plataforma VARCHAR(100)`);
        const defaultPlats = ['Google Ads', 'Meta Ads', 'Clic Send'];
        const rPlats = await pool.query(`
            SELECT DISTINCT TRIM(plataforma) as val
            FROM analisis_marketing.etl_mapeo_cuentas
            WHERE plataforma IS NOT NULL AND TRIM(plataforma) <> '' AND TRIM(plataforma) <> 'Otro'
        `);
        const platSet = new Set(defaultPlats);
        rPlats.rows.forEach(r => { if (r.val) platSet.add(r.val); });
        const plataformas = Array.from(platSet);

        // 9. Cuentas
        const rCuentas = await pool.query(`
            SELECT id, nombre, logo_url FROM analisis_marketing.etl_cuentas ORDER BY nombre ASC
        `);

        res.json({
            success: true,
            options: {
                ubicaciones,
                fastgem_campaigns,
                ringcentral_queues,
                ringcentral_queue_numbers,
                ringcentral_to_numbers,
                ringcentral_from_numbers,
                ringcentral_to_names,
                google_ads_campaigns,
                google_ads_adgroups,
                meta_ads_ad_names,
                dirigido_a_options,
                teams_a_cargo,
                plataformas,
                cuentas: rCuentas.rows
            }
        });
    } catch (err) {
        console.error('[OPTIONS CRUCE ERROR]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/etl/options/cruce/search — Búsqueda paginada directa en catálogo resumido (ideal para 126k+ números)
router.get('/options/cruce/search', async (req, res) => {
    try {
        const { tipo = 'ringcentral_to_number', q = '', limit = 5, offset = 0 } = req.query;
        const lim = Math.min(50, Math.max(1, parseInt(limit, 10) || 5));
        const off = Math.max(0, parseInt(offset, 10) || 0);
        const search = String(q || '').trim();
        const params = [tipo];
        let where = 'WHERE tipo = $1';
        if (search) {
            params.push(`%${search}%`);
            let rawDigits = search.replace(/\D/g, '');
            if (rawDigits.length >= 11 && rawDigits.startsWith('1')) rawDigits = rawDigits.slice(1);
            if ((tipo === 'ringcentral_to_number' || tipo === 'ringcentral_from_number') && rawDigits.length >= 2) {
                params.push(`%${rawDigits}%`);
                where += ` AND (valor ILIKE $2 OR regexp_replace(valor, '[^0-9]', '', 'g') LIKE $3)`;
            } else {
                where += ` AND valor ILIKE $2`;
            }
        }
        const [rowsRes, cntRes] = await Promise.all([
            pool.query(`SELECT valor FROM analisis_marketing.etl_catalogo_opciones ${where} ORDER BY valor ASC LIMIT ${lim} OFFSET ${off}`, params),
            pool.query(`SELECT COUNT(*)::int AS total FROM analisis_marketing.etl_catalogo_opciones ${where}`, params)
        ]);
        res.json({ success: true, items: rowsRes.rows.map(r => r.valor), total: cntRes.rows[0]?.total || 0 });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

let _cuentasTeamReady = false;
async function ensureCuentasTeamColumn() {
    if (_cuentasTeamReady) return;
    await pool.query(`ALTER TABLE analisis_marketing.etl_cuentas ADD COLUMN IF NOT EXISTS team_a_cargo VARCHAR(100)`);
    await pool.query(`
        UPDATE analisis_marketing.etl_cuentas c
        SET team_a_cargo = COALESCE(sub.team_pref, sub.team_any)
        FROM (
            SELECT LOWER(cuenta) AS cuenta_lc,
                   MAX(NULLIF(TRIM(team_a_cargo), '')) FILTER (WHERE TRIM(team_a_cargo) <> 'Otro') AS team_pref,
                   MAX(NULLIF(TRIM(team_a_cargo), '')) AS team_any
            FROM analisis_marketing.etl_mapeo_cuentas
            GROUP BY LOWER(cuenta)
        ) sub
        WHERE LOWER(c.nombre) = sub.cuenta_lc
          AND c.team_a_cargo IS NULL
          AND COALESCE(sub.team_pref, sub.team_any) IS NOT NULL
    `);
    _cuentasTeamReady = true;
}

// GET /api/etl/accounts — Lista de cuentas comerciales con conteo de campañas
router.get('/accounts', async (req, res) => {
    try {
        await ensureCuentasTeamColumn();
        const result = await pool.query(`
            SELECT c.id, c.nombre, c.logo_url,
                   COALESCE(NULLIF(TRIM(c.team_a_cargo), ''), 'Otro') AS team_a_cargo,
                   COUNT(m.id)::int AS total_campanas
            FROM analisis_marketing.etl_cuentas c
            LEFT JOIN analisis_marketing.etl_mapeo_cuentas m ON LOWER(TRIM(m.cuenta)) = LOWER(TRIM(c.nombre))
            GROUP BY c.id, c.nombre, c.logo_url, c.team_a_cargo
            ORDER BY c.nombre ASC
        `);
        res.json({ success: true, accounts: result.rows });
    } catch (err) {
        console.error('[GET /accounts]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/accounts — Crear cuenta o actualizar logo / team_a_cargo
router.post('/accounts', async (req, res) => {
    try {
        await ensureCuentasTeamColumn();
        const { nombre, logo_url, team_a_cargo } = req.body;
        if (!nombre || !nombre.trim()) {
            return res.status(400).json({ success: false, error: 'El nombre de la cuenta es requerido' });
        }
        const cleanNombre = nombre.trim();
        const cleanTeam = (team_a_cargo && String(team_a_cargo).trim()) ? String(team_a_cargo).trim() : null;
        const r = await pool.query(`
            INSERT INTO analisis_marketing.etl_cuentas (nombre, logo_url, team_a_cargo)
            VALUES ($1, $2, $3)
            ON CONFLICT (nombre) DO UPDATE SET
                logo_url = COALESCE(EXCLUDED.logo_url, analisis_marketing.etl_cuentas.logo_url),
                team_a_cargo = COALESCE(EXCLUDED.team_a_cargo, analisis_marketing.etl_cuentas.team_a_cargo),
                updated_at = NOW()
            RETURNING *
        `, [cleanNombre, logo_url || null, cleanTeam]);

        if (logo_url || cleanTeam) {
            await pool.query(`
                UPDATE analisis_marketing.etl_mapeo_cuentas 
                SET logo_url = COALESCE($1, logo_url),
                    team_a_cargo = COALESCE($2, team_a_cargo),
                    marketing_cali = CASE WHEN $2::text IS NOT NULL THEN (LOWER($2::text) = 'marketing cali') ELSE marketing_cali END
                WHERE LOWER(cuenta) = LOWER($3)
            `, [logo_url || null, cleanTeam, cleanNombre]);
        }

        invalidateAllEtlCaches();
        res.json({ success: true, account: r.rows[0] });
    } catch (err) {
        console.error('[POST /accounts]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// PUT /api/etl/accounts/:id — Actualizar nombre, logo o team_a_cargo de cuenta
router.put('/accounts/:id', async (req, res) => {
    try {
        await ensureCuentasTeamColumn();
        const { id } = req.params;
        const { nombre, logo_url, team_a_cargo } = req.body;
        const cur = await pool.query('SELECT * FROM analisis_marketing.etl_cuentas WHERE id = $1', [id]);
        if (!cur.rows.length) {
            return res.status(404).json({ success: false, error: 'Cuenta no encontrada' });
        }
        const oldNombre = cur.rows[0].nombre;
        const newNombre = (nombre && nombre.trim()) ? nombre.trim() : oldNombre;
        const cleanTeam = team_a_cargo !== undefined ? ((team_a_cargo && String(team_a_cargo).trim()) ? String(team_a_cargo).trim() : 'Otro') : null;

        const r = await pool.query(`
            UPDATE analisis_marketing.etl_cuentas
            SET nombre = $1,
                logo_url = CASE WHEN $2::text = '__CLEAR__' THEN NULL WHEN $2::text IS NOT NULL THEN $2::text ELSE logo_url END,
                team_a_cargo = COALESCE($3, team_a_cargo),
                updated_at = NOW()
            WHERE id = $4
            RETURNING *
        `, [newNombre, logo_url !== undefined ? logo_url : null, cleanTeam, id]);

        await pool.query(`
            UPDATE analisis_marketing.etl_mapeo_cuentas
            SET cuenta = $1,
                logo_url = CASE WHEN $2::text = '__CLEAR__' THEN NULL WHEN $2::text IS NOT NULL THEN $2::text ELSE logo_url END,
                team_a_cargo = COALESCE($3, team_a_cargo),
                marketing_cali = CASE WHEN $3::text IS NOT NULL THEN (LOWER($3::text) = 'marketing cali') ELSE marketing_cali END
            WHERE LOWER(cuenta) = LOWER($4)
        `, [newNombre, logo_url !== undefined ? logo_url : null, cleanTeam, oldNombre]);

        invalidateAllEtlCaches();
        res.json({ success: true, account: r.rows[0] });
    } catch (err) {
        console.error('[PUT /accounts]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// DELETE /api/etl/accounts/:id — Eliminar cuenta
router.delete('/accounts/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const cur = await pool.query('SELECT nombre FROM analisis_marketing.etl_cuentas WHERE id = $1', [id]);
        if (!cur.rows.length) {
            return res.status(404).json({ success: false, error: 'Cuenta no encontrada' });
        }
        const nombre = cur.rows[0].nombre;
        await pool.query('DELETE FROM analisis_marketing.etl_cuentas WHERE id = $1', [id]);
        invalidateAllEtlCaches();
        res.json({ success: true, message: `Cuenta «${nombre}» eliminada` });
    } catch (err) {
        console.error('[DELETE /accounts]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

function validateCampaignImage(dataUrl) {
    if (!dataUrl) return null;
    const s = String(dataUrl).trim();
    if (!s) return null;
    const m = s.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!m) throw new Error('Formato de imagen inválido. Solo se permiten JPG, PNG o WebP.');
    const bytes = Buffer.from(m[2], 'base64').length;
    if (bytes > 1048576) throw new Error('La imagen supera el límite de 1 MB.');
    return s;
}

function normVigenciaDate(val) {
    if (!val) return null;
    const s = String(val).trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function getAliasVigencia(vigenciasByFuente, fuente, alias) {
    const map = (vigenciasByFuente && vigenciasByFuente[fuente]) || {};
    const target = String(alias || '').trim().toLowerCase();
    for (const [k, v] of Object.entries(map)) {
        if (String(k).trim().toLowerCase() === target && v && typeof v === 'object') {
            return { desde: normVigenciaDate(v.desde), hasta: normVigenciaDate(v.hasta) };
        }
    }
    return { desde: null, hasta: null };
}

async function validateAliasVigencias(excludeMapeoId, aliasesByFuente, vigenciasByFuente) {
    await ensureAliasVigenciaTable();
    const colByFuente = {
        fastgem: 'alias_fastgem',
        ringcentral: 'alias_ring_central',
        google: 'alias_google_ads'
    };
    for (const [fuente, col] of Object.entries(colByFuente)) {
        const list = Array.isArray(aliasesByFuente[fuente]) ? aliasesByFuente[fuente] : [];
        for (const rawAlias of list) {
            const alias = String(rawAlias || '').trim();
            if (!alias) continue;
            const { desde, hasta } = getAliasVigencia(vigenciasByFuente, fuente, alias);
            if (desde && hasta && desde > hasta) {
                const err = new Error(`Vigencia inválida para "${alias}": la fecha Desde (${desde}) no puede ser mayor que Hasta (${hasta}).`);
                err.statusCode = 400;
                throw err;
            }
            const d1 = desde || '1900-01-01';
            const h1 = hasta || '2999-12-31';
            const r = await pool.query(`
                SELECT m.id, m.cuenta, m.campana,
                       TO_CHAR(v.desde, 'YYYY-MM-DD') AS desde,
                       TO_CHAR(v.hasta, 'YYYY-MM-DD') AS hasta
                FROM analisis_marketing.etl_mapeo_cuentas m
                CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(m.${col}, '[]'::jsonb)) AS a(val)
                LEFT JOIN analisis_marketing.etl_alias_vigencia v
                  ON v.mapeo_id = m.id AND v.fuente = $1 AND LOWER(TRIM(v.alias)) = LOWER(TRIM(a.val))
                WHERE LOWER(TRIM(a.val)) = LOWER($2)
                  AND ($3::int IS NULL OR m.id <> $3::int)
            `, [fuente, alias, excludeMapeoId || null]);
            for (const row of r.rows) {
                if (!desde && !hasta) {
                    const err = new Error(`Para usar "${alias}" (${fuente}) en más de una campaña debes indicar su rango de fechas (Desde o Hasta), ya que también está en "${row.cuenta} · ${row.campana}".`);
                    err.statusCode = 400;
                    throw err;
                }
                const d2 = row.desde || '1900-01-01';
                const h2 = row.hasta || '2999-12-31';
                if (d1 <= h2 && d2 <= h1) {
                    const err = new Error(`Conflicto de vigencia para "${alias}" (${fuente}): se cruza con "${row.cuenta} · ${row.campana}" (${row.desde || 'Origen'} → ${row.hasta || 'Actual'}). Define fechas que no se traslapen.`);
                    err.statusCode = 400;
                    throw err;
                }
            }
        }
    }
}

async function syncAliasVigencias(mapeoId, aliasesByFuente, vigenciasByFuente) {
    await ensureAliasVigenciaTable();
    await pool.query('DELETE FROM analisis_marketing.etl_alias_vigencia WHERE mapeo_id = $1', [mapeoId]);
    for (const fuente of ['fastgem', 'ringcentral', 'google']) {
        const list = Array.isArray(aliasesByFuente[fuente]) ? aliasesByFuente[fuente] : [];
        for (const rawAlias of list) {
            const alias = String(rawAlias || '').trim();
            if (!alias) continue;
            const { desde, hasta } = getAliasVigencia(vigenciasByFuente, fuente, alias);
            if (desde || hasta) {
                await pool.query(`
                    INSERT INTO analisis_marketing.etl_alias_vigencia (mapeo_id, fuente, alias, desde, hasta, updated_at)
                    VALUES ($1, $2, $3, $4, $5, NOW())
                `, [mapeoId, fuente, alias, desde, hasta]);
            }
        }
    }
}

// POST /api/etl/aliases/vigencia-split — Actualiza fechas de campañas previas y valida que el nuevo rango no se solape
router.post('/aliases/vigencia-split', async (req, res) => {
    const client = await pool.connect();
    try {
        await ensureAliasVigenciaTable();
        const { fuente, alias, previous = [], new_desde, new_hasta } = req.body || {};
        if (!['fastgem', 'ringcentral', 'google'].includes(fuente) || !alias || !String(alias).trim()) {
            return res.status(400).json({ success: false, error: 'Fuente y alias son requeridos.' });
        }
        const cleanAlias = String(alias).trim();
        const nDesde = normVigenciaDate(new_desde);
        const nHasta = normVigenciaDate(new_hasta);
        if (!nDesde && !nHasta) {
            return res.status(400).json({ success: false, error: 'Debes indicar al menos Fecha Inicio o Fecha Fin para la nueva asignación.' });
        }
        if (nDesde && nHasta && nDesde > nHasta) {
            return res.status(400).json({ success: false, error: 'En la nueva asignación, la fecha Desde no puede ser mayor que Hasta.' });
        }

        const intervals = [{ label: 'Nueva campaña', d: nDesde || '1900-01-01', h: nHasta || '2999-12-31' }];
        const prevClean = [];
        for (const p of (Array.isArray(previous) ? previous : [])) {
            const pid = parseInt(p.mapeo_id, 10);
            if (isNaN(pid)) continue;
            const pDesde = normVigenciaDate(p.desde);
            const pHasta = normVigenciaDate(p.hasta);
            if (!pDesde && !pHasta) {
                return res.status(400).json({ success: false, error: `Para compartir "${cleanAlias}", debes indicar un rango de fechas (Origen → Fecha, Fecha → Fecha o Fecha → Actual) en la campaña anterior.` });
            }
            if (pDesde && pHasta && pDesde > pHasta) {
                return res.status(400).json({ success: false, error: `Vigencia inválida en campaña anterior (#${pid}): Desde no puede ser mayor que Hasta.` });
            }
            prevClean.push({ mapeo_id: pid, desde: pDesde, hasta: pHasta });
            intervals.push({ label: p.owner || `Campaña #${pid}`, d: pDesde || '1900-01-01', h: pHasta || '2999-12-31' });
        }

        for (let i = 0; i < intervals.length; i++) {
            for (let j = i + 1; j < intervals.length; j++) {
                if (intervals[i].d <= intervals[j].h && intervals[j].d <= intervals[i].h) {
                    return res.status(400).json({
                        success: false,
                        error: `Las fechas de "${intervals[i].label}" y "${intervals[j].label}" se traslapan. Ajusta los rangos para que no se crucen.`
                    });
                }
            }
        }

        await client.query('BEGIN');
        for (const p of prevClean) {
            await client.query(
                `DELETE FROM analisis_marketing.etl_alias_vigencia
                 WHERE mapeo_id = $1 AND fuente = $2 AND LOWER(TRIM(alias)) = LOWER($3)`,
                [p.mapeo_id, fuente, cleanAlias]
            );
            await client.query(
                `INSERT INTO analisis_marketing.etl_alias_vigencia (mapeo_id, fuente, alias, desde, hasta, updated_at)
                 VALUES ($1, $2, $3, $4, $5, NOW())`,
                [p.mapeo_id, fuente, cleanAlias, p.desde, p.hasta]
            );
        }
        await client.query('COMMIT');
        invalidateAllEtlCaches();
        res.json({ success: true, new_vigencia: { desde: nDesde, hasta: nHasta }, previous: prevClean });
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        console.error('[POST /aliases/vigencia-split]', err);
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

// GET /api/etl/campaigns — Lista completa de campañas mapeadas
router.get('/campaigns', async (req, res) => {
    try {
        await ensureCuentasTeamColumn();
        await ensureAliasVigenciaTable();
        await pool.query(`ALTER TABLE analisis_marketing.etl_mapeo_cuentas ADD COLUMN IF NOT EXISTS plataforma VARCHAR(100), ADD COLUMN IF NOT EXISTS sitio_web TEXT, ADD COLUMN IF NOT EXISTS imagen_anuncio TEXT`);
        const [result, vigRes] = await Promise.all([
            pool.query(`
                SELECT m.id, m.cuenta, m.campana, m.dirigido_a,
                       COALESCE(NULLIF(TRIM(c.team_a_cargo), ''), NULLIF(TRIM(m.team_a_cargo), ''), 'Otro') AS team_a_cargo,
                       m.plataforma, m.numero_campana,
                       m.sitio_web, m.imagen_anuncio,
                       m.alias_fastgem, m.alias_ring_central, m.alias_google_ads,
                       COALESCE(m.logo_url, c.logo_url) AS logo_url
                FROM analisis_marketing.etl_mapeo_cuentas m
                LEFT JOIN analisis_marketing.etl_cuentas c ON LOWER(c.nombre) = LOWER(m.cuenta)
                ORDER BY m.cuenta ASC, m.campana ASC
            `),
            pool.query(`
                SELECT mapeo_id, fuente, alias,
                       TO_CHAR(desde, 'YYYY-MM-DD') AS desde,
                       TO_CHAR(hasta, 'YYYY-MM-DD') AS hasta
                FROM analisis_marketing.etl_alias_vigencia
            `)
        ]);
        const vigByMapeo = {};
        for (const v of vigRes.rows) {
            if (!vigByMapeo[v.mapeo_id]) vigByMapeo[v.mapeo_id] = { fastgem: {}, ringcentral: {}, google: {} };
            if (vigByMapeo[v.mapeo_id][v.fuente]) {
                vigByMapeo[v.mapeo_id][v.fuente][v.alias] = { desde: v.desde || null, hasta: v.hasta || null };
            }
        }
        const campaigns = result.rows.map(c => ({
            ...c,
            alias_vigencias: vigByMapeo[c.id] || { fastgem: {}, ringcentral: {}, google: {} }
        }));
        res.json({ success: true, campaigns });
    } catch (err) {
        console.error('[GET /campaigns]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/campaigns — Crear nueva campaña
router.post('/campaigns', async (req, res) => {
    try {
        await pool.query(`ALTER TABLE analisis_marketing.etl_mapeo_cuentas ADD COLUMN IF NOT EXISTS plataforma VARCHAR(100), ADD COLUMN IF NOT EXISTS sitio_web TEXT, ADD COLUMN IF NOT EXISTS imagen_anuncio TEXT`);
        const { cuenta, campana, dirigido_a, team_a_cargo, plataforma, numero_campana, sitio_web, imagen_anuncio, alias_fastgem, alias_ring_central, alias_google_ads, alias_vigencias } = req.body;
        if (!cuenta || !campana) {
            return res.status(400).json({ success: false, error: 'Cuenta y Campaña son requeridos' });
        }
        const aliasesByFuente = {
            fastgem: alias_fastgem || [],
            ringcentral: alias_ring_central || [],
            google: alias_google_ads || []
        };
        await validateAliasVigencias(null, aliasesByFuente, alias_vigencias);
        const validImg = validateCampaignImage(imagen_anuncio);
        const cLogo = await pool.query('SELECT logo_url FROM analisis_marketing.etl_cuentas WHERE LOWER(nombre) = LOWER($1)', [cuenta.trim()]);
        const logo_url = (cLogo.rows[0] && cLogo.rows[0].logo_url) || null;

        const r = await pool.query(`
            INSERT INTO analisis_marketing.etl_mapeo_cuentas
            (cuenta, campana, dirigido_a, team_a_cargo, plataforma, numero_campana, sitio_web, imagen_anuncio, alias_fastgem, alias_ring_central, alias_google_ads, logo_url, marketing_cali)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *
        `, [
            cuenta.trim(),
            campana.trim(),
            dirigido_a ? dirigido_a.trim() : null,
            team_a_cargo ? team_a_cargo.trim() : 'Otro',
            plataforma ? plataforma.trim() : null,
            numero_campana ? numero_campana.trim() : null,
            sitio_web ? sitio_web.trim() : null,
            validImg,
            JSON.stringify(alias_fastgem || []),
            JSON.stringify(alias_ring_central || []),
            JSON.stringify(alias_google_ads || []),
            logo_url,
            team_a_cargo === 'Marketing Cali'
        ]);

        await syncAliasVigencias(r.rows[0].id, aliasesByFuente, alias_vigencias);

        await pool.query(`
            INSERT INTO analisis_marketing.etl_cuentas (nombre, logo_url)
            VALUES ($1, $2)
            ON CONFLICT (nombre) DO NOTHING
        `, [cuenta.trim(), logo_url]);

        invalidateAllEtlCaches();
        res.json({ success: true, campaign: r.rows[0] });
    } catch (err) {
        console.error('[POST /campaigns]', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

// PUT /api/etl/campaigns/:id — Actualizar campaña existente
router.put('/campaigns/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (isNaN(id)) {
            return res.status(400).json({ success: false, error: 'ID de campaña inválido' });
        }
        await pool.query(`ALTER TABLE analisis_marketing.etl_mapeo_cuentas ADD COLUMN IF NOT EXISTS plataforma VARCHAR(100), ADD COLUMN IF NOT EXISTS sitio_web TEXT, ADD COLUMN IF NOT EXISTS imagen_anuncio TEXT`);
        const { cuenta, campana, dirigido_a, team_a_cargo, plataforma, numero_campana, sitio_web, imagen_anuncio, alias_fastgem, alias_ring_central, alias_google_ads, alias_vigencias } = req.body;
        const aliasesByFuente = {
            fastgem: alias_fastgem || [],
            ringcentral: alias_ring_central || [],
            google: alias_google_ads || []
        };
        if (alias_fastgem !== undefined || alias_ring_central !== undefined || alias_google_ads !== undefined) {
            await validateAliasVigencias(id, aliasesByFuente, alias_vigencias);
        }
        const validImg = imagen_anuncio !== undefined ? validateCampaignImage(imagen_anuncio) : undefined;

        const cLogo = await pool.query('SELECT logo_url FROM analisis_marketing.etl_cuentas WHERE LOWER(nombre) = LOWER($1)', [cuenta ? cuenta.trim() : '']);
        const logo_url = (cLogo.rows[0] && cLogo.rows[0].logo_url) || null;

        const r = await pool.query(`
            UPDATE analisis_marketing.etl_mapeo_cuentas
            SET cuenta = CASE WHEN $1::text IS NOT NULL THEN $1::text ELSE cuenta END,
                campana = CASE WHEN $2::text IS NOT NULL THEN $2::text ELSE campana END,
                dirigido_a = $3::text,
                team_a_cargo = COALESCE($4::text, 'Otro'),
                plataforma = $5::text,
                numero_campana = $6::text,
                sitio_web = CASE WHEN $15::boolean THEN $7::text ELSE sitio_web END,
                imagen_anuncio = CASE WHEN $8::boolean THEN $9::text ELSE imagen_anuncio END,
                alias_fastgem = CASE WHEN $10::jsonb IS NOT NULL THEN $10::jsonb ELSE alias_fastgem END,
                alias_ring_central = CASE WHEN $11::jsonb IS NOT NULL THEN $11::jsonb ELSE alias_ring_central END,
                alias_google_ads = CASE WHEN $12::jsonb IS NOT NULL THEN $12::jsonb ELSE alias_google_ads END,
                marketing_cali = CASE WHEN $4 = 'Marketing Cali' THEN true ELSE false END,
                logo_url = CASE WHEN $14::text IS NOT NULL THEN $14::text ELSE logo_url END,
                updated_at = NOW()
            WHERE id = $13::int
            RETURNING *
        `, [
            cuenta !== undefined && cuenta !== null ? cuenta.trim() : null,
            campana !== undefined && campana !== null ? campana.trim() : null,
            dirigido_a !== undefined && dirigido_a !== null ? dirigido_a.trim() : null,
            team_a_cargo !== undefined && team_a_cargo !== null ? team_a_cargo.trim() : 'Otro',
            plataforma !== undefined && plataforma !== null ? (plataforma.trim() || null) : null,
            numero_campana !== undefined && numero_campana !== null ? numero_campana.trim() : null,
            sitio_web !== undefined && sitio_web !== null ? (sitio_web.trim() || null) : null,
            validImg !== undefined,
            validImg !== undefined ? validImg : null,
            alias_fastgem !== undefined ? JSON.stringify(alias_fastgem) : null,
            alias_ring_central !== undefined ? JSON.stringify(alias_ring_central) : null,
            alias_google_ads !== undefined ? JSON.stringify(alias_google_ads) : null,
            id,
            logo_url,
            sitio_web !== undefined
        ]);

        if (alias_fastgem !== undefined || alias_ring_central !== undefined || alias_google_ads !== undefined || alias_vigencias !== undefined) {
            await syncAliasVigencias(id, {
                fastgem: alias_fastgem !== undefined ? alias_fastgem : r.rows[0].alias_fastgem,
                ringcentral: alias_ring_central !== undefined ? alias_ring_central : r.rows[0].alias_ring_central,
                google: alias_google_ads !== undefined ? alias_google_ads : r.rows[0].alias_google_ads
            }, alias_vigencias);
        }

        if (cuenta && cuenta.trim()) {
            await pool.query(`
                INSERT INTO analisis_marketing.etl_cuentas (nombre, logo_url)
                VALUES ($1, $2)
                ON CONFLICT (nombre) DO UPDATE SET logo_url = COALESCE(EXCLUDED.logo_url, analisis_marketing.etl_cuentas.logo_url)
            `, [cuenta.trim(), logo_url]);
        }

        invalidateAllEtlCaches();
        res.json({ success: true, campaign: r.rows[0] });
    } catch (err) {
        console.error('[PUT /campaigns]', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

// DELETE /api/etl/campaigns/:id — Eliminar campaña
router.delete('/campaigns/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query('DELETE FROM analisis_marketing.etl_mapeo_cuentas WHERE id = $1', [id]);
        invalidateAllEtlCaches();
        res.json({ success: true, message: 'Campaña eliminada' });
    } catch (err) {
        console.error('[DELETE /campaigns]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

let _anunciosReady = false;
async function ensureAnunciosTable() {
    if (_anunciosReady) return;
    await pool.query(`
        CREATE TABLE IF NOT EXISTS analisis_marketing.etl_anuncios (
            id SERIAL PRIMARY KEY,
            mapeo_id INTEGER REFERENCES analisis_marketing.etl_mapeo_cuentas(id) ON DELETE SET NULL,
            plataforma VARCHAR(100),
            nombre_anuncio TEXT,
            sitio_web TEXT,
            imagen_anuncio TEXT,
            descripcion TEXT,
            numero_anuncio VARCHAR(100),
            nombre_cola VARCHAR(200),
            desde DATE,
            hasta DATE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        ALTER TABLE analisis_marketing.etl_anuncios ADD COLUMN IF NOT EXISTS nombre_anuncio TEXT;
        ALTER TABLE analisis_marketing.etl_anuncios ADD COLUMN IF NOT EXISTS plataforma VARCHAR(100);
        ALTER TABLE analisis_marketing.etl_anuncios ADD COLUMN IF NOT EXISTS sitio_web TEXT;
        CREATE INDEX IF NOT EXISTS idx_etl_anuncios_mapeo ON analisis_marketing.etl_anuncios (mapeo_id);
    `);
    const { rowCount } = await pool.query('SELECT 1 FROM analisis_marketing.etl_anuncios LIMIT 1');
    if (rowCount === 0) {
        await pool.query(`
            INSERT INTO analisis_marketing.etl_anuncios (mapeo_id, imagen_anuncio, numero_anuncio, nombre_cola, desde, hasta)
            SELECT m.id,
                   m.imagen_anuncio,
                   COALESCE(
                     NULLIF(TRIM(m.numero_campana), ''),
                     (
                       SELECT SPLIT_PART(cat.valor, '|||', 2)
                       FROM analisis_marketing.etl_catalogo_opciones cat
                       WHERE cat.tipo = 'ringcentral_queue_number'
                         AND LOWER(SPLIT_PART(cat.valor, '|||', 1)) = LOWER(TRIM(m.alias_ring_central->>0))
                       LIMIT 1
                     )
                   ) AS numero_anuncio,
                   NULLIF(TRIM(m.alias_ring_central->>0), '') AS nombre_cola,
                   v.desde,
                   v.hasta
            FROM analisis_marketing.etl_mapeo_cuentas m
            LEFT JOIN analisis_marketing.etl_alias_vigencia v
              ON v.mapeo_id = m.id
             AND v.fuente = 'ringcentral'
             AND LOWER(TRIM(v.alias)) = LOWER(TRIM(m.alias_ring_central->>0))
            WHERE NULLIF(TRIM(m.numero_campana), '') IS NOT NULL
               OR NULLIF(TRIM(m.imagen_anuncio), '') IS NOT NULL
               OR jsonb_array_length(COALESCE(m.alias_ring_central, '[]'::jsonb)) > 0
        `);
    }
    _anunciosReady = true;
}

function normAdDigits(val) {
    let d = String(val || '').replace(/\D/g, '');
    if (d.length >= 11 && d.startsWith('1')) d = d.slice(1);
    return d;
}

async function validateAnuncioOverlap(excludeAdId, numeroAnuncio, nombreCola, nombreAnuncio, desde, hasta) {
    if (desde && hasta && desde > hasta) {
        const err = new Error(`Vigencia inválida: Desde (${desde}) no puede ser mayor que Hasta (${hasta}).`);
        err.statusCode = 400;
        throw err;
    }
    const numClean = String(numeroAnuncio || '').trim();
    const numDigits = normAdDigits(numClean);
    const colaClean = String(nombreCola || '').trim().toLowerCase();
    const adClean = String(nombreAnuncio || '').trim().toLowerCase();
    if (!numClean && !colaClean && !adClean) return;

    const existing = await pool.query(`
        SELECT a.id, a.mapeo_id, a.numero_anuncio, a.nombre_cola, a.nombre_anuncio,
               TO_CHAR(a.desde, 'YYYY-MM-DD') AS desde,
               TO_CHAR(a.hasta, 'YYYY-MM-DD') AS hasta,
               COALESCE(m.cuenta, 'OTRO(S)') AS cuenta,
               COALESCE(m.campana, 'Sin vincular') AS campana
        FROM analisis_marketing.etl_anuncios a
        LEFT JOIN analisis_marketing.etl_mapeo_cuentas m ON m.id = a.mapeo_id
        WHERE ($1::int IS NULL OR a.id <> $1::int)
    `, [excludeAdId || null]);

    const d1 = desde || '1900-01-01';
    const h1 = hasta || '2999-12-31';

    for (const row of existing.rows) {
        const rDigits = normAdDigits(row.numero_anuncio);
        const rCola = String(row.nombre_cola || '').trim().toLowerCase();
        const rAd = String(row.nombre_anuncio || '').trim().toLowerCase();
        const sameNum = numClean && ((numDigits.length >= 4 && rDigits === numDigits) || String(row.numero_anuncio || '').trim().toLowerCase() === numClean.toLowerCase());
        const sameCola = colaClean && rCola && rCola === colaClean;
        const sameAd = adClean && rAd && rAd === adClean;
        if (!sameNum && !sameCola && !sameAd) continue;

        const conflictLabel = sameNum ? numClean : (sameCola ? nombreCola : nombreAnuncio);
        if (!desde && !hasta) {
            const err = new Error(`"${conflictLabel}" ya está asignado en "${row.cuenta} · ${row.campana}". Debes definir un rango de fechas (Desde o Hasta) para compartirlo.`);
            err.statusCode = 400;
            throw err;
        }
        const d2 = row.desde || '1900-01-01';
        const h2 = row.hasta || '2999-12-31';
        if (d1 <= h2 && d2 <= h1) {
            const err = new Error(`Conflicto de vigencia en "${conflictLabel}": se cruza con "${row.cuenta} · ${row.campana}" (${row.desde || 'Origen'} → ${row.hasta || 'Actual'}).`);
            err.statusCode = 400;
            throw err;
        }
    }
}

// GET /api/etl/ads — Lista de anuncios vinculados + opciones RingCentral sin vincular agrupadas al final en OTRO(S)
router.get('/ads', async (req, res) => {
    try {
        await ensureAnunciosTable();
        const [adsRes, catRes, mappedQueuesRes] = await Promise.all([
            pool.query(`
                SELECT a.id, a.mapeo_id, a.nombre_anuncio, a.imagen_anuncio, a.descripcion, a.numero_anuncio, a.nombre_cola,
                       COALESCE(NULLIF(TRIM(a.sitio_web), ''), m.sitio_web) AS sitio_web,
                       TO_CHAR(a.desde, 'YYYY-MM-DD') AS desde,
                       TO_CHAR(a.hasta, 'YYYY-MM-DD') AS hasta,
                       COALESCE(m.cuenta, 'OTRO(S)') AS cuenta,
                       COALESCE(m.campana, 'Sin vincular') AS campana,
                       COALESCE(NULLIF(TRIM(a.plataforma), ''), m.plataforma) AS plataforma,
                       m.plataforma AS campana_plataforma,
                       NULLIF(TRIM(m.alias_ring_central->>0), '') AS campana_cola,
                       COALESCE(m.logo_url, c.logo_url) AS logo_url,
                       (a.mapeo_id IS NULL) AS sin_vincular
                FROM analisis_marketing.etl_anuncios a
                LEFT JOIN analisis_marketing.etl_mapeo_cuentas m ON m.id = a.mapeo_id
                LEFT JOIN analisis_marketing.etl_cuentas c ON LOWER(c.nombre) = LOWER(m.cuenta)
                ORDER BY (CASE WHEN a.mapeo_id IS NULL THEN 1 ELSE 0 END) ASC,
                         COALESCE(m.cuenta, 'OTRO(S)') ASC,
                         COALESCE(m.campana, '') ASC,
                         a.id ASC
            `),
            pool.query(`SELECT valor FROM analisis_marketing.etl_catalogo_opciones WHERE tipo = 'ringcentral_queue_number' ORDER BY valor ASC`),
            pool.query(`
                SELECT DISTINCT LOWER(TRIM(val)) AS q
                FROM analisis_marketing.etl_mapeo_cuentas m
                CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(m.alias_ring_central, '[]'::jsonb)) AS val
            `)
        ]);

        const savedColas = new Set();
        adsRes.rows.forEach(r => { if (r.nombre_cola) savedColas.add(r.nombre_cola.trim().toLowerCase()); });
        const mappedColas = new Set(mappedQueuesRes.rows.map(r => r.q));

        const unlinked = [];
        for (const r of catRes.rows) {
            const sep = r.valor.indexOf('|||');
            if (sep <= 0) continue;
            const cola = r.valor.slice(0, sep).trim();
            const num = r.valor.slice(sep + 3).trim();
            const low = cola.toLowerCase();
            if (!savedColas.has(low) && !mappedColas.has(low)) {
                unlinked.push({
                    id: null,
                    mapeo_id: null,
                    imagen_anuncio: null,
                    descripcion: null,
                    numero_anuncio: num || null,
                    nombre_cola: cola,
                    desde: null,
                    hasta: null,
                    cuenta: 'OTRO(S)',
                    campana: 'Sin vincular',
                    plataforma: 'RingCentral',
                    logo_url: null,
                    sin_vincular: true
                });
            }
        }

        const linkedAds = adsRes.rows.filter(r => !r.sin_vincular);
        const unlinkedSavedAds = adsRes.rows.filter(r => r.sin_vincular);
        res.json({ success: true, ads: [...linkedAds, ...unlinkedSavedAds, ...unlinked] });
    } catch (err) {
        console.error('[GET /ads]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/etl/ads/options — Opciones de Anuncio/Grupo filtradas por campaña y plataforma
router.get('/ads/options', async (req, res) => {
    try {
        const mapeoId = req.query.mapeo_id ? parseInt(req.query.mapeo_id, 10) : null;
        const platParam = String(req.query.plataforma || '').trim().toLowerCase();
        let adNames = [];
        let filteredByCampaign = false;

        if (mapeoId && !isNaN(mapeoId)) {
            const mRes = await pool.query(
                `SELECT campana, plataforma, alias_google_ads, alias_meta FROM analisis_marketing.etl_mapeo_cuentas WHERE id = $1`,
                [mapeoId]
            );
            if (mRes.rows.length) {
                const m = mRes.rows[0];
                const plat = (platParam || (m.plataforma || '')).toLowerCase();
                const isMeta = plat.includes('meta') || (!plat && (m.campana || '').toLowerCase().includes('meta'));
                const isGoogle = plat.includes('google');
                const aliases = Array.from(new Set([
                    m.campana,
                    ...(Array.isArray(m.alias_google_ads) ? m.alias_google_ads : []),
                    ...(Array.isArray(m.alias_meta) ? m.alias_meta : [])
                ].map(s => String(s || '').trim().toLowerCase()).filter(Boolean)));

                if (aliases.length) {
                    const sets = [];
                    if (!isMeta) {
                        const g = await pool.query(
                            `SELECT DISTINCT TRIM(campana_ad) AS val FROM analisis_marketing.google_ads WHERE campana_ad IS NOT NULL AND TRIM(campana_ad) <> '' AND LOWER(TRIM(campana)) = ANY($1)`,
                            [aliases]
                        );
                        g.rows.forEach(r => sets.push(r.val));
                    }
                    if (!isGoogle) {
                        const mt = await pool.query(
                            `SELECT DISTINCT TRIM(ad_name) AS val FROM analisis_marketing.meta_ads WHERE ad_name IS NOT NULL AND TRIM(ad_name) <> '' AND LOWER(TRIM(campaign)) = ANY($1)`,
                            [aliases]
                        );
                        mt.rows.forEach(r => sets.push(r.val));
                    }
                    adNames = Array.from(new Set(sets)).sort((a, b) => a.localeCompare(b, 'es'));
                    if (adNames.length > 0) filteredByCampaign = true;
                }
            }
        }

        if (!adNames.length) {
            const tipos = platParam.includes('meta')
                ? ['meta_ads_ad_name']
                : platParam.includes('google')
                    ? ['google_ads_adgroup']
                    : ['google_ads_adgroup', 'meta_ads_ad_name'];
            const cat = await pool.query(
                `SELECT DISTINCT valor FROM analisis_marketing.etl_catalogo_opciones WHERE tipo = ANY($1) ORDER BY valor ASC`,
                [tipos]
            );
            adNames = cat.rows.map(r => r.valor);
        }

        res.json({ success: true, ad_names: adNames, filtered_by_campaign: filteredByCampaign });
    } catch (err) {
        console.error('[GET /ads/options]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/etl/ads/by-lead — Obtiene imagen/descripción del anuncio asociado a un lead
router.get('/ads/by-lead', async (req, res) => {
    try {
        await ensureAnunciosTable();
        const campaign = String(req.query.campaign || '').trim();
        const cuenta = String(req.query.cuenta || '').trim();
        const fecha = normVigenciaDate(req.query.fecha);
        if (!campaign && !cuenta) {
            return res.json({ success: true, ad: null });
        }

        const r = await pool.query(`
            SELECT m.id AS mapeo_id, m.cuenta, m.campana, m.sitio_web,
                   COALESCE(NULLIF(TRIM(a.imagen_anuncio), ''), NULLIF(TRIM(m.imagen_anuncio), '')) AS imagen_anuncio,
                   NULLIF(TRIM(a.descripcion), '') AS descripcion,
                   a.nombre_anuncio, a.numero_anuncio, a.nombre_cola
            FROM analisis_marketing.etl_mapeo_cuentas m
            LEFT JOIN analisis_marketing.etl_anuncios a
              ON a.mapeo_id = m.id
             AND ($3::date IS NULL OR $3::date BETWEEN COALESCE(a.desde, DATE '1900-01-01') AND COALESCE(a.hasta, DATE '2999-12-31'))
            WHERE (
              $1::text <> '' AND (
                LOWER(TRIM(m.campana)) = LOWER($1::text)
                OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(m.alias_google_ads, '[]'::jsonb)) x WHERE LOWER(TRIM(x)) = LOWER($1::text))
                OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(m.alias_meta, '[]'::jsonb)) x WHERE LOWER(TRIM(x)) = LOWER($1::text))
              )
            ) OR ($1::text = '' AND $2::text <> '' AND LOWER(TRIM(m.cuenta)) = LOWER($2::text))
            ORDER BY
              (CASE WHEN COALESCE(NULLIF(TRIM(a.imagen_anuncio), ''), NULLIF(TRIM(m.imagen_anuncio), ''), NULLIF(TRIM(a.descripcion), '')) IS NOT NULL THEN 0 ELSE 1 END),
              a.id ASC NULLS LAST,
              m.id ASC
            LIMIT 1
        `, [campaign, cuenta, fecha]);

        const row = r.rows[0] || null;
        if (!row || (!row.imagen_anuncio && !row.descripcion)) {
            return res.json({ success: true, ad: null });
        }
        res.json({ success: true, ad: row });
    } catch (err) {
        console.error('[GET /ads/by-lead]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/ads — Crear anuncio
router.post('/ads', async (req, res) => {
    try {
        await ensureAnunciosTable();
        const { mapeo_id, plataforma, nombre_anuncio, sitio_web, imagen_anuncio, descripcion, numero_anuncio, nombre_cola, desde, hasta } = req.body || {};
        const mid = mapeo_id ? parseInt(mapeo_id, 10) : null;
        const dDesde = normVigenciaDate(desde);
        const dHasta = normVigenciaDate(hasta);
        await validateAnuncioOverlap(null, numero_anuncio, nombre_cola, nombre_anuncio, dDesde, dHasta);
        const validImg = validateCampaignImage(imagen_anuncio);

        const r = await pool.query(`
            INSERT INTO analisis_marketing.etl_anuncios (mapeo_id, plataforma, nombre_anuncio, sitio_web, imagen_anuncio, descripcion, numero_anuncio, nombre_cola, desde, hasta, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
            RETURNING *
        `, [
            mid,
            plataforma ? String(plataforma).trim() : null,
            nombre_anuncio ? String(nombre_anuncio).trim() : null,
            sitio_web ? String(sitio_web).trim() : null,
            validImg,
            descripcion ? String(descripcion).trim() : null,
            numero_anuncio ? String(numero_anuncio).trim() : null,
            nombre_cola ? String(nombre_cola).trim() : null,
            dDesde,
            dHasta
        ]);
        res.json({ success: true, ad: r.rows[0] });
    } catch (err) {
        console.error('[POST /ads]', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

// PUT /api/etl/ads/:id — Actualizar anuncio
router.put('/ads/:id', async (req, res) => {
    try {
        await ensureAnunciosTable();
        const id = parseInt(req.params.id, 10);
        if (isNaN(id)) return res.status(400).json({ success: false, error: 'ID de anuncio inválido' });

        const { mapeo_id, plataforma, nombre_anuncio, sitio_web, imagen_anuncio, descripcion, numero_anuncio, nombre_cola, desde, hasta } = req.body || {};
        const mid = mapeo_id ? parseInt(mapeo_id, 10) : null;
        const dDesde = normVigenciaDate(desde);
        const dHasta = normVigenciaDate(hasta);
        await validateAnuncioOverlap(id, numero_anuncio, nombre_cola, nombre_anuncio, dDesde, dHasta);
        const validImg = imagen_anuncio !== undefined ? validateCampaignImage(imagen_anuncio) : undefined;

        const r = await pool.query(`
            UPDATE analisis_marketing.etl_anuncios
            SET mapeo_id = $1,
                plataforma = $2,
                nombre_anuncio = $3,
                sitio_web = $4,
                imagen_anuncio = CASE WHEN $5::boolean THEN $6::text ELSE imagen_anuncio END,
                descripcion = $7,
                numero_anuncio = $8,
                nombre_cola = $9,
                desde = $10,
                hasta = $11,
                updated_at = NOW()
            WHERE id = $12
            RETURNING *
        `, [
            mid,
            plataforma ? String(plataforma).trim() : null,
            nombre_anuncio ? String(nombre_anuncio).trim() : null,
            sitio_web ? String(sitio_web).trim() : null,
            validImg !== undefined,
            validImg !== undefined ? validImg : null,
            descripcion ? String(descripcion).trim() : null,
            numero_anuncio ? String(numero_anuncio).trim() : null,
            nombre_cola ? String(nombre_cola).trim() : null,
            dDesde,
            dHasta,
            id
        ]);
        if (!r.rows.length) return res.status(404).json({ success: false, error: 'Anuncio no encontrado' });
        res.json({ success: true, ad: r.rows[0] });
    } catch (err) {
        console.error('[PUT /ads]', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/ads/vigencia-split — Ajustar fechas de anuncios previos para compartir número/cola sin solapamiento
router.post('/ads/vigencia-split', async (req, res) => {
    const client = await pool.connect();
    try {
        await ensureAnunciosTable();
        const { previous = [], new_desde, new_hasta } = req.body || {};
        const nDesde = normVigenciaDate(new_desde);
        const nHasta = normVigenciaDate(new_hasta);
        if (!nDesde && !nHasta) {
            return res.status(400).json({ success: false, error: 'Debes indicar al menos Fecha Inicio o Fecha Fin para el anuncio.' });
        }
        if (nDesde && nHasta && nDesde > nHasta) {
            return res.status(400).json({ success: false, error: 'La fecha Desde no puede ser mayor que Hasta.' });
        }
        const intervals = [{ label: 'Nuevo anuncio', d: nDesde || '1900-01-01', h: nHasta || '2999-12-31' }];
        const prevClean = [];
        for (const p of (Array.isArray(previous) ? previous : [])) {
            const pid = parseInt(p.id, 10);
            if (isNaN(pid)) continue;
            const pD = normVigenciaDate(p.desde);
            const pH = normVigenciaDate(p.hasta);
            if (!pD && !pH) {
                return res.status(400).json({ success: false, error: `Debes definir un rango de fechas para el anuncio previo (#${pid}).` });
            }
            if (pD && pH && pD > pH) {
                return res.status(400).json({ success: false, error: `Vigencia inválida en anuncio previo (#${pid}).` });
            }
            prevClean.push({ id: pid, desde: pD, hasta: pH });
            intervals.push({ label: p.owner || `Anuncio #${pid}`, d: pD || '1900-01-01', h: pH || '2999-12-31' });
        }
        for (let i = 0; i < intervals.length; i++) {
            for (let j = i + 1; j < intervals.length; j++) {
                if (intervals[i].d <= intervals[j].h && intervals[j].d <= intervals[i].h) {
                    return res.status(400).json({ success: false, error: `Las fechas de "${intervals[i].label}" y "${intervals[j].label}" se traslapan.` });
                }
            }
        }
        await client.query('BEGIN');
        for (const p of prevClean) {
            await client.query(`UPDATE analisis_marketing.etl_anuncios SET desde = $1, hasta = $2, updated_at = NOW() WHERE id = $3`, [p.desde, p.hasta, p.id]);
        }
        await client.query('COMMIT');
        res.json({ success: true });
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        console.error('[POST /ads/vigencia-split]', err);
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

// DELETE /api/etl/ads/:id — Eliminar anuncio
router.delete('/ads/:id', async (req, res) => {
    try {
        await ensureAnunciosTable();
        const { id } = req.params;
        await pool.query('DELETE FROM analisis_marketing.etl_anuncios WHERE id = $1', [id]);
        res.json({ success: true, message: 'Anuncio eliminado' });
    } catch (err) {
        console.error('[DELETE /ads]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

let _imgLibReady = false;
async function ensureImageLibraryTable() {
    if (_imgLibReady) return;
    await pool.query(`
        CREATE TABLE IF NOT EXISTS analisis_marketing.etl_biblioteca_imagenes (
            id SERIAL PRIMARY KEY,
            nombre VARCHAR(200) NOT NULL,
            carpeta VARCHAR(120) NOT NULL DEFAULT 'General',
            imagen_data TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(`ALTER TABLE analisis_marketing.etl_biblioteca_imagenes ADD COLUMN IF NOT EXISTS carpeta VARCHAR(120) NOT NULL DEFAULT 'General';`).catch(() => {});
    await pool.query(`
        CREATE TABLE IF NOT EXISTS analisis_marketing.etl_biblioteca_carpetas (
            id SERIAL PRIMARY KEY,
            nombre VARCHAR(120) UNIQUE NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(`INSERT INTO analisis_marketing.etl_biblioteca_carpetas (nombre) VALUES ('General') ON CONFLICT (nombre) DO NOTHING;`).catch(() => {});
    const { rowCount } = await pool.query('SELECT 1 FROM analisis_marketing.etl_biblioteca_imagenes LIMIT 1');
    if (rowCount === 0) {
        await pool.query(`
            INSERT INTO analisis_marketing.etl_biblioteca_imagenes (nombre, carpeta, imagen_data)
            SELECT DISTINCT ON (imagen_anuncio)
                   COALESCE(NULLIF(TRIM(nombre_anuncio), ''), NULLIF(TRIM(nombre_cola), ''), 'Imagen anuncio #' || id),
                   'General',
                   imagen_anuncio
            FROM analisis_marketing.etl_anuncios
            WHERE NULLIF(TRIM(imagen_anuncio), '') IS NOT NULL
        `).catch(() => {});
    }
    _imgLibReady = true;
}

// GET /api/etl/image-library — Lista de imágenes guardadas y carpetas
router.get('/image-library', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        const q = String(req.query.q || '').trim();
        const carpeta = String(req.query.carpeta || '').trim();
        const conds = [];
        const params = [];
        if (q) {
            params.push(`%${q}%`);
            conds.push(`nombre ILIKE $${params.length}`);
        }
        if (carpeta && carpeta !== '__ALL__') {
            params.push(carpeta);
            conds.push(`COALESCE(NULLIF(TRIM(carpeta), ''), 'General') = $${params.length}`);
        }
        const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
        const [r, fRes] = await Promise.all([
            pool.query(`SELECT id, nombre, COALESCE(NULLIF(TRIM(carpeta), ''), 'General') AS carpeta, imagen_data, created_at FROM analisis_marketing.etl_biblioteca_imagenes ${whereSql} ORDER BY id DESC`, params),
            pool.query(`SELECT nombre FROM analisis_marketing.etl_biblioteca_carpetas ORDER BY CASE WHEN nombre = 'General' THEN 0 ELSE 1 END, LOWER(nombre) ASC`)
        ]);
        res.json({ success: true, images: r.rows, folders: fRes.rows.map(x => x.nombre) });
    } catch (err) {
        console.error('[GET /image-library]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/image-library/folders — Crear carpeta en biblioteca
router.post('/image-library/folders', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        const nombre = String((req.body && req.body.nombre) || '').trim().slice(0, 120);
        if (!nombre) return res.status(400).json({ success: false, error: 'Nombre de carpeta requerido' });
        await pool.query(
            `INSERT INTO analisis_marketing.etl_biblioteca_carpetas (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING`,
            [nombre]
        );
        const fRes = await pool.query(`SELECT nombre FROM analisis_marketing.etl_biblioteca_carpetas ORDER BY CASE WHEN nombre = 'General' THEN 0 ELSE 1 END, LOWER(nombre) ASC`);
        res.json({ success: true, folders: fRes.rows.map(x => x.nombre), created: nombre });
    } catch (err) {
        console.error('[POST /image-library/folders]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// DELETE /api/etl/image-library/folders/:nombre — Eliminar carpeta (mueve imágenes a General)
router.delete('/image-library/folders/:nombre', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        const nombre = decodeURIComponent(req.params.nombre || '').trim();
        if (!nombre || nombre === 'General') {
            return res.status(400).json({ success: false, error: 'No se puede eliminar la carpeta General' });
        }
        await pool.query(`UPDATE analisis_marketing.etl_biblioteca_imagenes SET carpeta = 'General' WHERE carpeta = $1`, [nombre]);
        await pool.query(`DELETE FROM analisis_marketing.etl_biblioteca_carpetas WHERE nombre = $1`, [nombre]);
        res.json({ success: true });
    } catch (err) {
        console.error('[DELETE /image-library/folders]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/etl/image-library — Guardar nueva imagen en la biblioteca
router.post('/image-library', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        const { nombre, imagen_data, carpeta } = req.body || {};
        const cleanName = String(nombre || '').trim() || `Imagen ${new Date().toISOString().slice(0, 10)}`;
        const cleanFolder = String(carpeta || '').trim().slice(0, 120) || 'General';
        const validImg = validateCampaignImage(imagen_data);
        if (!validImg) {
            return res.status(400).json({ success: false, error: 'Imagen requerida (JPG, PNG o WebP < 1 MB).' });
        }
        await pool.query(
            `INSERT INTO analisis_marketing.etl_biblioteca_carpetas (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING`,
            [cleanFolder]
        );
        const existing = await pool.query(
            `SELECT id, nombre, COALESCE(NULLIF(TRIM(carpeta), ''), 'General') AS carpeta, imagen_data, created_at FROM analisis_marketing.etl_biblioteca_imagenes WHERE imagen_data = $1 LIMIT 1`,
            [validImg]
        );
        if (existing.rows.length) {
            return res.json({ success: true, image: existing.rows[0], reused: true });
        }
        const r = await pool.query(
            `INSERT INTO analisis_marketing.etl_biblioteca_imagenes (nombre, carpeta, imagen_data) VALUES ($1, $2, $3) RETURNING id, nombre, carpeta, imagen_data, created_at`,
            [cleanName, cleanFolder, validImg]
        );
        res.json({ success: true, image: r.rows[0] });
    } catch (err) {
        console.error('[POST /image-library]', err);
        res.status(400).json({ success: false, error: err.message });
    }
});

// PUT /api/etl/image-library/:id/folder — Mover imagen a otra carpeta
router.put('/image-library/:id/folder', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        const cleanFolder = String((req.body && req.body.carpeta) || '').trim().slice(0, 120) || 'General';
        await pool.query(
            `INSERT INTO analisis_marketing.etl_biblioteca_carpetas (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING`,
            [cleanFolder]
        );
        await pool.query(
            `UPDATE analisis_marketing.etl_biblioteca_imagenes SET carpeta = $1 WHERE id = $2`,
            [cleanFolder, req.params.id]
        );
        res.json({ success: true, carpeta: cleanFolder });
    } catch (err) {
        console.error('[PUT /image-library/:id/folder]', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// DELETE /api/etl/image-library/:id — Eliminar imagen de la biblioteca
router.delete('/image-library/:id', async (req, res) => {
    try {
        await ensureImageLibraryTable();
        await pool.query('DELETE FROM analisis_marketing.etl_biblioteca_imagenes WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('[DELETE /image-library/:id]', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================== BIBLIOTECA DE MEDIOS UNIFICADA (AVATARS, LOGOS, ANUNCIOS) ====================
router.get('/media-library', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureImageLibraryTable().catch(() => {});
    const [dbFilesRes, usersRes, cuentasRes, libRes, adsRes] = await Promise.all([
      pool.query(`SELECT path_key, mime_type, data, created_at FROM public.app_uploaded_files ORDER BY created_at DESC`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, nombre, foto_url, foto_thumb_url FROM public.usuarios WHERE foto_url IS NOT NULL OR foto_thumb_url IS NOT NULL`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, nombre, logo_url FROM analisis_marketing.etl_cuentas WHERE logo_url IS NOT NULL AND TRIM(logo_url) <> ''`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, nombre, COALESCE(NULLIF(TRIM(carpeta), ''), 'General') AS carpeta, imagen_data, created_at FROM analisis_marketing.etl_biblioteca_imagenes ORDER BY id DESC`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, nombre_anuncio, imagen_anuncio FROM analisis_marketing.etl_anuncios WHERE NULLIF(TRIM(imagen_anuncio), '') IS NOT NULL`).catch(() => ({ rows: [] }))
    ]);

    const usageMap = new Map();
    const addUse = (key, label) => {
      if (!key) return;
      if (!usageMap.has(key)) usageMap.set(key, []);
      usageMap.get(key).push(label);
    };
    usersRes.rows.forEach(u => {
      if (u.foto_url) addUse(u.foto_url, `Usuario: ${u.nombre}`);
      if (u.foto_thumb_url) addUse(u.foto_thumb_url, `Miniatura: ${u.nombre}`);
    });
    cuentasRes.rows.forEach(c => {
      if (c.logo_url) addUse(c.logo_url, `Cuenta: ${c.nombre}`);
    });
    const adUseMap = new Map();
    adsRes.rows.forEach(a => {
      if (!adUseMap.has(a.imagen_anuncio)) adUseMap.set(a.imagen_anuncio, []);
      adUseMap.get(a.imagen_anuncio).push(`Anuncio: ${a.nombre_anuncio || '#' + a.id}`);
    });

    const items = [];
    const seenKeys = new Set();

    // 1. Archivos persistidos en PostgreSQL (app_uploaded_files)
    dbFilesRes.rows.forEach(row => {
      seenKeys.add(row.path_key);
      const category = row.path_key.startsWith('/uploads/logos/') ? 'logos' : 'avatars';
      const buf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data || '');
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      items.push({
        key: row.path_key,
        db_id: null,
        category,
        name: path.basename(row.path_key),
        url: row.path_key,
        size_bytes: buf.length,
        hash,
        in_use_by: usageMap.get(row.path_key) || [],
        created_at: row.created_at
      });
    });

    // 2. Archivos en disco que aún no estén en app_uploaded_files
    for (const folder of ['avatars', 'logos']) {
      const dir = path.join(__dirname, '..', 'public', 'uploads', folder);
      if (!fs.existsSync(dir)) continue;
      const files = await fs.promises.readdir(dir).catch(() => []);
      for (const f of files) {
        const key = `/uploads/${folder}/${f}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const fp = path.join(dir, f);
        try {
          const st = await fs.promises.stat(fp);
          if (!st.isFile()) continue;
          const buf = await fs.promises.readFile(fp);
          const hash = crypto.createHash('sha256').update(buf).digest('hex');
          items.push({
            key,
            db_id: null,
            category: folder,
            name: f,
            url: key,
            size_bytes: st.size,
            hash,
            in_use_by: usageMap.get(key) || [],
            created_at: st.mtime
          });
        } catch (_) {}
      }
    }

    // 3. Imágenes de biblioteca de anuncios (etl_biblioteca_imagenes)
    libRes.rows.forEach(img => {
      const b64Part = String(img.imagen_data || '').split(',')[1] || '';
      const approxBytes = Math.round(b64Part.length * 0.75);
      const hash = crypto.createHash('sha256').update(String(img.imagen_data || '')).digest('hex');
      items.push({
        key: `anuncio_${img.id}`,
        db_id: img.id,
        category: 'anuncios',
        name: img.nombre,
        carpeta: img.carpeta,
        url: img.imagen_data,
        size_bytes: approxBytes,
        hash,
        in_use_by: adUseMap.get(img.imagen_data) || [],
        created_at: img.created_at
      });
    });

    // Detectar duplicados por hash SHA-256
    const hashCounts = new Map();
    items.forEach(it => hashCounts.set(it.hash, (hashCounts.get(it.hash) || 0) + 1));
    items.forEach(it => {
      it.duplicate_count = hashCounts.get(it.hash) || 1;
      it.is_duplicate = it.duplicate_count > 1;
    });

    res.json({ ok: true, items });
  } catch (err) {
    console.error('[GET /media-library]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/media-library', authMiddleware, adminOnly, async (req, res) => {
  try {
    const items = Array.isArray(req.body && req.body.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ ok: false, error: 'No se enviaron elementos a eliminar' });

    let deleted = 0;
    for (const it of items) {
      if (it.category === 'anuncios' && it.db_id) {
        await pool.query('DELETE FROM analisis_marketing.etl_biblioteca_imagenes WHERE id = $1', [it.db_id]);
        deleted++;
      } else if ((it.category === 'avatars' || it.category === 'logos') && it.key) {
        const safeKey = String(it.key);
        const safeName = path.basename(safeKey);
        const folder = it.category === 'logos' ? 'logos' : 'avatars';
        await pool.query('DELETE FROM public.app_uploaded_files WHERE path_key = $1', [safeKey]).catch(() => {});
        const diskPath = path.join(__dirname, '..', 'public', 'uploads', folder, safeName);
        if (fs.existsSync(diskPath)) {
          await fs.promises.unlink(diskPath).catch(() => {});
        }
        await pool.query('UPDATE public.usuarios SET foto_url = NULL WHERE foto_url = $1', [safeKey]).catch(() => {});
        await pool.query('UPDATE public.usuarios SET foto_thumb_url = NULL WHERE foto_thumb_url = $1', [safeKey]).catch(() => {});
        await pool.query('UPDATE analisis_marketing.etl_cuentas SET logo_url = NULL WHERE logo_url = $1', [safeKey]).catch(() => {});
        deleted++;
      }
    }
    res.json({ ok: true, deleted });
  } catch (err) {
    console.error('[DELETE /media-library]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/etl/cuentas — lista plana de cuentas distintas en el diccionario,
// para poblar el <select> de "Editar Lead > Cuenta" en el admin.
router.get('/cuentas', async (req, res) => {
    try {
        const cuentas = await listarCuentas();
        res.json({ success: true, cuentas });
    } catch (error) {
        console.error('[ETL /cuentas]', error);
        res.status(500).json({ success: false, error: error.message });
    }
});


// ==========================================
// ENDPOINTS DE CONFIGURACIÓN (ASESOR INTEGRAL)
// ==========================================

router.get('/providers', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM analisis_marketing.etl_proveedores_paquetes ORDER BY proveedor, paquete');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener proveedores' });
  }
});

router.post('/providers', async (req, res) => {
  const { proveedor, paquete, cant_productos, puntos_base, puntos_asesor_integral, categoria_servicio } = req.body;
  try {
    await pool.query(`
      INSERT INTO analisis_marketing.etl_proveedores_paquetes 
      (proveedor, paquete, cant_productos, puntos_base, puntos_asesor_integral, categoria_servicio)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (paquete) DO UPDATE SET 
      proveedor = EXCLUDED.proveedor,
      cant_productos = EXCLUDED.cant_productos,
      puntos_base = EXCLUDED.puntos_base,
      puntos_asesor_integral = EXCLUDED.puntos_asesor_integral,
      categoria_servicio = EXCLUDED.categoria_servicio
    `, [proveedor, paquete, cant_productos, puntos_base, puntos_asesor_integral, categoria_servicio]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar proveedor' });
  }
});

router.delete('/providers/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM analisis_marketing.etl_proveedores_paquetes WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al borrar proveedor' });
  }
});

router.get('/config/global', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM analisis_marketing.etl_configuracion_global LIMIT 1');
    res.json(result.rows[0] || {});
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener config global' });
  }
});

router.post('/config/global', async (req, res) => {
  const { valor_punto, meta_wireless, meta_internet, meta_video, meta_otro, meta_bono_1, valor_bono_1, meta_bono_2, valor_bono_2 } = req.body;
  try {
    await pool.query('DELETE FROM analisis_marketing.etl_configuracion_global');
    await pool.query(`
      INSERT INTO analisis_marketing.etl_configuracion_global 
      (valor_punto, meta_wireless, meta_internet, meta_video, meta_otro, meta_bono_1, valor_bono_1, meta_bono_2, valor_bono_2)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [valor_punto, meta_wireless, meta_internet, meta_video, meta_otro, meta_bono_1, valor_bono_1, meta_bono_2, valor_bono_2]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar config global' });
  }
});



router.post('/providers', async (req, res) => {
  const { proveedores } = req.body;
  if (!Array.isArray(proveedores)) return res.status(400).json({ error: 'Data invalid' });
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM analisis_marketing.etl_proveedores_paquetes'); // Replace all
    
    for (let p of proveedores) {
      await client.query(`
        INSERT INTO analisis_marketing.etl_proveedores_paquetes 
        (proveedor, paquete, cant_productos, puntos_base, puntos_asesor_integral, categoria_servicio)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [p.proveedor, p.paquete, p.cant_productos, p.puntos_base, p.puntos_asesor_integral, p.categoria_servicio]);
    }
    
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error saving bulk proveedores' });
  } finally {
    client.release();
  }
});


router.get('/liquidaciones/proyeccion', async (req, res) => {
  const { asesor, usuario_id, from, to } = req.query;
  if ((!asesor && !usuario_id) || !from || !to) return res.status(400).json({ error: 'Faltan parámetros' });

  const client = await pool.connect();
  try {
    const cfgRes = await client.query('SELECT * FROM analisis_marketing.etl_configuracion_global LIMIT 1');
    const cfg = cfgRes.rows[0] || {};
    
    // Fallbacks just in case
    cfg.meta_wireless = cfg.meta_wireless || 0;
    cfg.meta_internet = cfg.meta_internet || 0;
    cfg.meta_video = cfg.meta_video || 0;
    cfg.valor_punto = parseFloat(cfg.valor_punto || 0);
    cfg.meta_bono_1 = cfg.meta_bono_1 || 0;
    cfg.valor_bono_1 = parseFloat(cfg.valor_bono_1 || 0);
    cfg.meta_bono_2 = cfg.meta_bono_2 || 0;
    cfg.valor_bono_2 = parseFloat(cfg.valor_bono_2 || 0);

    const q = `
      WITH TargetUser AS (
        SELECT id, nombre
        FROM public.usuarios
        WHERE ($1::int IS NOT NULL AND id = $1::int)
           OR ($1::int IS NULL AND LOWER(TRIM(nombre)) = LOWER(TRIM($2)))
        LIMIT 1
      ),
      UserAliases AS (
        SELECT LOWER(TRIM(a.alias)) AS alias_clean,
               COALESCE(a.desde, DATE '1900-01-01') AS desde,
               COALESCE(a.hasta, DATE '2999-12-31') AS hasta
        FROM public.etl_asesor_alias a
        WHERE a.fuente = 'fastgem'
          AND (a.usuario_id IN (SELECT id FROM TargetUser)
               OR (NOT EXISTS (SELECT 1 FROM TargetUser) AND LOWER(TRIM(a.alias)) = LOWER(TRIM($2))))
      )
      SELECT 
        f.extra_data->>'WO Status' as status,
        f.extra_data->>'Provider' as provider,
        f.extra_data->>'Package' as package,
        pp.categoria_servicio,
        pp.puntos_base,
        pp.puntos_asesor_integral,
        pp.cant_productos
      FROM analisis_marketing.fastgem f
      LEFT JOIN analisis_marketing.etl_proveedores_paquetes pp 
        ON f.extra_data->>'Provider' = pp.proveedor 
        AND f.extra_data->>'Package' = pp.paquete
      WHERE 
        EXISTS (
          SELECT 1 FROM UserAliases ua
          WHERE ua.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
            AND COALESCE(NULLIF(f.extra_data->>'WO Sale Date', '')::date, f.fecha::date) BETWEEN ua.desde AND ua.hasta
        )
        AND COALESCE(NULLIF(f.extra_data->>'WO Sale Date', '')::date, f.fecha::date) >= $3::date
        AND COALESCE(NULLIF(f.extra_data->>'WO Sale Date', '')::date, f.fecha::date) <= $4::date
    `;
    const result = await client.query(q, [usuario_id ? parseInt(usuario_id, 10) : null, asesor || '', from, to]);
    
    let total_wireless = 0, total_internet = 0, total_video = 0, total_otro = 0;
    let ventas_completadas = 0, ventas_pendientes = 0, ventas_canceladas = 0, ventas_chargebacks = 0;
    let puntos_acumulados = 0;
    
    // First pass: counts and WIVO
    result.rows.forEach(r => {
      const st = (r.status || '').trim();
      if(st === 'Completed') {
        ventas_completadas++;
        if(r.categoria_servicio === 'WIRELESS') total_wireless += (r.cant_productos || 1);
        else if(r.categoria_servicio === 'INTERNET') total_internet += (r.cant_productos || 1);
        else if(r.categoria_servicio === 'VIDEO') total_video += (r.cant_productos || 1);
        else total_otro += (r.cant_productos || 1);
      } else if (st === 'Cancelled') {
        ventas_canceladas++;
      } else if (st === 'Chargeback') {
        ventas_chargebacks++;
      } else {
        ventas_pendientes++;
      }
    });
    
    const isWivo = (total_wireless >= cfg.meta_wireless && 
                    total_internet >= cfg.meta_internet && 
                    total_video >= cfg.meta_video);
                    
    // Second pass: points
    result.rows.forEach(r => {
      const st = (r.status || '').trim();
      if(st === 'Completed') {
        if(isWivo) {
          puntos_acumulados += (r.puntos_asesor_integral || 0);
        } else {
          puntos_acumulados += (r.puntos_base || 0);
        }
      }
    });
    
    let puntos_valor_usd = puntos_acumulados * cfg.valor_punto;
    
    let bono_alcanzado = false;
    let valor_bono_usd = 0;
    if(cfg.meta_bono_2 > 0 && puntos_acumulados >= cfg.meta_bono_2) {
      bono_alcanzado = true;
      valor_bono_usd = cfg.valor_bono_2;
    } else if (cfg.meta_bono_1 > 0 && puntos_acumulados >= cfg.meta_bono_1) {
      bono_alcanzado = true;
      valor_bono_usd = cfg.valor_bono_1;
    }
    
    let total_historico = ventas_completadas + ventas_chargebacks; 
    let porcentaje_chargeback = total_historico > 0 ? ((ventas_chargebacks / total_historico) * 100).toFixed(1) : 0;
    
    res.json({
      ventas_completadas, total_puntos: puntos_acumulados, puntos_valor_usd,
      bono_alcanzado, valor_bono_usd, porcentaje_chargeback,
      total_wireless, total_internet, total_video, total_otro,
      ventas_pendientes, ventas_canceladas, ventas_chargebacks
    });
    
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error calculating projection' });
  } finally {
    client.release();
  }
});

// =====================================================================
// DATASETS REALES DE POSTGRESQL PARA EL DASHBOARD (LOOKER REPLICAS)
// =====================================================================
let cachedFg = null;
let lastFgTime = 0;

// GET /api/etl/team-leaders-ventas — Líderes configurados con rol TEAM LEADER del área de VENTAS (con su foto y grupo de cruce)
router.get('/team-leaders-ventas', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT u.id, u.nombre, u.email, u.area, u.ubicacion, u.lead_rep, u.foto_url, u.foto_thumb_url, u.activo,
             p.rol_sistema,
             (
               SELECT v.lead_rep
               FROM public.etl_usuario_leadrep_vigencia v
               WHERE v.usuario_id = u.id
               ORDER BY v.hasta NULLS FIRST, v.desde DESC NULLS LAST, v.id DESC
               LIMIT 1
             ) AS vigencia_lead_rep
      FROM public.usuarios u
      JOIN public.usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
      WHERE COALESCE(u.archivado, FALSE) = FALSE
        AND u.activo = TRUE
        AND p.rol_sistema = 'team_leader'
        AND UPPER(COALESCE(u.area, 'VENTAS')) LIKE '%VENTA%'
      ORDER BY u.activo DESC, u.nombre ASC
    `);
    const leaders = r.rows.map((row) => ({
      usuario_id: row.id,
      nombre: row.nombre,
      lead_rep: (row.vigencia_lead_rep || row.lead_rep || row.nombre || '').trim(),
      area: row.area || 'Ventas',
      ubicacion: row.ubicacion || 'Cali',
      foto_url: row.foto_url || null,
      foto_thumb_url: row.foto_thumb_url || null,
      activo: !!row.activo
    }));
    res.json({ ok: true, leaders });
  } catch (err) {
    console.error('[ETL Team Leaders Ventas] Error:', err);
    res.status(500).json({ ok: false, error: 'Error consultando Team Leaders de Ventas' });
  }
});

// GET /api/etl/user-photos — Mapa de miniaturas (foto_thumb_url || foto_url) para TODOS los usuarios activos (líderes y asesores)
router.get('/user-photos', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT u.id, u.nombre, u.lead_rep, u.foto_url, u.foto_thumb_url,
             EXISTS (
               SELECT 1 FROM public.usuario_permisos_sistemas p
                WHERE p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
                  AND p.rol_sistema = 'team_leader' AND COALESCE(p.activo, TRUE)
             ) AS is_leader,
             COALESCE(
               (SELECT json_agg(DISTINCT a.alias) FROM public.etl_asesor_alias a WHERE a.usuario_id = u.id),
               '[]'::json
             ) AS aliases
      FROM public.usuarios u
      WHERE COALESCE(u.archivado, FALSE) = FALSE
        AND u.activo = TRUE
        AND (u.foto_url IS NOT NULL OR u.foto_thumb_url IS NOT NULL)
    `);
    res.json({ ok: true, users: r.rows });
  } catch (err) {
    console.error('[ETL User Photos] Error:', err);
    res.status(500).json({ ok: false, error: 'Error consultando fotos de usuarios' });
  }
});

router.get('/fastgem-real', async (req, res) => {
  try {
    await ensureAliasVigenciaTable();
    const force = req.query.refresh === '1';
    const fromParam = (req.query.from || '2025-01-01').slice(0, 10);
    const now = Date.now();
    const cacheKey = `fg_${fromParam}`;
    if (!force && cachedFg && cachedFg[cacheKey] && (now - (lastFgTime[cacheKey] || 0) < 600000)) {
      return res.json(cachedFg[cacheKey]);
    }

    const q = `
      WITH ${buildMappingCtes()}
      SELECT * FROM (
        SELECT DISTINCT ON (f.id)
          f.fecha,
          TO_CHAR(f.fecha, 'YYYY-MM-DD') as d,
          CASE WHEN uf.usuario_id IS NOT NULL
               THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), 'OTRO')
               ELSE 'OTRO'
          END as lead,
          COALESCE(uf.user_name, 'OTRO') as rep,
          COALESCE(m.cuenta, 'OTRO') as cuenta,
          COALESCE(m.campana, 'OTRO') as campaign,
          COALESCE(NULLIF(TRIM(f.producto), ''), NULLIF(TRIM(f.extra_data->>'Package'), ''), 'Sin paquete') as pkg,
          COALESCE(NULLIF(TRIM(f.estado), ''), NULLIF(TRIM(f.extra_data->>'WO Status'), ''), 'Pending') as status,
          COALESCE(NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Clientes', ''), '[^0-9]', '', 'g'), '')::int, 1) as cli,
          CASE
            WHEN NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Productos', ''), '[^0-9]', '', 'g'), '') IS NOT NULL
              THEN regexp_replace(f.extra_data->>'Cant. Productos', '[^0-9]', '', 'g')::int
            WHEN UPPER(COALESCE(f.extra_data->>'Provider', '')) = 'AT&T WIRELESS'
                 AND COALESCE(f.extra_data->>'Package', '') ~ '^[0-9]+'
              THEN COALESCE(NULLIF(regexp_replace(LEFT(f.extra_data->>'Package', 2), '[^0-9]', '', 'g'), '')::int, 1)
            ELSE 1
          END as prod,
          COALESCE(NULLIF(TRIM(f.extra_data->>'City'), ''), 'Unknown') || ', ' || COALESCE(NULLIF(TRIM(f.extra_data->>'US State'), ''), 'US') as city,
          COALESCE(NULLIF(TRIM(f.extra_data->>'US State'), ''), 'US') as st,
          EXTRACT(HOUR FROM COALESCE(NULLIF(f.extra_data->>'WO Created Date', '')::timestamp, f.fecha::timestamp))::int as hour
        FROM analisis_marketing.fastgem f
        LEFT JOIN MapFastgem m ON m.alias_clean = COALESCE(
          NULLIF(LOWER(TRIM(f.campana_cruda)), ''),
          NULLIF(LOWER(TRIM(f.campana)), ''),
          LOWER(TRIM(COALESCE(f.extra_data->>'Campaign', '')))
        ) AND f.fecha::date BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
          AND f.fecha::date BETWEEN uf.desde AND uf.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
          AND f.fecha::date BETWEEN lr.desde AND lr.hasta
        WHERE f.fecha >= $1::date AND f.fecha <= CURRENT_DATE + INTERVAL '1 day'
          AND COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
          AND COALESCE(TRIM(f.extra_data->>'Cuenta'), '') <> 'OTRO'
          AND f.cliente_id ~ '^[0-9]+$'
        ORDER BY f.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
      ) sub
      ORDER BY sub.fecha ASC
    `;
    const result = await pool.query(q, [fromParam]);
    const records = result.rows;
    const dates = records.map(r => r.d).filter(Boolean);
    const minDate = dates[0] || fromParam;
    const maxDate = dates[dates.length - 1] || '2026-11-20';

    if (!cachedFg || typeof cachedFg !== 'object') cachedFg = {};
    if (!lastFgTime || typeof lastFgTime !== 'object') lastFgTime = {};
    cachedFg[cacheKey] = { ok: true, count: records.length, minDate, maxDate, records };
    lastFgTime[cacheKey] = now;
    res.json(cachedFg[cacheKey]);
  } catch (err) {
    console.error('[ETL Fastgem Real] Error:', err);
    res.status(500).json({ ok: false, error: 'Error al consultar órdenes Fastgem' });
  }
});

let cachedFl = null;
let lastFlTime = 0;

router.get('/fastgem-leads-real', async (req, res) => {
  try {
    await ensureAliasVigenciaTable();
    const force = req.query.refresh === '1';
    const fromParam = (req.query.from || '2026-01-01').slice(0, 10);
    const now = Date.now();
    const cacheKey = `fl_${fromParam}`;
    if (!force && cachedFl && cachedFl[cacheKey] && (now - (lastFlTime[cacheKey] || 0) < 600000)) {
      return res.json(cachedFl[cacheKey]);
    }

    const q = `
      WITH ${buildMappingCtes()}
      SELECT * FROM (
        SELECT DISTINCT ON (l.id)
          l.created_date,
          TO_CHAR(l.created_date, 'YYYY-MM-DD') as d,
          COALESCE(m.cuenta, 'OTRO') as cuenta,
          COALESCE(m.campana, 'OTRO') as campaign,
          COALESCE(uf.user_name, 'OTRO') as rep,
          CASE WHEN uf.usuario_id IS NOT NULL
               THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), 'OTRO')
               ELSE 'OTRO'
          END as lead,
          COALESCE(NULLIF(TRIM(l.extra_data->>'State'), ''), NULLIF(TRIM(l.extra_data->>'State_'), ''), 'US') as st,
          COALESCE(NULLIF(TRIM(l.extra_data->>'City'), ''), 'Unknown') as city,
          CASE WHEN COALESCE(NULLIF(TRIM(l.extra_data->>'Converted'), ''), '') != '' THEN 1 ELSE 0 END as conv,
          l.extra_data->>'Proveedor solicitado/Keyword' as prov_raw,
          l.extra_data->>'Tipo de llamada/ Type of call' as tipo_raw
        FROM analisis_marketing.leads_fastgem l
        LEFT JOIN MapFastgem m ON m.alias_clean = LOWER(TRIM(l.campaign))
          AND l.created_date::date BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(l.rep), ''), l.extra_data->>'Rep')))
          AND l.created_date::date BETWEEN uf.desde AND uf.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
          AND l.created_date::date BETWEEN lr.desde AND lr.hasta
        WHERE l.created_date >= $1::date AND l.created_date <= CURRENT_DATE + INTERVAL '1 day'
        ORDER BY l.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
      ) sub
      ORDER BY sub.created_date ASC
    `;
    const result = await pool.query(q, [fromParam]);
    const records = result.rows;
    const dates = records.map(r => r.d).filter(Boolean);
    const minDate = dates[0] || fromParam;
    const maxDate = dates[dates.length - 1] || '2026-11-20';

    if (!cachedFl || typeof cachedFl !== 'object') cachedFl = {};
    if (!lastFlTime || typeof lastFlTime !== 'object') lastFlTime = {};
    cachedFl[cacheKey] = { ok: true, count: records.length, minDate, maxDate, records };
    lastFlTime[cacheKey] = now;
    res.json(cachedFl[cacheKey]);
  } catch (err) {
    console.error('[ETL Leads Fastgem Real] Error:', err);
    res.status(500).json({ ok: false, error: 'Error al consultar leads Fastgem' });
  }
});

let cachedRc = null;
let lastRcTime = 0;

router.get('/ring-central-real', async (req, res) => {
  try {
    await ensureAliasVigenciaTable();
    const force = req.query.refresh === '1';
    const fromParam = (req.query.from || '2026-05-01').slice(0, 10);
    const now = Date.now();
    const cacheKey = `rc_${fromParam}`;
    if (!force && cachedRc && cachedRc[cacheKey] && (now - (lastRcTime[cacheKey] || 0) < 600000)) {
      return res.json(cachedRc[cacheKey]);
    }

    const q = `
      WITH ${buildMappingCtes()},
      DedupedRc AS (
        SELECT DISTINCT ON (
          COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text)
        )
          rc.fecha,
          rc.hora,
          rc.queue_name,
          rc.campana_cruda,
          rc.nombre,
          rc.asesor,
          rc.resultado,
          rc.duracion_seg,
          rc.extra_data
        FROM analisis_marketing.ring_central rc
        WHERE rc.fecha >= $1::date AND rc.fecha <= CURRENT_DATE + INTERVAL '1 day'
          AND COALESCE(TRIM(rc.direccion), '') <> 'Internal'
          AND LOWER(COALESCE(NULLIF(TRIM(rc.resultado), ''), 'answered')) = 'answered'
        ORDER BY
          COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text),
          COALESCE(rc.duracion_seg, 0) DESC,
          rc.id DESC
      ),
      RawGrouped AS (
        SELECT
          rc.fecha::date AS fecha_d,
          TO_CHAR(rc.fecha, 'YYYY-MM-DD') AS d,
          LEAST(23, GREATEST(0, (${rcLocalHourSql('rc')}))) AS h,
          COALESCE(rc.queue_name, rc.campana_cruda, 'Sin queue') AS queue,
          LOWER(TRIM(rc.campana_cruda)) AS camp_clean,
          LOWER(TRIM(COALESCE(rc.queue_name, rc.campana_cruda, ''))) AS queue_clean,
          LOWER(TRIM(rc.nombre)) AS nombre_clean,
          LOWER(TRIM(rc.asesor)) AS asesor_clean,
          COALESCE(rc.resultado, 'Answered') AS res,
          COUNT(*)::int AS cnt,
          SUM(COALESCE(rc.duracion_seg, 0))::int AS dur
        FROM DedupedRc rc
        GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
      ),
      Matched AS (
        SELECT DISTINCT ON (rg.fecha_d, rg.h, rg.queue, rg.camp_clean, rg.nombre_clean, rg.asesor_clean, rg.res)
          rg.fecha_d,
          rg.d,
          rg.h,
          COALESCE(m.cuenta, 'OTRO') AS cuenta,
          COALESCE(m.campana, 'OTRO') AS camp,
          rg.queue,
          COALESCE(ur1.user_name, ur2.user_name, 'OTRO') AS rep,
          CASE WHEN COALESCE(ur1.usuario_id, ur2.usuario_id) IS NOT NULL
               THEN COALESCE(lr.lead_rep, NULLIF(TRIM(COALESCE(ur1.default_lead_rep, ur2.default_lead_rep)), ''), 'OTRO')
               ELSE 'OTRO'
          END AS lead,
          rg.res,
          rg.cnt,
          rg.dur
        FROM RawGrouped rg
        LEFT JOIN MapRing m ON (m.alias_clean = rg.camp_clean OR m.alias_clean = rg.queue_clean)
          AND rg.fecha_d BETWEEN m.desde AND m.hasta
        LEFT JOIN MapUserRing ur1 ON ur1.alias_clean = rg.nombre_clean
          AND rg.fecha_d BETWEEN ur1.desde AND ur1.hasta
        LEFT JOIN MapUserRing ur2 ON ur1.usuario_id IS NULL
          AND ur2.alias_clean = rg.asesor_clean
          AND rg.fecha_d BETWEEN ur2.desde AND ur2.hasta
        LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = COALESCE(ur1.usuario_id, ur2.usuario_id)
          AND rg.fecha_d BETWEEN lr.desde AND lr.hasta
        ORDER BY rg.fecha_d, rg.h, rg.queue, rg.camp_clean, rg.nombre_clean, rg.asesor_clean, rg.res,
                 (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
                 (COALESCE(ur1.hasta, ur2.hasta) - COALESCE(ur1.desde, ur2.desde)) ASC,
                 COALESCE(ur1.desde, ur2.desde) DESC,
                 (lr.hasta - lr.desde) ASC, lr.desde DESC
      )
      SELECT
        d, h, cuenta, camp, queue, rep, lead, res,
        SUM(cnt)::int AS cnt,
        SUM(dur)::int AS dur
      FROM Matched
      GROUP BY fecha_d, d, h, cuenta, camp, queue, rep, lead, res
      ORDER BY fecha_d ASC
    `;
    const result = await pool.query(q, [fromParam]);
    const records = result.rows;
    const dates = records.map(r => r.d).filter(Boolean);
    const minDate = dates[0] || fromParam;
    const maxDate = dates[dates.length - 1] || '2026-11-20';

    if (!cachedRc || typeof cachedRc !== 'object') cachedRc = {};
    if (!lastRcTime || typeof lastRcTime !== 'object') lastRcTime = {};
    cachedRc[cacheKey] = { ok: true, count: records.length, minDate, maxDate, records };
    lastRcTime[cacheKey] = now;
    res.json(cachedRc[cacheKey]);
  } catch (err) {
    console.error('[ETL Ring Central Real] Error:', err);
    res.status(500).json({ ok: false, error: 'Error al consultar llamadas Ring Central' });
  }
});

router.invalidateAllEtlCaches = invalidateAllEtlCaches;
module.exports = router;
