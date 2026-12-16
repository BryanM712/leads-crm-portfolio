const { google } = require('googleapis');
const { query } = require('./db');
const { parsearFechaLead } = require('./fecha-lead');
const { resolverCuenta } = require('./cuenta_lookup');

function getAuthClient() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_KEY) return null;
  try {
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_KEY);
    return new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  } catch (e) {
    console.error('[SHEETS] Error parsing credentials:', e.message);
    return null;
  }
}

// Column mapping - adjust to match actual sheet columns (20 columns total)
const COL_MAP = {
  id: 0,
  created_time: 1,
  ad_id: 2,
  ad_name: 3,
  adset_id: 4,
  adset_name: 5,
  campaign_id: 6,
  campaign_name: 7,
  form_id: 8,
  form_name: 9,
  is_organic: 10,
  platform: 11,
  full_name: 12,
  phone_number: 13,
  email: 14,
  zipcode: 15,
  equipo_nuevo: 16,
  numero_portar: 17,
  id_valido: 18,
  mejor_horario: 19
};

function inferCuenta(campaignString) {
    if (!campaignString) return '';
    const str = campaignString.toUpperCase();
    if (str.startsWith('HMM') || str.startsWith('MHM')) return 'META HERI WL';
    if (str.startsWith('NXT')) return 'Nexotl (Meta)';
    if (str.startsWith('MRF')) return 'META ROYI';
    return '';
  }

async function syncLeadsFromSheets() {
  const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
  const SHEET_NAME = process.env.GOOGLE_SHEET_NAME || 'Registros';

  if (!SHEET_ID) return 0;

  const auth = getAuthClient();
  if (!auth) return 0;

  const sheets = google.sheets({ version: 'v4', auth });
  const range = `${SHEET_NAME}!A2:T10000`; // Columns A to T (20 columns)

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range,
  });

  const rows = response.data.values || [];
  let newCount = 0;

  // Diagnóstico: sin esto, una fila descartada es indistinguible de una fila
  // que no existe, y el sync solo informaba "0 nuevos" sin decir por qué.
  const diag = { leidas: rows.length, insertadas: 0, sin_telefono: 0, ya_existian: 0, errores: 0, sin_id_columna_a: 0, fechas_sin_zona: 0, fechas_ambiguas: 0, fechas_ilegibles: 0 };

  // Un aviso por formato, no uno por fila: un reporte de Meta pegado sin
  // desfase son cientos de filas identicas y ahogarian el log.
  const avisados = new Set();

  // Pre-computar conteo de IDs en la hoja para detectar ad_id o IDs repetidos
  const idCounts = new Map();
  for (const r of rows) {
    const raw = (r && r[COL_MAP.id] ? String(r[COL_MAP.id]).trim() : '');
    if (raw) idCounts.set(raw, (idCounts.get(raw) || 0) + 1);
  }
  const seenIds = new Set();

  for (const [i, row] of rows.entries()) {
    if (!row || !row[COL_MAP.phone_number]) { diag.sin_telefono++; continue; }
    if (!row[COL_MAP.id]) diag.sin_id_columna_a++;
    
    const rawId = (row[COL_MAP.id] ? String(row[COL_MAP.id]).trim() : '');
    const adId = (row[COL_MAP.ad_id] ? String(row[COL_MAP.ad_id]).trim() : '');

    // Robustez contra colisiones: si la columna A viene vacía, es idéntica al ad_id,
    // se repite en múltiples filas de la hoja, o ya fue vista en este lote,
    // usamos la posición de la fila para garantizar unicidad y evitar pérdida de leads.
    let rowId;
    if (!rawId || (adId && rawId === adId) || (idCounts.get(rawId) > 1) || seenIds.has(rawId)) {
      rowId = `row_${i + 2}`;
    } else {
      rowId = rawId;
    }
    seenIds.add(rowId);
    
    // Resolver cuenta via diccionario ETL (con fallback hardcoded por prefijo).
    // Se intenta primero con el campaign_id y despues con el nombre, igual que
    // antes; el cambio es que ahora cualquier alias registrado en
    // etl_mapeo_cuentas resuelve correctamente sin tocar codigo.
    const campId = row[COL_MAP.campaign_id] || '';
    const campName = row[COL_MAP.campaign_name] || '';
    const cuenta = (await resolverCuenta(campId)) || (await resolverCuenta(campName));

    // Build form_responses from extra fields
    const extraFields = {};
    if (row[COL_MAP.equipo_nuevo]) extraFields['Equipo nuevo'] = row[COL_MAP.equipo_nuevo];
    if (row[COL_MAP.numero_portar]) extraFields['Número para portar'] = row[COL_MAP.numero_portar];
    if (row[COL_MAP.id_valido]) extraFields['ID válido'] = row[COL_MAP.id_valido];
    if (row[COL_MAP.mejor_horario]) extraFields['Mejor horario'] = row[COL_MAP.mejor_horario];
    
    const formResponsesStr = Object.keys(extraFields).length > 0 ? JSON.stringify(extraFields) : '';

    const rawDate = row[COL_MAP.created_time] || null;
    let fecha_meta = null;
    let hora_meta = null;
    let hora_agrupada = null;
    let lead_date = null;
    if (rawDate) {
      // Antes esto era new Date(rawDate).toISOString(). Funciona mientras la
      // celda conserve el desfase -n8n manda "...Z" y el reporte de Meta manda
      // "...-05:00"-, pero cuando Sheets reformatea la celda y lo pierde,
      // new Date() la lee como hora del proceso, que en el contenedor es UTC, y
      // el lead se guarda cinco horas antes de lo que fue. Con barras es peor:
      // "10/09/2026" se leia como MM/DD y se iba al 9 de octubre.
      const f = parsearFechaLead(rawDate);
      if (f.iso) {
        lead_date = f.iso;
        fecha_meta = f.iso.split('T')[0];
        hora_meta = f.iso.split('T')[1].substring(0, 8);
        hora_agrupada = hora_meta.substring(0, 2) + ':00';
      }
      if (f.formato === 'sin-desfase-asumido-bogota') diag.fechas_sin_zona++;
      else if (f.formato === 'dd-mm-asumido') diag.fechas_ambiguas++;
      else if (f.formato === 'ilegible' || f.formato === 'interpretado-por-el-motor') diag.fechas_ilegibles++;

      if (f.aviso && !avisados.has(f.formato)) {
        avisados.add(f.formato);
        console.warn(`[SYNC] ${f.aviso}`);
      }
    }

    try {
      const result = await query(`
        INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign, cuenta, platform, form_responses, lead_date, fecha_meta, hora_meta, hora_agrupada)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (sheets_row_id) DO NOTHING
      `, [
        rowId,
        row[COL_MAP.full_name] || '',
        row[COL_MAP.phone_number] || '',
        row[COL_MAP.email] || '',
        row[COL_MAP.zipcode] || '',
        campName,
        cuenta,
        // Canal de origen: la columna PLATFORM ya estaba mapeada pero nunca se
        // llegaba a guardar, por eso el campo salía siempre vacío.
        (row[COL_MAP.platform] || '').trim() || null,
        formResponsesStr,
        lead_date,
        fecha_meta,
        hora_meta,
        hora_agrupada
      ]);
      
      if (result.rowCount > 0) { newCount++; diag.insertadas++; }
      else diag.ya_existian++;
    } catch (err) {
      diag.errores++;
      console.error('[SHEETS SYNC] Error inserting lead:', err.message);
    }
  }

  ultimoDiagnostico = { ...diag, cuando: new Date().toISOString() };
  return newCount;
}

// Último resultado del sync, para poder consultarlo desde el panel
let ultimoDiagnostico = null;
function getUltimoDiagnostico() { return ultimoDiagnostico; }

async function syncLeadUpdateToSheets(lead) {
  // Syncing updates back to sheets is disabled/unsupported for this complex structure
  // as the CRM is the source of truth for processing.
  return;
}

module.exports = { syncLeadsFromSheets, syncLeadUpdateToSheets, getUltimoDiagnostico, inferCuenta };
