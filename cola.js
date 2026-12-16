// ===== Definición única de la cola de asignación =====
//
// Este predicado estaba copiado en claim-next, en jobs.js, en el health y en la
// entrega a MGC. Cuatro copias que ya habían empezado a divergir, así que vive
// aquí y todos lo importan.
//
// Desde esta versión el reparto por grupo (Grupo 6 / MGC MASTER) desaparece:
// G6 ya no existe operativamente y MGC nunca llegó a usar la plataforma. En su
// lugar el lead se reparte según la prioridad del asesor que llama a la cola.
//
//   Prioridad 1 → leads sin intento y 1er intento (los que mejor convierten).
//   Prioridad 2 → 2do, 3er y 4to intento.
//
// El congelamiento también se unifica: antes era escalonado (0h / 3h / 6h / 3h),
// ahora son 6 horas en todos los intentos. Un lead que vuelve a la cola tras una
// llamada fallida espera 6 horas antes de volver a aparecer.

// Un lead está disponible para repartirse si no tiene dueño, sigue abierto y
// ha pasado el tiempo de congelamiento desde su última actualización. Los leads
// sin intento están disponibles de inmediato.
const DISPONIBLE = `
  assigned_to IS NULL
  AND COALESCE(estado, 'pendiente') <> 'completado'
  AND (
    numero_intento IS NULL
    OR COALESCE(updated_at, created_at) < NOW() - INTERVAL '6 hours'
  )
`;

// Mapeo intento → prioridad del asesor que lo reclama.
//   P1: NULL (sin intento) y '1er intento'
//   P2: '2do intento', '3er intento' y '4to intento'
const INTENTOS_P1 = `(numero_intento IS NULL OR numero_intento = '1er intento')`;
const INTENTOS_P2 = `numero_intento IN ('2do intento', '3er intento', '4to intento')`;

// Predicado por prioridad del asesor. Se compone con DISPONIBLE para formar la
// consulta final de claim-next y de la auto-asignación.
// Si max_intentos === 3 (ej. grupo de Adriana trabajando solo hasta 3 intentos),
// un asesor puede reclamar leads con NULL, '1er intento' o '2do intento' (que al
// tomarse pasan a '1er intento', '2do intento' y '3er intento' respectivamente).
function wherePorPrioridad(prioridad, regla = null) {
  const maxIntentos = regla && Number(regla.max_intentos) === 3 ? 3 : 4;
  if (maxIntentos === 3) {
    const intentos3 = prioridad === 'Prioridad 2'
      ? `numero_intento = '2do intento'`
      : `(numero_intento IS NULL OR numero_intento IN ('1er intento', '2do intento'))`;
    return `${DISPONIBLE} AND ${intentos3}`;
  }
  const intentos = prioridad === 'Prioridad 2' ? INTENTOS_P2 : INTENTOS_P1;
  return `${DISPONIBLE} AND ${intentos}`;
}

// El orden responde a dos lógicas opuestas, y esa es la parte que costó una
// versión entera entender:
//
//   Leads nuevos (sin intento) → el MÁS RECIENTE primero. Un lead recién
//   llegado convierte mucho mejor que el mismo lead al día siguiente, así que
//   la prioridad es la frescura. Antes iba en FIFO y una represa de leads
//   viejos se servía indefinidamente por delante de lo que entraba hoy.
//
//   Reintentos → el que lleva MÁS TIEMPO sin tocarse primero. Aquí lo que
//   interesa es lo contrario: dejar pasar horas antes de volver a marcar el
//   mismo número, no llamarlo dos veces seguidas.
//
// Se ordena por COALESCE(lead_date, created_at), la fecha real de captura, no
// por created_at: los leads importados entraron a la base mucho después de que
// el cliente dejara sus datos, y con created_at aparecerían como recientísimos.
const ORDEN = `
  ORDER BY
    CASE WHEN numero_intento IS NULL THEN 0 ELSE 1 END ASC,
    CASE WHEN numero_intento IS NULL THEN COALESCE(lead_date, created_at) END DESC NULLS LAST,
    updated_at ASC`;

// Normaliza listas de cuentas o campañas (acepta Array o JSON string).
function normalizarLista(val) {
  let arr = val;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch (_) { arr = arr ? [arr] : []; }
  }
  if (!Array.isArray(arr)) return [];
  const vistos = new Set();
  const res = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (vistos.has(key)) continue;
    vistos.add(key);
    res.push(clean);
  }
  return res;
}

function intersectarRegla(grupoList, userList) {
  if (grupoList.length > 0 && userList.length > 0) {
    const gSet = new Set(grupoList.map(x => x.toUpperCase()));
    const inter = userList.filter(x => gSet.has(x.toUpperCase()));
    return { lista: inter, impossible: inter.length === 0 };
  }
  if (grupoList.length > 0) return { lista: grupoList, impossible: false };
  if (userList.length > 0) return { lista: userList, impossible: false };
  return { lista: [], impossible: false };
}

// Combina la regla del grupo (grupo_reglas_leads) con la asignación individual
// del usuario (usuarios.cuentas_asignadas / campanas_asignadas).
// Si ambos restringen el mismo eje, prevalece la intersección para que un
// ajuste individual nunca rompa una restricción de grupo.
function combinarReglasLeads({
  cuentas_asignadas,
  campanas_asignadas,
  grupo_cuentas,
  grupo_campanas,
  grupo_regla_activa = true,
  grupo_max_intentos = 4,
  max_intentos
} = {}) {
  const uCuentas = normalizarLista(cuentas_asignadas);
  const uCampanas = normalizarLista(campanas_asignadas);
  const gActiva = grupo_regla_activa !== false;
  const gCuentas = gActiva ? normalizarLista(grupo_cuentas) : [];
  const gCampanas = gActiva ? normalizarLista(grupo_campanas) : [];

  const cuentasRes = intersectarRegla(gCuentas, uCuentas);
  const campanasRes = intersectarRegla(gCampanas, uCampanas);
  const rawMax = max_intentos !== undefined ? max_intentos : (gActiva ? grupo_max_intentos : 4);
  const effectiveMaxIntentos = Number(rawMax) === 3 ? 3 : 4;

  return {
    cuentas: cuentasRes.lista,
    campanas: campanasRes.lista,
    max_intentos: effectiveMaxIntentos,
    impossible: cuentasRes.impossible || campanasRes.impossible
  };
}

// Construye cláusula SQL parametrizada (sin WHERE inicial) para filtrar leads
// por cuenta y/o campaña según la regla efectiva.
function construirFiltroRegla(regla, startParamIndex = 1, alias = '') {
  if (!regla) return { sqlClause: '', params: [] };
  if (regla.impossible) return { sqlClause: ' AND FALSE', params: [] };

  const params = [];
  let sqlClause = '';
  let idx = startParamIndex;

  if (Array.isArray(regla.cuentas) && regla.cuentas.length > 0) {
    params.push(regla.cuentas.map(c => c.toUpperCase()));
    sqlClause += ` AND UPPER(TRIM(COALESCE(${alias}cuenta, ''))) = ANY($${idx}::text[])`;
    idx++;
  }
  if (Array.isArray(regla.campanas) && regla.campanas.length > 0) {
    params.push(regla.campanas.map(c => c.toUpperCase()));
    sqlClause += ` AND UPPER(TRIM(COALESCE(${alias}campaign, ''))) = ANY($${idx}::text[])`;
    idx++;
  }
  return { sqlClause, params };
}

// Consultas listas para usar. Reciben la prioridad del asesor que pregunta.
function siguienteParaPrioridad(prioridad) {
  return `SELECT id FROM leads WHERE ${wherePorPrioridad(prioridad)} ${ORDEN} LIMIT 1`;
}

function siguienteParaPrioridadConRegla(prioridad, regla = null) {
  const { sqlClause, params } = construirFiltroRegla(regla, 1, '');
  return {
    sql: `SELECT id FROM leads WHERE ${wherePorPrioridad(prioridad, regla)}${sqlClause} ${ORDEN} LIMIT 1`,
    params
  };
}

function cuentaParaPrioridad(prioridad) {
  return `SELECT COUNT(*)::int AS n FROM leads WHERE ${wherePorPrioridad(prioridad)}`;
}

module.exports = {
  DISPONIBLE,
  INTENTOS_P1,
  INTENTOS_P2,
  wherePorPrioridad,
  ORDEN,
  siguienteParaPrioridad,
  siguienteParaPrioridadConRegla,
  cuentaParaPrioridad,
  normalizarLista,
  combinarReglasLeads,
  construirFiltroRegla
};
