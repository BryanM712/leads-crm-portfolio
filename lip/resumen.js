'use strict';

// Cálculo del resumen, las alertas y las comparaciones. Todas las cifras salen de aquí (código), no de Gemini.
// Definiciones (RESUMEN 8.9):
// - Ventas = productos ("Cant. Productos"); clientes = órdenes. Por fecha de venta.
// - Llamadas = todas las del asesor (contestadas o no), como Team Sales de hub, que las llama "contestadas".
// - Conversión = ventas ÷ llamadas × 100 (% Conv. sales de Team Sales).
// - Asistió = 1 o más llamadas contestadas en el día; 0 = faltó.
// - No contestadas (Missed + VM/Missed): solo cuentan los días que el asesor asistió.
// Sin CAT A–D ni meta grupal: no existen en hub (pospuestos).
const F = require('./fechas');

const redondear = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const plural = (n, uno, varios) => (n === 1 ? uno : varios);
const CAMPOS = ['ventas', 'ordenes', 'total', 'llamadas', 'noContestadas', 'leads', 'metaLeads'];
const VACIO = Object.freeze({ ventas: 0, ordenes: 0, total: 0, llamadas: 0, noContestadas: 0, leads: 0, metaLeads: 0 });
const conversionDe = (ventas, total) => (total ? redondear((ventas / total) * 100) : 0);
const registro = (datos, f, id) => (datos.porFecha[f] && datos.porFecha[f][id]) || VACIO;

function agregado(datos, desde, hasta, asesorId = null) {
  const acc = Object.fromEntries(CAMPOS.map((c) => [c, 0]));
  const sumar = (r) => { for (const c of CAMPOS) acc[c] += r[c] || 0; };
  for (let f = desde; f <= hasta; f = F.sumarDias(f, 1)) {
    const dia = datos.porFecha[f];
    if (!dia) continue;
    if (asesorId) { if (dia[asesorId]) sumar(dia[asesorId]); } else Object.values(dia).forEach(sumar);
  }
  acc.conversion = conversionDe(acc.ventas, acc.total);
  return acc;
}

// Día que se reporta: el día de corte de los datos (último día ya cargado), o el día operativo anterior.
const diaReportado = (hoy, datos) => (datos && datos.corte) || F.operativoAnterior(hoy);
// Mes que se compara en la comparación mensual: el último mes terminado.
const mesComparacion = (hoy) => F.mesAnterior(F.mesDe(hoy));

// Último día operativo de un mes.
function ultimoOperativo(mes) {
  let d = F.finDeMes(mes);
  while (!F.esOperativo(d)) d = F.sumarDias(d, -1);
  return d;
}
// El cierre de un mes solo se muestra (y se marca como visto) cuando su último día ya está cargado (RESUMEN 8.6).
const mesCompleto = (mes, corte) => corte >= ultimoOperativo(mes);

function filasComparacion(actual, anterior) {
  const variacion = (a, b) => (b ? redondear(((a - b) / b) * 100) : null);
  return [
    { metrica: 'Ventas', actual: actual.ventas, anterior: anterior.ventas, variacion: variacion(actual.ventas, anterior.ventas) },
    { metrica: 'Clientes', actual: actual.ordenes, anterior: anterior.ordenes, variacion: variacion(actual.ordenes, anterior.ordenes) },
    { metrica: 'Llamadas', actual: actual.total, anterior: anterior.total, variacion: variacion(actual.total, anterior.total) },
    { metrica: 'Leads', actual: actual.leads, anterior: anterior.leads, variacion: variacion(actual.leads, anterior.leads) },
    { metrica: 'Conversión', actual: actual.conversion, anterior: anterior.conversion, unidad: '%', diferenciaPuntos: redondear(actual.conversion - anterior.conversion) },
  ];
}

function mejorAsesor(datos, desde, hasta) {
  const filas = datos.asesores.map((a) => ({ nombre: a.nombre, ventas: agregado(datos, desde, hasta, a.id).ventas }));
  filas.sort((x, y) => y.ventas - x.ventas);
  return filas[0] || null;
}

function construirAlertas(porAsesor) {
  const alertas = [];
  const asistieron = porAsesor.filter((x) => x.dia.llamadas > 0);
  const promEquipo = asistieron.length ? Math.round(asistieron.reduce((s, x) => s + x.dia.llamadas, 0) / asistieron.length) : 0;

  // 1. Asistieron y no vendieron.
  const sinVentas = asistieron.filter((x) => x.dia.ventas === 0);
  if (sinVentas.length) {
    const prom = Math.round(sinVentas.reduce((s, x) => s + x.dia.llamadas, 0) / sinVentas.length);
    const causa = prom >= promEquipo * 0.8
      ? 'así que parece un tema de cierre más que de volumen.'
      : 'así que también tuvieron menos llamadas que el resto.';
    const partes = [`Contestaron en promedio ${prom} llamadas (el grupo, ${promEquipo}), ${causa}`];
    const repetidos = sinVentas.filter((x) => x.prev.llamadas > 0 && x.prev.ventas === 0).map((x) => x.a.nombre);
    if (repetidos.length) partes.push(`${repetidos.join(', ')} ${plural(repetidos.length, 'completa', 'completan')} dos días seguidos sin ventas.`);
    alertas.push({
      tipo: 'riesgo', clave: 'sin_ventas', cantidad: sinVentas.length,
      titulo: plural(sinVentas.length, 'asesor asistió y no realizó ventas', 'asesores asistieron y no realizaron ventas'),
      asesores: sinVentas.map((x) => x.a.nombre), analisis: partes.join(' '),
    });
  }

  // 2. Faltaron: 0 llamadas contestadas en el día (regla del negocio).
  const faltaron = porAsesor.filter((x) => x.dia.llamadas === 0);
  if (faltaron.length) {
    const conPerdidas = faltaron.filter((x) => x.dia.noContestadas > 0);
    alertas.push({
      tipo: 'riesgo', clave: 'faltaron', cantidad: faltaron.length,
      titulo: plural(faltaron.length, 'asesor no contestó ninguna llamada (cuenta como ausente)', 'asesores no contestaron ninguna llamada (cuentan como ausentes)'),
      asesores: faltaron.map((x) => x.a.nombre),
      analisis: conPerdidas.length
        ? `${conPerdidas.map((x) => x.a.nombre).join(', ')} ${plural(conPerdidas.length, 'tuvo', 'tuvieron')} llamadas que no ${plural(conPerdidas.length, 'contestó', 'contestaron')}: ${plural(conPerdidas.length, 'estaba', 'estaban')} conectados. Conviene confirmar si fue ausencia o una falla.`
        : 'No tuvieron llamadas contestadas ni sin contestar. Conviene confirmar si fue una ausencia.',
    });
  }

  // 3. Llamadas que entraron y no contestaron (solo de quienes asistieron), de más a menos.
  const noContestaron = asistieron.filter((x) => x.dia.noContestadas > 0).sort((x, y) => y.dia.noContestadas - x.dia.noContestadas);
  if (noContestaron.length) {
    const total = noContestaron.reduce((s, x) => s + x.dia.noContestadas, 0);
    const top = noContestaron[0];
    alertas.push({
      tipo: 'riesgo', clave: 'no_contestadas', cantidad: noContestaron.length,
      titulo: plural(noContestaron.length, 'asesor dejó llamadas sin contestar', 'asesores dejaron llamadas sin contestar'),
      asesores: noContestaron.map((x) => `${x.a.nombre} (${x.dia.noContestadas})`),
      analisis: `Entre todos fueron ${total} ${plural(total, 'llamada', 'llamadas')} que entraron y no se contestaron. La mayor cantidad fue de ${top.a.nombre}, con ${top.dia.noContestadas}.`,
    });
  }
  return alertas;
}

function construirResumen(datos, hoy, pendientes = { semanal: false, mensual: false }) {
  const d = diaReportado(hoy, datos);
  const dPrev = F.operativoAnterior(d);
  const delDia = agregado(datos, d, d);
  const delPrevio = agregado(datos, dPrev, dPrev);
  const mes = F.mesDe(d);
  const sinDatos = (datos.diasSinLlamadas || []).includes(d);

  const activos = datos.asesores.filter((a) => a.activo !== false);
  const porAsesor = activos.map((a) => ({ a, dia: registro(datos, d, a.id), prev: registro(datos, dPrev, a.id) }));

  const delMes = agregado(datos, `${mes}-01`, d);
  const comparaciones = {
    diaria: {
      titulo: 'Frente al día anterior', actual: F.fechaCorta(d), anterior: F.fechaCorta(dPrev),
      filas: filasComparacion(delDia, delPrevio),
    },
    semanal: null,
    mensual: null,
  };
  if (pendientes.semanal) {
    const ini = F.sumarDias(d, -6);
    const iniPrev = F.sumarDias(d, -13);
    const finPrev = F.sumarDias(d, -7);
    comparaciones.semanal = {
      titulo: 'Últimos 7 días frente a los 7 anteriores',
      actual: `${F.fechaCorta(ini)} – ${F.fechaCorta(d)}`, anterior: `${F.fechaCorta(iniPrev)} – ${F.fechaCorta(finPrev)}`,
      filas: filasComparacion(agregado(datos, ini, d), agregado(datos, iniPrev, finPrev)),
      destacado: mejorAsesor(datos, ini, d),
    };
  }
  const m = mesComparacion(hoy);
  if (pendientes.mensual && mesCompleto(m, d)) {
    const mPrev = F.mesAnterior(m);
    comparaciones.mensual = {
      titulo: `Cierre de ${F.nombreMes(m)} frente a ${F.nombreMes(mPrev)}`,
      actual: F.nombreMes(m), anterior: F.nombreMes(mPrev),
      filas: filasComparacion(agregado(datos, `${m}-01`, F.finDeMes(m)), agregado(datos, `${mPrev}-01`, F.finDeMes(mPrev))),
      destacado: mejorAsesor(datos, `${m}-01`, F.finDeMes(m)),
      preliminar: true,
    };
  }

  return {
    dia: d,
    diaTexto: F.fechaLarga(d),
    fuente: datos.fuente,
    sinDatos,
    aviso: datos.error || null,
    kpis: {
      ventas: { valor: delDia.ventas, anterior: delPrevio.ventas },
      leads: { valor: delDia.leads, anterior: delPrevio.leads },
      llamadas: { valor: delDia.total, anterior: delPrevio.total },
      conversion: { valor: delDia.conversion, anterior: delPrevio.conversion, unidad: '%' },
    },
    mes: {
      nombre: F.nombreMes(mes), ventas: delMes.ventas, clientes: delMes.ordenes, llamadas: delMes.total, conversion: delMes.conversion,
      asesores: activos.length,
    },
    alertas: sinDatos ? [] : construirAlertas(porAsesor),
    comparaciones,
  };
}

// Datos que se envían a Gemini (formato compacto). La tupla de ultimos_14_dias es [MM-DD, ventas, llamadas (total), leads].
function contextoParaGemini(datos, hoy) {
  const d = diaReportado(hoy, datos);
  const mes = F.mesDe(d);
  const mesPrev = F.mesAnterior(mes);
  const conPct = ({ conversion, ...resto }) => ({ ...resto, conversion_pct: conversion });

  const totalesDiarios = [];
  for (let f = `${mesPrev}-01`; f <= d; f = F.sumarDias(f, 1)) {
    if (!F.esOperativo(f)) continue;
    const t = agregado(datos, f, f);
    totalesDiarios.push({ fecha: f, ventas: t.ventas, llamadas: t.total, leads: t.leads });
  }

  const asesores = datos.asesores.map((a) => {
    const ultimos = [];
    for (let f = F.sumarDias(d, -13); f <= d; f = F.sumarDias(f, 1)) {
      if (!F.esOperativo(f)) continue;
      const r = registro(datos, f, a.id);
      ultimos.push([f.slice(5), r.ventas, r.total, r.leads]);
    }
    return {
      nombre: a.nombre,
      grupo: a.grupo,
      ...(a.activo === false ? { inactivo: true } : {}),
      ultimo_dia: conPct(agregado(datos, d, d, a.id)),
      ultimos_7_dias: conPct(agregado(datos, F.sumarDias(d, -6), d, a.id)),
      mes_en_curso: conPct(agregado(datos, `${mes}-01`, d, a.id)),
      mes_anterior: conPct(agregado(datos, `${mesPrev}-01`, F.finDeMes(mesPrev), a.id)),
      ultimos_14_dias: ultimos,
    };
  });
  const mesCalendario = F.mesDe(hoy);
  const avisoMes = mesCalendario !== mes
    ? `Hoy es ${F.nombreMes(mesCalendario)}, pero todavía no hay datos de ese mes. "mes_en_curso" es ${F.nombreMes(mes)} (el último mes con datos): no lo llames "este mes".`
    : null;

  return {
    aviso: datos.fuente === 'base'
      ? 'Datos reales de hub, calculados igual que Team Sales.'
      : 'Datos sintéticos de prueba',
    hoy,
    ultimo_dia_con_datos: d,
    operacion: 'Lunes a sábado. Los domingos no hay operación. Los datos se cargan cada mañana: el último día completo es "ultimo_dia_con_datos".',
    definiciones: {
      ventas: 'Productos vendidos (Cant. Productos) de todas las órdenes por fecha de venta, sin importar su estado (como Team Sales de hub)',
      ordenes: 'Clientes: número de órdenes',
      conversion_pct: 'ventas / total × 100 (como Team Sales de hub)',
      total: 'Llamadas contestadas por el asesor, como Ring Central y Team Sales de hub: una por llamada (Session Id; una transferida cuenta una vez) y sin las internas',
      llamadas: 'Igual que total (llamadas contestadas); 1 o más = el asesor asistió ese día',
      noContestadas: 'Llamadas que entraron al asesor y no contestó (Missed y VM/Missed). hub no muestra esta cifra: no se puede comparar con ningún tablero',
      leads: 'Leads de FASTGEM LEADS asignados al asesor',
      metaLeads: 'Leads de META LEADS asignados al asesor (grupo = el actual del asesor, como el tablero Leads Meta de hub). '
        + 'No incluye los Meta Leads sin asesor asignado, así que el total puede ser menor que el del tablero',
      ultimos_14_dias: 'Cada elemento de ultimos_14_dias es [MM-DD, ventas, llamadas (total), leads]',
    },
    mes_en_curso: mes,
    mes_anterior: mesPrev,
    ...(avisoMes ? { aviso_mes: avisoMes } : {}),
    totales_diarios_equipo: totalesDiarios,
    asesores,
  };
}

module.exports = { construirResumen, contextoParaGemini, mesComparacion, mesCompleto, diaReportado, agregado };
