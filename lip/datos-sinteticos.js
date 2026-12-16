'use strict';

// Datos INVENTADOS para el prototipo. Son deterministas: el mismo asesor en la
// misma fecha siempre tiene las mismas cifras, así las respuestas se pueden
// comparar contra estos datos. Se reemplazará por consultas a Postgres.
const F = require('./fechas');

// habilidad: qué tanto vende. ritmo: cuántas llamadas atiende. integral: vende más CAT D.
const ASESORES = [
  ['valentina', 'Valentina Ríos', 1.35, 0.9, true],
  ['santiago', 'Santiago Mejía', 1.2, 1.0, false],
  ['camila', 'Camila Duarte', 1.1, 0.7, true],
  ['mateo', 'Mateo Salazar', 1.0, 1.0, false],
  ['isabella', 'Isabella Cortés', 0.95, 0.8, false],
  ['samuel', 'Samuel Arango', 0.9, 0.6, false],
  ['daniela', 'Daniela Patiño', 0.85, 1.0, false],
  ['nicolas', 'Nicolás Vargas', 0.8, 0.5, false],
  ['sofia', 'Sofía Londoño', 0.75, 0.9, false],
  ['julian', 'Julián Cárdenas', 0.7, 0.4, false],
  ['paula', 'Paula Quintero', 0.65, 0.8, false],
  ['tomas', 'Tomás Bedoya', 0.6, 0.3, false],
  ['gabriela', 'Gabriela Rojas', 0.55, 0.7, false],
  ['esteban', 'Esteban Murillo', 0.5, 0.2, false],
  ['natalia', 'Natalia Ocampo', 0.45, 0.6, false],
  ['emilio', 'Emilio Restrepo', 0.35, 0.5, false],
// Se reparten en tres grupos (como los de hub) para probar el panel por grupo.
].map(([id, nombre, habilidad, ritmo, integral], i) => ({
  id, nombre, habilidad, ritmo, integral, activo: true, grupo: ['GRUPO 1', 'GRUPO 1', 'GRUPO 3', 'GRUPO 5'][i % 4],
}));

const PROB_AUSENCIA = 0.05;

function semilla(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

function generador(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda, rnd) {
  const limite = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do { k++; p *= rnd(); } while (p > limite);
  return k - 1;
}

const normal = (rnd) => (rnd() + rnd() + rnd() - 1.5) * 2;
// Mismo formato que los datos reales (datos-reales.js): ventas = productos, ordenes = clientes,
// llamadas = total = contestadas, noContestadas = Missed + VM/Missed.
const vacio = () => ({ ventas: 0, ordenes: 0, total: 0, llamadas: 0, noContestadas: 0, leads: 0, metaLeads: 0 });

function registroDelDia(asesor, fecha) {
  if (!F.esOperativo(fecha)) return vacio();
  const rnd = generador(semilla(`${asesor.id}|${fecha}`));
  if (rnd() < PROB_AUSENCIA) return vacio();

  const factorDia = F.diaSemana(fecha) === 6 ? 0.45 : 1;
  const llamadas = Math.max(1, Math.round((38 + 10 * normal(rnd)) * factorDia * (0.85 + 0.3 * asesor.ritmo)));
  const base = asesor.habilidad * factorDia;
  const ordenes = poisson(2.4 * base, rnd);
  let ventas = ordenes;
  for (let i = 0; i < ordenes; i++) if (rnd() < (asesor.integral ? 0.6 : 0.3)) ventas += 1;
  const noContestadas = rnd() < 0.85 ? 0 : poisson(2 + (1 - asesor.ritmo) * 3, rnd);
  const leads = Math.max(ordenes, Math.round(llamadas * (0.28 + 0.06 * normal(rnd))));
  // Meta Leads con su propio generador, para no mover las demás cifras inventadas.
  const metaLeads = poisson(1.5 * factorDia, generador(semilla(`${asesor.id}|${fecha}|meta`)));
  // total = llamadas: desde el 7 dic Lip cuenta solo las contestadas, como Ring Central y Team Sales de hub.
  return { ventas, ordenes, total: llamadas, llamadas, noContestadas, leads, metaLeads };
}

// Cuentas y campañas inventadas (mismo formato que datos-campanas.js).
// Tercer valor: la campaña original de FastGem (campanaFg); la última no está en el cruce de hub ("OTRO").
const CAMPANAS = [
  ['ROYI Fibra', 'ROYI FIBRA GOOGLE', 'Royi Fibra G'], ['ROYI (Meta)', 'ROYI META LEADS', 'Royi Meta'], ['Taekno Mobile', 'TAEKNO MOBILE', 'Taekno Mob'],
  ['Meca Fibra', 'MECA FIBRA', 'Meca Fibra 1'], ['Allitech Mobile', 'ALLITECH MOBILE', 'Allitech WL3'], ['OTRO', 'OTRO', 'Promo Navidad SMS'],
];
const ES_FASTGEM = new Set(['fastgem', 'fastgem_leads']);
const GRUPOS_CAMPANA = ['GRUPO 1', 'GRUPO 3', 'GRUPO 5', 'SIN GRUPO'];
const MEDIAS = { fastgem: [3, 1], fastgem_leads: [9, 2], meta_leads: [5, 0], ring_central: [22, 0] };

function campanasDelDia(fecha) {
  if (!F.esOperativo(fecha)) return [];
  const filas = [];
  for (const [i, [cuenta, campana, campanaFg]] of CAMPANAS.entries()) {
    for (const grupo of GRUPOS_CAMPANA) {
      for (const [fuente, [ma, mb]] of Object.entries(MEDIAS)) {
        if (fuente === 'meta_leads' && !/Meta/.test(cuenta)) continue;
        const rnd = generador(semilla(`${fecha}|${cuenta}|${grupo}|${fuente}`));
        const factor = (1.3 - i * 0.2) * (grupo === 'SIN GRUPO' ? 0.3 : 1);
        const a = poisson(ma * factor, rnd);
        if (!a) continue;
        filas.push({ fecha, fuente, cuenta, campana, campanaFg: ES_FASTGEM.has(fuente) ? campanaFg : '', grupo, a, b: Math.min(a, poisson(mb * factor, rnd)) });
      }
    }
    // Costos (7 dic, noche): Google Ads para las cuentas que no son de Meta, Meta Ads para las de Meta. Sin asesor: SIN GRUPO.
    // Generador propio, para no mover las demás cifras inventadas.
    if (cuenta === 'OTRO') continue;
    const fuente = /Meta/.test(cuenta) ? 'meta_ads' : 'google_ads';
    const rnd = generador(semilla(`${fecha}|${cuenta}|${fuente}`));
    const costo = Math.round((40 + 60 * rnd()) * (1.3 - i * 0.2) * 100) / 100;
    const clics = poisson(30 * (1.3 - i * 0.2), rnd);
    filas.push({ fecha, fuente, cuenta, campana, campanaFg: '', grupo: 'SIN GRUPO', a: costo, b: clics, c: clics * 25, d: poisson(4, rnd) });
  }
  return filas;
}

let cache = { hoy: null, datos: null };

// Genera desde el inicio del mes de hace 3 meses hasta ayer.
function obtenerDatos(hoy) {
  if (cache.hoy === hoy) return cache.datos;
  let mes = F.mesDe(hoy);
  for (let i = 0; i < 3; i++) mes = F.mesAnterior(mes);
  const desde = `${mes}-01`;
  const hasta = F.sumarDias(hoy, -1);

  const porFecha = {};
  const filasCampanas = [];
  for (let f = desde; f <= hasta; f = F.sumarDias(f, 1)) {
    porFecha[f] = {};
    for (const a of ASESORES) porFecha[f][a.id] = registroDelDia(a, f);
    filasCampanas.push(...campanasDelDia(f));
  }
  const datos = {
    fuente: 'sinteticos',
    desde,
    hasta,
    corte: F.operativoAnterior(hoy),
    cargas: null,
    diasSinLlamadas: [],
    // usuarioId = id de hub. Solo Valentina tiene uno: es el "Asesor Uno" (id 4, Grupo 1) de las pruebas,
    // para probar que un asesor ve solo sus datos (lip/datos.js → deAsesor).
    asesores: ASESORES.map(({ id, nombre, grupo, activo }) => ({ id, usuarioId: id === 'valentina' ? 4 : null, nombre, grupo, activo })),
    porFecha,
    campanas: { filas: filasCampanas },
  };
  cache = { hoy, datos };
  return datos;
}

module.exports = { obtenerDatos };
