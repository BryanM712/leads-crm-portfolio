'use strict';

// Validación estricta y detección de intención para dashboards declarativos de Lip.
// Gemini solo produce un JSON declarativo (nunca HTML/JS/SQL); aquí se valida cada campo
// contra el catálogo cerrado y contra los permisos reales del usuario antes de consultar la base.

const F = require('./fechas');
const { normalizar } = require('./blindaje');
const {
  datasetDe, MAX_FILAS_CLIENTES_SNAPSHOT, esColumnaBloqueada, columnasPermitidasDe, dimensionesPermitidasDe, datasetPermitido,
} = require('./dashboard-catalogo');

const MAX_BLOQUES = 8;
const TIPOS_BLOQUE = new Set(['kpi_row', 'chart', 'table']);
const TIPOS_GRAFICA = new Set(['bar', 'bar_horizontal', 'line', 'area', 'donut']);
const PERIODOS_RELATIVOS = new Set([
  'ayer', '7d', '14d', '30d', 'semana_actual', 'semana_pasada', 'mes_actual', 'mes_anterior',
]);
const PLATAFORMAS_ADS = new Set(['google_ads', 'meta_ads']);
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

// Solo se entra en modo dashboard cuando el usuario lo pide explícitamente (decisión del usuario, 7 dic).
const PATRONES_DASHBOARD = [
  /\bdashboards?\b/,
  /\bdasbhoards?\b/, // typo frecuente en teclado
  /\btableros?\b/,
  /\bgrafic[oa]s?\b/,
  /\bvisualizacion(?:es)?\b/,
  /\bdiagramas?\b/,
  /\breporte visual\b/,
  /\b(?:haz|hazme|crea|creame|genera|generame|arma|armame|construye|construyeme|muestra|muestrame|dibuja|dibujame) (?:un |una |el |la )?(?:panel|cuadro de mando|resumen visual|grafic|tablero|dashboard)/,
  /\ben (?:forma de |una? )?(?:grafic[oa]s?|barras|lineas|torta|dona|pastel|tablero|dashboard)\b/,
];

function esPeticionDashboard(texto) {
  const n = normalizar(texto);
  if (!n) return false;
  return PATRONES_DASHBOARD.some((rx) => rx.test(n));
}

function textoLimpio(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function enteroEnRango(v, min, max, defecto) {
  const n = Number(v);
  if (!Number.isFinite(n)) return defecto;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function lunesDe(iso) {
  const ds = F.diaSemana(iso); // 0 = domingo, 1 = lunes ... 6 = sábado
  const offset = ds === 0 ? 6 : ds - 1;
  return F.sumarDias(iso, -offset);
}

// Resuelve periodo relativo o rango exacto YYYY-MM-DD usando la hora de Colombia y el día de corte.
function resolverPeriodo(periodo, hoy, corte) {
  const ref = (corte && FECHA_ISO.test(corte)) ? corte : F.operativoAnterior(hoy);
  const p = periodo && typeof periodo === 'object' ? periodo : { tipo: 'relativo', valor: '7d' };

  if (p.tipo === 'rango' && FECHA_ISO.test(String(p.desde || '')) && FECHA_ISO.test(String(p.hasta || ''))) {
    let desde = String(p.desde);
    let hasta = String(p.hasta);
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    return { tipo: 'rango', desde, hasta, etiqueta: `${F.fechaCorta(desde)} – ${F.fechaCorta(hasta)}` };
  }

  const valor = PERIODOS_RELATIVOS.has(p.valor) ? p.valor : '7d';
  if (valor === 'ayer') {
    return { tipo: 'relativo', valor, desde: ref, hasta: ref, etiqueta: F.fechaCorta(ref) };
  }
  if (valor === '7d' || valor === '14d' || valor === '30d') {
    const dias = Number.parseInt(valor, 10);
    const desde = F.sumarDias(ref, -(dias - 1));
    return { tipo: 'relativo', valor, desde, hasta: ref, etiqueta: `Últimos ${dias} días (${F.fechaCorta(desde)} – ${F.fechaCorta(ref)})` };
  }
  if (valor === 'semana_actual') {
    const desde = lunesDe(ref);
    return { tipo: 'relativo', valor, desde, hasta: ref, etiqueta: `Semana actual (${F.fechaCorta(desde)} – ${F.fechaCorta(ref)})` };
  }
  if (valor === 'semana_pasada') {
    const lunesActual = lunesDe(ref);
    const desde = F.sumarDias(lunesActual, -7);
    const hasta = F.sumarDias(lunesActual, -2); // lunes a sábado (domingo no opera)
    return { tipo: 'relativo', valor, desde, hasta, etiqueta: `Semana pasada (${F.fechaCorta(desde)} – ${F.fechaCorta(hasta)})` };
  }
  if (valor === 'mes_anterior') {
    const mesAnt = F.mesAnterior(F.mesDe(ref));
    const desde = `${mesAnt}-01`;
    const hasta = F.finDeMes(mesAnt);
    return { tipo: 'relativo', valor, desde, hasta, etiqueta: `${F.nombreMes(mesAnt)} (${F.fechaCorta(desde)} – ${F.fechaCorta(hasta)})` };
  }
  // mes_actual
  const mesAct = F.mesDe(ref);
  const desde = `${mesAct}-01`;
  return { tipo: 'relativo', valor: 'mes_actual', desde, hasta: ref, etiqueta: `${F.nombreMes(mesAct)} (hasta ${F.fechaCorta(ref)})` };
}

// Valida y normaliza una especificación declarativa emitida por Gemini contra los permisos del usuario.
function validarEspecificacion(raw, perfil) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'La especificación del dashboard no es válida.' };
  }
  const titulo = textoLimpio(raw.titulo, 120) || 'Dashboard personalizado';
  const subtitulo = textoLimpio(raw.subtitulo, 200);

  // Periodo
  const pRaw = raw.periodo && typeof raw.periodo === 'object' ? raw.periodo : {};
  let periodo;
  if (pRaw.tipo === 'rango' && FECHA_ISO.test(String(pRaw.desde || '')) && FECHA_ISO.test(String(pRaw.hasta || ''))) {
    let desde = String(pRaw.desde);
    let hasta = String(pRaw.hasta);
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    periodo = { tipo: 'rango', desde, hasta };
  } else {
    const valor = PERIODOS_RELATIVOS.has(pRaw.valor) ? pRaw.valor : '7d';
    periodo = { tipo: 'relativo', valor };
  }

  // Filtros (con validación estricta de marketing)
  const fRaw = raw.filtros && typeof raw.filtros === 'object' && !Array.isArray(raw.filtros) ? raw.filtros : {};
  const filtros = {};
  if (fRaw.grupo) filtros.grupo = textoLimpio(String(fRaw.grupo), 60).toUpperCase();
  if (fRaw.asesor) filtros.asesor = textoLimpio(String(fRaw.asesor), 80);
  if (fRaw.estado) filtros.estado = textoLimpio(String(fRaw.estado), 60);
  if (fRaw.cuenta || fRaw.campana || fRaw.plataforma) {
    if (!perfil.veCampanas) {
      return { ok: false, bloqueadoPorRol: true, error: 'Tu rol no tiene permiso para filtrar por cuentas, campañas o plataformas de marketing.' };
    }
    if (fRaw.cuenta) filtros.cuenta = textoLimpio(String(fRaw.cuenta), 80);
    if (fRaw.campana) filtros.campana = textoLimpio(String(fRaw.campana), 100);
    if (fRaw.plataforma && PLATAFORMAS_ADS.has(String(fRaw.plataforma))) {
      filtros.plataforma = String(fRaw.plataforma);
    }
  }

  if (!Array.isArray(raw.bloques) || raw.bloques.length === 0) {
    return { ok: false, error: 'El dashboard debe incluir al menos un bloque visual.' };
  }

  const bloques = [];
  for (const b of raw.bloques.slice(0, MAX_BLOQUES)) {
    if (!b || typeof b !== 'object') continue;
    const tipo = String(b.tipo || '');
    if (!TIPOS_BLOQUE.has(tipo)) continue;
    const datasetId = String(b.dataset || '');
    const ds = datasetDe(datasetId);
    if (!ds) continue;
    if (!datasetPermitido(datasetId, perfil)) {
      const msg = ds.requiereTickets
        ? 'Tu rol no tiene acceso a la bandeja de Tickets de hub.'
        : 'Tu rol no tiene acceso a datos de marketing ni costos publicitarios.';
      return { ok: false, bloqueadoPorRol: true, error: msg };
    }

    const tituloB = textoLimpio(b.titulo, 100) || ds.nombre;
    const subtituloB = textoLimpio(b.subtitulo, 180);

    if (tipo === 'kpi_row') {
      if (ds.esListadoClientes) continue;
      const metricas = [...new Set((Array.isArray(b.metricas) ? b.metricas : []).map(String))]
        .filter((m) => Object.prototype.hasOwnProperty.call(ds.metricas, m))
        .slice(0, 4);
      if (!metricas.length) continue;
      bloques.push({ tipo: 'kpi_row', titulo: tituloB, subtitulo: subtituloB, dataset: datasetId, metricas });
      continue;
    }

    if (tipo === 'chart') {
      if (ds.esListadoClientes) continue;
      const dimsPermitidas = dimensionesPermitidasDe(datasetId, perfil);
      if (b.dimension && !dimsPermitidas.includes(b.dimension) && Array.isArray(ds.dimensionesMarketing) && ds.dimensionesMarketing.includes(b.dimension)) {
        return { ok: false, bloqueadoPorRol: true, error: 'Tu rol no tiene acceso a desgloses por cuentas ni campañas de marketing.' };
      }
      const chartType = TIPOS_GRAFICA.has(b.chartType) ? b.chartType : 'bar';
      const dimension = dimsPermitidas.includes(b.dimension) ? b.dimension : dimsPermitidas[0];
      const maxMetricas = chartType === 'donut' ? 1 : 3;
      const metricas = [...new Set((Array.isArray(b.metricas) ? b.metricas : []).map(String))]
        .filter((m) => Object.prototype.hasOwnProperty.call(ds.metricas, m))
        .slice(0, maxMetricas);
      if (!metricas.length) continue;
      const orden = ['desc', 'asc', 'dimension'].includes(b.orden) ? b.orden : (dimension === 'fecha' ? 'dimension' : 'desc');
      const limite = enteroEnRango(b.limite, 1, 30, dimension === 'fecha' ? 30 : 12);
      bloques.push({ tipo: 'chart', titulo: tituloB, subtitulo: subtituloB, dataset: datasetId, chartType, dimension, metricas, orden, limite });
      continue;
    }

    if (tipo === 'table') {
      if (ds.esListadoClientes) {
        const permitidas = new Set(columnasPermitidasDe(datasetId, perfil));
        const pedidas = Array.isArray(b.columnas) ? b.columnas.map(String) : [];
        for (const col of pedidas) {
          if (esColumnaBloqueada(col)) {
            return { ok: false, bloqueadoPorRol: true, error: 'Esa columna contiene información sensible y está bloqueada para todos los roles.' };
          }
          if (!permitidas.has(col) && ds.columnasMarketing && ds.columnasMarketing.includes(col)) {
            return { ok: false, bloqueadoPorRol: true, error: 'Tu rol no tiene acceso a columnas de cuentas ni campañas de marketing.' };
          }
        }
        let columnas = [...new Set(pedidas)].filter((c) => permitidas.has(c));
        if (!columnas.length) columnas = [...permitidas].slice(0, 7);
        const limite = enteroEnRango(b.limite, 1, MAX_FILAS_CLIENTES_SNAPSHOT, 100);
        bloques.push({ tipo: 'table', titulo: tituloB, subtitulo: subtituloB, dataset: datasetId, esListadoClientes: true, columnas, limite });
      } else {
        const dimsPermitidas = dimensionesPermitidasDe(datasetId, perfil);
        if (b.dimension && !dimsPermitidas.includes(b.dimension) && Array.isArray(ds.dimensionesMarketing) && ds.dimensionesMarketing.includes(b.dimension)) {
          return { ok: false, bloqueadoPorRol: true, error: 'Tu rol no tiene acceso a desgloses por cuentas ni campañas de marketing.' };
        }
        const dimension = dimsPermitidas.includes(b.dimension) ? b.dimension : dimsPermitidas[0];
        let metricas = [...new Set((Array.isArray(b.metricas) ? b.metricas : []).map(String))]
          .filter((m) => Object.prototype.hasOwnProperty.call(ds.metricas, m))
          .slice(0, 8);
        if (!metricas.length) metricas = Object.keys(ds.metricas).slice(0, 4);
        const ordenPor = Object.prototype.hasOwnProperty.call(ds.metricas, b.ordenPor) ? b.ordenPor : metricas[0];
        const ordenDir = b.ordenDir === 'asc' ? 'asc' : 'desc';
        const limite = enteroEnRango(b.limite, 1, 100, 30);
        bloques.push({ tipo: 'table', titulo: tituloB, subtitulo: subtituloB, dataset: datasetId, dimension, metricas, ordenPor, ordenDir, limite });
      }
    }
  }

  if (!bloques.length) {
    return { ok: false, error: 'Ninguno de los bloques solicitados es válido para los datos disponibles.' };
  }

  return {
    ok: true,
    spec: { titulo, subtitulo, periodo, filtros, bloques },
  };
}

module.exports = {
  esPeticionDashboard,
  validarEspecificacion,
  resolverPeriodo,
  MAX_BLOQUES,
  TIPOS_BLOQUE,
  TIPOS_GRAFICA,
  PERIODOS_RELATIVOS,
};
