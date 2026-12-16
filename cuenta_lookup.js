// ===== Resolucion de la cuenta de un lead =====
//
// Reemplaza a inferCuenta() hardcoded de sheets.js. En lugar de un if con tres
// prefijos conocidos, consulta el diccionario analisis_marketing.etl_mapeo_cuentas
// -que ya se gestiona desde la UI de ETL-. Asi, al dar de alta una cuenta
// nueva basta con mapearla en el diccionario y los leads futuros quedan
// atribuidos sin tocar codigo.
//
// Diseño: cache en memoria con TTL corto. Un Map<ALIAS_UPPER, cuenta>. Se
// refresca por tiempo o cuando el POST /api/etl/mapping llama a
// invalidateCache(). El fallback hardcoded (prefijos HMM/MHM/NXT/MRF/TMM)
// queda disponible como red de seguridad temporal durante la transicion;
// cuando el diccionario este completo se puede retirar.

const { query } = require('./db');

let _rows = [];
let _lookup = new Map();
let _cacheTs = 0;
const TTL_MS = 5 * 60 * 1000;

async function refreshCache() {
  const r = await query(`
    SELECT cuenta, campana,
           COALESCE(alias_fastgem, '[]'::jsonb) AS alias_fastgem,
           COALESCE(alias_google_ads, '[]'::jsonb) AS alias_google_ads,
           COALESCE(alias_ring_central, '[]'::jsonb) AS alias_ring_central
    FROM analisis_marketing.etl_mapeo_cuentas
  `);
  const map = new Map();
  for (const row of r.rows) {
    const aliases = []
      .concat(Array.isArray(row.alias_google_ads) ? row.alias_google_ads : [])
      .concat(Array.isArray(row.alias_fastgem) ? row.alias_fastgem : []);
    for (const a of aliases) {
      if (typeof a === 'string' && a.trim()) {
        map.set(a.trim().toUpperCase(), row.cuenta);
      }
    }
  }
  _rows = r.rows;
  _lookup = map;
  _cacheTs = Date.now();
}

function invalidateCache() {
  _cacheTs = 0;
}

async function ensureFresh() {
  if (!_cacheTs || (Date.now() - _cacheTs) > TTL_MS) {
    try { await refreshCache(); }
    catch (e) { console.error('[CUENTA_LOOKUP] refresh:', e.message); }
  }
}

// Fallback por prefijo. Red de seguridad para campanas que aun no se han
// mapeado en el diccionario. Mantener hasta que los warnings de "campaign sin
// cuenta" se reduzcan a cero y se retire explicitamente.
function fallbackHardcoded(campaignString) {
  if (!campaignString) return '';
  const str = String(campaignString).toUpperCase();
  if (str.startsWith('HMM') || str.startsWith('MHM')) return 'META HERI WL';
  if (str.startsWith('NXT')) return 'Nexotl (Meta)';
  if (str.startsWith('MRF')) return 'META ROYI';
  if (str.startsWith('TMM')) return 'META TAEKNO WL';
  return '';
}

const _warningsEmitidos = new Set();

async function resolverCuenta(campaign) {
  if (!campaign) return '';
  await ensureFresh();
  const key = String(campaign).trim().toUpperCase();
  const hit = _lookup.get(key);
  if (hit) return hit;
  const fb = fallbackHardcoded(campaign);
  if (fb) return fb;
  // Un warning por campaign distinto, no uno por lead, para no ahogar el log.
  if (!_warningsEmitidos.has(key)) {
    _warningsEmitidos.add(key);
    console.warn(`[CUENTA] campaign sin match en diccionario ni fallback: "${campaign}"`);
  }
  return '';
}

// Variante sincrona para call-sites que no pueden ser async. Nunca pega a la
// base: usa el cache (que puede estar vacio al arrancar; en ese caso solo
// aplica el fallback hardcoded).
function resolverCuentaSync(campaign) {
  if (!campaign) return '';
  const key = String(campaign).trim().toUpperCase();
  const hit = _lookup.get(key);
  if (hit) return hit;
  return fallbackHardcoded(campaign);
}

async function listarCuentas() {
  await ensureFresh();
  const set = new Set();
  for (const row of _rows) {
    if (row.cuenta && String(row.cuenta).trim()) set.add(String(row.cuenta).trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

module.exports = {
  resolverCuenta,
  resolverCuentaSync,
  listarCuentas,
  refreshCache,
  invalidateCache,
  fallbackHardcoded
};
