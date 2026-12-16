// Lip: contador de costo de Gemini.
//
// Misma lógica que src/costos.js de la app aparte, pero guarda en lip.consumo
// (lip/estado.js) y, por eso, registrar y resumenCostos son async.
// Cada llamada (pregunta del chat o análisis de alertas) se registra con los tokens
// que reporta Vertex AI (usageMetadata) y su costo con los precios vigentes en ese
// momento. Si Gemini no informa tokens (modo simulado), se estiman (~3 caracteres
// por token) y se marcan como estimados.
//
// Los precios se guardan en lip.config y se tienen en memoria (se releen cada 30 s,
// y al instante cuando se cambian desde el panel), para que estimar el costo de una
// pregunta no tenga que ir a la base.

const F = require('./fechas');

const CARACTERES_POR_TOKEN = 3;
const SALIDA_ESPERADA = 400;
const RELEER_PRECIOS_MS = 30 * 1000;
const CAMPOS = ['llamadas', 'entrada', 'cache', 'salida', 'pensamiento', 'costo', 'estimadas'];

// Nombre con el que se agrupa en el panel una llamada sin modelo: las simuladas (sin Gemini)
// y las reales en que n8n no devolvió el nombre del modelo.
const MODELO_SIMULADO = 'Simulado (sin Gemini)';
const MODELO_SIN_NOMBRE = 'Modelo sin nombre';
// Consumo guardado sin modelo (por ejemplo, el que se traslade de la app aparte).
const MODELO_ANTERIOR = 'Sin registro de modelo';

// Precios por millón de tokens, en dólares. Por defecto: Gemini Flash.
// Se cambian desde el panel o con LIP_PRECIO_ENTRADA / LIP_PRECIO_SALIDA / LIP_PRECIO_CACHE.
function preciosPredeterminados() {
  const n = (v, d) => {
    const x = Number(v);
    return v !== undefined && v !== '' && Number.isFinite(x) && x >= 0 ? x : d;
  };
  const entrada = n(process.env.LIP_PRECIO_ENTRADA, 0.75);
  return {
    entrada,
    salida: n(process.env.LIP_PRECIO_SALIDA, 3.75),
    cache: n(process.env.LIP_PRECIO_CACHE, Math.round(entrada * 0.1 * 10000) / 10000),
  };
}

function calcular(uso, caracteresEntrada, caracteresSalida) {
  if (uso && Number(uso.promptTokenCount) > 0) {
    const cache = Number(uso.cachedContentTokenCount) || 0;
    return {
      entrada: Math.max(0, Number(uso.promptTokenCount) - cache),
      cache,
      salida: Number(uso.candidatesTokenCount) || 0,
      pensamiento: Number(uso.thoughtsTokenCount) || 0,
      estimadas: 0,
    };
  }
  return {
    entrada: Math.ceil((caracteresEntrada || 0) / CARACTERES_POR_TOKEN),
    cache: 0,
    salida: Math.ceil((caracteresSalida || 0) / CARACTERES_POR_TOKEN),
    pensamiento: 0,
    estimadas: 1,
  };
}

const costoDe = (t, p) => (t.entrada * p.entrada + t.cache * p.cache + (t.salida + t.pensamiento) * p.salida) / 1e6;
const tokensDe = (v) => (v.entrada || 0) + (v.cache || 0) + (v.salida || 0) + (v.pensamiento || 0);

function vacio() {
  return { llamadas: 0, preguntas: 0, analisis: 0, entrada: 0, cache: 0, salida: 0, pensamiento: 0, costo: 0, estimadas: 0 };
}

// Suma de las filas de consumo cuyo día empieza por el prefijo ('2026-11' = el mes; '2026-11-26' = el día).
function totalDe(filas, prefijo) {
  const s = vacio();
  for (const f of filas) {
    if (!f.dia.startsWith(prefijo)) continue;
    for (const c of CAMPOS) s[c] += f[c] || 0;
    if (f.tipo === 'pregunta' || f.tipo === 'dashboard') s.preguntas += f.llamadas || 0;
    if (f.tipo === 'analisis') s.analisis += f.llamadas || 0;
  }
  return s;
}

// Promedio de las preguntas del chat solamente (sin el análisis diario, que pesa mucho más).
function promedioDePreguntas(filas, prefijo) {
  let costo = 0;
  let tokens = 0;
  let n = 0;
  for (const f of filas) {
    if ((f.tipo !== 'pregunta' && f.tipo !== 'dashboard') || !f.dia.startsWith(prefijo)) continue;
    costo += f.costo || 0;
    tokens += tokensDe(f);
    n += f.llamadas || 0;
  }
  return n ? { costo: costo / n, tokens: Math.round(tokens / n) } : { costo: null, tokens: null };
}

// Consumo de los últimos `dias` días (incluido hoy) separado por modelo, para la gráfica del panel.
// El costo de cada día es el que se calculó con los precios de ese día: no se recalcula.
function consumoPorModelo(filas, hoy, ultimoModelo, dias = 30) {
  const serie = [];
  const totales = new Map();
  for (let i = dias - 1; i >= 0; i--) {
    const dia = F.sumarDias(hoy, -i);
    const porModelo = {};
    for (const f of filas) {
      if (f.dia !== dia) continue;
      const nombre = f.modelo || MODELO_ANTERIOR;
      const m = porModelo[nombre] || (porModelo[nombre] = Object.fromEntries(CAMPOS.map((c) => [c, 0])));
      for (const c of CAMPOS) m[c] += f[c] || 0;
    }
    const modelos = {};
    for (const [modelo, v] of Object.entries(porModelo)) {
      const fila = { llamadas: v.llamadas || 0, tokens: tokensDe(v), costo: v.costo || 0 };
      modelos[modelo] = fila;
      const acc = totales.get(modelo) || { modelo, llamadas: 0, tokens: 0, costo: 0, primerDia: dia, ultimoDia: dia };
      acc.llamadas += fila.llamadas;
      acc.tokens += fila.tokens;
      acc.costo += fila.costo;
      acc.ultimoDia = dia;
      totales.set(modelo, acc);
    }
    serie.push({ dia, modelos });
  }
  return {
    dias,
    desde: serie[0].dia,
    hasta: hoy,
    // Modelo de la última respuesta real de Gemini. null = todavía no ha respondido Gemini real.
    modeloActual: ultimoModelo,
    serie,
    // Orden fijo: por el primer día en que aparece cada modelo (así cada uno conserva su color).
    modelos: [...totales.values()].sort((a, b) => a.primerDia.localeCompare(b.primerDia) || a.modelo.localeCompare(b.modelo)),
  };
}

function crearCostos(estado, { ahora = () => Date.now() } = {}) {
  let guardados = null; // precios del panel, o null = los de fábrica
  let leidosEn = 0;

  // Relee los precios del panel si pasaron más de 30 s. Lo llama routes/lip.js en cada petición.
  async function cargar(forzar = false) {
    if (!forzar && ahora() - leidosEn < RELEER_PRECIOS_MS) return;
    const v = await estado.configDe('precios');
    guardados = v && typeof v === 'object' ? v : null;
    leidosEn = ahora();
  }

  const precios = () => (guardados ? { ...guardados, personalizados: true } : { ...preciosPredeterminados(), personalizados: false });

  async function fijarPrecios(valores) {
    await estado.fijarConfig('precios', valores || undefined);
    guardados = valores || null;
    leidosEn = ahora();
  }

  // Costo aproximado de una llamada antes de hacerla: la entrada estimada y una respuesta típica.
  function estimarCosto(tokensEntrada) {
    const p = precios();
    return (tokensEntrada * p.entrada + SALIDA_ESPERADA * p.salida) / 1e6;
  }

  // tipo: 'pregunta' | 'analisis'
  async function registrar({ tipo, uso, caracteresEntrada, caracteresSalida, modelo, dia = F.hoyColombia() }) {
    const t = calcular(uso, caracteresEntrada, caracteresSalida);
    const valores = { ...t, llamadas: 1, costo: costoDe(t, precios()) };
    const nombre = modelo || (t.estimadas ? MODELO_SIMULADO : MODELO_SIN_NOMBRE);
    await estado.sumarConsumo(dia, tipo, valores, nombre);
    if (modelo && (await estado.configDe('ultimoModelo')) !== modelo) await estado.fijarConfig('ultimoModelo', modelo);
    return valores;
  }

  async function resumenCostos(hoy) {
    const mes = F.mesDe(hoy);
    const anterior = F.mesAnterior(mes);
    const hace30 = F.sumarDias(hoy, -29);
    const desde = [`${anterior}-01`, hace30].sort()[0];
    const [filas, ultimoModelo] = await Promise.all([estado.consumoFilas(desde, hoy), estado.configDe('ultimoModelo')]);
    const totalMes = totalDe(filas, mes);
    const diasHechos = F.contarOperativos(`${mes}-01`, hoy);
    const diasMes = F.contarOperativos(`${mes}-01`, F.finDeMes(mes));
    const promedio = promedioDePreguntas(filas, mes);
    const ultimos = [];
    for (let i = 6; i >= 0; i--) {
      const dia = F.sumarDias(hoy, -i);
      ultimos.push({ dia, ...totalDe(filas, dia) });
    }
    return {
      moneda: 'USD',
      precios: precios(),
      preciosPredeterminados: preciosPredeterminados(),
      modelo: ultimoModelo || null,
      hoy: totalDe(filas, hoy),
      mes: { mes, ...totalMes },
      mesAnterior: { mes: anterior, ...totalDe(filas, anterior) },
      promedioPorPregunta: promedio.costo,
      tokensPorPregunta: promedio.tokens,
      proyeccionMes: diasHechos > 0 && totalMes.llamadas > 0 ? (totalMes.costo / diasHechos) * diasMes : null,
      ultimos7: ultimos,
      porModelo: consumoPorModelo(filas, hoy, ultimoModelo || null),
    };
  }

  return { cargar, precios, fijarPrecios, estimarCosto, registrar, resumenCostos };
}

module.exports = {
  crearCostos, preciosPredeterminados, calcular, costoDe,
  MODELO_SIMULADO, MODELO_SIN_NOMBRE, MODELO_ANTERIOR,
};
