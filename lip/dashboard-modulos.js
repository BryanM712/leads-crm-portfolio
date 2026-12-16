'use strict';

// Conectores de solo lectura (Entrega 2) para los módulos adicionales activos de hub:
// - Tickets (public.tickets): bandeja de tickets por estado, origen, sección y urgencia
// - Brevo (analisis_marketing.brevo_campaigns): campañas de email marketing (solo Marketing/Admin)
//
// Nota: Leads CRM, Liquidaciones y Solicitudes a Marketing quedan pospuestos por decisión del usuario (7 dic).
// Todos usan consultas parametrizadas de SOLO LECTURA y aplican RBAC estricto según perfil.
// En modo sintético (sin base real) devuelven datos deterministas con el mismo formato y RBAC.

const { normalizar } = require('./blindaje');

const MODULOS_EXTRAS = new Set(['tickets_hub', 'brevo_email']);

const redondear = (v, d = 1) => {
  const f = 10 ** d;
  return Math.round((Number(v) || 0) * f) / f;
};
const coincideTexto = (valor, filtro) => !filtro || normalizar(valor).includes(normalizar(filtro));

// Topes de filas por consulta. Si se alcanzan, el dashboard lo avisa en vez de mostrar cifras recortadas en silencio.
const LIMITE_TICKETS = 5000;
const LIMITE_BREVO = 2000;

// Un mismo aviso no se repite aunque varios bloques usen el mismo dataset.
function avisar(avisos, msg) {
  if (!avisos.includes(msg)) avisos.push(msg);
}
function avisarTope(avisos, rows, limite, modulo) {
  if (rows.length >= limite) avisar(avisos, `${modulo}: se tomaron solo los ${limite.toLocaleString('es-CO')} registros más recientes del periodo; las cifras pueden quedar por debajo de las reales. Acorta el periodo.`);
}

/* ---------- 1. Tickets de hub (public.tickets) ---------- */

const SQL_TICKETS = `
  SELECT
    id,
    COALESCE(NULLIF(TRIM(origen), ''), 'reporte') AS origen,
    COALESCE(NULLIF(TRIM(estado), ''), 'pendiente') AS estado,
    COALESCE(urgente, false) AS urgente,
    COALESCE(NULLIF(TRIM(seccion), ''), 'General') AS seccion,
    COALESCE(NULLIF(TRIM(usuario_nombre), ''), 'Sin usuario') AS usuario,
    TO_CHAR(creado_en AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS fecha
  FROM public.tickets
  WHERE (creado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $1::date AND $2::date
    AND ($3::text IS NULL OR estado = $3::text)
  ORDER BY creado_en DESC
  LIMIT ${LIMITE_TICKETS}`;

// El filtro "estado" del dashboard es común a todos los bloques (en clientes es, por ejemplo, "vendido").
// A Tickets solo se aplica si nombra uno de sus estados (pendiente, en revisión, resuelto); si no, se ignora.
const ESTADOS_TICKET = ['pendiente', 'en_revision', 'resuelto'];
function estadoTicketDe(filtro) {
  const f = normalizar(filtro).replace(/_/g, ' ');
  if (!f) return null;
  return ESTADOS_TICKET.find((e) => {
    const nombre = e.replace(/_/g, ' ');
    return (f.length >= 4 && nombre.includes(f)) || f.startsWith(nombre.slice(0, 6));
  }) || null;
}

function ticketsSinteticos(periodo) {
  return [
    { id: 1, origen: 'lip', estado: 'pendiente', urgente: false, seccion: 'Lip', usuario: 'Nelson Floyd', fecha: periodo.hasta },
    { id: 2, origen: 'reporte', estado: 'pendiente', urgente: true, seccion: 'Dashboard General', usuario: 'Santiago Giraldo', fecha: periodo.hasta },
    { id: 3, origen: 'lip', estado: 'en_revision', urgente: false, seccion: 'Lip', usuario: 'Daniela Giraldo', fecha: periodo.desde },
    { id: 4, origen: 'reporte', estado: 'resuelto', urgente: true, seccion: 'Carga ETL', usuario: 'Admin Uno', fecha: periodo.desde },
    { id: 5, origen: 'reporte', estado: 'resuelto', urgente: false, seccion: 'Leads Meta', usuario: 'Nelson Floyd', fecha: periodo.hasta },
  ];
}

async function consultarTickets(periodo, filtros, perfil, dimension, { todos, dbLectura, avisos }) {
  if (!perfil.veTickets) return [];
  const estado = estadoTicketDe(filtros.estado);
  let rows;
  if (todos.fuente === 'base' && dbLectura) {
    try {
      const r = await dbLectura.query(SQL_TICKETS, [periodo.desde, periodo.hasta, estado]);
      rows = r.rows;
      avisarTope(avisos, rows, LIMITE_TICKETS, 'Tickets');
    } catch (_) {
      avisar(avisos, 'La bandeja de Tickets no está disponible en la base de datos.');
      rows = [];
    }
  } else {
    rows = ticketsSinteticos(periodo).filter((r) => !estado || r.estado === estado);
  }

  const ETIQ_ESTADO = { pendiente: 'Pendiente', en_revision: 'En revisión', resuelto: 'Resuelto' };
  const ETIQ_ORIGEN = { lip: 'Desde Lip', reporte: 'Reportar problema' };
  const mapa = new Map();
  for (const r of rows) {
    let clave;
    if (dimension === 'total') clave = 'Total';
    else if (dimension === 'estado') clave = ETIQ_ESTADO[r.estado] || r.estado;
    else if (dimension === 'origen') clave = ETIQ_ORIGEN[r.origen] || r.origen;
    else if (dimension === 'seccion') clave = r.seccion;
    else if (dimension === 'usuario') clave = r.usuario;
    else clave = r.fecha;

    let acc = mapa.get(clave);
    if (!acc) {
      acc = { clave, etiqueta: clave, total: 0, pendientes: 0, enRevision: 0, resueltos: 0, urgentes: 0, desdeLip: 0, desdeReporte: 0 };
      mapa.set(clave, acc);
    }
    acc.total += 1;
    if (r.estado === 'pendiente') acc.pendientes += 1;
    else if (r.estado === 'en_revision') acc.enRevision += 1;
    else if (r.estado === 'resuelto') acc.resueltos += 1;
    if (r.urgente) acc.urgentes += 1;
    if (r.origen === 'lip') acc.desdeLip += 1; else acc.desdeReporte += 1;
  }
  return [...mapa.values()];
}

/* ---------- 2. Brevo Email Marketing (analisis_marketing.brevo_campaigns) ---------- */

// Fecha como hub (services/brevo.js, getEffectiveDateStr): la de envío; si no hay, la programada; si no, la de
// creación. Las columnas son TIMESTAMP en UTC y hub las pasa a hora de Bogotá antes de tomar el día.
const FECHA_BREVO = "(COALESCE(sent_date, scheduled_at, created_at_brevo) AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota')::date";

const SQL_BREVO = `
  SELECT
    COALESCE(NULLIF(TRIM(name), ''), 'Sin nombre') AS campana,
    COALESCE(NULLIF(TRIM(status), ''), 'desconocido') AS estado,
    TO_CHAR(${FECHA_BREVO}, 'YYYY-MM-DD') AS fecha,
    COALESCE(sent, 0)::bigint AS enviados,
    COALESCE(delivered, 0)::bigint AS entregados,
    COALESCE(unique_views, 0)::bigint AS aperturas_unicas,
    COALESCE(unique_clicks, 0)::bigint AS clics_unicos,
    (COALESCE(hard_bounces, 0) + COALESCE(soft_bounces, 0))::bigint AS rebotes,
    COALESCE(unsubscriptions, 0)::bigint AS bajas
  FROM analisis_marketing.brevo_campaigns
  WHERE ${FECHA_BREVO} BETWEEN $1::date AND $2::date
    AND ($3::text IS NULL OR LOWER(name) LIKE '%' || LOWER($3::text) || '%')
    AND ($4::text IS NULL OR LOWER(status) LIKE '%' || LOWER($4::text) || '%')
  ORDER BY fecha DESC
  LIMIT ${LIMITE_BREVO}`;

function brevoSinteticos(periodo) {
  return [
    { campana: 'Promo Fibra Diciembre', estado: 'sent', fecha: periodo.hasta, enviados: 4200, entregados: 4080, aperturas_unicas: 1387, clics_unicos: 245, rebotes: 120, bajas: 14 },
    { campana: 'Seguimiento Leads Wireless', estado: 'sent', fecha: periodo.desde, enviados: 2800, entregados: 2710, aperturas_unicas: 894, clics_unicos: 162, rebotes: 90, bajas: 8 },
    { campana: 'Reactivación Clientes ROYI', estado: 'sent', fecha: periodo.hasta, enviados: 1950, entregados: 1890, aperturas_unicas: 680, clics_unicos: 128, rebotes: 60, bajas: 5 },
  ];
}

async function consultarBrevo(periodo, filtros, perfil, dimension, { todos, dbLectura, avisos }) {
  if (!perfil.veCampanas) return [];
  let rows;
  if (todos.fuente === 'base' && dbLectura) {
    try {
      const r = await dbLectura.query(SQL_BREVO, [periodo.desde, periodo.hasta, filtros.campana || null, filtros.estado || null]);
      rows = r.rows;
      avisarTope(avisos, rows, LIMITE_BREVO, 'Brevo');
    } catch (_) {
      avisar(avisos, 'No se pudieron consultar las campañas de Brevo en la base de datos.');
      rows = [];
    }
  } else {
    rows = brevoSinteticos(periodo).filter((r) => (
      (!filtros.campana || coincideTexto(r.campana, filtros.campana))
      && (!filtros.estado || coincideTexto(r.estado, filtros.estado))
    ));
  }

  const mapa = new Map();
  for (const r of rows) {
    const clave = dimension === 'total' ? 'Total'
      : dimension === 'estado' ? r.estado
      : dimension === 'fecha' ? r.fecha
      : r.campana;
    let acc = mapa.get(clave);
    if (!acc) {
      acc = { clave, etiqueta: clave, campanas: 0, enviados: 0, entregados: 0, aperturasUnicas: 0, clicsUnicos: 0, rebotes: 0, bajas: 0 };
      mapa.set(clave, acc);
    }
    acc.campanas += 1;
    acc.enviados += Number(r.enviados) || 0;
    acc.entregados += Number(r.entregados) || 0;
    acc.aperturasUnicas += Number(r.aperturas_unicas) || 0;
    acc.clicsUnicos += Number(r.clics_unicos) || 0;
    acc.rebotes += Number(r.rebotes) || 0;
    acc.bajas += Number(r.bajas) || 0;
  }
  return [...mapa.values()].map((x) => ({
    ...x,
    tasaApertura: x.entregados > 0 ? redondear((x.aperturasUnicas / x.entregados) * 100, 1) : 0,
    tasaClic: x.entregados > 0 ? redondear((x.clicsUnicos / x.entregados) * 100, 1) : 0,
  }));
}

async function consultarModuloExtra(datasetId, periodo, filtros, perfil, dimension, ctx) {
  if (datasetId === 'tickets_hub') return consultarTickets(periodo, filtros, perfil, dimension, ctx);
  if (datasetId === 'brevo_email') return consultarBrevo(periodo, filtros, perfil, dimension, ctx);
  return [];
}

module.exports = {
  MODULOS_EXTRAS,
  consultarModuloExtra,
  SQL_TICKETS,
  SQL_BREVO,
};
