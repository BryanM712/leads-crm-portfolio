/*
 * "Vista" de las gráficas con fechas en el eje X (17/11, pedido del usuario, como el selector del HUB):
 * Día · Semana · Mes · Trimestre · Anual. Agrupa las series diarias por período. Común a las secciones (lo carga js/hub.js).
 *
 *   Gran.select(cur, onChange)        → <select> "Vista: Día" … para el encabezado de la tarjeta (junto a la cápsula).
 *   Gran.bucket(dates, obj, gran, kinds) → { dates, ...obj agrupado }. dates: ISO diarios; obj: { clave: [valor por día] }.
 *       kinds[clave]: 'sum' (por defecto) · 'mean' · ['wmean', claveDePeso] (promedio ponderado: % Conv., duración media)
 *                     · ['hmean', claveDePeso] (razón Σpeso ÷ Σ(peso ÷ valor): Calls / Sales, Calls / Agent).
 *       Las fechas que devuelve son el primer día de cada grupo (ISO), para usarlas con Gran.label / Gran.title.
 *   Gran.label(iso, gran) → texto corto del eje ("3 nov", "Sem 45", "nov 2026", "T4 2026", "2026").
 *   Gran.title(iso, gran) → texto del tooltip ("lun 3 nov 2026", "Semana 45 · 2 – 8 nov 2026", "noviembre 2026"…).
 *   Gran.key(iso, gran)   → primer día del grupo al que pertenece la fecha.
 */
(function () {
  const DAY = 86400000;
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const iso = (d) => d.toISOString().slice(0, 10);
  const OPTS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['trim', 'Trimestre'], ['anual', 'Anual']];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const isoWeek = (s) => { const d = parse(s); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.ceil(((d - y0) / DAY + 1) / 7); };

  function key(s, gran) {
    const d = parse(s), y = d.getUTCFullYear(), m = d.getUTCMonth();
    if (gran === 'semana') { const day = d.getUTCDay() || 7; return iso(new Date(d.getTime() - (day - 1) * DAY)); } // lunes
    if (gran === 'mes') return `${y}-${String(m + 1).padStart(2, '0')}-01`;
    if (gran === 'trim') return `${y}-${String(Math.floor(m / 3) * 3 + 1).padStart(2, '0')}-01`;
    if (gran === 'anual') return `${y}-01-01`;
    return s;
  }
  const dShort = (s) => { const d = parse(s); return `${d.getUTCDate()} ${MES[d.getUTCMonth()]}`; };
  function label(s, gran) {
    const d = parse(s), y = d.getUTCFullYear(), m = d.getUTCMonth();
    if (gran === 'semana') return `Sem ${isoWeek(s)}`;
    if (gran === 'mes') return `${MES[m]} ${y}`;
    if (gran === 'trim') return `T${Math.floor(m / 3) + 1} ${y}`;
    if (gran === 'anual') return String(y);
    return dShort(s);
  }
  function title(s, gran) {
    const d = parse(s), y = d.getUTCFullYear(), m = d.getUTCMonth();
    if (gran === 'semana') { const e = iso(new Date(d.getTime() + 6 * DAY)); return `Semana ${isoWeek(s)} · ${dShort(s)} – ${dShort(e)} ${parse(e).getUTCFullYear()}`; }
    if (gran === 'mes') return `${MESL[m]} ${y}`;
    if (gran === 'trim') return `Trimestre ${Math.floor(m / 3) + 1} · ${MES[Math.floor(m / 3) * 3]} – ${MES[Math.floor(m / 3) * 3 + 2]} ${y}`;
    if (gran === 'anual') return `Año ${y}`;
    return `${DIA[d.getUTCDay()]} ${dShort(s)} ${y}`;
  }

  function bucket(dates, obj, gran, kinds = {}) {
    if (!gran || gran === 'dia') return { dates, ...obj };
    const keys = [], idx = new Map();
    dates.forEach((s) => { const k = key(s, gran); if (!idx.has(k)) { idx.set(k, keys.length); keys.push(k); } });
    const groupOf = dates.map((s) => idx.get(key(s, gran)));
    const out = { dates: keys };
    Object.keys(obj).forEach((k) => {
      const arr = obj[k];
      if (k === 'dates') return;
      if (!Array.isArray(arr) || arr.length !== dates.length) { out[k] = arr; return; }
      const kind = kinds[k] || 'sum';
      const acc = keys.map(() => ({ s: 0, w: 0, n: 0 }));
      arr.forEach((v, i) => {
        if (v == null || isNaN(v)) return;
        const a = acc[groupOf[i]];
        if (kind === 'sum') { a.s += v; a.n++; }
        else if (kind === 'mean') { a.s += v; a.n++; }
        else {
          const w = obj[kind[1]] ? obj[kind[1]][i] : null;
          if (w == null || !w) return;
          if (kind[0] === 'wmean') { a.s += v * w; a.w += w; a.n++; }
          else if (kind[0] === 'hmean' && v) { a.s += w; a.w += w / v; a.n++; }
        }
      });
      out[k] = acc.map((a) => (!a.n ? null : kind === 'sum' ? a.s : kind === 'mean' ? a.s / a.n : a.w ? a.s / a.w : null));
    });
    return out;
  }

  function select(cur, onChange) {
    const el = document.createElement('label');
    el.className = 'gran-sel';
    el.title = 'Agrupar el eje de fechas';
    el.innerHTML = `<select aria-label="Vista de la gráfica">${OPTS.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>Vista: ${t}</option>`).join('')}</select>`;
    el.querySelector('select').addEventListener('change', (e) => onChange(e.target.value));
    return el;
  }

  window.Gran = { OPTS, key, label, title, bucket, select, isoWeek };
})();
