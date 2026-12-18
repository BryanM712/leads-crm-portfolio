'use strict';

// Datos reales: se leen de la base de hub con la conexión de SOLO LECTURA de Lip (lip/base.js).
//
// Las consultas COPIAN las de hub (routes/etl.js, rutas /api/etl/fastgem-real, /ring-central-real y
// /fastgem-leads-real, recibido el 1 dic), para que las cifras sean las mismas de Team Sales:
// - Asesor de cada venta: alias de extra_data->>'Rep' (fuente fastgem) con sus vigencias. Sin cruce = "OTRO" (no entra).
// - Grupo: el que tenía el asesor en la fecha (etl_usuario_leadrep_vigencia) y, si no hay, su grupo actual.
// - Ventas: órdenes con Install Date, cuya cuenta del archivo no sea "OTRO" y con cliente_id numérico,
//   sin filtrar por estado. ventas = productos (con el caso de AT&T Wireless); ordenes = "Cant. Clientes" (o 1).
// - Llamadas: las contestadas, como Ring Central y Team Sales desde el 4 dic (sin internas, una por Session Id);
//   asesor por nombre y, si no, por asesor. Asistencia = 1 o más. No contestadas = "Missed" + "VM/Missed" (cálculo anterior).
// - Leads: leads_fastgem por fecha de creación, asesor por rep (o extra_data->>'Rep').
// - Cuentas y campañas (FASTGEM, FASTGEM LEADS, META LEADS y RING CENTRAL): datos-campanas.js.
// Si hub cambia estas consultas, hay que actualizarlas aquí (la comparación diaria contra hub es la condición 2 de 8.9).
const F = require('./fechas');

const GRUPOS = process.env.LIP_GRUPOS ? process.env.LIP_GRUPOS.split(',').map((g) => g.trim().toUpperCase()).filter(Boolean) : null;
const VIGENCIA_MS = 10 * 60 * 1000; // los datos se suben una vez al día: se releen cada 10 minutos

const { poolLectura } = require('./base');
const { leerCampanas } = require('./datos-campanas');
const conexion = () => poolLectura();

// Copia de MapUserFastgem, MapUserRing y MapUserLeadRep de buildMappingCtes() en hub.
const MAPAS = `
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
  )`;

const SQL = {
  ventas: `WITH ${MAPAS},
  Ventas AS (
    SELECT DISTINCT ON (f.id)
      f.fecha::date AS fecha,
      uf.usuario_id,
      COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), '')) AS lead,
      COALESCE(NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Clientes', ''), '[^0-9]', '', 'g'), '')::int, 1) AS cli,
      CASE
        WHEN NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Productos', ''), '[^0-9]', '', 'g'), '') IS NOT NULL
          THEN regexp_replace(f.extra_data->>'Cant. Productos', '[^0-9]', '', 'g')::int
        WHEN UPPER(COALESCE(f.extra_data->>'Provider', '')) = 'AT&T WIRELESS'
             AND COALESCE(f.extra_data->>'Package', '') ~ '^[0-9]+'
          THEN COALESCE(NULLIF(regexp_replace(LEFT(f.extra_data->>'Package', 2), '[^0-9]', '', 'g'), '')::int, 1)
        ELSE 1
      END AS prod
    FROM analisis_marketing.fastgem f
    JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
      AND f.fecha::date BETWEEN uf.desde AND uf.hasta
    LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
      AND f.fecha::date BETWEEN lr.desde AND lr.hasta
    WHERE f.fecha BETWEEN $1::date AND $2::date
      AND COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
      AND COALESCE(TRIM(f.extra_data->>'Cuenta'), '') <> 'OTRO'
      AND f.cliente_id ~ '^[0-9]+$'
    ORDER BY f.id, (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
  )
  SELECT fecha::text AS fecha, usuario_id AS id, lead, sum(cli)::int AS ordenes, sum(prod)::int AS ventas
  FROM Ventas WHERE lead IS NOT NULL GROUP BY 1, 2, 3`,

  // Llamadas (contestadas): copia de DedupedRc de /api/etl/ring-central-real (Bryan, 3 y 4 dic, v1.41.97 y
  // v1.41.126), que alimenta Ring Central y Team Sales: sin internas, solo "Answered" (vacío cuenta como
  // Answered) y una por "Session Id" (la de mayor duración; sin Session Id, cada fila cuenta). El asesor es el
  // de esa fila. total = llamadas = esa cifra.
  // No contestadas ("Missed" y "VM/Missed"): igual que antes (cada fila, con internas). hub ya no las muestra;
  // la alerta queda así hasta hablarlo con Bryan (decisión del usuario, 7 dic).
  llamadas: `WITH ${MAPAS},
  Contestadas AS (
    SELECT DISTINCT ON (COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text))
      rc.id, rc.fecha, rc.nombre, rc.asesor
    FROM analisis_marketing.ring_central rc
    WHERE rc.fecha BETWEEN $1::date AND $2::date
      AND COALESCE(TRIM(rc.direccion), '') <> 'Internal'
      AND LOWER(COALESCE(NULLIF(TRIM(rc.resultado), ''), 'answered')) = 'answered'
    ORDER BY COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text),
             COALESCE(rc.duracion_seg, 0) DESC,
             rc.id DESC
  ),
  Filas AS (
    SELECT id, fecha, nombre, asesor, true AS contestada FROM Contestadas
    UNION ALL
    SELECT rc.id, rc.fecha, rc.nombre, rc.asesor, false
    FROM analisis_marketing.ring_central rc
    WHERE rc.fecha BETWEEN $1::date AND $2::date
      AND COALESCE(rc.resultado, 'Answered') IN ('Missed', 'VM/Missed')
  ),
  Llamadas AS (
    SELECT DISTINCT ON (rc.contestada, rc.id)
      rc.fecha::date AS fecha,
      COALESCE(ur1.usuario_id, ur2.usuario_id) AS usuario_id,
      COALESCE(lr.lead_rep, NULLIF(TRIM(COALESCE(ur1.default_lead_rep, ur2.default_lead_rep)), '')) AS lead,
      rc.contestada
    FROM Filas rc
    LEFT JOIN MapUserRing ur1 ON ur1.alias_clean = LOWER(TRIM(rc.nombre))
      AND rc.fecha::date BETWEEN ur1.desde AND ur1.hasta
    LEFT JOIN MapUserRing ur2 ON ur1.usuario_id IS NULL
      AND ur2.alias_clean = LOWER(TRIM(rc.asesor))
      AND rc.fecha::date BETWEEN ur2.desde AND ur2.hasta
    LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = COALESCE(ur1.usuario_id, ur2.usuario_id)
      AND rc.fecha::date BETWEEN lr.desde AND lr.hasta
    ORDER BY rc.contestada, rc.id,
             (COALESCE(ur1.hasta, ur2.hasta) - COALESCE(ur1.desde, ur2.desde)) ASC,
             COALESCE(ur1.desde, ur2.desde) DESC,
             (lr.hasta - lr.desde) ASC, lr.desde DESC
  )
  SELECT fecha::text AS fecha, usuario_id AS id, lead,
    count(*) FILTER (WHERE contestada)::int AS total,
    count(*) FILTER (WHERE contestada)::int AS llamadas,
    count(*) FILTER (WHERE NOT contestada)::int AS no_contestadas
  FROM Llamadas WHERE usuario_id IS NOT NULL AND lead IS NOT NULL GROUP BY 1, 2, 3`,

  leads: `WITH ${MAPAS},
  Leads AS (
    SELECT DISTINCT ON (l.id)
      l.created_date::date AS fecha,
      uf.usuario_id,
      COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), '')) AS lead
    FROM analisis_marketing.leads_fastgem l
    JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(l.rep), ''), l.extra_data->>'Rep')))
      AND l.created_date::date BETWEEN uf.desde AND uf.hasta
    LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
      AND l.created_date::date BETWEEN lr.desde AND lr.hasta
    WHERE l.created_date >= $1::date AND l.created_date < ($2::date + 1)
    ORDER BY l.id, (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
  )
  SELECT fecha::text AS fecha, usuario_id AS id, lead, count(*)::int AS leads
  FROM Leads WHERE lead IS NOT NULL GROUP BY 1, 2, 3`,

  // Meta Leads por asesor (decisión del 7 dic: los team leaders los consultan por asesor, grupo o periodo,
  // sin cuenta ni campaña). Copia de /api/leads-meta/data (routes/leads_meta.js): fecha del lead en hora de
  // Colombia y grupo = el actual del asesor asignado. Los leads sin asesor asignado no entran aquí.
  metaLeads: `SELECT x.fecha, x.id, x.lead, count(*)::int AS meta_leads
  FROM (
    SELECT
      TO_CHAR(COALESCE(l.lead_date, (l.fecha_meta || ' ' || COALESCE(l.hora_meta, '00:00:00'))::timestamp, l.created_at)
        AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS fecha,
      u.id, NULLIF(TRIM(u.lead_rep), '') AS lead
    FROM public.leads l
    JOIN public.usuarios u ON l.assigned_to = u.id
  ) x
  WHERE x.fecha BETWEEN $1 AND $2 AND x.lead IS NOT NULL
  GROUP BY 1, 2, 3`,

  // Asesores con grupo actual (para que salgan aunque no tengan actividad, y para saber quién está activo).
  usuarios: `SELECT u.id, u.nombre, u.activo, u.lead_rep
    FROM public.usuarios u
    WHERE coalesce(u.archivado, false) = false
      AND (substring(u.lead_rep from '\\(([^)]+)\\)\\s*$') IS NOT NULL OR u.lead_rep ~* '^GRUPO\\s+')`,
  nombres: 'SELECT u.id, u.nombre, u.activo, u.lead_rep FROM public.usuarios u WHERE u.id = ANY($1)',
  // Días con llamadas cargadas en toda la empresa (para no tomar un día sin archivo como "todos faltaron").
  diasConLlamadas: `SELECT DISTINCT fecha::text AS fecha FROM analisis_marketing.ring_central
    WHERE fecha BETWEEN $1::date AND $2::date AND resultado = 'Answered'`,
  cargas: `SELECT platform, max(date_max)::text AS hasta, max(created_at) AS subida
    FROM analisis_marketing.etl_historial_cargas
    WHERE NOT undone AND platform IN ('fastgem', 'ringcentral', 'leads_fastgem')
    GROUP BY 1`,
};

// "NELSON FLOYD (GRUPO 1)" → "GRUPO 1". Sin etiqueta entre paréntesis (por ejemplo "Training") → null.
function etiquetaGrupo(leadRep) {
  const s = String(leadRep || '').trim();
  const m = s.match(/\(([^)]+)\)\s*$/);
  if (m) return m[1].trim().toUpperCase().replace(/\s+/g, ' ');
  if (/^GRUPO\s+/i.test(s)) return s.toUpperCase().replace(/\s+/g, ' ');
  return null;
}

async function leer(hoy) {
  let mes = F.mesDe(hoy);
  for (let i = 0; i < 3; i++) mes = F.mesAnterior(mes);
  const desde = `${mes}-01`;
  const hasta = F.sumarDias(hoy, -1);
  const db = conexion();

  // Tiempo de cada consulta, para los registros (velocidad, 2 dic).
  const tiempos = {};
  const inicio = Date.now();
  const medir = (nombre, consulta) => {
    const t = Date.now();
    return consulta.then((r) => { tiempos[nombre] = Date.now() - t; return r; });
  };
  // Cuentas y campañas (lip-campanas): si fallan, el panel sigue funcionando y el chat responde sin ese bloque.
  const campanasLeidas = medir('campanas', leerCampanas(db, MAPAS, desde, hasta, etiquetaGrupo))
    .then((r) => {
      // Costos de Google Ads y Meta Ads: si fallan, el resto de las campañas sigue (queda en el registro).
      for (const falla of r.faltanCostos || []) console.error(`[lip] [base] no se pudieron leer los costos de ${falla}`);
      return r;
    })
    .catch((e) => { console.error(`[lip] [base] no se pudieron leer las campañas: ${e.message}`); return null; });
  // Meta Leads por asesor: si fallan, el resto sigue y la columna sale en 0 (queda en el registro).
  const metaLeidos = medir('metaLeads', db.query(SQL.metaLeads, [desde, hasta]))
    .catch((e) => { console.error(`[lip] [base] no se pudieron leer los Meta Leads: ${e.message}`); return { rows: [] }; });
  const [ventas, llamadas, leads, usuarios, conLlamadas, cargas, campanas, metaLeads] = await Promise.all([
    medir('ventas', db.query(SQL.ventas, [desde, hasta])),
    medir('llamadas', db.query(SQL.llamadas, [desde, hasta])),
    medir('leads', db.query(SQL.leads, [desde, hasta])),
    medir('usuarios', db.query(SQL.usuarios)),
    medir('dias', db.query(SQL.diasConLlamadas, [desde, hasta])),
    medir('cargas', db.query(SQL.cargas)),
    campanasLeidas,
    metaLeidos,
  ]);
  console.log(`[lip] [tiempos] base de hub leída en ${Date.now() - inicio} ms (${Object.entries(tiempos).map(([k, v]) => `${k} ${v}`).join(', ')})`);

  // Cada asesor se cuenta en el grupo que tenía el día de la venta o la llamada (como hub). Si cambió de grupo,
  // aparece en los dos: en el anterior solo con su historial. Las alertas solo usan su grupo actual.
  const info = new Map(usuarios.rows.map((u) => [u.id, u]));
  const faltan = [...new Set([...ventas.rows, ...llamadas.rows, ...leads.rows, ...metaLeads.rows].map((x) => x.id))].filter((id) => !info.has(id));
  if (faltan.length) (await db.query(SQL.nombres, [faltan])).rows.forEach((u) => info.set(u.id, u));

  const asesoresMap = new Map();
  const entrada = (uid, grupo) => {
    if (!grupo || (GRUPOS && !GRUPOS.includes(grupo))) return null;
    const clave = `${uid}|${grupo}`;
    if (!asesoresMap.has(clave)) {
      const u = info.get(uid) || {};
      asesoresMap.set(clave, {
        id: clave, usuarioId: uid, nombre: u.nombre || `Asesor ${uid}`, grupo,
        activo: u.activo !== false && etiquetaGrupo(u.lead_rep) === grupo,
      });
    }
    return clave;
  };
  for (const u of usuarios.rows) entrada(u.id, etiquetaGrupo(u.lead_rep));

  const porFecha = {};
  for (let f = desde; f <= hasta; f = F.sumarDias(f, 1)) porFecha[f] = {};
  const sumar = (x, campos) => {
    const clave = entrada(x.id, etiquetaGrupo(x.lead));
    if (!clave || !porFecha[x.fecha]) return;
    const r = porFecha[x.fecha][clave] || (porFecha[x.fecha][clave] = { ventas: 0, ordenes: 0, total: 0, llamadas: 0, noContestadas: 0, leads: 0, metaLeads: 0 });
    for (const [k, v] of Object.entries(campos)) r[k] += v;
  };
  ventas.rows.forEach((x) => sumar(x, { ventas: x.ventas, ordenes: x.ordenes }));
  llamadas.rows.forEach((x) => sumar(x, { total: x.total, llamadas: x.llamadas, noContestadas: x.no_contestadas }));
  leads.rows.forEach((x) => sumar(x, { leads: x.leads }));
  metaLeads.rows.forEach((x) => sumar(x, { metaLeads: x.meta_leads }));

  // Día de corte: el último día operativo que ya cubren las cargas de ventas y de llamadas.
  const porPlataforma = Object.fromEntries(cargas.rows.map((c) => [c.platform, { hasta: c.hasta, subida: c.subida }]));
  const conLlamadasSet = new Set(conLlamadas.rows.map((x) => x.fecha));
  const respaldo = [...conLlamadasSet].sort().pop() || hasta;
  let corte = [porPlataforma.fastgem?.hasta || respaldo, porPlataforma.ringcentral?.hasta || respaldo, hasta].sort()[0];
  while (!F.esOperativo(corte)) corte = F.sumarDias(corte, -1);

  const diasSinLlamadas = [];
  for (let f = desde; f <= corte; f = F.sumarDias(f, 1)) if (F.esOperativo(f) && !conLlamadasSet.has(f)) diasSinLlamadas.push(f);

  return {
    fuente: 'base', desde, hasta, corte, cargas: porPlataforma, diasSinLlamadas,
    asesores: [...asesoresMap.values()], porFecha, campanas, leidoEn: new Date().toISOString(),
  };
}

let cache = { hoy: null, datos: null, en: 0 };
let enCurso = null;
let falloFondo = false; // la última relectura por detrás falló: se avisa que los datos no están al día
const AVISO_VIEJOS = 'No se pudo actualizar desde la base; se muestran los últimos datos leídos.';

// Una sola lectura de la base a la vez; las demás esperan esa misma.
function releer(hoy) {
  if (!enCurso) {
    enCurso = leer(hoy)
      .then((datos) => { cache = { hoy, datos, en: Date.now() }; falloFondo = false; return datos; })
      .finally(() => { enCurso = null; });
  }
  return enCurso;
}

// Devuelve los datos del día; si la base falla y hay una copia anterior, la usa y avisa (error).
// Velocidad (2 dic): si la copia es del mismo día pero pasó la vigencia, se responde con ella al instante
// y la base se relee por detrás; nadie espera a la base. Solo se espera si no hay copia de hoy
// (arranque o cambio de día), y eso casi siempre lo cubre precalentar() de datos.js.
async function obtenerDatos(hoy) {
  if (cache.hoy === hoy && cache.datos) {
    if (Date.now() - cache.en >= VIGENCIA_MS) {
      releer(hoy).catch((e) => { falloFondo = true; console.error(`[lip] [base] no se pudieron actualizar los datos: ${e.message}`); });
    }
    return falloFondo ? { ...cache.datos, error: AVISO_VIEJOS } : cache.datos;
  }
  try {
    return await releer(hoy);
  } catch (e) {
    console.error(`[lip] [base] no se pudieron leer los datos: ${e.message}`);
    if (cache.datos) return { ...cache.datos, error: AVISO_VIEJOS };
    throw Object.assign(new Error('No se pudo leer la base de datos de hub.'), { status: 503, publico: true });
  }
}

module.exports = { obtenerDatos, etiquetaGrupo, SQL, GRUPOS };
