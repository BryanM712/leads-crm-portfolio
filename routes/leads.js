const express = require('express');
const { query, transaction } = require('../db');
const { broadcastEvent } = require('./events');
const { authMiddleware, adminOnly, teamLeaderOrAdmin, tieneRolAdmin } = require('../middleware');
const { syncLeadUpdateToSheets } = require('../sheets');
const { siguienteParaPrioridadConRegla, combinarReglasLeads, construirFiltroRegla, DISPONIBLE } = require('../cola');
const { normalizarTelefono } = require('../telefono');

const router = express.Router();

// Filtro de leads, compartido por el listado y la descarga.
//
// Vivia dentro del GET, y la descarga habria tenido que replicarlo. Dos copias
// del mismo filtro se separan en cuanto alguien toca una: el CSV dejaria de
// coincidir con lo que hay en pantalla, que es exactamente lo unico que el boton
// de descarga promete. Con una sola funcion no pueden discrepar.
//
// Incluye tambien la restriccion por rol, asi que la descarga hereda los mismos
// limites que el listado: un asesor solo puede bajarse sus leads, y un team
// leader los de su grupo. Ninguna ruta puede saltarselo por descuido.
async function construirFiltroLeads(req) {
  const { estado, search, cuenta, campaign, advisor, from, to } = req.query;

  // tieneRolAdmin cubre las dos grafias del rol ('admin' y 'administrador').
  // Con la comparacion literal, un administrador cuya fila dijera 'admin'
  // caia en la rama de asesor y solo veia los leads asignados a el.
  const isManager = (tieneRolAdmin(req.user) || req.user.rol === 'team_leader') && req.query.view !== 'advisor';
  const isTeamLeader = req.user.rol === 'team_leader' && req.query.view !== 'advisor';

  let sqlWhere = isManager ? 'WHERE 1=1' : 'WHERE l.assigned_to = $1';
  let params = isManager ? [] : [req.user.id];

  // Restricción para Team Leader: Solo ver leads de su mismo equipo (lead_rep o grupo) y los sin asignar
  if (isTeamLeader) {
    let tlLeadRep = req.user.lead_rep || null;
    let regla = null;
    try {
      const tlCfg = await query(
        `SELECT u.lead_rep,
                g.cuentas_permitidas AS grupo_cuentas,
                g.campanas_permitidas AS grupo_campanas,
                g.activo AS grupo_regla_activa
         FROM usuarios u
         LEFT JOIN grupo_reglas_leads g ON g.lead_rep = u.lead_rep AND g.activo = TRUE
         WHERE u.id = $1`,
        [req.user.id]
      );
      if (tlCfg.rowCount > 0) {
        tlLeadRep = tlCfg.rows[0].lead_rep || tlLeadRep;
        regla = combinarReglasLeads({
          grupo_cuentas: tlCfg.rows[0].grupo_cuentas,
          grupo_campanas: tlCfg.rows[0].grupo_campanas,
          grupo_regla_activa: tlCfg.rows[0].grupo_regla_activa
        });
      }
    } catch (_) {}

    if (tlLeadRep) {
      const parenMatch = tlLeadRep.match(/\(([^)]+)\)/);
      const grupoMatch = tlLeadRep.match(/GRUPO\s+\w+/i);
      const tag = parenMatch ? parenMatch[1].trim() : (grupoMatch ? grupoMatch[0].trim() : null);
      if (tag) {
        params = [tlLeadRep, `%${tag}%`, req.user.id];
        const fRegla = construirFiltroRegla(regla, params.length + 1, 'l.');
        params.push(...fRegla.params);
        const unassignedCond = fRegla.sqlClause ? `(l.assigned_to IS NULL${fRegla.sqlClause})` : 'l.assigned_to IS NULL';
        sqlWhere = `WHERE (u.lead_rep = $1 OR u.lead_rep ILIKE $2 OR l.assigned_to = $3 OR ${unassignedCond})`;
      } else {
        params = [tlLeadRep, req.user.id];
        const fRegla = construirFiltroRegla(regla, params.length + 1, 'l.');
        params.push(...fRegla.params);
        const unassignedCond = fRegla.sqlClause ? `(l.assigned_to IS NULL${fRegla.sqlClause})` : 'l.assigned_to IS NULL';
        sqlWhere = `WHERE (u.lead_rep = $1 OR l.assigned_to = $2 OR ${unassignedCond})`;
      }
    } else {
      params = [req.user.id];
      sqlWhere = `WHERE (l.assigned_to = $1 OR l.assigned_to IS NULL)`;
    }
  }

  if (estado) {
    params.push(estado);
    sqlWhere += ` AND l.estado = $${params.length}`;
  } else if (req.query.hide_completed === '1') {
    sqlWhere += ` AND COALESCE(l.estado, 'pendiente') <> 'completado'`;
  }

  if (advisor) {
    params.push(advisor);
    sqlWhere += ` AND l.assigned_to = $${params.length}`;
  }

  // Estado de contacto: 'sin_llamar' cubre también los que nunca se tocaron
  if (req.query.attempt_status) {
    params.push(req.query.attempt_status);
    sqlWhere += ` AND COALESCE(l.attempt_status, 'sin_llamar') = $${params.length}`;
  }

  // Número de intento. 'sin_intento' son los que nunca pasaron por la cola:
  // recién llegados del sync o cargados a mano.
  if (req.query.numero_intento) {
    if (req.query.numero_intento === 'sin_intento') {
      sqlWhere += ' AND l.numero_intento IS NULL';
    } else {
      params.push(req.query.numero_intento);
      sqlWhere += ` AND l.numero_intento = $${params.length}`;
    }
  }

  // Resultado del cierre. 'sin_resultado' son los que siguen abiertos.
  if (req.query.resultado) {
    if (req.query.resultado === 'sin_resultado') {
      sqlWhere += " AND (l.resultado IS NULL OR l.resultado = '')";
    } else {
      params.push(req.query.resultado);
      sqlWhere += ` AND l.resultado = $${params.length}`;
    }
  }

  if (campaign) {
    params.push(`%${campaign}%`);
    sqlWhere += ` AND l.campaign ILIKE $${params.length}`;
  }

  if (cuenta) {
    params.push(cuenta);
    sqlWhere += ` AND l.cuenta = $${params.length}`;
  }

  if (search) {
    params.push(`%${search}%`);
    const pIdx = params.length;
    sqlWhere += ` AND (l.full_name ILIKE $${pIdx} OR l.phone ILIKE $${pIdx} OR l.campaign ILIKE $${pIdx})`;
  }

  // Rango por la misma fecha que muestra la tabla
  if (from) {
    params.push(from);
    sqlWhere += ` AND COALESCE(l.lead_date, l.created_at)::date >= $${params.length}::date`;
  }
  if (to) {
    params.push(to);
    sqlWhere += ` AND COALESCE(l.lead_date, l.created_at)::date <= $${params.length}::date`;
  }

  return { sqlWhere, params };
}

function clasificarColumnaPipeline(lead) {
  const res = String(lead.resultado || '').trim().toLowerCase();
  const est = String(lead.estado || 'pendiente').trim().toLowerCase();
  const att = String(lead.attempt_status || 'sin_llamar').trim().toLowerCase();

  if (res === 'venta') return 'venta';
  if (res === 'no_califica') return 'no_califica';
  if (res === 'no_interesado') return 'no_interesa';
  if (est === 'volver_llamar') return 'volver_llamar';
  if (att === 'buzon' || att === 'no_contesta') return 'buzon';
  return 'nuevos_leads';
}

function normalizarDigitosTel(raw) {
  const d = String(raw || '').replace(/[^0-9]/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

// El orden tambien se comparte: bajar el CSV ordenado distinto de como esta la
// pantalla desconcierta casi tanto como bajar otras filas.
function ordenLeads(sortCol, sortDir) {
  const allowedSortCols = ['full_name', 'phone', 'campaign', 'cuenta', 'advisor_name', 'attempt_status', 'estado', 'resultado', 'created_at', 'lead_date', 'numero_intento'];
  if (sortCol && allowedSortCols.includes(sortCol)) {
    const dir = sortDir === 'DESC' ? 'DESC' : 'ASC';
    // lead_date puede venir vacío; la tabla muestra created_at en ese caso,
    // así que se ordena por el mismo valor que ve el usuario.
    const col = sortCol === 'advisor_name' ? 'u.nombre'
      : sortCol === 'lead_date' ? 'COALESCE(l.lead_date, l.created_at)'
      : `l.${sortCol}`;
    return `ORDER BY ${col} ${dir} NULLS LAST`;
  }
  return `
    ORDER BY
      CASE l.estado WHEN 'pendiente' THEN 0 WHEN 'volver_llamar' THEN 1 ELSE 2 END,
      l.created_at ASC
  `;
}

// GET /api/leads/unassigned-count — Badge del admin: cuantos leads tiene la cola.
//
// Hotfix 2026-10-05: el endpoint original referenciaba `db.query` (no
// importado), la columna `asesor_id` (en realidad `assigned_to`) y `status`
// (en realidad `estado`). Nunca funciono; solo salio a la luz al desplegar
// v1.21.0 cuando el admin empezo a abrir la pestana que lo invoca.
// Se reescribe para que use el mismo predicado DISPONIBLE que la cola real,
// de modo que si aqui sale 0, la cola esta de verdad vacia.
router.get('/unassigned-count', authMiddleware, async (req, res) => {
  try {
    const r = await query(`SELECT COUNT(*)::int AS n FROM leads WHERE ${DISPONIBLE}`);
    res.json({ count: r.rows[0].n });
  } catch (err) {
    console.error('Error count unassigned:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

const HAS_AD_DETAILS_SQL = `
  EXISTS (
    SELECT 1
    FROM analisis_marketing.etl_mapeo_cuentas m
    LEFT JOIN analisis_marketing.etl_anuncios a ON a.mapeo_id = m.id
    WHERE (
      LOWER(TRIM(m.campana)) = LOWER(TRIM(COALESCE(l.campaign, '')))
      OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(m.alias_google_ads, '[]'::jsonb)) x WHERE LOWER(TRIM(x)) = LOWER(TRIM(COALESCE(l.campaign, ''))))
      OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(m.alias_meta, '[]'::jsonb)) x WHERE LOWER(TRIM(x)) = LOWER(TRIM(COALESCE(l.campaign, ''))))
    )
    AND (
      NULLIF(TRIM(COALESCE(a.imagen_anuncio, m.imagen_anuncio, '')), '') IS NOT NULL
      OR NULLIF(TRIM(COALESCE(a.descripcion, '')), '') IS NOT NULL
    )
  ) AS has_ad_details
`;

router.get('/', authMiddleware, async (req, res) => {
  try {
    const { page = 1, limit = 50, sortCol, sortDir } = req.query;
    const safeLimit = Math.min(parseInt(limit) || 50, 500);
    const offset = (page - 1) * safeLimit;

    const { sqlWhere, params } = await construirFiltroLeads(req);
    const orderByClause = ordenLeads(sortCol, sortDir);

    params.push(Number(safeLimit), Number(offset));
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const sql = `
      SELECT l.*, u.nombre as advisor_name, ${HAS_AD_DETAILS_SQL}
      FROM leads l
      LEFT JOIN usuarios u ON l.assigned_to = u.id
      ${sqlWhere}
      ${orderByClause}
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `;

    const result = await query(sql, params);
    res.json({ leads: result.rows });
  } catch (err) {
    console.error('[LEADS GET ERROR]', err);
    res.status(500).json({ error: 'Error consultando los leads' });
  }
});

// Un campo de CSV. Se entrecomilla solo si hace falta, y las comillas internas
// se duplican, que es como lo espera Excel. Sin esto, un nombre con punto y coma
// o una nota con un salto de linea parten la fila y desplazan todo lo demas.
function csvCampo(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /["\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// GET /api/leads/pipeline — Tablero Kanban deduplicado por cliente + métricas de embudo
router.get('/pipeline', authMiddleware, async (req, res) => {
  try {
    const { sqlWhere, params } = await construirFiltroLeads(req);
    const colLimit = Math.min(250, Math.max(20, parseInt(req.query.colLimit, 10) || 80));

    const sql = `
      SELECT
        l.id,
        l.full_name,
        l.phone,
        l.email,
        l.city,
        l.campaign,
        l.cuenta,
        l.platform,
        l.assigned_to,
        u.nombre AS advisor_name,
        COALESCE(l.attempt_status, 'sin_llamar') AS attempt_status,
        l.numero_intento,
        COALESCE(l.estado, 'pendiente') AS estado,
        l.resultado,
        l.sale_amount,
        l.recall_date,
        COALESCE(l.lead_date, l.created_at) AS effective_date,
        l.lead_date,
        l.created_at,
        l.updated_at
      FROM leads l
      LEFT JOIN usuarios u ON l.assigned_to = u.id
      ${sqlWhere}
      ORDER BY COALESCE(l.lead_date, l.created_at) DESC NULLS LAST, l.id DESC
    `;

    const [result, groupRulesRes] = await Promise.all([
      query(sql, params),
      query(`SELECT lead_rep, COALESCE(cuentas_permitidas, '[]'::jsonb) AS cuentas_permitidas, COALESCE(max_intentos, 4) AS max_intentos FROM grupo_reglas_leads WHERE activo = TRUE`).catch(() => ({ rows: [] }))
    ]);
    const allRows = result.rows || [];
    const maxIntentosByCuenta = {};
    for (const gr of (groupRulesRes.rows || [])) {
      const parsedMax = parseInt(gr.max_intentos, 10);
      const mInt = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 4;
      const cList = Array.isArray(gr.cuentas_permitidas) ? gr.cuentas_permitidas : [];
      for (const c of cList) {
        if (c) maxIntentosByCuenta[String(c).trim().toUpperCase()] = mInt;
      }
    }

    // Deduplicar por teléfono limpio (10 dígitos finales) para que no existan tarjetas duplicadas del mismo cliente
    const uniqueByClient = new Map();
    let duplicatesCollapsed = 0;

    for (const r of allRows) {
      const telKey = normalizarDigitosTel(r.phone);
      const clientKey = telKey.length >= 7 ? `TEL:${telKey}` : `ID:${r.id}`;
      if (!uniqueByClient.has(clientKey)) {
        uniqueByClient.set(clientKey, {
          ...r,
          duplicate_count: 1,
          merged_ids: [r.id]
        });
      } else {
        duplicatesCollapsed++;
        const primary = uniqueByClient.get(clientKey);
        primary.duplicate_count++;
        primary.merged_ids.push(r.id);
        // Si el registro más reciente estaba sin llamar pero uno anterior tuvo venta o intento, preservar nombre/campaña si faltaban
        if (!primary.full_name && r.full_name) primary.full_name = r.full_name;
        if (!primary.campaign && r.campaign) primary.campaign = r.campaign;
        if (!primary.cuenta && r.cuenta) primary.cuenta = r.cuenta;
      }
    }

    const dedupLeads = Array.from(uniqueByClient.values());

    // Calcular las 4 etapas del Embudo "ESTADO DE CONTACTO":
    // 1. NUEVOS LEADS (attempt_status = sin_llamar y no vendidos)
    // 2. LEADS NO CONTACTADOS (attempt_status IN ('buzon', 'no_contesta'))
    // 3. LEADS CONTACTADOS (attempt_status IN ('contesta', 'contesto', 'otro') o resultado IN ('no_interesado','no_califica','venta','prospecto'))
    // 4. VENTAS (resultado = 'venta')
    let funnelNuevos = 0;
    let funnelNoContactados = 0;
    let funnelContactados = 0;
    let funnelVentas = 0;

    // 7 días atrás para el badge "+X esta semana" como en la referencia
    const sevenDaysAgo = Date.now() - 7 * 86400000;
    let weekNuevos = 0;
    let weekNoContactados = 0;
    let weekContactados = 0;
    let weekVentas = 0;

    const columns = {
      nuevos_leads:  { key: 'nuevos_leads',  label: 'Nuevos leads',    total: 0, items: [] },
      volver_llamar: { key: 'volver_llamar', label: 'Volver a llamar', total: 0, items: [] },
      buzon:         { key: 'buzon',         label: 'Buzón',           total: 0, items: [] },
      no_interesa:   { key: 'no_interesa',   label: 'No interesa',     total: 0, items: [] },
      no_califica:   { key: 'no_califica',   label: 'No califica',     total: 0, items: [] },
      venta:         { key: 'venta',         label: 'Venta',           total: 0, items: [] }
    };

    for (const lead of dedupLeads) {
      const att = String(lead.attempt_status || 'sin_llamar').toLowerCase();
      const resVal = String(lead.resultado || '').toLowerCase();
      const dtMs = lead.effective_date ? new Date(lead.effective_date).getTime() : 0;
      const isThisWeek = dtMs >= sevenDaysAgo;

      const isSale = resVal === 'venta';
      const isContacted = isSale || att === 'contesta' || att === 'contesto' || resVal === 'no_interesado' || resVal === 'no_califica' || resVal === 'prospecto';
      const isNotContacted = !isContacted && (att === 'buzon' || att === 'no_contesta');

      if (isSale) {
        funnelVentas++;
        if (isThisWeek) weekVentas++;
      }
      if (isContacted) {
        funnelContactados++;
        if (isThisWeek) weekContactados++;
      } else if (isNotContacted) {
        funnelNoContactados++;
        if (isThisWeek) weekNoContactados++;
      } else {
        funnelNuevos++;
        if (isThisWeek) weekNuevos++;
      }

      const stageKey = clasificarColumnaPipeline(lead);
      const col = columns[stageKey] || columns.nuevos_leads;
      col.total++;
      if (col.items.length < colLimit) {
        const cuentaKey = String(lead.cuenta || '').trim().toUpperCase();
        col.items.push({
          ...lead,
          pipeline_stage: stageKey,
          max_intentos: maxIntentosByCuenta[cuentaKey] || 4
        });
      }
    }

    res.json({
      ok: true,
      totalRaw: allRows.length,
      totalUnique: dedupLeads.length,
      duplicatesCollapsed,
      funnel: {
        total: dedupLeads.length,
        nuevos_leads: { count: funnelNuevos, weekDelta: weekNuevos },
        no_contactados: { count: funnelNoContactados, weekDelta: weekNoContactados },
        contactados: { count: funnelContactados, weekDelta: weekContactados },
        ventas: { count: funnelVentas, weekDelta: weekVentas }
      },
      columns
    });
  } catch (err) {
    console.error('[PIPELINE GET ERROR]', err);
    res.status(500).json({ error: 'Error cargando el pipeline de Leads Meta' });
  }
});

// PUT /api/leads/:id/pipeline-stage — Mover tarjeta de una columna a otra y registrar en historial
router.put('/:id/pipeline-stage', authMiddleware, async (req, res) => {
  try {
    const leadId = parseInt(req.params.id, 10);
    if (!leadId) return res.status(400).json({ error: 'ID de lead inválido' });

    const { stage, recall_date } = req.body || {};
    const STAGE_LABELS = {
      nuevos_leads:  'Nuevos leads',
      volver_llamar: 'Volver a llamar',
      buzon:         'Buzón',
      no_interesa:   'No interesa',
      no_califica:   'No califica',
      venta:         'Venta'
    };
    if (!stage || !STAGE_LABELS[stage]) {
      return res.status(400).json({ error: 'Columna de destino inválida' });
    }

    const findRes = await query('SELECT * FROM leads WHERE id = $1', [leadId]);
    if (findRes.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });
    const antes = findRes.rows[0];
    const stageAntes = clasificarColumnaPipeline(antes);

    let nuevoEstado = antes.estado || 'pendiente';
    let nuevoAttempt = antes.attempt_status || 'sin_llamar';
    let nuevoResultado = antes.resultado || null;
    let nuevoIntento = antes.numero_intento || null;
    let nuevoRecall = antes.recall_date || null;

    if (stage === 'nuevos_leads') {
      nuevoEstado = 'pendiente';
      nuevoAttempt = 'sin_llamar';
      nuevoResultado = null;
      nuevoRecall = null;
    } else if (stage === 'volver_llamar') {
      nuevoEstado = 'volver_llamar';
      if (nuevoAttempt === 'sin_llamar') nuevoAttempt = 'contesta';
      nuevoResultado = null;
      if (recall_date) {
        nuevoRecall = String(recall_date).replace('T', ' ');
      } else if (!nuevoRecall) {
        // Por defecto mañana a las 09:00 AM si se arrastra rápido sin modal
        const tomorrow = new Date(Date.now() + 86400000);
        tomorrow.setHours(9, 0, 0, 0);
        nuevoRecall = tomorrow.toISOString().slice(0, 16).replace('T', ' ');
      }
      if (!nuevoIntento) nuevoIntento = '1er intento';
    } else if (stage === 'buzon') {
      nuevoEstado = 'pendiente';
      nuevoAttempt = 'buzon';
      nuevoResultado = null;
      nuevoRecall = null;
      if (!nuevoIntento) nuevoIntento = '1er intento';
    } else if (stage === 'no_interesa') {
      nuevoEstado = 'completado';
      nuevoAttempt = 'contesta';
      nuevoResultado = 'no_interesado';
      nuevoRecall = null;
      if (!nuevoIntento) nuevoIntento = '1er intento';
    } else if (stage === 'no_califica') {
      nuevoEstado = 'completado';
      nuevoAttempt = 'contesta';
      nuevoResultado = 'no_califica';
      nuevoRecall = null;
      if (!nuevoIntento) nuevoIntento = '1er intento';
    } else if (stage === 'venta') {
      nuevoEstado = 'completado';
      nuevoAttempt = 'contesta';
      nuevoResultado = 'venta';
      nuevoRecall = null;
      if (!nuevoIntento) nuevoIntento = '1er intento';
    }

    const upd = await query(`
      UPDATE leads
      SET estado = $1,
          attempt_status = $2,
          resultado = $3,
          numero_intento = $4,
          recall_date = $5,
          synced_to_sheets = false,
          updated_at = NOW()
      WHERE id = $6
      RETURNING *
    `, [nuevoEstado, nuevoAttempt, nuevoResultado, nuevoIntento, nuevoRecall, leadId]);

    const despues = upd.rows[0];
    const labelAntes = STAGE_LABELS[stageAntes] || stageAntes;
    const labelDespues = STAGE_LABELS[stage];
    const logMsg = `Pipeline: movió tarjeta de "${labelAntes}" → "${labelDespues}" (estado: ${nuevoEstado}, contacto: ${nuevoAttempt}${nuevoResultado ? ', resultado: ' + nuevoResultado : ''})`;

    await query(
      'INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
      [leadId, req.user.id, logMsg]
    );

    res.json({
      ok: true,
      lead: despues,
      fromStage: stageAntes,
      toStage: stage,
      message: `Movido a ${labelDespues}`
    });
  } catch (err) {
    console.error('[PIPELINE MOVE ERROR]', err);
    res.status(500).json({ error: 'Error moviendo tarjeta en el pipeline: ' + err.message });
  }
});

// GET /api/leads/export — descarga en CSV lo mismo que muestra la tabla.
// MUST be before /:id, o Express interpretaria "export" como un id.
//
// Reutiliza construirFiltroLeads y ordenLeads, asi que baja exactamente las
// filas visibles con los filtros puestos, en el mismo orden, y con el mismo
// limite por rol. Lo unico que no hereda es la paginacion: se descarga el
// resultado completo del filtro, no la pagina que se este viendo.
router.get('/export', authMiddleware, async (req, res) => {
  try {
    const { sqlWhere, params } = await construirFiltroLeads(req);
    const orderByClause = ordenLeads(req.query.sortCol, req.query.sortDir);

    // Las fechas salen ya en hora de Colombia y en formato legible: un ISO en
    // UTC obliga a quien abre el archivo a hacer la conversion de cabeza.
    const enBogota = c => `TO_CHAR(l.${c} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI')`;

    const result = await query(`
      SELECT
        l.id,
        l.full_name, l.phone, l.email, l.city,
        l.campaign, l.cuenta, l.platform,
        ${enBogota('lead_date')}  AS fecha_lead,
        u.nombre AS asesor,
        l.numero_intento, l.attempt_status, l.estado, l.resultado,
        l.sale_amount, l.plan_type,
        ${enBogota('recall_date')} AS volver_a_llamar,
        l.id_fastgem, l.id_wo, l.notes,
        ${enBogota('created_at')} AS fecha_carga
      FROM leads l
      LEFT JOIN usuarios u ON l.assigned_to = u.id
      ${sqlWhere}
      ${orderByClause}
    `, params);

    const cabeceras = [
      'ID', 'Nombre', 'Teléfono', 'Email', 'Ciudad',
      'Campaña', 'Cuenta', 'Plataforma', 'Fecha del lead', 'Asesor',
      'Intento', 'Estado de contacto', 'Estado', 'Resultado',
      'Valor venta', 'Plan', 'Volver a llamar',
      'ID Fastgem', 'ID WO', 'Notas', 'Fecha de carga',
    ];

    const lineas = [cabeceras.join(';')];
    for (const f of result.rows) lineas.push(Object.values(f).map(csvCampo).join(';'));

    const hoy = new Date().toISOString().slice(0, 10);
    // El BOM y el punto y coma son para Excel: sin BOM se comen los acentos, y
    // con comas el Excel en español mete la fila entera en una sola columna.
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leads-${hoy}.csv"`);
    res.send('﻿' + lineas.join('\r\n'));
  } catch (err) {
    console.error('[LEADS EXPORT ERROR]', err);
    res.status(500).json({ error: 'Error generando la descarga' });
  }
});

// POST /api/leads/seed — Test seeding (admin only). MUST be before /:id
router.post('/seed', authMiddleware, adminOnly, async (req, res) => {
  const { leads } = req.body;
  if (!Array.isArray(leads) || leads.length === 0)
    return res.status(400).json({ error: 'Se requiere array de leads' });
  try {
    const ids = [];
    for (const l of leads) {
      const r = await query(`
        INSERT INTO leads (
          sheets_row_id, full_name, phone, email, city, campaign, cuenta,
          lead_date, numero_intento, estado, attempt_status, assigned_to,
          resultado, sale_amount, plan_type, id_fastgem, id_wo, notes,
          hora_agrupada, fecha_meta,
          updated_at, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
          COALESCE($19, TO_CHAR(CURRENT_TIMESTAMP,'HH24:00')),
          COALESCE($20::date, CURRENT_DATE),
          COALESCE($21::timestamptz, CURRENT_TIMESTAMP),
          COALESCE($22::timestamptz, CURRENT_TIMESTAMP))
        RETURNING id
      `, [
        l.sheets_row_id || `ts_auto_${Date.now()}_${Math.random().toString(36).slice(-5)}`,
        l.full_name || 'Lead Test', l.phone || '3000000000',
        l.email || null, l.city || 'Ciudad Test',
        l.campaign || 'Test Campaign', l.cuenta || 'Test',
        l.lead_date || null, l.numero_intento || null,
        l.estado || 'pendiente', l.attempt_status || 'sin_llamar',
        l.assigned_to || null, l.resultado || null,
        l.sale_amount || null, l.plan_type || null,
        l.id_fastgem || null, l.id_wo || null, l.notes || null,
        l.hora_agrupada || null, l.fecha_meta || null,
        l.updated_at || null, l.created_at || null,
      ]);
      ids.push(r.rows[0].id);
    }
    res.json({ ids });
  } catch (err) {
    console.error('[SEED ERROR]', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/leads/seed — Test cleanup (admin only). Removes leads with test prefix.
router.delete('/seed', authMiddleware, adminOnly, async (req, res) => {
  const { prefix } = req.body || {};
  const pattern = prefix ? `${prefix}%` : 'ts\\_%';
  try {
    // Remove comments and activity first to avoid FK violations
    const leadsR = await query(
      `SELECT id FROM leads WHERE sheets_row_id LIKE $1 ESCAPE '\\'`, [pattern]
    );
    const leadIds = leadsR.rows.map(r => Number(r.id)).filter(Number.isInteger);
    if (leadIds.length > 0) {
      // Se pasa el arreglo como parametro en vez de concatenar los ids en el
      // SQL. Hoy salen de la propia base y son enteros, pero el patron es el
      // que abre la puerta a una inyeccion en cuanto alguien reutilice esto
      // con ids que vengan de la peticion.
      await query('DELETE FROM lead_comments WHERE lead_id = ANY($1::int[])', [leadIds]);
      await query('DELETE FROM activity_log WHERE lead_id = ANY($1::int[])', [leadIds]);
    }
    const del = await query(
      `DELETE FROM leads WHERE sheets_row_id LIKE $1 ESCAPE '\\' RETURNING id`, [pattern]
    );
    res.json({ deleted: del.rowCount });
  } catch (err) {
    console.error('[SEED CLEANUP ERROR]', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/leads/my/counts  — MUST be before /:id to avoid Express treating 'my' as an :id param
router.get('/my/counts', authMiddleware, async (req, res) => {
  try {
    // view=advisor fuerza el conteo personal. Sin esto, un team leader en su
    // vista de asesor veía los totales de todo el sistema en sus propios chips.
    const isManager = (tieneRolAdmin(req.user) || req.user.rol === 'team_leader')
      && req.query.view !== 'advisor';
    const params = isManager ? [] : [req.user.id];
    const where = isManager ? '' : 'WHERE assigned_to = $1';

    // ::int en todos: COUNT y SUM devuelven bigint, que node-postgres entrega
    // como cadena, y sumarlos en el cliente concatenaba en vez de sumar.
    const result = await query(`
      SELECT
        COUNT(*)::int as total,
        COALESCE(SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END), 0)::int as pendiente,
        COALESCE(SUM(CASE WHEN estado = 'volver_llamar' THEN 1 ELSE 0 END), 0)::int as volver_llamar,
        COALESCE(SUM(CASE WHEN estado = 'completado' THEN 1 ELSE 0 END), 0)::int as completado,
        COALESCE(SUM(CASE WHEN resultado = 'venta' THEN 1 ELSE 0 END), 0)::int as ventas,
        COALESCE(SUM(CASE WHEN assigned_to IS NULL THEN 1 ELSE 0 END), 0)::int as sin_asignar
      FROM leads ${where}
    `, params);

    res.json(result.rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: 'Error obteniendo conteos' });
  }
});

// POST /api/leads/claim-next
router.post('/claim-next', authMiddleware, async (req, res) => {
  try {
    // Solo el administrador recibe un lead de prueba en la vista de asesor: es
    // un entorno de comprobación. El team leader entra a apoyar al equipo de
    // verdad, así que toma leads reales de la cola de su grupo como uno más.
    const esAdminEnPruebas = req.user.rol === 'administrador' || req.user.rol === 'admin' ||
      (req.user.rol_global === 'admin' && req.user.rol !== 'team_leader');
    if (esAdminEnPruebas) {
      return res.json({ lead: { id: -1, full_name: '[PRUEBA] Admin Lead', phone: '555000000', email: 'admin@prueba.com', campaign: 'Campaña Test', estado: 'pendiente', attempt_status: 'sin_llamar', form_responses: '{"Zipcode":"12345"}', created_at: new Date() } });
    }

    // Verificación de bloqueo 1 a 1: no puede tomar lead si tiene uno pendiente
    const pendingRes = await query(`SELECT id FROM leads WHERE assigned_to = $1 AND estado = 'pendiente'`, [req.user.id]);
    if (pendingRes.rowCount > 0) {
      return res.status(400).json({ error: 'Debe cerrar el lead actual para tomar uno nuevo con los campos obligatorios.' });
    }

    // Nueva regla: prioridad del asesor + filtros de cuenta/campaña Meta
    // configurados para el usuario o su grupo (grupo_reglas_leads).
    // Se consulta siempre la base para que cualquier cambio en el editor tome
    // efecto inmediato sin exigir que el asesor vuelva a iniciar sesión.
    const cfgRes = await query(
      `SELECT u.prioridad_cola, u.lead_rep,
              COALESCE(u.cuentas_asignadas, '[]'::jsonb) AS cuentas_asignadas,
              COALESCE(u.campanas_asignadas, '[]'::jsonb) AS campanas_asignadas,
              g.cuentas_permitidas AS grupo_cuentas,
              g.campanas_permitidas AS grupo_campanas,
              g.activo AS grupo_regla_activa,
              COALESCE(g.max_intentos, 4) AS grupo_max_intentos
       FROM usuarios u
       LEFT JOIN grupo_reglas_leads g ON g.lead_rep = u.lead_rep AND g.activo = TRUE
       WHERE u.id = $1`,
      [req.user.id]
    );
    const userCfg = cfgRes.rows[0] || {};
    const prioridad = userCfg.prioridad_cola || req.user.prioridad_cola || 'Prioridad 1';
    const regla = combinarReglasLeads(userCfg);
    const { sql, params } = siguienteParaPrioridadConRegla(prioridad, regla);
    const findRes = await query(sql, params);

    if (findRes.rowCount === 0) {
      return res.status(400).json({ error: 'No hay leads disponibles por ahora en tu cola.' });
    }

    const targetId = findRes.rows[0].id;
    const maxIntentos = regla.max_intentos === 3 ? 3 : 4;

    // Al tomar el lead el intento avanza siempre uno: NULL→1er→2do→3er→4to (o hasta 3er si max_intentos = 3).
    const updateRes = await query(`
      UPDATE leads
      SET assigned_to = $1, assigned_at = NOW(), estado = 'pendiente',
          numero_intento = CASE
            WHEN numero_intento IS NULL THEN '1er intento'
            WHEN numero_intento = '1er intento' THEN '2do intento'
            WHEN numero_intento = '2do intento' THEN '3er intento'
            WHEN numero_intento = '3er intento' AND $3::int > 3 THEN '4to intento'
            ELSE numero_intento
          END
      WHERE id = $2 AND assigned_to IS NULL
      RETURNING *
    `, [req.user.id, targetId, maxIntentos]);

    if (updateRes.rowCount === 0) {
      return res.status(400).json({ error: 'El lead acaba de ser tomado por otro asesor. Intenta de nuevo.' });
    }

    const claimed = updateRes.rows[0];

    // Log activity
    await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)', [claimed.id, req.user.id, 'Tomó el lead de la cola']);

    res.json({ lead: claimed });
  } catch (err) {
    console.error('[CLAIM ERROR]', err);
    res.status(500).json({ error: 'Error al reclamar lead' });
  }
});

// POST /api/leads/bulk-close — Admin: cerrar en bloque los leads abiertos
//
// Saca de la cola automática todo lo que quedó abierto, para arrancar un ciclo
// nuevo sin arrastrar la base histórica. No borra nada: conserva assigned_to,
// comentarios y actividad, así que las métricas quedan intactas y los leads
// siguen siendo consultables y localizables por la búsqueda de teléfono.
//
// Exige confirmacion explícita en el cuerpo para que no se dispare por accidente.
router.post('/bulk-close', authMiddleware, adminOnly, async (req, res) => {
  try {
    if (req.body?.confirmar !== 'CERRAR TODOS') {
      return res.status(400).json({
        error: 'Falta la confirmación explícita. Envía { "confirmar": "CERRAR TODOS" }.'
      });
    }

    const antes = await query(`
      SELECT COUNT(*)::int AS n FROM leads
      WHERE COALESCE(estado, 'pendiente') <> 'completado'
    `);

    const upd = await query(`
      UPDATE leads
      SET estado = 'completado'
      WHERE COALESCE(estado, 'pendiente') <> 'completado'
      RETURNING id
    `);

    const restantes = await query(`SELECT COUNT(*)::int AS n FROM leads WHERE ${DISPONIBLE}`);

    console.log(`[BULK-CLOSE] ${req.user.email} cerró ${upd.rowCount} leads. En cola tras la operación: ${restantes.rows[0].n}`);

    res.json({
      abiertos_antes: antes.rows[0].n,
      leads_cerrados: upd.rowCount,
      leads_en_cola: restantes.rows[0].n
    });
  } catch (err) {
    console.error('[BULK-CLOSE ERROR]', err);
    res.status(500).json({ error: 'Error cerrando los leads: ' + err.message });
  }
});

// POST /api/leads/bulk-action — Admin / TL: actuar sobre los leads seleccionados
//
// Trabaja sobre una lista explícita de IDs en vez de un rango de fechas: el
// admin ve exactamente qué leads marcó antes de aplicar, sin arrastrar otros
// que casualmente cayeran dentro del mismo rango.
//
//   accion 'cola'    → sin asignar y pendiente, vuelve a la cola automática
//   accion 'asignar' → a un asesor, agendado (no bloquea) o pendiente
//   accion 'estado'  → solo cambia el estado, sin tocar la asignación
router.post('/bulk-action', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { ids, accion, advisor_id, estado, recall_date } = req.body || {};

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No hay leads seleccionados' });
    }
    if (ids.length > 500) {
      return res.status(400).json({ error: 'Máximo 500 leads por operación' });
    }
    const limpios = ids.map(n => parseInt(n)).filter(n => Number.isInteger(n) && n > 0);
    if (limpios.length === 0) return res.status(400).json({ error: 'Selección inválida' });

    const ESTADOS = ['pendiente', 'volver_llamar', 'completado'];
    let sql, params, descripcion;

    if (accion === 'cola') {
      // numero_intento a NULL para que reentren como leads nuevos (prioridad 1)
      sql = `UPDATE leads
             SET assigned_to = NULL, assigned_at = NULL, estado = 'pendiente',
                 recall_date = NULL, numero_intento = NULL, updated_at = NOW()
             WHERE id = ANY($1::int[]) RETURNING id`;
      params = [limpios];
      descripcion = 'Devuelto a la cola';

    } else if (accion === 'asignar') {
      if (!advisor_id) return res.status(400).json({ error: 'Indica el asesor' });
      const est = estado || 'volver_llamar';
      if (!ESTADOS.includes(est)) return res.status(400).json({ error: 'Estado inválido' });
      if (est === 'volver_llamar' && !recall_date) {
        return res.status(400).json({ error: 'Un lead agendado necesita fecha y hora de rellamada' });
      }
      const adv = await query('SELECT id, nombre FROM usuarios WHERE id = $1 AND activo = TRUE', [advisor_id]);
      if (adv.rowCount === 0) return res.status(404).json({ error: 'Asesor no encontrado o inactivo' });

      sql = `UPDATE leads
             SET assigned_to = $2, assigned_at = NOW(), estado = $3,
                 recall_date = $4, updated_at = NOW()
             WHERE id = ANY($1::int[]) RETURNING id`;
      params = [limpios, advisor_id, est, est === 'volver_llamar' ? recall_date : null];
      descripcion = `Asignado a ${adv.rows[0].nombre}${est === 'volver_llamar' ? ` — agendado ${recall_date}` : ''}`;

    } else if (accion === 'estado') {
      if (!ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado inválido' });
      // Al cerrar se limpia la rellamada; ya no hay cita pendiente que atender.
      // La decisión se calcula aquí y viaja como booleano: usar $2 a la vez
      // contra la columna estado (varchar) y contra un literal (text) hacía que
      // Postgres no pudiera deducir un único tipo y abortara la consulta con
      // "inconsistent types deduced for parameter $2".
      const limpiarRecall = estado !== 'volver_llamar';
      sql = `UPDATE leads
             SET estado = $2::varchar,
                 recall_date = CASE WHEN $3::boolean THEN NULL ELSE recall_date END,
                 updated_at = NOW()
             WHERE id = ANY($1::int[]) RETURNING id`;
      params = [limpios, estado, limpiarRecall];
      descripcion = `Estado cambiado a ${estado}`;

    } else if (accion === 'eliminar') {
      // Borrado real, solo para limpiar datos de prueba. Reservado a admin:
      // un team leader puede repartir trabajo, no destruir registros.
      const esAdmin = tieneRolAdmin(req.user);
      if (!esAdmin) return res.status(403).json({ error: 'Solo un administrador puede eliminar leads' });
      if (req.body?.confirmar !== 'ELIMINAR') {
        return res.status(400).json({ error: 'Falta la confirmación explícita para eliminar' });
      }
      // Comentarios, actividad y notificaciones caen por ON DELETE CASCADE
      const del = await query('DELETE FROM leads WHERE id = ANY($1::int[]) RETURNING id', [limpios]);
      console.log(`[BULK-DELETE] ${req.user.email} eliminó ${del.rowCount} lead(s)`);
      return res.json({ afectados: del.rowCount, descripcion: 'Leads eliminados', leads_en_cola: null });

    } else {
      return res.status(400).json({ error: 'Acción no reconocida' });
    }

    const upd = await query(sql, params);

    for (const row of upd.rows) {
      await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
        [row.id, req.user.id, `${descripcion} (acción en bloque)`]);
    }

    // Un solo aviso por lote, no uno por lead: 200 notificaciones de golpe
    // serían inservibles para el asesor.
    if (accion === 'asignar' && upd.rowCount > 0) {
      await query('INSERT INTO notificaciones (usuario_id, lead_id, tipo, mensaje) VALUES ($1, $2, $3, $4)',
        [advisor_id, upd.rows[0].id, 'asignacion',
         `Se te asignaron ${upd.rowCount} lead(s)${estado === 'volver_llamar' ? ' agendados' : ''}`]);
    }

    const enCola = await query(`SELECT COUNT(*)::int AS n FROM leads WHERE ${DISPONIBLE}`);

    console.log(`[BULK-ACTION] ${req.user.email} — ${descripcion} — ${upd.rowCount} lead(s)`);
    res.json({ afectados: upd.rowCount, descripcion, leads_en_cola: enCola.rows[0].n });
  } catch (err) {
    console.error('[BULK-ACTION ERROR]', err);
    res.status(500).json({ error: 'Error aplicando la acción: ' + err.message });
  }
});

// POST /api/leads/bulk-reopen — Admin: devolver a la cola por rango de fechas
//
// Alternativa robusta a listar teléfonos uno por uno: tras un cierre masivo,
// repuebla la cola con los leads que entraron en un rango. Con dry_run solo
// informa cuantos afectaria, para poder revisar antes de aplicar.
router.post('/bulk-reopen', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { desde, hasta, dry_run = true, solo_sin_gestionar = true } = req.body || {};
    if (!desde) return res.status(400).json({ error: 'Indica la fecha inicial' });

    const params = [desde];
    let cond = `COALESCE(lead_date, created_at) >= $1::date`;
    if (hasta) {
      params.push(hasta);
      cond += ` AND COALESCE(lead_date, created_at) < ($${params.length}::date + INTERVAL '1 day')`;
    }
    // Por defecto no se tocan los leads que un asesor si trabajo: solo los que
    // quedaron cerrados sin resultado, que son los que arrastro el cierre masivo.
    if (solo_sin_gestionar) {
      cond += ` AND resultado IS NULL AND COALESCE(attempt_status, 'sin_llamar') = 'sin_llamar'`;
    }

    const previa = await query(`
      SELECT COUNT(*)::int AS n,
             MIN(COALESCE(lead_date, created_at)) AS mas_antiguo,
             MAX(COALESCE(lead_date, created_at)) AS mas_reciente
      FROM leads
      WHERE ${cond} AND COALESCE(estado,'pendiente') = 'completado'
    `, params);

    if (dry_run) {
      return res.json({ dry_run: true, afectaria: previa.rows[0].n, rango: previa.rows[0] });
    }

    const upd = await query(`
      UPDATE leads
      SET estado = 'pendiente', assigned_to = NULL, assigned_at = NULL,
          recall_date = NULL, numero_intento = NULL, updated_at = NOW()
      WHERE ${cond} AND COALESCE(estado,'pendiente') = 'completado'
      RETURNING id
    `, params);

    const enCola = await query(`SELECT COUNT(*)::int AS n FROM leads WHERE ${DISPONIBLE}`);

    console.log(`[BULK-REOPEN] ${req.user.email} devolvió ${upd.rowCount} leads a la cola (desde ${desde}${hasta ? ' hasta ' + hasta : ''})`);

    res.json({ dry_run: false, reabiertos: upd.rowCount, leads_en_cola: enCola.rows[0].n });
  } catch (err) {
    console.error('[BULK-REOPEN ERROR]', err);
    res.status(500).json({ error: 'Error reabriendo leads: ' + err.message });
  }
});

// POST /api/leads/bulk-assign — Admin / Team Leader: asignar leads por teléfono
//
// Pensado para repartir un lote a un asesor. Por defecto los deja como
// 'volver_llamar' con fecha agendada, NO como 'pendiente': la regla 1-a-1 de
// claim-next solo cuenta los pendientes, asi que dejarlos agendados permite al
// asesor seguir tomando leads de la cola en vez de quedar bloqueado por el lote.
router.post('/bulk-assign', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { phones, advisor_id, estado = 'volver_llamar', recall_date = null } = req.body || {};

    if (!Array.isArray(phones) || phones.length === 0) {
      return res.status(400).json({ error: 'Debes enviar al menos un teléfono' });
    }

    const ESTADOS = ['pendiente', 'volver_llamar', 'completado'];
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado inválido' });

    // Sin asesor significa devolver a la cola: queda sin asignar y pendiente,
    // que es lo que exige claim-next para volver a repartirlo.
    const aLaCola = !advisor_id;
    let asesor = null;

    if (aLaCola) {
      if (estado !== 'pendiente') {
        return res.status(400).json({ error: 'Para devolver a la cola el estado debe ser Pendiente' });
      }
    } else {
      if (estado === 'volver_llamar' && !recall_date) {
        return res.status(400).json({ error: 'Un lead agendado necesita fecha y hora de rellamada' });
      }
      const advRes = await query('SELECT id, nombre FROM usuarios WHERE id = $1 AND activo = TRUE', [advisor_id]);
      if (advRes.rowCount === 0) return res.status(404).json({ error: 'Asesor no encontrado o inactivo' });
      asesor = advRes.rows[0];
    }

    // Mismo criterio que la búsqueda: en EE.UU. el número son los últimos 10 dígitos
    const normalizar = normalizarTelefono;

    const asignados = [];
    const noEncontrados = [];
    let duplicadosOmitidos = 0;

    for (const original of phones) {
      const dig = normalizar(original);
      if (dig.length < 6) { noEncontrados.push(String(original)); continue; }

      // Si el mismo número existe varias veces, se toma el lead más reciente
      const found = await query(`
        SELECT id, full_name, phone FROM leads
        WHERE RIGHT(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = $1
        ORDER BY COALESCE(lead_date, created_at) DESC
      `, [dig]);

      if (found.rowCount === 0) { noEncontrados.push(String(original)); continue; }
      if (found.rowCount > 1) duplicadosOmitidos += found.rowCount - 1;

      const lead = found.rows[0];

      if (aLaCola) {
        // numero_intento a NULL para que reentre como lead nuevo (prioridad 1)
        await query(`
          UPDATE leads
          SET assigned_to = NULL, assigned_at = NULL, estado = 'pendiente',
              recall_date = NULL, numero_intento = NULL, updated_at = NOW()
          WHERE id = $1
        `, [lead.id]);
        await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
          [lead.id, req.user.id, 'Devuelto a la cola de asignación en bloque']);
      } else {
        await query(`
          UPDATE leads
          SET assigned_to = $1, assigned_at = NOW(), estado = $2,
              recall_date = $3, updated_at = NOW()
          WHERE id = $4
        `, [asesor.id, estado, estado === 'volver_llamar' ? recall_date : null, lead.id]);
        await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
          [lead.id, req.user.id, `Asignado en bloque a ${asesor.nombre}${estado === 'volver_llamar' ? ` — agendado ${recall_date}` : ''}`]);
      }

      asignados.push({ id: lead.id, nombre: lead.full_name, phone: lead.phone });
    }

    const destino = aLaCola ? 'la cola' : asesor.nombre;
    console.log(`[BULK-ASSIGN] ${req.user.email} procesó ${asignados.length}/${phones.length} leads → ${destino}`);

    res.json({
      asesor: destino,
      recibidos: phones.length,
      asignados: asignados.length,
      no_encontrados: noEncontrados,
      duplicados_omitidos: duplicadosOmitidos,
      detalle: asignados
    });
  } catch (err) {
    console.error('[BULK-ASSIGN ERROR]', err);
    res.status(500).json({ error: 'Error asignando los leads: ' + err.message });
  }
});

// PUT /api/leads/:id/datos — Admin / Team Leader: corregir los datos del lead
//
// Aparte del PUT /:id que usan los asesores, que ademas mueve la maquina de
// estados (intentos, re-encolado, validaciones de FASTGEM). Aqui solo se
// corrigen datos mal capturados y, si hace falta, el estado y el asesor,
// sin efectos colaterales sobre la cola.
router.put('/:id/datos', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { full_name, phone, email, city, campaign, cuenta, estado, assigned_to, recall_date } = req.body;

    const findRes = await query('SELECT * FROM leads WHERE id = $1', [req.params.id]);
    if (findRes.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });
    const antes = findRes.rows[0];

    const ESTADOS = ['pendiente', 'volver_llamar', 'completado'];
    if (estado !== undefined && estado !== null && estado !== '' && !ESTADOS.includes(estado)) {
      return res.status(400).json({ error: 'Estado inválido' });
    }

    // assigned_to: '' o null significa dejarlo sin asignar (vuelve a la cola)
    let nuevoAsesor = antes.assigned_to;
    if (assigned_to !== undefined) {
      nuevoAsesor = (assigned_to === '' || assigned_to === null) ? null : parseInt(assigned_to);
      if (nuevoAsesor !== null && Number.isNaN(nuevoAsesor)) {
        return res.status(400).json({ error: 'Asesor inválido' });
      }
    }

    const estadoFinal = (estado === '' ? null : estado) ?? antes.estado;

    // Un lead agendado necesita cuándo volver a llamar; si deja de estarlo,
    // la cita se limpia porque ya no hay nada que atender.
    let nuevoRecall = antes.recall_date;
    if (recall_date !== undefined) nuevoRecall = recall_date || null;
    if (estadoFinal !== 'volver_llamar') {
      nuevoRecall = null;
    } else if (!nuevoRecall) {
      return res.status(400).json({ error: 'Indica la fecha y hora para volver a llamar' });
    }

    // assigned_at se calcula aquí y no con un CASE en SQL: mezclar parámetros
    // con NOW() y la columna dejaba el tipo del CASE ambiguo para Postgres.
    let nuevoAssignedAt = antes.assigned_at;
    if (nuevoAsesor === null) nuevoAssignedAt = null;
    else if (nuevoAsesor !== antes.assigned_to) nuevoAssignedAt = new Date();

    const upd = await query(`
      UPDATE leads SET
        full_name   = COALESCE($1, full_name),
        phone       = COALESCE($2, phone),
        email       = COALESCE($3, email),
        city        = COALESCE($4, city),
        campaign    = COALESCE($5, campaign),
        cuenta      = COALESCE($6, cuenta),
        estado      = $7::varchar,
        assigned_to = $8::int,
        assigned_at = $9::timestamp,
        recall_date = $10::timestamp,
        updated_at  = NOW()
      WHERE id = $11
      RETURNING *
    `, [
      full_name ?? null, phone ?? null, email ?? null, city ?? null,
      campaign ?? null, cuenta ?? null,
      estadoFinal, nuevoAsesor, nuevoAssignedAt, nuevoRecall,
      req.params.id
    ]);

    const despues = upd.rows[0];

    // Registrar solo lo que realmente cambio, para que el historial sea util
    const cambios = [];
    for (const c of ['full_name', 'phone', 'email', 'city', 'campaign', 'cuenta', 'estado', 'assigned_to', 'recall_date']) {
      if (String(antes[c] ?? '') !== String(despues[c] ?? '')) {
        cambios.push(`${c}: "${antes[c] ?? '—'}" → "${despues[c] ?? '—'}"`);
      }
    }
    if (cambios.length) {
      await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
        [req.params.id, req.user.id, `Editó el lead — ${cambios.join('; ')}`]);
    }

    res.json({ lead: despues, cambios: cambios.length });
  } catch (err) {
    console.error('[EDIT LEAD ERROR]', err);
    res.status(500).json({ error: 'Error editando el lead: ' + err.message });
  }
});

// GET /api/leads/by-phone/:phone — buscar un lead por teléfono
//
// Disponible para cualquier asesor: el caso de uso es que el cliente llame de
// vuelta y haya que localizarlo. Antes se restringía comprobando que lead_rep
// contuviera 'G6', pero el grupo real se llama "JOSE ROJAS (GRUPO 6)" y esa
// comprobación nunca coincidía, así que ningún asesor podía usar la búsqueda.
router.get('/by-phone/:phone', authMiddleware, async (req, res) => {
  try {
    // En EE.UU. el número real son los últimos 10 dígitos. Los leads llegan
    // indistintamente como +1 555 000 1234, 15550001234 o 5550001234, así que
    // normalizamos ambos lados al número nacional de 10 dígitos antes de comparar.
    // Un '1' inicial siempre es código de país: en NANP ningún área empieza por 1.
    const digits = normalizarTelefono(req.params.phone);

    if (digits.length < 6) return res.status(400).json({ error: 'Número muy corto (mín. 6 dígitos)' });

    const result = await query(`
      SELECT l.id, l.full_name, l.phone, l.campaign, l.estado, l.assigned_to, l.numero_intento, l.created_at,
             u.nombre as advisor_name
      FROM leads l
      LEFT JOIN usuarios u ON l.assigned_to = u.id
      WHERE RIGHT(regexp_replace(l.phone, '[^0-9]', '', 'g'), 10) LIKE $1
      ORDER BY l.created_at DESC
      LIMIT 5
    `, [`%${digits}%`]);

    res.json({ leads: result.rows });
  } catch (err) {
    console.error('[BY-PHONE ERROR]', err);
    res.status(500).json({ error: 'Error en la búsqueda' });
  }
});

// POST /api/leads/:id/claim-direct — G6 asesores: tomar lead específico por ID
router.post('/:id/claim-direct', authMiddleware, async (req, res) => {
  try {
    const leadId = parseInt(req.params.id);
    if (!leadId || leadId < 0) return res.status(400).json({ error: 'ID inválido' });

    // Aquí NO se aplica la regla 1 a 1 de claim-next. Esa regla existe para que
    // nadie acapare leads de la cola, pero esto es un cliente que devolvió la
    // llamada: bloquear la atención por tener otro lead abierto seria absurdo.

    // A diferencia de claim-next, aquí NO se excluyen los leads completados:
    // esta ruta se alcanza solo cuando el asesor buscó un teléfono a propósito
    // porque el cliente llamó de vuelta. Poder reabrir un lead cerrado es
    // justamente el motivo de la búsqueda por teléfono. La exclusión de
    // completados aplica únicamente a la cola automática.
    const updateRes = await query(`
      UPDATE leads
      SET assigned_to = $1, assigned_at = NOW(), estado = 'pendiente',
          numero_intento = CASE
            WHEN numero_intento IS NULL THEN '1er intento'
            WHEN numero_intento = '1er intento' THEN '2do intento'
            ELSE numero_intento
          END
      WHERE id = $2 AND assigned_to IS NULL
      RETURNING *
    `, [req.user.id, leadId]);

    if (updateRes.rowCount === 0) {
      const check = await query('SELECT assigned_to FROM leads WHERE id = $1', [leadId]);
      if (check.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });
      if (check.rows[0].assigned_to === req.user.id) {
        const own = await query('SELECT * FROM leads WHERE id = $1', [leadId]);
        return res.json({ lead: own.rows[0], already_owned: true });
      }
      return res.status(400).json({ error: 'Este lead ya está asignado a otro asesor.' });
    }

    const claimed = updateRes.rows[0];
    await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
      [claimed.id, req.user.id, 'Tomó el lead por búsqueda de teléfono']);
    res.json({ lead: claimed });
  } catch (err) {
    console.error('[CLAIM-DIRECT ERROR]', err);
    res.status(500).json({ error: 'Error al reclamar el lead' });
  }
});

// GET /api/leads/:id
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    if (req.params.id === '-1') {
      return res.json({ lead: { id: -1, full_name: '[PRUEBA] Admin Lead', phone: '555000000', email: 'admin@prueba.com', campaign: 'Campaña Test', estado: 'pendiente', attempt_status: 'sin_llamar', form_responses: '{"Zipcode":"12345"}', created_at: new Date() }, comments: [], activities: [] });
    }

    const result = await query(`
      SELECT l.*, u.nombre as advisor_name, ${HAS_AD_DETAILS_SQL}
      FROM leads l
      LEFT JOIN usuarios u ON l.assigned_to = u.id
      WHERE l.id = $1
    `, [req.params.id]);

    if (result.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });
    const lead = result.rows[0];

    // Consultar un lead está abierto a cualquier asesor, para que la búsqueda
    // por teléfono sirva de algo. Modificarlo sigue restringido en PUT /:id.

    const commentsRes = await query('SELECT lc.*, u.nombre as author FROM lead_comments lc LEFT JOIN usuarios u ON lc.user_id = u.id WHERE lc.lead_id = $1 ORDER BY created_at DESC', [req.params.id]);
    const activitiesRes = await query('SELECT a.*, u.nombre as author FROM activity_log a LEFT JOIN usuarios u ON a.user_id = u.id WHERE a.lead_id = $1 ORDER BY created_at DESC', [req.params.id]);

    res.json({ lead, comments: commentsRes.rows || [], activities: activitiesRes.rows || [] });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando lead' });
  }
});

// GET /api/leads/:id/activity
router.get('/:id/activity', authMiddleware, async (req, res) => {
  try {
    const actRes = await query(`
      SELECT a.id, a.created_at, a.action as detail, u.nombre as author, 'log' as type
      FROM activity_log a
      LEFT JOIN usuarios u ON a.user_id = u.id
      WHERE a.lead_id = $1
      
      UNION ALL
      
      SELECT c.id, c.created_at, c.comentario as detail, u.nombre as author, 'comment' as type
      FROM lead_comments c
      LEFT JOIN usuarios u ON c.user_id = u.id
      WHERE c.lead_id = $1
      
      ORDER BY created_at DESC
    `, [req.params.id]);

    res.json({ activity: actRes.rows || [] });
  } catch (err) {
    console.error('[GET ACTIVITY ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo actividad del lead' });
  }
});

// POST /api/leads/:id/comments
router.post('/:id/comments', authMiddleware, async (req, res) => {
  try {
    const { comentario } = req.body;
    if (!comentario || comentario.trim() === '') {
      return res.status(400).json({ error: 'El comentario es requerido' });
    }
    await query('INSERT INTO lead_comments (lead_id, user_id, comentario) VALUES ($1, $2, $3)', [req.params.id, req.user.id, comentario.trim()]);
    res.json({ success: true });
  } catch (err) {
    console.error('[POST COMMENT ERROR]', err);
    res.status(500).json({ error: 'Error al agregar el comentario' });
  }
});

// PUT /api/leads/:id
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    if (req.params.id === '-1') {
      return res.json({ lead: { ...req.body, id: -1 }, message: 'Cambios de prueba guardados en memoria.' });
    }

    const { attempt_status, estado, resultado, recall_date, id_fastgem, id_wo, new_comment, numero_intento } = req.body;

    return await transaction(async (client) => {
      const findRes = await client.query('SELECT * FROM leads WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (findRes.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });
      const lead = findRes.rows[0];

    const isManager = tieneRolAdmin(req.user) || req.user.rol === 'team_leader';
    
    let reasignarA = lead.assigned_to;
    let fueRescatadoPorTimeout = false;

    if (!isManager && lead.assigned_to !== req.user.id) {
      if (lead.assigned_to === null) {
        // Permitir rescate solo si estuvo asignado a este asesor recientemente (ej. últimos 30 min)
        const lastAssign = await client.query(`
          SELECT user_id FROM activity_log 
          WHERE lead_id = $1 
            AND created_at > NOW() - INTERVAL '2 hours'
            AND (
              (action = 'Asignado automáticamente por disponibilidad' AND user_id = $2)
              OR (action = 'Tomó el lead de la cola' AND user_id = $2)
              OR (action = 'Tomó el lead por búsqueda de teléfono' AND user_id = $2)
              OR (action ILIKE '%Asignado%' AND action ILIKE '%' || (SELECT nombre FROM usuarios WHERE id = $2) || '%')
              OR (action = 'Reasignó el lead' AND EXISTS (
                    SELECT 1 FROM notificaciones 
                    WHERE lead_id = $1 AND usuario_id = $2 AND tipo = 'asignacion' 
                      AND created_at > NOW() - INTERVAL '2 hours'
                 ))
            )
          ORDER BY created_at DESC LIMIT 1
        `, [lead.id, req.user.id]);
        
        if (lastAssign.rowCount > 0) {
          reasignarA = req.user.id;
          fueRescatadoPorTimeout = true;
        } else {
          return res.status(403).json({ error: 'Acceso denegado. Este lead está en la cola general y no constas como su asesor reciente.' });
        }
      } else {
        return res.status(403).json({ error: 'Acceso denegado. Por inactividad en el sistema (más de 10 min), este lead fue devuelto a la cola y ya se le asignó a otro asesor.' });
      }
    }

    // Validaciones de Fastgem
    // FASTGEM se exige cuando el cliente contestó, salvo dos casos en los que
    // no hay nada que registrar en FASTGEM: si no está interesado, o si solo
    // quedó agendado para volver a llamar (aún no hay gestión que asociar).
    // Nota: el frontend envía 'contesta'; antes aquí se comparaba con
    // 'contesto', por lo que esta validación nunca llegaba a ejecutarse.
    // Solo la venta obliga a registrar FASTGEM: en los demas cierres no hay
    // gestion que asociar en ese sistema.
    const exentoFastgem = resultado === 'no_interesado' || resultado === 'no_califica' || estado === 'volver_llamar';
    if (attempt_status === 'contesta' && !id_fastgem && !exentoFastgem) {
      return res.status(400).json({ error: 'El ID FASTGEM es obligatorio cuando el cliente contesta, salvo si es No interesado o queda agendado.' });
    }
    
    if (estado === 'completado' && resultado === 'venta') {
      if (!id_fastgem || !id_wo) {
        return res.status(400).json({ error: 'Los IDs FASTGEM y WO son obligatorios para registrar una venta.' });
      }
    }

    // Un lead agendado sin fecha aparece en "Volver a Llamar" sin decir cuándo.
    // El input datetime-local devuelve cadena vacía si la fecha está incompleta,
    // así que aquí llega null sin que el asesor se dé cuenta.
    let recallLimpio = recall_date || null;
    if (estado === 'volver_llamar') {
      if (!recallLimpio) {
        return res.status(400).json({ error: 'Indica la fecha y hora para volver a llamar.' });
      }
      // datetime-local envía "2026-08-21T09:00"; se normaliza para el timestamp
      recallLimpio = String(recallLimpio).replace('T', ' ');
      if (Number.isNaN(new Date(recallLimpio).getTime())) {
        return res.status(400).json({ error: 'La fecha para volver a llamar no es válida.' });
      }
    } else {
      recallLimpio = null; // si deja de estar agendado, no queda cita pendiente
    }

    // Regla de re-encolar a la piscina si es pendiente y fue un intento fallido
    // Para que sea re-encolado, debe ser 1er o 2do intento, y NO debe estar completado ni en volver_llamar
    let finalAssignedTo = reasignarA;
    let finalEstado = estado || lead.estado;
    let finalNumeroIntento = numero_intento || lead.numero_intento;

    // Keep numero_intento as set at claim time; asesor no longer manually sets it
    // Re-enqueue to general pool if asesor saves as pendiente (no contact → lead returns to queue)
    // Si el grupo del asesor (o la cuenta del lead) tiene regla de hasta 3 intentos (ej. grupo de Adriana),
    // al terminar el 3er intento fallido se cierra automáticamente como completado.
    if (finalEstado === 'pendiente') {
      let groupMaxIntentos = 4;
      try {
        const gMaxRes = await client.query(
          `SELECT COALESCE(g.max_intentos, 4) AS max_intentos
           FROM grupo_reglas_leads g
           WHERE g.activo = TRUE
             AND (
               g.lead_rep = (SELECT lead_rep FROM usuarios WHERE id = $1)
               OR ($2::text IS NOT NULL AND $2::text <> '' AND g.cuentas_permitidas @> to_jsonb(ARRAY[$2::text]))
             )
           ORDER BY g.max_intentos ASC
           LIMIT 1`,
          [req.user.id, lead.cuenta ? String(lead.cuenta).trim() : null]
        );
        if (gMaxRes.rowCount > 0 && Number(gMaxRes.rows[0].max_intentos) === 3) {
          groupMaxIntentos = 3;
        }
      } catch (_) {}

      if (!finalNumeroIntento) {
        // Sin número de intento: el lead se asignó a mano (reasignación o
        // asignación en bloque) y nunca pasó por claim-next, que es donde se
        // marca el intento. Esta gestión cuenta como el primer intento.
        finalNumeroIntento = '1er intento';
        finalAssignedTo = null;
      } else if (groupMaxIntentos === 3 && ['3er intento', '4to intento', '5to intento'].includes(finalNumeroIntento)) {
        finalEstado = 'completado';
        finalAssignedTo = null;
      } else if (['1er intento', '2do intento', '3er intento'].includes(finalNumeroIntento)) {
        finalAssignedTo = null;
      } else if (['4to intento', '5to intento'].includes(finalNumeroIntento)) {
        finalEstado = 'completado';
        finalAssignedTo = null;
      }
    }

    const updateRes = await client.query(`
      UPDATE leads SET
        attempt_status = COALESCE($1::text, attempt_status),
        estado = $2,
        resultado = $3,
        recall_date = $4,
        id_fastgem = $5,
        id_wo = $6,
        assigned_to = $7::int,
        assigned_at = CASE WHEN $7::int IS NOT NULL AND assigned_at IS NULL THEN CURRENT_TIMESTAMP ELSE assigned_at END,
        numero_intento = $8,
        synced_to_sheets = false,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $9
      RETURNING *
    `, [
      attempt_status || null,
      finalEstado,
      resultado !== undefined ? resultado : null,
      recallLimpio,
      id_fastgem || null,
      id_wo || null,
      finalAssignedTo,
      finalNumeroIntento,
      req.params.id
    ]);

    const updated = updateRes.rows[0];

    // Insertar comentario si existe
    if (new_comment && new_comment.trim() !== '') {
      try {
        await client.query('INSERT INTO lead_comments (lead_id, user_id, comentario) VALUES ($1, $2, $3)', [req.params.id, req.user.id, new_comment.trim()]);
      } catch (e) {}
    }

    // Log estado cambiado
    if (lead.estado !== estado || lead.attempt_status !== attempt_status) {
       let msg = `Cambió estado a ${estado || 'pendiente'} - Intento: ${attempt_status || 'sin llamar'}`;
       if (finalAssignedTo === null) msg += ' (Regresó a la cola)';
       try { await client.query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)', [req.params.id, req.user.id, msg]); } catch (e) {}
    }

    return res.json({ lead: updated });
    });
  } catch (err) {
    // Se devuelve el detalle: un mensaje genérico obligaba a adivinar la causa
    console.error('[UPDATE LEAD ERROR]', err);
    res.status(500).json({ error: 'Error actualizando lead: ' + err.message });
  }
});

// POST /api/leads/:id/reassign
router.post('/:id/reassign', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { advisor_id } = req.body;
    // Un lead completado debe reabrirse al reasignarlo: "Mis Leads" del asesor
    // solo carga pendiente y volver_llamar, asi que sin esto la asignacion se
    // hace pero el asesor nunca ve el lead (queda en su pestaña de Completados).
    // Se respeta volver_llamar para no perder la cita de rellamada agendada.
    const updateRes = await query(`
      UPDATE leads
      SET assigned_to = $1,
          assigned_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP,
          estado = CASE WHEN COALESCE(estado, 'pendiente') = 'completado' THEN 'pendiente' ELSE estado END
      WHERE id = $2 RETURNING *
    `, [advisor_id, req.params.id]);

    if (updateRes.rowCount === 0) return res.status(404).json({ error: 'Lead no encontrado' });

    await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)', [req.params.id, req.user.id, 'Reasignó el lead']);

    // Aviso al asesor: una asignación manual no la provoca él, así que sin esto
    // el lead le aparece en la lista sin que nadie se lo haya dicho.
    const l = updateRes.rows[0];
    await query('INSERT INTO notificaciones (usuario_id, lead_id, tipo, mensaje) VALUES ($1, $2, $3, $4)',
      [advisor_id, l.id, 'asignacion',
       `${req.user.nombre || 'Un responsable'} te asignó el lead ${l.full_name || l.phone || ''}`.trim()]);

    res.json({ lead: updateRes.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Error reasignando lead' });
  }
});
// Endpoint invisible para mantener "vivo" el lead y evitar el rescate de 10 min
router.post('/:id/heartbeat', authMiddleware, async (req, res) => {
  try {
    const leadId = parseInt(req.params.id, 10);
    const upd = await query(`
      UPDATE leads 
      SET assigned_at = NOW() 
      WHERE id = $1 AND assigned_to = $2 AND estado = 'pendiente'
      RETURNING id
    `, [leadId, req.user.id]);
    
    if (upd.rowCount === 0) return res.status(400).json({ error: 'No aplicable' });
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

module.exports = router;
