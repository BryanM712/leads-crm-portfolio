/* ==========================================================================
   Exportación Excel (.xlsx de 2 hojas con fórmulas vinculadas) para Dashboard Hub
   - Hoja 1 ("Resumen"): Tablas / series del gráfico o dashboard con fórmulas
     en vivo (=SUMIFS, =SUM, =IFERROR) que apuntan a la Hoja 2 ("Registros")
     y filas finales de conciliación:
       1) Total (Suma del Gráfico)        -> =SUM(...)
       2) Total (Hoja Registros)          -> =SUM(Registros!...)
       3) Diferencia (Resumen - Registros)-> =TotalResumen - TotalRegistros
   - Hoja 2 ("Registros"): Todos los registros filtrados de donde sale la
     información, con su fila final de Total (=SUM(...)).
   ========================================================================== */
(function () {
  const DL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const cleanHeader = (s) => String(s ?? '').replace(/[▼▲↑↓]/g, '').replace(/\s+/g, ' ').trim();
  const norm = (s) => cleanHeader(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  let activeGetRecords = null;
  let activeGetTables = null;
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
    document.addEventListener('click', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
    document.addEventListener('keydown', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
  }

  function parseCellNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (!s || /^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) return null;
    let clean = s.replace(/[$€£%\s↑↓▲▼+]/g, '');
    if (!clean || clean === '-' || clean === '—') return null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(clean)) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d+,\d+$/.test(clean)) {
      clean = clean.replace(',', '.');
    } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(clean)) {
      clean = clean.replace(/,/g, '');
    }
    if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
    const n = Number(clean);
    return Number.isFinite(n) ? n : null;
  }

  function toCellVal(v) {
    if (v == null) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? v : '';
    const n = parseCellNum(v);
    return n !== null ? n : String(v);
  }

  function csvCell(v) {
    const s = String(v ?? '').replace(/\r?\n/g, ' ').trim();
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCSV(tables) {
    const lines = [];
    tables.filter(Boolean).forEach((t, i) => {
      if (i) lines.push('');
      if (t.title) lines.push(csvCell(t.title));
      if (t.cols && t.cols.length) lines.push(t.cols.map(csvCell).join(','));
      (t.rows || []).forEach((r) => lines.push(r.map(csvCell).join(',')));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  // ---------- Helpers OpenXML (.xlsx) & ZIP ----------
  function colLetter(idx0) {
    let n = idx0 + 1, s = '';
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function xmlEsc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function strToUtf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  function makeZip(entries) {
    const files = entries.map((e) => {
      const nameBytes = strToUtf8(e.name);
      const dataBytes = typeof e.data === 'string' ? strToUtf8(e.data) : e.data;
      return { nameBytes, dataBytes, crc: crc32(dataBytes) };
    });
    let localSize = 0, cdSize = 0;
    files.forEach((f) => {
      f.offset = localSize;
      localSize += 30 + f.nameBytes.length + f.dataBytes.length;
      cdSize += 46 + f.nameBytes.length;
    });
    const buf = new Uint8Array(localSize + cdSize + 22);
    const dv = new DataView(buf.buffer);
    let p = 0;
    files.forEach((f) => {
      dv.setUint32(p, 0x04034b50, true);
      dv.setUint16(p + 4, 20, true);
      dv.setUint16(p + 6, 0x0800, true); // UTF-8
      dv.setUint16(p + 8, 0, true);      // STORE
      dv.setUint16(p + 10, 0, true);
      dv.setUint16(p + 12, 0x21, true);
      dv.setUint32(p + 14, f.crc, true);
      dv.setUint32(p + 18, f.dataBytes.length, true);
      dv.setUint32(p + 22, f.dataBytes.length, true);
      dv.setUint16(p + 26, f.nameBytes.length, true);
      dv.setUint16(p + 28, 0, true);
      buf.set(f.nameBytes, p + 30);
      buf.set(f.dataBytes, p + 30 + f.nameBytes.length);
      p += 30 + f.nameBytes.length + f.dataBytes.length;
    });
    const cdOffset = p;
    files.forEach((f) => {
      dv.setUint32(p, 0x02014b50, true);
      dv.setUint16(p + 4, 20, true);
      dv.setUint16(p + 6, 20, true);
      dv.setUint16(p + 8, 0x0800, true);
      dv.setUint16(p + 10, 0, true);
      dv.setUint16(p + 12, 0, true);
      dv.setUint16(p + 14, 0x21, true);
      dv.setUint32(p + 16, f.crc, true);
      dv.setUint32(p + 20, f.dataBytes.length, true);
      dv.setUint32(p + 24, f.dataBytes.length, true);
      dv.setUint16(p + 28, f.nameBytes.length, true);
      dv.setUint16(p + 30, 0, true);
      dv.setUint16(p + 32, 0, true);
      dv.setUint16(p + 34, 0, true);
      dv.setUint16(p + 36, 0, true);
      dv.setUint32(p + 38, 0, true);
      dv.setUint32(p + 42, f.offset, true);
      buf.set(f.nameBytes, p + 46);
      p += 46 + f.nameBytes.length;
    });
    dv.setUint32(p, 0x06054b50, true);
    dv.setUint16(p + 4, 0, true);
    dv.setUint16(p + 6, 0, true);
    dv.setUint16(p + 8, files.length, true);
    dv.setUint16(p + 10, files.length, true);
    dv.setUint32(p + 12, cdSize, true);
    dv.setUint32(p + 16, cdOffset, true);
    dv.setUint16(p + 20, 0, true);
    return buf;
  }

  // Convierte etiquetas cortas ("2 nov", "15 oct") a "YYYY-MM-DD" si Registros usa fechas ISO
  const MONTHS_ES = { ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dic: '12' };
  function normalizeShortDate(val, refYear) {
    if (typeof val !== 'string') return val;
    const m = /^(\d{1,2})\s*(?:de\s*)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\.?(\s+\d{4})?$/i.exec(val.trim());
    if (!m) return val;
    const day = String(m[1]).padStart(2, '0');
    const mon = MONTHS_ES[m[2].toLowerCase()];
    const yr = m[3] ? m[3].trim() : String(refYear || 2026);
    return `${yr}-${mon}-${day}`;
  }

  // Alias de métricas aditivas entre Resumen y Registros
  const METRIC_ALIASES = {
    'ventas': ['ventas', 'productos', 'cant. productos'],
    'llamadas': ['llamadas'],
    'costo': ['costo'],
    'llamadas contestadas': ['llamadas contestadas', 'answered'],
    'answered': ['answered', 'llamadas contestadas'],
    'llamadas perdidas': ['llamadas perdidas'],
    'impresiones': ['impresiones'],
    'clics': ['clics'],
    'clientes': ['clientes'],
    'productos': ['productos', 'ventas'],
    'cant. productos': ['productos', 'ventas'],
    'created': ['created'],
    'converted': ['converted'],
    'no converted': ['no converted'],
    'no convertidos (created - converted)': ['no converted'],
    'duracion (s)': ['duracion (s)'],
  };

  // Definiciones de métricas de razón (numerador / denominador)
  const RATIO_DEFS = {
    'cpc': { num: 'costo', den: 'clics', pct: false },
    'costo / llamada': { num: 'costo', den: 'llamadas', pct: false },
    'costo / venta': { num: 'costo', den: 'ventas', pct: false },
    '% contestacion': { num: 'llamadas contestadas', den: 'llamadas', pct: true, cap100: true },
    '% ctr': { num: 'clics', den: 'impresiones', pct: true },
    '% conversion': { num: 'ventas', den: 'llamadas', pct: true },
    'conversion': { num: 'ventas', den: 'answered', pct: true },
    'conversion leads': { num: 'converted', den: 'created', pct: true },
  };

  const DIM_ALIASES = {
    'fecha': ['fecha', 'wo sale date'],
    'wo sale date': ['wo sale date', 'fecha'],
    'categoria': ['fecha', 'cuenta', 'campana', 'lead rep', 'rep'],
    'cuenta': ['cuenta', 'cuentas'],
    'cuentas': ['cuentas', 'cuenta'],
    'campana': ['campana', 'campaign'],
    'campaign': ['campaign', 'campana'],
    'queue': ['queue'],
    'lead rep': ['lead rep'],
    'rep': ['rep'],
    'proveedor': ['proveedor'],
    'tipo de llamada': ['tipo de llamada'],
    'state': ['state', 'us state'],
    'ubicacion ciudad': ['ubicacion ciudad', 'ciudad'],
    'package': ['package'],
    'wo status': ['wo status'],
  };

  function findRegMetricCol(colName, regColMap, tableTitle) {
    let key = norm(colName);
    if ((key === 'cantidad / valor' || key === 'valor') && tableTitle) {
      const tNorm = norm(tableTitle);
      const candidates = Object.keys(METRIC_ALIASES).sort((a, b) => b.length - a.length);
      const hit = candidates.find((c) => tNorm.includes(c));
      if (hit) key = hit;
    }
    const targets = METRIC_ALIASES[key] || [key];
    for (const t of targets) {
      if (regColMap.has(t)) return regColMap.get(t);
    }
    return null;
  }

  function findRegRatioDef(colName, tableTitle) {
    let key = norm(colName);
    if ((key === 'cantidad / valor' || key === 'valor') && tableTitle) {
      const tNorm = norm(tableTitle);
      const candidates = Object.keys(RATIO_DEFS).sort((a, b) => b.length - a.length);
      const hit = candidates.find((c) => tNorm.includes(c));
      if (hit) key = hit;
    }
    return RATIO_DEFS[key] || null;
  }

  function findRegDimCol(dimHeader, sampleVals, regCols, regRows, regColMap) {
    const key = norm(dimHeader);
    const candidates = DIM_ALIASES[key] || [key];
    for (const c of candidates) {
      if (regColMap.has(c)) {
        const info = regColMap.get(c);
        if (!sampleVals.length || sampleVals.some((v) => info.valSet.has(String(v).toUpperCase()))) return info;
      }
    }
    // Búsqueda por coincidencia de valores en las columnas de Registros
    let best = null, bestHits = 0;
    regCols.forEach((_, idx) => {
      const info = regColMap.get(norm(regCols[idx]));
      if (!info) return;
      const hits = sampleVals.filter((v) => info.valSet.has(String(v).toUpperCase()) || info.hasSubstr(String(v))).length;
      if (hits > bestHits) { bestHits = hits; best = info; }
    });
    return bestHits > 0 ? best : null;
  }

  function buildSheetXml(aoaRows) {
    const rowsXml = [];
    const colWidths = [];
    aoaRows.forEach((row, rIdx) => {
      if (!row || !row.length) return;
      const rNum = rIdx + 1;
      const cellsXml = [];
      row.forEach((cellObj, cIdx) => {
        if (cellObj == null) return;
        const ref = `${colLetter(cIdx)}${rNum}`;
        const isObj = typeof cellObj === 'object' && cellObj !== null && ('v' in cellObj || 'f' in cellObj);
        const rawVal = isObj ? cellObj.v : cellObj;
        const formula = isObj && cellObj.f ? String(cellObj.f).replace(/^=/, '') : null;
        const styleId = isObj && cellObj.s != null ? cellObj.s : 0;
        const sAttr = styleId ? ` s="${styleId}"` : '';
        const textLen = String(rawVal ?? formula ?? '').length;
        colWidths[cIdx] = Math.min(44, Math.max(colWidths[cIdx] || 11, textLen + 3));

        const numVal = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : parseCellNum(rawVal);
        if (formula) {
          const vTag = numVal !== null ? `<v>${numVal}</v>` : '';
          cellsXml.push(`<c r="${ref}"${sAttr}><f>${xmlEsc(formula)}</f>${vTag}</c>`);
        } else if (numVal !== null && typeof rawVal !== 'string') {
          cellsXml.push(`<c r="${ref}"${sAttr}><v>${numVal}</v></c>`);
        } else if (numVal !== null && !/^0\d+$/.test(String(rawVal).trim())) {
          cellsXml.push(`<c r="${ref}"${sAttr}><v>${numVal}</v></c>`);
        } else {
          const str = String(rawVal ?? '');
          if (!str && !styleId) return;
          cellsXml.push(`<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xmlEsc(str)}</t></is></c>`);
        }
      });
      if (cellsXml.length) rowsXml.push(`<row r="${rNum}">${cellsXml.join('')}</row>`);
    });
    const colsXml = colWidths.length
      ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}<sheetData>${rowsXml.join('')}</sheetData></worksheet>`;
  }

  function buildWorkbookBytes(summaryTables, recordsTable) {
    // 1. Preparar Hoja 2 ("Registros")
    let reg = recordsTable;
    if (!reg || !Array.isArray(reg.cols) || !reg.cols.length) {
      const fallback = summaryTables[summaryTables.length - 1] || { title: 'Registros', cols: ['Dato'], rows: [] };
      reg = { title: fallback.title || 'Registros', cols: fallback.cols || [], rows: fallback.rows || [] };
    }
    const regCols = reg.cols.map(cleanHeader);
    const regRows = (reg.rows || []).filter((r) => Array.isArray(r) && String(r[0] ?? '').trim().toLowerCase() !== 'total');
    const lastRegRow = Math.max(2, 1 + regRows.length);

    let refYear = 2026;
    for (const r of regRows) {
      const m = /^(\d{4})-\d{2}-\d{2}$/.exec(String(r[0] || '').trim());
      if (m) { refYear = Number(m[1]); break; }
    }

    const regColMap = new Map();
    regCols.forEach((cName, idx) => {
      const k = norm(cName);
      const valSet = new Set();
      let hasCommaList = false;
      let numericCount = 0;
      regRows.forEach((r) => {
        const v = r[idx];
        if (v != null && v !== '') {
          const sv = String(v).trim();
          valSet.add(sv.toUpperCase());
          if (sv.includes(',')) hasCommaList = true;
          if (typeof v === 'number' || parseCellNum(sv) !== null) numericCount++;
        }
      });
      const info = {
        idx,
        letter: colLetter(idx),
        name: cName,
        norm: k,
        valSet,
        hasCommaList,
        isNumeric: regRows.length > 0 ? numericCount >= regRows.length * 0.6 : METRIC_ALIASES[k] != null,
        hasSubstr: (needle) => {
          if (!hasCommaList || !needle) return false;
          const up = String(needle).toUpperCase();
          for (const item of valSet) { if (item.includes(up)) return true; }
          return false;
        },
      };
      if (!regColMap.has(k)) regColMap.set(k, info);
    });

    const regAoa = [];
    // Fila 1 de Registros: Encabezados
    regAoa.push(regCols.map((c) => ({ v: c, s: 1 })));
    // Filas 2..lastRegRow: Datos
    if (regRows.length) {
      regRows.forEach((r) => regAoa.push(r.map((cell) => ({ v: toCellVal(cell), s: 0 }))));
    } else {
      regAoa.push(regCols.map((_, i) => ({ v: i === 0 ? 'Sin registros' : 0, s: 0 })));
    }
    // Fila final de Total en Hoja Registros
    const regTotRow = regCols.map((_, idx) => {
      if (idx === 0) return { v: 'Total', s: 2 };
      const info = regColMap.get(norm(regCols[idx]));
      if (info && info.isNumeric && info.norm !== 'hora') {
        const L = colLetter(idx);
        const sumVal = regRows.reduce((acc, r) => acc + (parseCellNum(r[idx]) || 0), 0);
        return { f: `SUM(${L}2:${L}${lastRegRow})`, v: +sumVal.toFixed(2), s: 2 };
      }
      return { v: '', s: 2 };
    });
    regAoa.push(regTotRow);

    // 2. Preparar Hoja 1 ("Resumen") con fórmulas vinculadas a "Registros"
    const resAoa = [];
    summaryTables.filter(Boolean).forEach((t, tIdx) => {
      if (tIdx > 0) resAoa.push([]);
      if (t.title) resAoa.push([{ v: cleanHeader(t.title), s: 3 }]);

      const cols = (t.cols || []).map(cleanHeader);
      const rawRows = (t.rows || []).filter((r) => Array.isArray(r) && String(r[0] ?? '').trim().toLowerCase() !== 'total');
      if (!cols.length) return;

      const headerRowNum = resAoa.length + 1;
      resAoa.push(cols.map((c) => ({ v: c, s: 1 })));
      if (!rawRows.length) return;

      const c0Norm = norm(cols[0]);
      const isKpiTable = (c0Norm === 'indicador' || c0Norm === 'metrica') && cols.length >= 2;

      if (isKpiTable) {
        // Tabla de KPIs (columna A = nombre del indicador, columna B = Periodo actual / Valor con fórmula a Registros)
        rawRows.forEach((r) => {
          const indName = String(r[0] ?? '').trim();
          const mInfo = findRegMetricCol(indName, regColMap, t.title);
          const rDef = !mInfo ? findRegRatioDef(indName, t.title) : null;
          const rowCells = cols.map((_, cIdx) => ({ v: toCellVal(r[cIdx]), s: 0 }));

          if (mInfo) {
            const L = mInfo.letter;
            rowCells[1] = { f: `SUM(Registros!$${L}$2:$${L}$${lastRegRow})`, v: toCellVal(r[1]), s: 0 };
          } else if (rDef) {
            const numI = findRegMetricCol(rDef.num, regColMap, '');
            const denI = findRegMetricCol(rDef.den, regColMap, '');
            if (numI && denI) {
              const mult = rDef.pct ? '*100' : '';
              const expr = `IFERROR(SUM(Registros!$${numI.letter}$2:$${numI.letter}$${lastRegRow})/SUM(Registros!$${denI.letter}$2:$${denI.letter}$${lastRegRow})${mult},0)`;
              rowCells[1] = { f: rDef.cap100 ? `MIN(100,${expr})` : expr, v: toCellVal(r[1]), s: 0 };
            }
          }
          resAoa.push(rowCells);
        });
        return;
      }

      // Normalizar fechas cortas ("2 nov" -> "2026-11-02") si Registros tiene columna Fecha ISO
      const hasIsoFechaInReg = regColMap.has('fecha') || regColMap.has('wo sale date');
      const rows = rawRows.map((r) => {
        const copy = r.slice();
        if (hasIsoFechaInReg && typeof copy[0] === 'string') {
          copy[0] = normalizeShortDate(copy[0], refYear);
        }
        return copy;
      });

      // Detectar columna(s) de dimensión en Resumen -> Registros
      const sampleDim0 = rows.map((r) => r[0]).filter((v) => v != null && v !== '');
      const dim0Info = findRegDimCol(cols[0], sampleDim0, regCols, regRows, regColMap);
      let dim1Info = null;
      if (cols.length > 2) {
        const c1Norm = norm(cols[1]);
        if (DIM_ALIASES[c1Norm] && !METRIC_ALIASES[c1Norm] && !RATIO_DEFS[c1Norm]) {
          const sampleDim1 = rows.map((r) => r[1]).filter((v) => v != null && v !== '');
          dim1Info = findRegDimCol(cols[1], sampleDim1, regCols, regRows, regColMap);
          if (dim1Info && dim0Info && dim1Info.idx === dim0Info.idx) dim1Info = null;
        }
      }

      // Mapear cada columna de Resumen a su métrica o serie en Registros
      const defaultMetricInfo = findRegMetricCol('answered', regColMap, t.title) || findRegMetricCol('ventas', regColMap, t.title);
      const colSpecs = cols.map((cName, cIdx) => {
        if (cIdx === 0 || (dim1Info && cIdx === 1)) return { kind: 'dim' };
        const cNorm = norm(cName);
        if (cNorm === '% part.' || cNorm === '% productos' || cNorm === 'porc. ordenes') {
          return { kind: 'part', valColIdx: cIdx - 1 };
        }
        if (cNorm.includes('%') && cNorm.includes('delta') || cName.includes('Δ')) {
          return { kind: 'delta' };
        }
        const mInfo = findRegMetricCol(cName, regColMap, t.title);
        if (mInfo) return { kind: 'metric', mInfo };

        const rDef = findRegRatioDef(cName, t.title);
        if (rDef) {
          const numI = findRegMetricCol(rDef.num, regColMap, '');
          const denI = findRegMetricCol(rDef.den, regColMap, '');
          if (numI && denI) return { kind: 'ratio', rDef, numI, denI };
        }

        // Serie apilada donde el encabezado de columna es una Cuenta / Campaña / Lead Rep
        if (defaultMetricInfo) {
          for (const dKey of ['cuenta', 'cuentas', 'campana', 'campaign', 'lead rep']) {
            const dInfo = regColMap.get(dKey);
            if (dInfo && dInfo.valSet.has(cName.toUpperCase())) {
              return { kind: 'entity_series', mInfo: defaultMetricInfo, entDimInfo: dInfo };
            }
          }
        }
        if (cNorm === 'total' && cIdx > 1) {
          return { kind: 'row_total', fromColIdx: 1, toColIdx: cIdx - 1 };
        }
        return { kind: 'plain' };
      });

      const firstDataRow = resAoa.length + 1;
      const lastDataRow = firstDataRow + rows.length - 1;
      const totResumenRow = lastDataRow + 1;
      const totRegistrosRow = lastDataRow + 2;

      rows.forEach((r, rOffset) => {
        const curRow = firstDataRow + rOffset;
        const rowCells = cols.map((_, cIdx) => {
          const spec = colSpecs[cIdx];
          const rawV = toCellVal(r[cIdx]);
          if (spec.kind === 'dim' || spec.kind === 'plain' || spec.kind === 'delta') {
            return { v: rawV, s: 0 };
          }
          if (spec.kind === 'part' && spec.valColIdx >= 0) {
            const vLet = colLetter(spec.valColIdx);
            return { f: `IFERROR(${vLet}${curRow}/${vLet}$${totResumenRow}*100,0)`, v: rawV, s: 0 };
          }
          if (spec.kind === 'row_total') {
            return { f: `SUM(${colLetter(spec.fromColIdx)}${curRow}:${colLetter(spec.toColIdx)}${curRow})`, v: rawV, s: 0 };
          }
          if (spec.kind === 'metric' && dim0Info) {
            const mL = spec.mInfo.letter;
            const d0L = dim0Info.letter;
            const crit0 = dim0Info.hasCommaList ? `"*"&$A${curRow}&"*"` : `$A${curRow}`;
            if (dim1Info) {
              const d1L = dim1Info.letter;
              return { f: `SUMIFS(Registros!$${mL}$2:$${mL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0},Registros!$${d1L}$2:$${d1L}$${lastRegRow},$B${curRow})`, v: rawV, s: 0 };
            }
            return { f: `SUMIFS(Registros!$${mL}$2:$${mL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0})`, v: rawV, s: 0 };
          }
          if (spec.kind === 'entity_series' && dim0Info) {
            const mL = spec.mInfo.letter;
            const d0L = dim0Info.letter;
            const eL = spec.entDimInfo.letter;
            const cLet = colLetter(cIdx);
            return { f: `SUMIFS(Registros!$${mL}$2:$${mL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},$A${curRow},Registros!$${eL}$2:$${eL}$${lastRegRow},${cLet}$${headerRowNum})`, v: rawV, s: 0 };
          }
          if (spec.kind === 'ratio' && dim0Info) {
            const nL = spec.numI.letter;
            const dL = spec.denI.letter;
            const d0L = dim0Info.letter;
            const crit0 = dim0Info.hasCommaList ? `"*"&$A${curRow}&"*"` : `$A${curRow}`;
            const mult = spec.rDef.pct ? '*100' : '';
            const numSum = dim1Info
              ? `SUMIFS(Registros!$${nL}$2:$${nL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0},Registros!$${dim1Info.letter}$2:$${dim1Info.letter}$${lastRegRow},$B${curRow})`
              : `SUMIFS(Registros!$${nL}$2:$${nL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0})`;
            const denSum = dim1Info
              ? `SUMIFS(Registros!$${dL}$2:$${dL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0},Registros!$${dim1Info.letter}$2:$${dim1Info.letter}$${lastRegRow},$B${curRow})`
              : `SUMIFS(Registros!$${dL}$2:$${dL}$${lastRegRow},Registros!$${d0L}$2:$${d0L}$${lastRegRow},${crit0})`;
            const expr = `IFERROR(${numSum}/${denSum}${mult},0)`;
            return { f: spec.rDef.cap100 ? `MIN(100,${expr})` : expr, v: rawV, s: 0 };
          }
          return { v: rawV, s: 0 };
        });
        resAoa.push(rowCells);
      });

      // Filas de conciliación al final de la tabla de Resumen:
      // 1) Total (Suma del Gráfico)
      // 2) Total (Hoja Registros)
      // 3) Diferencia (Resumen - Registros)
      let hasAnyRegLink = false;
      const totResCells = cols.map((_, cIdx) => {
        if (cIdx === 0) return { v: 'Total (Suma del Gráfico)', s: 2 };
        const spec = colSpecs[cIdx];
        const cLet = colLetter(cIdx);
        const colNums = rows.map((r) => parseCellNum(r[cIdx])).filter((n) => n !== null);
        if (spec.kind === 'metric' || spec.kind === 'entity_series' || spec.kind === 'row_total') {
          hasAnyRegLink = true;
          const sumV = colNums.reduce((a, b) => a + b, 0);
          return { f: `SUM(${cLet}${firstDataRow}:${cLet}${lastDataRow})`, v: +sumV.toFixed(2), s: 2 };
        }
        if (spec.kind === 'part') {
          return { f: `SUM(${cLet}${firstDataRow}:${cLet}${lastDataRow})`, v: 100, s: 2 };
        }
        if (spec.kind === 'ratio') {
          hasAnyRegLink = true;
          const nL = spec.numI.letter, dL = spec.denI.letter;
          const mult = spec.rDef.pct ? '*100' : '';
          const expr = `IFERROR(SUM(Registros!$${nL}$2:$${nL}$${lastRegRow})/SUM(Registros!$${dL}$2:$${dL}$${lastRegRow})${mult},0)`;
          return { f: spec.rDef.cap100 ? `MIN(100,${expr})` : expr, v: colNums[0] || 0, s: 2 };
        }
        if (colNums.length === rows.length && spec.kind !== 'delta') {
          const sumV = colNums.reduce((a, b) => a + b, 0);
          return { f: `SUM(${cLet}${firstDataRow}:${cLet}${lastDataRow})`, v: +sumV.toFixed(2), s: 2 };
        }
        return { v: '', s: 2 };
      });
      resAoa.push(totResCells);

      if (hasAnyRegLink) {
        const totRegCells = cols.map((_, cIdx) => {
          if (cIdx === 0) return { v: 'Total (Hoja Registros)', s: 2 };
          const spec = colSpecs[cIdx];
          const cLet = colLetter(cIdx);
          if (spec.kind === 'metric') {
            const mL = spec.mInfo.letter;
            const sumV = regRows.reduce((a, r) => a + (parseCellNum(r[spec.mInfo.idx]) || 0), 0);
            return { f: `SUM(Registros!$${mL}$2:$${mL}$${lastRegRow})`, v: +sumV.toFixed(2), s: 2 };
          }
          if (spec.kind === 'entity_series') {
            const mL = spec.mInfo.letter;
            const eL = spec.entDimInfo.letter;
            return { f: `SUMIFS(Registros!$${mL}$2:$${mL}$${lastRegRow},Registros!$${eL}$2:$${eL}$${lastRegRow},${cLet}$${headerRowNum})`, v: totResCells[cIdx].v || 0, s: 2 };
          }
          if (spec.kind === 'row_total') {
            return { f: `SUM(${colLetter(spec.fromColIdx)}${totRegistrosRow}:${colLetter(spec.toColIdx)}${totRegistrosRow})`, v: totResCells[cIdx].v || 0, s: 2 };
          }
          if (spec.kind === 'ratio') {
            const nL = spec.numI.letter, dL = spec.denI.letter;
            const mult = spec.rDef.pct ? '*100' : '';
            const expr = `IFERROR(SUM(Registros!$${nL}$2:$${nL}$${lastRegRow})/SUM(Registros!$${dL}$2:$${dL}$${lastRegRow})${mult},0)`;
            return { f: spec.rDef.cap100 ? `MIN(100,${expr})` : expr, v: totResCells[cIdx].v || 0, s: 2 };
          }
          return { v: '', s: 2 };
        });
        resAoa.push(totRegCells);

        const diffCells = cols.map((_, cIdx) => {
          if (cIdx === 0) return { v: 'Diferencia (Resumen - Registros)', s: 2 };
          const spec = colSpecs[cIdx];
          const cLet = colLetter(cIdx);
          if (spec.kind === 'metric' || spec.kind === 'entity_series' || spec.kind === 'row_total' || spec.kind === 'ratio') {
            return { f: `${cLet}${totResumenRow}-${cLet}${totRegistrosRow}`, v: 0, s: 2 };
          }
          return { v: '', s: 2 };
        });
        resAoa.push(diffCells);
      }
    });

    const sheet1Xml = buildSheetXml(resAoa);
    const sheet2Xml = buildSheetXml(regAoa);

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Resumen" sheetId="1" r:id="rId1"/>
    <sheet name="Registros" sheetId="2" r:id="rId2"/>
  </sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="double"><color rgb="FF94A3B8"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

    return makeZip([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: relsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
      { name: 'xl/styles.xml', data: stylesXml },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
      { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml },
    ]);
  }

  function resolveRecords(explicitRecords, tables) {
    if (explicitRecords && Array.isArray(explicitRecords.cols)) return explicitRecords;
    if (typeof explicitRecords === 'function') {
      const r = explicitRecords();
      if (r && Array.isArray(r.cols)) return r;
    }
    if (typeof activeGetRecords === 'function') {
      const r = activeGetRecords();
      if (r && Array.isArray(r.cols)) return r;
    }
    if (typeof activeGetTables === 'function') {
      const all = activeGetTables() || [];
      if (all.length > 1) return all[all.length - 1];
    }
    return (tables && tables[tables.length - 1]) || { title: 'Registros', cols: ['Dato'], rows: [] };
  }

  function download(name, tables, records) {
    const cleanName = (String(name || 'datos').replace(/[^\w\u00C0-\u024F\- .]+/g, '_').replace(/\.(csv|xlsx)$/i, '').trim() || 'datos') + '.xlsx';
    const recTable = resolveRecords(records, tables);
    const bytes = buildWorkbookBytes(tables || [], recTable);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function tableData(table, title) {
    const cols = [...table.querySelectorAll('thead th')].map((th) => cleanHeader(txt(th)));
    const rows = [...table.querySelectorAll('tbody tr, tfoot tr')].map((tr) => [...tr.querySelectorAll('th,td')].map(txt)).filter((r) => r.length);
    return { title, cols, rows };
  }

  function chartData(inst, title) {
    const opt = inst.getOption() || {};
    const series = (opt.series || []).filter((s) => s && s.type !== 'custom' && Array.isArray(s.data) && s.data.length);
    if (!series.length) return [];
    if (series[0].type === 'pie') return [{ title, cols: ['Categoría', series[0].name || 'Valor'], rows: series[0].data.filter((d) => d && d.name != null).map((d) => [d.name, d.value]) }];
    if (series[0].type === 'heatmap') {
      const xs = (opt.xAxis && opt.xAxis[0] && opt.xAxis[0].data) || [];
      const ys = (opt.yAxis && opt.yAxis[0] && opt.yAxis[0].data) || [];
      const m = ys.map(() => xs.map(() => ''));
      series[0].data.forEach((d) => { const v = d && (d.value || d); if (Array.isArray(v) && m[v[1]]) m[v[1]][v[0]] = v[2]; });
      return [{ title, cols: ['Día / Hora', ...xs], rows: ys.map((y, j) => [y, ...m[j]]) }];
    }
    const xa = opt.xAxis && opt.xAxis[0], ya = opt.yAxis && opt.yAxis[0];
    const cats = (xa && xa.data) || (ya && ya.data) || [];
    const valOf = (d) => { const v = d && typeof d === 'object' && 'value' in d ? d.value : d; return Array.isArray(v) ? v[v.length - 1] : v; };
    return [{ title, cols: ['Categoría', ...series.map((s, i) => cleanHeader(s.name || `Serie ${i + 1}`))], rows: cats.map((c, i) => [c, ...series.map((s) => valOf(s.data[i]))]) }];
  }

  function exportCard(card) {
    const title = card.querySelector('.card-h h3') ? txt(card.querySelector('.card-h h3')) : 'Datos';
    const tables = [...card.querySelectorAll('table')];
    let out = tables.length ? tables.map((t) => tableData(t, title)) : [];
    if (!out.length && window.echarts) card.querySelectorAll('.chart').forEach((el) => { const inst = echarts.getInstanceByDom(el); if (inst) out = out.concat(chartData(inst, title)); });
    if (!out.length) return;
    const sub = card.querySelector('.card-h p');
    if (sub && out[0]) out[0].title = `${title} · ${txt(sub)}`;
    download(`${title} ${new Date().toISOString().slice(0, 10)}`, out);
  }

  function decorate(root = document) {
    root.querySelectorAll('.kpi [data-csv], .kpi2 [data-csv], .kpi .csv-card-btn, .kpi2 .csv-card-btn, .kpi .csv-btn, .kpi2 .csv-btn').forEach((el) => el.remove());
    root.querySelectorAll('.card').forEach((card) => {
      if (card.classList.contains('kpi') || card.classList.contains('kpi2') || card.classList.contains('side-card')) return;
      const h = card.querySelector(':scope > .card-h');
      if (!h || h.querySelector('[data-csv]') || !card.querySelector('.chart, table')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'icon-btn csv-card-btn';
      b.dataset.csv = '1';
      b.title = 'Descargar Excel (.xlsx: Resumen con fórmulas + Registros)';
      b.setAttribute('aria-label', 'Descargar estos datos en Excel (.xlsx)');
      b.innerHTML = DL_SVG;
      b.addEventListener('click', (e) => { e.stopPropagation(); exportCard(card); });
      let tools = h.querySelector('.card-tools, .mk-tools');
      if (!tools) {
        tools = document.createElement('div');
        tools.className = 'card-tools';
        [...h.children].slice(1).forEach((el) => tools.appendChild(el));
        h.appendChild(tools);
      }
      tools.appendChild(b);
    });
  }

  function button(getTables, getName, getRecords) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn pill csv-btn';
    b.title = 'Descargar vista actual en Excel (.xlsx: Hoja Resumen con fórmulas + Hoja Registros)';
    b.innerHTML = `${DL_SVG}<span>Descargar</span>`;
    b.addEventListener('click', () => download(typeof getName === 'function' ? getName() : getName, getTables(), typeof getRecords === 'function' ? getRecords() : getRecords));
    return b;
  }

  function place(getTables, getName, getRecords) {
    activeGetTables = getTables;
    activeGetRecords = getRecords || null;
    const s = document.getElementById('csvSlot');
    if (s) {
      s.innerHTML = '';
      s.appendChild(button(getTables, getName, getRecords));
    }
  }

  window.CSV = { button, download, toCSV, buildWorkbookBytes, decorate, place, exportCard };
})();
