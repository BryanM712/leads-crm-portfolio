/* Marketing — copia de trabajo de la pestaña Marketing del HUB (Dashboard Marketing V5), con la estética y los
   comportamientos de la copia de Team Sales (18/11/2026, acordado en entrevista con el usuario):
   - mismo contenido del HUB: barra de filtros (Fecha, Cuenta, Campaña, Lead rep, Rep, Cuenta | Campaña, Limpiar),
     Sección 1 "Métricas por campaña" (13 métricas, Vista, Desglose), Secciones 2–5 (12 indicadores con su desglose en
     torta + tabla) y Sección 6 "Resumen Día / Hora" (Día · Día / Hora · Hora, Suma | Promedio, Orden);
   - filtro desde las gráficas: tocar una campaña (o cuenta) en una torta o en su tabla filtra TODA la página, con píldora ×;
   - tarjetas con el color de su métrica, relleno al pasar el mouse y detalle (periodo actual vs anterior) al dejar el
     cursor 1 s; CSV y Ampliar en las tarjetas con gráfica o tabla; barra de filtros fija; animación de carga;
   - % Contestación y Llamadas perdidas se muestran como en el HUB (decisión del usuario).
   Componentes tomados de secciones/fastgem/js/app.js de la copia de Team Sales. */
(function () {
  const M = window.Model;
  const D = M.dates;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // =====================================================================
  // Formato (es-CO, como la copia de Team Sales)
  // =====================================================================
  const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF = [nf(0), nf(1), nf(2)];
  const fmt = {
    int: (v) => NF[0].format(Math.round(v)),
    money: (v) => '$' + NF[2].format(v),
    pct: (v) => NF[1].format(v) + ' %',
    date: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', '').replace(/ de /g, ' '),
    dateTime: (iso) => {
      if (!iso) return '';
      const d = iso.includes('T') ? new Date(iso) : D.parse(iso);
      if (isNaN(d.getTime())) return String(iso);
      const day = String(d.getDate()).padStart(2, '0');
      const mon = new Intl.DateTimeFormat('es-CO', { month: 'short' }).format(d).replace('.', '');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${day} ${mon} ${hh}:${mm}`;
    },
    dateLong: (iso) => new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)),
  };
  const MET = M.METRICS;
  /** Valor de una métrica como lo muestra el HUB: "-" cuando es 0. */
  const fv = (key, v, dash = true) => { if (dash && (v == null || isNaN(v) || (v === 0 && key !== 'perdidas'))) return '-'; const k = MET[key].kind; return k === 'money' ? fmt.money(v) : k === 'pct' ? fmt.pct(v) : fmt.int(v); };
  const fvAxis = (key) => (v) => { const k = MET[key].kind; return k === 'money' ? '$' + (v >= 1000 ? NF[1].format(v / 1000).replace(/,0$/, '') + ' mil' : NF[0].format(v)) : k === 'pct' ? NF[0].format(v) + '%' : v >= 1000 ? NF[1].format(v / 1000).replace(/,0$/, '') + ' mil' : NF[0].format(v); };

  // =====================================================================
  // Iconos
  // =====================================================================
  const sv = (p, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICON = {
    phone: sv('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
    phoneOk: sv('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/><path d="m15 5 2 2 4-4"/>'),
    phoneX: sv('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/><path d="m16 3 5 5M21 3l-5 5"/>'),
    cart: sv('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6"/>'),
    dollar: sv('<path d="M12 3v18M17 7.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 2.8 5 3.5 5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3"/>'),
    cursor: sv('<path d="M5 3l14 7-6 2-2 6z"/>'),
    tag: sv('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
    receipt: sv('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
    percent: sv('<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'),
    eye: sv('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    pie: sv('<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>'),
    chev: sv('<path d="m6 9 6 6 6-6"/>', 2.2),
    search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 2),
    cal: sv('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    up: '<svg viewBox="0 0 10 10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>',
    expand: sv('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', 2),
    collapse: sv('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>', 2),
    x: sv('<path d="M18 6 6 18M6 6l12 12"/>', 2),
    sort: sv('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
    layers: sv('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  };
  const KICON = { ventas: 'cart', llamadas: 'phone', costo: 'dollar', cpc: 'cursor', costo_llamada: 'tag', costo_venta: 'receipt', contestadas: 'phoneOk', perdidas: 'phoneX', porc_contestacion: 'percent', impresiones: 'eye', clics: 'cursor', ctr: 'percent', conv: 'percent' };

  // =====================================================================
  // Colores (tokens CSS de Team Sales: respetan modo claro/oscuro)
  // =====================================================================
  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  let xsel = null; // filtro desde las gráficas: { dim: 'campana' | 'cuenta', vs: Set, labels: Map, col }
  const mixHex = (hex, t) => { const n = parseInt(String(hex).replace('#', ''), 16), to = t < 0 ? 0 : 255, a = Math.abs(t); const ch = (s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * a); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const XKEYS = ['blue', 'yellow', 'aqua', 'orange', 'magenta', 'violet', 'green', 'red'];
  const XTONES = [0, -0.3, 0.42, -0.52, 0.62, 0.22, -0.16, 0.78];
  const C0 = () => ({
    ink: cv('--ink'), ink2: cv('--ink-2'), muted: cv('--muted'), grid: cv('--grid'), axis: cv('--axis'), surface: cv('--surface'), hair: cv('--hair'), hair2: cv('--hair-2'), accent: cv('--accent'),
    blue: cv('--s-blue'), orange: cv('--s-orange'), aqua: cv('--s-aqua'), yellow: cv('--s-yellow'), magenta: cv('--s-magenta'), green: cv('--s-green'), violet: cv('--s-violet'), red: cv('--s-red'),
    heat: ['--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5', '--heat-6', '--heat-7'].map(cv),
    heatB: ['--heatb-1', '--heatb-2', '--heatb-3', '--heatb-4', '--heatb-5', '--heatb-6', '--heatb-7'].map(cv), // Resumen Día / Hora
  });
  // Con un filtro desde las gráficas, todo pasa a tonos del color de lo elegido (como en Team Sales). El calor sigue naranja.
  const C = () => {
    const c = C0();
    if (!xsel || !xsel.col) return c;
    const base = xsel.col;
    const keys = [...XKEYS].sort((a, b) => (c[b] === base) - (c[a] === base));
    keys.forEach((k, i) => (c[k] = mixHex(base, XTONES[i])));
    return c;
  };
  const alpha = (hex, a) => { const n = parseInt(String(hex).replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  const inkOn = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; return L > 0.36 ? '#0b0b0b' : '#ffffff'; };
  const lerpHex = (stops, t) => { t = Math.max(0, Math.min(1, t)); const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i; const a = parseInt(stops[i].replace('#', ''), 16), b = parseInt(stops[i + 1].replace('#', ''), 16); const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * f); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  // Color de cada indicador (paleta general de Team Sales, uno por métrica)
  const KCOLOR = (key, c = C()) => ({ ventas: c.aqua, llamadas: c.blue, costo: c.orange, cpc: c.violet, costo_llamada: c.yellow, costo_venta: c.magenta, contestadas: c.green, perdidas: c.red, porc_contestacion: c.blue, impresiones: c.violet, clics: c.aqua, ctr: c.orange, conv: c.magenta }[key]);
  // Colores de las porciones y de las líneas del desglose, por puesto (como las tortas de Team Sales)
  const RANK = (c = C()) => [c.blue, c.magenta, c.violet, c.aqua, c.orange, c.yellow, c.green, c.red];

  // =====================================================================
  // Estado y filtros (valores iniciales del HUB: Mes en curso hasta ayer, todo en "Todos", agrupado por campaña)
  // =====================================================================
  // 23/11 (pedido del usuario): HOY/AYER son funciones que leen M.hoy en tiempo real
  // para que los PRESETS apunten a la fecha de los datos cargados (loadRealData la actualiza
  // con la fecha más reciente que vino del /api/etl/analytics), no al 2026-11-18 fijo de la captura.
  const HOY = () => M.hoy;
  const AYER = () => D.addDays(M.hoy, -1);
  // Atajos de fecha del HUB (mktSetQuickDate), con "hoy" = día más reciente con datos.
  const PRESETS = [
    { id: 'today', short: 'Hoy', range: () => ({ from: HOY(), to: HOY() }) },
    { id: 'yesterday', short: 'Ayer', range: () => ({ from: AYER(), to: AYER() }) },
    { id: '7', short: '7 días', label: 'Últimos 7 días', range: () => ({ from: D.addDays(AYER(), -6), to: AYER() }) },
    { id: '14', short: '14 días', label: 'Últimos 14 días', range: () => ({ from: D.addDays(AYER(), -13), to: AYER() }) },
    { id: '30', short: '30 días', label: 'Últimos 30 días', range: () => ({ from: D.addDays(AYER(), -29), to: AYER() }) },
    { id: 'month_to_yesterday', short: 'Mes en curso (hasta ayer)', range: () => { const end = AYER(); return { from: end.slice(0, 8) + '01', to: end }; } },
    { id: '90', short: 'Trimestre', range: () => ({ from: D.addDays(AYER(), -89), to: AYER() }) },
    { id: 'year', short: 'Anual', range: () => ({ from: AYER().slice(0, 4) + '-01-01', to: AYER() }) },
    { id: 'all', short: 'Origen', range: () => ({ from: '2024-01-01', to: AYER() }) },
  ];
  const WEEKDAYS_OPTS = [
    { v: 1, t: 'Lunes' },
    { v: 2, t: 'Martes' },
    { v: 3, t: 'Miércoles' },
    { v: 4, t: 'Jueves' },
    { v: 5, t: 'Viernes' },
    { v: 6, t: 'Sábado' },
    { v: 0, t: 'Domingo' },
  ];
  const SEC = { 2: ['llamadas', 'ventas', 'costo', 'conv'], 3: ['cpc', 'costo_llamada', 'costo_venta'], 4: ['contestadas', 'perdidas', 'porc_contestacion'], 5: ['impresiones', 'clics', 'ctr'] };
  const DEFAULTS = () => ({
    g: { preset: 'month_to_yesterday', ...PRESETS[5].range(), days: new Set(), weekdays: new Set() },
    f: { cuentas: new Set(), campanas: new Set(), leadReps: new Set(), reps: new Set() },
  });
  const state = {
    ...DEFAULTS(),
    group: 'campana',
    sec1: { kpis: ['ventas', 'llamadas'], desglose: false, gran: 'dia', off: new Set(), offN: new Set() }, // series ocultas con la tarjeta de casillas: off = Desglose (campañas/cuentas), offN = sin Desglose
    drawers: { 2: [], 3: [], 4: [], 5: [] },
    drawerSort: {},
    drawerBarDesg: new Set(),
    compareKeys: [],
    compareSort: 0,
    sec6: { view: 'day', kpi: 'ventas', avg: true, sort: 'chrono' },
  };
  const MK_CMP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>';
  function mkAccountBadge(name, color) {
    const s = String(name || '').trim();
    const low = s.toLowerCase();
    let logo = null;
    if (low.includes('gbs')) logo = '/img/asociados/GBS.png';
    else if (low.includes('ocr')) logo = '/img/asociados/OCR.png';
    else if (low.includes('enlace')) logo = '/img/asociados/ENLACE.png';
    if (logo) return `<span class="mini-av" style="--ring:${color}"><img src="${logo}" alt="" onerror="this.parentElement.style.display='none'"></span>`;
    const initials = s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
    return `<span class="mini-av ph" style="--ring:${color};background:color-mix(in srgb, ${color} 14%, transparent);color:${color};font-size:10px;font-weight:800;display:inline-grid;place-items:center;">${esc(initials)}</span>`;
  }
  const GNAME = () => (state.group === 'cuenta' ? 'Cuenta' : 'Campaña');
  const filters = (withX = true) => ({ from: state.g.from, to: state.g.to, days: state.g.days, weekdays: state.g.weekdays, ...state.f, group: state.group, x: withX && xsel ? { dim: xsel.dim, vs: [...xsel.vs] } : null });

  // ---------- Filtro desde las gráficas ----------
  const XDIM = { campana: 'Campaña', cuenta: 'Cuenta' };
  const xOn = (dim, v) => !!xsel && xsel.dim === dim && xsel.vs.has(v);
  const xOff = (dim, v) => !!xsel && xsel.dim === dim && !xsel.vs.has(v);
  const xText = () => { const l = [...xsel.labels.values()]; return l.length <= 2 ? l.join(', ') : `${l[0]} y ${l.length - 1} más`; };
  const xAttr = (dim, v, cls = '') => `data-xdim="${dim}" data-xv="${esc(v)}" class="x-pick ${cls} ${xOn(dim, v) ? 'x-on' : xOff(dim, v) ? 'x-off' : ''}" tabindex="0" title="Clic para ver solo ${esc(v)} · Ctrl + clic para seleccionar varias opciones"`;
  /** Clic normal = muestra solo esa opción (o quita el filtro si ya era la única); Ctrl + clic = suma o quita para seleccionar más de 1 opción. */
  function setX(dim, v, col, multi = !!window._hubMultiClick) {
    if (!multi) {
      if (xsel && xsel.dim === dim && xsel.vs.size === 1 && xsel.vs.has(v)) xsel = null;
      else xsel = { dim, vs: new Set([v]), labels: new Map([[v, v]]), col: col || null };
    } else {
      if (!xsel || xsel.dim !== dim) xsel = { dim, vs: new Set([v]), labels: new Map([[v, v]]), col: col || null };
      else if (xsel.vs.has(v)) { xsel.vs.delete(v); xsel.labels.delete(v); if (!xsel.vs.size) xsel = null; }
      else { xsel.vs.add(v); xsel.labels.set(v, v); }
    }
    refresh('Filtrando la página');
    if (xsel) toast(`Página filtrada por ${XDIM[dim]}: ${xText()}. Clic para ver solo una · Ctrl + clic para sumar o quitar varias.`);
  }

  // ---------- Selector múltiple (el de Team Sales: búsqueda, filtros rápidos, Solamente, Desmarcar todo, Sel. todo) ----------
  let openDD = null;
  document.addEventListener('click', (e) => { if (openDD && !openDD.contains(e.target)) { openDD.classList.remove('open'); openDD = null; } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openDD) { openDD.classList.remove('open'); openDD = null; } });
  function toggleDD(el) { if (openDD && openDD !== el) openDD.classList.remove('open'); el.classList.toggle('open'); openDD = el.classList.contains('open') ? el : null; if (openDD) { if (typeof el._resetDraft === 'function') el._resetDraft(); const i = el.querySelector('input'); if (i && i.type === 'search') setTimeout(() => i.focus(), 0); } }

  /**
   * 25/11 (pedido del usuario): las selecciones se hacen sobre un borrador (draft) y NO recargan la página;
   * solo al pulsar "Aplicar" se copian al filtro real y se recalcula. Cerrar el panel sin aplicar descarta el borrador.
   */
  function multiSelect({ label, options, selected, onChange, allLabel = 'Todos', quick = [] }) {
    const el = h(`<div class="dd"><button class="dd-btn" type="button"><span class="lbl">${esc(label)}</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel" role="listbox" aria-label="${esc(label)}">
        <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
        ${quick.length ? `<div class="dd-hint">Filtros rápidos</div><div class="quick">${quick.map((q, i) => `<button type="button" class="chip" data-q="${i}">${esc(q.label)}</button>`).join('')}</div>` : '<div class="dd-hint">Marca una o varias opciones y pulsa Aplicar</div>'}
        <div class="dd-list"></div>
        <div class="dd-actions"><button class="btn" data-a="none" type="button" title="Desmarca todas las opciones">Desm. todo</button><button class="btn" data-a="all" type="button">Sel. todo</button><button class="btn btn-primary dd-apply" data-a="apply" type="button" style="margin-left:auto;">Aplicar</button></div>
      </div></div>`);
    const list = el.querySelector('.dd-list');
    const allVals = options.map((o) => o.v);
    const applyBtn = el.querySelector('[data-a=apply]');
    // Borrador explícito: contiene exactamente las opciones marcadas (todas = todas marcadas).
    let draft = new Set();
    const resetDraft = () => {
      draft = selected.size ? new Set([...selected].filter((v) => allVals.includes(v))) : new Set(allVals);
      if (!draft.size) draft = new Set(allVals);
      // Las opciones marcadas suben al inicio de la lista cada vez que se abre el panel.
      const s = el.querySelector('input[type=search]');
      draw(s ? s.value : '');
    };
    el._resetDraft = resetDraft;
    const appliedAll = () => selected.size === 0 || selected.size === options.length;
    const draftSameAs = (vals) => vals.length === draft.size && vals.every((v) => draft.has(v));
    const isDirty = () => {
      const applied = appliedAll() ? allVals : [...selected];
      return !(applied.length === draft.size && applied.every((v) => draft.has(v)));
    };
    const syncLabel = () => {
      const n = selected.size, all = appliedAll();
      el.querySelector('.val').textContent = all
        ? (options.length === 1 ? options[0].t : allLabel)
        : options.find((o) => selected.has(o.v))?.t || allLabel;
      const cnt = el.querySelector('.count');
      cnt.hidden = all || n <= 1; cnt.textContent = n;
      el.classList.toggle('active', !all);
    };
    const syncRows = () => {
      list.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', draft.has(row._v)));
      el.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', draft.size < allVals.length && draftSameAs(quick[+b.dataset.q].values.filter((v) => allVals.includes(v)))));
      const dirty = isDirty();
      applyBtn.disabled = draft.size === 0;
      applyBtn.textContent = dirty ? `Aplicar (${draft.size})` : 'Aplicar';
      applyBtn.classList.toggle('pending', dirty);
    };
    el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      const vals = quick[+b.dataset.q].values.filter((v) => allVals.includes(v));
      if (!vals.length) { toast(`No hay opciones de ${quick[+b.dataset.q].label} en ${label}.`); return; }
      draft = draftSameAs(vals) ? new Set(allVals) : new Set(vals);
      syncRows();
    }));
    const draw = (q = '') => {
      list.innerHTML = '';
      const partial = draft.size > 0 && draft.size < allVals.length;
      const shown = options.filter((o) => o.t.toLowerCase().includes(q.toLowerCase()));
      const ordered = partial ? [...shown.filter((o) => draft.has(o.v)), ...shown.filter((o) => !draft.has(o.v))] : shown;
      ordered.forEach((o) => {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(o.t)}</span><button type="button" class="sf-only" title="Marcar solamente ${esc(o.t)}">Solamente</button></div>`);
        row._v = o.v;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) { draft = new Set([o.v]); syncRows(); return; }
          if (draft.has(o.v)) draft.delete(o.v); else draft.add(o.v);
          syncRows();
        });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint">Sin coincidencias</div>';
      syncRows();
    };
    const apply = () => {
      if (!draft.size) { toast(`Marca al menos una opción en ${label}.`); return; }
      const wasDirty = isDirty();
      selected.clear();
      if (draft.size < allVals.length) draft.forEach((v) => selected.add(v));
      el.classList.remove('open'); if (openDD === el) openDD = null;
      syncLabel();
      if (wasDirty) onChange();
    };
    el.querySelector('.dd-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleDD(el); });
    el.querySelector('input').addEventListener('input', (e) => draw(e.target.value));
    el.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    el.querySelector('[data-a=all]').addEventListener('click', () => { draft = new Set(allVals); syncRows(); });
    el.querySelector('[data-a=none]').addEventListener('click', () => { draft = new Set(); syncRows(); });
    applyBtn.addEventListener('click', apply);
    resetDraft();
    syncLabel();
    return el;
  }

  // ---------- Fecha: un solo botón con los atajos del HUB, rango personalizado, días de la semana y selección desplegable de fechas ----------
  const presetOf = () => PRESETS.find((p) => p.id === state.g.preset);
  function fechaControl() {
    const g = state.g;
    if (!g.days) g.days = new Set();
    if (!g.weekdays) g.weekdays = new Set();
    const p = presetOf();
    const el = h(`<div class="dd"><button class="dd-btn" type="button">${ICON.cal}<span class="lbl">Fecha</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel wide" aria-label="Fecha">
        <div class="dd-hint">Filtros rápidos</div>
        <div class="quick">${PRESETS.map((x) => `<button type="button" class="chip ${g.preset === x.id ? 'on' : ''}" data-p="${x.id}">${esc(x.label || x.short)}</button>`).join('')}</div>
        <div class="dd-hint">Personalizado</div>
        <div class="range-row"><label>Desde<input type="date" value="${g.from}" max="${HOY()}" data-k="from"></label><label>Hasta<input type="date" value="${g.to}" max="${HOY()}" data-k="to"></label><button class="btn" type="button" data-a="apply">Aplicar rango</button></div>
        <div class="dd-hint-row"><span>Días de la semana</span><button type="button" class="dd-link-btn" data-a="all-wd">Todos</button></div>
        <div class="dd-wd-list"></div>
        <div class="dd-sub-drop">
          <button type="button" class="dd-sub-btn" data-a="toggle-dates" aria-expanded="false">
            <span class="dd-sub-lbl">Selección de fechas</span>
            <span class="dd-sub-val"></span>
            <span class="chev">${ICON.chev}</span>
          </button>
          <div class="dd-sub-body" hidden>
            <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar fecha..." aria-label="Buscar fecha"></div>
            <div class="dd-list"></div>
            <div class="dd-actions"><button class="btn" data-a="all" type="button">Todas las fechas</button></div>
          </div>
        </div>
      </div></div>`);
    const wdList = el.querySelector('.dd-wd-list');
    const list = el.querySelector('.dd-list');
    const subDrop = el.querySelector('.dd-sub-drop');
    const subBody = el.querySelector('.dd-sub-body');
    const subVal = el.querySelector('.dd-sub-val');
    const allWds = WEEKDAYS_OPTS.map((w) => w.v);
    const getDays = () => D.dateRange(g.from, g.to).filter((d) => !g.weekdays.size || g.weekdays.has(D.dow(d))).reverse();

    const sync = () => {
      const days = getDays();
      const pCur = presetOf();
      el.querySelector('.val').textContent = pCur ? `${pCur.label || pCur.short} · ${rangeTxt(g.from, g.to)}` : rangeTxt(g.from, g.to);
      const cnt = el.querySelector('.count');
      const hasWd = g.weekdays.size > 0;
      const hasDays = g.days.size > 0;
      cnt.hidden = !hasWd && !hasDays;
      if (hasWd && hasDays) cnt.textContent = `${g.weekdays.size} sem · ${g.days.size} d`;
      else if (hasWd) cnt.textContent = g.weekdays.size === 1 ? (WEEKDAYS_OPTS.find((w) => g.weekdays.has(w.v))?.t.slice(0, 3) || '1 sem') : `${g.weekdays.size}/7 sem`;
      else if (hasDays) cnt.textContent = `${g.days.size} d`;
      el.classList.toggle('active', hasDays || hasWd || g.preset !== 'month_to_yesterday');
      wdList.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', !g.weekdays.size || g.weekdays.has(row._v)));
      list.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', !g.days.size || g.days.has(row._v)));
      subVal.textContent = hasDays ? `${g.days.size} de ${days.length} fechas` : `Todas (${days.length})`;
      subDrop.classList.toggle('active', hasDays);
    };

    const drawWeekdays = () => {
      wdList.innerHTML = '';
      WEEKDAYS_OPTS.forEach((o) => {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(o.t)}</span><button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button></div>`);
        row._v = o.v;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) {
            g.weekdays.clear(); g.weekdays.add(o.v); g.days.clear();
            draw(el.querySelector('input[type=search]').value); render(); return;
          }
          const on = !g.weekdays.size || g.weekdays.has(o.v);
          const nOn = g.weekdays.size || allWds.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día de la semana marcado.'); return; }
          if (!g.weekdays.size) allWds.filter((x) => x !== o.v).forEach((x) => g.weekdays.add(x));
          else if (on) g.weekdays.delete(o.v);
          else { g.weekdays.add(o.v); if (g.weekdays.size === allWds.length) g.weekdays.clear(); }
          g.days.clear();
          draw(el.querySelector('input[type=search]').value); render();
        });
        wdList.appendChild(row);
      });
    };

    const draw = (q = '') => {
      const days = getDays();
      list.innerHTML = '';
      days.filter((d) => fmt.dateLong(d).toLowerCase().includes(q.toLowerCase())).forEach((d) => {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(fmt.dateLong(d))}</span><button type="button" class="sf-only" title="Ver solamente este día">Solamente</button></div>`);
        row._v = d;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) { g.days.clear(); if (days.length > 1) g.days.add(d); sync(); render(); return; }
          const on = !g.days.size || g.days.has(d), nOn = g.days.size || days.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día marcado.'); return; }
          if (!g.days.size) days.filter((x) => x !== d).forEach((x) => g.days.add(x));
          else if (on) g.days.delete(d);
          else { g.days.add(d); if (g.days.size === days.length) g.days.clear(); }
          sync(); render();
        });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint">Sin coincidencias</div>';
      sync();
    };

    el.querySelector('.dd-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleDD(el); });
    el.querySelector('[data-a="toggle-dates"]').addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = subDrop.classList.toggle('open');
      subBody.hidden = !isOpen;
      e.currentTarget.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) {
        const inp = subBody.querySelector('input[type=search]');
        if (inp) setTimeout(() => inp.focus(), 30);
      }
    });
    el.querySelector('input[type=search]').addEventListener('input', (e) => draw(e.target.value));
    el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { const x = PRESETS.find((q) => q.id === b.dataset.p); Object.assign(g, x.range(), { preset: x.id }); g.days.clear(); closeAndRefresh(); }));
    el.querySelector('[data-a=apply]').addEventListener('click', () => {
      const from = el.querySelector('[data-k=from]').value, to = el.querySelector('[data-k=to]').value;
      if (!from || !to || from > to) { toast('Revisa el rango: la fecha inicial debe ser anterior a la final.'); return; }
      Object.assign(g, { from, to, preset: 'custom' }); g.days.clear(); closeAndRefresh();
    });
    el.querySelector('[data-a="all-wd"]').addEventListener('click', () => { g.weekdays.clear(); g.days.clear(); draw(el.querySelector('input[type=search]').value); render(); });
    el.querySelector('[data-a=all]').addEventListener('click', () => { g.days.clear(); sync(); render(); });
    drawWeekdays();
    draw();
    return el;
  }
  /**
   * Cápsula de periodo de la Sección 1 (19/11, como en Team Sales y en el HUB: Anual · Trimestre · Mes · 30 d · 14 d · 7 d).
   * Igual que en Team Sales, es un atajo de los periodos rápidos de "Fecha": cambia la fecha de toda la página.
   */
  const SEG = [['year', 'Anual'], ['90', 'Trimestre'], ['month_to_yesterday', 'Mes'], ['30', '30 d'], ['14', '14 d'], ['7', '7 d']];
  function rangeSeg() {
    const g = state.g;
    const el = h(`<div class="vseg rseg" role="radiogroup" aria-label="Periodo">${SEG.map(([id, t]) => `<button type="button" role="radio" class="vseg-opt ${g.preset === id ? 'active' : ''}" aria-checked="${g.preset === id}" data-seg="${id}">${t}</button>`).join('')}</div>`);
    el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
      const p = PRESETS.find((x) => x.id === b.dataset.seg);
      if (!p || g.preset === p.id) return;
      Object.assign(g, p.range(), { preset: p.id }); closeAndRefresh();
    }));
    return el;
  }
  function closeAndRefresh() { if (openDD) { openDD.classList.remove('open'); openDD = null; } refresh('Consultando periodo...'); }
  /** Redibuja la barra y la página con la animación de carga de Team Sales, asegurando datos históricos si el rango los requiere. */
  function refresh(msg = 'Procesando datos') {
    const go = async () => {
      if (M && typeof M.ensureRange === 'function' && state.g.from) {
        const prev = M.prevRange(state.g.from, state.g.to);
        const minNeeded = prev && prev[0] && prev[0] < state.g.from ? prev[0] : state.g.from;
        if (typeof M.isNeededRange === 'function' && M.isNeededRange(minNeeded, state.g.to)) {
          if (window.Loader) Loader.show('Consultando datos históricos...');
        }
        await M.ensureRange(minNeeded, state.g.to);
      }
      renderFilters();
      render();
    };
    return window.Loader ? Loader.run(go, msg) : go();
  }

  // ---------- Interruptor de dos o más opciones (cápsula .vseg de Team Sales) ----------
  function vswitch(cur, opts, onPick, label) {
    const el = h(`<div class="vseg no-anim mk-switch" role="radiogroup" aria-label="${esc(label)}"><span class="vseg-ind" aria-hidden="true"><span class="vseg-face"></span></span>${opts.map((o) => `<button type="button" role="radio" class="vseg-opt" data-v="${o.v}">${esc(o.t)}</button>`).join('')}</div>`);
    const ind = el.querySelector('.vseg-ind'), btns = [...el.querySelectorAll('.vseg-opt')];
    const place = () => { const b = btns.find((x) => x.dataset.v === cur); if (b) { ind.style.setProperty('--x', b.offsetLeft + 'px'); ind.style.setProperty('--w', b.offsetWidth + 'px'); } };
    const mark = () => btns.forEach((b) => { const on = b.dataset.v === cur; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    const pick = (v) => { if (v === cur) return; cur = v; mark(); place(); el.classList.add('pressed'); setTimeout(() => el.classList.remove('pressed'), 160); onPick(v); };
    mark();
    requestAnimationFrame(() => { place(); requestAnimationFrame(() => el.classList.remove('no-anim')); });
    if (window.ResizeObserver) new ResizeObserver(place).observe(el);
    btns.forEach((b) => b.addEventListener('click', () => pick(b.dataset.v)));
    el.addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!k) return; e.preventDefault(); const i = (btns.findIndex((b) => b.dataset.v === cur) + k + btns.length) % btns.length; pick(btns[i].dataset.v); btns[i].focus(); });
    return el;
  }

  // ---------- Barra de filtros (#mktFilterBar del HUB) ----------
  function renderFilters() {
    const bar = $('#globalFilters');
    bar.innerHTML = '';
    bar.classList.add('mk-filterbar');
    const f = state.f;
    if (window.CSV) CSV.place(csvTables, () => `Marketing_${state.g.from}_a_${state.g.to}`, () => (curVM || M.view(filters())).records);
    const q = M.quick;
    const allCuentaQuick = [...(q.cuentaTeams || []), ...(q.cuentaPlats || [])];
    const allCampanaQuick = [...(q.campanaTeams || []), ...(q.campanaPlats || [])];
    const avail = typeof M.filterOptions === 'function'
      ? M.filterOptions(filters())
      : { cuentas: M.CUENTAS, campanas: M.campanasDe(f.cuentas), leadReps: M.LEAD_REPS, reps: M.REPS };
    const onCascadeChange = () => {
      if (typeof M.filterOptions === 'function') {
        const next = M.filterOptions(filters());
        const prune = (set, list) => { const ok = new Set(list); [...set].forEach((v) => { if (!ok.has(v)) set.delete(v); }); };
        prune(f.cuentas, next.cuentas);
        prune(f.campanas, next.campanas);
        prune(f.leadReps, next.leadReps);
        prune(f.reps, next.reps);
      }
      refresh('Filtrando');
    };

    const leftGroup = h('<div class="mk-f-left"></div>');
    // Cuenta | Campaña al inicio a la izquierda, sin etiqueta "Agrupar"
    const grp = h('<span class="mk-grp"></span>');
    grp.appendChild(vswitch(state.group, [{ v: 'cuenta', t: 'Cuenta' }, { v: 'campana', t: 'Campaña' }], (v) => { state.group = v; refresh('Agrupando'); }, 'Agrupar por'));
    leftGroup.appendChild(grp);
    leftGroup.appendChild(fechaControl());
    leftGroup.appendChild(multiSelect({
      label: 'Cuenta', allLabel: 'Todas', selected: f.cuentas,
      onChange: onCascadeChange,
      options: avail.cuentas.map((v) => ({ v, t: v })), quick: allCuentaQuick,
    }));
    leftGroup.appendChild(multiSelect({
      label: 'Campaña', allLabel: 'Todas', selected: f.campanas, onChange: onCascadeChange,
      options: avail.campanas.map((v) => ({ v, t: v })), quick: allCampanaQuick,
    }));
    if (xsel) {
      const col = xsel.col || cv('--accent');
      const chip = h(`<span class="x-chip" style="--xc:${col};--xc-ink:${inkOn(col)}"><span class="x-dot"></span><span class="x-t">${esc(XDIM[xsel.dim])}<b>${esc(xText())}</b></span><button type="button" aria-label="Quitar el filtro" title="Quitar el filtro">×</button></span>`);
      chip.querySelector('button').addEventListener('click', () => { xsel = null; refresh('Quitando el filtro'); });
      leftGroup.appendChild(chip);
    }

    const rightGroup = h('<div class="mk-f-right"></div>');
    // Abre o cierra de una vez todos los desgloses (19/11, pedido del usuario). Los actualiza render() (syncHideDesg).
    const showD = h(`<button class="btn pill mk-hide-desg" id="showDesg" type="button" title="Abrir el desglose de los 12 indicadores">${ICON.pie}<span>Desplegar todos</span></button>`);
    showD.addEventListener('click', () => { Object.keys(state.drawers).forEach((s) => (state.drawers[s] = [...SEC[s]])); render(); toast('Desgloses desplegados'); });
    rightGroup.appendChild(showD);
    const hideD = h(`<button class="btn pill mk-hide-desg" id="hideDesg" type="button" hidden title="Cerrar todos los desgloses abiertos">${ICON.x}<span>Ocultar desgloses</span><b></b></button>`);
    hideD.addEventListener('click', () => { Object.keys(state.drawers).forEach((s) => (state.drawers[s] = [])); render(); toast('Desgloses ocultos'); });
    rightGroup.appendChild(hideD);
    rightGroup.appendChild(h('<span class="source" id="sourceBadge"></span>'));
    const clear = h('<button class="btn pill mk-clear-btn" type="button">Limpiar</button>');
    clear.addEventListener('click', () => { const d = DEFAULTS(); state.g = d.g; state.f = d.f; xsel = null; refresh('Restableciendo'); toast('Filtros restablecidos al estado inicial'); });
    rightGroup.appendChild(clear);

    bar.appendChild(leftGroup);
    bar.appendChild(rightGroup);
  }

  // =====================================================================
  // Gráficas
  // =====================================================================
  let charts = [];
  const disposeCharts = () => { charts.forEach((c) => { if (c._ro) c._ro.disconnect(); c.dispose(); }); charts = []; };
  const mk = (el, option) => {
    const c = echarts.init(el, null, { renderer: 'svg' });
    c.setOption(option);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!c.isDisposed()) c.resize(); });
      ro.observe(el);
      c._ro = ro;
    }
    requestAnimationFrame(() => { if (!c.isDisposed()) c.resize(); });
    charts.push(c);
    return c;
  };
  const base = (c) => ({ textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: c.ink2 }, animationDuration: 600 });
  const tipBase = (c) => ({ backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, padding: [8, 12], textStyle: { color: c.ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(16,24,40,.18);' });
  const axTitle = (c) => ({ color: c.ink2, fontSize: 11.5, fontWeight: 600 });
  const yTitle = (c, names, colors = [], gap = 52) => ({ name: names.map((n, k) => (colors[k] ? `{m${k}|●} ` : '') + n).join('    '), nameLocation: 'middle', nameRotate: 90, nameGap: gap, nameTextStyle: { ...axTitle(c), rich: Object.fromEntries(colors.map((col, k) => [`m${k}`, { color: col, fontSize: 13 }])) } });
  const legendTop = (c) => ({ top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, textStyle: { color: c.ink2, fontSize: 12.5 } });
  const topFor = (el) => (el.clientWidth < 560 ? 70 : 48);
  const tip = (title, rows) => `<div class="chart-tip"><div class="t">${title}</div>${rows.map((r) => `<div class="r"><span>${r[2] ? `<i style="background:${r[2]}"></i>` : ''}${esc(r[0])}</span><b>${r[1]}</b></div>`).join('')}</div>`;

  /** Serie diaria → agrupada por la Vista (Día · Semana · Mes · Trimestre · Anual), recalculando las razones con los totales. */
  const BASE_KEYS = ['ventas', 'llamadas', 'costo', 'contestadas', 'perdidas', 'clics', 'impresiones'];
  /** Valor de una métrica a partir de los totales base (las razones se recalculan con los totales, como el HUB).
   *  Perdidas y % contestación son a nivel SESIÓN, con el valor que vino del backend. */
  const metricOf = (t, key) => {
    const ll = t.llamadas;
    return { ventas: t.ventas, llamadas: ll, costo: t.costo, contestadas: t.contestadas, clics: t.clics, impresiones: t.impresiones,
      perdidas: t.perdidas || 0, cpc: t.clics > 0 ? t.costo / t.clics : 0, costo_llamada: ll > 0 ? t.costo / ll : 0,
      costo_venta: t.ventas > 0 ? t.costo / t.ventas : 0, porc_contestacion: ll > 0 ? (t.contestadas / ll) * 100 : 0,
      ctr: t.impresiones > 0 ? (t.clics / t.impresiones) * 100 : 0, conv: ll > 0 ? (t.ventas / ll) * 100 : 0 }[key];
  };
  /** Suma de los totales base de una serie diaria (o de varias, día a día con sumDays). */
  const sumBase = (serie) => { const t = {}; BASE_KEYS.forEach((k) => (t[k] = serie.reduce((s, x) => s + (x[k] || 0), 0))); return t; };
  const sumDays = (series) => series[0].map((_, i) => sumBase(series.map((s) => s[i])));
  function grouped(days, serie, gran) {
    const obj = {}; BASE_KEYS.forEach((k) => (obj[k] = serie.map((s) => s[k])));
    const b = window.Gran ? Gran.bucket(days, obj, gran) : { dates: days, ...obj };
    const rows = b.dates.map((_, i) => { const t = {}; BASE_KEYS.forEach((k) => (t[k] = b[k][i] || 0)); return t; });
    return { dates: b.dates, get: (key) => rows.map((t) => metricOf(t, key)) };
  }
  // Número encima de cada punto (como el total de "Ventas" en Team Sales): corto, sin decimales en dinero.
  const lblTxt = (key) => (p) => { const v = p.value; if (v == null) return ''; const k = MET[key].kind; return k === 'money' ? '$' + fmt.int(v) : k === 'pct' ? NF[1].format(v) + '%' : fmt.int(v); };
  const roomy = (el, n) => n > 0 && (el.clientWidth - 110) / n >= 24;
  // Las 5 campañas/cuentas con más de la métrica (las razones, por ventas) y el resto en "Otros" (como Lead Rep de Team Sales).
  const TOP_N = 5;
  function topEntities(vm, key) {
    const rk = M.RATIOS.includes(key) ? 'ventas' : key;
    const ents = vm.entities.map((e) => ({ name: e.name, serie: e.serie, rank: metricOf(sumBase(e.serie), rk) || 0 })).sort((a, b) => b.rank - a.rank);
    const top = ents.slice(0, TOP_N), rest = ents.slice(TOP_N);
    if (rest.length) top.push({ name: 'Otros', serie: sumDays(rest.map((e) => e.serie)), otros: true });
    return top;
  }
  const xLab = (s) => (window.Gran ? Gran.label(s, state.sec1.gran) : fmt.date(s));
  const xTip = (s) => (window.Gran ? Gran.title(s, state.sec1.gran) : fmt.dateLong(s));

  /** Sección 1 (estilo "Ventas" de Team Sales): hasta 2 métricas (2.ª en eje derecho); con 1 sola, el periodo anterior. Desglose: apilada por campaña/cuenta. */
  function timeline(el, vm) {
    const c = C();
    const s1 = state.sec1;
    const cur = grouped(vm.days, vm.serie, s1.gran);
    const lab = cur.dates.map(xLab);
    const common = {
      ...base(c), legend: legendTop(c),
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: c.axis, type: [4, 4] } } },
      xAxis: { type: 'category', data: lab, boundaryGap: false, name: 'Fecha', nameLocation: 'middle', nameGap: 34, nameTextStyle: axTitle(c), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5, margin: 12, hideOverlap: true } },
    };
    if (s1.desglose) {
      // Como "Ventas" de Team Sales (19/11): áreas apiladas por campaña/cuenta (5 + "Otros") con el total encima de cada
      // punto; la tarjeta de casillas del costado muestra u oculta cada una y el total se recalcula. Las razones (CPC, %…)
      // no se pueden sumar: van como líneas sin apilar y sin total (decisión del usuario).
      const key = s1.kpis[0], ratio = M.RATIOS.includes(key);
      const pal = RANK(c);
      // Razón sin base ese día (sin clics, sin llamadas…): el HUB la muestra "-"; aquí queda como hueco, no como 0.
      const ser = topEntities(vm, key).map((e, i) => ({ name: e.name, data: grouped(vm.days, e.serie, s1.gran).get(key).map((v) => (ratio && !(v > 0) ? null : v)), color: e.otros ? c.axis : pal[i % pal.length], n: metricOf(sumBase(e.serie), key) || 0 }));
      const sel = Object.fromEntries([...s1.off].map((n) => [n, false]));
      const showTot = !ratio && roomy(el, lab.length);
      const totals = (s0 = {}) => lab.map((_, i) => ser.reduce((t, s) => t + (s0[s.name] === false ? 0 : s.data[i] || 0), 0));
      const ch = mk(el, {
        ...common,
        legend: { show: false, data: ser.map((s) => s.name), selected: { ...sel } },
        grid: { left: 16, right: 16, top: 32, bottom: 44, containLabel: true },
        tooltip: { ...common.tooltip, formatter: (ps) => { ps = ps.filter((p) => p.seriesId !== 'tot'); if (!ps.length) return ''; const rows = ps.map((p) => [p.seriesName, fv(key, p.value, false), p.color]); if (!ratio) rows.push(['Total', fv(key, ps.reduce((t, p) => t + (p.value || 0), 0), false)]); return tip(xTip(cur.dates[ps[0].dataIndex]), rows); } },
        yAxis: { type: 'value', ...yTitle(c, [MET[key].label]), boundaryGap: [0, '12%'], splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: fvAxis(key) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
        series: [
          ...ser.map((s) => ({ name: s.name, type: 'line', ...(ratio ? {} : { stack: 'v', areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(s.color, 0.38) }, { offset: 1, color: alpha(s.color, 0.12) }]) } }),
            data: s.data, smooth: 0.3, smoothMonotone: 'x', symbol: 'circle', symbolSize: 7, showSymbol: false, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color, borderColor: c.surface, borderWidth: 2 }, emphasis: { focus: 'series' } })),
          ...(ratio ? [] : [{ id: 'tot', name: 'Total', type: 'line', data: totals(sel), smooth: 0.3, smoothMonotone: 'x', z: 10, silent: true, tooltip: { show: false },
            lineStyle: { opacity: 0 }, symbol: 'circle', symbolSize: 7, showSymbol: showTot, itemStyle: { color: c.surface, borderColor: c.axis, borderWidth: 2 },
            label: { show: showTot, position: 'top', distance: 6, color: c.ink, fontSize: 11, fontWeight: 700, formatter: lblTxt(key) }, labelLayout: { hideOverlap: true } }]),
        ],
      });
      ch._ser = ser;
      ch._setSel = (s0) => ch.setOption({ legend: { selected: Object.fromEntries(ser.map((x) => [x.name, s0[x.name] !== false])) }, ...(ratio ? {} : { series: [{ id: 'tot', data: totals(s0) }] }) });
      return ch;
    }
    // Sin Desglose (19/11, "la estética debe ser la misma que al desglosar, solo se conservan los datos"): mismas áreas,
    // líneas, puntos blancos con el número encima y tarjeta de casillas al costado que en el Desglose. Datos de siempre:
    // hasta 2 métricas (la 2.ª en el eje derecho) o, con 1 sola, la misma métrica en el periodo anterior.
    const [k1, k2] = s1.kpis;
    const ser = [{ name: MET[k1].label, key: k1, data: cur.get(k1), color: c.blue, axis: 0, n: metricOf(sumBase(vm.serie), k1) || 0 }];
    if (k2) ser.push({ name: MET[k2].label, key: k2, data: cur.get(k2), color: c.orange, axis: 1, n: metricOf(sumBase(vm.serie), k2) || 0 });
    else {
      // Periodo anterior: misma métrica, alineada por posición (como el HUB)
      const prev = grouped(vm.pdays, vm.pserie, s1.gran).get(k1);
      ser.push({ name: 'Periodo anterior', key: k1, data: cur.dates.map((_, i) => (prev[i] != null ? prev[i] : null)), color: c.axis, axis: 0, n: metricOf(sumBase(vm.pserie), k1) || 0 });
    }
    const sel = Object.fromEntries([...s1.offN].map((n) => [n, false]));
    const showLbl = roomy(el, lab.length);
    const yAx = (k, i) => ({ type: 'value', ...yTitle(c, [MET[k].label], [], 46), boundaryGap: [0, '12%'], splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: fvAxis(k) }, splitLine: i ? { show: false } : { lineStyle: { color: c.grid, type: [4, 4] } } });
    const ch = mk(el, {
      ...common,
      // Leyenda arriba, como antes: tocar una serie la oculta o la muestra (queda guardado al cambiar filtros).
      legend: { ...legendTop(c), data: ser.map((s) => ({ name: s.name, icon: 'roundRect', itemStyle: { color: s.color, borderWidth: 0 } })), selected: { ...sel }, inactiveColor: c.hair },
      grid: { left: 22, right: k2 ? 26 : 16, top: topFor(el), bottom: 44, containLabel: true },
      tooltip: { ...common.tooltip, formatter: (ps) => { if (!ps.length) return ''; const i = ps[0].dataIndex; return tip(xTip(cur.dates[i]), ps.map((p) => { const s = ser[p.seriesIndex]; return [s.name, s.data[i] == null ? '—' : fv(s.key, s.data[i], false), s.color]; })); } },
      yAxis: k2 ? [yAx(k1, 0), yAx(k2, 1)] : yAx(k1, 0),
      series: ser.map((s, i) => ({ name: s.name, type: 'line', yAxisIndex: s.axis, data: s.data, z: i ? 2 : 3,
        smooth: 0.3, smoothMonotone: 'x', lineStyle: { width: 2, color: s.color }, emphasis: { focus: 'series' },
        // Aquí las áreas se cruzan (no van apiladas): relleno más suave para que no se mezclen en un gris.
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(s.color, 0.22) }, { offset: 1, color: alpha(s.color, 0.03) }]) },
        // Como el total del Desglose: punto blanco con borde gris y el número encima (en la 1.ª métrica).
        symbol: 'circle', symbolSize: 7, showSymbol: !i && showLbl,
        itemStyle: !i && showLbl ? { color: c.surface, borderColor: c.axis, borderWidth: 2 } : { color: s.color, borderColor: c.surface, borderWidth: 2 },
        label: { show: !i && showLbl, position: 'top', distance: 6, color: c.ink, fontSize: 11, fontWeight: 700, formatter: lblTxt(s.key) }, labelLayout: { hideOverlap: true } })),
    });
    ch.on('legendselectchanged', (e) => { s1.offN.clear(); Object.entries(e.selected).forEach(([n, on]) => { if (!on) s1.offN.add(n); }); });
    return ch;
  }

  /** Torta del desglose (estilo "Monthly activity" de Team Sales). Clic en una porción = filtrar toda la página. */
  function donut(el, items, center, dim) {
    const c = C();
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    // El número del centro cabe dentro del hueco (diámetro ≈ 52 % del tamaño): "$74.563,73" se achica en vez de salirse.
    const hole = s * 0.52 * 0.86, txtLen = String(center.value || '').length || 1;
    const big = Math.round(Math.max(11, Math.min(24, s * 0.11, hole / (0.62 * txtLen))));
    const ch = mk(el, {
      ...base(c), animationDuration: 700, animationEasing: 'cubicOut',
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => tip(`<i style="background:${p.color}"></i>${esc(p.name)}`, [[center.metric, center.fmt(p.value)], ['Participación', fmt.pct(p.percent)]]) },
      graphic: [
        { type: 'text', left: 'center', top: '40%', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        { type: 'text', left: 'center', top: '56%', style: { text: center.label, fontSize: 11, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
      ],
      series: [{
        type: 'pie', radius: ['52%', '82%'], center: ['50%', '50%'], padAngle: 3, minAngle: 2, avoidLabelOverlap: false, itemStyle: { borderRadius: 9 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 6 ? Math.round(p.percent) + '%' : ''), fontSize: 11, fontWeight: 700 }, labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 8, itemStyle: { shadowBlur: 18, shadowColor: 'rgba(0,0,0,.26)' } },
        data: items.map((it) => ({ name: it.name, value: it.value, itemStyle: { color: it.color, opacity: xOff(dim, it.name) ? 0.28 : 1 }, label: { color: inkOn(it.color) } })),
      }],
    });
    ch.on('click', (p) => {
      if (p.name) {
        const ev = p.event && p.event.event;
        const multi = !!(ev && (ev.ctrlKey || ev.metaKey)) || !!window._hubMultiClick;
        setX(dim, p.name, p.color, multi);
      }
    });
    return ch;
  }

  /** Resumen Día / Hora. */
  const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const fv6 = (key, v) => { if (!(v > 0)) return '-'; const k = MET[key].kind; if (state.sec6.avg && k === 'int') return NF[1].format(v); return fv(key, v); };
  function deltaInfo(key, cur, prev) {
    const cc = +cur || 0, p = +prev || 0;
    if (p === 0) return cc === 0 ? { txt: '-', cls: 'flat', arrow: '' } : { txt: 'sin datos anteriores', cls: 'flat', arrow: '' };
    const diff = cc - p, up = diff > 0, good = MET[key].inverse ? !up : up;
    return { txt: NF[1].format(Math.abs((diff / p) * 100)) + ' %', cls: good ? 'up' : 'down', arrow: up ? '↑' : '↓' };
  }
  function sec6Day(el, dh) {
    const c = C(), s6 = state.sec6, key = s6.kpi;
    let list = dh.day.map((d) => ({ ...d, name: DAY_NAMES[d.dow] }));
    if (s6.sort === 'value') list = list.slice().sort((a, b) => b.val - a.val);
    const cats = list.map((d) => d.name);
    const col = c.blue; // tonos azules en todo el Resumen Día / Hora (19/11, pedido del usuario)
    const grad = new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: alpha(col, 0.72) }, { offset: 1, color: col }]);
    return mk(el, {
      ...base(c),
      grid: { left: 16, right: el.clientWidth < 560 ? 112 : 140, top: 8, bottom: 8, containLabel: true },
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => { const d = list[p.dataIndex], di = deltaInfo(key, d.val, d.prevVal); return tip(d.name, [[MET[key].label, fv6(key, d.val)], ['Periodo anterior', fv6(key, d.prevVal)], ['Variación', `${di.arrow} ${di.txt}`]]); } },
      xAxis: { type: 'value', show: false, max: (v) => v.max * 1.02 || 1 },
      yAxis: { type: 'category', data: cats, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.ink2, fontSize: 12.5, fontWeight: 600 } },
      series: [{
        type: 'bar', data: list.map((d) => d.val), barWidth: 16, itemStyle: { color: grad, borderRadius: [0, 8, 8, 0] }, showBackground: true, backgroundStyle: { color: alpha(c.grid, 0.6), borderRadius: [0, 8, 8, 0] },
        emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(col, 0.4) } },
        label: { show: true, position: 'right', distance: 10, formatter: (p) => { const d = list[p.dataIndex], di = deltaInfo(key, d.val, d.prevVal); return `{v|${fv6(key, d.val)}}  {${di.cls}|${di.arrow} ${di.txt}}`; },
          rich: { v: { color: c.ink, fontSize: 12.5, fontWeight: 700 }, up: { color: cv('--good-ink'), fontSize: 11.5, fontWeight: 700 }, down: { color: cv('--bad-ink'), fontSize: 11.5, fontWeight: 700 }, flat: { color: c.muted, fontSize: 11, fontWeight: 600 } } },
      }],
    });
  }
  function sec6Heat(el, dh) {
    const c = C(), key = state.sec6.kpi;
    const order = [1, 2, 3, 4, 5, 6, 0];
    const mx = Math.max(0, ...dh.matrix.flat());
    const data = [];
    order.forEach((d, yi) => dh.matrix[d].forEach((v, hr) => { const col = v > 0 ? lerpHex(c.heatB, mx ? v / mx : 0) : c.hair2; data.push({ value: [hr, yi, v], itemStyle: { color: col }, label: { color: v > 0 ? inkOn(col) : c.muted } }); }));
    const showLab = (el.clientWidth - 70) / 24 >= 36;
    return mk(el, {
      ...base(c),
      grid: { left: 52, right: 8, top: 30, bottom: 8 },
      tooltip: { ...tipBase(c), formatter: (p) => { const [hr, yi, v] = p.value; return tip(`${DAY_NAMES[order[yi]]} · ${String(hr).padStart(2, '0')}:00`, [[MET[key].label, fv6(key, v)]]); } },
      xAxis: { type: 'category', data: [...Array(24)].map((_, i) => String(i).padStart(2, '0') + 'h'), position: 'top', axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.muted, fontSize: 10.5, fontWeight: 600 } },
      yAxis: { type: 'category', data: order.map((d) => DAY_SHORT[d]), inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.ink2, fontSize: 12, fontWeight: 600 } },
      series: [{ type: 'heatmap', data, itemStyle: { borderColor: c.surface, borderWidth: 3, borderRadius: 6 }, label: { show: showLab, fontSize: 10, fontWeight: 600, formatter: (p) => (p.value[2] > 0 ? (MET[key].kind === 'int' && !state.sec6.avg ? NF[0].format(p.value[2]) : fv6(key, p.value[2]).replace(' %', '%')) : '') }, emphasis: { itemStyle: { shadowBlur: 12, shadowColor: 'rgba(0,0,0,.25)' } } }],
    });
  }
  function sec6Hour(el, dh) {
    const c = C(), s6 = state.sec6, key = s6.kpi;
    let list = dh.hour.slice();
    if (s6.sort === 'value') list.sort((a, b) => b.val - a.val);
    const col = c.blue; // tonos azules en todo el Resumen Día / Hora
    const grad = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.7) }]);
    return mk(el, {
      ...base(c),
      grid: { left: 16, right: 16, top: 28, bottom: 44, containLabel: true },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(col, 0.06) } }, formatter: (ps) => { const d = list[ps[0].dataIndex], di = deltaInfo(key, d.val, d.prevVal); return tip(`${String(d.hora).padStart(2, '0')}:00 h`, [[MET[key].label, fv6(key, d.val)], ['Periodo anterior', fv6(key, d.prevVal)], ['Variación', `${di.arrow} ${di.txt}`]]); } },
      xAxis: { type: 'category', data: list.map((d) => String(d.hora).padStart(2, '0')), name: 'Hora', nameLocation: 'middle', nameGap: 32, nameTextStyle: axTitle(c), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, interval: 0 } },
      yAxis: { type: 'value', ...yTitle(c, [MET[key].label + (s6.avg && MET[key].kind !== 'pct' && !M.RATIOS.includes(key) ? ' (promedio por día)' : '')], [], 50), splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: fvAxis(key) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [{ type: 'bar', data: list.map((d) => d.val), barMaxWidth: 30, itemStyle: { color: grad, borderRadius: [7, 7, 2, 2] }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(col, 0.4) } },
        label: { show: el.clientWidth / 24 >= 38, position: 'top', distance: 4, color: c.ink2, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? (MET[key].kind === 'int' && !s6.avg ? NF[0].format(p.value) : fv6(key, p.value).replace(' %', '%').replace('$', '$')) : '') } }],
    });
  }

  // =====================================================================
  // Bloques HTML
  // =====================================================================
  const card = (ttl, sub, body, extraHead = '', cls = '', expandable = true, attrs = '') => `<div class="card ${cls}" ${attrs}><div class="card-h"><div><h3>${ttl}</h3>${sub ? `<p>${sub}</p>` : ''}</div><div class="card-tools">${extraHead}${expandable ? `<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(ttl.replace(/<[^>]+>/g, ''))}">${ICON.expand}</button>` : ''}</div></div>${body}</div>`;
  const emptyState = (msg = 'No hay datos para los filtros seleccionados.') => `<div class="empty"><div><b>Sin datos</b>${msg}<br>Prueba ampliando el rango de fechas o limpiando filtros.</div></div>`;
  const rangeTxt = (a, b) => (a === b ? fmt.date(a) : `${fmt.date(a)} – ${fmt.date(b)}`);

  // ---------- Tarjetas de indicador (.kpi2 de Team Sales, con detalle al dejar el cursor 1 s) ----------
  function sparkSVG(values, w = 104, hh = 42) {
    const pts = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return '';
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const P = pts.map(([x, y]) => [((x - x0) / (x1 - x0 || 1)) * (w - 6) + 3, hh - 5 - ((y - y0) / (y1 - y0 || 1)) * (hh - 12)]);
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`; }
    const last = P[P.length - 1], gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${hh}" class="k2-spark" role="img" aria-label="Tendencia del periodo"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--k)" stop-opacity=".28"/><stop offset="1" stop-color="var(--k)" stop-opacity="0"/></linearGradient></defs><path class="area" d="${d} L${last[0].toFixed(1)},${hh} L${P[0][0].toFixed(1)},${hh} Z" fill="url(#${gid})"/><path class="line" d="${d}" fill="none" stroke-width="2.2" stroke-linecap="round"/><circle class="end" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2"/></svg>`;
  }
  /** Ventana de detalle: periodo actual frente al anterior, la misma comparación que hace el HUB en cada tarjeta. */
  function kpiPop(key, v, p, vm) {
    const m = MET[key];
    const di = deltaInfo(key, v, p);
    const mx = Math.max(v, p, 1e-9), w = (x) => Math.max(2, (x / mx) * 100).toFixed(1);
    const nCur = vm.days.length, nPrev = vm.pdays.length;
    return `<div class="k2-pop" role="dialog" aria-label="Detalle de ${esc(m.label)}">
      <div class="k2p-h"><span class="k2p-ic">${ICON[KICON[key]]}</span><div><b>${esc(m.label)}</b><small>${m.inverse ? 'Menor es mejor' : 'Mayor es mejor'}</small></div><button class="k2p-x" type="button" aria-label="Cerrar">×</button></div>
      <div class="k2p-cols">
        <div class="k2p-col cur"><span class="k2p-tag">Periodo actual</span><span class="k2p-range">${rangeTxt(vm.from, vm.to)}</span><span class="k2p-days">${vm.to.slice(0, 4)} · ${nCur} ${nCur === 1 ? 'día' : 'días'}</span><b class="num">${fv(key, v)}</b></div>
        <div class="k2p-col prev"><span class="k2p-tag">Periodo anterior</span><span class="k2p-range">${rangeTxt(vm.prev.from, vm.prev.to)}</span><span class="k2p-days">${vm.prev.to.slice(0, 4)} · ${nPrev} ${nPrev === 1 ? 'día' : 'días'}</span><b class="num">${fv(key, p)}</b></div>
      </div>
      <div class="k2p-var ${di.cls}"><span class="k2p-chip">${di.arrow} ${di.txt}</span><span>${di.cls === 'flat' ? (p ? 'Sin cambio frente al periodo anterior' : 'Sin datos del periodo anterior') : `${di.arrow === '↑' ? 'Subió' : 'Bajó'} frente al periodo anterior · ${di.cls === 'up' ? 'favorable' : 'desfavorable'}`}</span></div>
    </div>`;
  }
  function kpi(sec, key, vm) {
    const m = MET[key], col = KCOLOR(key);
    const v = vm.kpi[key], p = vm.pkpi[key];
    const di = deltaInfo(key, v, p);
    const open = state.drawers[sec].includes(key);
    const cmpIdx = state.compareKeys.indexOf(key);
    const ser = vm.serie.map((s) => s[key]);
    return `<div class="card kpi2 mk-kpi ${open || cmpIdx >= 0 ? 'open' : ''}" data-kpi="${key}" style="--k:${col};--k-ink:${inkOn(col)}" tabindex="0" aria-expanded="false" aria-label="${esc(m.label)}: deja el cursor 1 segundo o pulsa Enter para ver el detalle">
      <div class="k2-top"><span class="k2-ic">${ICON[KICON[key]]}</span>${kpiPop(key, v, p, vm)}
        <div class="p-kpi-actions">
          <button type="button" class="p-kpi-btn-cmp ${cmpIdx >= 0 ? 'on' : ''}" data-mkcmp="${key}" ${cmpIdx >= 0 ? `data-badge="${cmpIdx + 1}"` : ''} aria-pressed="${cmpIdx >= 0}" title="Comparar hasta 2 KPIs">${MK_CMP_ICON}</button>
          <button type="button" class="mk-desg ${open ? 'on' : ''}" data-desg="${sec}:${key}" aria-pressed="${open}" title="${open ? 'Cerrar el desglose' : `Ver desglose por ${GNAME().toLowerCase()}`}">${ICON.pie}<span>Desglose</span></button>
        </div>
      </div>
      <div class="k2-body"><div class="k2-main"><div class="k2-v num">${fv(key, v)}</div><div class="k2-l">${m.label}</div></div>
        <div class="k2-side">${ser.length > 1 ? sparkSVG(ser) : ''}<span class="delta ${di.cls}">${di.arrow ? di.arrow + ' ' : ''}${di.txt}</span></div></div>
      <div class="mk-vs">vs. ${fv(key, p)} periodo anterior</div></div>`;
  }

  // =====================================================================
  // Página
  // =====================================================================
  let curVM = null, allVM = null;
  function render() {
    if (expanded) setExpanded(null);
    disposeCharts();
    const root = $('#tabContent');
    const vm = M.view(filters());
    // Como en Team Sales, la gráfica donde se hizo clic no se filtra a sí misma: los desgloses de la misma dimensión del
    // filtro salen de la vista sin ese filtro (todas las opciones, la elegida resaltada y las demás atenuadas).
    allVM = xsel && xsel.dim === state.group ? M.view(filters(false)) : vm;
    curVM = vm;
    root.classList.toggle('x-active', !!xsel);
    document.documentElement.style.setProperty('--xc', xsel ? xsel.col || cv('--accent') : 'transparent');
    const badge = $('#sourceBadge');
    if (badge) {
      const updatedLabel = fmt.dateTime(M.lastUpdated || M.capturado);
      badge.className = 'source ' + (vm.sample ? 'sample' : 'real');
      badge.innerHTML = vm.sample ? '<span class="dot"></span>Datos de ejemplo · fuera de la captura del HUB' : `<span class="dot"></span>Última actualización ${updatedLabel}`;
      badge.title = vm.sample
        ? `La captura del HUB va del ${fmt.date(M.rango[0])} al ${fmt.date(M.rango[1])}. Los días fuera de ese rango (de este periodo o del anterior) se completan con datos de ejemplo.`
        : `Datos en vivo del HUB · Última actualización ${updatedLabel}.`;
    }
    if (vm.empty) { root.innerHTML = emptyState(); return; }
    const s1 = state.sec1;
    const ttl1 = state.group === 'cuenta' ? 'Métricas por cuenta' : 'Métricas por campaña';
    // Las métricas de cada gráfica van en una tarjeta aparte, al costado (como "Lead Rep" junto a "Datos por Lead rep" en Team Sales, 18/11).
    const side = (ttl, sub, id) => `<div class="card side-card mk-mside"><div class="card-h"><div><h3>${ttl}</h3><p>${sub}</p></div></div><div class="side-filter" id="${id}"></div></div>`;
    const alertMsg = M.isFallback
      ? `No se pudieron cargar los datos en vivo desde PostgreSQL (${esc(M.loadError || 'Error de red')}). Mostrando respaldo estático hasta ${fmt.date(M.rango[1])}.`
      : M.staleWarning ? esc(M.staleWarning) : '';
    const alertHtml = alertMsg ? `
      <div class="mk-data-alert" id="mkDataAlert" role="alert">
        <div class="mk-da-txt">
          <strong>⚠️ Alerta de Datos del HUB</strong>
          <span>${alertMsg}</span>
        </div>
        <div class="mk-da-acts">
          <button type="button" class="btn pill mk-da-retry" id="mkDaRetry">Reintentar</button>
          <button type="button" class="btn pill mk-da-report" id="mkDaReport">Enviar reporte al encargado</button>
        </div>
      </div>` : '';
    root.innerHTML = `
      ${alertHtml}
      <div class="grid g-main-side fg-side-row">
        ${card(ttl1, `<span id="s1-sub"></span>`, `<div class="chart" id="mk-line" style="height:400px"></div>`, '<span id="s1-tools" class="mk-tools"></span>', `mk-sec1 ${s1.desglose ? 'mk-sec1-desg' : ''}`)}
        ${s1.desglose
          // Desglose: la tarjeta de la métrica y, debajo, la de casillas por campaña/cuenta (como "Lead Rep" de Team Sales)
          ? `<div class="mk-side-col">${side('Métrica', `Elige una para verla en ${esc(ttl1)}`, 's1-side')}
              <div class="card side-card mk-gside"><div class="card-h"><div><h3>${GNAME()}</h3><p>Marca o desmarca para verla en ${esc(ttl1)}</p></div></div><div class="side-filter" id="s1-ents"></div></div></div>`
          // Sin Desglose: un solo bloque (19/11, pedido del usuario); clic = 1 métrica, Ctrl+clic = añade 2.ª en eje derecho.
          : side('Métricas', `Clic: 1 métrica · Ctrl + clic: añade una 2.ª en el eje derecho`, 's1-side')}
      </div>
      <div id="mk-compare-host"></div>
      ${[2, 3, 4, 5].map((s) => `<div class="grid g-${SEC[s].length} mk-kpis" data-sec="${s}">${SEC[s].map((k) => `${kpi(s, k, vm)}<div class="mk-drawer-mob" id="dr-mob-${s}-${k}" hidden></div>`).join('')}</div><div class="mk-drawer" id="dr-${s}"></div>`).join('')}
      <div class="grid g-main-side fg-side-row">
        ${card('Resumen Día / Hora', '<span id="s6-sub"></span>', '<div class="chart" id="mk-s6"></div>', '<span id="s6-tools" class="mk-tools"></span>', 'mk-sec6')}
        ${side('Métrica', 'Elige una para verla en Resumen Día / Hora', 's6-side')}
      </div>`;

    const daRetry = $('#mkDaRetry');
    if (daRetry) daRetry.addEventListener('click', async () => {
      daRetry.disabled = true; daRetry.textContent = 'Reintentando...';
      await M.loadRealData(true);
      refreshRangeAfterLoad();
      renderFilters();
      render();
    });
    const daReport = $('#mkDaReport');
    if (daReport) daReport.addEventListener('click', async () => {
      daReport.disabled = true; daReport.textContent = 'Enviando...';
      try {
        const curU = typeof window.getUser === 'function' ? window.getUser() : null;
        const r = await fetch('/api/etl/report-data-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            section: 'Dashboard / Marketing',
            error: M.loadError || M.staleWarning || 'Datos incompletos o respaldo activo',
            maxDate: M.rango && M.rango[1] ? M.rango[1] : M.hoy,
            user: curU ? (curU.name || curU.email || 'Admin') : 'Usuario HUB',
            url: location.href
          })
        });
        daReport.textContent = r.ok ? '✅ Reporte enviado al encargado' : '⚠️ Error al enviar';
      } catch (e) {
        daReport.textContent = '⚠️ Error al enviar';
      }
    });

    // ---- Sección 1 ----
    $('#s1-sub').textContent = s1.desglose
      ? (M.RATIOS.includes(s1.kpis[0])
        ? `${MET[s1.kpis[0]].label} por día · una línea por ${GNAME().toLowerCase()} (las 5 con más ventas y Otros)`
        : `${MET[s1.kpis[0]].label} por día · áreas apiladas por ${GNAME().toLowerCase()} (las 5 con más y Otros)`)
      : s1.kpis.length === 1 ? `${MET[s1.kpis[0]].label} frente al periodo anterior (${rangeTxt(vm.prev.from, vm.prev.to)}) · Ctrl + clic para comparar con otra` : 'Comparando 2 métricas · la 2.ª va en el eje derecho';
    metricSide($('#s1-side'), {
      label: 'Métricas de la gráfica', head: s1.desglose ? '' : 'Eje', radio: s1.desglose,
      isOn: (k) => s1.kpis.includes(k),
      // En el Desglose los colores son los de cada campaña: la métrica va sin punto de color.
      mark: s1.desglose ? null : (k) => { const i = s1.kpis.indexOf(k); return i === 0 ? 'p1' : i === 1 ? 'p2' : ''; },
      note: (k) => { const i = s1.kpis.indexOf(k); return s1.desglose || i < 0 ? '' : i === 0 ? 'Izq.' : 'Der.'; },
      pick: (k, e) => {
        const list = s1.kpis, i = list.indexOf(k);
        const multi = !s1.desglose && !!(e && (e.ctrlKey || e.metaKey));
        if (!multi) {
          if (list.length === 1 && list[0] === k) return false;
          s1.kpis = [k];
        } else if (i >= 0) {
          if (list.length > 1) list.splice(i, 1);
          else { toast('Debe quedar al menos una métrica.'); return false; }
        } else {
          if (list.length >= 2) list.shift();
          list.push(k);
        }
        renderSec1Only();
        return true;
      },
      after: () => $('#s1-side'),
    });
    const tools1 = $('#s1-tools');
    // Orden como en Team Sales: Desglose · Vista · cápsula de periodo · CSV · Ampliar (CSV.decorate junta los cuatro últimos)
    const dBtn = h(`<button type="button" class="btn pill mk-desg-btn ${s1.desglose ? 'on' : ''}" aria-pressed="${s1.desglose}">${ICON.layers}<span>Desglose por ${GNAME().toLowerCase()}</span></button>`);
    dBtn.addEventListener('click', () => { s1.desglose = !s1.desglose; if (s1.desglose && s1.kpis.length > 1) s1.kpis = [s1.kpis[0]]; renderSec1Only(); });
    tools1.appendChild(dBtn);
    if (window.Gran) tools1.appendChild(Gran.select(s1.gran, (g) => { s1.gran = g; renderSec1Only(); }));
    tools1.appendChild(rangeSeg());
    const ch1 = timeline($('#mk-line'), vm);
    if (s1.desglose && window.SeriesPicker && ch1 && ch1._ser) {
      // Tarjeta de casillas (como "Lead Rep" de Team Sales): solo muestra u oculta campañas/cuentas de esta gráfica.
      const off = s1.off;
      const items = ch1._ser.map((s) => ({ v: s.name, t: s.name, n: s.n, nTxt: fv(s1.kpis[0], s.n), sw: s.color }));
      SeriesPicker.attach($('#s1-ents'), { chart: $('#mk-line'), label: GNAME(), col: MET[s1.kpis[0]].label, items, off, onChange: () => ch1._setSel(SeriesPicker.sel(off)) });
      ch1.resize(); // la columna lateral ya tiene su alto: la gráfica ocupa todo el alto de la tarjeta
    }

    // ---- Comparativa de 2 KPIs + Secciones 2 a 5: desgloses abiertos ----
    renderMkCompare(vm);
    [2, 3, 4, 5].forEach((s) => renderDrawer(s));
    syncHideDesg();

    // ---- Sección 6 ----
    renderSec6();
    if (window.CSV) CSV.decorate(root);
  }
  /**
   * Tarjeta de métricas al costado de una gráfica (mismo aspecto que la de "Lead Rep" de Team Sales: casilla, color y columna).
   * No filtra la página: solo elige qué métrica(s) dibuja SU gráfica. radio = se elige una sola (casilla redonda).
   * pick(k) vuelve a dibujar la página; luego se devuelve el foco a la fila elegida (after() da la tarjeta nueva).
   */
  // mark(k) → 'p1' | 'p2' | '' (color de la línea); sin mark no se pone punto de color (el Resumen cambia de color según la vista).
  function metricSide(box, { label, head = '', radio = false, isOn, mark = null, note = () => '', pick, after }) {
    box.innerHTML = `<div class="sf-head dd-opt mk-mhead" aria-hidden="true"><span>Métrica</span>${head ? `<span class="sf-col">${esc(head)}</span>` : ''}</div>
      <div class="sf-list" role="listbox" aria-label="${esc(label)}" ${radio ? '' : 'aria-multiselectable="true"'}>${M.METRIC_KEYS.map((k) => {
        const on = isOn(k), n = note(k);
        return `<div class="dd-opt sf-row ${radio ? 'mk-radio' : ''} ${on ? 'on' : ''}" role="option" aria-selected="${on}" tabindex="0" data-k="${esc(k)}"><span class="box"></span>${mark ? `<span class="mk-sw ${mark(k)}"></span>` : ''}<span class="sf-t" title="${esc(MET[k].label)}">${esc(MET[k].label)}</span>${n ? `<span class="sf-n">${esc(n)}</span>` : ''}</div>`;
      }).join('')}</div>`;
    box.querySelectorAll('.sf-row').forEach((row) => {
      const k = row.dataset.k;
      const go = (e) => { if (pick(k, e)) after()?.querySelector(`.sf-row[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); };
      row.addEventListener('click', (e) => go(e));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
    });
  }
  /** Solo la Sección 1 (cambiar métrica, Vista o Desglose no recalcula el resto de la página). */
  function renderSec1Only() {
    const el = $('#mk-line'); if (!el) return;
    const cardEl = el.closest('.card');
    const wasExpanded = expanded === cardEl;
    render();
    if (wasExpanded) setExpanded($('#mk-line').closest('.card'));
  }

  function syncHideDesg() {
    const b = $('#hideDesg'); if (!b) return;
    const n = Object.values(state.drawers).reduce((t, l) => t + l.length, 0);
    const all = Object.values(SEC).reduce((t, l) => t + l.length, 0);
    b.hidden = !n; b.querySelector('b').textContent = n;
    const s = $('#showDesg'); if (s) s.hidden = n >= all; // "Desplegar todos" se esconde cuando ya están todos abiertos
  }
  function renderMkCompare(vm) {
    const host = $('#mk-compare-host');
    if (!host) return;
    if (!state.compareKeys.length) { host.innerHTML = ''; return; }
    if (state.compareKeys.length === 1) {
      const k1 = state.compareKeys[0];
      host.innerHTML = `<div class="card p-cmp-card" style="padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div style="font-size:12.5px;"><b>Comparativa (1/2):</b> ${esc(MET[k1]?.label || k1)} · <span style="color:var(--muted);">Haz clic en el botón comparar de un 2.º KPI para cruzarlos.</span></div>
        <button type="button" class="icon-btn" id="mk-cmp-clear" title="Cancelar comparativa" aria-label="Cancelar comparativa">${ICON.x}</button>
      </div>`;
      $('#mk-cmp-clear')?.addEventListener('click', () => { state.compareKeys = []; render(); });
      return;
    }
    const [k1, k2] = state.compareKeys;
    const l1 = MET[k1]?.label || k1, l2 = MET[k2]?.label || k2;
    const c = C(), col1 = KCOLOR(k1), col2 = KCOLOR(k2);
    host.innerHTML = `<div class="card p-cmp-card">
      <div class="card-h">
        <div><h3>Comparativa: ${esc(l1)} vs. ${esc(l2)}</h3><p>Línea de tiempo (eje izquierdo / eje derecho) y cruce por ${GNAME().toLowerCase()}</p></div>
        <div class="card-tools"><button type="button" class="icon-btn" id="mk-cmp-clear" title="Cerrar comparativa" aria-label="Cerrar comparativa">${ICON.x}</button></div>
      </div>
      <div class="chart" id="mk-cmp-chart" style="height:290px;"></div>
      <div class="tbl-wrap p-tbl-sticky" id="mk-cmp-table" style="max-height:280px;overflow:auto;margin-top:12px;"></div>
    </div>`;
    $('#mk-cmp-clear')?.addEventListener('click', () => { state.compareKeys = []; render(); });

    const chEl = $('#mk-cmp-chart');
    if (chEl && window.echarts) {
      const ser = vm.serie || [];
      const dates = (vm.days || []).map((d) => xLab(d));
      const v1 = ser.map((d) => +(d[k1] || 0));
      const v2 = ser.map((d) => +(d[k2] || 0));
      const grad1 = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(col1, 0.24) }, { offset: 1, color: alpha(col1, 0.01) }]);
      mk(chEl, {
        ...base(c),
        legend: { top: 0, textStyle: { fontSize: 11.5, color: c.ink2 } },
        grid: { left: 16, right: 16, top: 38, bottom: 26, containLabel: true },
        tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => {
          const i = ps[0]?.dataIndex ?? 0;
          return tip(dates[i] || '', [[l1, fv(k1, v1[i], false), col1], [l2, fv(k2, v2[i], false), col2]]);
        } },
        xAxis: { type: 'category', data: dates, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11 } },
        yAxis: [
          { type: 'value', name: l1, nameTextStyle: { color: col1, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: fvAxis(k1) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
          { type: 'value', name: l2, nameTextStyle: { color: col2, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: fvAxis(k2) }, splitLine: { show: false } }
        ],
        series: [
          { name: l1, type: 'line', yAxisIndex: 0, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: v1, itemStyle: { color: col1 }, lineStyle: { width: 2.6, color: col1 }, areaStyle: { color: grad1 } },
          { name: l2, type: 'line', yAxisIndex: 1, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: v2, itemStyle: { color: col2 }, lineStyle: { width: 2.4, type: 'dashed', color: col2 } }
        ]
      });
    }

    const tblEl = $('#mk-cmp-table');
    if (tblEl) {
      const src = allVM || curVM;
      const b1 = src.breakdown(k1), b2 = src.breakdown(k2);
      const map2 = new Map(b2.list.map((g) => [g.name, g.val || 0]));
      const pal = RANK(c);
      const merged = b1.list.map((g, i) => ({ name: g.name, v1: g.val || 0, v2: map2.get(g.name) || 0, color: pal[i % pal.length] }));
      merged.sort((a, b) => (state.compareSort === 1 ? b.v2 - a.v2 : b.v1 - a.v1));
      const tot1 = vm.kpi[k1] || 0, tot2 = vm.kpi[k2] || 0;
      const sum1 = b1.total || merged.reduce((s, r) => s + r.v1, 0), sum2 = b2.total || merged.reduce((s, r) => s + r.v2, 0);
      tblEl.innerHTML = `<table class="tbl fg-tbl"><thead><tr>
        <th>Posc.</th><th>${GNAME()}</th>
        <th class="r mk-th-sort" data-mkcmpsort="0">${esc(l1)} ${state.compareSort === 0 ? '▼' : ''}</th><th class="r">% Part.</th>
        <th class="r mk-th-sort" data-mkcmpsort="1">${esc(l2)} ${state.compareSort === 1 ? '▼' : ''}</th><th class="r">% Part.</th>
      </tr></thead><tbody>${merged.map((r, idx) => `<tr>
        <td class="num">${idx + 1}</td>
        <td><span class="nm-cell">${mkAccountBadge(r.name, r.color)}<span title="${esc(r.name)}">${esc(r.name)}</span></span></td>
        <td class="r num"><b>${fv(k1, r.v1)}</b></td><td class="r num">${sum1 > 0 ? fmt.pct((r.v1 / sum1) * 100) : '-'}</td>
        <td class="r num"><b>${fv(k2, r.v2)}</b></td><td class="r num">${sum2 > 0 ? fmt.pct((r.v2 / sum2) * 100) : '-'}</td>
      </tr>`).join('')}</tbody><tfoot><tr class="tot-row"><td>—</td><td><b>Total</b></td><td class="r num"><b>${fv(k1, tot1)}</b></td><td class="r num">100%</td><td class="r num"><b>${fv(k2, tot2)}</b></td><td class="r num">100%</td></tr></tfoot></table>`;
      tblEl.querySelectorAll('[data-mkcmpsort]').forEach((th) => th.addEventListener('click', () => {
        state.compareSort = Number(th.dataset.mkcmpsort);
        renderMkCompare(vm);
      }));
    }
    if (window.CSV) CSV.decorate(host);
  }

  function renderDrawer(sec) {
    const box = $(`#dr-${sec}`);
    const keys = state.drawers[sec];
    SEC[sec].forEach((k) => {
      const slot = $(`#dr-mob-${sec}-${k}`);
      if (slot) { slot.innerHTML = ''; slot.hidden = true; }
    });
    if (!keys.length) { box.innerHTML = ''; box.hidden = true; return; }
    const isMobile = window.innerWidth <= 760;
    box.hidden = false;
    const src = allVM || curVM;
    const dim = state.group;
    const nOpen = keys.length; // 1 = 100%, 2 = 77% (vertical), 3+ = 33% (anillo sin logos)
    const is100 = nOpen === 1 && !isMobile;
    const isDonut33 = nOpen >= 3;
    const showLogos = !isDonut33;
    box.className = `mk-drawer grid ${nOpen === 1 ? 'g-1' : nOpen === 2 ? 'g-2' : 'g-3'}`;
    box.innerHTML = keys.map((k) => {
      const sortMode = state.drawerSort[`${sec}:${k}`] || 'val';
      const sortLbl = sortMode === 'az' ? 'A–Z' : sortMode === 'za' ? 'Z–A' : 'Por valor';
      const bKey = `${sec}:${k}`;
      const barDesgBtn = !isDonut33
        ? `<button type="button" class="btn pill mk-dsort ${state.drawerBarDesg.has(bKey) ? 'on' : ''}" data-mkbdesg="${bKey}" title="Apilar por ${GNAME().toLowerCase()}">${ICON.layers}<span>Desglose</span></button>`
        : '';
      const extra = `${barDesgBtn}<button type="button" class="btn pill mk-dsort ${sortMode !== 'val' ? 'on' : ''}" data-dsort="${bKey}" title="Ordenar desglose (Por valor / A–Z / Z–A)">${ICON.sort}<span>${sortLbl}</span></button><button class="icon-btn mk-close" type="button" data-desg="${bKey}" title="Cerrar desglose" aria-label="Cerrar desglose de ${esc(MET[k].label)}">${ICON.x}</button>`;
      const bodyHtml = is100
        ? `<div class="p-dr-split"><div class="chart" id="d-${sec}-${k}" style="height:265px"></div><div class="tbl-wrap p-tbl-sticky" id="t-${sec}-${k}" style="max-height:265px;overflow:auto;"></div></div>`
        : `<div><div class="chart" id="d-${sec}-${k}" style="height:220px"></div><div class="tbl-wrap p-tbl-sticky" id="t-${sec}-${k}" style="max-height:220px;overflow:auto;margin-top:8px;"></div></div>`;
      return card(`Desglose de ${esc(MET[k].label)}`, `Por ${GNAME().toLowerCase()} · ${isDonut33 ? 'anillo de participación' : 'histórico y detalle'}`, bodyHtml, extra, `mk-dcard ${is100 ? 'mk-wide' : ''}`);
    }).join('');
    const c = C(), pal = RANK(c);
    const mobileCharts = [];
    keys.forEach((k) => {
      const { list, total } = src.breakdown(k);
      const el = $(`#d-${sec}-${k}`), tb = $(`#t-${sec}-${k}`);
      if (!list.length) { el.outerHTML = `<div class="empty" style="min-height:120px"><div><b>Sin datos</b>Sin datos registrados para este indicador</div></div>`; return; }
      const top = (k === 'perdidas' ? list.filter((g) => g.val > 0) : list).slice(0, 7);
      const colorOf = (i) => (i < 7 ? pal[i % pal.length] : c.axis);
      const isPct = MET[k].kind === 'pct';
      const ratio = M.RATIOS.includes(k);
      const hasXOnDim = !!(xsel && xsel.dim === dim && xsel.vs && xsel.vs.size);
      const activeList = hasXOnDim ? list.filter((g) => !xOff(dim, g.name)) : list;
      const activeTotal = ratio ? curVM.kpi[k] : activeList.reduce((s, g) => s + (g.val || 0), 0);
      const activePrev = ratio ? curVM.pkpi[k] : activeList.reduce((s, g) => s + (g.prevVal || 0), 0);
      let ch = null;
      if (isDonut33) {
        ch = donut(el, top.map((g, i) => ({ name: g.name, value: g.val, color: colorOf(i) })), { metric: MET[k].label, fmt: (v) => fv(k, v, false), value: fv(k, activeTotal), label: ratio ? 'General' : 'Total' }, dim);
      } else {
        const ser = src.serie || [];
        const dates = (src.days || []).map((d) => xLab(d));
        const col = KCOLOR(k);
        const grad = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.7) }]);
        const bKey = `${sec}:${k}`;
        if (state.drawerBarDesg.has(bKey) && !ratio) {
          const ents = topEntities(src, k);
          const barSeries = ents.map((e, i) => {
            const vals = grouped(src.days, e.serie, 'dia').get(k);
            return {
              name: e.name, type: 'bar', stack: 'tot', barMaxWidth: 28,
              data: vals,
              itemStyle: { color: e.otros ? c.axis : pal[i % pal.length], borderRadius: i === ents.length - 1 ? [7, 7, 0, 0] : [0, 0, 0, 0] }
            };
          });
          const totVals = ser.map((d) => +(d[k] || 0));
          barSeries.push({
            name: 'Total', type: 'line', symbolSize: 0, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false },
            data: totVals, label: { show: true, position: 'top', distance: 4, color: c.ink, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(k, p.value, false) : '') }
          });
          ch = mk(el, {
            ...base(c),
            legend: { top: 0, textStyle: { fontSize: 10.5, color: c.ink2 } },
            grid: { left: 14, right: 14, top: 34, bottom: 26, containLabel: true },
            tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(col, 0.06) } } },
            xAxis: { type: 'category', data: dates, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 10.5 } },
            yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5, formatter: fvAxis(k) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            series: barSeries
          });
        } else {
          const vals = ser.map((d) => +(d[k] || 0));
          ch = mk(el, {
            ...base(c),
            grid: { left: 14, right: 14, top: 26, bottom: 26, containLabel: true },
            tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(col, 0.06) } } },
            xAxis: { type: 'category', data: dates, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 10.5 } },
            yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5, formatter: fvAxis(k) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            series: [{
              name: MET[k].label, type: 'bar', data: vals, barMaxWidth: 28,
              itemStyle: { color: grad, borderRadius: [7, 7, 2, 2] },
              emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(col, 0.4) } },
              label: { show: vals.length <= 18, position: 'top', distance: 4, color: c.ink2, fontSize: 10, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(k, p.value, false) : '') }
            }]
          });
        }
      }
      const totVal = activeTotal;
      const totPrev = activePrev;
      const totDi = totPrev > 0 && totVal > 0 ? deltaInfo(k, totVal, totPrev) : null;
      const sortMode = state.drawerSort[`${sec}:${k}`] || 'val';
      const indexed = list.map((g, i) => ({ ...g, origIdx: i }));
      const rows = sortMode === 'az'
        ? [...indexed].sort((a, b) => String(a.name).localeCompare(String(b.name), 'es', { sensitivity: 'base' }))
        : sortMode === 'za'
          ? [...indexed].sort((a, b) => String(b.name).localeCompare(String(a.name), 'es', { sensitivity: 'base' }))
          : indexed;
      const thArrow = sortMode === 'az' ? ' ↑' : sortMode === 'za' ? ' ↓' : '';
      tb.innerHTML = `<table class="tbl fg-tbl dl-tbl"><thead><tr><th>Posc.</th><th class="mk-th-sort" data-dsort-col="name" title="Clic para ordenar A–Z / Z–A">${GNAME()}${thArrow}</th><th class="r mk-th-sort" data-dsort-col="val" title="Clic para ordenar por valor">Valor${sortMode === 'val' ? ' ↓' : ''}</th><th class="r">% Part.</th><th class="r">% Δ PoP</th></tr></thead><tbody>
        ${rows.map((g, idx) => { const oi = g.origIdx; const part = !isPct && total > 0 && g.val > 0 ? (g.val / total) * 100 : null; const di = g.prevVal > 0 && g.val > 0 ? deltaInfo(k, g.val, g.prevVal) : null; const logoCell = showLogos ? mkAccountBadge(g.name, colorOf(oi)) : `<span class="sw-dot" style="background:${colorOf(oi)}"></span>`; return `<tr data-slice="${oi < 7 ? oi : -1}" ${xAttr(dim, g.name)}><td class="num">${idx + 1}</td><td><span class="nm-cell">${logoCell}<span title="${esc(g.name)}">${esc(g.name)}</span></span></td><td class="r num"><b>${fv(k, g.val)}</b></td><td class="r num">${part != null ? `<span class="mk-part"><span>${fmt.pct(part)}</span><i><em style="width:${Math.min(100, part).toFixed(1)}%"></em></i></span>` : '-'}</td><td class="r num">${di ? `<span class="delta ${di.cls}">${di.arrow} ${di.txt}</span>` : '<span class="muted">-</span>'}</td></tr>`; }).join('')}
      </tbody><tfoot><tr class="tot-row"><td>—</td><td><b>Total</b></td><td class="r num"><b>${fv(k, totVal)}</b></td><td class="r num"><b>${!isPct && totVal > 0 ? fmt.pct(hasXOnDim && total > 0 ? (totVal / total) * 100 : 100) : '-'}</b></td><td class="r num">${totDi ? `<span class="delta ${totDi.cls}">${totDi.arrow} ${totDi.txt}</span>` : '<span class="muted">-</span>'}</td></tr></tfoot></table>`;
      tb.querySelectorAll('th.mk-th-sort').forEach((th) => {
        th.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const id = `${sec}:${k}`;
          if (th.dataset.dsortCol === 'name') {
            state.drawerSort[id] = state.drawerSort[id] === 'az' ? 'za' : 'az';
          } else {
            state.drawerSort[id] = 'val';
          }
          const dcard = tb.closest('.mk-dcard');
          const wasExp = expanded === dcard;
          renderDrawer(sec);
          if (window.CSV) CSV.decorate(box);
          if (wasExp) {
            const newCard = $(`[data-dsort="${id}"]`)?.closest('.mk-dcard');
            if (newCard) setExpanded(newCard);
          }
        });
      });
      if (isDonut33 && ch) {
        tb.querySelectorAll('tbody tr').forEach((tr) => {
          const i = +tr.dataset.slice; if (i < 0) return;
          tr.addEventListener('mouseenter', () => { ch.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); ch.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
          tr.addEventListener('mouseleave', () => { ch.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); ch.dispatchAction({ type: 'hideTip' }); });
        });
      }
      if (isMobile && ch) mobileCharts.push({ key: k, cardEl: el.closest('.mk-dcard'), ch });
    });
    if (window.CSV) CSV.decorate(box);
    if (isMobile) {
      mobileCharts.forEach(({ key, cardEl, ch }) => {
        const slot = $(`#dr-mob-${sec}-${key}`);
        if (slot && cardEl) {
          slot.appendChild(cardEl);
          slot.hidden = false;
          requestAnimationFrame(() => ch && ch.resize());
        }
      });
      box.hidden = true;
    }
  }

  function renderSec6() {
    const el = $('#mk-s6');
    if (!el) return;
    if (window.echarts) {
      const old = echarts.getInstanceByDom(el);
      if (old) {
        old.dispose();
        charts = charts.filter((c) => c !== old);
      }
    }
    const s6 = state.sec6;
    const dh = M.dayHour(filters(), { kpi: s6.kpi, avg: s6.avg });
    const tools = $('#s6-tools');
    if (tools) {
      const extraBtns = [...tools.querySelectorAll('[data-csv], [data-expand]')];
      tools.innerHTML = '';
      tools.appendChild(vswitch(s6.view, [{ v: 'day', t: 'Día' }, { v: 'dayhour', t: 'Día / Hora' }, { v: 'hour', t: 'Hora' }], (v) => { s6.view = v; redrawSec6(); }, 'Vista del resumen'));
      tools.appendChild(vswitch(s6.avg ? 'prom' : 'total', [{ v: 'prom', t: 'Promedio' }, { v: 'total', t: 'Total' }], (v) => { s6.avg = v === 'prom'; redrawSec6(); }, 'Promedio o total'));
      if (s6.view !== 'dayhour') {
        const sb = h(`<button type="button" class="btn pill mk-sort">${ICON.sort}<span>Orden: ${s6.sort === 'chrono' ? 'Cronológico' : 'Por cantidad'}</span></button>`);
        sb.addEventListener('click', () => { s6.sort = s6.sort === 'chrono' ? 'value' : 'chrono'; redrawSec6(); });
        tools.appendChild(sb);
      }
      extraBtns.forEach((b) => tools.appendChild(b));
    }
    metricSide($('#s6-side'), {
      label: 'Métrica del resumen', radio: true,
      isOn: (k) => k === s6.kpi,
      pick: (k) => { if (k === s6.kpi) return false; s6.kpi = k; redrawSec6(); return true; },
      after: () => $('#s6-side'),
    });
    const r = M.diaHoraRango;
    $('#s6-sub').innerHTML = `${s6.view === 'day' ? 'Por día de la semana' : s6.view === 'dayhour' ? 'Día de la semana × hora · intensidad del color = valor' : 'Por hora del día'} · ${s6.avg ? 'promedio por día' : 'total del periodo'} · ${esc(MET[s6.kpi].label)}${dh.sample ? ` <span class="mk-sample" title="El HUB entregó el resumen por día y hora solo para el ${fmt.date(r.actual[0])} – ${fmt.date(r.actual[1])} y su periodo anterior. Para otro periodo se muestran datos de ejemplo.">Datos de ejemplo</span>` : ''}`;
    el.style.height = s6.view === 'day' ? '300px' : s6.view === 'dayhour' ? '320px' : '340px';
    if (s6.view === 'day') sec6Day(el, dh);
    else if (s6.view === 'dayhour') sec6Heat(el, dh);
    else sec6Hour(el, dh);
  }
  /** Solo la Sección 6. */
  function redrawSec6() {
    renderSec6();
  }
  M.onDayHourReady = () => { if ($('#mk-s6')) renderSec6(); };

  // ---------- CSV general (encabezado): indicadores, serie diaria y resumen por día ----------
  function csvTables() {
    const vm = curVM || M.view(filters());
    const ks = M.METRIC_KEYS;
    return [
      { title: `Marketing · ${state.g.from} a ${state.g.to}${xsel ? ` · ${XDIM[xsel.dim]}: ${xText()}` : ''}`, cols: ['Indicador', 'Periodo actual', 'Periodo anterior'], rows: ks.map((k) => [MET[k].label, +vm.kpi[k].toFixed(2), +vm.pkpi[k].toFixed(2)]) },
      { title: 'Serie diaria', cols: ['Fecha', ...ks.map((k) => MET[k].label)], rows: vm.days.map((d, i) => [d, ...ks.map((k) => +vm.serie[i][k].toFixed(2))]) },
    ];
  }

  // =====================================================================
  // Interacción: tarjetas con detalle (1 s), desgloses, filtro desde tablas, ampliar
  // =====================================================================
  const KPI_HOLD_MS = 1000;
  let kpiHover = null, kpiHoldT = null;
  const kpiClose = (k) => { if (!k) return; k.classList.remove('pop-open', 'k2-wait', 'pop-right', 'pop-up'); k.setAttribute('aria-expanded', 'false'); };
  function kpiOpen(k) {
    document.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && kpiClose(x));
    k.classList.remove('k2-wait', 'pop-right', 'pop-up'); k.classList.add('pop-open'); k.setAttribute('aria-expanded', 'true');
    const pop = k.querySelector('.k2-pop'), r = k.getBoundingClientRect();
    if (r.left + pop.offsetWidth > window.innerWidth - 12) k.classList.add('pop-right');
    if (window.innerHeight - r.bottom < pop.offsetHeight + 16 && r.top > pop.offsetHeight + 16) k.classList.add('pop-up');
  }
  function kpiLeave(k) { clearTimeout(kpiHoldT); k.classList.remove('k2-wait'); if (k.classList.contains('pop-open')) k._closeT = setTimeout(() => kpiClose(k), 220); kpiHover = null; }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const k = e.target.closest('.kpi2');
    if (k === kpiHover) return;
    if (kpiHover) kpiLeave(kpiHover);
    if (!k || e.target.closest('.mk-desg')) { if (k) kpiHover = null; return; }
    kpiHover = k; clearTimeout(k._closeT);
    if (k.classList.contains('pop-open')) return;
    void k.offsetWidth; k.classList.add('k2-wait');
    kpiHoldT = setTimeout(() => { if (k.isConnected && kpiHover === k) kpiOpen(k); }, KPI_HOLD_MS);
  });
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget && kpiHover) kpiLeave(kpiHover); });
  document.addEventListener('click', (e) => {
    // Guard de sección: si no estamos en Marketing, no tocar #tabContent.
    if (window.HUB_SECCION && window.HUB_SECCION !== 'marketing') return;
    // Orden del desglose (Por valor / A–Z / Z–A)
    const dsort = e.target.closest('[data-dsort]');
    if (dsort) {
      e.stopPropagation();
      const [sec, key] = dsort.dataset.dsort.split(':');
      const id = `${sec}:${key}`;
      const cur = state.drawerSort[id] || 'val';
      state.drawerSort[id] = cur === 'val' ? 'az' : cur === 'az' ? 'za' : 'val';
      const dcard = dsort.closest('.mk-dcard');
      const wasExp = expanded === dcard;
      renderDrawer(Number(sec));
      if (window.CSV) CSV.decorate($(`#dr-${sec}`));
      if (wasExp) {
        const newCard = $(`[data-dsort="${id}"]`)?.closest('.mk-dcard');
        if (newCard) setExpanded(newCard);
      }
      return;
    }
    const bdesg = e.target.closest('[data-mkbdesg]');
    if (bdesg) {
      e.stopPropagation();
      const bKey = bdesg.dataset.mkbdesg;
      if (state.drawerBarDesg.has(bKey)) state.drawerBarDesg.delete(bKey);
      else state.drawerBarDesg.add(bKey);
      const sec = Number(bKey.split(':')[0]);
      renderDrawer(sec);
      if (window.CSV) CSV.decorate($(`#dr-${sec}`));
      return;
    }
    const mkcmp = e.target.closest('[data-mkcmp]');
    if (mkcmp) {
      e.stopPropagation();
      const kk = mkcmp.dataset.mkcmp;
      const idx = state.compareKeys.indexOf(kk);
      if (idx >= 0) state.compareKeys.splice(idx, 1);
      else if (state.compareKeys.length < 2) state.compareKeys.push(kk);
      else state.compareKeys = [state.compareKeys[1], kk];
      render();
      if (state.compareKeys.length === 2) {
        requestAnimationFrame(() => $('#mk-compare-host')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      }
      return;
    }
    // Desglose de una tarjeta (abre o cierra su torta + tabla, como el botón de cada tarjeta del HUB)
    const dg = e.target.closest('[data-desg]');
    if (dg) {
      e.stopPropagation();
      const [sec, key] = dg.dataset.desg.split(':');
      const list = state.drawers[sec], i = list.indexOf(key);
      if (i >= 0) list.splice(i, 1); else list.push(key);
      render();
      return;
    }
    const k = e.target.closest('.kpi2');
    if (e.target.closest('.k2p-x')) { kpiClose(k); return; }
    document.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && kpiClose(x));
    if (k && e.pointerType && e.pointerType !== 'mouse' && !e.target.closest('.k2-pop')) (k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k));
  });
  document.addEventListener('keydown', (e) => {
    const k = e.target.closest && e.target.closest('.kpi2');
    if (k && e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k); }
  });

  // Filas de las tablas de desglose: clic = mostrar solo esa campaña / cuenta; Ctrl + clic = seleccionar más de 1 opción
  document.addEventListener('pointerdown', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
  document.addEventListener('click', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
  document.addEventListener('keydown', (e) => { window._hubMultiClick = !!(e.ctrlKey || e.metaKey); }, true);
  const xPickOf = (e) => { const el = e.target.closest && e.target.closest('#tabContent [data-xdim]'); return el && !e.target.closest('button, a, input') ? el : null; };
  // Guard: solo cuando Marketing es la sección activa.
  document.addEventListener('click', (e) => {
    if (window.HUB_SECCION && window.HUB_SECCION !== 'marketing') return;
    const el = xPickOf(e);
    if (el) { const dot = el.querySelector('.sw-dot'); setX(el.dataset.xdim, el.dataset.xv, dot ? dot.style.background && rgbToHex(getComputedStyle(dot).backgroundColor) : null, !!(e.ctrlKey || e.metaKey)); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (window.HUB_SECCION && window.HUB_SECCION !== 'marketing') return;
    const el = xPickOf(e);
    if (el && e.target === el) { e.preventDefault(); const dot = el.querySelector('.sw-dot'); setX(el.dataset.xdim, el.dataset.xv, dot ? rgbToHex(getComputedStyle(dot).backgroundColor) : null, !!(e.ctrlKey || e.metaKey)); }
  });
  const rgbToHex = (rgb) => { const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(rgb || ''); return m ? '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('') : null; };

  // =====================================================================
  // Marco: tema, menú, avisos, tarjetas ampliables
  // =====================================================================
  let toastT;
  function toast(msg) {
    const t = $('#toast') || $('#mktToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2800);
  }
  const isDark = () => {
    const a = document.documentElement.getAttribute('data-theme');
    return a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const syncThemeLabel = () => {
    const el = $('#themeLabel');
    if (el) el.innerHTML = isDark() ? 'LIGHT<br>MODE' : 'DARK<br>MODE';
  };
  const themeToggle = $('#themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      store.set('ts-theme', next);
      syncThemeLabel();
      renderFilters();
      render();
    });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!document.documentElement.getAttribute('data-theme')) {
      syncThemeLabel();
      render();
    }
  });
  const themeToggleRail = $('#themeToggleRail');
  if (themeToggleRail) {
    themeToggleRail.addEventListener('click', () => themeToggle && themeToggle.click());
  }
  // Colapsar / expandir el panel lateral (toggleSidebar del HUB); las gráficas se ajustan al nuevo ancho al terminar la animación.
  document.querySelectorAll('[data-sidebar-toggle]').forEach((b) => b.addEventListener('click', () => {
    const on = document.body.classList.toggle('sidebar-collapsed');
    store.set('hub_sidebar_collapsed', on ? 'true' : 'false');
    setTimeout(() => resizeIn(document), 280);
  }));
  const menuBtn = $('#menuBtn');
  if (menuBtn) {
    menuBtn.addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.toggle('nav-open'); });
  }
  document.addEventListener('click', (e) => {
    const sidebar = $('#sidebar');
    if (sidebar && document.body.classList.contains('nav-open') && !sidebar.contains(e.target)) {
      document.body.classList.remove('nav-open');
    }
  });
  document.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    toast('Esta copia solo tiene la pestaña Marketing.');
  }));
  const refreshBtn = $('#refreshBtn') || $('#mktRefreshBtn');
  if (refreshBtn && !refreshBtn.dataset.boundMarketing) {
    refreshBtn.dataset.boundMarketing = 'true';
    refreshBtn.addEventListener('click', async () => {
      if (window.Loader) Loader.show('Actualizando datos desde base de datos...');
      if (typeof M.loadRealData === 'function') {
        await M.loadRealData(true);
        refreshRangeAfterLoad();
      }
      await refresh('Actualizando vista');
      toast(`Vista actualizada · Última actualización ${fmt.dateTime(M.lastUpdated || M.capturado)}`);
    });
  }
  const resizeIn = (root) => root.querySelectorAll('.chart').forEach((el) => {
    if (typeof echarts !== 'undefined') {
      const inst = echarts.getInstanceByDom(el);
      if (inst) inst.resize();
    }
  });
  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => resizeIn(document), 120);
  });

  let expanded = null;
  function setExpanded(cardEl) {
    const backdrop = $('#backdrop');
    if (expanded) {
      const prev = expanded;
      prev.classList.remove('expanded');
      const b = prev.querySelector('[data-expand]'); if (b) { b.innerHTML = ICON.expand; b.title = 'Ampliar'; }
      expanded = null;
      if (backdrop) backdrop.classList.remove('show');
      document.body.classList.remove('has-expanded');
      requestAnimationFrame(() => resizeIn(prev));
      if (prev === cardEl) return;
    }
    if (!cardEl) return;
    cardEl.classList.add('expanded');
    const b = cardEl.querySelector('[data-expand]'); if (b) { b.innerHTML = ICON.collapse; b.title = 'Cerrar'; }
    expanded = cardEl;
    if (backdrop) backdrop.classList.add('show');
    document.body.classList.add('has-expanded');
    requestAnimationFrame(() => resizeIn(cardEl)); setTimeout(() => resizeIn(cardEl), 240);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-expand]'); if (b) { e.stopPropagation(); setExpanded(b.closest('.card')); } });
  const backdrop = $('#backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', () => setExpanded(null));
  }
  // Esc cierra, en orden: el detalle de una tarjeta, la tarjeta ampliada y, al final, el filtro desde las gráficas.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || openDD) return;
    const pops = document.querySelectorAll('.kpi2.pop-open');
    if (pops.length) { pops.forEach(kpiClose); return; }
    if (expanded) { setExpanded(null); return; }
    if (xsel) { xsel = null; refresh('Quitando el filtro'); }
  });

  const dispose = () => {
    disposeCharts();
    if (expanded) setExpanded(null);
    const root = $('#tabContent');
    if (root) root.innerHTML = '';
    const filtersEl = $('#globalFilters');
    if (filtersEl) filtersEl.innerHTML = '';
    const csvSlot = $('#csvSlot');
    if (csvSlot) csvSlot.innerHTML = '';
  };

  // 23/11 (pedido del usuario): tras cargar datos reales, re-aplicar el preset activo para que
  // state.g.from/to reflejen el nuevo M.hoy (ahora R_TO, la fecha más reciente con datos) en vez
  // del fijo de la captura. Si el usuario había elegido un rango custom, se respeta.
  const refreshRangeAfterLoad = () => {
    if (!state.g || state.g.preset === 'custom') return;
    const p = PRESETS.find((x) => x.id === state.g.preset);
    if (!p) return;
    Object.assign(state.g, p.range());
  };

  const startApp = async () => {
    if (window.Loader) Loader.show('Consultando datos de marketing...');
    try {
      if (typeof M.loadRealData === 'function') {
        await M.loadRealData();
        refreshRangeAfterLoad();
      }
      syncThemeLabel();
      renderFilters();
      render();
    } catch (err) {
      console.error('Error iniciando MarketingApp:', err);
    } finally {
      if (window.Loader) Loader.hide(0);
    }
  };

  window.MarketingApp = {
    render: startApp,
    refresh,
    dispose
  };

  // Auto-iniciar si se corre en la copia standalone (index.html de descargas)
  if (window.HUB_SECCION === 'marketing' || document.getElementById('copyNoteText')) {
    startApp();
  }
})();
