'use strict';

// Análisis de las alertas escrito por Gemini, una vez al día y guardado para todos.
// Si Gemini no está conectado, tarda o falla, se usan los textos de plantilla.
// No descuenta preguntas de ningún líder.
// El estado (lip/estado.js) lo entrega routes/lip.js al arrancar.
let estado = null;
const usarEstado = (e) => { estado = e; };
const { preguntarGemini, modoGemini, RAZONAMIENTO, MAX_TOKENS_RESPUESTA } = require('./gemini');

// Lo que espera el primer ingreso del día a que Gemini escriba el análisis. Velocidad (2 dic): por defecto 0,
// o sea, no se espera: la pantalla sale con las plantillas y el análisis se escribe por detrás; se ve en el
// siguiente ingreso o con "Actualizar". Antes eran 12 s. Se puede cambiar con LIP_ANALISIS_ESPERA_MS.
const esperaMaxima = () => Math.max(0, Number(process.env.LIP_ANALISIS_ESPERA_MS) || 0);
const PAUSA_TRAS_FALLO_MS = 10 * 60 * 1000;

let ultimoFallo = 0;

const SYSTEM = [
  'Eres analista comercial de un equipo de ventas por teléfono. Escribe en español, claro y directo, para un líder de equipo.',
  'Recibirás DATOS (cifras de asesores) y ALERTAS del día. Para cada alerta escribe un análisis de 1 o 2 frases (máximo 45 palabras):',
  '- Una causa probable o un patrón que se vea en los DATOS (por ejemplo, comparar con días anteriores, con el promedio del equipo o entre asesores).',
  '- Una acción concreta y breve para el líder.',
  'Usa SOLO cifras que estén en DATOS o en ALERTAS; no inventes ni estimes. Nombra a los asesores cuando ayude.',
  'Responde SOLO con un objeto JSON cuyas claves sean exactamente las "clave" de cada alerta y cuyos valores sean el texto del análisis. Sin texto adicional.',
].join('\n');

function construirPeticion(resumen, contexto) {
  const alertas = resumen.alertas.map((a) => ({
    clave: a.clave,
    tipo: a.tipo === 'riesgo' ? 'riesgo' : 'logro',
    titulo: `${a.cantidad} ${a.titulo}`,
    asesores: a.asesores,
    hechos: a.analisis,
  }));
  return {
    system: SYSTEM,
    prompt: `DATOS (JSON):\n${JSON.stringify(contexto)}\n\nDÍA ANALIZADO: ${resumen.dia}\nALERTAS (JSON):\n${JSON.stringify(alertas)}`,
    generationConfig: { temperature: 0.3, maxOutputTokens: MAX_TOKENS_RESPUESTA, thinkingConfig: RAZONAMIENTO, responseMimeType: 'application/json' },
  };
}

function interpretar(texto, claves) {
  const limpio = String(texto).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const obj = JSON.parse(limpio);
  const textos = {};
  for (const k of claves) {
    if (typeof obj[k] === 'string' && obj[k].trim()) textos[k] = obj[k].trim().slice(0, 600);
  }
  if (!Object.keys(textos).length) throw new Error('Gemini no devolvió análisis válidos');
  return textos;
}

async function generar(resumen, contexto, grupo) {
  const inicio = Date.now();
  const peticion = construirPeticion(resumen, contexto);
  const r = await preguntarGemini({ ...peticion, pregunta: 'análisis de alertas', tipo: 'analisis' });
  const textos = interpretar(r.respuesta, resumen.alertas.map((a) => a.clave));
  const registro = { dia: resumen.dia, generado: new Date().toISOString(), textos };
  await estado.guardarAnalisis(registro, grupo);
  console.log(`[analisis] generado para ${grupo}, ${resumen.dia} (${Object.keys(textos).length} alertas) en ${Date.now() - inicio} ms`);
  return registro;
}

// Un análisis en curso por grupo y día: si dos líderes del mismo grupo entran a la vez, se genera una sola vez.
const enCurso = new Map();
function iniciar(resumen, contexto, grupo) {
  const k = `${grupo}|${resumen.dia}`;
  if (enCurso.has(k)) return enCurso.get(k);
  const promesa = generar(resumen, contexto, grupo)
    .catch((e) => {
      ultimoFallo = Date.now();
      console.error(`[analisis] ${e.message}`);
      return null;
    })
    .finally(() => { enCurso.delete(k); });
  enCurso.set(k, promesa);
  return promesa;
}

const esperar = (ms) => new Promise((r) => { setTimeout(() => r(null), ms).unref?.(); });

// Reemplaza el análisis de cada alerta por el de Gemini cuando existe (uno por grupo y día).
// obtenerContexto se llama solo si hace falta generar.
async function aplicarAnalisis(resumen, obtenerContexto, grupo = 'todos') {
  const conPlantillas = () => {
    resumen.alertas.forEach((a) => { a.analisisFuente = 'reglas'; });
    return { fuente: 'reglas' };
  };
  if (modoGemini() !== 'n8n' || !resumen.alertas.length) return conPlantillas();

  let registro = await estado.analisisDe(resumen.dia, grupo);
  if (!registro && Date.now() - ultimoFallo > PAUSA_TRAS_FALLO_MS) {
    const generando = iniciar(resumen, obtenerContexto(), grupo); // nunca falla: los errores se anotan y da null
    const espera = esperaMaxima();
    if (espera > 0) registro = await Promise.race([generando, esperar(espera)]);
  }
  if (!registro) return { ...conPlantillas(), generando: enCurso.size > 0 };

  for (const a of resumen.alertas) {
    if (registro.textos[a.clave]) {
      a.analisis = registro.textos[a.clave];
      a.analisisFuente = 'gemini';
    } else {
      a.analisisFuente = 'reglas';
    }
  }
  return { fuente: 'gemini', generado: registro.generado };
}

// Estado para el súper admin: cuántos grupos ya tienen el análisis del día.
async function estadoAnalisis(dia, grupos = ['todos']) {
  if (modoGemini() !== 'n8n') return { fuente: 'reglas', motivo: 'Gemini no está conectado' };
  const hechos = (await Promise.all(grupos.map((g) => estado.analisisDe(dia, g)))).filter(Boolean);
  if (hechos.length) {
    const generado = hechos.map((r) => r.generado).sort().pop();
    return { fuente: 'gemini', generado, grupos: `${hechos.length} de ${grupos.length} grupos` };
  }
  if (enCurso.size) return { fuente: 'reglas', motivo: 'Generándose ahora' };
  return { fuente: 'reglas', motivo: 'Se generará con el próximo ingreso de cada grupo' };
}

async function regenerar() {
  await estado.borrarAnalisis();
  ultimoFallo = 0;
}

// Para las pruebas: espera a que terminen los análisis que se están escribiendo por detrás.
const esperarEnCurso = () => Promise.all([...enCurso.values()]);

module.exports = { usarEstado, aplicarAnalisis, estadoAnalisis, regenerar, interpretar, esperarEnCurso };
