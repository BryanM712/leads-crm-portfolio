/**
 * etl_processor.js
 *
 * High-performance, RFC 4180-compliant ETL Processor for Hub Marketing CRM.
 * Supports:
 *  1. Google Ads (analisis_marketing.google_ads)
 *  2. Fastgem Ventas (analisis_marketing.fastgem)
 *  3. RingCentral (analisis_marketing.ring_central)
 *  4. Fastgem Leads (analisis_marketing.leads_fastgem)
 *  5. Meta Ads (analisis_marketing.meta_ads)
 */

const monthMap = {
  'jan': '01', 'feb': '02', 'mar': '03', 'apr': '04', 'may': '05', 'jun': '06',
  'jul': '07', 'aug': '08', 'sep': '09', 'oct': '10', 'nov': '11', 'dec': '12',
  'ene': '01', 'feb': '02', 'mar': '03', 'abr': '04', 'may': '05', 'jun': '06',
  'jul': '07', 'ago': '08', 'sep': '09', 'oct': '10', 'nov': '11', 'dic': '12'
};

function parseDateUniversal(val) {
  if (!val) return null;
  val = String(val).trim();
  if (!val) return null;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
    return val.substring(0, 10);
  }

  // Mon/DD/YY or Mon/DD/YYYY (e.g. Sep/02/24, Sep/02/2024)
  const m1 = val.match(/^([A-Za-z]{3})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m1) {
    const m = monthMap[m1[1].toLowerCase()] || '01';
    const y = m1[3].length === 2 ? `20${m1[3]}` : m1[3];
    return `${y}-${m.padStart(2, '0')}-${m1[2].padStart(2, '0')}`;
  }

  // DD/Mon/YYYY (e.g. 02/Sep/2024)
  const m2 = val.match(/^(\d{1,2})[\/\-]([A-Za-z]{3})[\/\-](\d{2,4})/);
  if (m2) {
    const m = monthMap[m2[2].toLowerCase()] || '01';
    const y = m2[3].length === 2 ? `20${m2[3]}` : m2[3];
    return `${y}-${m.padStart(2, '0')}-${m2[1].padStart(2, '0')}`;
  }

  // MM/DD/YYYY or M/D/YYYY
  const m3 = val.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m3) {
    const p1 = parseInt(m3[1], 10);
    const p2 = parseInt(m3[2], 10);
    const y = m3[3];
    // If first part > 12, it's definitely DD/MM/YYYY
    if (p1 > 12) {
      return `${y}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
    }
    // Default US MM/DD/YYYY
    return `${y}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
  }

  return null;
}

const zlib = require('zlib');

function cleanCellValue(val) {
  if (val === null || val === undefined) return '';
  let v = String(val).replace(/^\uFEFF/, '').trim();
  while (/^=["'][\s\S]*["']$/.test(v)) {
    v = v.slice(2, -1).trim();
  }
  while (/^""[\s\S]*""$/.test(v)) {
    v = v.slice(2, -2).trim();
  }
  if (/^"[\s\S]*"$/.test(v)) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

function excelTimeFractionToHMS(val) {
  if (val === null || val === undefined || val === '') return { hms: '', sec: 0 };
  const s = String(val).trim();
  const hmsMatch = s.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hmsMatch) {
    const hh = parseInt(hmsMatch[1], 10);
    const mm = parseInt(hmsMatch[2], 10);
    const ss = parseInt(hmsMatch[3], 10);
    return {
      hms: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
      sec: hh * 3600 + mm * 60 + ss
    };
  }
  const num = Number(s);
  if (Number.isFinite(num) && num >= 0 && num < 10) {
    const totalSec = Math.round(num * 86400);
    const hh = Math.floor(totalSec / 3600);
    const mm = Math.floor((totalSec % 3600) / 60);
    const ss = totalSec % 60;
    return {
      hms: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
      sec: totalSec
    };
  }
  return { hms: s, sec: cleanInt(s) };
}

function parseXLSXBuffer(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('El archivo .xlsx no tiene un formato ZIP/OpenXML válido');
  const cdCount = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let i = 0; i < cdCount; i++) {
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const lhoff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    const lnlen = buf.readUInt16LE(lhoff + 26);
    const lelen = buf.readUInt16LE(lhoff + 28);
    const dataStart = lhoff + 30 + lnlen + lelen;
    const raw = buf.slice(dataStart, dataStart + csize);
    if (name.endsWith('.xml') || name.endsWith('.rels')) {
      entries[name] = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    }
    p += 46 + nlen + elen + clen;
  }
  const decodeXml = (s) => String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

  const sst = [];
  if (entries['xl/sharedStrings.xml']) {
    const siMatches = entries['xl/sharedStrings.xml'].match(/<si[\s\S]*?<\/si>/g) || [];
    for (const si of siMatches) {
      const ts = [...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join('');
      sst.push(decodeXml(ts));
    }
  }
  const sheetFiles = Object.keys(entries).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
  if (!sheetFiles.length) throw new Error('No se encontraron hojas de cálculo dentro del archivo .xlsx');
  sheetFiles.sort((a, b) => entries[b].length - entries[a].length);
  const xml = entries[sheetFiles[0]];

  const colToIdx = (ref) => {
    const m = /^([A-Z]+)/.exec(ref);
    if (!m) return 0;
    let n = 0;
    for (let i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  };

  const rows = [];
  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(xml)) !== null) {
    const rXml = rm[1];
    const row = [];
    const cellRegex = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRegex.exec(rXml)) !== null) {
      const attrs = cm[1];
      const inner = cm[2] || '';
      const refM = /\br="([A-Z]+\d+)"/.exec(attrs);
      const tM = /\bt="([^"]+)"/.exec(attrs);
      const cIdx = refM ? colToIdx(refM[1]) : row.length;
      const t = tM ? tM[1] : 'n';
      let val = '';
      if (t === 'inlineStr') {
        const tm = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
        val = tm ? decodeXml(tm[1]) : '';
      } else if (t === 's') {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
        val = vm ? (sst[parseInt(vm[1], 10)] || '') : '';
      } else {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
        val = vm ? decodeXml(vm[1]) : '';
      }
      while (row.length <= cIdx) row.push('');
      row[cIdx] = cleanCellValue(val);
    }
    if (row.some(c => c !== '')) rows.push(row);
  }
  return rows;
}

function detectDelimiter(headerLine) {
  if (!headerLine) return ',';
  const tabs = (headerLine.match(/\t/g) || []).length;
  const semis = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > 0) return ';';
  return ',';
}

function parseCSVLine(line, delim = ',') {
  if (!line.includes('"')) {
    return line.split(delim).map(s => cleanCellValue(s));
  }
  const row = [];
  let val = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          val += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        val += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === delim) {
        row.push(cleanCellValue(val));
        val = '';
      } else {
        val += c;
      }
    }
  }
  row.push(cleanCellValue(val));
  return row;
}

function parseCSV(text) {
  if (!text) return [];
  // Strip UTF-8 BOM
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const lines = text.split(/\r?\n/);
  const firstNonEmpty = lines.find(l => l && l.trim().length > 0) || '';
  const delim = detectDelimiter(firstNonEmpty);
  const rows = [];
  let buffer = '';
  let inQuotes = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line && !inQuotes) continue;

    // Count unescaped quotes
    let qCount = 0;
    for (let j = 0; j < line.length; j++) {
      if (line[j] === '"') {
        if (j + 1 < line.length && line[j + 1] === '"') {
          j++;
        } else {
          qCount++;
        }
      }
    }

    if (inQuotes) {
      buffer += '\n' + line;
      if (qCount % 2 !== 0) {
        inQuotes = false;
        rows.push(parseCSVLine(buffer, delim));
        buffer = '';
      }
    } else {
      if (qCount % 2 !== 0) {
        inQuotes = true;
        buffer = line;
      } else {
        rows.push(parseCSVLine(line, delim));
      }
    }
  }

  if (buffer) {
    rows.push(parseCSVLine(buffer, delim));
  }

  return rows;
}

function findColIndex(headers, candidateNames) {
  const normCandidates = candidateNames.map(c => c.toLowerCase().trim());
  for (let i = 0; i < headers.length; i++) {
    const h = (headers[i] || '').toLowerCase().trim();
    if (normCandidates.includes(h)) return i;
  }
  return -1;
}

function findColIndexPriority(headers, candidateNames) {
  const normHeaders = headers.map(h => (h || '').toLowerCase().trim());
  for (const cand of candidateNames) {
    const idx = normHeaders.indexOf(cand.toLowerCase().trim());
    if (idx >= 0) return idx;
  }
  return -1;
}

function cleanNum(val) {
  if (val === null || val === undefined) return 0;
  const s = String(val).replace(/[$,\s]/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function cleanInt(val) {
  if (val === null || val === undefined) return 0;
  const s = String(val).replace(/[^0-9\-]/g, '');
  const n = parseInt(s, 10);
  return isNaN(n) ? 0 : n;
}

/**
 * 1. Process Google Ads CSV
 *    Filas Meta (prefix MHM_/MRF_/TMM_/TCM_/NXT_A_/WAPP ) se descartan aquí;
 *    esas pertenecen a analisis_marketing.meta_ads y entran por processMeta.
 */
const META_CAMPAIGN_PREFIX = /^(MHM_|MRF_|TMM_|TCM_|NXT_A_|WAPP\s)/i;

async function processGoogleAds(rows, pool) {
  if (rows.length < 2) return { totalRows: 0, inserted: 0, updated: 0, dateRange: null, skippedMeta: 0 };

  const headers = rows[0];
  const idxFecha = findColIndex(headers, ['fecha', 'date', 'day']);
  const idxCampana = findColIndex(headers, ['campaña', 'campana', 'campaign', 'campaign name']);
  const idxGrupo = findColIndex(headers, ['grupo de anuncios', 'ad group', 'ad group name']);
  const idxHora = findColIndex(headers, ['hora (bog)', 'hora', 'hora del día', 'hour of day', 'hour']);
  const idxImpr = findColIndex(headers, ['impr.', 'impr', 'impresiones', 'impressions']);
  const idxClics = findColIndex(headers, ['clics', 'clicks']);
  const idxCosto = findColIndex(headers, ['costo', 'cost', 'cost (usd)']);
  const idxCuenta = findColIndex(headers, ['cuenta', 'account', 'customer name']);
  const idxLlamadas = findColIndex(headers, ['llamadas telefónicas', 'llamadas telefonicas', 'phone calls', 'calls']);
  const idxConv = findColIndex(headers, ['conversiones', 'conversions']);

  const validMap = new Map();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';
  let skippedMeta = 0;

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c)) continue;

    const fechaRaw = idxFecha >= 0 ? cols[idxFecha] : cols[0];
    const fecha = parseDateUniversal(fechaRaw);
    if (!fecha) continue;

    const campana = (idxCampana >= 0 ? cols[idxCampana] : cols[1]) || 'General';
    // Las campañas Meta no se guardan en google_ads (van a meta_ads via processMeta)
    if (META_CAMPAIGN_PREFIX.test(campana)) { skippedMeta++; continue; }

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;

    const campana_ad = (idxGrupo >= 0 ? cols[idxGrupo] : '') || campana;
    const cuenta = (idxCuenta >= 0 ? cols[idxCuenta] : '') || 'Desconocida';
    
    let hora = 12;
    if (idxHora >= 0 && cols[idxHora]) {
      const parsedH = cleanInt(cols[idxHora]);
      if (!isNaN(parsedH) && parsedH >= 0 && parsedH <= 23) {
        hora = parsedH;
      }
    }

    const impresiones = idxImpr >= 0 ? cleanInt(cols[idxImpr]) : 0;
    const clics = idxClics >= 0 ? cleanInt(cols[idxClics]) : 0;
    const costo = idxCosto >= 0 ? cleanNum(cols[idxCosto]) : 0;
    const conversiones = idxConv >= 0 ? cleanInt(cols[idxConv]) : 0;
    const llamadas = idxLlamadas >= 0 ? cleanInt(cols[idxLlamadas]) : 0;

    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ''; });
    obj['Llamadas telefónicas'] = String(llamadas);

    // Conflict key deduplication con acumulación
    const key = `${campana}_${fecha}_${hora}`;
    if (validMap.has(key)) {
      const existing = validMap.get(key);
      existing.impresiones += impresiones;
      existing.clics += clics;
      existing.costo += costo;
      existing.conversiones += conversiones;
      existing.llamadas = (existing.llamadas || 0) + llamadas;
      const existingObj = JSON.parse(existing.extra_data);
      existingObj['Impr.'] = String(existing.impresiones);
      existingObj['Clics'] = String(existing.clics);
      existingObj['Costo'] = `$${existing.costo.toFixed(2)}`;
      existingObj['Llamadas telefónicas'] = String(existing.llamadas);
      existing.extra_data = JSON.stringify(existingObj);
    } else {
      validMap.set(key, {
        fecha, hora, campana_ad, impresiones, clics, costo,
        cuenta, campana, conversiones, llamadas,
        extra_data: JSON.stringify(obj)
      });
    }
  }

  const records = Array.from(validMap.values());
  if (records.length === 0) return { totalRows: rows.length - 1, inserted: 0, updated: 0, dateRange: null };

  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  let previousRows = [];

  try {
    await client.query('BEGIN');

    // Safe deletion scoped ONLY to incoming (fecha, campana) pairs so uploading one account's file never wipes another account's campaigns on the same day
    const uniqueDates = Array.from(new Set(records.map(r => r.fecha).filter(Boolean)));
    const uniqueCampaigns = Array.from(new Set(records.map(r => r.campana).filter(Boolean)));
    if (uniqueDates.length > 0 && uniqueCampaigns.length > 0) {
      const prevRes = await client.query(
        'SELECT to_jsonb(t) AS r FROM analisis_marketing.google_ads t WHERE fecha = ANY($1::date[]) AND campana = ANY($2::text[])',
        [uniqueDates, uniqueCampaigns]
      );
      previousRows = prevRes.rows.map(x => x.r);
      updated = previousRows.length;
      await client.query(
        'DELETE FROM analisis_marketing.google_ads WHERE fecha = ANY($1::date[]) AND campana = ANY($2::text[])',
        [uniqueDates, uniqueCampaigns]
      );
    }

    const batchSize = 300;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      const values = [];
      const params = [];
      let p = 1;

      for (const r of batch) {
        values.push(`($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9})`);
        params.push(r.fecha, r.hora, r.campana_ad, r.impresiones, r.clics, r.costo, r.cuenta, r.campana, r.conversiones, r.extra_data);
        p += 10;
      }

      const sql = `
        INSERT INTO analisis_marketing.google_ads 
          (fecha, hora, campana_ad, impresiones, clics, costo, cuenta, campana, conversiones, extra_data)
        VALUES ${values.join(', ')}
        ON CONFLICT (campana, fecha, hora) DO UPDATE SET
          impresiones = EXCLUDED.impresiones,
          clics = EXCLUDED.clics,
          costo = EXCLUDED.costo,
          conversiones = EXCLUDED.conversiones,
          cuenta = EXCLUDED.cuenta,
          campana_ad = EXCLUDED.campana_ad,
          extra_data = EXCLUDED.extra_data
      `;
      const res = await client.query(sql, params);
      inserted += res.rowCount || batch.length;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    totalRows: rows.length - 1,
    processed: records.length,
    inserted,
    updated,
    skippedMeta,
    dateRange: { min: minDate, max: maxDate },
    snapshot: { affectedDates: Array.from(new Set(records.map(r => r.fecha).filter(Boolean))), insertedKeys: [], previousRows }
  };
}

async function loadFastgemCampaignMap(pool) {
  const map = new Map();
  if (!pool) return map;
  try {
    const r = await pool.query(`
      SELECT cuenta, campana, jsonb_array_elements_text(alias_fastgem) AS alias
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_fastgem IS NOT NULL AND jsonb_array_length(alias_fastgem) > 0
    `);
    r.rows.forEach(row => {
      if (row.alias) map.set(String(row.alias).trim().toLowerCase(), { cuenta: row.cuenta, campana: row.campana });
      if (row.campana) map.set(String(row.campana).trim().toLowerCase(), { cuenta: row.cuenta, campana: row.campana });
    });
  } catch (_) {}
  return map;
}

async function loadRingQueueMap(pool) {
  const map = new Map();
  if (!pool) return map;
  try {
    const r = await pool.query(`
      SELECT cuenta, campana, jsonb_array_elements_text(alias_ring_central) AS alias
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_ring_central IS NOT NULL AND jsonb_array_length(alias_ring_central) > 0
    `);
    r.rows.forEach(row => {
      if (row.alias) map.set(String(row.alias).trim().toLowerCase(), { cuenta: row.cuenta, campana: row.campana });
    });
  } catch (_) {}
  return map;
}

/**
 * 2. Process Fastgem Ventas CSV
 */
async function processFastgemVentas(rows, pool) {
  if (rows.length < 2) return { totalRows: 0, inserted: 0, updated: 0, unchanged: 0, dateRange: null };

  const headers = rows[0];
  const idxCustId = findColIndexPriority(headers, ['customer id', 'customer_id', 'id', 'cliente_id', 'acct', 'acct#', 'customer']);
  const idxCustomer = findColIndexPriority(headers, ['customer', 'customer name', 'nombre cliente']);
  const idxBiz = findColIndexPriority(headers, ['biz name', 'business name', 'biz_name']);
  const idxPhone = findColIndexPriority(headers, ['phone_1', 'phone', 'telephone', 'mobile']);
  const idxProduct = findColIndexPriority(headers, ['package', 'producto', 'product']);
  const idxCampana = findColIndexPriority(headers, ['campaign', 'campana', 'campaña']);
  const idxCuenta = findColIndexPriority(headers, ['cuenta', 'account']);
  const idxStatus = findColIndexPriority(headers, ['wo status', 'wo. status', 'status', 'estado', 'person status']);
  const idxRevenue = findColIndexPriority(headers, ['revenue', 'amount', 'total', 'monto']);
  const idxLeadRep = findColIndexPriority(headers, ['lead rep', 'lead_rep']);
  const idxRep = findColIndexPriority(headers, ['rep', 'sales rep', 'asesor']);
  const idxFecha = findColIndexPriority(headers, ['wo sale date', 'install date', 'created date', 'created', 'fecha', 'date']);
  const idxCantProd = findColIndexPriority(headers, ['cant. productos', 'cant_productos', 'cantidad']);
  const idxInstallDate = findColIndexPriority(headers, ['install date', 'installed date']);
  const idxProvider = findColIndexPriority(headers, ['provider', 'proveedor']);

  const fgCampMap = await loadFastgemCampaignMap(pool);
  const validMap = new Map();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c)) continue;

    const cliente_id = cleanCellValue((idxCustId >= 0 ? cols[idxCustId] : '') || cols[0]);
    if (!cliente_id) continue;

    // Detect date
    let fecha = null;
    if (idxFecha >= 0 && cols[idxFecha]) {
      fecha = parseDateUniversal(cols[idxFecha]);
    }
    if (!fecha) {
      for (let c = 0; c < Math.min(cols.length, 35); c++) {
        const testD = parseDateUniversal(cols[c]);
        if (testD && (testD.startsWith('2024') || testD.startsWith('2025') || testD.startsWith('2026'))) {
          fecha = testD;
          break;
        }
      }
    }
    if (!fecha) continue;

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;

    const customer = idxCustomer >= 0 ? cols[idxCustomer] : cols[0] || '';
    const biz_name = idxBiz >= 0 ? cols[idxBiz] : '';
    const phone_1 = idxPhone >= 0 ? cols[idxPhone] : '';
    const producto = idxProduct >= 0 ? cols[idxProduct] : '';
    const campana_cruda = idxCampana >= 0 ? cols[idxCampana] : '';
    const mapped = fgCampMap.get(String(campana_cruda || '').trim().toLowerCase());
    const campana = campana_cruda;
    const rawCuenta = idxCuenta >= 0 ? String(cols[idxCuenta] || '').trim() : '';
    const cuenta = rawCuenta || (mapped ? mapped.cuenta : (String(campana_cruda).toUpperCase() === 'OTHER' ? 'OTRO' : 'Desconocida'));
    const estado = idxStatus >= 0 ? cols[idxStatus] : '';
    const revenue = idxRevenue >= 0 ? cleanNum(cols[idxRevenue]) : 0;
    const instRaw = idxInstallDate >= 0 ? String(cols[idxInstallDate] || '').trim() : '';
    let cantProd = 0;
    if (idxCantProd >= 0) {
      const rawCant = cols[idxCantProd];
      cantProd = (rawCant !== undefined && String(rawCant).trim() !== '') ? cleanInt(rawCant) : 0;
    } else if (instRaw !== '') {
      const prov = idxProvider >= 0 ? String(cols[idxProvider] || '').toUpperCase() : '';
      const pkgMatch = String(producto || '').match(/^([0-9]+)/);
      cantProd = (prov === 'AT&T WIRELESS' && pkgMatch) ? parseInt(pkgMatch[1], 10) : 1;
    }
    const cantidad_cruda = String(Math.max(0, cantProd));

    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ''; });
    obj['ID'] = cliente_id;
    if (estado) obj['WO Status'] = estado;
    if (cuenta && !obj['Cuenta']) obj['Cuenta'] = cuenta;
    if (instRaw) obj['Install Date'] = instRaw;
    obj['Cant. Productos'] = cantidad_cruda;
    if (idxLeadRep >= 0 && cols[idxLeadRep]) obj['Lead Rep'] = cols[idxLeadRep];
    if (idxRep >= 0 && cols[idxRep]) obj['Rep'] = cols[idxRep];

    validMap.set(cliente_id, {
      cliente_id,
      fecha, customer, biz_name, phone_1, producto,
      campana_cruda, campana, cuenta, estado, revenue, cantidad_cruda,
      install_date_norm: parseDateUniversal(instRaw) || '',
      extra_data: JSON.stringify(obj)
    });
  }

  const records = Array.from(validMap.values());
  if (records.length === 0) return { totalRows: rows.length - 1, inserted: 0, updated: 0, unchanged: 0, dateRange: null };

  const client = await pool.connect();
  let affected = 0;
  let previousRows = [];
  let insertedKeys = [];
  let unchangedCount = 0;

  try {
    await client.query('BEGIN');
    const allKeys = records.map(r => r.cliente_id);
    const dbMap = new Map();
    if (allKeys.length > 0) {
      const prevRes = await client.query(
        'SELECT cliente_id, to_jsonb(t) AS r FROM analisis_marketing.fastgem t WHERE cliente_id = ANY($1::text[])',
        [allKeys]
      );
      prevRes.rows.forEach(x => {
        dbMap.set(String(x.cliente_id).trim(), x.r);
      });
    }

    // Filtrar: solo escribir en BD los registros Nuevos y los que realmente cambiaron (estado, Install Date, campaña, paquete)
    const recordsToWrite = [];
    for (const r of records) {
      const existing = dbMap.get(r.cliente_id);
      if (!existing) {
        insertedKeys.push(r.cliente_id);
        recordsToWrite.push(r);
      } else {
        const exExtra = existing.extra_data || {};
        const exStatus = String(existing.estado || exExtra['WO Status'] || exExtra['WO. Status'] || '').trim().toLowerCase();
        const exInst = parseDateUniversal(exExtra['Install Date'] || '') || '';
        const newStatus = String(r.estado || '').trim().toLowerCase();
        const newInst = r.install_date_norm || '';
        if (exStatus !== newStatus || exInst !== newInst || String(existing.campana || '') !== String(r.campana || '') || String(existing.producto || '') !== String(r.producto || '')) {
          previousRows.push(existing);
          if (r.cuenta === 'Desconocida' && existing.cuenta && existing.cuenta !== 'Desconocida') {
            r.cuenta = existing.cuenta;
          }
          recordsToWrite.push(r);
        } else {
          unchangedCount++;
        }
      }
    }

    const batchSize = 300;
    for (let i = 0; i < recordsToWrite.length; i += batchSize) {
      const batch = recordsToWrite.slice(i, i + batchSize);
      const values = [];
      const params = [];
      let p = 1;

      for (const r of batch) {
        values.push(`($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12})`);
        params.push(r.cliente_id, r.fecha, r.customer, r.biz_name, r.phone_1, r.producto, r.campana_cruda, r.campana, r.cuenta, r.estado, r.revenue, r.cantidad_cruda, r.extra_data);
        p += 13;
      }

      const sql = `
        INSERT INTO analisis_marketing.fastgem 
          (cliente_id, fecha, customer, biz_name, phone_1, producto, campana_cruda, campana, cuenta, estado, revenue, cantidad_cruda, extra_data)
        VALUES ${values.join(', ')}
        ON CONFLICT (cliente_id) DO UPDATE SET
          fecha = EXCLUDED.fecha,
          customer = EXCLUDED.customer,
          biz_name = EXCLUDED.biz_name,
          phone_1 = EXCLUDED.phone_1,
          producto = EXCLUDED.producto,
          campana_cruda = EXCLUDED.campana_cruda,
          campana = EXCLUDED.campana,
          cuenta = EXCLUDED.cuenta,
          estado = EXCLUDED.estado,
          revenue = EXCLUDED.revenue,
          cantidad_cruda = EXCLUDED.cantidad_cruda,
          extra_data = EXCLUDED.extra_data
      `;
      const res = await client.query(sql, params);
      affected += res.rowCount || batch.length;
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    totalRows: rows.length - 1,
    processed: records.length,
    inserted: affected,
    newCount: insertedKeys.length,
    updated: previousRows.length,
    unchanged: unchangedCount,
    dateRange: { min: minDate, max: maxDate },
    snapshot: { affectedDates: [], insertedKeys, previousRows }
  };
}

/**
 * 3. Process RingCentral CSV
 */
async function processRingCentral(rows, pool) {
  if (rows.length < 2) return { totalRows: 0, inserted: 0, updated: 0, dateRange: null };

  const headers = rows[0];
  const idxSession = findColIndex(headers, ['session id', 'session_id']);
  const idxFromName = findColIndex(headers, ['from name', 'caller name']);
  const idxFromNum = findColIndex(headers, ['from number', 'from']);
  const idxToName = findColIndex(headers, ['to name', 'callee name']);
  const idxToNum = findColIndex(headers, ['to number', 'to']);
  const idxResult = findColIndex(headers, ['result', 'call result', 'resultado']);
  const idxLength = findColIndex(headers, ['call length', 'length', 'duracion']);
  const idxHandle = findColIndex(headers, ['handle time', 'handle_time']);
  const idxStartTime = findColIndex(headers, ['call start time', 'start time', 'call start']);
  const idxDirection = findColIndex(headers, ['call direction', 'direction', 'direccion']);
  const idxQueue = findColIndex(headers, ['queue', 'cola']);
  const idxFecha = findColIndex(headers, ['fecha', 'date']);
  const idxHora = findColIndex(headers, ['hora', 'time']);
  const idxCuenta = findColIndex(headers, ['cuenta', 'account']);
  const idxRep = findColIndex(headers, ['rep', 'asesor', 'agent']);
  const idxCampana = findColIndex(headers, ['campaña', 'campana', 'campaign']);

  const rcQueueMap = await loadRingQueueMap(pool);
  const validRows = [];
  const uniqueDates = new Set();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c)) continue;

    let fecha = null;
    if (idxFecha >= 0 && cols[idxFecha]) {
      fecha = parseDateUniversal(cols[idxFecha]);
    }
    if (!fecha && idxStartTime >= 0 && cols[idxStartTime]) {
      fecha = parseDateUniversal(cols[idxStartTime]);
    }
    if (!fecha) continue;

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;
    uniqueDates.add(fecha);

    let hora = null;
    let hora24 = '12';
    const rawTimeSrc = (idxHora >= 0 && cols[idxHora]) ? cols[idxHora] : (idxStartTime >= 0 && cols[idxStartTime] ? cols[idxStartTime] : '');
    if (rawTimeSrc) {
      const hm = String(rawTimeSrc).match(/(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)?/i);
      if (hm) {
        let hh = parseInt(hm[1], 10);
        const ampm = (hm[4] || '').toUpperCase();
        if (ampm === 'PM' && hh < 12) hh += 12;
        if (ampm === 'AM' && hh === 12) hh = 0;
        hora24 = String(hh).padStart(2, '0');
        hora = `${hora24}:${hm[2]}:${hm[3]}`;
      } else if (/^\d{1,2}$/.test(String(rawTimeSrc).trim())) {
        hora24 = String(parseInt(rawTimeSrc, 10)).padStart(2, '0');
        hora = `${hora24}:00:00`;
      }
    }

    const queueVal = idxQueue >= 0 ? String(cols[idxQueue] || '').trim() : '';
    const mappedQ = rcQueueMap.get(queueVal.toLowerCase());
    const rawCuenta = idxCuenta >= 0 ? String(cols[idxCuenta] || '').trim() : '';
    const rawCamp = idxCampana >= 0 ? String(cols[idxCampana] || '').trim() : '';
    const cuenta = rawCuenta || (mappedQ ? mappedQ.cuenta : (queueVal ? 'OTRO' : 'Desconocida'));
    const campana_cruda = rawCamp || (mappedQ ? mappedQ.campana : (queueVal || ''));
    const resultado = (idxResult >= 0 ? cols[idxResult] : '') || '';
    const lenParsed = idxLength >= 0 ? excelTimeFractionToHMS(cols[idxLength]) : { hms: '00:00:00', sec: 0 };
    const hdlParsed = idxHandle >= 0 ? excelTimeFractionToHMS(cols[idxHandle]) : { hms: '', sec: 0 };
    const duracion_texto = lenParsed.hms || '00:00:00';
    const llamadas_realizadas = 1;
    const asesor = (idxRep >= 0 ? cols[idxRep] : '') || (idxToName >= 0 ? cols[idxToName] : '') || 'Desconocido';
    const nombre = idxToName >= 0 ? cols[idxToName] : '';
    const desde_numero = idxFromNum >= 0 ? cols[idxFromNum] : '';
    const para_numero = idxToNum >= 0 ? cols[idxToNum] : '';
    const direccion = idxDirection >= 0 ? cols[idxDirection] : '';

    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ''; });
    if (lenParsed.hms) obj['Call Length'] = lenParsed.hms;
    if (hdlParsed.hms) obj['Handle Time'] = hdlParsed.hms;
    if (!obj['Duración (S)']) obj['Duración (S)'] = String(hdlParsed.sec || lenParsed.sec || 0);
    if (!obj['Hora']) obj['Hora'] = hora24;
    if (cuenta && !obj['Cuenta']) obj['Cuenta'] = cuenta;
    if (campana_cruda && !obj['Campaña']) obj['Campaña'] = campana_cruda;
    if (!obj['Rep'] && asesor) obj['Rep'] = asesor;

    const duracion_seg = cleanInt(obj['Duración (S)']) || hdlParsed.sec || lenParsed.sec || 0;
    const queue_name = queueVal || campana_cruda || 'Sin queue';

    validRows.push({
      fecha, hora, cuenta, campana_cruda, resultado, duracion_texto, llamadas_realizadas,
      asesor, nombre, desde_numero, para_numero, direccion,
      queue_name, duracion_seg,
      extra_data: JSON.stringify(obj)
    });
  }

  if (validRows.length === 0) return { totalRows: rows.length - 1, inserted: 0, updated: 0, dateRange: null };

  const client = await pool.connect();
  let inserted = 0;
  let previousRows = [];

  try {
    await client.query('BEGIN');

    // Safe deletion: delete only rows in incoming dates
    const dateArray = Array.from(uniqueDates);
    if (dateArray.length > 0) {
      const prevRes = await client.query(
        'SELECT to_jsonb(t) AS r FROM analisis_marketing.ring_central t WHERE fecha = ANY($1::date[])',
        [dateArray]
      );
      previousRows = prevRes.rows.map(x => x.r);
      await client.query(
        'DELETE FROM analisis_marketing.ring_central WHERE fecha = ANY($1::date[])',
        [dateArray]
      );
    }

    const batchSize = 350;
    for (let i = 0; i < validRows.length; i += batchSize) {
      const batch = validRows.slice(i, i + batchSize);
      const values = [];
      const params = [];
      let p = 1;

      for (const r of batch) {
        values.push(`($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, $${p+14})`);
        params.push(r.fecha, r.hora, r.cuenta, r.campana_cruda, r.resultado, r.duracion_texto, r.llamadas_realizadas, r.asesor, r.nombre, r.desde_numero, r.para_numero, r.direccion, r.queue_name, r.duracion_seg, r.extra_data);
        p += 15;
      }

      const sql = `
        INSERT INTO analisis_marketing.ring_central 
          (fecha, hora, cuenta, campana_cruda, resultado, duracion_texto, llamadas_realizadas, asesor, nombre, desde_numero, para_numero, direccion, queue_name, duracion_seg, extra_data)
        VALUES ${values.join(', ')}
      `;
      const res = await client.query(sql, params);
      inserted += res.rowCount || batch.length;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    totalRows: rows.length - 1,
    processed: validRows.length,
    inserted,
    updated: previousRows.length,
    dateRange: { min: minDate, max: maxDate },
    snapshot: { affectedDates: Array.from(uniqueDates), insertedKeys: [], previousRows }
  };
}

function normalizePhoneDigits(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.length >= 7 ? d : '';
}

function buildLeadTouchpoint(rec, cuentaMap) {
  const camp = String(rec.campaign || '').trim();
  let cuenta = '';
  if (camp && cuentaMap && cuentaMap.has(camp.toLowerCase())) {
    const m = cuentaMap.get(camp.toLowerCase());
    cuenta = (m && typeof m === 'object') ? (m.cuenta || '') : String(m || '');
  }
  const ex = rec.extra_obj || {};
  const city = String(ex['City'] || '').trim();
  const st = String(ex['State'] || ex['State_'] || '').trim();
  const zip = String(ex['Zip'] || '').trim();
  const ubicacion = [city, st, zip].filter(Boolean).join(', ');
  return {
    lead_id: String(rec.lead_id || ex['ID'] || '').trim(),
    fecha: String(rec.created_date || '').slice(0, 10),
    cuenta: cuenta || 'Sin cuenta',
    campana: camp,
    estado: String(rec.status || ex['Workflow Status'] || '').trim(),
    rep: String(rec.rep || ex['Rep'] || ex['Assigned To'] || '').trim(),
    lead_rep: String(ex['Lead Rep'] || '').trim(),
    ubicacion: ubicacion || '-',
    categoria_llamada: String(ex['Tipo de llamada/ Type of call'] || ex['Channel'] || '').trim(),
    proveedor_solicitado: String(ex['Proveedor solicitado/Keyword'] || ex['Proveedor Disponible/Available Provider'] || ex['Provider'] || '').trim(),
    converted: String(ex['Converted'] || '').trim()
  };
}

function mergeLeadTouchpointHistory(existingExtra, oldDbRow, newRec, cuentaMap) {
  const baseExtra = (existingExtra && typeof existingExtra === 'object') ? { ...existingExtra } : {};
  const history = Array.isArray(baseExtra.historial_interacciones) ? baseExtra.historial_interacciones.slice() : [];

  // Ensure the previous DB row is represented in history before merging the new one
  if (oldDbRow) {
    const oldEx = (oldDbRow.extra_data && typeof oldDbRow.extra_data === 'object') ? oldDbRow.extra_data : {};
    const oldLid = String(oldEx['ID'] || '').replace(/^="|"$|^"|"$|=/g, '').trim();
    const oldTp = buildLeadTouchpoint({
      lead_id: oldLid,
      created_date: String(oldDbRow.created_date || '').slice(0, 10),
      campaign: oldDbRow.campaign || oldEx['Campaign'] || '',
      status: oldDbRow.status || oldEx['Workflow Status'] || '',
      rep: oldDbRow.rep || oldEx['Rep'] || '',
      extra_obj: oldEx
    }, cuentaMap);
    const oldIdx = history.findIndex(h => (oldTp.lead_id && h.lead_id === oldTp.lead_id) || (h.fecha === oldTp.fecha && h.campana === oldTp.campana));
    if (oldIdx >= 0) history[oldIdx] = { ...history[oldIdx], ...oldTp };
    else if (oldTp.lead_id || oldTp.fecha) history.push(oldTp);
  }

  // Add or update the new touchpoint
  const newTp = buildLeadTouchpoint(newRec, cuentaMap);
  const newIdx = history.findIndex(h => (newTp.lead_id && h.lead_id === newTp.lead_id) || (h.fecha === newTp.fecha && h.campana === newTp.campana && !newTp.lead_id));
  if (newIdx >= 0) history[newIdx] = { ...history[newIdx], ...newTp };
  else history.push(newTp);

  history.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) || String(a.lead_id || '').localeCompare(String(b.lead_id || '')));

  // Smart Merge: preserve non-empty fields from baseExtra when new extra_obj is empty
  const mergedExtra = { ...baseExtra };
  const newEx = newRec.extra_obj || {};
  for (const [k, v] of Object.entries(newEx)) {
    const cleanV = String(v ?? '').trim();
    if (cleanV !== '' || !(k in mergedExtra)) {
      mergedExtra[k] = cleanV;
    }
  }
  if (newRec.lead_id) mergedExtra['ID'] = newRec.lead_id;
  mergedExtra.historial_interacciones = history;
  mergedExtra.total_interacciones = history.length;
  mergedExtra.campanas_impactadas = Array.from(new Set(history.map(h => h.campana).filter(Boolean)));
  mergedExtra.cuentas_impactadas = Array.from(new Set(history.map(h => h.cuenta).filter(c => c && c !== 'Sin cuenta')));
  return mergedExtra;
}

/**
 * 4. Process Fastgem Leads CSV (Perfil Único por Cliente/Teléfono con Fusión Inteligente + Historial de Interacciones)
 */
async function processFastgemLeads(rows, pool) {
  if (rows.length < 2) return { totalRows: 0, inserted: 0, updated: 0, unchanged: 0, dateRange: null };

  const fgCampMap = await loadFastgemCampaignMap(pool);
  const headers = rows[0].map(h => cleanCellValue(h));
  const idxId = findColIndexPriority(headers, ['id', 'lead id', 'lead_id']);
  const idxLastName = findColIndex(headers, ['last name', 'last_name', 'apellido']);
  const idxFirstName = findColIndex(headers, ['first name', 'first_name', 'nombre']);
  const idxMobile = findColIndex(headers, ['mobile phone', 'mobile', 'phone', 'telefono']);
  const idxEmail = findColIndex(headers, ['email', 'correo']);
  const idxStatus = findColIndex(headers, ['workflow status', 'status', 'estado']);
  const idxCampaign = findColIndex(headers, ['campaign', 'campana', 'campaña']);
  const idxRep = findColIndexPriority(headers, ['rep', 'assigned to', 'asesor']);
  const idxCreatedDate = findColIndexPriority(headers, ['created date', 'created_date', 'created', 'fecha']);

  // Group incoming rows by client key (clean phone number if available, else lead_id)
  const clientMap = new Map();
  const uniqueDates = new Set();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c)) continue;

    let fecha = null;
    if (idxCreatedDate >= 0 && cols[idxCreatedDate]) {
      fecha = parseDateUniversal(cleanCellValue(cols[idxCreatedDate]));
    }
    if (!fecha) continue;

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;
    uniqueDates.add(fecha);

    const lead_id = cleanCellValue(idxId >= 0 ? cols[idxId] : '') || '';
    const first_name = cleanCellValue(idxFirstName >= 0 ? cols[idxFirstName] : '');
    const last_name = cleanCellValue(idxLastName >= 0 ? cols[idxLastName] : '');
    const raw_phone = cleanCellValue(idxMobile >= 0 ? cols[idxMobile] : '');
    const phone_clean = normalizePhoneDigits(raw_phone);
    const mobile_phone = phone_clean || raw_phone;
    const email = cleanCellValue(idxEmail >= 0 ? cols[idxEmail] : '');
    const status = cleanCellValue(idxStatus >= 0 ? cols[idxStatus] : '');
    const campaign = cleanCellValue(idxCampaign >= 0 ? cols[idxCampaign] : '');
    const rep = cleanCellValue(idxRep >= 0 ? cols[idxRep] : '');
    const created_date = fecha;

    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cleanCellValue(cols[idx] || ''); });
    if (lead_id) obj['ID'] = lead_id;
    if (mobile_phone) obj['Mobile Phone'] = mobile_phone;

    const clientKey = phone_clean ? `PHONE:${phone_clean}` : (lead_id ? `ID:${lead_id}` : `ROW:${fecha}|${first_name}|${last_name}`);
    const rec = {
      clientKey,
      phone_clean,
      lead_id,
      first_name, last_name, mobile_phone, email, status, campaign, rep, created_date,
      extra_obj: obj
    };

    if (!clientMap.has(clientKey)) {
      const mergedExtra = mergeLeadTouchpointHistory(null, null, rec, fgCampMap);
      rec.extra_obj = mergedExtra;
      rec.extra_data = JSON.stringify(mergedExtra);
      clientMap.set(clientKey, rec);
    } else {
      // Same client/phone appeared multiple times in the SAME uploaded file (e.g. advisor created 2 leads for same phone)
      const prev = clientMap.get(clientKey);
      const isNewer = (rec.created_date > prev.created_date) || (rec.created_date === prev.created_date && Number(rec.lead_id || 0) >= Number(prev.lead_id || 0));
      const primary = isNewer ? rec : prev;
      const secondary = isNewer ? prev : rec;
      const mergedExtra = mergeLeadTouchpointHistory(prev.extra_obj, null, rec, fgCampMap);
      const combined = {
        ...primary,
        first_name: primary.first_name || secondary.first_name,
        last_name: primary.last_name || secondary.last_name,
        email: primary.email || secondary.email,
        status: primary.status || secondary.status,
        campaign: primary.campaign || secondary.campaign,
        rep: primary.rep || secondary.rep,
        extra_obj: mergedExtra,
        extra_data: JSON.stringify(mergedExtra)
      };
      clientMap.set(clientKey, combined);
    }
  }

  const validRows = Array.from(clientMap.values());
  if (validRows.length === 0) return { totalRows: rows.length - 1, inserted: 0, updated: 0, unchanged: 0, dateRange: null };

  const client = await pool.connect();
  let inserted = 0;
  let updatedCount = 0;
  let unchangedCount = 0;
  let previousRows = [];
  let insertedKeys = [];

  try {
    await client.query('BEGIN');

    const incomingPhones = validRows.map(r => r.phone_clean).filter(Boolean);
    const incomingIds = validRows.map(r => r.lead_id).filter(Boolean);

    const existingByClientKey = new Map();
    if (incomingPhones.length > 0 || incomingIds.length > 0) {
      const prevRes = await client.query(
        `SELECT t.id,
                regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') AS raw_digits,
                regexp_replace(COALESCE(t.extra_data->>'ID', ''), '^="|"$', '', 'g') AS clean_lid,
                to_jsonb(t) AS r
         FROM analisis_marketing.leads_fastgem t
         WHERE (
           CASE
             WHEN LENGTH(regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g')) = 11
                  AND regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') LIKE '1%'
             THEN SUBSTRING(regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') FROM 2)
             ELSE regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g')
           END = ANY($1::text[])
         ) OR (
           regexp_replace(COALESCE(t.extra_data->>'ID', ''), '^="|"$', '', 'g') = ANY($2::text[])
         )
         ORDER BY t.created_date DESC NULLS LAST, t.id DESC`,
        [incomingPhones, incomingIds]
      );

      for (const row of prevRes.rows) {
        const ph = normalizePhoneDigits(row.raw_digits);
        const lid = String(row.clean_lid || '').trim();
        const kPhone = ph ? `PHONE:${ph}` : null;
        const kId = lid ? `ID:${lid}` : null;
        const matchKey = (kPhone && clientMap.has(kPhone)) ? kPhone : ((kId && clientMap.has(kId)) ? kId : (kPhone || kId));
        if (!matchKey) continue;
        if (!existingByClientKey.has(matchKey)) {
          existingByClientKey.set(matchKey, { primaryRow: row.r, allDbIds: [row.id], allRows: [row.r] });
        } else {
          const entry = existingByClientKey.get(matchKey);
          if (!entry.allDbIds.includes(row.id)) {
            entry.allDbIds.push(row.id);
            entry.allRows.push(row.r);
          }
        }
      }
    }

    const toInsert = [];
    const idsToDeleteBeforeReplace = [];

    for (const r of validRows) {
      const ck = r.clientKey;
      const fallbackIdKey = r.lead_id ? `ID:${r.lead_id}` : null;
      const ex = existingByClientKey.get(ck) || (fallbackIdKey ? existingByClientKey.get(fallbackIdKey) : null);

      if (ex) {
        const oldR = ex.primaryRow;
        const oldEx = (oldR.extra_data && typeof oldR.extra_data === 'object') ? oldR.extra_data : {};
        const oldLid = String(oldEx['ID'] || '').replace(/^="|"$|^"|"$|=/g, '').trim();
        const oldRep = String(oldR.rep || oldEx['Rep'] || '').trim();
        const oldCity = String(oldEx['City'] || '').trim();
        const oldState = String(oldEx['State'] || '').trim();
        const newCity = String(r.extra_obj?.['City'] || '').trim();
        const newState = String(r.extra_obj?.['State'] || '').trim();

        const hasDuplicateCopies = ex.allDbIds.length > 1;
        const hasMultipleInFile = (r.extra_obj?.total_interacciones || 1) > 1;
        const hasDiff = (
          hasDuplicateCopies ||
          hasMultipleInFile ||
          oldLid !== String(r.lead_id || '').trim() ||
          String(oldR.status || '').trim() !== String(r.status || '').trim() ||
          String(oldR.campaign || '').trim() !== String(r.campaign || '').trim() ||
          oldRep !== String(r.rep || '').trim() ||
          (newCity && newCity !== oldCity) ||
          (newState && newState !== oldState)
        );

        if (hasDiff) {
          // Merge all existing DB rows' history into this client's unified record
          let mergedExtra = oldEx;
          for (let idx = ex.allRows.length - 1; idx >= 0; idx--) {
            const dbRowItem = ex.allRows[idx];
            mergedExtra = mergeLeadTouchpointHistory(mergedExtra, dbRowItem, r, fgCampMap);
          }
          // Also preserve any touchpoints already collected from same-file duplicates
          if (Array.isArray(r.extra_obj?.historial_interacciones)) {
            for (const tp of r.extra_obj.historial_interacciones) {
              if (!mergedExtra.historial_interacciones.some(h => h.lead_id === tp.lead_id && h.fecha === tp.fecha)) {
                mergedExtra.historial_interacciones.push(tp);
              }
            }
            mergedExtra.historial_interacciones.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
            mergedExtra.total_interacciones = mergedExtra.historial_interacciones.length;
            mergedExtra.campanas_impactadas = Array.from(new Set(mergedExtra.historial_interacciones.map(h => h.campana).filter(Boolean)));
            mergedExtra.cuentas_impactadas = Array.from(new Set(mergedExtra.historial_interacciones.map(h => h.cuenta).filter(c => c && c !== 'Sin cuenta')));
          }

          const oldDateStr = String(oldR.created_date || '').slice(0, 10);
          const isIncomingNewerOrEqual = String(r.created_date || '') >= oldDateStr;
          const finalRow = {
            first_name: (isIncomingNewerOrEqual ? r.first_name : oldR.first_name) || r.first_name || oldR.first_name || '',
            last_name: (isIncomingNewerOrEqual ? r.last_name : oldR.last_name) || r.last_name || oldR.last_name || '',
            mobile_phone: r.mobile_phone || oldR.mobile_phone || '',
            email: r.email || oldR.email || '',
            status: (isIncomingNewerOrEqual ? r.status : oldR.status) || r.status || oldR.status || '',
            campaign: (isIncomingNewerOrEqual ? r.campaign : oldR.campaign) || r.campaign || oldR.campaign || '',
            rep: (isIncomingNewerOrEqual ? r.rep : oldRep) || r.rep || oldRep || '',
            created_date: isIncomingNewerOrEqual ? r.created_date : (oldDateStr || r.created_date),
            extra_data: JSON.stringify(mergedExtra)
          };

          updatedCount++;
          previousRows.push(...ex.allRows);
          idsToDeleteBeforeReplace.push(...ex.allDbIds);
          toInsert.push(finalRow);
        } else {
          unchangedCount++;
        }
      } else {
        if (r.lead_id) insertedKeys.push(r.lead_id);
        toInsert.push(r);
      }
    }

    if (idsToDeleteBeforeReplace.length > 0) {
      await client.query('DELETE FROM analisis_marketing.leads_fastgem WHERE id = ANY($1::int[])', [idsToDeleteBeforeReplace]);
    }

    const batchSize = 350;
    for (let i = 0; i < toInsert.length; i += batchSize) {
      const batch = toInsert.slice(i, i + batchSize);
      const values = [];
      const params = [];
      let p = 1;

      for (const r of batch) {
        values.push(`($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8})`);
        params.push(r.first_name, r.last_name, r.mobile_phone, r.email, r.status, r.campaign, r.rep, r.created_date, r.extra_data);
        p += 9;
      }

      const sql = `
        INSERT INTO analisis_marketing.leads_fastgem 
          (first_name, last_name, mobile_phone, email, status, campaign, rep, created_date, extra_data)
        VALUES ${values.join(', ')}
      `;
      const res = await client.query(sql, params);
      inserted += res.rowCount || batch.length;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    totalRows: rows.length - 1,
    processed: validRows.length,
    inserted,
    newCount: insertedKeys.length,
    updated: updatedCount,
    unchanged: unchangedCount,
    dateRange: { min: minDate, max: maxDate },
    snapshot: { affectedDates: Array.from(uniqueDates), insertedKeys, previousRows }
  };
}

/**
 * Pre-flight Analysis, Validation, Cleaning & Summary (no DB writes)
 */
const PLATFORM_SCHEMAS = {
  google_ads: {
    label: 'Google Ads',
    fields: [
      { key: 'fecha', label: 'Fecha', required: true, aliases: ['fecha', 'date', 'day', 'día', 'dia'] },
      { key: 'campana', label: 'Campaña', required: true, aliases: ['campaña', 'campana', 'campaign', 'campaign name', 'nombre de la campaña', 'nombre de la campana'] },
      { key: 'grupo', label: 'Grupo de anuncios', required: false, aliases: ['grupo de anuncios', 'ad group', 'ad group name'] },
      { key: 'hora', label: 'Hora', required: false, aliases: ['hora (bog)', 'hora', 'hora del día', 'hour of day', 'hour'] },
      { key: 'impresiones', label: 'Impresiones', required: false, aliases: ['impr.', 'impr', 'impresiones', 'impressions'] },
      { key: 'clics', label: 'Clics', required: false, aliases: ['clics', 'clicks', 'clics en el enlace'] },
      { key: 'costo', label: 'Costo', required: false, aliases: ['costo', 'cost', 'cost (usd)', 'importe gastado (usd)', 'monto gastado (usd)', 'monto gastado'] },
      { key: 'cuenta', label: 'Cuenta', required: false, aliases: ['cuenta', 'account', 'customer name'] },
      { key: 'llamadas', label: 'Llamadas telefónicas', required: false, aliases: ['llamadas telefónicas', 'llamadas telefonicas', 'phone calls', 'calls'] },
      { key: 'conversiones', label: 'Conversiones', required: false, aliases: ['conversiones', 'conversions'] }
    ]
  },
  fastgem: {
    label: 'Fastgem Ventas',
    fields: [
      { key: 'cliente_id', label: 'ID Cliente', required: true, aliases: ['customer id', 'customer_id', 'id', 'cliente_id', 'acct', 'acct#', 'customer'] },
      { key: 'fecha', label: 'WO Sale Date / Fecha', required: true, aliases: ['wo sale date', 'install date', 'created date', 'created', 'fecha', 'date'] },
      { key: 'customer', label: 'Cliente', required: false, aliases: ['customer', 'customer name', 'nombre cliente'] },
      { key: 'biz_name', label: 'Negocio', required: false, aliases: ['biz name', 'business name', 'biz_name'] },
      { key: 'phone', label: 'Teléfono', required: false, aliases: ['phone_1', 'phone', 'telephone', 'mobile'] },
      { key: 'producto', label: 'Paquete / Producto', required: false, aliases: ['package', 'producto', 'product'] },
      { key: 'campana', label: 'Campaña', required: false, aliases: ['campaign', 'campana', 'campaña'] },
      { key: 'cuenta', label: 'Cuenta', required: false, aliases: ['cuenta', 'account'] },
      { key: 'estado', label: 'WO Status', required: false, aliases: ['wo status', 'wo. status', 'status', 'estado', 'person status'] },
      { key: 'revenue', label: 'Revenue', required: false, aliases: ['revenue', 'amount', 'total', 'monto'] },
      { key: 'cant_prod', label: 'Cant. Productos', required: false, aliases: ['cant. productos', 'cant_productos', 'cantidad'] },
      { key: 'install_date', label: 'Install Date', required: false, aliases: ['install date', 'installed date'] },
      { key: 'provider', label: 'Provider', required: false, aliases: ['provider', 'proveedor'] },
      { key: 'lead_rep', label: 'Lead Rep', required: false, aliases: ['lead rep', 'lead_rep'] },
      { key: 'rep', label: 'Rep', required: false, aliases: ['rep', 'sales rep', 'asesor'] }
    ]
  },
  ringcentral: {
    label: 'RingCentral',
    fields: [
      { key: 'session_id', label: 'Session ID', required: true, aliases: ['session id', 'session_id', 'id', 'call id'] },
      { key: 'fecha', label: 'Fecha / Call Start Time', required: true, aliases: ['fecha', 'call start time', 'date', 'start time'] },
      { key: 'queue', label: 'Queue / Campaña', required: false, aliases: ['queue', 'campaña', 'campana'] },
      { key: 'cuenta', label: 'Cuenta', required: false, aliases: ['cuenta', 'account'] },
      { key: 'result', label: 'Result', required: false, aliases: ['result', 'resultado', 'status'] },
      { key: 'rep', label: 'Rep / To Name', required: false, aliases: ['rep', 'to name', 'agente', 'agent'] },
      { key: 'duracion', label: 'Duración', required: false, aliases: ['handle time', 'call length', 'duration', 'duración (s)'] }
    ]
  },
  leads_fastgem: {
    label: 'Fastgem Leads',
    fields: [
      { key: 'lead_id', label: 'Lead ID', required: true, aliases: ['id', 'lead id', 'lead_id', 'cliente_id'] },
      { key: 'fecha', label: 'Fecha Creación', required: true, aliases: ['created date', 'created', 'fecha', 'date'] },
      { key: 'campaign', label: 'Campaña', required: false, aliases: ['campaign', 'campana', 'campaña'] },
      { key: 'status', label: 'Estado', required: false, aliases: ['workflow status', 'status', 'estado', 'lead status'] },
      { key: 'rep', label: 'Rep', required: false, aliases: ['rep', 'assigned to', 'sales rep', 'asesor'] },
      { key: 'lead_rep', label: 'Lead Rep', required: false, aliases: ['lead rep', 'lead_rep'] },
      { key: 'first_name', label: 'Nombre', required: false, aliases: ['first name', 'first_name', 'nombre'] },
      { key: 'last_name', label: 'Apellido', required: false, aliases: ['last name', 'last_name', 'apellido'] },
      { key: 'phone', label: 'Teléfono', required: false, aliases: ['mobile phone', 'phone', 'telefono', 'teléfono'] }
    ]
  },
  meta: {
    label: 'Meta Ads',
    fields: [
      { key: 'fecha', label: 'Día / Fecha', required: true, aliases: ['día', 'dia', 'day', 'fecha', 'date'] },
      { key: 'campaign', label: 'Nombre de la campaña', required: true, aliases: ['nombre de la campaña', 'nombre de la campana', 'campaign name', 'campaña', 'campaign'] },
      { key: 'ad_name', label: 'Nombre del anuncio', required: false, aliases: ['nombre del anuncio', 'ad name'] },
      { key: 'impresiones', label: 'Impresiones', required: false, aliases: ['impresiones', 'impressions', 'impr.'] },
      { key: 'clics', label: 'Clics en el enlace', required: false, aliases: ['clics en el enlace', 'link clicks', 'clicks', 'clics'] },
      { key: 'tipo_resultado', label: 'Tipo de resultado', required: false, aliases: ['tipo de resultado', 'result type'] },
      { key: 'resultados', label: 'Resultados', required: false, aliases: ['resultados', 'results'] },
      { key: 'costo', label: 'Monto / Importe gastado (USD)', required: false, aliases: ['monto gastado (usd)', 'monto gastado', 'importe gastado (usd)', 'importe gastado', 'amount spent (usd)', 'amount spent', 'costo', 'cost'] },
      { key: 'desde', label: 'Inicio del informe', required: false, aliases: ['inicio del informe', 'reporting starts'] },
      { key: 'hasta', label: 'Fin del informe', required: false, aliases: ['fin del informe', 'reporting ends'] }
    ]
  }
};

function detectPlatformFromHeaders(headers) {
  const hSet = new Set(headers.map(h => cleanCellValue(h).toLowerCase()));
  if (hSet.has('nombre del anuncio') || hSet.has('tipo de resultado') || hSet.has('monto gastado (usd)') || hSet.has('importe gastado (usd)') || (hSet.has('día') && hSet.has('nombre de la campaña'))) {
    return 'meta';
  }
  if (hSet.has('session id') || hSet.has('call start time') || hSet.has('call direction') || hSet.has('handle time')) {
    return 'ringcentral';
  }
  if (hSet.has('workflow status') || hSet.has('first touch') || hSet.has('proveedor actual / current provider')) {
    return 'leads_fastgem';
  }
  if (hSet.has('wo. status') || hSet.has('wo status') || hSet.has('wo sale date') || hSet.has('install date') || hSet.has('so num') || hSet.has('wo num')) {
    return 'fastgem';
  }
  if (hSet.has('llamadas telefónicas') || hSet.has('grupo de anuncios') || hSet.has('impr.')) {
    return 'google_ads';
  }
  return null;
}

function applyCustomColumnMapToRows(rows, schema, customColumnMap) {
  if (!customColumnMap || typeof customColumnMap !== 'object' || !rows.length) return rows;
  const newHeaders = rows[0].slice();
  const fieldByKey = new Map((schema.fields || []).map(f => [f.key, f]));
  for (let i = 0; i < newHeaders.length; i++) {
    const origH = newHeaders[i];
    const target = customColumnMap[origH];
    if (!target || target === '__extra__') continue;
    if (target === '__ignore__') {
      newHeaders[i] = `__ignored_${i}__`;
    } else if (fieldByKey.has(target)) {
      newHeaders[i] = fieldByKey.get(target).aliases[0];
    } else if (target.startsWith('custom:') || target.startsWith('extra:')) {
      newHeaders[i] = target.replace(/^(custom:|extra:)/, '').trim() || origH;
    }
  }
  const copy = rows.slice();
  copy[0] = newHeaders;
  return copy;
}

async function analyzeEtlData({ platform, filename, csvText, xlsxBase64, records, customColumnMap, pool }) {
  if (!platform) throw new Error('Debe especificar la plataforma origen');
  let normPlatform = platform.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (normPlatform === 'googleads') normPlatform = 'google_ads';
  if (normPlatform === 'fastgem_ventas') normPlatform = 'fastgem';
  if (normPlatform === 'ring_central') normPlatform = 'ringcentral';
  if (normPlatform === 'fastgem_leads') normPlatform = 'leads_fastgem';
  if (normPlatform === 'metaads' || normPlatform === 'meta_ads') normPlatform = 'meta';

  let rows = [];
  if (xlsxBase64) {
    const cleanB64 = String(xlsxBase64).replace(/^data:[^;]+;base64,/, '');
    rows = parseXLSXBuffer(Buffer.from(cleanB64, 'base64'));
  } else if (csvText) {
    rows = parseCSV(csvText);
  } else if (records && Array.isArray(records) && records.length > 0) {
    const keys = Object.keys(records[0]);
    rows.push(keys);
    for (const rec of records) {
      rows.push(keys.map(k => (rec[k] !== undefined && rec[k] !== null ? String(rec[k]) : '')));
    }
  } else {
    throw new Error('No se recibieron datos para analizar');
  }

  if (rows.length < 2) {
    throw new Error('Los datos están vacíos o solo contienen encabezados (mínimo 2 filas)');
  }

  const rawHeaders = rows[0].map(h => cleanCellValue(h));
  const detectedPlat = detectPlatformFromHeaders(rawHeaders);
  let autoDetectedPlatform = false;
  if (detectedPlat && detectedPlat !== normPlatform) {
    normPlatform = detectedPlat;
    autoDetectedPlatform = true;
  }

  const schema = PLATFORM_SCHEMAS[normPlatform];
  if (!schema) throw new Error(`Plataforma no soportada: ${platform}`);

  if (customColumnMap) {
    rows = applyCustomColumnMapToRows(rows, schema, customColumnMap);
  }
  const headers = rows[0].map(h => cleanCellValue(h));
  const matchedColIndexes = new Set();
  const recognizedColumns = [];
  const missingRequired = [];
  const colMap = {};

  for (const field of schema.fields) {
    const idx = findColIndexPriority(headers, field.aliases);
    if (idx >= 0) {
      colMap[field.key] = idx;
      matchedColIndexes.add(idx);
      recognizedColumns.push({ field: field.label, fieldKey: field.key, header: rawHeaders[idx], colIndex: idx + 1 });
    } else if (field.required) {
      missingRequired.push(field.label);
    }
  }

  const unidentifiedColumns = [];
  rawHeaders.forEach((h, idx) => {
    if (!matchedColIndexes.has(idx) && h !== '') {
      unidentifiedColumns.push(h);
    }
  });

  // Construir mapeo estilo Brevo (Sendinblue) con ejemplo de valor por cada columna del archivo
  const columnMappings = rawHeaders.map((h, idx) => {
    let sampleVal = '';
    for (let r = 1; r < Math.min(rows.length, 15); r++) {
      if (rows[r] && rows[r][idx] !== undefined && String(rows[r][idx]).trim() !== '') {
        sampleVal = String(rows[r][idx]).trim().slice(0, 60);
        break;
      }
    }
    const rec = recognizedColumns.find(rc => rc.colIndex === idx + 1);
    const customTarget = (customColumnMap && customColumnMap[h]) || null;
    return {
      colIndex: idx + 1,
      header: h || `Columna ${idx + 1}`,
      sample: sampleVal,
      mappedKey: customTarget || (rec ? rec.fieldKey : '__extra__'),
      mappedLabel: rec ? rec.field : (customTarget === '__ignore__' ? 'Ignorada' : 'Se guarda en extra_data')
    };
  });
  const schemaFields = schema.fields.map(f => ({ key: f.key, label: f.label, required: !!f.required }));

  const fgCampMap = normPlatform === 'fastgem' ? await loadFastgemCampaignMap(pool) : null;
  const rcQueueMap = normPlatform === 'ringcentral' ? await loadRingQueueMap(pool) : null;

  const totalRawRows = rows.length - 1;
  let emptyRows = 0;
  let invalidDateRows = 0;
  let missingKeyRows = 0;
  let internalDuplicates = 0;
  let transferredCalls = 0;
  let transferredSessions = 0;
  const sidSeen = new Set();
  const sidTransferCounted = new Set();
  let numericCleaned = 0;
  const issues = [];
  const validMap = new Map();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';

  const addIssue = (rowNum, type, detail) => {
    if (issues.length < 20) issues.push({ row: rowNum, type, detail });
  };

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c || !String(c).trim())) {
      emptyRows++;
      continue;
    }

    // Check required date
    let fecha = null;
    if (colMap.fecha >= 0 && cols[colMap.fecha]) {
      fecha = parseDateUniversal(cols[colMap.fecha]);
    }
    if (!fecha && normPlatform === 'meta') {
      const campVal = colMap.campaign >= 0 ? String(cols[colMap.campaign] || '').trim() : '';
      const dateVal = colMap.fecha >= 0 ? String(cols[colMap.fecha] || '').trim() : '';
      if (!dateVal && !campVal) {
        // Fila agregada de totales de Meta Ads al inicio del archivo
        emptyRows++;
        continue;
      }
    }
    if (!fecha && normPlatform === 'fastgem') {
      for (let c = 0; c < Math.min(cols.length, 35); c++) {
        const td = parseDateUniversal(cols[c]);
        if (td && (td.startsWith('2024') || td.startsWith('2025') || td.startsWith('2026'))) {
          fecha = td;
          break;
        }
      }
    }
    if (!fecha) {
      invalidDateRows++;
      addIssue(i + 1, 'Fecha inválida o vacía', `Valor: "${colMap.fecha >= 0 ? (cols[colMap.fecha] || '') : 'Sin columna'}"`);
      continue;
    }

    let dedupKey = null;
    let previewObj = { fecha };

    if (normPlatform === 'google_ads') {
      const campana = colMap.campana >= 0 ? String(cols[colMap.campana] || '').trim() : '';
      if (!campana || campana.toLowerCase().startsWith('total')) {
        missingKeyRows++;
        addIssue(i + 1, 'Campaña vacía o fila total', `Valor: "${campana}"`);
        continue;
      }
      const grupo = colMap.grupo >= 0 ? String(cols[colMap.grupo] || '').trim() : '';
      const horaRaw = colMap.hora >= 0 ? String(cols[colMap.hora] || '') : '';
      const hora = horaRaw ? cleanInt(horaRaw) : 12;
      const rawCosto = colMap.costo >= 0 ? String(cols[colMap.costo] || '') : '0';
      if (/[$,\s]/.test(rawCosto)) numericCleaned++;
      const costo = cleanNum(rawCosto);
      const clics = colMap.clics >= 0 ? cleanInt(cols[colMap.clics]) : 0;
      const impresiones = colMap.impresiones >= 0 ? cleanInt(cols[colMap.impresiones]) : 0;
      const llamadas = colMap.llamadas >= 0 ? cleanInt(cols[colMap.llamadas]) : 0;
      const cuenta = colMap.cuenta >= 0 ? String(cols[colMap.cuenta] || '').trim() : '';
      dedupKey = `${fecha}|${campana}|${grupo}|${hora}`;
      previewObj = { fecha, cuenta: cuenta || '-', campana, costo, clics, impresiones, llamadas };
    } else if (normPlatform === 'fastgem') {
      const cid = String((colMap.cliente_id >= 0 ? cols[colMap.cliente_id] : cols[0]) || '').trim();
      if (!cid) {
        missingKeyRows++;
        addIssue(i + 1, 'ID Cliente vacío', 'Fila sin identificador');
        continue;
      }
      const campana = colMap.campana >= 0 ? String(cols[colMap.campana] || '').trim() : '';
      let cuenta = colMap.cuenta >= 0 ? String(cols[colMap.cuenta] || '').trim() : '';
      if ((!cuenta || cuenta === 'Desconocida') && campana && fgCampMap && fgCampMap.has(campana.toLowerCase())) {
        const mapped = fgCampMap.get(campana.toLowerCase());
        cuenta = (mapped && typeof mapped === 'object') ? (mapped.cuenta || '') : String(mapped || '');
      }
      if (!cuenta) cuenta = 'Desconocida';
      const estado = colMap.estado >= 0 ? String(cols[colMap.estado] || '').trim() : '';
      const rawRev = colMap.revenue >= 0 ? String(cols[colMap.revenue] || '') : '0';
      if (/[$,\s]/.test(rawRev)) numericCleaned++;
      const revenue = cleanNum(rawRev);
      const producto = colMap.producto >= 0 ? String(cols[colMap.producto] || '').trim() : '';
      const inst = colMap.install_date >= 0 ? String(cols[colMap.install_date] || '').trim() : '';
      let cantProd = 0;
      if (colMap.cant_prod >= 0) {
        const rc = cols[colMap.cant_prod];
        cantProd = rc !== undefined && String(rc).trim() !== '' ? cleanInt(rc) : 0;
      } else if (inst !== '') {
        const prov = colMap.provider >= 0 ? String(cols[colMap.provider] || '').toUpperCase() : '';
        const pm = producto.match(/^([0-9]+)/);
        cantProd = (prov === 'AT&T WIRELESS' && pm) ? parseInt(pm[1], 10) : 1;
      }
      dedupKey = cid;
      previewObj = { id: cid, fecha, cuenta, campana, estado, install_date: inst, producto, cant_productos: cantProd, revenue };
    } else if (normPlatform === 'ringcentral') {
      const sid = String((colMap.session_id >= 0 ? cols[colMap.session_id] : cols[0]) || '').trim();
      if (!sid) {
        missingKeyRows++;
        addIssue(i + 1, 'Session ID vacío', 'Fila sin Session ID');
        continue;
      }
      const queue = colMap.queue >= 0 ? String(cols[colMap.queue] || '').trim() : '';
      const result = colMap.result >= 0 ? String(cols[colMap.result] || '').trim() : '';
      const rep = colMap.rep >= 0 ? String(cols[colMap.rep] || '').trim() : '';
      let cuenta = colMap.cuenta >= 0 ? String(cols[colMap.cuenta] || '').trim() : '';
      if (!cuenta && queue && rcQueueMap && rcQueueMap.has(queue.toLowerCase())) {
        cuenta = rcQueueMap.get(queue.toLowerCase()).cuenta || '';
      }
      // Una misma llamada (Session ID) puede repartirse entre varios agentes (transferencia / cola): cada tramo tiene su
      // hora de inicio y su agente receptor. La clave incluye ambos; solo es duplicado si TODO coincide.
      const startRaw = colMap.fecha >= 0 ? String(cols[colMap.fecha] || '').trim() : '';
      dedupKey = `${sid}|${startRaw || fecha}|${rep}|${queue}|${result}`;
      if (sidSeen.has(sid) && !validMap.has(dedupKey)) {
        transferredCalls++;
        if (!sidTransferCounted.has(sid)) { sidTransferCounted.add(sid); transferredSessions++; }
        if (issues.length < 20) addIssue(i + 1, 'Llamada transferida (tramo distinto, se conserva)', `Session ${sid} → ${rep || 'sin agente'} · ${startRaw || fecha}`);
      }
      sidSeen.add(sid);
      previewObj = { session_id: sid, fecha, cuenta: cuenta || '-', queue, result, rep };
    } else if (normPlatform === 'leads_fastgem') {
      const lid = String((colMap.lead_id >= 0 ? cols[colMap.lead_id] : cols[0]) || '').trim();
      if (!lid) {
        missingKeyRows++;
        addIssue(i + 1, 'Lead ID vacío', 'Fila sin Lead ID');
        continue;
      }
      const rawPhone = colMap.phone >= 0 ? String(cols[colMap.phone] || '').trim() : '';
      const phoneClean = normalizePhoneDigits(rawPhone);
      const campana = colMap.campaign >= 0 ? String(cols[colMap.campaign] || '').trim() : '';
      const status = colMap.status >= 0 ? String(cols[colMap.status] || '').trim() : '';
      const rep = colMap.rep >= 0 ? String(cols[colMap.rep] || '').trim() : '';
      const fname = colMap.first_name >= 0 ? String(cols[colMap.first_name] || '').trim() : '';
      const lname = colMap.last_name >= 0 ? String(cols[colMap.last_name] || '').trim() : '';
      const nombre = [fname, lname].filter(Boolean).join(' ') || '-';

      dedupKey = phoneClean ? `PHONE:${phoneClean}` : `ID:${lid}`;
      if (validMap.has(dedupKey)) {
        const prev = validMap.get(dedupKey);
        internalDuplicates++;
        const allIds = Array.from(new Set([...(prev._allIds || [prev.lead_id]), lid]));
        const allCamps = Array.from(new Set([...(prev._allCamps || [prev.campana]), campana].filter(Boolean)));
        addIssue(i + 1, 'Teléfono duplicado en archivo (fusionado en 1 cliente con historial)', `Tel: ${phoneClean || rawPhone} · IDs: ${allIds.join(', ')} (${nombre})`);
        const isNewer = (fecha > prev.fecha) || (fecha === prev.fecha && Number(lid || 0) >= Number(prev.lead_id || 0));
        const merged = isNewer
          ? { lead_id: lid, telefono: phoneClean || rawPhone || '-', nombre: nombre !== '-' ? nombre : prev.nombre, fecha, campana: campana || prev.campana, status: status || prev.status, rep: rep || prev.rep }
          : { ...prev };
        merged._allIds = allIds;
        merged._allCamps = allCamps;
        merged.impactos_archivo = allIds.length;
        validMap.set(dedupKey, merged);
        if (fecha < minDate) minDate = fecha;
        if (fecha > maxDate) maxDate = fecha;
        continue;
      }
      previewObj = { lead_id: lid, telefono: phoneClean || rawPhone || '-', nombre, fecha, campana, status, rep, impactos_archivo: 1, _allIds: [lid], _allCamps: campana ? [campana] : [] };
    } else if (normPlatform === 'meta') {
      const campaign = colMap.campaign >= 0 ? String(cols[colMap.campaign] || '').trim() : '';
      if (!campaign) {
        missingKeyRows++;
        addIssue(i + 1, 'Nombre de campaña vacío (fila agregada ignorada)', 'Fila sin campaña');
        continue;
      }
      const ad_name = colMap.ad_name >= 0 ? String(cols[colMap.ad_name] || '').trim() : '';
      const tipo_resultado = colMap.tipo_resultado >= 0 ? String(cols[colMap.tipo_resultado] || '').trim() : '';
      const rawCosto = colMap.costo >= 0 ? String(cols[colMap.costo] || '') : '0';
      if (/[$,\s]/.test(rawCosto)) numericCleaned++;
      const costo = cleanNum(rawCosto);
      const clics = colMap.clics >= 0 ? cleanInt(cols[colMap.clics]) : 0;
      const impresiones = colMap.impresiones >= 0 ? cleanInt(cols[colMap.impresiones]) : 0;
      const resultados = colMap.resultados >= 0 ? cleanInt(cols[colMap.resultados]) : 0;
      dedupKey = `${fecha}__${campaign}__${ad_name}__${tipo_resultado}`;
      previewObj = { fecha, campaign, ad_name: ad_name || '-', tipo_resultado: tipo_resultado || '-', impresiones, clics, resultados, costo };
    }

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;

    if (validMap.has(dedupKey)) {
      internalDuplicates++;
      addIssue(i + 1, 'Duplicado en archivo (limpiado)', `Clave repetida: ${dedupKey}`);
    }
    validMap.set(dedupKey, previewObj);
  }

  const validRecords = Array.from(validMap.values());
  const keys = Array.from(validMap.keys());

  // Check existing records in DB to report New vs Updates (with changes) vs Unchanged Duplicates
  let existingInDb = 0;
  let updatedRecords = 0;
  let unchangedRecords = 0;
  const existingKeySet = new Set();
  const changedKeySet = new Set();
  const unchangedKeySet = new Set();
  if (pool && keys.length > 0) {
    try {
      if (normPlatform === 'fastgem') {
        const dbRes = await pool.query(
          `SELECT cliente_id AS k,
                  COALESCE(estado, extra_data->>'WO Status', extra_data->>'WO. Status', '') AS st,
                  COALESCE(extra_data->>'Install Date', '') AS inst,
                  COALESCE(campana, '') AS camp,
                  COALESCE(producto, '') AS prod
           FROM analisis_marketing.fastgem
           WHERE cliente_id = ANY($1::text[])`,
          [keys]
        );
        const dbMap = new Map();
        dbRes.rows.forEach(r => {
          const k = String(r.k || '').trim();
          existingKeySet.add(k);
          dbMap.set(k, r);
        });
        existingInDb = existingKeySet.size;
        validRecords.forEach(r => {
          const k = String(r.id || '').trim();
          if (dbMap.has(k)) {
            const oldR = dbMap.get(k);
            const hasDiff = (
              String(oldR.st || '').trim() !== String(r.estado || '').trim() ||
              String(oldR.inst || '').trim() !== String(r.install_date || '').trim() ||
              String(oldR.camp || '').trim() !== String(r.campana || '').trim() ||
              String(oldR.prod || '').trim() !== String(r.producto || '').trim()
            );
            if (hasDiff) changedKeySet.add(k);
            else unchangedKeySet.add(k);
          }
        });
        updatedRecords = changedKeySet.size;
        unchangedRecords = unchangedKeySet.size;
      } else if (normPlatform === 'ringcentral' && minDate !== '9999-99-99') {
        const uniqueDates = Array.from(new Set(validRecords.map(r => r.fecha).filter(Boolean)));
        const dbRes = await pool.query('SELECT DISTINCT fecha::text AS d FROM analisis_marketing.ring_central WHERE fecha = ANY($1::date[])', [uniqueDates]);
        const existingDates = new Set(dbRes.rows.map(r => r.d));
        existingInDb = validRecords.filter(r => existingDates.has(r.fecha)).length;
        updatedRecords = existingInDb;
      } else if (normPlatform === 'leads_fastgem' && minDate !== '9999-99-99') {
        const incomingPhones = Array.from(new Set(validRecords.map(r => normalizePhoneDigits(r.telefono)).filter(Boolean)));
        const incomingIds = Array.from(new Set(validRecords.map(r => String(r.lead_id || '').trim()).filter(Boolean)));
        if (incomingPhones.length > 0 || incomingIds.length > 0) {
          const dbRes = await pool.query(
            `SELECT t.id,
                    regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') AS raw_digits,
                    regexp_replace(COALESCE(t.extra_data->>'ID', ''), '^="|"$', '', 'g') AS clean_lid,
                    COALESCE(t.status, '') AS st,
                    COALESCE(t.campaign, '') AS camp,
                    COALESCE(NULLIF(TRIM(t.rep), ''), NULLIF(TRIM(t.extra_data->>'Rep'), ''), '') AS rp,
                    TO_CHAR(t.created_date::date, 'YYYY-MM-DD') AS dt
             FROM analisis_marketing.leads_fastgem t
             WHERE (
               CASE
                 WHEN LENGTH(regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g')) = 11
                      AND regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') LIKE '1%'
                 THEN SUBSTRING(regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g') FROM 2)
                 ELSE regexp_replace(COALESCE(t.mobile_phone, ''), '[^0-9]', '', 'g')
               END = ANY($1::text[])
             ) OR (
               regexp_replace(COALESCE(t.extra_data->>'ID', ''), '^="|"$', '', 'g') = ANY($2::text[])
             )
             ORDER BY t.created_date DESC NULLS LAST, t.id DESC`,
            [incomingPhones, incomingIds]
          );

          const dbByClientKey = new Map();
          for (const row of dbRes.rows) {
            const ph = normalizePhoneDigits(row.raw_digits);
            const lid = String(row.clean_lid || '').trim();
            const kPhone = ph ? `PHONE:${ph}` : null;
            const kId = lid ? `ID:${lid}` : null;
            const matchKey = (kPhone && validMap.has(kPhone)) ? kPhone : ((kId && validMap.has(kId)) ? kId : (kPhone || kId));
            if (!matchKey) continue;
            if (!dbByClientKey.has(matchKey)) {
              dbByClientKey.set(matchKey, { primary: row, count: 1, allLids: lid ? [lid] : [], allDates: row.dt ? [row.dt] : [] });
            } else {
              const entry = dbByClientKey.get(matchKey);
              entry.count++;
              if (lid && !entry.allLids.includes(lid)) entry.allLids.push(lid);
              if (row.dt && !entry.allDates.includes(row.dt)) entry.allDates.push(row.dt);
            }
          }

          validRecords.forEach(r => {
            const ph = normalizePhoneDigits(r.telefono);
            const ck = ph ? `PHONE:${ph}` : `ID:${r.lead_id}`;
            const ex = dbByClientKey.get(ck) || dbByClientKey.get(`ID:${r.lead_id}`);
            if (ex) {
              existingKeySet.add(ck);
              const oldR = ex.primary;
              const hasMultipleInDb = ex.count > 1;
              const hasMultipleInFile = (r.impactos_archivo || 1) > 1;
              const isDifferentLeadId = String(oldR.clean_lid || '').trim() !== String(r.lead_id || '').trim();
              const hasDiff = (
                hasMultipleInDb ||
                hasMultipleInFile ||
                isDifferentLeadId ||
                String(oldR.st || '').trim() !== String(r.status || '').trim() ||
                String(oldR.camp || '').trim() !== String(r.campana || '').trim() ||
                String(oldR.rp || '').trim() !== String(r.rep || '').trim()
              );
              if (hasDiff) changedKeySet.add(ck);
              else unchangedKeySet.add(ck);
            }
            delete r._allIds;
            delete r._allCamps;
          });
          existingInDb = existingKeySet.size;
          updatedRecords = changedKeySet.size;
          unchangedRecords = unchangedKeySet.size;
        }
      } else if (normPlatform === 'google_ads' && minDate !== '9999-99-99') {
        const dbKeysRes = await pool.query(
          `SELECT fecha::text || '|' || campana || '|' || COALESCE(extra_data->>'Grupo de anuncios','') || '|' || COALESCE(hora,12)::text AS k
           FROM analisis_marketing.google_ads WHERE fecha BETWEEN $1 AND $2`,
          [minDate, maxDate]
        );
        dbKeysRes.rows.forEach(r => existingKeySet.add(r.k));
        existingInDb = keys.filter(k => existingKeySet.has(k)).length;
        updatedRecords = existingInDb;
      } else if (normPlatform === 'meta' && minDate !== '9999-99-99') {
        const dbKeysRes = await pool.query(
          `SELECT fecha::text || '__' || campaign || '__' || COALESCE(ad_name,'') || '__' || COALESCE(tipo_resultado,'') AS k
           FROM analisis_marketing.meta_ads WHERE fecha BETWEEN $1 AND $2`,
          [minDate, maxDate]
        );
        dbKeysRes.rows.forEach(r => existingKeySet.add(r.k));
        existingInDb = keys.filter(k => existingKeySet.has(k)).length;
        updatedRecords = existingInDb;
      }
    } catch (e) {
      console.warn('[ETL Analyze] DB overlap check skipped:', e.message);
    }
  }

  const newRecords = Math.max(0, validRecords.length - existingInDb);

  // Platform metric totals & Grouped Validation Summaries (todo lo que se está subiendo agrupado con totales)
  const metricsSummary = {};
  const groupedSummary = { byCampaign: null, byDate: null, byStatus: null };

  if (normPlatform === 'google_ads') {
    metricsSummary.totalCosto = validRecords.reduce((s, r) => s + (r.costo || 0), 0);
    metricsSummary.totalClics = validRecords.reduce((s, r) => s + (r.clics || 0), 0);
    metricsSummary.totalImpresiones = validRecords.reduce((s, r) => s + (r.impresiones || 0), 0);
    metricsSummary.totalLlamadas = validRecords.reduce((s, r) => s + (r.llamadas || 0), 0);

    const byCamp = new Map();
    const byDay = new Map();
    validRecords.forEach(r => {
      const ck = `${r.cuenta || '-'}|||${r.campana || '-'}`;
      if (!byCamp.has(ck)) byCamp.set(ck, { cuenta: r.cuenta || '-', campana: r.campana || '-', filas: 0, days: new Set(), impr: 0, clics: 0, llamadas: 0, costo: 0 });
      const g = byCamp.get(ck);
      g.filas++; g.days.add(r.fecha); g.impr += r.impresiones || 0; g.clics += r.clics || 0; g.llamadas += r.llamadas || 0; g.costo += r.costo || 0;

      if (!byDay.has(r.fecha)) byDay.set(r.fecha, { fecha: r.fecha, filas: 0, camps: new Set(), impr: 0, clics: 0, llamadas: 0, costo: 0 });
      const d = byDay.get(r.fecha);
      d.filas++; d.camps.add(r.campana); d.impr += r.impresiones || 0; d.clics += r.clics || 0; d.llamadas += r.llamadas || 0; d.costo += r.costo || 0;
    });
    const campList = Array.from(byCamp.values()).sort((a, b) => b.costo - a.costo || b.llamadas - a.llamadas);
    const dayList = Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
    groupedSummary.byCampaign = {
      title: `Resumen Agrupado por Cuenta y Campaña (${campList.length} campañas)`,
      cols: ['Cuenta', 'Campaña', 'Filas', 'Días', 'Impresiones', 'Clics', 'Llamadas', 'Costo (USD)'],
      rows: campList.map(x => [x.cuenta, x.campana, x.filas, x.days.size, x.impr, x.clics, x.llamadas, +x.costo.toFixed(2)]),
      totals: ['TOTAL GENERAL', `${campList.length} campañas`, validRecords.length, dayList.length, metricsSummary.totalImpresiones, metricsSummary.totalClics, metricsSummary.totalLlamadas, +metricsSummary.totalCosto.toFixed(2)]
    };
    groupedSummary.byDate = {
      title: `Resumen Agrupado por Fecha (${dayList.length} días)`,
      cols: ['Fecha', 'Filas', 'Campañas Activas', 'Impresiones', 'Clics', 'Llamadas', 'Costo (USD)'],
      rows: dayList.map(x => [x.fecha, x.filas, x.camps.size, x.impr, x.clics, x.llamadas, +x.costo.toFixed(2)]),
      totals: ['TOTAL GENERAL', validRecords.length, `${campList.length} campañas`, metricsSummary.totalImpresiones, metricsSummary.totalClics, metricsSummary.totalLlamadas, +metricsSummary.totalCosto.toFixed(2)]
    };
  } else if (normPlatform === 'fastgem') {
    metricsSummary.totalProductos = validRecords.reduce((s, r) => s + (r.cant_productos || 0), 0);
    metricsSummary.totalRevenue = validRecords.reduce((s, r) => s + (r.revenue || 0), 0);
    const totalInstaladas = validRecords.filter(r => r.install_date && r.install_date !== '').length;
    metricsSummary.totalInstaladas = totalInstaladas;

    const byCamp = new Map();
    const byStatus = new Map();
    const byDay = new Map();
    validRecords.forEach(r => {
      const k = String(r.id).trim();
      const isExisting = existingKeySet.has(k);
      const isChanged = changedKeySet.has(k);
      const hasInst = !!(r.install_date && r.install_date !== '');
      const ck = `${r.cuenta || 'Desconocida'}|||${r.campana || 'Sin Campaña'}`;
      if (!byCamp.has(ck)) byCamp.set(ck, { cuenta: r.cuenta || 'Desconocida', campana: r.campana || 'Sin Campaña', ordenes: 0, nuevas: 0, actualizadas: 0, sinCambios: 0, instaladas: 0, pendientesInst: 0, productos: 0, revenue: 0 });
      const g = byCamp.get(ck);
      g.ordenes++;
      if (!isExisting) g.nuevas++;
      else if (isChanged) g.actualizadas++;
      else g.sinCambios++;
      if (hasInst) g.instaladas++; else g.pendientesInst++;
      g.productos += r.cant_productos || 0;
      g.revenue += r.revenue || 0;

      const sk = r.estado || 'Sin Estado';
      if (!byStatus.has(sk)) byStatus.set(sk, { estado: sk, ordenes: 0, nuevas: 0, actualizadas: 0, sinCambios: 0, instaladas: 0, productos: 0 });
      const s = byStatus.get(sk);
      s.ordenes++;
      if (!isExisting) s.nuevas++;
      else if (isChanged) s.actualizadas++;
      else s.sinCambios++;
      if (hasInst) s.instaladas++;
      s.productos += r.cant_productos || 0;

      if (!byDay.has(r.fecha)) byDay.set(r.fecha, { fecha: r.fecha, ordenes: 0, nuevas: 0, actualizadas: 0, sinCambios: 0, instaladas: 0, productos: 0, revenue: 0 });
      const d = byDay.get(r.fecha);
      d.ordenes++;
      if (!isExisting) d.nuevas++;
      else if (isChanged) d.actualizadas++;
      else d.sinCambios++;
      if (hasInst) d.instaladas++;
      d.productos += r.cant_productos || 0;
      d.revenue += r.revenue || 0;
    });
    const campList = Array.from(byCamp.values()).sort((a, b) => b.productos - a.productos || b.ordenes - a.ordenes);
    const statusList = Array.from(byStatus.values()).sort((a, b) => b.ordenes - a.ordenes);
    const dayList = Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));

    groupedSummary.byCampaign = {
      title: `Resumen Agrupado por Cuenta y Campaña (${campList.length} campañas)`,
      cols: ['Cuenta', 'Campaña', 'Total Órdenes', 'Nuevas', 'Actualizadas (Con cambios)', 'Sin Cambios (Omitidas)', 'Con Install Date (Ventas)', 'Sin Install Date', 'Cant. Productos', 'Revenue (USD)'],
      rows: campList.map(x => [x.cuenta, x.campana, x.ordenes, x.nuevas, x.actualizadas, x.sinCambios, x.instaladas, x.pendientesInst, x.productos, +x.revenue.toFixed(2)]),
      totals: ['TOTAL GENERAL', `${campList.length} campañas`, validRecords.length, newRecords, updatedRecords, unchangedRecords, totalInstaladas, validRecords.length - totalInstaladas, metricsSummary.totalProductos, +metricsSummary.totalRevenue.toFixed(2)]
    };
    groupedSummary.byStatus = {
      title: `Resumen Agrupado por Estado WO Status (${statusList.length} estados)`,
      cols: ['WO Status (Estado)', 'Total Órdenes', 'Nuevas', 'Actualizadas (Con cambios)', 'Sin Cambios (Omitidas)', 'Con Install Date', 'Cant. Productos'],
      rows: statusList.map(x => [x.estado, x.ordenes, x.nuevas, x.actualizadas, x.sinCambios, x.instaladas, x.productos]),
      totals: ['TOTAL GENERAL', validRecords.length, newRecords, updatedRecords, unchangedRecords, totalInstaladas, metricsSummary.totalProductos]
    };
    groupedSummary.byDate = {
      title: `Resumen Agrupado por Fecha (${dayList.length} días)`,
      cols: ['Fecha (WO Sale Date)', 'Total Órdenes', 'Nuevas', 'Actualizadas (Con cambios)', 'Sin Cambios (Omitidas)', 'Con Install Date', 'Cant. Productos', 'Revenue (USD)'],
      rows: dayList.map(x => [x.fecha, x.ordenes, x.nuevas, x.actualizadas, x.sinCambios, x.instaladas, x.productos, +x.revenue.toFixed(2)]),
      totals: ['TOTAL GENERAL', validRecords.length, newRecords, updatedRecords, unchangedRecords, totalInstaladas, metricsSummary.totalProductos, +metricsSummary.totalRevenue.toFixed(2)]
    };
  } else if (normPlatform === 'ringcentral') {
    metricsSummary.answeredCount = validRecords.filter(r => (r.result || '').toLowerCase() === 'answered').length;
    const totalNoAns = validRecords.length - metricsSummary.answeredCount;

    const byQueue = new Map();
    const byDay = new Map();
    validRecords.forEach(r => {
      const isAns = (r.result || '').toLowerCase() === 'answered';
      const qk = `${r.cuenta || '-'}|||${r.queue || 'Sin Queue'}`;
      if (!byQueue.has(qk)) byQueue.set(qk, { cuenta: r.cuenta || '-', queue: r.queue || 'Sin Queue', total: 0, answered: 0, noAnswered: 0 });
      const g = byQueue.get(qk);
      g.total++; if (isAns) g.answered++; else g.noAnswered++;

      if (!byDay.has(r.fecha)) byDay.set(r.fecha, { fecha: r.fecha, total: 0, answered: 0, noAnswered: 0, queues: new Set() });
      const d = byDay.get(r.fecha);
      d.total++; if (isAns) d.answered++; else d.noAnswered++; d.queues.add(r.queue || 'Sin Queue');
    });
    const queueList = Array.from(byQueue.values()).sort((a, b) => b.answered - a.answered || b.total - a.total);
    const dayList = Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const totPct = validRecords.length > 0 ? ((metricsSummary.answeredCount / validRecords.length) * 100).toFixed(1) + '%' : '0.0%';

    groupedSummary.byCampaign = {
      title: `Resumen Agrupado por Cuenta y Cola / Queue (${queueList.length} colas)`,
      cols: ['Cuenta', 'Queue / Campaña', 'Total Llamadas', 'Contestadas (Answered)', 'No Contestadas', '% Contestación'],
      rows: queueList.map(x => [x.cuenta, x.queue, x.total, x.answered, x.noAnswered, (x.total > 0 ? ((x.answered / x.total) * 100).toFixed(1) : '0.0') + '%']),
      totals: ['TOTAL GENERAL', `${queueList.length} colas`, validRecords.length, metricsSummary.answeredCount, totalNoAns, totPct]
    };
    groupedSummary.byDate = {
      title: `Resumen Agrupado por Fecha (${dayList.length} días)`,
      cols: ['Fecha', 'Colas Activas', 'Total Llamadas', 'Contestadas (Answered)', 'No Contestadas', '% Contestación'],
      rows: dayList.map(x => [x.fecha, x.queues.size, x.total, x.answered, x.noAnswered, (x.total > 0 ? ((x.answered / x.total) * 100).toFixed(1) : '0.0') + '%']),
      totals: ['TOTAL GENERAL', `${queueList.length} colas`, validRecords.length, metricsSummary.answeredCount, totalNoAns, totPct]
    };
  } else if (normPlatform === 'leads_fastgem') {
    const byCamp = new Map();
    const byDay = new Map();
    validRecords.forEach(r => {
      const ph = normalizePhoneDigits(r.telefono);
      const k = ph ? `PHONE:${ph}` : `ID:${r.lead_id}`;
      const isExisting = existingKeySet.has(k);
      const isChanged = changedKeySet.has(k);
      const ck = r.campana || 'Sin Campaña';
      if (!byCamp.has(ck)) byCamp.set(ck, { campana: ck, total: 0, nuevos: 0, actualizados: 0, sinCambios: 0, reps: new Set(), statuses: new Map() });
      const g = byCamp.get(ck);
      g.total++;
      if (!isExisting) g.nuevos++;
      else if (isChanged) g.actualizados++;
      else g.sinCambios++;
      if (r.rep) g.reps.add(r.rep);
      const st = r.status || 'Sin Estado';
      g.statuses.set(st, (g.statuses.get(st) || 0) + 1);

      if (!byDay.has(r.fecha)) byDay.set(r.fecha, { fecha: r.fecha, total: 0, nuevos: 0, actualizados: 0, sinCambios: 0, camps: new Set(), reps: new Set() });
      const d = byDay.get(r.fecha);
      d.total++;
      if (!isExisting) d.nuevos++;
      else if (isChanged) d.actualizados++;
      else d.sinCambios++;
      d.camps.add(ck);
      if (r.rep) d.reps.add(r.rep);
    });
    const campList = Array.from(byCamp.values()).sort((a, b) => b.total - a.total);
    const dayList = Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const allReps = new Set(validRecords.map(r => r.rep).filter(Boolean));

    groupedSummary.byCampaign = {
      title: `Resumen Agrupado por Campaña (${campList.length} campañas)`,
      cols: ['Campaña', 'Total Leads', 'Nuevos', 'Actualizados (Cambios)', 'Sin Cambios (Omitidos)', 'Asesores (Reps)', 'Desglose por Estado'],
      rows: campList.map(x => [x.campana, x.total, x.nuevos, x.actualizados, x.sinCambios, x.reps.size, Array.from(x.statuses.entries()).map(([k, v]) => `${k}: ${v}`).join(' · ')]),
      totals: ['TOTAL GENERAL', validRecords.length, newRecords, updatedRecords, unchangedRecords, allReps.size, `${campList.length} campañas`]
    };
    groupedSummary.byDate = {
      title: `Resumen Agrupado por Fecha (${dayList.length} días)`,
      cols: ['Fecha Creación', 'Total Leads', 'Nuevos', 'Actualizados (Cambios)', 'Sin Cambios (Omitidos)', 'Campañas', 'Asesores (Reps)'],
      rows: dayList.map(x => [x.fecha, x.total, x.nuevos, x.actualizados, x.sinCambios, x.camps.size, x.reps.size]),
      totals: ['TOTAL GENERAL', validRecords.length, newRecords, updatedRecords, unchangedRecords, campList.length, allReps.size]
    };
  } else if (normPlatform === 'meta') {
    metricsSummary.totalCosto = validRecords.reduce((s, r) => s + (r.costo || 0), 0);
    metricsSummary.totalClics = validRecords.reduce((s, r) => s + (r.clics || 0), 0);
    metricsSummary.totalImpresiones = validRecords.reduce((s, r) => s + (r.impresiones || 0), 0);
    metricsSummary.totalResultados = validRecords.reduce((s, r) => s + (r.resultados || 0), 0);

    const byCamp = new Map();
    const byDay = new Map();
    validRecords.forEach(r => {
      const ck = r.campaign || 'Sin Campaña';
      if (!byCamp.has(ck)) byCamp.set(ck, { campaign: ck, filas: 0, ads: new Set(), days: new Set(), impr: 0, clics: 0, resultados: 0, costo: 0 });
      const g = byCamp.get(ck);
      g.filas++; if (r.ad_name && r.ad_name !== '-') g.ads.add(r.ad_name); g.days.add(r.fecha);
      g.impr += r.impresiones || 0; g.clics += r.clics || 0; g.resultados += r.resultados || 0; g.costo += r.costo || 0;

      if (!byDay.has(r.fecha)) byDay.set(r.fecha, { fecha: r.fecha, filas: 0, camps: new Set(), impr: 0, clics: 0, resultados: 0, costo: 0 });
      const d = byDay.get(r.fecha);
      d.filas++; d.camps.add(ck); d.impr += r.impresiones || 0; d.clics += r.clics || 0; d.resultados += r.resultados || 0; d.costo += r.costo || 0;
    });
    const campList = Array.from(byCamp.values()).sort((a, b) => b.costo - a.costo || b.resultados - a.resultados);
    const dayList = Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));

    groupedSummary.byCampaign = {
      title: `Resumen Agrupado por Campaña Meta (${campList.length} campañas)`,
      cols: ['Campaña', 'Anuncios', 'Días', 'Impresiones', 'Clics', 'Resultados (Leads)', 'Costo (USD)'],
      rows: campList.map(x => [x.campaign, x.ads.size || x.filas, x.days.size, x.impr, x.clics, x.resultados, +x.costo.toFixed(2)]),
      totals: ['TOTAL GENERAL', `${validRecords.length} filas`, dayList.length, metricsSummary.totalImpresiones, metricsSummary.totalClics, metricsSummary.totalResultados, +metricsSummary.totalCosto.toFixed(2)]
    };
    groupedSummary.byDate = {
      title: `Resumen Agrupado por Fecha (${dayList.length} días)`,
      cols: ['Fecha', 'Filas', 'Campañas Activas', 'Impresiones', 'Clics', 'Resultados (Leads)', 'Costo (USD)'],
      rows: dayList.map(x => [x.fecha, x.filas, x.camps.size, x.impr, x.clics, x.resultados, +x.costo.toFixed(2)]),
      totals: ['TOTAL GENERAL', validRecords.length, campList.length, metricsSummary.totalImpresiones, metricsSummary.totalClics, metricsSummary.totalResultados, +metricsSummary.totalCosto.toFixed(2)]
    };
  }

  return {
    success: true,
    platform: normPlatform,
    platformLabel: schema.label,
    autoDetectedPlatform,
    filename: filename || 'texto_pegado.csv',
    canUpload: validRecords.length > 0 && missingRequired.length === 0,
    totalRawRows,
    validCount: validRecords.length,
    newRecords,
    existingInDb,
    updatedRecords,
    unchangedRecords,
    cleaning: {
      emptyRows,
      invalidDateRows,
      missingKeyRows,
      internalDuplicates,
      transferredCalls,
      transferredSessions,
      numericCleaned
    },
    dateRange: minDate !== '9999-99-99' ? { min: minDate, max: maxDate } : null,
    recognizedColumns,
    missingRequired,
    unidentifiedColumns,
    columnMappings,
    schemaFields,
    metricsSummary,
    groupedSummary,
    issues,
    previewRows: validRecords.slice(0, 100)
  };
}

/**
 * 5. Process Meta Ads CSV
 *    Exportado desde Meta Business/Ads Manager. Primera fila agregada de totales se descarta.
 *    Headers esperados (ES): Día | Nombre de la campaña | Nombre del anuncio | Impresiones |
 *      Clics en el enlace | Tipo de resultado | Resultados | Importe gastado (USD) |
 *      Inicio del informe | Fin del informe
 */
async function processMeta(rows, pool, filename) {
  if (rows.length < 2) return { totalRows: 0, inserted: 0, updated: 0, dateRange: null };

  const headers = rows[0];
  const idxFecha      = findColIndexPriority(headers, ['día', 'dia', 'day', 'fecha', 'date']);
  const idxCampaign   = findColIndexPriority(headers, ['nombre de la campaña', 'nombre de la campana', 'campaign name', 'campaña', 'campana', 'campaign']);
  const idxAdName     = findColIndexPriority(headers, ['nombre del anuncio', 'ad name', 'grupo de anuncios', 'ad group', 'ad group name']);
  const idxImpr       = findColIndexPriority(headers, ['impresiones', 'impressions', 'impr.', 'impr']);
  const idxClics      = findColIndexPriority(headers, ['clics en el enlace', 'link clicks', 'clicks', 'clics']);
  const idxTipoRes    = findColIndexPriority(headers, ['tipo de resultado', 'result type']);
  const idxResultados = findColIndexPriority(headers, ['resultados', 'results', 'llamadas telefónicas', 'llamadas telefonicas']);
  const idxCosto      = findColIndexPriority(headers, ['monto gastado (usd)', 'monto gastado', 'importe gastado (usd)', 'importe gastado', 'amount spent (usd)', 'amount spent', 'costo', 'cost']);
  const idxDesde      = findColIndexPriority(headers, ['inicio del informe', 'reporting starts']);
  const idxHasta      = findColIndexPriority(headers, ['fin del informe', 'reporting ends']);

  const validMap = new Map();
  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length === 0 || cols.every(c => !c)) continue;

    // Fila agregada de totales del CSV Meta no tiene fecha ni campaña
    const fechaRaw = idxFecha >= 0 ? cols[idxFecha] : '';
    const campaignRaw = (idxCampaign >= 0 ? cols[idxCampaign] : '') || '';
    if (!fechaRaw || !campaignRaw) continue;

    const fecha = parseDateUniversal(fechaRaw);
    if (!fecha) continue;

    if (fecha < minDate) minDate = fecha;
    if (fecha > maxDate) maxDate = fecha;

    const campaign      = campaignRaw;
    const ad_name       = (idxAdName     >= 0 ? cols[idxAdName]   : '') || null;
    const tipo_resultado = (idxTipoRes   >= 0 ? cols[idxTipoRes]  : '') || null;
    const impresiones   = idxImpr        >= 0 ? cleanInt(cols[idxImpr])      : 0;
    const clics         = idxClics       >= 0 ? cleanInt(cols[idxClics])     : 0;
    const resultados    = idxResultados  >= 0 ? cleanInt(cols[idxResultados]): 0;
    const costo         = idxCosto       >= 0 ? cleanNum(cols[idxCosto])     : 0;
    const reporte_desde = idxDesde       >= 0 ? parseDateUniversal(cols[idxDesde]) : null;
    const reporte_hasta = idxHasta       >= 0 ? parseDateUniversal(cols[idxHasta]) : null;

    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ''; });

    const key = `${fecha}__${campaign}__${ad_name || ''}__${tipo_resultado || ''}`;
    if (validMap.has(key)) {
      // Dedup dentro del mismo CSV: acumular métricas
      const ex = validMap.get(key);
      ex.impresiones += impresiones;
      ex.clics       += clics;
      ex.resultados  += resultados;
      ex.costo       += costo;
    } else {
      validMap.set(key, {
        fecha, campaign, ad_name, tipo_resultado,
        impresiones, clics, resultados, costo,
        reporte_desde, reporte_hasta,
        extra_data: JSON.stringify(obj),
        source_file: filename || 'upload.csv'
      });
    }
  }

  const records = Array.from(validMap.values());
  if (records.length === 0) return { totalRows: rows.length - 1, inserted: 0, dateRange: null };

  const client = await pool.connect();
  let inserted = 0;
  let previousRows = [];
  try {
    await client.query('BEGIN');

    // Safe deletion scoped ONLY to incoming (fecha, campaign) pairs so uploading one Meta account file (e.g. Taekno) never wipes other Meta accounts (Heri, Royi) on the same date!
    const uniqueDates = Array.from(new Set(records.map(r => r.fecha).filter(Boolean)));
    const uniqueCampaigns = Array.from(new Set(records.map(r => r.campaign).filter(Boolean)));
    if (uniqueDates.length > 0 && uniqueCampaigns.length > 0) {
      const prevRes = await client.query(
        'SELECT to_jsonb(t) AS r FROM analisis_marketing.meta_ads t WHERE fecha = ANY($1::date[]) AND campaign = ANY($2::text[])',
        [uniqueDates, uniqueCampaigns]
      );
      previousRows = prevRes.rows.map(x => x.r);
      await client.query(
        'DELETE FROM analisis_marketing.meta_ads WHERE fecha = ANY($1::date[]) AND campaign = ANY($2::text[])',
        [uniqueDates, uniqueCampaigns]
      );
    }

    const batchSize = 300;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      const values = [];
      const params = [];
      let p = 1;

      for (const r of batch) {
        values.push(`($${p},$${p+1},$${p+2},$${p+3},$${p+4},$${p+5},$${p+6},$${p+7},$${p+8},$${p+9},$${p+10},$${p+11})`);
        params.push(
          r.fecha, r.campaign, r.ad_name, r.tipo_resultado,
          r.impresiones, r.clics, r.resultados, r.costo,
          r.reporte_desde, r.reporte_hasta, r.extra_data, r.source_file
        );
        p += 12;
      }

      const sql = `
        INSERT INTO analisis_marketing.meta_ads
          (fecha, campaign, ad_name, tipo_resultado, impresiones, clics, resultados, costo,
           reporte_desde, reporte_hasta, extra_data, source_file)
        VALUES ${values.join(', ')}
        ON CONFLICT (fecha, campaign, COALESCE(ad_name,''), COALESCE(tipo_resultado,'')) DO UPDATE SET
          impresiones = EXCLUDED.impresiones,
          clics       = EXCLUDED.clics,
          resultados  = EXCLUDED.resultados,
          costo       = EXCLUDED.costo,
          reporte_desde = EXCLUDED.reporte_desde,
          reporte_hasta = EXCLUDED.reporte_hasta,
          extra_data  = EXCLUDED.extra_data,
          source_file = EXCLUDED.source_file,
          loaded_at   = NOW()
      `;
      const res = await client.query(sql, params);
      inserted += res.rowCount || batch.length;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    totalRows: rows.length - 1,
    processed: records.length,
    inserted,
    updated: previousRows.length,
    dateRange: { min: minDate, max: maxDate },
    snapshot: { affectedDates: Array.from(new Set(records.map(r => r.fecha).filter(Boolean))), insertedKeys: [], previousRows }
  };
}

/**
 * Tabla de Historial de Cargas ETL (últimos 30 días / 30 versiones con soporte Ctrl + Z / Deshacer)
 */
let _historyTableReady = false;
async function ensureEtlHistoryTable(pool) {
  if (_historyTableReady || !pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS analisis_marketing.etl_historial_cargas (
      id SERIAL PRIMARY KEY,
      platform VARCHAR(40) NOT NULL,
      filename TEXT,
      total_rows INTEGER DEFAULT 0,
      processed_rows INTEGER DEFAULT 0,
      new_rows INTEGER DEFAULT 0,
      updated_rows INTEGER DEFAULT 0,
      date_min DATE,
      date_max DATE,
      affected_dates TEXT[],
      inserted_keys TEXT[],
      previous_rows JSONB DEFAULT '[]'::jsonb,
      uploaded_by TEXT,
      undone_by TEXT,
      undone BOOLEAN DEFAULT FALSE,
      undone_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE analisis_marketing.etl_historial_cargas ADD COLUMN IF NOT EXISTS uploaded_by TEXT;
    ALTER TABLE analisis_marketing.etl_historial_cargas ADD COLUMN IF NOT EXISTS undone_by TEXT;
  `);
  _historyTableReady = true;
}

async function saveEtlHistory(pool, { platform, filename, uploadedBy, result }) {
  if (!pool || !result) return null;
  try {
    await ensureEtlHistoryTable(pool);
    const snap = result.snapshot || { affectedDates: [], insertedKeys: [], previousRows: [] };
    const newRows = result.newCount !== undefined ? result.newCount : Math.max(0, (result.processed || 0) - (result.updated || 0));
    const updRows = result.updated || 0;
    const minD = result.dateRange && result.dateRange.min && result.dateRange.min !== '9999-99-99' ? result.dateRange.min : null;
    const maxD = result.dateRange && result.dateRange.max && result.dateRange.max !== '0000-00-00' ? result.dateRange.max : null;

    const ins = await pool.query(`
      INSERT INTO analisis_marketing.etl_historial_cargas
        (platform, filename, total_rows, processed_rows, new_rows, updated_rows, date_min, date_max, affected_dates, inserted_keys, previous_rows, uploaded_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
      RETURNING id, platform, filename, total_rows, processed_rows, new_rows, updated_rows, date_min::text, date_max::text, uploaded_by, undone, created_at
    `, [
      platform,
      filename || 'upload.csv',
      result.totalRows || 0,
      result.processed || 0,
      newRows,
      updRows,
      minD,
      maxD,
      snap.affectedDates || [],
      snap.insertedKeys || [],
      JSON.stringify(snap.previousRows || []),
      uploadedBy || 'Administrador'
    ]);

    // Retención rotativa: conservar máximo los últimos 30 días y las últimas 30 versiones por plataforma
    await pool.query(`
      DELETE FROM analisis_marketing.etl_historial_cargas
      WHERE created_at < NOW() - INTERVAL '30 days'
         OR id IN (
           SELECT id FROM (
             SELECT id, ROW_NUMBER() OVER (PARTITION BY platform ORDER BY created_at DESC, id DESC) AS rn
             FROM analisis_marketing.etl_historial_cargas
           ) sub WHERE sub.rn > 30
         )
    `);
    return ins.rows[0] || null;
  } catch (e) {
    console.warn('[ETL History] No se pudo guardar snapshot de historial:', e.message);
    return null;
  }
}

async function listEtlHistory(pool, limit = 30) {
  await ensureEtlHistoryTable(pool);
  const r = await pool.query(`
    SELECT id, platform, filename, total_rows, processed_rows, new_rows, updated_rows,
           date_min::text AS date_min, date_max::text AS date_max,
           COALESCE(NULLIF(TRIM(uploaded_by), ''), 'Administrador') AS uploaded_by,
           undone_by, undone, undone_at, created_at
    FROM analisis_marketing.etl_historial_cargas
    WHERE created_at >= NOW() - INTERVAL '30 days'
    ORDER BY created_at DESC, id DESC
    LIMIT $1
  `, [Math.min(100, Math.max(1, parseInt(limit, 10) || 30))]);
  return r.rows;
}

async function undoEtlUpload(historyId, pool, undoneBy = 'Administrador') {
  await ensureEtlHistoryTable(pool);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hRes = await client.query(
      'SELECT * FROM analisis_marketing.etl_historial_cargas WHERE id = $1 FOR UPDATE',
      [historyId]
    );
    if (!hRes.rows.length) throw new Error('Versión de historial no encontrada');
    const h = hRes.rows[0];
    if (h.undone) throw new Error('Esta carga ya fue revertida anteriormente');

    const p = h.platform;
    const dates = Array.isArray(h.affected_dates) ? h.affected_dates : [];
    const insKeys = Array.isArray(h.inserted_keys) ? h.inserted_keys : [];
    const prevRows = Array.isArray(h.previous_rows) ? h.previous_rows : [];

    if (p === 'fastgem' || p === 'fastgem_ventas') {
      if (insKeys.length > 0) {
        await client.query('DELETE FROM analisis_marketing.fastgem WHERE cliente_id = ANY($1::text[])', [insKeys]);
      }
      if (prevRows.length > 0) {
        await client.query(`
          INSERT INTO analisis_marketing.fastgem
            (cliente_id, fecha, customer, biz_name, phone_1, producto, campana_cruda, campana, cuenta, estado, revenue, cantidad_cruda, extra_data)
          SELECT cliente_id, fecha, customer, biz_name, phone_1, producto, campana_cruda, campana, cuenta, estado, revenue, cantidad_cruda, extra_data
          FROM jsonb_populate_recordset(NULL::analisis_marketing.fastgem, $1::jsonb)
          ON CONFLICT (cliente_id) DO UPDATE SET
            fecha = EXCLUDED.fecha,
            customer = EXCLUDED.customer,
            biz_name = EXCLUDED.biz_name,
            phone_1 = EXCLUDED.phone_1,
            producto = EXCLUDED.producto,
            campana_cruda = EXCLUDED.campana_cruda,
            campana = EXCLUDED.campana,
            cuenta = EXCLUDED.cuenta,
            estado = EXCLUDED.estado,
            revenue = EXCLUDED.revenue,
            cantidad_cruda = EXCLUDED.cantidad_cruda,
            extra_data = EXCLUDED.extra_data
        `, [JSON.stringify(prevRows)]);
      }
    } else if (p === 'google_ads' || p === 'googleads') {
      if (dates.length > 0) {
        await client.query('DELETE FROM analisis_marketing.google_ads WHERE fecha = ANY($1::date[])', [dates]);
      }
      if (prevRows.length > 0) {
        await client.query(`
          INSERT INTO analisis_marketing.google_ads
            (fecha, hora, campana_ad, impresiones, clics, costo, cuenta, campana, conversiones, extra_data)
          SELECT fecha, hora, campana_ad, impresiones, clics, costo, cuenta, campana, conversiones, extra_data
          FROM jsonb_populate_recordset(NULL::analisis_marketing.google_ads, $1::jsonb)
        `, [JSON.stringify(prevRows)]);
      }
    } else if (p === 'ringcentral' || p === 'ring_central') {
      if (dates.length > 0) {
        await client.query('DELETE FROM analisis_marketing.ring_central WHERE fecha = ANY($1::date[])', [dates]);
      }
      if (prevRows.length > 0) {
        await client.query(`
          INSERT INTO analisis_marketing.ring_central
            (fecha, hora, cuenta, campana_cruda, resultado, duracion_texto, llamadas_realizadas, asesor, nombre, desde_numero, para_numero, direccion, extra_data)
          SELECT fecha, hora, cuenta, campana_cruda, resultado, duracion_texto, llamadas_realizadas, asesor, nombre, desde_numero, para_numero, direccion, extra_data
          FROM jsonb_populate_recordset(NULL::analisis_marketing.ring_central, $1::jsonb)
        `, [JSON.stringify(prevRows)]);
      }
    } else if (p === 'leads_fastgem' || p === 'fastgem_leads') {
      if (insKeys.length > 0) {
        await client.query(
          `DELETE FROM analisis_marketing.leads_fastgem WHERE regexp_replace(COALESCE(extra_data->>'ID', ''), '^="|"$', '', 'g') = ANY($1::text[])`,
          [insKeys]
        );
      } else if (dates.length > 0 && prevRows.length === 0) {
        await client.query('DELETE FROM analisis_marketing.leads_fastgem WHERE created_date::date = ANY($1::date[])', [dates]);
      }
      if (prevRows.length > 0) {
        const prevLeadIds = Array.from(new Set(prevRows.map(r => String(r.extra_data?.ID || '').replace(/^="|"$|^"|"$|=/g, '').trim()).filter(Boolean)));
        const prevPhones = Array.from(new Set(prevRows.map(r => normalizePhoneDigits(r.mobile_phone)).filter(Boolean)));
        if (prevLeadIds.length > 0 || prevPhones.length > 0) {
          await client.query(
            `DELETE FROM analisis_marketing.leads_fastgem
             WHERE regexp_replace(COALESCE(extra_data->>'ID', ''), '^="|"$', '', 'g') = ANY($1::text[])
                OR regexp_replace(COALESCE(mobile_phone, ''), '[^0-9]', '', 'g') = ANY($2::text[])`,
            [prevLeadIds, prevPhones]
          );
        }
        await client.query(`
          INSERT INTO analisis_marketing.leads_fastgem
            (first_name, last_name, mobile_phone, email, status, campaign, rep, created_date, extra_data)
          SELECT first_name, last_name, mobile_phone, email, status, campaign, rep, created_date, extra_data
          FROM jsonb_populate_recordset(NULL::analisis_marketing.leads_fastgem, $1::jsonb)
        `, [JSON.stringify(prevRows)]);
      }
    } else if (p === 'meta' || p === 'metaads' || p === 'meta_ads') {
      if (dates.length > 0) {
        await client.query('DELETE FROM analisis_marketing.meta_ads WHERE fecha = ANY($1::date[])', [dates]);
      }
      if (prevRows.length > 0) {
        await client.query(`
          INSERT INTO analisis_marketing.meta_ads
            (fecha, campaign, ad_name, tipo_resultado, impresiones, clics, resultados, costo, reporte_desde, reporte_hasta, extra_data, source_file)
          SELECT fecha, campaign, ad_name, tipo_resultado, impresiones, clics, resultados, costo, reporte_desde, reporte_hasta, extra_data, source_file
          FROM jsonb_populate_recordset(NULL::analisis_marketing.meta_ads, $1::jsonb)
        `, [JSON.stringify(prevRows)]);
      }
    }

    await client.query(
      'UPDATE analisis_marketing.etl_historial_cargas SET undone = TRUE, undone_at = NOW(), undone_by = $2 WHERE id = $1',
      [historyId, undoneBy || 'Administrador']
    );
    await client.query('COMMIT');
    return {
      success: true,
      id: h.id,
      platform: h.platform,
      filename: h.filename,
      restoredRows: prevRows.length,
      removedNewRows: insKeys.length || h.new_rows || 0
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Main Entry Point
 */
async function processEtlUpload({ platform, filename, csvText, xlsxBase64, customColumnMap, records, uploadedBy, pool }) {
  if (!platform) {
    throw new Error('Debe especificar la plataforma (google_ads, fastgem, ringcentral, leads_fastgem, meta)');
  }

  let rows = [];
  if (xlsxBase64) {
    const cleanB64 = String(xlsxBase64).replace(/^data:[^;]+;base64,/, '');
    rows = parseXLSXBuffer(Buffer.from(cleanB64, 'base64'));
  } else if (csvText) {
    rows = parseCSV(csvText);
  } else if (records && Array.isArray(records) && records.length > 0) {
    // If objects are passed, convert to row matrix
    const keys = Object.keys(records[0]);
    rows.push(keys);
    for (const rec of records) {
      rows.push(keys.map(k => rec[k] !== undefined && rec[k] !== null ? String(rec[k]) : ''));
    }
  } else {
    throw new Error('No se recibieron datos (csvText, xlsxBase64 o records requerido)');
  }

  if (rows.length < 2) {
    throw new Error('El archivo está vacío o solo contiene encabezados');
  }

  let normPlatform = platform.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (normPlatform === 'googleads') normPlatform = 'google_ads';
  if (normPlatform === 'fastgem_ventas') normPlatform = 'fastgem';
  if (normPlatform === 'ring_central') normPlatform = 'ringcentral';
  if (normPlatform === 'fastgem_leads') normPlatform = 'leads_fastgem';
  if (normPlatform === 'metaads' || normPlatform === 'meta_ads') normPlatform = 'meta';

  const detectedPlatform = detectPlatformFromHeaders(rows[0] || []);
  if (detectedPlatform && PLATFORM_SCHEMAS[detectedPlatform]) {
    normPlatform = detectedPlatform;
  }

  const schema = PLATFORM_SCHEMAS[normPlatform];
  if (schema && customColumnMap && typeof customColumnMap === 'object' && Object.keys(customColumnMap).length > 0) {
    rows = applyCustomColumnMapToRows(rows, schema, customColumnMap);
  }

  let result = null;
  const t0 = Date.now();

  if (normPlatform === 'google_ads' || normPlatform === 'googleads') {
    result = await processGoogleAds(rows, pool);
  } else if (normPlatform === 'fastgem' || normPlatform === 'fastgem_ventas') {
    result = await processFastgemVentas(rows, pool);
  } else if (normPlatform === 'ringcentral' || normPlatform === 'ring_central') {
    result = await processRingCentral(rows, pool);
  } else if (normPlatform === 'leads_fastgem' || normPlatform === 'fastgem_leads') {
    result = await processFastgemLeads(rows, pool);
  } else if (normPlatform === 'meta' || normPlatform === 'metaads' || normPlatform === 'meta_ads') {
    result = await processMeta(rows, pool, filename);
  } else {
    throw new Error(`Plataforma no soportada: ${platform}`);
  }

  const tipoMap = {
    google_ads: ['google_ads_campaign'],
    googleads: ['google_ads_campaign'],
    fastgem: ['fastgem_campaign'],
    fastgem_ventas: ['fastgem_campaign'],
    ringcentral: ['ringcentral_queue', 'ringcentral_to_number', 'ringcentral_to_name'],
    ring_central: ['ringcentral_queue', 'ringcentral_to_number', 'ringcentral_to_name']
  };
  if (tipoMap[normPlatform]) {
    refreshCatalogoOpciones(pool, tipoMap[normPlatform]).catch(e => console.warn('[CatalogoOpciones]', e.message));
  }

  const historyEntry = await saveEtlHistory(pool, { platform: normPlatform, filename: filename || 'upload.csv', uploadedBy, result });
  if (result && result.snapshot) delete result.snapshot;

  const durationMs = Date.now() - t0;
  return {
    success: true,
    platform: normPlatform,
    filename: filename || 'upload.csv',
    durationMs,
    historyId: historyEntry ? historyEntry.id : null,
    ...result
  };
}

/**
 * Refresca la tabla resumida analisis_marketing.etl_catalogo_opciones
 * para que los selectores de Cruce de Datos consulten en <10ms sin escanear tablas históricas.
 */
async function refreshCatalogoOpciones(pool, tipos = null) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS analisis_marketing.etl_catalogo_opciones (
      tipo VARCHAR(50) NOT NULL,
      valor TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tipo, valor)
    )
  `);

  const queries = {
    ubicacion: `
      SELECT DISTINCT TRIM(ubicacion) AS val FROM public.usuarios
      WHERE ubicacion IS NOT NULL AND TRIM(ubicacion) <> ''
    `,
    fastgem_campaign: `
      SELECT DISTINCT TRIM(COALESCE(campana_cruda, campana, extra_data->>'Campaign')) AS val
      FROM analisis_marketing.fastgem
      WHERE COALESCE(campana_cruda, campana, extra_data->>'Campaign') IS NOT NULL
        AND TRIM(COALESCE(campana_cruda, campana, extra_data->>'Campaign')) <> ''
    `,
    ringcentral_queue: `
      SELECT DISTINCT TRIM(COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda)) AS val
      FROM analisis_marketing.ring_central
      WHERE COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda) IS NOT NULL
        AND TRIM(COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda)) NOT IN ('-', '')
    `,
    ringcentral_to_number: `
      SELECT DISTINCT TRIM(COALESCE(para_numero, extra_data->>'To Number')) AS val
      FROM analisis_marketing.ring_central
      WHERE COALESCE(para_numero, extra_data->>'To Number') IS NOT NULL
        AND TRIM(COALESCE(para_numero, extra_data->>'To Number')) <> ''
    `,
    ringcentral_to_name: `
      SELECT DISTINCT TRIM(COALESCE(extra_data->>'To Name', extra_data->>'Name', nombre, res_por)) AS val
      FROM analisis_marketing.ring_central
      WHERE COALESCE(extra_data->>'To Name', extra_data->>'Name', nombre, res_por) IS NOT NULL
        AND TRIM(COALESCE(extra_data->>'To Name', extra_data->>'Name', nombre, res_por)) <> ''
    `,
    ringcentral_queue_number: `
      SELECT queue || '|||' || num AS val FROM (
        SELECT queue, num,
               ROW_NUMBER() OVER (
                 PARTITION BY queue
                 ORDER BY (CASE WHEN length(regexp_replace(num, '[^0-9]', '', 'g')) >= 10 THEN 0 ELSE 1 END), cnt DESC
               ) AS rn
        FROM (
          SELECT TRIM(COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda)) AS queue,
                 TRIM(COALESCE(para_numero, extra_data->>'To Number')) AS num,
                 COUNT(*)::int AS cnt
          FROM analisis_marketing.ring_central
          WHERE COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda) IS NOT NULL
            AND TRIM(COALESCE(extra_data->>'Queue', extra_data->>'Cola', campana_cruda)) NOT IN ('-', '')
            AND COALESCE(para_numero, extra_data->>'To Number') IS NOT NULL
            AND TRIM(COALESCE(para_numero, extra_data->>'To Number')) <> ''
          GROUP BY 1, 2
        ) g
      ) t WHERE rn = 1
    `,
    google_ads_campaign: `
      SELECT DISTINCT val FROM (
        SELECT TRIM(COALESCE(NULLIF(TRIM(campana), ''), NULLIF(TRIM(extra_data->>'Campaña'), ''), NULLIF(TRIM(extra_data->>'Campaign Name'), ''), campana_ad)) AS val
        FROM analisis_marketing.google_ads
        WHERE COALESCE(NULLIF(TRIM(campana), ''), NULLIF(TRIM(extra_data->>'Campaña'), ''), NULLIF(TRIM(extra_data->>'Campaign Name'), ''), campana_ad) IS NOT NULL
        UNION
        SELECT TRIM(campaign) AS val
        FROM analisis_marketing.meta_ads
        WHERE campaign IS NOT NULL AND TRIM(campaign) <> ''
      ) all_ads
      WHERE val IS NOT NULL AND val <> ''
    `,
    google_ads_adgroup: `
      SELECT DISTINCT TRIM(campana_ad) AS val
      FROM analisis_marketing.google_ads
      WHERE campana_ad IS NOT NULL AND TRIM(campana_ad) <> ''
    `,
    meta_ads_ad_name: `
      SELECT DISTINCT TRIM(ad_name) AS val
      FROM analisis_marketing.meta_ads
      WHERE ad_name IS NOT NULL AND TRIM(ad_name) <> ''
    `
  };

  const targetTipos = Array.isArray(tipos) && tipos.length ? tipos : Object.keys(queries);
  for (const tipo of targetTipos) {
    const q = queries[tipo];
    if (!q) continue;
    await pool.query(`DELETE FROM analisis_marketing.etl_catalogo_opciones WHERE tipo = $1`, [tipo]);
    await pool.query(`
      INSERT INTO analisis_marketing.etl_catalogo_opciones (tipo, valor, updated_at)
      SELECT $1, sub.val, NOW()
      FROM (${q}) sub
      WHERE sub.val IS NOT NULL AND sub.val <> ''
      ON CONFLICT (tipo, valor) DO UPDATE SET updated_at = NOW()
    `, [tipo]);
  }
}

module.exports = {
  parseCSV,
  parseDateUniversal,
  findColIndexPriority,
  META_CAMPAIGN_PREFIX,
  analyzeEtlData,
  processEtlUpload,
  processGoogleAds,
  processFastgemVentas,
  processRingCentral,
  processFastgemLeads,
  processMeta,
  refreshCatalogoOpciones,
  listEtlHistory,
  undoEtlUpload
};
