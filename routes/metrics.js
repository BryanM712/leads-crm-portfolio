const express = require('express');
const { query } = require('../db');
const { authMiddleware, teamLeaderOrAdmin } = require('../middleware');

const router = express.Router();

// Momento real del lead, en hora de Colombia.
//
// Las columnas son "timestamp/date/time without time zone" y sheets.js las
// escribe con toISOString(), que devuelve siempre UTC. Postgres no convierte
// nada -son naive-, asi que lo que hay guardado es UTC y lo que se leia era UTC:
// el mapa de calor mostraba la franja activa a las 13:00-21:00, que en Bogota
// son las 08:00-16:00. Cinco horas corridas.
//
// AT TIME ZONE 'UTC' interpreta el valor naive como UTC, y el segundo AT TIME
// ZONE lo baja a Bogota. Se usa el nombre de zona en vez de restar 5 horas para
// que siga siendo correcto si algun dia Colombia adopta horario de verano.
//
// Cuando no hay lead_date se reconstruye con fecha_meta + hora_meta, que son la
// misma marca partida en dos. Si tampoco hay hora_meta el resultado es NULL: son
// las filas sin fecha de origen, que las graficas excluyen a proposito.
//
// OJO: no cambiar sheets.js para que escriba hora local. El dato guardado y esta
// conversion tienen que seguir de acuerdo; si el escritor pasa a hora local, las
// 4816 filas antiguas quedarian desplazadas cinco horas respecto a las nuevas.
const ZONA = 'America/Bogota';
const momentoBogota = (a = 'l.') =>
  `(COALESCE(${a}lead_date, ${a}fecha_meta + ${a}hora_meta) AT TIME ZONE 'UTC' AT TIME ZONE '${ZONA}')`;

// Shared filter builder — returns { params, sqlWhere, needsUserJoin }
function buildFilter(reqQuery, userInfo) {
  const { from, to, cuenta, campaign, asesor, lead_rep: repFilter } = reqQuery;
  const params = [];
  const clauses = [];

  // Rango de fechas. Usa la misma expresion que agrupan las graficas
  // -lead_date primero, fecha_meta de respaldo- para que filtrar por un rango y
  // agrupar por dia no puedan discrepar.
  //
  // created_at queda fuera a proposito: es cuando se subio el lead, no cuando
  // llego. Mezclarlos hacia que las cargas masivas cayeran en el rango por su
  // fecha de importacion.
  const FECHA = `${momentoBogota()}::date`;
  if (from) {
    params.push(from);
    clauses.push(`${FECHA} >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    clauses.push(`${FECHA} <= $${params.length}::date`);
  }

  // Content filters
  if (cuenta) { params.push(cuenta); clauses.push(`l.cuenta = $${params.length}`); }
  if (campaign) { params.push(campaign); clauses.push(`l.campaign = $${params.length}`); }
  if (asesor && parseInt(asesor)) { params.push(parseInt(asesor)); clauses.push(`l.assigned_to = $${params.length}`); }

  // Scope: team_leader always sees only their group; admin can optionally filter by lead_rep
  const isTeamLeader = userInfo.rol === 'team_leader';
  let needsUserJoin = false;
  if (isTeamLeader) {
    if (userInfo.lead_rep) {
      const parenMatch = userInfo.lead_rep.match(/\(([^)]+)\)/);
      const grupoMatch = userInfo.lead_rep.match(/GRUPO\s+\w+/i);
      const tag = parenMatch ? parenMatch[1].trim() : (grupoMatch ? grupoMatch[0].trim() : null);
      if (tag) {
        params.push(userInfo.lead_rep);
        const p1 = params.length;
        params.push(`%${tag}%`);
        const p2 = params.length;
        clauses.push(`(u.lead_rep = $${p1} OR u.lead_rep ILIKE $${p2} OR l.assigned_to = ${parseInt(userInfo.id, 10)})`);
      } else {
        params.push(userInfo.lead_rep);
        clauses.push(`(u.lead_rep = $${params.length} OR l.assigned_to = ${parseInt(userInfo.id, 10)})`);
      }
    } else {
      clauses.push(`l.assigned_to = ${parseInt(userInfo.id, 10)}`);
    }
    needsUserJoin = true;
  } else if (repFilter) {
    params.push(repFilter);
    clauses.push(`u.lead_rep = $${params.length}`);
    needsUserJoin = true;
  }

  const sqlWhere = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  return { params, sqlWhere, needsUserJoin };
}

// GET /api/metrics/global
router.get('/global', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { params, sqlWhere, needsUserJoin } = buildFilter(req.query, req.user);
    const joinUsers = 'LEFT JOIN usuarios u ON l.assigned_to = u.id';

    const result = await query(`
      SELECT
        COUNT(*) as total_leads,
        SUM(CASE WHEN l.assigned_to IS NOT NULL THEN 1 ELSE 0 END) as asignados,
        SUM(CASE WHEN l.assigned_to IS NULL THEN 1 ELSE 0 END) as sin_asignar,
        -- Reparto del embudo (TOTAL = CONTACTADOS + NO_CONTACTADOS + SIN_CONTACTAR).
        --
        -- "Contactados" exige intento registrado para que un attempt_status
        -- huerfano no cuente dos veces. "No contactados" es el resto de los que
        -- pasaron por un asesor; incluye attempt NULL. "Sin contactar" es que
        -- nadie los ha intentado (misma senal que usa 'sin_intento' en los
        -- filtros y la que marca el importador al crear el lead).
        SUM(CASE WHEN l.numero_intento IS NOT NULL AND l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contactados,
        SUM(CASE WHEN l.numero_intento IS NOT NULL AND (l.attempt_status NOT IN ('contesto', 'contesta') OR l.attempt_status IS NULL) THEN 1 ELSE 0 END) as no_contactados,
        SUM(CASE WHEN l.numero_intento IS NULL THEN 1 ELSE 0 END) as sin_contactar,
        -- 'contestaron' se mantiene como alias de 'contactados' para no romper
        -- consumidores viejos (ej. dashboard del asesor). Los nuevos widgets
        -- deben leer el nombre explicito.
        SUM(CASE WHEN l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contestaron,
        SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) as ventas,
        SUM(CASE WHEN l.resultado = 'no_interesado' THEN 1 ELSE 0 END) as no_interesados,
        SUM(CASE WHEN l.resultado = 'prospecto' THEN 1 ELSE 0 END) as prospectos,
        SUM(CASE WHEN l.estado = 'completado' THEN 1 ELSE 0 END) as completados,
        -- Reparto del donut de estado: nuevos / no completados / completados.
        --
        -- "Nuevo" es un lead al que nadie ha llamado todavia, y la senal es
        -- numero_intento IS NULL, no assigned_to: el importador los inserta asi
        -- a proposito, la escalada los pasa a '1er intento' en la primera
        -- gestion, y el filtro 'sin_intento' del panel usa esa misma columna.
        --
        -- Las tres son excluyentes y suman total_leads. Las cuatro porciones
        -- anteriores no: sin_asignar miraba assigned_to mientras completados y
        -- volver_llamar miraban estado, asi que un lead sin asignar y ya
        -- completado se contaba en dos porciones a la vez.
        --
        -- IS DISTINCT FROM en vez de <> para que un estado NULL cuente como no
        -- completado en lugar de desaparecer de las tres categorias.
        SUM(CASE WHEN l.estado IS DISTINCT FROM 'completado' AND l.numero_intento IS NULL THEN 1 ELSE 0 END) as nuevos,
        SUM(CASE WHEN l.estado IS DISTINCT FROM 'completado' AND l.numero_intento IS NOT NULL THEN 1 ELSE 0 END) as no_completados,
        SUM(CASE WHEN l.estado = 'pendiente' AND l.assigned_to IS NOT NULL THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN l.estado = 'volver_llamar' THEN 1 ELSE 0 END) as volver_llamar,
        AVG(CASE WHEN l.resultado = 'venta' THEN l.sale_amount END) as avg_sale,
        SUM(CASE WHEN l.resultado = 'venta' THEN COALESCE(l.sale_amount, 0) ELSE 0 END) as total_revenue
      FROM leads l
      ${joinUsers}
      ${sqlWhere}
    `, params);

    res.json({ global: result.rows[0] || {} });
  } catch (err) {
    console.error('/metrics/global error:', err.message);
    res.status(500).json({ error: 'Error calculando métricas globales' });
  }
});

// GET /api/metrics/by-advisor
router.get('/by-advisor', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { params, sqlWhere, needsUserJoin } = buildFilter(req.query, req.user);

    const result = await query(`
      SELECT
        u.id, u.nombre as name, u.foto_url,
        COUNT(l.id) as total,
        SUM(CASE WHEN l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contestaron,
        SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) as ventas,
        SUM(CASE WHEN l.estado = 'completado' THEN 1 ELSE 0 END) as completados,
        SUM(CASE WHEN l.estado = 'pendiente' AND l.assigned_to IS NOT NULL THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN l.estado = 'volver_llamar' THEN 1 ELSE 0 END) as agendados,
        ROUND(100.0 * SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) / NULLIF(COUNT(l.id), 0), 1) as conversion_rate,
        ROUND(100.0 * SUM(CASE WHEN l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) / NULLIF(COUNT(l.id), 0), 1) as contact_rate
      FROM usuarios u
      LEFT JOIN leads l ON l.assigned_to = u.id
      ${sqlWhere ? sqlWhere.replace('WHERE', 'AND') : ''}
      GROUP BY u.id, u.nombre, u.foto_url
      HAVING COUNT(l.id) > 0
      ORDER BY ventas DESC
    `, params);

    res.json({ byAdvisor: result.rows });
  } catch (err) {
    console.error('/metrics/by-advisor error:', err.message);
    res.status(500).json({ error: 'Error calculando métricas por asesor' });
  }
});

// GET /api/metrics/by-campaign
router.get('/by-campaign', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { params, sqlWhere, needsUserJoin } = buildFilter(req.query, req.user);
    const joinUsers = needsUserJoin ? 'LEFT JOIN usuarios u ON l.assigned_to = u.id' : '';

    const limit = parseInt(req.query.limit, 10) || 50;
    const sort = req.query.sort === 'conversion' ? 'conversion_rate DESC, total DESC' : 'total DESC';

    const result = await query(`
      SELECT
        COALESCE(l.cuenta, 'Sin cuenta') as cuenta,
        COALESCE(l.campaign, 'Sin campaña') as campaign,
        map_logo.logo_url,
        COUNT(*) as total,
        SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) as ventas,
        SUM(CASE WHEN l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contestaron,
        ROUND(100.0 * SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 1) as conversion_rate
      FROM leads l
      ${joinUsers}
      LEFT JOIN (SELECT DISTINCT ON (LOWER(cuenta)) cuenta, logo_url FROM analisis_marketing.etl_mapeo_cuentas WHERE logo_url IS NOT NULL) map_logo ON LOWER(map_logo.cuenta) = LOWER(COALESCE(l.cuenta, ''))
      ${sqlWhere}
      GROUP BY COALESCE(l.cuenta, 'Sin cuenta'), COALESCE(l.campaign, 'Sin campaña'), map_logo.logo_url
      ORDER BY ${sort}
      LIMIT $${params.length + 1}
    `, [...params, limit]);

    res.json({ byCampaign: result.rows });
  } catch (err) {
    console.error('/metrics/by-campaign error:', err.message);
    res.status(500).json({ error: 'Error calculando métricas por campaña' });
  }
});

// GET /api/metrics/timeline
router.get('/timeline', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { params, sqlWhere, needsUserJoin } = buildFilter(req.query, req.user);
    const joinUsers = needsUserJoin ? 'LEFT JOIN usuarios u ON l.assigned_to = u.id' : '';

    // FECHA_LEAD: la fecha en que llego el lead. Nunca la de subida.
    //
    // Las tres columnas candidatas se midieron contra produccion y solo una
    // guarda el dato real. El 11-08 entraron 3008 filas en 2,2 segundos -de
    // 22:27:51 a 22:27:54-, todas con fecha_meta puesta al 11-08 y ninguna con
    // hora. De esas, 1830 llevan lead_date repartido en 43 dias distintos, del
    // 25-06 al 06-08.
    //
    // O sea: llegaron a lo largo de mes y medio y se subieron juntas. lead_date
    // conserva la fecha de origen; fecha_meta, al menos en las cargas masivas,
    // es la fecha de importacion disfrazada. De ahi el orden, y de ahi que
    // created_at desaparezca de la cadena: agrupar por fecha de subida es
    // exactamente lo que fabricaba el pico.
    //
    // El ::date se aplica ya en hora de Colombia, asi que un lead de las 20:00
    // de Bogota cuenta en su dia y no en el siguiente, como pasaba al cortar la
    // fecha sobre el valor UTC.
    const FECHA_LEAD = `${momentoBogota()}::date`;

    // Las filas sin lead_date y sin hora_meta perdieron su fecha de origen en
    // la importacion; lo unico que queda de ellas es el dia en que se subieron.
    // Se excluyen del grafico y se cuentan aparte, para que el front las muestre
    // como "N/A - sin fecha de origen" en lugar de amontonarlas en una barra de
    // 1178 el 11-08 que nunca ocurrio. Es la misma regla que ya aplicaba el
    // heatmap; ahora las dos graficas cuentan lo mismo.
    const SIN_FECHA = ' (l.lead_date IS NULL AND l.hora_meta IS NULL)';

    // El filtro y el GROUP BY tienen que usar la MISMA expresion. Antes el
    // filtro miraba COALESCE(lead_date, created_at) mientras el group by
    // incluia fecha_meta, asi que una fila podia quedar fuera del rango por su
    // lead_date y pertenecer aun asi a un dia que si estaba dentro.
    const baseWhere = sqlWhere || `WHERE ${FECHA_LEAD} >= CURRENT_DATE - INTERVAL '30 days'`;
    const chartWhere = baseWhere + (baseWhere.includes('WHERE') ? ' AND NOT' + SIN_FECHA : ' WHERE NOT' + SIN_FECHA);

    const [result, nullResult] = await Promise.all([
      query(`
        SELECT
          TO_CHAR(${FECHA_LEAD}, 'DD/MM') as date,
          ${FECHA_LEAD} as raw_date,
          COUNT(*) as total,
          -- 'contactados' reemplaza a 'ventas' en la grafica de Leads por Dia:
          -- la decision operativa diaria es cuantos leads se logran hablar, no
          -- cuantas ventas se cerraron -ese KPI vive en el Resumen-. 'ventas' se
          -- deja en el payload por si otro consumidor aun lo pide.
          SUM(CASE WHEN l.attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contactados,
          SUM(CASE WHEN l.resultado = 'venta' THEN 1 ELSE 0 END) as ventas
        FROM leads l
        ${joinUsers}
        ${chartWhere}
        GROUP BY ${FECHA_LEAD}, TO_CHAR(${FECHA_LEAD}, 'DD/MM')
        ORDER BY raw_date ASC
      `, params),
      query(`
        SELECT COUNT(*) as cnt
        FROM leads l
        ${joinUsers}
        ${baseWhere + (baseWhere.includes('WHERE') ? ' AND' + SIN_FECHA : ' WHERE' + SIN_FECHA)}
      `, params),
    ]);

    res.json({ timeline: result.rows, null_date_count: parseInt(nullResult.rows[0]?.cnt || 0) });
  } catch (err) {
    console.error('/metrics/timeline error:', err.message);
    res.status(500).json({ error: 'Error calculando línea de tiempo' });
  }
});

// GET /api/metrics/heatmap
router.get('/heatmap', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { params, sqlWhere, needsUserJoin } = buildFilter(req.query, req.user);
    const joinUsers = needsUserJoin ? 'LEFT JOIN usuarios u ON l.assigned_to = u.id' : '';

    // El heatmap responde "a que hora entran los leads", asi que solo puede
    // contar filas cuya hora real se conozca. lead_date dejo de rellenarse,
    // pero hora_meta si viene poblado, y sirve igual.
    //
    // Las filas sin ninguna de las dos SE EXCLUYEN a proposito: son cargas
    // historicas (1178 el 11-08 y 346 el 20-08) que comparten la hora de
    // importacion. Si se les aplica created_at como respaldo, se amontonan
    // todas en una franja y fabrican un pico que no existio: en la prueba
    // salian 1189 leads un martes a las 22:00.
    // Dia y hora salen del MISMO instante ya convertido a Bogota. Antes se
    // sacaban por separado -el dia de fecha_meta y la hora de hora_meta-, asi
    // que un lead de las 21:00 de Bogota, que en UTC es la 02:00 del dia
    // siguiente, caia en el dia correcto pero en la franja equivocada.
    const FECHA_LEAD = `${momentoBogota()}::date`;
    const HORA_LEAD  = `EXTRACT(HOUR FROM ${momentoBogota()})`;

    const baseWhere = sqlWhere || `WHERE ${FECHA_LEAD} >= CURRENT_DATE - INTERVAL '30 days'`;
    const sinHora = ' (l.lead_date IS NULL AND l.hora_meta IS NULL)';
    const chartWhere = baseWhere + (baseWhere.includes('WHERE') ? ' AND NOT' + sinHora : ' WHERE NOT' + sinHora);

    const [result, nullResult] = await Promise.all([
      query(`
        SELECT
          CASE EXTRACT(ISODOW FROM ${FECHA_LEAD})
            WHEN 1 THEN 'Lun' WHEN 2 THEN 'Mar' WHEN 3 THEN 'Mié'
            WHEN 4 THEN 'Jue' WHEN 5 THEN 'Vie' WHEN 6 THEN 'Sáb' WHEN 7 THEN 'Dom'
          END as day,
          LPAD((${HORA_LEAD})::int::text, 2, '0') || ':00' as hour,
          EXTRACT(ISODOW FROM ${FECHA_LEAD}) as day_num,
          COUNT(*) as value
        FROM leads l
        ${joinUsers}
        ${chartWhere}
        GROUP BY EXTRACT(ISODOW FROM ${FECHA_LEAD}), (${HORA_LEAD})::int
        ORDER BY day_num ASC, hour ASC
      `, params),
      query(`
        SELECT COUNT(*) as cnt
        FROM leads l
        ${joinUsers}
        ${baseWhere + (baseWhere.includes('WHERE') ? ' AND' + sinHora : ' WHERE' + sinHora)}
      `, params),
    ]);

    res.json({ heatmap: result.rows, null_date_count: parseInt(nullResult.rows[0]?.cnt || 0) });
  } catch (err) {
    console.error('/metrics/heatmap error:', err.message);
    res.status(500).json({ error: 'Error calculando heatmap', details: err.message });
  }
});

// GET /api/metrics/filter-options — returns distinct filter values for dropdowns
router.get('/filter-options', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const isTeamLeader = req.user.rol === 'team_leader';
    let advSql = `SELECT id, nombre FROM usuarios WHERE activo = true`;
    let advParams = [];

    if (isTeamLeader) {
      if (req.user.lead_rep) {
        const parenMatch = req.user.lead_rep.match(/\(([^)]+)\)/);
        const grupoMatch = req.user.lead_rep.match(/GRUPO\s+\w+/i);
        const tag = parenMatch ? parenMatch[1].trim() : (grupoMatch ? grupoMatch[0].trim() : null);
        if (tag) {
          advParams = [req.user.lead_rep, `%${tag}%`, req.user.id];
          advSql += ` AND (lead_rep = $1 OR lead_rep ILIKE $2 OR id = $3)`;
        } else {
          advParams = [req.user.lead_rep, req.user.id];
          advSql += ` AND (lead_rep = $1 OR id = $2)`;
        }
      } else {
        advParams = [req.user.id];
        advSql += ` AND id = $1`;
      }
    }
    advSql += ` ORDER BY nombre`;

    const [cuentasRes, campaignsRes, leadRepsRes, advisorsRes] = await Promise.all([
      query(`SELECT DISTINCT cuenta FROM leads WHERE cuenta IS NOT NULL AND cuenta != '' ORDER BY cuenta LIMIT 100`),
      query(`SELECT DISTINCT campaign FROM leads WHERE campaign IS NOT NULL AND campaign != '' ORDER BY campaign LIMIT 200`),
      query(`SELECT DISTINCT lead_rep FROM usuarios WHERE lead_rep IS NOT NULL AND lead_rep != '' ORDER BY lead_rep`),
      query(advSql, advParams),
    ]);

    res.json({
      cuentas: cuentasRes.rows.map(r => r.cuenta),
      campaigns: campaignsRes.rows.map(r => r.campaign),
      leadReps: leadRepsRes.rows.map(r => r.lead_rep),
      advisors: advisorsRes.rows,
    });
  } catch (err) {
    console.error('/metrics/filter-options error:', err.message);
    res.status(500).json({ error: 'Error loading filter options' });
  }
});

// GET /api/metrics/my — Advisor's own metrics
router.get('/my', authMiddleware, async (req, res) => {
  try {
    const { from, to } = req.query;
    const params = [req.user.id];
    let dateClause = '';
    // Sin alias de tabla aqui, pero la misma regla que en buildFilter: fecha de
    // llegada del lead en hora de Colombia, nunca la de subida.
    const FECHA = `${momentoBogota('')}::date`;
    if (from) { params.push(from); dateClause += ` AND ${FECHA} >= $${params.length}::date`; }
    if (to) { params.push(to); dateClause += ` AND ${FECHA} <= $${params.length}::date`; }

    const result = await query(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN attempt_status IN ('contesto', 'contesta') THEN 1 ELSE 0 END) as contestaron,
        SUM(CASE WHEN resultado = 'venta' THEN 1 ELSE 0 END) as ventas,
        SUM(CASE WHEN estado = 'pendiente' AND assigned_to IS NOT NULL THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN estado = 'volver_llamar' THEN 1 ELSE 0 END) as volver_llamar,
        ROUND(100.0 * SUM(CASE WHEN resultado = 'venta' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 1) as conversion_rate
      FROM leads WHERE assigned_to = $1 ${dateClause}
    `, params);

    res.json({ metrics: result.rows[0] || {} });
  } catch (err) {
    res.status(500).json({ error: 'Error calculando métricas personales' });
  }
});

module.exports = router;
