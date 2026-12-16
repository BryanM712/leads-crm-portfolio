'use strict';

// Recorta los datos que viajan a Gemini con cada pregunta del chat: solo los periodos,
// asesores y columnas que la pregunta parece necesitar. Se decide con palabras clave
// (en código, sin gastar tokens) y se envía en tablas, que pesan menos que objetos.
// Parte del contexto completo de contextoParaGemini() (resumen.js).

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (mes) => MESES[Number(mes.slice(5, 7)) - 1];
const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Palabras clave propias (PALABRAS): son patrones escritos aquí, como "lider\\w*".
const tiene = (texto, palabras) => palabras.some((p) => new RegExp(`\\b${p}\\b`).test(texto));
// Nombres (de asesores de hub, de líderes o de meses): se buscan como texto literal. Vienen de afuera y pueden
// traer paréntesis u otros símbolos, por ejemplo "LEONELA FIGUEROA (5A)": antes se armaban como expresión
// regular y un paréntesis suelto hacía fallar la pregunta con error 500. Los bordes no usan \b porque
// \b no funciona junto a símbolos como ")".
const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const tieneNombre = (texto, nombres) => nombres.some((n) => n
  && new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escapar(n)}(?=$|[^\\p{L}\\p{N}_])`, 'u').test(texto));

const DIAS_SEMANA = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const FECHA = `\\d{1,2} de (?:${MESES.join('|')})`; // "20 de noviembre"

const PALABRAS = {
  ultimo_dia: ['ayer', 'hoy', 'ultimo dia', 'dia reportado', 'el dia', 'del dia', 'cierre'],
  ultimos_7_dias: ['semana', 'semanal', '7 dias', 'siete dias'],
  mes_en_curso: ['este mes', 'el mes', 'del mes', 'en el mes', 'mensual', 'en lo que va', 'meta', 'metas'],
  mes_anterior: ['mes pasado', 'mes anterior', 'anterior mes', 'pasado mes'],
  detalle: ['seguidos', 'racha', 'tendencia', 'evolucion', 'dia a dia', 'por dia', 'diario', 'diaria', 'diarias',
    '14 dias', 'catorce', 'dos semanas', 'quincena', 'sin vent\\w*', 'sin vend\\w*', 'cada dia', 'que dia', 'cual dia',
    'ultimos dias', 'dias operativos', '(?:dos|tres|cuatro|cinco|[2-5]) dias',
    // La semana pasada está en el detalle de 14 días, no en "ultimos_7_dias".
    'semana pasada', 'semana anterior', 'anterior semana', 'pasada semana',
    ...DIAS_SEMANA, FECHA, '\\d{1,2}/\\d{1,2}'],
  comparar: ['compar\\w*', 'vs', 'versus', 'diferencia', 'mejor\\w*', 'empeor\\w*', 'subio', 'bajo'],
  // Preguntas que comparan a todos los asesores: aunque nombren a alguien, no se recorta a los demás.
  ranking: ['quien', 'quienes', 'mas', 'menos', 'mejor\\w*', 'peor\\w*', 'ranking', 'top', 'primer\\w*', 'ultimo lugar',
    'lider\\w*', 'destac\\w*', 'todos', 'equipo', 'grupo', 'puesto', 'posicion'],
};
const PERIODOS_RESUMEN = ['ultimo_dia', 'ultimos_7_dias', 'mes_en_curso', 'mes_anterior'];

// Asesores nombrados en la pregunta. El nombre completo siempre cuenta; un nombre o apellido suelto
// solo cuenta si lo tiene un único asesor y no es el nombre de otra persona conocida (líderes),
// para que "soy Daniela" (la líder Daniela Giraldo) no se confunda con la asesora Daniela Patiño.
// Devuelve { nombrados, ambiguo }: ambiguo = la pregunta usa un nombre de asesor que no identifica a uno solo
// (lo comparten varios asesores o un líder). Entonces no se recorta a nadie, pero se envía todo el detalle
// por si preguntaban por ese asesor.
function asesoresNombrados(q, contexto, otrosNombres) {
  const conteo = new Map();
  const sumar = (parte) => conteo.set(parte, (conteo.get(parte) || 0) + 1);
  for (const a of contexto.asesores) new Set(normalizar(a.nombre).split(/\s+/)).forEach(sumar);
  const ajenos = new Set(otrosNombres.flatMap((n) => normalizar(n).split(/\s+/)));
  const nombrados = contexto.asesores.filter((a) => {
    const partes = normalizar(a.nombre).split(/\s+/);
    if (tieneNombre(q, [partes.join(' ')])) return true;
    const sueltas = partes.filter((p) => p.length >= 3 && conteo.get(p) === 1 && !ajenos.has(p));
    return sueltas.length > 0 && tieneNombre(q, sueltas);
  }).map((a) => a.nombre);
  const dudosas = [...conteo.keys()].filter((p) => p.length >= 3 && (conteo.get(p) > 1 || ajenos.has(p)));
  return { nombrados, ambiguo: !nombrados.length && dudosas.length > 0 && tieneNombre(q, dudosas) };
}

// Qué necesita la pregunta. Si no menciona periodo: último día, 7 días y mes en curso.
// Si nombra asesores, a ellos se les manda todo (son pocos datos), salvo que la pregunta
// compare a todo el equipo: entonces van todos los asesores.
// opciones.otrosNombres: nombres de personas que no son asesores (líderes), para no confundirlos.
function analizarPregunta(pregunta, contexto, opciones = {}) {
  const q = normalizar(pregunta);
  const periodos = new Set(PERIODOS_RESUMEN.filter((p) => tiene(q, PALABRAS[p])));
  if (tieneNombre(q, [nombreMes(contexto.mes_en_curso)])) periodos.add('mes_en_curso');
  if (tieneNombre(q, [nombreMes(contexto.mes_anterior)])) periodos.add('mes_anterior');
  let detalle = tiene(q, PALABRAS.detalle);
  if (tiene(q, PALABRAS.comparar)) {
    if (periodos.has('mes_en_curso') || periodos.has('mes_anterior')) { periodos.add('mes_en_curso'); periodos.add('mes_anterior'); }
    if (periodos.has('ultimos_7_dias') || periodos.has('ultimo_dia')) detalle = true;
  }

  const { nombrados, ambiguo } = asesoresNombrados(q, contexto, opciones.otrosNombres || []);
  const ranking = tiene(q, PALABRAS.ranking);
  const asesores = ranking ? [] : nombrados; // [] = todos los asesores

  if (nombrados.length || ambiguo) { PERIODOS_RESUMEN.forEach((p) => periodos.add(p)); detalle = true; }
  if (!periodos.size && !detalle) ['ultimo_dia', 'ultimos_7_dias', 'mes_en_curso'].forEach((p) => periodos.add(p));
  // El detalle día a día no trae totales del periodo: se agregan los 7 días como referencia.
  if (!periodos.size && detalle) periodos.add('ultimos_7_dias');

  return {
    periodos: PERIODOS_RESUMEN.filter((p) => periodos.has(p)),
    detalle,
    asesores,
    nombrados,
    ambiguo,
  };
}

function sumar(filas) {
  const t = { ventas: 0, ordenes: 0, total: 0, llamadas: 0, noContestadas: 0, leads: 0, metaLeads: 0 };
  for (const r of filas) for (const k of Object.keys(t)) t[k] += r[k] || 0;
  t.conversion_pct = t.total ? Math.round((t.ventas / t.total) * 1000) / 10 : 0;
  return t;
}

// Grupos presentes en los datos, en orden (GRUPO 1, GRUPO 2, …). Vacío si hay uno solo o ninguno.
function gruposDe(contexto) {
  const g = [...new Set(contexto.asesores.map((a) => a.grupo).filter(Boolean))];
  return g.length > 1 ? g.sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) : [];
}

// Con varios grupos, cada fila lleva su grupo (un asesor que cambió de grupo tiene una fila por grupo)
// y se agrega una fila "TOTAL <grupo>" ya sumada por el código: Gemini no debe sumar filas
// (el 2 dic dio 453 y 413 para el Grupo 1 de noviembre, cuando el total real era 498).
function tablaPeriodo(contexto, periodo, cols, nombres, grupos) {
  const conGrupo = grupos.length > 0;
  const fila = (nombre, grupo, r) => [nombre, ...(conGrupo ? [grupo] : []), ...cols.map((c) => r[c])];
  const elegidos = contexto.asesores.filter((a) => !nombres.length || nombres.includes(a.nombre));
  const filas = elegidos.map((a) => fila(a.nombre, a.grupo || '', a[periodo]));
  for (const g of grupos) {
    filas.push(fila(`TOTAL ${g}`, g, sumar(contexto.asesores.filter((a) => a.grupo === g).map((a) => a[periodo]))));
  }
  filas.push(fila('TOTAL EQUIPO', 'TODOS', sumar(contexto.asesores.map((a) => a[periodo]))));
  return filas;
}

function rangos(contexto) {
  const d = contexto.ultimo_dia_con_datos;
  const menos6 = new Date(`${d}T12:00:00Z`);
  menos6.setUTCDate(menos6.getUTCDate() - 6);
  return {
    ultimo_dia: d,
    ultimos_7_dias: `${menos6.toISOString().slice(0, 10)} a ${d}`,
    mes_en_curso: `${contexto.mes_en_curso}-01 a ${d}`,
    mes_anterior: `${nombreMes(contexto.mes_anterior)} completo (${contexto.mes_anterior})`,
  };
}

// Meta Leads por asesor (7 dic): la columna "metaLeads" solo viaja si la pregunta habla de Meta Leads.
// "meta" sola no cuenta (es la meta de ventas).
const PALABRAS_META = ['meta leads?', 'leads? (?:de |en |desde |por )?meta', 'leads? meta'];

function contextoParaPregunta(contexto, pregunta, opciones = {}) {
  const n = analizarPregunta(pregunta, contexto, opciones);
  const conMeta = tiene(normalizar(pregunta), PALABRAS_META);
  const cols = ['ventas', 'ordenes', 'total', 'llamadas', 'noContestadas', 'leads', ...(conMeta ? ['metaLeads'] : []), 'conversion_pct'];
  const r = rangos(contexto);
  const grupos = gruposDe(contexto);

  const salida = {
    hoy: contexto.hoy,
    ultimo_dia_con_datos: contexto.ultimo_dia_con_datos,
    operacion: contexto.operacion,
    definiciones: {
      ventas: contexto.definiciones.ventas,
      conversion_pct: contexto.definiciones.conversion_pct,
      total: contexto.definiciones.total,
      llamadas: contexto.definiciones.llamadas,
      ordenes: contexto.definiciones.ordenes,
      noContestadas: contexto.definiciones.noContestadas,
      ...(conMeta ? { leads: contexto.definiciones.leads, metaLeads: contexto.definiciones.metaLeads } : {}),
    },
    incluye: `Solo los datos que esta pregunta parece necesitar: ${[...n.periodos, ...(n.detalle ? ['detalle_dia_a_dia'] : [])].join(', ')}`
      + `${n.asesores.length ? `; asesores: ${n.asesores.join(', ')}` : '; todos los asesores'}.`,
    columnas: ['asesor', ...(grupos.length ? ['grupo'] : []), ...cols],
  };
  if (contexto.aviso_mes) salida.aviso_mes = contexto.aviso_mes;
  if (contexto.aviso) salida.aviso = contexto.aviso;
  if (grupos.length) {
    salida.totales_por_grupo = 'Las filas "TOTAL <grupo>" ya están sumadas por el sistema y son la cifra oficial de cada grupo (igual que Team Sales de hub). '
      + 'Para el total de un grupo usa esa fila tal cual; no sumes filas de asesores. Un asesor que cambió de grupo tiene una fila por grupo: mira la columna "grupo".';
  }
  for (const p of n.periodos) salida[p] = { periodo: r[p], filas: tablaPeriodo(contexto, p, cols, n.asesores, grupos) };
  // Cuentas y campañas: solo si la pregunta las pide (opciones.campanas = datos.campanas.filas).
  if (opciones.campanas) {
    const bloque = bloqueCampanas(contexto, pregunta, opciones.campanas, n);
    if (bloque) {
      salida.campanas = bloque;
      salida.incluye += ' Incluye el bloque "campanas" (por cuenta y campaña).';
    }
  }

  if (n.detalle) {
    const elegidos = contexto.asesores.filter((a) => !n.asesores.length || n.asesores.includes(a.nombre));
    // Sin asesores (por ejemplo, un grupo nuevo) las fechas salen de los totales del equipo.
    const fechas = contexto.asesores.length
      ? contexto.asesores[0].ultimos_14_dias.map((x) => x[0])
      : contexto.totales_diarios_equipo.slice(-12).map((t) => t.fecha.slice(5));
    // Las fechas vienen como MM-DD; si pasan del último día, son del año anterior (cruce de diciembre a enero).
    const ultimo = contexto.ultimo_dia_con_datos;
    const conAnio = (f) => `${Number(ultimo.slice(0, 4)) - (f > ultimo.slice(5) ? 1 : 0)}-${f}`;
    const equipo = new Map(contexto.totales_diarios_equipo.map((t) => [t.fecha, t]));
    salida.detalle_dia_a_dia = {
      formato: 'Cada fila: [asesor, [ventas por fecha], [llamadas (total) por fecha], [leads por fecha]] en el orden de "fechas". '
        + 'La conversión de un día es ventas / llamadas (total) × 100.',
      fechas: fechas.map(conAnio),
      filas: [
        // Con varios grupos el nombre lleva su grupo, para distinguir a quien cambió de grupo.
        ...elegidos.map((a) => [grupos.length && a.grupo ? `${a.nombre} (${a.grupo})` : a.nombre, ...[1, 2, 3].map((i) => a.ultimos_14_dias.map((x) => x[i]))]),
        ['TOTAL EQUIPO', ...['ventas', 'llamadas', 'leads'].map((k) => fechas.map((f) => equipo.get(conAnio(f))?.[k] ?? null))],
      ],
    };
  }
  return salida;
}

/* ---------- cuentas y campañas (lip-campanas) ---------- */

const { FUENTES, SIN_GRUPO } = require('./datos-campanas');

// Palabras que piden el bloque de campañas. "cuenta" sola no (también es "contar"); "meta" sola tampoco (es la meta de ventas).
const PALABRAS_CAMPANAS = ['campanas?', 'campaign\\w*', 'cuentas', 'por cuenta', 'cada cuenta', 'la cuenta (?:de )?[a-z]{3,}',
  'fastgem', 'fast gem', 'ring ?central', 'meta leads?', 'leads? (?:de |en |desde |por )?meta', 'facebook', 'instagram', 'google',
  'fuentes?', 'canal(?:es)?', 'origen(?:es)?', 'de donde (?:vienen|llegan|salen|entran)', 'marketing', 'publicidad', 'anuncios?', 'marcas?',
  // Costos (7 dic, noche): solo llegan a quien ve campañas.
  'inversion(?:es)?', 'invert\\w*', 'invirti\\w*', 'presupuesto', 'gast\\w*', 'costos?', 'cuesta\\w*', 'costaron', 'pauta\\w*',
  'cpl', 'cpa', 'cpc', 'cpm', 'ctr', 'roas', 'roi', 'clics?', 'clicks?', 'impresiones', 'ads', 'resultados'];
// Nombres que no identifican una cuenta o campaña concreta.
const GENERICOS = new Set(['otro', 'sin cuenta', 'sin campana', 'meta', 'google', 'mobile', 'fibra', 'internet']);

// Cuentas y campañas nombradas en la pregunta (texto literal, sin tildes). La campaña puede venir con el
// nombre del cruce de hub (campanas) o con el original de FastGem (campanasFg).
function nombradasEn(q, filas) {
  const vistos = new Set();
  const cuentas = new Set();
  const campanas = new Set();
  const campanasFg = new Set();
  for (const f of filas) {
    for (const [valor, destino, tipo] of [[f.cuenta, cuentas, 'c'], [f.campana, campanas, 'k'], [f.campanaFg, campanasFg, 'f']]) {
      if (!valor) continue;
      const clave = `${tipo}|${valor}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      const n = normalizar(valor).replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
      if (GENERICOS.has(n)) continue;
      // Campaña: el nombre completo. Cuenta: el nombre completo o una palabra propia ("royi" = ROYI Fibra y ROYI (Meta)).
      const partes = destino === cuentas ? n.split(' ').filter((x) => x.length >= 4 && !GENERICOS.has(x)) : [];
      if ((n.length >= 4 && tieneNombre(q, [n])) || (partes.length && tieneNombre(q, partes))) destino.add(valor);
    }
  }
  return { cuentas, campanas, campanasFg };
}

// Grupos nombrados: "grupo 1", "grupo a-b"…, o la palabra "grupo(s)" (entonces van todos los grupos).
function gruposNombrados(q, grupos) {
  const nombrados = grupos.filter((g) => g !== SIN_GRUPO && tieneNombre(q, [normalizar(g)]));
  return { porGrupo: nombrados.length > 0 || /\bgrupos?\b/.test(q), nombrados };
}

function bloqueCampanas(contexto, pregunta, filas, n) {
  const q = normalizar(pregunta);
  const { cuentas, campanas, campanasFg } = nombradasEn(q, filas);
  const nombra = cuentas.size > 0 || campanas.size > 0 || campanasFg.size > 0;
  if (!nombra && !tiene(q, PALABRAS_CAMPANAS)) return null;

  const grupos = [...new Set(filas.map((f) => f.grupo))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const { porGrupo, nombrados } = gruposNombrados(q, grupos);
  const elegidas = filas.filter((f) => (!nombra || cuentas.has(f.cuenta) || campanas.has(f.campana) || campanasFg.has(f.campanaFg))
    && (!nombrados.length || nombrados.includes(f.grupo)));

  const d = contexto.ultimo_dia_con_datos;
  const r = rangos(contexto);
  const limites = {
    ultimo_dia: [d, d],
    ultimos_7_dias: [r.ultimos_7_dias.slice(0, 10), d],
    mes_en_curso: [`${contexto.mes_en_curso}-01`, d],
    mes_anterior: [`${contexto.mes_anterior}-01`, `${contexto.mes_anterior}-31`],
  };
  // Cada fuente con sus columnas (1 a 4 valores); el costo en dólares, con dos decimales.
  const redondo = (x) => Math.round(x * 100) / 100;
  const fila = (fuente, cuenta, campana, grupo, v) => [FUENTES[fuente].nombre, cuenta, campana, ...(porGrupo ? [grupo] : []),
    ...v.slice(0, FUENTES[fuente].columnas.length).map(redondo)];
  const conCostos = filas.some((f) => FUENTES[f.fuente] && FUENTES[f.fuente].costo);

  const salida = {
    explicacion: 'Cifras por cuenta y campaña, calculadas igual que los tableros de hub (Fastgem, Fastgem Leads, Leads Meta y Ring Central). '
      + 'Incluyen lo que no tiene asesor asignado (cuenta o campaña "OTRO", grupo "SIN GRUPO"), por eso pueden sumar más que las tablas por asesor. '
      + 'Las filas TOTAL ya están sumadas por el sistema: úsalas tal cual. '
      + (conCostos
        ? 'GOOGLE ADS y META ADS traen la inversión (costo_usd, en dólares, como el tablero Marketing de hub), clics, impresiones y llamadas desde anuncios o resultados; no tienen asesor (grupo "SIN GRUPO"). '
        : 'No hay datos de costos, inversión, clics ni impresiones. ')
      + '"campaña" es el nombre del cruce de cuentas de hub (el del tablero Fastgem). "detalle_fastgem" separa FASTGEM y FASTGEM LEADS '
      + 'por la campaña original del campo Campaign de FastGem: si el líder nombra una campaña como aparece en FastGem, o pregunta qué '
      + 'hay dentro de "OTRO", responde con ese detalle; cada fila ya está sumada.',
    columnas: ['fuente', 'cuenta', 'campaña', ...(porGrupo ? ['grupo'] : []), 'valores según la fuente'],
    columnas_detalle_fastgem: ['fuente', 'campaña en FastGem', 'campaña en hub', ...(porGrupo ? ['grupo'] : []), 'valores según la fuente'],
    valores_por_fuente: Object.fromEntries(Object.values(FUENTES).map((x) => [x.nombre, x.columnas])),
    incluye: `${nombra ? `solo ${[...cuentas, ...campanas, ...campanasFg].join(', ')}` : 'todas las cuentas y campañas'}`
      + `${nombrados.length ? `; grupos: ${nombrados.join(', ')}` : (porGrupo ? '; separado por grupo' : '; todos los grupos sumados')}.`,
  };
  for (const p of n.periodos) {
    const [desde, hasta] = limites[p];
    const sumas = new Map();
    const totales = new Map();
    for (const f of elegidas) {
      if (f.fecha < desde || f.fecha > hasta) continue;
      const clave = JSON.stringify([f.fuente, f.cuenta, f.campana, porGrupo ? f.grupo : '']);
      const v = sumas.get(clave) || [0, 0, 0, 0];
      v[0] += f.a; v[1] += f.b; v[2] += f.c || 0; v[3] += f.d || 0;
      sumas.set(clave, v);
      // Totales por fuente y, si se separa por grupo, también por fuente y grupo.
      for (const k of [f.fuente, ...(porGrupo && !nombrados.length ? [JSON.stringify([f.fuente, f.grupo])] : [])]) {
        const t = totales.get(k) || [0, 0, 0, 0];
        t[0] += f.a; t[1] += f.b; t[2] += f.c || 0; t[3] += f.d || 0;
        totales.set(k, t);
      }
    }
    const filasPeriodo = [...sumas.entries()]
      .map(([clave, v]) => { const [fuente, cuenta, campana, grupo] = JSON.parse(clave); return { fuente, cuenta, campana, grupo, v }; })
      .sort((x, y) => x.fuente.localeCompare(y.fuente) || y.v[0] - x.v[0])
      .map((x) => fila(x.fuente, x.cuenta, x.campana, x.grupo, x.v));
    for (const fuente of Object.keys(FUENTES)) {
      if (porGrupo && !nombrados.length) {
        for (const g of grupos) {
          const t = totales.get(JSON.stringify([fuente, g]));
          if (t) filasPeriodo.push(fila(fuente, 'TOTAL', 'TOTAL', g, t));
        }
      }
      if (totales.has(fuente)) filasPeriodo.push(fila(fuente, 'TOTAL', 'TOTAL', porGrupo ? (nombrados.join(', ') || 'TODOS') : '', totales.get(fuente)));
    }
    salida[p] = { periodo: r[p], filas: filasPeriodo };

    // Detalle por campaña original de FastGem (solo FASTGEM y FASTGEM LEADS).
    const detalle = new Map();
    for (const f of elegidas) {
      if (!f.campanaFg || f.fecha < desde || f.fecha > hasta) continue;
      const clave = JSON.stringify([f.fuente, f.campanaFg, f.campana, porGrupo ? f.grupo : '']);
      const v = detalle.get(clave) || [0, 0, 0, 0];
      v[0] += f.a; v[1] += f.b; v[2] += f.c || 0; v[3] += f.d || 0;
      detalle.set(clave, v);
    }
    if (detalle.size) {
      salida[p].detalle_fastgem = [...detalle.entries()]
        .map(([clave, v]) => { const [fuente, campanaFg, campana, grupo] = JSON.parse(clave); return { fuente, campanaFg, campana, grupo, v }; })
        .sort((x, y) => x.fuente.localeCompare(y.fuente) || y.v[0] - x.v[0])
        .map((x) => fila(x.fuente, x.campanaFg, x.campana, x.grupo, x.v));
    }
  }
  return salida;
}

module.exports = { contextoParaPregunta, analizarPregunta, bloqueCampanas };
