/* Exportador 4 en 1 para dashboards generados en Lip:
   - CSV (.csv UTF-8 con BOM)
   - Excel (.xlsx OpenXML multi-hoja, cero dependencias externas)
   - Imagen PNG (.png alta resolución, composición en Canvas + ECharts)
   - PDF (.pdf descargable con 1 clic, PDF 1.4 con imágenes JPEG incrustadas, cero CDNs)
   100 % compatible con la CSP de hub (sin scripts externos). */
(function () {
  'use strict';

  const fmtNum = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const fmtUsd = (v) => new Intl.NumberFormat('es-CO', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(v) || 0);

  function formatearValor(v, unidad) {
    if (v == null || v === '') return '—';
    if (unidad === 'usd') return fmtUsd(v);
    if (unidad === '%') return `${fmtNum.format(Number(v) || 0)} %`;
    if (unidad === 'num' && typeof v === 'number') return fmtNum.format(v);
    return String(v);
  }

  function nombreArchivo(titulo, ext) {
    const base = String(titulo || 'dashboard-lip')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 _-]+/g, '')
      .trim().replace(/\s+/g, '_').slice(0, 60) || 'dashboard_lip';
    const fecha = new Date().toISOString().slice(0, 10);
    return `${base}_${fecha}.${ext}`;
  }

  function descargarBlob(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- 1. CSV ---------- */

  // Protege contra inyección de fórmulas al abrir en Excel/Sheets (celdas de texto que empiezan por =, +, -, @).
  function textoSeguroHoja(v) {
    const s = String(v ?? '').replace(/\r?\n/g, ' ').trim();
    return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  }

  function csvCell(v) {
    const s = typeof v === 'number' ? String(v) : textoSeguroHoja(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function tablasDesdeDashboard(datos) {
    const tablas = [];
    const bloques = Array.isArray(datos?.bloques) ? datos.bloques : [];
    for (const b of bloques) {
      if (b.tipo === 'kpi_row' && Array.isArray(b.items)) {
        tablas.push({
          titulo: b.titulo || 'Indicadores',
          cols: ['Indicador', 'Valor'],
          rows: b.items.map((it) => [it.etiqueta, formatearValor(it.valor, it.unidad)]),
        });
      } else if (b.tipo === 'chart' && Array.isArray(b.series)) {
        const cols = [b.dimension || 'Categoría', ...b.series.map((s) => s.nombre)];
        const rows = (b.categorias || []).map((cat, i) => [cat, ...b.series.map((s) => s.valores?.[i] ?? 0)]);
        tablas.push({ titulo: b.titulo || 'Gráfica', cols, rows });
      } else if (b.tipo === 'table' && Array.isArray(b.columnas)) {
        tablas.push({
          titulo: b.titulo || 'Tabla',
          cols: b.columnas.map((c) => c.etiqueta || c.clave),
          rows: (b.filas || []).map((f) => f.map((v, i) => {
            const u = b.columnas[i]?.unidad;
            return u === 'texto' ? String(v ?? '') : (typeof v === 'number' ? v : String(v ?? ''));
          })),
        });
      }
    }
    return tablas;
  }

  function exportarCSV(datos) {
    const tablas = tablasDesdeDashboard(datos);
    const lineas = [
      csvCell(datos?.titulo || 'Dashboard Lip'),
      csvCell(datos?.subtitulo || ''),
      '',
    ];
    tablas.forEach((t, idx) => {
      if (idx > 0) lineas.push('');
      if (t.titulo) lineas.push(csvCell(t.titulo));
      lineas.push(t.cols.map(csvCell).join(','));
      t.rows.forEach((r) => lineas.push(r.map(csvCell).join(',')));
    });
    const blob = new Blob(['\uFEFF' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    descargarBlob(blob, nombreArchivo(datos?.titulo, 'csv'));
  }

  /* ---------- 2. Excel (.xlsx OpenXML sin dependencias) ---------- */

  const xmlEsc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

  function colLetter(idx0) {
    let n = idx0 + 1;
    let s = '';
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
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

  const utf8 = (str) => new TextEncoder().encode(str);

  function makeZip(entries) {
    const files = entries.map((e) => {
      const nameBytes = utf8(e.name);
      const dataBytes = typeof e.data === 'string' ? utf8(e.data) : e.data;
      return { nameBytes, dataBytes, crc: crc32(dataBytes) };
    });
    let offset = 0;
    const localParts = [];
    const centralParts = [];
    for (const f of files) {
      const lh = new Uint8Array(30 + f.nameBytes.length);
      const dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint32(14, f.crc, true);
      dv.setUint32(18, f.dataBytes.length, true);
      dv.setUint32(22, f.dataBytes.length, true);
      dv.setUint16(26, f.nameBytes.length, true);
      lh.set(f.nameBytes, 30);
      localParts.push(lh, f.dataBytes);

      const ch = new Uint8Array(46 + f.nameBytes.length);
      const cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint32(16, f.crc, true);
      cdv.setUint32(20, f.dataBytes.length, true);
      cdv.setUint32(24, f.dataBytes.length, true);
      cdv.setUint16(28, f.nameBytes.length, true);
      cdv.setUint32(42, offset, true);
      ch.set(f.nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + f.dataBytes.length;
    }
    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, centralSize, true);
    edv.setUint32(16, offset, true);

    const total = offset + centralSize + 22;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of [...localParts, ...centralParts, eocd]) {
      out.set(p, pos);
      pos += p.length;
    }
    return out;
  }

  function nombreHojaUnico(titulo, usados) {
    let limpio = String(titulo || 'Hoja')
      .replace(/[\\/*?:[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Hoja';
    let candidato = limpio;
    let n = 2;
    while (usados.has(candidato.toLowerCase())) {
      candidato = `${limpio.slice(0, 25)} ${n++}`;
    }
    usados.add(candidato.toLowerCase());
    return candidato;
  }

  function sheetXml(filas) {
    const rowsXml = filas.map((fila, rIdx) => {
      const rNum = rIdx + 1;
      const cells = fila.map((val, cIdx) => {
        const ref = `${colLetter(cIdx)}${rNum}`;
        const style = rIdx === 0 ? ' s="1"' : '';
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}"${style}><v>${val}</v></c>`;
        }
        // Texto en línea (inlineStr): Excel nunca lo ejecuta como fórmula, así que aquí no se antepone el apóstrofo
        // (se vería tal cual, por ejemplo en un teléfono "+1 305…"). La protección va solo en el CSV.
        return `<c r="${ref}" t="inlineStr"${style}><is><t>${xmlEsc(val ?? '')}</t></is></c>`;
      }).join('');
      return `<row r="${rNum}">${cells}</row>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
  }

  function exportarExcel(datos) {
    const tablas = tablasDesdeDashboard(datos);
    const usados = new Set();
    const hojas = [];

    // Hoja 1: Resumen general
    const resumenFilas = [
      ['Dashboard Lip', datos?.titulo || 'Dashboard'],
      ['Periodo / Subtítulo', datos?.subtitulo || ''],
      ['Fecha de foto', datos?.generadoEn ? new Date(datos.generadoEn).toLocaleString('es-CO') : ''],
      ['Corte de datos', datos?.diaCorte || ''],
      [],
    ];
    for (const t of tablas) {
      resumenFilas.push([t.titulo]);
      resumenFilas.push(t.cols);
      t.rows.slice(0, 100).forEach((r) => resumenFilas.push(r));
      resumenFilas.push([]);
    }
    hojas.push({ nombre: nombreHojaUnico('Resumen', usados), filas: resumenFilas });

    // Hojas individuales para cada tabla/gráfica con todos los registros
    for (const t of tablas) {
      hojas.push({ nombre: nombreHojaUnico(t.titulo, usados), filas: [t.cols, ...t.rows] });
    }

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

    const sheetTags = hojas.map((h, i) => `<sheet name="${xmlEsc(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
    const relTags = [
      ...hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`),
      `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    ].join('');
    const overrideTags = hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');

    const entries = [
      {
        name: '[Content_Types].xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${overrideTags}
</Types>`,
      },
      {
        name: '_rels/.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
      },
      {
        name: 'xl/workbook.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetTags}</sheets>
</workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTags}</Relationships>`,
      },
      { name: 'xl/styles.xml', data: stylesXml },
      ...hojas.map((h, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(h.filas) })),
    ];

    const bytes = makeZip(entries);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    descargarBlob(blob, nombreArchivo(datos?.titulo, 'xlsx'));
  }

  /* ---------- 3. Compositor visual en Canvas (PNG y PDF de alta resolución) ---------- */

  function cargarImagen(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Re-renderiza una gráfica ECharts en tema claro nítido fuera de pantalla para exportación limpia.
  async function capturarGraficaClara(bloque, ancho = 1120, alto = 320) {
    if (!window.echarts) return null;
    const div = document.createElement('div');
    div.style.cssText = `position:fixed;left:-9999px;top:0;width:${ancho}px;height:${alto}px;pointer-events:none;`;
    document.body.appendChild(div);
    try {
      const ch = window.echarts.init(div, null, { renderer: 'canvas' });
      const opcion = window.LipDashboard && typeof window.LipDashboard.opcionGrafica === 'function'
        ? window.LipDashboard.opcionGrafica(bloque, true)
        : null;
      if (!opcion) { ch.dispose(); return null; }
      ch.setOption({ ...opcion, animation: false });
      const url = ch.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
      ch.dispose();
      return await cargarImagen(url);
    } catch (_) {
      return null;
    } finally {
      div.remove();
    }
  }

  function rectRedondeado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function textoRecortado(ctx, texto, maxAncho) {
    const s = String(texto ?? '');
    if (ctx.measureText(s).width <= maxAncho) return s;
    let t = s;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxAncho) t = t.slice(0, -1);
    return `${t}…`;
  }

  async function renderizarCanvasDashboard(datos) {
    const W = 1200;
    const PAD = 36;
    const INNER = W - PAD * 2;
    const MAX_FILAS_VISUAL = 28;
    const bloques = Array.isArray(datos?.bloques) ? datos.bloques : [];

    // Pre-capturar gráficas
    const imgsGraficas = new Map();
    for (let i = 0; i < bloques.length; i++) {
      if (bloques[i].tipo === 'chart') {
        imgsGraficas.set(i, await capturarGraficaClara(bloques[i], INNER - 32, 300));
      }
    }

    // Medir altura total
    let H = PAD + 86; // encabezado
    for (let i = 0; i < bloques.length; i++) {
      const b = bloques[i];
      if (b.tipo === 'kpi_row') H += 132 + 18;
      else if (b.tipo === 'chart') H += 364 + 18;
      else if (b.tipo === 'table') {
        const nFilas = Math.min((b.filas || []).length, MAX_FILAS_VISUAL);
        const extraTrunc = (b.filas || []).length > MAX_FILAS_VISUAL ? 26 : 0;
        H += 72 + 34 + Math.max(1, nFilas) * 30 + extraTrunc + 18;
      }
    }
    H += PAD + 26;

    const escala = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * escala;
    canvas.height = H * escala;
    const ctx = canvas.getContext('2d');
    ctx.scale(escala, escala);

    // Fondo
    ctx.fillStyle = '#f5f7fb';
    ctx.fillRect(0, 0, W, H);

    // Encabezado
    let y = PAD;
    rectRedondeado(ctx, PAD, y, INNER, 72, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e4e7ef';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#0f1525';
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillText(textoRecortado(ctx, datos?.titulo || 'Dashboard Lip', INNER - 240), PAD + 20, y + 32);

    ctx.fillStyle = '#4a5268';
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    const sub = datos?.subtitulo || datos?.periodo?.etiqueta || '';
    ctx.fillText(textoRecortado(ctx, sub, INNER - 240), PAD + 20, y + 54);

    ctx.fillStyle = '#7d859a';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    const fechaTxt = datos?.generadoEn ? `Foto: ${new Date(datos.generadoEn).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Lip · HUB Allitech';
    ctx.fillText(fechaTxt, W - PAD - 20, y + 34);
    ctx.fillText('HUB Allitech · Lip', W - PAD - 20, y + 54);
    ctx.textAlign = 'left';
    y += 90;

    // Bloques
    for (let i = 0; i < bloques.length; i++) {
      const b = bloques[i];

      if (b.tipo === 'kpi_row') {
        const items = b.items || [];
        const n = Math.max(1, items.length);
        const gap = 14;
        const cardW = (INNER - gap * (n - 1)) / n;
        ctx.fillStyle = '#4a5268';
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        ctx.fillText(String(b.titulo || 'Indicadores').toUpperCase(), PAD, y + 14);
        const cy = y + 24;
        items.forEach((it, idx) => {
          const cx = PAD + idx * (cardW + gap);
          rectRedondeado(ctx, cx, cy, cardW, 102, 12);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#e4e7ef';
          ctx.stroke();

          // Acento lateral superior
          ctx.fillStyle = ['#5b5bf6', '#f97316', '#06b6d4', '#16a34a'][idx % 4];
          ctx.fillRect(cx + 16, cy + 14, 28, 3);

          ctx.fillStyle = '#7d859a';
          ctx.font = '600 12px Inter, system-ui, sans-serif';
          ctx.fillText(textoRecortado(ctx, it.etiqueta, cardW - 32), cx + 16, cy + 38);

          ctx.fillStyle = '#0f1525';
          ctx.font = '700 26px Inter, system-ui, sans-serif';
          ctx.fillText(textoRecortado(ctx, formatearValor(it.valor, it.unidad), cardW - 32), cx + 16, cy + 78);
        });
        y += 150;
      } else if (b.tipo === 'chart') {
        rectRedondeado(ctx, PAD, y, INNER, 364, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#e4e7ef';
        ctx.stroke();

        ctx.fillStyle = '#0f1525';
        ctx.font = '700 15px Inter, system-ui, sans-serif';
        ctx.fillText(textoRecortado(ctx, b.titulo || 'Gráfica', INNER - 32), PAD + 18, y + 28);
        if (b.subtitulo) {
          ctx.fillStyle = '#7d859a';
          ctx.font = '400 12px Inter, system-ui, sans-serif';
          ctx.fillText(textoRecortado(ctx, b.subtitulo, INNER - 32), PAD + 18, y + 46);
        }
        const img = imgsGraficas.get(i);
        if (img) ctx.drawImage(img, PAD + 16, y + 54, INNER - 32, 300);
        y += 382;
      } else if (b.tipo === 'table') {
        const cols = b.columnas || [];
        const filasTotales = b.filas || [];
        const filasVis = filasTotales.slice(0, MAX_FILAS_VISUAL);
        const trunc = filasTotales.length > MAX_FILAS_VISUAL;
        const cardH = 72 + 34 + Math.max(1, filasVis.length) * 30 + (trunc ? 26 : 0);

        rectRedondeado(ctx, PAD, y, INNER, cardH, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#e4e7ef';
        ctx.stroke();

        ctx.fillStyle = '#0f1525';
        ctx.font = '700 15px Inter, system-ui, sans-serif';
        ctx.fillText(textoRecortado(ctx, b.titulo || 'Tabla', INNER - 32), PAD + 18, y + 28);
        ctx.fillStyle = '#7d859a';
        ctx.font = '400 12px Inter, system-ui, sans-serif';
        ctx.fillText(`${filasTotales.length} registros`, PAD + 18, y + 46);

        const ty = y + 62;
        const tw = INNER - 32;
        const colW = tw / Math.max(1, cols.length);

        // Cabecera tabla
        ctx.fillStyle = '#f5f7fb';
        ctx.fillRect(PAD + 16, ty, tw, 30);
        ctx.fillStyle = '#4a5268';
        ctx.font = '700 11px Inter, system-ui, sans-serif';
        cols.forEach((c, ci) => {
          const esNum = c.unidad && c.unidad !== 'texto';
          ctx.textAlign = esNum ? 'right' : 'left';
          const x = esNum ? PAD + 16 + (ci + 1) * colW - 8 : PAD + 16 + ci * colW + 8;
          ctx.fillText(textoRecortado(ctx, String(c.etiqueta || c.clave).toUpperCase(), colW - 14), x, ty + 19);
        });
        ctx.textAlign = 'left';

        // Filas
        let ry = ty + 30;
        ctx.font = '500 12px Inter, system-ui, sans-serif';
        if (!filasVis.length) {
          ctx.fillStyle = '#7d859a';
          ctx.fillText('Sin registros en el periodo.', PAD + 24, ry + 20);
        } else {
          filasVis.forEach((f, fi) => {
            if (fi % 2 === 1) {
              ctx.fillStyle = '#fafbfe';
              ctx.fillRect(PAD + 16, ry, tw, 30);
            }
            ctx.strokeStyle = '#eef1f6';
            ctx.beginPath();
            ctx.moveTo(PAD + 16, ry + 30);
            ctx.lineTo(PAD + 16 + tw, ry + 30);
            ctx.stroke();

            ctx.fillStyle = '#0f1525';
            cols.forEach((c, ci) => {
              const esNum = c.unidad && c.unidad !== 'texto';
              ctx.textAlign = esNum ? 'right' : 'left';
              const x = esNum ? PAD + 16 + (ci + 1) * colW - 8 : PAD + 16 + ci * colW + 8;
              ctx.fillText(textoRecortado(ctx, formatearValor(f[ci], c.unidad), colW - 14), x, ry + 19);
            });
            ry += 30;
          });
          ctx.textAlign = 'left';
        }
        if (trunc) {
          ctx.fillStyle = '#7d859a';
          ctx.font = 'italic 11.5px Inter, system-ui, sans-serif';
          ctx.fillText(`Mostrando ${MAX_FILAS_VISUAL} de ${filasTotales.length} filas. Descarga en Excel o CSV para ver el listado completo.`, PAD + 20, ry + 18);
        }
        y += cardH + 18;
      }
    }

    return canvas;
  }

  async function exportarPNG(datos) {
    const canvas = await renderizarCanvasDashboard(datos);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) descargarBlob(blob, nombreArchivo(datos?.titulo, 'png'));
  }

  /* ---------- 4. PDF descargable (.pdf 1.4 con JPEG multipágina, cero dependencias) ---------- */

  function base64ABytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function construirPdfConJpegs(paginas) {
    // A4 apaisado en puntos (842 x 595 pt)
    const PW = 842;
    const PH = 595;
    const MARGEN = 24;
    const objetos = [];
    const addObj = (partes) => {
      objetos.push(partes);
      return objetos.length;
    };

    const idCatalog = addObj([]); // 1
    const idPages = addObj([]);   // 2
    const pageIds = [];

    for (const p of paginas) {
      const idImg = addObj([
        `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`,
        p.bytes,
        '\nendstream',
      ]);
      const maxW = PW - MARGEN * 2;
      const maxH = PH - MARGEN * 2;
      const ratio = Math.min(maxW / p.w, maxH / p.h);
      const dw = (p.w * ratio).toFixed(2);
      const dh = (p.h * ratio).toFixed(2);
      const dx = ((PW - p.w * ratio) / 2).toFixed(2);
      const dy = (PH - MARGEN - p.h * ratio).toFixed(2);
      const stream = `q\n${dw} 0 0 ${dh} ${dx} ${dy} cm\n/Im0 Do\nQ\n`;
      const idContent = addObj([`<< /Length ${stream.length} >>\nstream\n${stream}endstream`]);
      const idPage = addObj([
        `<< /Type /Page /Parent ${idPages} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${idImg} 0 R >> >> /Contents ${idContent} 0 R >>`,
      ]);
      pageIds.push(idPage);
    }

    objetos[idCatalog - 1] = [`<< /Type /Catalog /Pages ${idPages} 0 R >>`];
    objetos[idPages - 1] = [`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`];

    const partes = [utf8('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    let offset = partes[0].length;
    const offsets = [0];

    for (let i = 0; i < objetos.length; i++) {
      offsets.push(offset);
      const head = utf8(`${i + 1} 0 obj\n`);
      const tail = utf8('\nendobj\n');
      partes.push(head);
      offset += head.length;
      for (const seg of objetos[i]) {
        const bytes = typeof seg === 'string' ? utf8(seg) : seg;
        partes.push(bytes);
        offset += bytes.length;
      }
      partes.push(tail);
      offset += tail.length;
    }

    const xrefOffset = offset;
    let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objetos.length; i++) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objetos.length + 1} /Root ${idCatalog} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    partes.push(utf8(xref));

    return new Blob(partes, { type: 'application/pdf' });
  }

  async function exportarPDF(datos) {
    const full = await renderizarCanvasDashboard(datos);
    // Cortar en páginas con proporción A4 apaisado para no encoger dashboards largos.
    const altoPagina = Math.round(full.width * (547 / 794));
    const paginas = [];
    for (let y = 0; y < full.height; y += altoPagina) {
      const h = Math.min(altoPagina, full.height - y);
      const slice = document.createElement('canvas');
      slice.width = full.width;
      slice.height = h;
      const sctx = slice.getContext('2d');
      sctx.fillStyle = '#f5f7fb';
      sctx.fillRect(0, 0, slice.width, slice.height);
      sctx.drawImage(full, 0, y, full.width, h, 0, 0, full.width, h);
      const dataUrl = slice.toDataURL('image/jpeg', 0.92);
      const b64 = dataUrl.split(',')[1];
      paginas.push({ w: slice.width, h: slice.height, bytes: base64ABytes(b64) });
    }
    const blob = construirPdfConJpegs(paginas);
    descargarBlob(blob, nombreArchivo(datos?.titulo, 'pdf'));
  }

  window.LipExportar = {
    exportarCSV,
    exportarExcel,
    exportarPNG,
    exportarPDF,
    formatearValor,
  };
}());
