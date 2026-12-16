'use strict';

// Ejecutor de dashboards declarativos de Lip.
// Calcula 100 % de las cifras en el servidor usando las mismas reglas de hub y Lip:
// - Agregados de equipo: desde datos (Team Sales / FastGem / RingCentral / Meta Leads).
// - Campañas y costos Ads: desde datos.campanas (solo si perfil.veCampanas es true).
// - Listados individuales de clientes: consultas parametrizadas de SOLO LECTURA (lip/base.js)
//   con columnas estrictamente en lista blanca y acotadas al alcance del rol (propio / grupo / todos).
//   En modo sintético (pruebas/local) genera filas deterministas con el mismo formato y RBAC.

const { datasetDe, MAX_FILAS_CLIENTES_SNAPSHOT, datasetPermitido, columnasPermitidasDe } = require('./dashboard-catalogo');
const { resolverPeriodo } = require('./dashboard-spec');
const { MODULOS_EXTRAS, consultarModuloExtra } = require('./dashboard-modulos');
const { etiquetaGrupo } = require('./datos-reales');
const { normalizar } = require('./blindaje');

const redondear = (v, d = 1) => {
  const f = 10 ** d;
  return Math.round((Number(v) || 0) * f) / f;
};

const coincideTexto = (valor, filtro) => !filtro || normalizar(valor).includes(normalizar(filtro));
const normalizarGrupo = (g) => {
  const s = String(g || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return '';
  return /^GRUPO /.test(s) ? s : (/^[0-9A-Z]{1,3}(-[0-9A-Z]{1,3})?$/.test(s) ? `GRUPO ${s}` : s);
};

// Agrega ventas, órdenes, llamadas, no contestadas, leads y Meta Leads desde todos.porFecha.
function consultarEquipo(todos, periodo, filtros, dimension) {
  const grupoFiltro = filtros.grupo ? normalizarGrupo(filtros.grupo) : '';
  const asesorFiltro = filtros.asesor || '';
  const mapaAsesores = new Map((todos.asesores || []).map((a) => [a.id, a]));
  const gruposMap = new Map();

  const acumular = (clave, etiqueta, r) => {
    let acc = gruposMap.get(clave);
    if (!acc) {
      acc = { clave, etiqueta, ventas: 0, ordenes: 0, llamadas: 0, noContestadas: 0, total: 0, leads: 0, metaLeads: 0 };
      gruposMap.set(clave, acc);
    }
    acc.ventas += r.ventas || 0;
    acc.ordenes += r.ordenes || 0;
    acc.llamadas += r.llamadas || 0;
    acc.noContestadas += r.noContestadas || 0;
    acc.total += r.total || 0;
    acc.leads += r.leads || 0;
    acc.metaLeads += r.metaLeads || 0;
  };

  for (const [fecha, porAsesor] of Object.entries(todos.porFecha || {})) {
    if (fecha < periodo.desde || fecha > periodo.hasta) continue;
    for (const [aid, r] of Object.entries(porAsesor || {})) {
      const a = mapaAsesores.get(aid);
      if (!a) continue;
      if (grupoFiltro && normalizarGrupo(a.grupo) !== grupoFiltro) continue;
      if (asesorFiltro && !coincideTexto(a.nombre, asesorFiltro)) continue;

      if (dimension === 'total') {
        acumular('total', 'Total', r);
      } else if (dimension === 'fecha') {
        acumular(fecha, fecha, r);
      } else if (dimension === 'grupo') {
        acumular(a.grupo, a.grupo, r);
      } else {
        // Por asesor: agrupa por nombre/id dentro del periodo
        acumular(a.nombre, a.nombre, r);
      }
    }
  }

  return [...gruposMap.values()].map((x) => ({
    ...x,
    // Como Team Sales de hub y el resto de Lip (resumen.js): ventas / total de llamadas × 100.
    conversion: x.total > 0 ? redondear((x.ventas / x.total) * 100, 1) : 0,
  }));
}

// Agrega campañas y costos Ads (solo si perfil.veCampanas es true).
function consultarCampanasYAds(todos, periodo, filtros, dimension, soloAds = false) {
  const filas = (todos.campanas && Array.isArray(todos.campanas.filas)) ? todos.campanas.filas : [];
  const grupoFiltro = filtros.grupo ? normalizarGrupo(filtros.grupo) : '';
  const mapa = new Map();

  for (const f of filas) {
    if (f.fecha < periodo.desde || f.fecha > periodo.hasta) continue;
    if (soloAds && f.fuente !== 'google_ads' && f.fuente !== 'meta_ads') continue;
    if (filtros.plataforma && f.fuente !== filtros.plataforma) continue;
    if (filtros.cuenta && !coincideTexto(f.cuenta, filtros.cuenta)) continue;
    if (filtros.campana && !coincideTexto(f.campana, filtros.campana) && !coincideTexto(f.campanaFg, filtros.campana)) continue;
    if (grupoFiltro && f.grupo && normalizarGrupo(f.grupo) !== grupoFiltro) continue;

    let clave;
    if (dimension === 'total') clave = 'Total';
    else if (dimension === 'fecha') clave = f.fecha;
    else if (dimension === 'plataforma') {
      if (f.fuente === 'google_ads') clave = 'Google Ads';
      else if (f.fuente === 'meta_ads') clave = 'Meta Ads';
      else continue;
    } else if (dimension === 'cuenta') clave = f.cuenta || 'OTRO';
    else if (dimension === 'campana_fg') clave = f.campanaFg || f.campana || 'Sin campaña';
    else if (dimension === 'grupo') clave = f.grupo || 'SIN GRUPO';
    else clave = f.campana || 'OTRO';

    let acc = mapa.get(clave);
    if (!acc) {
      acc = {
        clave, etiqueta: clave,
        ventas: 0, ordenes: 0, leadsFastgem: 0, leadsConvertidos: 0, metaLeads: 0, llamadas: 0,
        inversion: 0, clics: 0, impresiones: 0, resultados: 0,
      };
      mapa.set(clave, acc);
    }

    if (f.fuente === 'fastgem') {
      acc.ventas += Number(f.a) || 0;
      acc.ordenes += Number(f.b) || 0;
    } else if (f.fuente === 'fastgem_leads') {
      acc.leadsFastgem += Number(f.a) || 0;
      acc.leadsConvertidos += Number(f.b) || 0;
    } else if (f.fuente === 'meta_leads') {
      acc.metaLeads += Number(f.a) || 0;
    } else if (f.fuente === 'ring_central') {
      acc.llamadas += Number(f.a) || 0;
    } else if (f.fuente === 'google_ads' || f.fuente === 'meta_ads') {
      acc.inversion += Number(f.a) || 0;
      acc.clics += Number(f.b) || 0;
      acc.impresiones += Number(f.c) || 0;
      acc.resultados += Number(f.d) || 0;
    }
  }

  return [...mapa.values()].map((x) => {
    const inversion = redondear(x.inversion, 2);
    const totalLeads = x.leadsFastgem + x.metaLeads;
    return {
      ...x,
      inversion,
      cpc: x.clics > 0 ? redondear(inversion / x.clics, 2) : 0,
      cpl: (soloAds ? x.resultados : totalLeads) > 0 ? redondear(inversion / (soloAds ? x.resultados : totalLeads), 2) : 0,
      cpa: x.ventas > 0 ? redondear(inversion / x.ventas, 2) : 0,
    };
  });
}

// Consultas SQL parametrizadas de SOLO LECTURA para listados individuales de clientes.
// NUNCA usan SELECT * ni exponen campos sensibles (password, OTP, Security Answer, últimos 4).
const SQL_CLIENTES_FASTGEM = `
  WITH MapUserFastgem AS (
    SELECT a.usuario_id, u.nombre AS user_name, u.lead_rep AS default_lead_rep,
           LOWER(TRIM(a.alias)) AS alias_clean,
           COALESCE(a.desde, DATE '1900-01-01') AS desde,
           COALESCE(a.hasta, DATE '2999-12-31') AS hasta
    FROM public.etl_asesor_alias a
    JOIN public.usuarios u ON u.id = a.usuario_id
    WHERE a.fuente = 'fastgem' AND a.usuario_id IS NOT NULL
  ),
  MapUserLeadRep AS (
    SELECT v.usuario_id, TRIM(v.lead_rep) AS lead_rep,
           COALESCE(v.desde, DATE '1900-01-01') AS desde,
           COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM public.etl_usuario_leadrep_vigencia v
    WHERE v.lead_rep IS NOT NULL AND TRIM(v.lead_rep) <> ''
  ),
  Base AS (
    SELECT DISTINCT ON (f.id)
      f.cliente_id::text AS cliente_id,
      COALESCE(NULLIF(TRIM(f.customer), ''), NULLIF(TRIM(f.biz_name), ''), 'Sin nombre') AS cliente,
      COALESCE(NULLIF(TRIM(f.phone_1), ''), '—') AS telefono,
      f.fecha::text AS fecha,
      COALESCE(NULLIF(TRIM(f.estado), ''), 'Sin estado') AS estado,
      COALESCE(NULLIF(TRIM(f.producto), ''), NULLIF(TRIM(f.extra_data->>'Package'), ''), '—') AS producto,
      uf.usuario_id,
      COALESCE(uf.user_name, NULLIF(TRIM(f.extra_data->>'Rep'), ''), 'Sin asignar') AS asesor,
      COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), '') AS lead_rep,
      COALESCE(NULLIF(TRIM(f.cuenta), ''), 'OTRO') AS cuenta,
      COALESCE(NULLIF(TRIM(f.campana), ''), NULLIF(TRIM(f.campana_cruda), ''), 'Sin campaña') AS campana
    FROM analisis_marketing.fastgem f
    LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
      AND f.fecha::date BETWEEN uf.desde AND uf.hasta
    LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
      AND f.fecha::date BETWEEN lr.desde AND lr.hasta
    WHERE f.fecha BETWEEN $1::date AND $2::date
      AND COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
      AND COALESCE(TRIM(f.extra_data->>'Cuenta'), '') <> 'OTRO'
      AND f.cliente_id ~ '^[0-9]+$'
    ORDER BY f.id, (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
  )
  SELECT cliente_id, cliente, telefono, fecha, estado, producto, usuario_id, asesor, lead_rep, cuenta, campana
  FROM Base
  WHERE ($3::int IS NULL OR usuario_id = $3::int)
    AND ($4::text IS NULL OR UPPER(lead_rep) LIKE '%' || $4::text || '%')
    AND ($5::text IS NULL OR LOWER(asesor) LIKE '%' || LOWER($5::text) || '%')
    AND ($6::text IS NULL OR LOWER(estado) LIKE '%' || LOWER($6::text) || '%')
    AND ($7::text IS NULL OR LOWER(cuenta) LIKE '%' || LOWER($7::text) || '%')
    AND ($8::text IS NULL OR LOWER(campana) LIKE '%' || LOWER($8::text) || '%')
  ORDER BY fecha DESC, cliente_id DESC
  LIMIT $9`;

const SQL_CLIENTES_LEADS = `
  WITH MapUserFastgem AS (
    SELECT a.usuario_id, u.nombre AS user_name, u.lead_rep AS default_lead_rep,
           LOWER(TRIM(a.alias)) AS alias_clean,
           COALESCE(a.desde, DATE '1900-01-01') AS desde,
           COALESCE(a.hasta, DATE '2999-12-31') AS hasta
    FROM public.etl_asesor_alias a
    JOIN public.usuarios u ON u.id = a.usuario_id
    WHERE a.fuente = 'fastgem' AND a.usuario_id IS NOT NULL
  ),
  MapUserLeadRep AS (
    SELECT v.usuario_id, TRIM(v.lead_rep) AS lead_rep,
           COALESCE(v.desde, DATE '1900-01-01') AS desde,
           COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM public.etl_usuario_leadrep_vigencia v
    WHERE v.lead_rep IS NOT NULL AND TRIM(v.lead_rep) <> ''
  ),
  Base AS (
    SELECT DISTINCT ON (l.id)
      COALESCE(NULLIF(TRIM(CONCAT_WS(' ', l.first_name, l.last_name)), ''), 'Sin nombre') AS nombre,
      COALESCE(NULLIF(TRIM(l.mobile_phone), ''), '—') AS telefono,
      COALESCE(NULLIF(TRIM(l.status), ''), 'Sin estado') AS estado,
      l.created_date::date::text AS fecha,
      uf.usuario_id,
      COALESCE(uf.user_name, NULLIF(TRIM(l.rep), ''), 'Sin asignar') AS asesor,
      COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), ''), '') AS lead_rep,
      COALESCE(NULLIF(TRIM(l.campaign), ''), 'Sin campaña') AS campana
    FROM analisis_marketing.leads_fastgem l
    LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(l.rep), ''), l.extra_data->>'Rep')))
      AND l.created_date::date BETWEEN uf.desde AND uf.hasta
    LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
      AND l.created_date::date BETWEEN lr.desde AND lr.hasta
    WHERE l.created_date >= $1::date AND l.created_date < ($2::date + 1)
    ORDER BY l.id, (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
  )
  SELECT nombre, telefono, estado, fecha, usuario_id, asesor, lead_rep, campana
  FROM Base
  WHERE ($3::int IS NULL OR usuario_id = $3::int)
    AND ($4::text IS NULL OR UPPER(lead_rep) LIKE '%' || $4::text || '%')
    AND ($5::text IS NULL OR LOWER(asesor) LIKE '%' || LOWER($5::text) || '%')
    AND ($6::text IS NULL OR LOWER(estado) LIKE '%' || LOWER($6::text) || '%')
    AND ($7::text IS NULL OR LOWER(campana) LIKE '%' || LOWER($7::text) || '%')
  ORDER BY fecha DESC
  LIMIT $8`;

// Filas sintéticas deterministas para pruebas locales / PGlite sin tablas ETL pobladas.
function clientesSinteticos(datasetId, periodo, filtros, perfil, limite) {
  const muestras = [
    { cliente_id: '207101', cliente: 'Carlos Mendoza', nombre: 'Carlos Mendoza', telefono: '3055550101', fecha: periodo.hasta, estado: 'Completed', producto: 'AT&T Fiber 1G', asesor: 'Valentina Ríos', usuarioId: 4, grupo: 'GRUPO 1', cuenta: 'ROYI Fibra', campana: 'ROYI FIBRA GOOGLE' },
    { cliente_id: '207102', cliente: 'María Fernanda Ruiz', nombre: 'María Fernanda Ruiz', telefono: '3055550102', fecha: periodo.hasta, estado: 'Pending', producto: 'AT&T Wireless 2L', asesor: 'Santiago Mejía', usuarioId: 101, grupo: 'GRUPO 1', cuenta: 'Allitech Mobile', campana: 'ALLITECH MOBILE' },
    { cliente_id: '207103', cliente: 'Luis Alberto Gómez', nombre: 'Luis Alberto Gómez', telefono: '3055550103', fecha: periodo.desde, estado: 'Completed', producto: 'Spectrum Internet', asesor: 'Camila Duarte', usuarioId: 102, grupo: 'GRUPO 3', cuenta: 'Meca Fibra', campana: 'MECA FIBRA' },
    { cliente_id: '207104', cliente: 'Ana Sofía Torres', nombre: 'Ana Sofía Torres', telefono: '3055550104', fecha: periodo.desde, estado: 'READY FOR INSTALL', producto: 'AT&T Fiber 500', asesor: 'Mateo Salazar', usuarioId: 103, grupo: 'GRUPO 5', cuenta: 'ROYI (Meta)', campana: 'ROYI META LEADS' },
    { cliente_id: '207105', cliente: 'Jorge Iván Castillo', nombre: 'Jorge Iván Castillo', telefono: '3055550105', fecha: periodo.hasta, estado: 'SEGUIMIENTO', producto: 'AT&T Wireless 1L', asesor: 'Asesor Uno', usuarioId: 4, grupo: 'GRUPO 1', cuenta: 'Taekno Mobile', campana: 'TAEKNO MOBILE' },
  ];

  // Aplica estrictamente el alcance del rol.
  let filtradas = muestras.filter((m) => {
    if (perfil.alcanceClientes === 'propio') {
      return m.usuarioId === perfil.usuarioId || coincideTexto(m.asesor, perfil.usuarioNombre);
    }
    if (perfil.alcanceClientes === 'grupo' && perfil.grupo) {
      return normalizarGrupo(m.grupo) === normalizarGrupo(perfil.grupo);
    }
    return true;
  });

  if (filtros.grupo && perfil.alcanceClientes === 'todos') {
    filtradas = filtradas.filter((m) => normalizarGrupo(m.grupo) === normalizarGrupo(filtros.grupo));
  }
  if (filtros.asesor && perfil.alcanceClientes !== 'propio') {
    filtradas = filtradas.filter((m) => coincideTexto(m.asesor, filtros.asesor));
  }
  if (filtros.estado) filtradas = filtradas.filter((m) => coincideTexto(m.estado, filtros.estado));
  if (perfil.veCampanas && filtros.cuenta) filtradas = filtradas.filter((m) => coincideTexto(m.cuenta, filtros.cuenta));
  if (perfil.veCampanas && filtros.campana) filtradas = filtradas.filter((m) => coincideTexto(m.campana, filtros.campana));

  return { filas: filtradas.slice(0, limite), totalFilas: filtradas.length, truncado: filtradas.length > limite };
}

async function consultarListadoClientes(datasetId, periodo, filtros, perfil, limite, { todos, dbLectura }) {
  const maxFilas = Math.min(limite || 100, MAX_FILAS_CLIENTES_SNAPSHOT);
  if (todos.fuente !== 'base' || !dbLectura) {
    return clientesSinteticos(datasetId, periodo, filtros, perfil, maxFilas);
  }

  // En producción: el filtro de alcance se fuerza en SQL (nunca puede ser relajado por los filtros del prompt).
  const uidForzado = perfil.alcanceClientes === 'propio' ? perfil.usuarioId : null;
  const grupoForzado = perfil.alcanceClientes === 'grupo'
    ? normalizarGrupo(perfil.grupo)
    : (filtros.grupo ? normalizarGrupo(filtros.grupo) : null);
  const asesorFiltro = perfil.alcanceClientes === 'propio' ? null : (filtros.asesor || null);
  const estadoFiltro = filtros.estado || null;
  const cuentaFiltro = perfil.veCampanas ? (filtros.cuenta || null) : null;
  const campanaFiltro = perfil.veCampanas ? (filtros.campana || null) : null;

  const r = datasetId === 'clientes_fastgem'
    ? await dbLectura.query(SQL_CLIENTES_FASTGEM, [
      periodo.desde, periodo.hasta, uidForzado, grupoForzado, asesorFiltro, estadoFiltro, cuentaFiltro, campanaFiltro, maxFilas + 1,
    ])
    : await dbLectura.query(SQL_CLIENTES_LEADS, [
      periodo.desde, periodo.hasta, uidForzado, grupoForzado, asesorFiltro, estadoFiltro, campanaFiltro, maxFilas + 1,
    ]);

  const truncado = r.rows.length > maxFilas;
  const filas = r.rows.slice(0, maxFilas).map((x) => ({
    ...x,
    grupo: etiquetaGrupo(x.lead_rep) || x.lead_rep || 'Sin grupo',
  }));
  return { filas, totalFilas: filas.length, truncado };
}

function ordenarFilas(filas, campo, dir = 'desc') {
  const copia = [...filas];
  copia.sort((a, b) => {
    if (campo === 'dimension') {
      return String(a.etiqueta || '').localeCompare(String(b.etiqueta || ''), 'es', { numeric: true });
    }
    const va = Number(a[campo]) || 0;
    const vb = Number(b[campo]) || 0;
    if (va !== vb) return dir === 'asc' ? va - vb : vb - va;
    return String(a.etiqueta || '').localeCompare(String(b.etiqueta || ''), 'es', { numeric: true });
  });
  return copia;
}

// Ejecuta toda la especificación validada y devuelve el dashboard listo para renderizar o congelar.
async function ejecutarDashboard(spec, perfil, { todos, hoy, dbLectura = null }) {
  const periodo = resolverPeriodo(spec.periodo, hoy, todos.corte);
  const bloquesResultado = [];
  const avisos = [];

  for (const b of spec.bloques) {
    if (!datasetPermitido(b.dataset, perfil)) {
      throw Object.assign(new Error('Acceso denegado a un dataset fuera de tu rol.'), { status: 403, publico: true });
    }
    const ds = datasetDe(b.dataset);
    const esModuloExtra = MODULOS_EXTRAS.has(b.dataset);
    const consultarAgregado = async (dim) => {
      if (esModuloExtra) return consultarModuloExtra(b.dataset, periodo, spec.filtros, perfil, dim, { todos, dbLectura, avisos });
      if (b.dataset === 'campanas_rendimiento' || b.dataset === 'ads_costos') {
        return consultarCampanasYAds(todos, periodo, spec.filtros, dim, b.dataset === 'ads_costos');
      }
      return consultarEquipo(todos, periodo, spec.filtros, dim);
    };

    if (b.tipo === 'kpi_row') {
      const filas = await consultarAgregado('total');
      const tot = filas[0] || {};
      const items = b.metricas.map((m) => ({
        clave: m,
        etiqueta: ds.metricas[m].etiqueta,
        unidad: ds.metricas[m].unidad,
        valor: Number(tot[m]) || 0,
      }));
      bloquesResultado.push({ tipo: 'kpi_row', titulo: b.titulo, subtitulo: b.subtitulo, dataset: b.dataset, items });
      continue;
    }

    if (b.tipo === 'chart') {
      const filasBrutas = await consultarAgregado(b.dimension);
      const campoOrden = b.orden === 'dimension' ? 'dimension' : b.metricas[0];
      const filas = ordenarFilas(filasBrutas, campoOrden, b.orden === 'asc' ? 'asc' : 'desc').slice(0, b.limite);
      const categorias = filas.map((f) => f.etiqueta);
      const series = b.metricas.map((m) => ({
        clave: m,
        nombre: ds.metricas[m].etiqueta,
        unidad: ds.metricas[m].unidad,
        valores: filas.map((f) => Number(f[m]) || 0),
      }));
      bloquesResultado.push({
        tipo: 'chart',
        titulo: b.titulo,
        subtitulo: b.subtitulo,
        dataset: b.dataset,
        chartType: b.chartType,
        dimension: b.dimension,
        categorias,
        series,
      });
      continue;
    }

    if (b.tipo === 'table' && ds.esListadoClientes) {
      const permitidas = new Set(columnasPermitidasDe(b.dataset, perfil));
      const columnas = b.columnas.filter((c) => permitidas.has(c));
      const res = await consultarListadoClientes(b.dataset, periodo, spec.filtros, perfil, b.limite, { todos, dbLectura });
      if (res.truncado) {
        avisos.push(`La tabla "${b.titulo}" se limitó a ${Math.min(b.limite, MAX_FILAS_CLIENTES_SNAPSHOT)} registros para proteger el rendimiento.`);
      }
      const filas = res.filas.map((f) => columnas.map((c) => (f[c] == null || f[c] === '' ? '—' : f[c])));
      bloquesResultado.push({
        tipo: 'table',
        titulo: b.titulo,
        subtitulo: b.subtitulo,
        dataset: b.dataset,
        esListadoClientes: true,
        truncado: res.truncado,
        columnas: columnas.map((c) => ({ clave: c, etiqueta: ds.etiquetasColumnas[c] || c, unidad: 'texto' })),
        filas,
      });
      continue;
    }

    if (b.tipo === 'table') {
      const filasBrutas = await consultarAgregado(b.dimension);
      const filasOrdenadas = ordenarFilas(filasBrutas, b.ordenPor, b.ordenDir).slice(0, b.limite);
      const ETIQUETA_DIM = {
        asesor: 'Asesor', grupo: 'Grupo', fecha: 'Fecha', cuenta: 'Cuenta',
        campana: 'Campaña', campana_fg: 'Campaña FastGem', plataforma: 'Plataforma',
        estado: 'Estado', origen: 'Origen', seccion: 'Sección', usuario: 'Usuario',
      };
      const columnas = [
        { clave: b.dimension, etiqueta: ETIQUETA_DIM[b.dimension] || b.dimension, unidad: 'texto' },
        ...b.metricas.map((m) => ({ clave: m, etiqueta: ds.metricas[m].etiqueta, unidad: ds.metricas[m].unidad })),
      ];
      const filas = filasOrdenadas.map((f) => [f.etiqueta, ...b.metricas.map((m) => Number(f[m]) || 0)]);
      bloquesResultado.push({
        tipo: 'table',
        titulo: b.titulo,
        subtitulo: b.subtitulo,
        dataset: b.dataset,
        esListadoClientes: false,
        columnas,
        filas,
      });
    }
  }

  return {
    titulo: spec.titulo,
    subtitulo: spec.subtitulo || periodo.etiqueta,
    periodo,
    filtros: spec.filtros,
    generadoEn: new Date().toISOString(),
    diaCorte: todos.corte || hoy,
    fuente: todos.fuente === 'base' ? 'hub' : 'prueba',
    alcanceClientes: perfil.alcanceClientes,
    bloques: bloquesResultado,
    avisos,
  };
}

module.exports = {
  ejecutarDashboard,
  consultarEquipo,
  consultarCampanasYAds,
  SQL_CLIENTES_FASTGEM,
  SQL_CLIENTES_LEADS,
};
