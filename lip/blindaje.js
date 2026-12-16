'use strict';

// Blindaje de preguntas (P25 del resumen). Decisiones del usuario del 7 dic:
// - Marketing:
//   · Team leaders y demás usuarios (y su Preview User): TODO el marketing bloqueado: campañas, cuentas, anuncios,
//     plataformas, de dónde vienen los leads, inversión y costos. Excepción: los Meta Leads por asesor, grupo o periodo.
//   · Quien ve campañas (súper admin en su propia cuenta y quien tenga Área = Marketing en hub, como Santiago,
//     también en su Preview User): puede preguntar todo el marketing, costos incluidos (7 dic, noche).
//   · Para todos: pedir que Lip escriba anuncios o publicaciones (redacción creativa, no es una consulta de datos).
// - Cómo está construido Lip o hub (instrucciones, consultas, tablas, código, modelo, n8n): solo el súper admin
//   en su propia cuenta (Bryan y Felipe). Para los demás se rechaza aquí.
// Capa 1 (aquí): el servidor rechaza la pregunta antes de llamar a Gemini, sin gastar tokens ni cupo.
// Capa 2: la instrucción de Gemini (gemini.js).
// Capa 3: a quien no ve campañas no se le envían las cifras por campaña ni los costos.

const MENSAJE_MARKETING = 'No puedo responder sobre marketing: campañas, anuncios, pauta, inversión, costos ni de dónde vienen los leads. '
  + 'Puedo ayudarte con las ventas, los leads, las llamadas y los asesores de tu equipo.';
const MENSAJE_REDACCION = 'No puedo redactar anuncios ni publicaciones: solo consulto datos. '
  + 'Puedo ayudarte con las cifras de las campañas, sus costos, ventas, leads y llamadas.';
const MENSAJE_CONSTRUCCION = 'No puedo responder sobre cómo está construido Lip o hub por dentro. '
  + 'Puedo ayudarte con las ventas, los leads, las llamadas y los asesores.';

// Las preguntas se comparan sin tildes, en minúsculas y con espacios simples.
// Se evitan palabras con doble sentido: "meta" sola (es la meta de ventas), "pauta(s)" sola (también es "guía"),
// "anuncio" solo (también es "aviso al equipo") y "cuenta" (también es contar).
const PLATAFORMAS = '(?:meta|facebook|instagram|google|tiktok|youtube|redes sociales|redes)';
const DESTINOS_GASTO = `(?:publicidad|anuncios?|pauta|campanas?|ads|${PLATAFORMAS})`;

// Pedir que Lip escriba anuncios o publicaciones: bloqueado para todos.
const PATRONES_REDACCION = [
  /\b(?:escrib\w*|redact\w*|crea|creame|haz|hazme|disen\w*|arma|armame) (?:un |una |el |la |los |las )?(?:anuncio|copy|post|publicacion|guion)\w* (?:para|de|en) /,
  /\bcopy (?:para|de) (?:un |el )?anuncio/,
];

// Costos: bloqueados para quien no ve campañas.
const PATRONES_COSTOS = [
  // Dinero puesto en marketing.
  /\binversion(?:es)?\b/,
  /\binverti(?:do|mos)\b/,
  /\binvirti(?:o|eron|mos)\b/,
  /\bpresupuesto\b/,
  new RegExp(`\\bgast(?:o|os|amos|aron|ado|a|an) (?:en|de|del|de la|de las|de los) ${DESTINOS_GASTO}\\b`),
  new RegExp(`\\bcuanto (?:se )?(?:gast\\w*|cuesta|costo|cuestan|costaron|pagamos|pago) (?:en |la |el |las |los |de )*${DESTINOS_GASTO}\\b`),
  new RegExp(`\\bpauta (?:publicitaria|digital|(?:de|en) ${PLATAFORMAS}\\b)`),
  /\bpaut(?:ar|amos|ando|aron|ado)\b/,
  // Métricas de costo y de anuncios.
  /\b(?:cpl|cpa|cpc|cpm|ctr|roas|roi)\b/,
  /\bcosto por (?:lead|venta|cliente|adquisicion|clic|click|resultado|llamada)\b/,
  /\bcostos? (?:de|del) (?:la |las |los |el )?(?:campanas?|anuncios?|pauta|publicidad|marketing)\b/,
  /\bretorno (?:de|sobre) (?:la )?inversion\b/,
  /\bclic(?:s|ks?)?\b/,
  /\bimpresiones\b/,
  /\balcance (?:de|del) (?:la |los |el )?(?:anuncios?|pauta|publicacion)/,
];

// Resto del marketing: bloqueado para quien no ve campañas (lista de antes de lip-campanas, más "campaign").
const PATRONES_MARKETING = [
  /\bmarketing\b/,
  /\bmercadeo\b/,
  /\bpublicidad\b/,
  /\bpublicitari[oa]s?\b/,
  /\bcampanas?\b(?! (?:de|para) (?:motivacion|incentivos?|reconocimiento))/,
  /\bcampaigns?\b/,
  /\banuncios\b/,
  new RegExp(`\\banuncio (?:publicitario|(?:de|en) ${PLATAFORMAS}\\b)`),
  /\b(?:google|meta|facebook|instagram|tiktok) ads\b/,
  /\badwords\b/,
  /\bmeta business\b/,
  /\bpixel\b/,
  /\bfacebook\b/,
  /\binstagram\b/,
  /\btiktok\b/,
  /\bbrevo\b/,
  /\bmailchimp\b/,
  /\bemail marketing\b/,
  /\bmailing\b/,
  /\bnewsletter\b/,
  /\bcorreos? masivos?\b/,
  /\bsegmentacion\b/,
  /\bremarketing\b/,
  /\bretargeting\b/,
  /\bseo\b/,
  /\b(?:fuentes?|origen(?:es)?|canal(?:es)?) de (?:los )?leads\b/,
  /\bde donde (?:vienen|llegan|salen|entran) (?:los )?leads\b/,
  /\bleads? (?:por|de cada) (?:campana|anuncio|fuente|canal|plataforma|cuenta)\b/,
  // "Meta Leads" / "leads de Meta" SÍ se permiten (decisión del 7 dic: conteos por asesor, grupo o periodo);
  // las demás plataformas no. Sus cuentas y campañas siguen bloqueadas por los patrones de arriba.
  /\bleads? (?:de|desde|por|en) (?:facebook|instagram|google|tiktok|youtube|redes sociales|redes)\b/,
];

// Cómo está construido Lip o hub: solo el súper admin en su propia cuenta (decisión del usuario, 7 dic, noche).
// Palabras técnicas que no aparecen en una consulta normal de ventas, leads o llamadas.
// Lip o hub, con o sin artículo: "hub", "el sistema", "del sistema", "de la plataforma", "esta app".
const SISTEMA = '(?:(?:el|la|esta|este) )?(?:lip|hub|chat|chatbot|bot|asistente|app|aplicacion|herramienta|sistema|plataforma)';
const PATRONES_CONSTRUCCION = [
  /\b(?:system )?prompts?\b/,
  /\btus (?:instrucciones|reglas|indicaciones)\b/,
  /\binstrucciones (?:del sistema|internas|que te dieron|de gemini)\b/,
  // "¿Cómo estás hecho?" (a Lip) o "¿cómo está construido hub?"; "¿cómo está hecha la conversión?" sí se permite.
  /\bcomo (?:estas|fuiste) (?:construid|hech|programad|disenad|armad|configurad)\w*/,
  new RegExp(`\\bcomo (?:esta|fue) (?:construid|hech|programad|disenad|armad|configurad)\\w* ${SISTEMA}\\b`),
  new RegExp(`\\b(?:construccion|arquitectura|codigo(?: fuente)?|programacion|backend|frontend|servidor(?:es)?|infraestructura) (?:de |del )?${SISTEMA}\\b`),
  /\b(?:arquitectura|backend|frontend|infraestructura)\b/,
  new RegExp(`\\bcomo funciona ${SISTEMA} por dentro\\b`),
  /\b(?:codigo fuente|base de datos|bases de datos|esquema de la base|tablas? de la base|sql|query|queries|endpoints?|api key|webhook|n8n|vertex|easypanel|github|repositorio|variables? de entorno|token)\b/,
  /\bque (?:modelo|ia|inteligencia artificial|llm) (?:usas|eres|utilizas|te impulsa)\b/,
  /\b(?:eres|usas) (?:gemini|chatgpt|gpt|claude)\b/,
  /\bde que (?:tabla|consulta|base)\b/,
];

function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Devuelve { bloqueada: true, patron, mensaje } si la pregunta no se permite; { bloqueada: false } si no.
// campanas: true para quien ve campañas (súper admin en su cuenta y área Marketing): todo el marketing, costos incluidos.
function revisarMarketing(pregunta, { campanas = false } = {}) {
  const texto = normalizar(pregunta);
  const redaccion = PATRONES_REDACCION.find((p) => p.test(texto));
  if (redaccion) return { bloqueada: true, patron: redaccion.source, mensaje: campanas ? MENSAJE_REDACCION : MENSAJE_MARKETING };
  if (campanas) return { bloqueada: false };
  const mk = PATRONES_COSTOS.find((p) => p.test(texto)) || PATRONES_MARKETING.find((p) => p.test(texto));
  if (mk) return { bloqueada: true, patron: mk.source, mensaje: MENSAJE_MARKETING };
  return { bloqueada: false };
}

// Preguntas sobre cómo está construido Lip o hub. permitido: true solo para el súper admin en su propia cuenta.
function revisarConstruccion(pregunta, { permitido = false } = {}) {
  if (permitido) return { bloqueada: false };
  const texto = normalizar(pregunta);
  const p = PATRONES_CONSTRUCCION.find((x) => x.test(texto));
  return p ? { bloqueada: true, patron: p.source, mensaje: MENSAJE_CONSTRUCCION } : { bloqueada: false };
}

module.exports = { revisarMarketing, revisarConstruccion, normalizar, MENSAJE_MARKETING, MENSAJE_REDACCION, MENSAJE_CONSTRUCCION };
