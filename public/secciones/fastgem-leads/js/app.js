/* Fastgem Leads — copia de trabajo. UI, filtros y gráficas (ECharts).
   Reutiliza los componentes de Fastgem y Team Sales (filtros píldora, Fecha, tarjetas de indicador con detalle, tortas con
   tabla de Looker, listas-filtro al costado, mapas de EE. UU. con marcas, ranking con medallas, tarjetas ampliables). */
(function () {
  const M = window.FastgemLeadsModel || window.Model;
  const D = M.dates;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // =====================================================================
  // Formato (es-CO)
  // =====================================================================
  const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF = [nf(0), nf(1), nf(2)];
  const fmt = {
    int: (v) => (v == null ? '—' : NF[0].format(Math.round(v))),
    pct2: (v) => (v == null ? '—' : NF[2].format(v) + ' %'), // como Looker: 30,09 %
    pct0: (v) => (v == null ? '—' : NF[0].format(v) + ' %'), // etiquetas de la combinada (Looker: 25 %)
    pct1: (v) => (v == null ? '—' : NF[1].format(v) + ' %'), // torta de cuentas (Looker: 75,3 %)
    date: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', ''),
    dateLong: (iso) => new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)),
  };

  // Métricas. label = nombre EXACTO de Looker (regla del proyecto: los textos son los del original).
  const MET = {
    created: { label: 'Created', kind: 'int', icon: 'doc' },
    converted: { label: 'Converted', kind: 'int', icon: 'check' },
    conv: { label: 'Conversión leads', kind: 'pct', icon: 'chart' },
  };
  const NC_LABEL = 'No converted (fx)';
  const fv = (key, v) => (MET[key].kind === 'pct' ? fmt.pct2(v) : fmt.int(v));

  // =====================================================================
  // Iconos
  // =====================================================================
  const ICON = {
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.5-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    up: '<svg viewBox="0 0 10 10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>',
    person: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4.5"/><path d="M3 22c.6-5 4.3-8 9-8s8.4 3 9 8z"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  };

  // =====================================================================
  // Colores (tokens CSS, respetan modo claro/oscuro)
  // =====================================================================
  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // Filtro desde un gráfico (17/11, pedido del usuario; igual que en Fastgem y Team Sales): xsel = { dim, vs: Set,
  // labels: Map } o null, con una o varias opciones de una misma dimensión. Mientras está activo, todos los gráficos
  // toman tonos del color de lo elegido; los mapas de calor siguen en naranja.
  let xsel = null;
  const mixHex = (hex, t) => { const n = parseInt(String(hex).replace('#', ''), 16), to = t < 0 ? 0 : 255, a = Math.abs(t); const ch = (s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * a); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const XKEYS = ['blue', 'yellow', 'aqua', 'orange', 'magenta', 'violet', 'green', 'red'];
  const XTONES = [0, -0.3, 0.42, -0.52, 0.62, 0.22, -0.16, 0.78];
  const C = () => {
    const c = C0();
    if (!xsel) return c;
    const base = xColor(c);
    const keys = [...XKEYS].sort((a, b) => (c[b] === base) - (c[a] === base)); // el color de lo elegido queda igual
    keys.forEach((k, i) => (c[k] = mixHex(base, XTONES[i])));
    // Barras de leads, convertidos y línea de conversión: los mismos tonos del "tema del líder" de Team Sales
    c.nc = base; c.conv = mixHex(base, 0.45); c.rate = mixHex(base, -0.38);
    return c;
  };
  const C0 = () => ({
    ink: cv('--ink'), ink2: cv('--ink-2'), muted: cv('--muted'), grid: cv('--grid'), axis: cv('--axis'), surface: cv('--surface'), surface2: cv('--surface-2'), hair: cv('--hair'), hair2: cv('--hair-2'),
    blue: cv('--s-blue'), orange: cv('--s-orange'), aqua: cv('--s-aqua'), yellow: cv('--s-yellow'), magenta: cv('--s-magenta'), green: cv('--s-green'), violet: cv('--s-violet'), red: cv('--s-red'),
    // Mismos colores de las combinadas de Team Sales: barras de leads, convertidos y línea de conversión
    nc: cv('--c-answered'), conv: cv('--c-ventas'), rate: cv('--c-conv'),
    heat: ['--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5', '--heat-6', '--heat-7'].map(cv), // escala naranja (fastgem.css)
    heatTint: cv('--heat-5'),
  });
  const lerpHex = (stops, t) => { t = Math.max(0, Math.min(1, t)); const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i; const a = parseInt(stops[i].replace('#', ''), 16), b = parseInt(stops[i + 1].replace('#', ''), 16); const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * f); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const alpha = (hex, a) => { const n = parseInt(String(hex).replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  const inkOn = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; return L > 0.36 ? '#0b0b0b' : '#ffffff'; };

  // Lead Rep: mismo color por grupo que en Team Sales y Fastgem. Las fotos de
  // los líderes salen del Cruce de Datos (usuarios.foto_url), no de archivos
  // estáticos — se resuelven a través de M.LEADER_PHOTOS cuando está disponible.
  const LEAD_INFO = {
    'NELSON FLOYD (GRUPO 1)': { id: 'G1' },
    'OLMEDO DAVILA (GRUPO 2)': { id: 'G2' },
    'JUAN SOTO (GRUPO 2)': { id: 'G2' },
    'RAMIRO GODOY (GRUPO 3)': { id: 'G3' },
    'HENRY ANGULO (GRUPO 4)': { id: 'G4' },
    'Camilo Pereanez (Grupo 4)': { id: 'G4' },
    'CAMILO PEREANEZ (GRUPO 4)': { id: 'G4' },
    'DANIELA GIRALDO (GRUPO 5)': { id: 'G5' },
    'ENLACE DIGITAL MASTER': { id: 'ENLACE' },
    'OCR MASTER': { id: 'OCR' },
    'GBS MASTER': { id: 'GBS' },
  };
  const leadId = (name) => (LEAD_INFO[name] || {}).id || ((/GRUPO\s*(\d)/i.exec(name || '') || [])[1] ? 'G' + /GRUPO\s*(\d)/i.exec(name)[1] : null);
  const idColor = (id, c = C()) => ({ G1: c.blue, G2: c.orange, G3: c.aqua, G4: c.yellow, G5: c.magenta, GBS: c.violet, OCR: c.red, ENLACE: c.green }[id] || c.axis);
  const leadColor = (name, c = C()) => idColor(leadId(name), c);
  // Las fotos vienen del Cruce de Datos. Si el usuario del lead_rep tiene
  // foto_url cargada, la expondrá window.__LEADER_PHOTOS (por nombre o por id);
  // si no, se muestra la inicial.
  const leadPhoto = (name) => {
    const map = window.__LEADER_PHOTOS || {};
    return map[name] || map[leadId(name)] || (window.getUserThumbPhoto ? window.getUserThumbPhoto(name) : null) || null;
  };
  const repLead = (rep) => M.REP_LEAD[rep] || '';
  const repColor = (rep, c = C()) => leadColor(repLead(rep), c);
  const title = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  const leadShort = (n) => { let s = (n || '').replace(/\s*\(.*\)$/, ''); if (/\sMASTER$/.test(s)) { s = s.replace(/\s*MASTER$/, ''); return s.length <= 4 ? s : title(s); } return title(s); };
  const repShort = (n) => title(n.replace(/\s*\(.*\)$/, '')).split(' ').slice(0, 2).join(' ');

  // Cuentas: mismos colores de Team Sales por cuenta (Allitech azul, ROYI magenta, HERI violeta, NEXOTL aqua, resto gris).
  const cuentaColor = (name, c = C()) => { const n = (name || '').toLowerCase(); return /allitech/.test(n) ? c.blue : /royi/.test(n) ? c.magenta : /heri/.test(n) ? c.violet : /nexotl|nextl/.test(n) ? c.aqua : c.axis; };

  // ---------- Filtro desde los gráficos (17/11) ----------
  const XDIM_NAME = { cuenta: 'Cuentas', campaign: 'Campaign', rep: 'Rep', prov: 'Proveedor', tipo: 'Tipo de llamada' };
  // Qué filtro del modelo recibe cada dimensión (los mismos de los controles: no se toca data-model.js).
  const XKEY = { cuenta: 'cuentas', campaign: 'campaigns', rep: 'reps', prov: 'provs', tipo: 'tipos' };
  function xColor(c0 = C0()) {
    if (!xsel) return null;
    const dim = xsel.dim, v = [...xsel.vs][0]; // con varias elegidas, el color de la primera
    const col = dim === 'cuenta' ? cuentaColor(v, c0) : dim === 'rep' ? repColor(v, c0) : null;
    return !col || col === c0.axis || !/^#[0-9a-f]{6}$/i.test(col) ? cv('--accent') : col; // sin color propio o gris: el acento del HUB
  }
  const xDim = (dim, v) => !!xsel && xsel.dim === dim && !xsel.vs.has(v);
  const xOn = (dim, v) => !!xsel && xsel.dim === dim && xsel.vs.has(v);
  const xOpacity = (dim, v, on = 1) => (dim && xDim(dim, v) ? 0.28 : on);
  const xText = () => { const l = [...xsel.labels.values()]; return l.length <= 2 ? l.join(', ') : `${l[0]} y ${l.length - 1} más`; };
  const xAttr = (dim, v, label = v, cls = '') => `data-xdim="${dim}" data-xv="${esc(v)}" data-xl="${esc(label)}" class="x-pick ${cls} ${xOn(dim, v) ? 'x-on' : xDim(dim, v) ? 'x-off' : ''}" tabindex="0" title="${xOn(dim, v) ? 'Clic para quitarla del filtro' : xsel && xsel.dim === dim ? `Clic para sumar ${esc(label)} al filtro` : `Clic para filtrar la sección por ${esc(label)}`}"`;
  // Varias a la vez: clic en otra opción de la misma dimensión la suma; clic en una elegida la quita (si era la única,
  // se quita el filtro); clic en otra dimensión empieza de nuevo.
  function setX(dim, v, label = v, multi = !!window._hubMultiClick) {
    if (!multi) {
      if (xsel && xsel.dim === dim && xsel.vs.size === 1 && xsel.vs.has(v)) xsel = null;
      else xsel = { dim, vs: new Set([v]), labels: new Map([[v, label]]) };
    } else {
      if (!xsel || xsel.dim !== dim) xsel = { dim, vs: new Set([v]), labels: new Map([[v, label]]) };
      else if (xsel.vs.has(v)) { xsel.vs.delete(v); xsel.labels.delete(v); if (!xsel.vs.size) xsel = null; }
      else { xsel.vs.add(v); xsel.labels.set(v, label); }
    }
    renderFilters(); renderTab();
    if (xsel) toast(`Sección filtrada por ${XDIM_NAME[dim]}: ${xText()}. Clic para ver solo una · Ctrl + clic para seleccionar varias.`);
  }
  // Clic en una barra o en su nombre del eje = filtrar por esa categoría.
  const pickByCategory = (ch, dim, cats, axis, labelOf = (v) => v) => {
    ch.setOption({ [axis]: { triggerEvent: true } });
    ch.on('click', (p) => { const v = p.componentType === axis ? p.value : p.componentType === 'series' && p.seriesType === 'bar' ? cats[p.dataIndex] : null; if (v != null) setX(dim, v, labelOf(v)); });
  };

  // =====================================================================
  // Estado y filtros
  // =====================================================================
  const ALL_CUENTAS = () => new Set(M.CUENTAS);
  // Looker abre la página con "últimos 30 días" (captura del 13/11: 14 oct – 12 nov 2026) y Lead Rep = los 5 líderes de grupo.
  const DEFAULTS = () => ({
    g: { preset: '30d', from: M.realRange.from, to: M.realRange.to, days: new Set(), cuentas: ALL_CUENTAS() },
    f: { campaigns: new Set(), leads: new Set(M.LEADS_DEFAULT), reps: new Set(), states: new Set(), cities: new Set(), weekdays: new Set(), provs: new Set(), tipos: new Set() },
  });
  // Una sola página, igual que la página "Leads" de Looker (pedido del usuario 13/11): sin subpestañas.
  const state = { tab: 'leads', ...DEFAULTS(), pieBy: 'cuenta', gran: 'semana' }; // gran: "Vista" de "Leads Created y Converted" (17/11; Looker: por semana) // pieBy: torta "Converted" por Cuenta o por Campaign (interruptor, 17/11)
  const WEEKDAYS_OPTS = [
    { v: 'lunes', dow: 1, t: 'Lunes' },
    { v: 'martes', dow: 2, t: 'Martes' },
    { v: 'miércoles', dow: 3, t: 'Miércoles' },
    { v: 'jueves', dow: 4, t: 'Jueves' },
    { v: 'viernes', dow: 5, t: 'Viernes' },
    { v: 'sábado', dow: 6, t: 'Sábado' },
    { v: 'domingo', dow: 0, t: 'Domingo' },
  ];
  const PRESETS = [
    { id: 'ayer', short: 'Ayer', label: 'Ayer', range: () => { const y = D.addDays(M.anchor, -1); return { from: y, to: y }; } },
    { id: '7d', short: '7 días', range: () => ({ from: D.addDays(M.anchor, -7), to: D.addDays(M.anchor, -1) }) },
    { id: '14d', short: '14 días', range: () => ({ from: D.addDays(M.anchor, -14), to: D.addDays(M.anchor, -1) }) },
    { id: '30d', short: '30 días', range: () => ({ from: D.addDays(M.anchor, -30), to: D.addDays(M.anchor, -1) }) },
    { id: 'mes', short: 'Este mes', range: () => ({ from: M.anchor.slice(0, 8) + '01', to: D.addDays(M.anchor, -1) }) },
    { id: 'mesant', short: 'Mes anterior', range: () => { const first = M.anchor.slice(0, 8) + '01'; const last = D.addDays(first, -1); return { from: last.slice(0, 8) + '01', to: last }; } },
    // Trimestre y año en curso hasta ayer (cápsula de período, 17/11)
    { id: 'trim', short: 'Trimestre', label: 'Este trimestre', range: () => { const y = D.addDays(M.anchor, -1), m = +y.slice(5, 7), q0 = String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0'); return { from: `${y.slice(0, 4)}-${q0}-01`, to: y }; } },
    { id: 'anual', short: 'Anual', label: 'Este año', range: () => { const y = D.addDays(M.anchor, -1); return { from: `${y.slice(0, 4)}-01-01`, to: y }; } },
  ];
  // withX = false: sin el filtro desde un gráfico (para el gráfico donde se hizo clic, que no se filtra a sí mismo).
  const filters = (withX = true) => {
    const f = { from: state.g.from, to: state.g.to, days: state.g.days, cuentas: state.g.cuentas, ...state.f, gran: state.gran };
    if (withX && xsel) f[XKEY[xsel.dim]] = new Set(xsel.vs);
    return f;
  };

  // ---------- Componente: selector múltiple (igual al de Team Sales: nunca todo desmarcado) ----------
  let openDD = null;
  document.addEventListener('click', (e) => { if (openDD && !openDD.contains(e.target)) { openDD.classList.remove('open'); openDD = null; } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openDD) { openDD.classList.remove('open'); openDD = null; } });
  function toggleDD(el) { if (openDD && openDD !== el) openDD.classList.remove('open'); el.classList.toggle('open'); openDD = el.classList.contains('open') ? el : null; if (openDD) { const i = el.querySelector('input'); if (i && i.type === 'search') setTimeout(() => i.focus(), 0); } }

  function multiSelect({ label, options, selected, onChange, allLabel = 'Todos', emptyMeansAll = true, quick = [], fullIsAll = false, defaultVals = null }) {
    const origin = defaultVals;
    const el = h(`<div class="dd"><button class="dd-btn" type="button"><span class="lbl">${esc(label)}</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel" role="listbox" aria-label="${esc(label)}">
        <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
        ${quick.length ? `<div class="dd-hint">Filtros rápidos</div><div class="quick">${quick.map((q, i) => `<button type="button" class="chip" data-q="${i}">${esc(q.label)}</button>`).join('')}</div>` : '<div class="dd-hint">Haz clic para marcar o desmarcar · siempre queda al menos una</div>'}
        <div class="dd-list"></div>
        <div class="dd-actions"><button class="btn" data-a="reset" type="button" title="Vuelve esta lista a como estaba al abrir la página">Desmarcar todo</button><button class="btn" data-a="all" type="button">Sel. todo</button></div>
      </div></div>`);
    const list = el.querySelector('.dd-list');
    const allVals = options.map((o) => o.v);
    const isAll = () => (emptyMeansAll && selected.size === 0) || selected.size === options.length;
    const setAll = () => { selected.clear(); if (fullIsAll) allVals.forEach((v) => selected.add(v)); };
    const normalize = () => { if (selected.size === options.length) setAll(); };
    const sameAs = (vals) => vals.length === selected.size && vals.every((v) => selected.has(v));
    el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      const vals = quick[+b.dataset.q].values;
      if (sameAs(vals) && !defaultVals) setAll(); else { selected.clear(); vals.forEach((v) => selected.add(v)); normalize(); }
      sync(); onChange();
    }));
    const sync = () => {
      const n = selected.size, all = isAll();
      el.querySelector('.val').textContent = all ? allLabel : n > 1 ? `${n} de ${options.length}` : options.find((o) => selected.has(o.v))?.t || allLabel;
      const cnt = el.querySelector('.count');
      cnt.hidden = true;
      el.classList.toggle('active', !all && !(defaultVals && sameAs(defaultVals)));
      list.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', all || selected.has(row._v)));
      el.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', !all && sameAs(quick[+b.dataset.q].values)));
    };
    const draw = (q = '') => {
      list.innerHTML = '';
      options.filter((o) => o.t.toLowerCase().includes(q.toLowerCase())).forEach((o) => {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}<span>${esc(o.t)}</span>${o.extra != null ? `<span class="extra">${esc(o.extra)}</span>` : ''}<button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button></div>`);
        row._v = o.v;
        row.addEventListener('click', (e) => {
          // "Solamente" (17/11): deja marcada solo esta opción, como en las listas de Looker.
          if (e.target.closest('.sf-only')) { selected.clear(); selected.add(o.v); normalize(); sync(); onChange(); return; }
          const on = isAll() || selected.has(o.v);
          const nOn = isAll() ? options.length : selected.size;
          if (on && nOn === 1) { toast(`Debe quedar al menos una opción marcada en ${label}.`); return; }
          if (isAll()) { selected.clear(); allVals.filter((v) => v !== o.v).forEach((v) => selected.add(v)); }
          else if (on) selected.delete(o.v);
          else { selected.add(o.v); normalize(); }
          sync(); onChange();
        });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint">Sin coincidencias</div>';
      sync();
    };
    el.querySelector('.dd-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleDD(el); });
    el.querySelector('input').addEventListener('input', (e) => draw(e.target.value));
    el.querySelector('[data-a=all]').addEventListener('click', () => { setAll(); sync(); onChange(); });
    // "Desmarcar todo" (17/11, pedido del usuario): deja la lista en su estado de origen (el de "Limpiar filtros")
    el.querySelector('[data-a=reset]').addEventListener('click', () => { selected.clear(); if (origin) origin.forEach((v) => selected.add(v)); else setAll(); normalize(); sync(); onChange(); });
    draw();
    return el;
  }

  // ---------- Filtro Fecha (una sola píldora: rápidos + rango + días de la semana + selección desplegable de fechas) ----------
  function fechaControl() {
    const g = state.g;
    const wds = state.f.weekdays;
    const max = D.addDays(M.anchor, -1);
    const el = h(`<div class="dd"><button class="dd-btn" type="button">${ICON.cal}<span class="lbl">Fecha</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel wide" aria-label="Fecha">
        <div class="dd-hint">Filtros rápidos</div>
        <div class="quick">${PRESETS.map((p) => `<button type="button" class="chip ${g.preset === p.id ? 'on' : ''}" data-p="${p.id}">${p.short}</button>`).join('')}</div>
        <div class="range-row"><label>Desde<input type="date" value="${g.from}" max="${max}" data-k="from"></label><label>Hasta<input type="date" value="${g.to}" max="${max}" data-k="to"></label><button class="btn" type="button" data-a="apply">Aplicar</button></div>
        <div class="dd-hint-row"><span>Días de la semana</span><button type="button" class="dd-link-btn" data-a="all-wd">Todos</button></div>
        <div class="dd-wd-list"></div>
        <div class="dd-sub-drop">
          <button type="button" class="dd-sub-btn" data-a="toggle-dates" aria-expanded="false">
            <span class="dd-sub-lbl">Selección de fechas (Created)</span>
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
    const getDays = () => D.dateRange(g.from, g.to).filter((d) => !wds.size || wds.has(M.WEEKDAYS[D.dow(d)])).reverse();

    const sync = () => {
      const days = getDays();
      el.querySelector('.val').textContent = g.from === g.to ? fmt.date(g.from) : `${fmt.date(g.from)} – ${fmt.date(g.to)}`;
      const cnt = el.querySelector('.count');
      const hasWd = wds.size > 0;
      const hasDays = g.days.size > 0;
      cnt.hidden = !hasWd && !hasDays;
      if (hasWd && hasDays) cnt.textContent = `${wds.size} sem · ${g.days.size} d`;
      else if (hasWd) cnt.textContent = wds.size === 1 ? (WEEKDAYS_OPTS.find((w) => wds.has(w.v))?.t.slice(0, 3) || '1 sem') : `${wds.size}/7 sem`;
      else if (hasDays) cnt.textContent = `${g.days.size} d`;
      el.classList.toggle('active', hasDays || hasWd || g.preset !== '30d');
      wdList.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', !wds.size || wds.has(row._v)));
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
            wds.clear(); wds.add(o.v); g.days.clear();
            draw(el.querySelector('input[type=search]').value); renderTab(); return;
          }
          const on = !wds.size || wds.has(o.v);
          const nOn = wds.size || allWds.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día de la semana marcado.'); return; }
          if (!wds.size) allWds.filter((x) => x !== o.v).forEach((x) => wds.add(x));
          else if (on) wds.delete(o.v);
          else { wds.add(o.v); if (wds.size === allWds.length) wds.clear(); }
          g.days.clear();
          draw(el.querySelector('input[type=search]').value); renderTab();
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
          if (e.target.closest('.sf-only')) { g.days.clear(); if (days.length > 1) g.days.add(d); sync(); renderTab(); return; }
          const on = !g.days.size || g.days.has(d), nOn = g.days.size || days.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día marcado.'); return; }
          if (!g.days.size) days.filter((x) => x !== d).forEach((x) => g.days.add(x));
          else if (on) g.days.delete(d);
          else { g.days.add(d); if (g.days.size === days.length) g.days.clear(); }
          sync(); renderTab();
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
    el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { const p = PRESETS.find((x) => x.id === b.dataset.p); Object.assign(g, p.range(), { preset: p.id }); g.days.clear(); closeAndRefresh(); }));
    el.querySelector('[data-a=apply]').addEventListener('click', () => {
      const from = el.querySelector('[data-k=from]').value, to = el.querySelector('[data-k=to]').value;
      if (!from || !to || from > to) { toast('Revisa el rango: la fecha inicial debe ser anterior a la final.'); return; }
      Object.assign(g, { from, to, preset: 'custom' }); g.days.clear(); closeAndRefresh();
    });
    el.querySelector('[data-a="all-wd"]').addEventListener('click', () => { wds.clear(); g.days.clear(); draw(el.querySelector('input[type=search]').value); renderTab(); });
    el.querySelector('[data-a=all]').addEventListener('click', () => { g.days.clear(); sync(); renderTab(); });
    drawWeekdays();
    draw();
    return el;
  }
  // Cambio de período: es lo que más se demora (Anual recorre todo el año), así que va con la animación de carga.
  function closeAndRefresh() { if (openDD) { openDD.classList.remove('open'); openDD = null; } const go = () => { renderFilters(); renderTab(); }; window.Loader ? Loader.run(go, 'Recalculando el período') : go(); }

  // ---------- Barra de filtros = encabezado de la página "Leads" de Looker (revisado en vivo el 13/11): solo Fecha y Limpiar ----------
  // Los demás controles de Looker van DENTRO de su bloque, donde los pone Looker (ver ctl y placeCtl):
  //   Cuentas + Campaign sobre la tabla Cuentas/Campaign · Lead Rep + Rep sobre las barras por Rep · State + City sobre la tabla de ubicación.
  // Como en Looker, cada control filtra toda la página. Se crean una vez por renderFilters y se recolocan en cada render,
  // así un desplegable abierto no se cierra al marcar una opción.
  const ctl = {};
  function buildBlockControls() {
    const f = state.f;
    const CUENTA_TOP = M.CUENTAS.filter((c) => /allitech|royi|heri|nexotl/i.test(c));
    ctl.cuentas = multiSelect({
      label: 'Cuentas', allLabel: 'Todas', selected: state.g.cuentas, fullIsAll: true, onChange: renderTab,
      options: M.CUENTAS.map((c) => ({ v: c, t: c, sw: CUENTA_TOP.includes(c) ? cuentaColor(c) : null })),
      quick: [{ label: 'Principales', values: CUENTA_TOP }, { label: 'Otras', values: M.CUENTAS.filter((c) => !CUENTA_TOP.includes(c)) }],
    });
    ctl.campaign = multiSelect({ label: 'Campaign', allLabel: 'Todas', selected: f.campaigns, onChange: renderTab, options: M.CAMPAIGNS.map((c) => ({ v: c, t: c })) });
    // Rep: su lista se rehace con los vendedores de los Lead Rep elegidos.
    const repDD = () => multiSelect({ label: 'Rep', selected: f.reps, onChange: renderTab, options: M.REPS.filter((r) => !f.leads.size || f.leads.has(repLead(r))).map((r) => ({ v: r, t: r, sw: repColor(r) })) });
    ctl.rep = repDD();
    ctl.lead = multiSelect({
      label: 'Lead Rep', selected: f.leads, defaultVals: M.LEADS_DEFAULT,
      onChange: () => { f.reps.clear(); ctl.rep = repDD(); renderTab(); },
      options: M.LEADS.map((l) => ({ v: l, t: l, sw: leadColor(l) })),
      quick: [{ label: 'Grupos (inicial)', values: M.LEADS_DEFAULT }],
    });
    // City: su lista se rehace con las ciudades de los State elegidos.
    const cityDD = () => multiSelect({ label: 'City', allLabel: 'Todas', selected: f.cities, onChange: renderTab, options: M.CITIES.filter((ci) => !f.states.size || f.states.has(ci.split(',').pop().trim())).map((ci) => ({ v: ci, t: ci })) });
    ctl.city = cityDD();
    ctl.state = multiSelect({ label: 'State', selected: f.states, onChange: () => { f.cities.clear(); ctl.city = cityDD(); renderTab(); }, options: M.STATES.map((st) => ({ v: st, t: st })) });
  }
  // Coloca los controles en los huecos <div data-ctl="cuentas,campaign"> de la página.
  const placeCtl = (root) => root.querySelectorAll('[data-ctl]').forEach((box) => box.dataset.ctl.split(',').forEach((k) => ctl[k] && box.appendChild(ctl[k])));
  /**
   * Cápsula de período junto a la píldora Fecha (17/11, pedido del usuario; como la del HUB: Anual · Trimestre · Mes · 30 d ·
   * 14 d · 7 d, sin el botón CSV). Atajo de los mismos períodos rápidos de "Fecha"; la opción marcada es la del período actual.
   */
  const SEG = [['anual', 'Anual'], ['trim', 'Trimestre'], ['mes', 'Mes'], ['30d', '30 d'], ['14d', '14 d'], ['7d', '7 d']];
  function rangeSeg() {
    const g = state.g;
    const el = h(`<div class="vseg rseg" role="radiogroup" aria-label="Período">${SEG.map(([id, t]) => `<button type="button" role="radio" class="vseg-opt ${g.preset === id ? 'active' : ''}" aria-checked="${g.preset === id}" data-seg="${id}">${t}</button>`).join('')}</div>`);
    el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
      const p = PRESETS.find((x) => x.id === b.dataset.seg);
      if (!p || g.preset === p.id) return;
      Object.assign(g, p.range(), { preset: p.id }); g.days.clear(); closeAndRefresh();
    }));
    return el;
  }

  // ---------- CSV (17/11): los datos de la página con los filtros aplicados (incluido el filtro desde los gráficos) ----------
  const csvName = () => `Fastgem_Leads_${state.g.from}_a_${state.g.to}`;
  function csvTables() {
    const vm = M.view(filters()), t = vm.totals;
    const t5 = (title, first, rows) => ({ title, cols: [first, 'Created', 'Converted', 'Conversión leads', NC_LABEL], rows });
    return [
      { title: `Fastgem Leads · ${state.g.from} a ${state.g.to}${xsel ? ` · ${XDIM_NAME[xsel.dim]}: ${xText()}` : ''}`, cols: ['Métrica', 'Valor'], rows: [['Created', t.created], ['Converted', t.converted], ['Conversión leads', t.conv]] },
      { title: 'Leads Created y Converted (por semana)', cols: ['Semana', NC_LABEL, 'Converted', 'Conversión leads', 'Created'], rows: vm.weekly },
      { title: 'Created (Día de la semana)', cols: ['Día', 'Conversión leads', 'Created'], rows: vm.weekday },
      { title: 'Cuentas · Campaign', cols: ['Cuentas', 'Campaign', NC_LABEL, 'Converted', 'Conversión leads'], rows: vm.cuentas },
      { title: 'Cuentas · Converted', cols: ['Cuentas', 'Converted'], rows: vm.pie },
      { title: 'Rep', cols: ['Rep', 'Lead Rep', 'Created', 'Converted', 'Conversión leads', NC_LABEL], rows: vm.reps.map((r) => r.slice(0, 6)) },
      t5('Lead Rep', 'Lead Rep', vm.leads), t5('Leads por Proveedor actual', 'Proveedor', vm.prov), t5('Leads por Tipo de llamada', 'Tipo de llamada', vm.tipo),
      { title: 'Ubicación leads', cols: ['State', 'Ubicación ciudad', 'Created', 'Converted', 'Conversión leads'], rows: vm.loc },
    ];
  }

  function renderFilters() {
    const bar = $('#globalFilters');
    bar.innerHTML = '';
    bar.appendChild(fechaControl());
    // Descargar en CSV (17/11): junto a la cápsula de período, como en el HUB
    if (window.CSV) CSV.place(csvTables, csvName, () => M.view(filters()).records); // CSV general: en el encabezado, antes de "Actualizar" (17/11)
    // Filtro puesto desde un gráfico (17/11): píldora del color de lo elegido, con × para quitarlo.
    if (xsel) {
      const col = xColor();
      const chip = h(`<span class="x-chip" style="--xc:${col};--xc-ink:${inkOn(col)}"><span class="x-dot"></span><span class="x-t">${esc(XDIM_NAME[xsel.dim])}<b>${esc(xText())}</b></span><button type="button" aria-label="Quitar el filtro ${esc(xText())}" title="Quitar el filtro">×</button></span>`);
      chip.querySelector('button').addEventListener('click', () => { xsel = null; renderFilters(); renderTab(); });
      bar.appendChild(chip);
    }
    const clear = h('<button class="btn pill" type="button">Limpiar filtros</button>');
    clear.addEventListener('click', () => { const d = DEFAULTS(); state.g = d.g; state.f = d.f; xsel = null; renderFilters(); renderTab(); toast('Filtros restablecidos al estado inicial de Looker'); });
    bar.appendChild(clear);
    bar.appendChild(h('<span class="source" id="sourceBadge"></span>'));
    buildBlockControls();
  }

  // Sin subpestañas: la página de Looker es una sola.
  function renderSubtabs() { const nav = $('#subtabs'); nav.innerHTML = ''; nav.style.display = 'none'; }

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
  const base = (c) => ({ textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: c.ink2 }, animationDuration: 500 });
  const tipBase = (c) => ({ backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, padding: [8, 12], textStyle: { color: c.ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(16,24,40,.18);' });
  const axTitle = (c) => ({ color: c.ink2, fontSize: 11.5, fontWeight: 600 });
  const Y_GAP = 44, Y_SPACE = 66;
  const yTitle = (c, names, colors = []) => ((names = [].concat(names || [])).length ? { name: names.map((n, k) => (colors[k] ? `{m${k}|●} ` : '') + n).join('    '), nameLocation: 'middle', nameRotate: 90, nameGap: Y_GAP, nameTextStyle: { ...axTitle(c), rich: Object.fromEntries(colors.map((col, k) => [`m${k}`, { color: col, fontSize: 13 }])) } } : {});
  const topFor = (el, hasLegend = true) => (!hasLegend ? 20 : el.clientWidth < 560 ? 70 : 48);
  const legendTop = (c) => ({ top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, icon: 'roundRect', textStyle: { color: c.ink2, fontSize: 12.5 } });
  // Barras con el diseño común (Team Sales / Fastgem): degradado vertical, punta redondeada solo arriba, sombra al pasar el mouse.
  const gradV = (col) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.72) }]);
  const gradH = (col) => new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: alpha(col, 0.72) }, { offset: 1, color: col }]);
  // Tooltip de un lead-bucket: No converted (fx) · Converted · Created · Conversión leads
  const leadTip = (ttl, nc, cv) => `<div class="chart-tip"><div class="t">${esc(ttl)}</div><div class="r"><span><i style="background:${C().nc}"></i>${NC_LABEL}</span><b>${fmt.int(nc)}</b></div><div class="r"><span><i style="background:${C().conv}"></i>Converted</span><b>${fmt.int(cv)}</b></div><div class="r"><span>Created</span><b>${fmt.int(nc + cv)}</b></div><div class="r"><span>Conversión leads</span><b>${fmt.pct2(nc + cv ? (cv / (nc + cv)) * 100 : 0)}</b></div></div>`;

  /**
   * "Leads Created y Converted" (título de Looker): columnas No converted (fx) + Converted (apiladas = Created) y la línea
   * punteada de Conversión leads en el eje derecho, alineado con el izquierdo (ambos desde 0, mismas divisiones), como Looker. Leyenda interactiva: clic en una serie la oculta o la muestra.
   */
  function weeklyCombo(el, rows) {
    const c = C();
    const cats = rows.map((r) => r[0]);
    const top = (j) => rows.map((r) => ({ value: r[j], itemStyle: { borderRadius: j === 2 || !r[2] ? [7, 7, 0, 0] : 0 } }));
    // Ejes alineados como en Looker: los dos desde 0 y con las mismas 4 divisiones (0–400 | 0 %–40 %).
    const step = (v) => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-9)))); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= v); };
    const leftStep = step(Math.max(1, ...rows.map((r) => r[1] + r[2])) / 4), rateStep = step(Math.max(10, ...rows.map((r) => r[3])) / 4);
    const ch = mk(el, {
      ...base(c), animationDuration: 700,
      legend: { ...legendTop(c), data: [NC_LABEL, 'Converted', 'Conversión leads'] },
      grid: { left: Y_SPACE, right: Y_SPACE, top: topFor(el), bottom: 30 },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(c.nc, 0.06) } }, formatter: (ps) => { const r = rows[ps[0].dataIndex]; return leadTip(r[0], r[1], r[2]); } },
      xAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5 } },
      yAxis: [
        { type: 'value', ...yTitle(c, ['Created'], []), min: 0, max: leftStep * 4, interval: leftStep, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
        { type: 'value', ...yTitle(c, ['Conversión leads'], [c.rate]), min: 0, max: rateStep * 4, interval: rateStep, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) + '%' }, splitLine: { show: false } },
      ],
      // El número de Converted va abajo de su segmento, así el punto de la línea no lo tapa (en Looker sí lo tapa).
      // Cada segmento lleva su número si cabe (si no, no se pone) y Created va encima (BarLabels.stack).
      series: [
        { id: 'nc', name: NC_LABEL, type: 'bar', stack: 'w', data: top(1), barMaxWidth: 56, barCategoryGap: '38%', itemStyle: { color: gradV(c.nc) }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.nc, 0.4) } }, label: { show: true, position: 'inside', color: inkOn(c.nc), fontSize: 11.5, fontWeight: 700 } },
        { id: 'cv', name: 'Converted', type: 'bar', stack: 'w', data: top(2), barMaxWidth: 56, itemStyle: { color: gradV(c.conv) }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.conv, 0.4) } }, label: { show: true, position: 'insideBottom', distance: 6, color: inkOn(c.conv), fontSize: 11.5, fontWeight: 700 } },
        { id: 'tot', type: 'scatter', data: [], symbolSize: 0, silent: true, tooltip: { show: false }, z: 4, label: { show: true, position: 'top', distance: 4 } },
        { id: 'rate', name: 'Conversión leads', type: 'line', yAxisIndex: 1, data: rows.map((r) => +r[3].toFixed(2)), smooth: 0.2, symbol: 'circle', symbolSize: 8, lineStyle: { width: 2.5, type: [6, 4], color: c.rate }, itemStyle: { color: c.rate, borderColor: c.surface, borderWidth: 2 }, label: { show: true, position: 'top', distance: 8, color: c.rate, fontSize: 11.5, fontWeight: 700, backgroundColor: c.surface, borderRadius: 5, padding: [2, 5], formatter: (p) => fmt.pct0(p.value) }, z: 5 }, // sobre las barras, como Looker: la etiqueta lleva fondo para leerse
      ],
    });
    stackLabels(ch, rows.length, false, [['nc', NC_LABEL, c.nc, rows.map((r) => r[1])], ['cv', 'Converted', c.conv, rows.map((r) => r[2])]]);
    // Si el punto de la línea cae junto al total de la columna, el % va debajo del punto para no taparlo (sin mover ejes).
    const avoid = () => {
      if (ch.isDisposed()) return;
      ch.setOption({ series: [{ id: 'rate', data: rows.map((r, i) => {
        const yTot = ch.convertToPixel({ yAxisIndex: 0 }, r[1] + r[2]), yRate = ch.convertToPixel({ yAxisIndex: 1 }, r[3]);
        return { value: +r[3].toFixed(2), label: { position: Math.abs(yTot - yRate) < 26 ? 'bottom' : 'top' } };
      }) }] });
    };
    avoid();
    const r0 = ch.resize.bind(ch); ch.resize = (...a) => { r0(...a); avoid(); };
    return ch;
  }

  // Etiquetas de las apiladas (pedido del usuario 17/11): número en cada segmento si cabe (si no, no se pone) + Created.
  const stackLabels = (ch, n, horizontal, segs, font = 11) => (window.BarLabels ? BarLabels.stack(ch, {
    n, horizontal, font, totalId: 'tot', totalColor: C().ink,
    segs: segs.map(([id, name, color, values]) => ({ id, name, color, ink: inkOn(color), values, text: (i) => fmt.int(values[i]) })),
  }) : null);

  /** Columnas apiladas No converted (fx) + Converted por categoría (Proveedor, Tipo de llamada), con Created encima. */
  function stackedCols(el, rows, dim = null) {
    const c = C();
    const narrow = el.clientWidth / Math.max(rows.length, 1) < 78; // nombres en diagonal si no caben derechos
    const ch = mk(el, {
      ...base(c), animationDuration: 700,
      legend: { ...legendTop(c), data: [NC_LABEL, 'Converted'], inactiveColor: c.hair },
      grid: { left: Y_SPACE, right: 16, top: topFor(el), bottom: narrow ? 84 : 40 },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(c.nc, 0.06) } }, formatter: (ps) => { const r = rows[ps[0].dataIndex]; return leadTip(r[0], r[4], r[2]); } },
      xAxis: { type: 'category', data: rows.map((r) => r[0]), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, interval: 0, rotate: narrow ? 38 : 0, margin: 12, formatter: (s) => (s.length > 16 ? s.slice(0, 15) + '…' : s) } },
      yAxis: { type: 'value', ...yTitle(c, ['Created']), splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [
        { id: 'nc', name: NC_LABEL, type: 'bar', stack: 's', data: rows.map((r) => ({ value: r[4], itemStyle: { borderRadius: r[2] ? 0 : [7, 7, 0, 0], opacity: xOpacity(dim, r[0]) } })), barMaxWidth: 44, barCategoryGap: '34%', itemStyle: { color: gradV(c.nc) }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.nc, 0.4) } }, label: { show: true, position: 'inside', color: inkOn(c.nc), fontSize: 11, fontWeight: 700 } },
        { id: 'cv', name: 'Converted', type: 'bar', stack: 's', data: rows.map((r) => ({ value: r[2], itemStyle: { opacity: xOpacity(dim, r[0]) } })), barMaxWidth: 44, itemStyle: { color: gradV(c.conv), borderRadius: [7, 7, 0, 0] }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.conv, 0.4) } }, label: { show: true, position: 'inside', color: inkOn(c.conv), fontSize: 11, fontWeight: 700 } },
        // Created encima de cada columna (lo arma BarLabels.stack y se recalcula si se oculta una serie desde la leyenda)
        { id: 'tot', type: 'scatter', data: [], symbolSize: 0, silent: true, tooltip: { show: false }, label: { show: true, position: 'top', distance: 4 } },
      ],
    });
    stackLabels(ch, rows.length, false, [['nc', NC_LABEL, c.nc, rows.map((r) => r[4])], ['cv', 'Converted', c.conv, rows.map((r) => r[2])]]);
    if (dim) pickByCategory(ch, dim, rows.map((r) => r[0]), 'xAxis');
    return ch;
  }

  /** Barras horizontales apiladas por Rep (como Looker), con el color de su Lead Rep junto al nombre. */
  function repBars(el, rows, dim = null) {
    const c = C();
    const names = rows.map((r) => r[0]);
    const ch = mk(el, {
      ...base(c), animationDuration: 700,
      legend: { ...legendTop(c), data: [NC_LABEL, 'Converted'], inactiveColor: c.hair },
      grid: { left: 8, right: 88, top: topFor(el), bottom: 26, containLabel: true },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(c.nc, 0.06) } }, formatter: (ps) => { const r = rows[ps[0].dataIndex]; return leadTip(`${r[0]} · ${leadShort(r[1])}`, r[5], r[3]); } },
      xAxis: { type: 'value', splitNumber: 5, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      yAxis: { type: 'category', inverse: true, data: names, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } },
        axisLabel: { color: c.ink2, fontSize: 11.5, fontWeight: 600, formatter: (s) => `{d${names.indexOf(s)}|●} ${repShort(s)}`, rich: Object.fromEntries(names.map((n, i) => [`d${i}`, { color: repColor(n, c), fontSize: 12 }])) } },
      series: [
        { id: 'nc', name: NC_LABEL, type: 'bar', stack: 'r', data: rows.map((r) => ({ value: r[5], itemStyle: { borderRadius: r[3] ? 0 : [0, 7, 7, 0], opacity: xOpacity(dim, r[0]) } })), barMaxWidth: 20, barCategoryGap: '30%', itemStyle: { color: gradH(c.nc) }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.nc, 0.4) } }, label: { show: true, position: 'insideRight', color: inkOn(c.nc), fontSize: 10.5, fontWeight: 700 } },
        { id: 'cv', name: 'Converted', type: 'bar', stack: 'r', data: rows.map((r) => ({ value: r[3], itemStyle: { opacity: xOpacity(dim, r[0]) } })), barMaxWidth: 20, itemStyle: { color: gradH(c.conv), borderRadius: [0, 7, 7, 0] }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(c.conv, 0.4) } }, label: { show: true, position: 'inside', color: inkOn(c.conv), fontSize: 10.5, fontWeight: 700 } },
        // Created al final de cada barra; el número de un segmento que no cabe no se pone (BarLabels.stack)
        { id: 'tot', type: 'scatter', data: [], symbolSize: 0, silent: true, tooltip: { show: false }, label: { show: true, position: 'right', distance: 6 } },
      ],
    });
    stackLabels(ch, rows.length, true, [['nc', NC_LABEL, c.nc, rows.map((r) => r[5])], ['cv', 'Converted', c.conv, rows.map((r) => r[3])]], 10.5);
    if (dim) pickByCategory(ch, dim, names, 'yAxis', repShort);
    return ch;
  }

  /**
   * Interruptor de dos o más opciones con la misma cápsula de Team Sales (.vseg: píldora que se desliza con resorte).
   * opts: [{ v, t, n }] (n = número que acompaña al texto). onPick(v) se llama al cambiar.
   */
  function metricSwitch(cur, opts, onPick, label) {
    const el = h(`<div class="vseg no-anim fg-mswitch" role="radiogroup" aria-label="${esc(label)}"><span class="vseg-ind" aria-hidden="true"><span class="vseg-face"></span></span>${opts.map((o) => `<button type="button" role="radio" class="vseg-opt" data-v="${o.v}">${esc(o.t)}${o.n != null ? ` <b>${o.n}</b>` : ''}</button>`).join('')}</div>`);
    const ind = el.querySelector('.vseg-ind'), btns = [...el.querySelectorAll('.vseg-opt')];
    const place = () => { const b = btns.find((x) => x.dataset.v === cur); if (b) { ind.style.setProperty('--x', b.offsetLeft + 'px'); ind.style.setProperty('--w', b.offsetWidth + 'px'); } };
    const mark = () => btns.forEach((b) => { const on = b.dataset.v === cur; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    const pick = (v) => {
      if (v === cur) return;
      cur = v; mark(); place();
      el.classList.add('pressed'); setTimeout(() => el.classList.remove('pressed'), 160);
      onPick(v);
    };
    mark();
    requestAnimationFrame(() => { place(); requestAnimationFrame(() => el.classList.remove('no-anim')); });
    if (window.ResizeObserver) new ResizeObserver(place).observe(el);
    btns.forEach((b) => b.addEventListener('click', () => pick(b.dataset.v)));
    el.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!k) return;
      e.preventDefault();
      const i = (btns.findIndex((b) => b.dataset.v === cur) + k + btns.length) % btns.length;
      pick(btns[i].dataset.v); btns[i].focus();
    });
    return el;
  }

  /** Torta estilo "Monthly activity" (igual a Team Sales y Fastgem). */
  function donut(el, items, center) {
    const c = C();
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    const big = Math.round(Math.max(17, Math.min(26, s * 0.12))), small = s < 200 ? 10.5 : 12;
    const ch = mk(el, {
      ...base(c), animationDuration: 700, animationEasing: 'cubicOut',
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color}"></i>${esc(p.name)}</div><div class="r"><span>${center.metric}</span><b>${fmt.int(p.value)}</b></div><div class="r"><span>Participación</span><b>${fmt.pct1(p.percent)}</b></div></div>` },
      graphic: s < 200
        ? [{ type: 'text', left: 'center', top: 'middle', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } }]
        : [
          { type: 'text', left: 'center', top: '42%', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
          { type: 'text', left: 'center', top: '56%', style: { text: center.label, fontSize: small, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        ],
      series: [{
        type: 'pie', radius: s < 200 ? ['44%', '84%'] : ['50%', '80%'], center: ['50%', '50%'], padAngle: 3, minAngle: 2, avoidLabelOverlap: false, itemStyle: { borderRadius: 10 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 5 ? Math.round(p.percent) + '%' : ''), fontSize: s < 200 ? 10.5 : 12, fontWeight: 700 }, labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 10, itemStyle: { shadowBlur: 20, shadowColor: 'rgba(0,0,0,.28)' }, label: { show: true, fontSize: 14, formatter: (p) => fmt.pct1(p.percent) } },
        // center.dim: la torta filtra al hacer clic (17/11); con filtro de su dimensión, las demás porciones se atenúan.
        data: items.map((it) => ({ name: it.name, key: it.key, value: it.value, itemStyle: { color: it.color, opacity: xOpacity(center.dim, it.key) }, label: { color: inkOn(it.color) } })),
      }],
    });
    if (center.dim) ch.on('click', (p) => { if (p.data && p.data.key != null) setX(center.dim, p.data.key, p.name); });
    return ch;
  }
  window.__AV_PERSON_SVG = ICON.person;
  const miniAvatar = (photo, ring) => `<span class="mini-av ${photo ? '' : 'ph'}" style="--ring:${ring}">${photo ? `<img src="${esc(photo)}" alt="" onerror="var p=this.parentElement;if(p){p.classList.add('ph');p.innerHTML=window.__AV_PERSON_SVG||'';}">` : ICON.person}</span>`;
  /** Tabla junto a la torta con las columnas de Looker; al pasar el mouse por una fila se resalta su porción. */
  function donutTable(box, chart, { cols, rows, foot, dim }) {
    box.innerHTML = `<table class="tbl fg-tbl dl-tbl"><thead><tr>${cols.map((c, j) => `<th class="${j ? 'r' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr data-slice="${row.slice}" ${dim && row.key != null ? xAttr(dim, row.key, row.name) : ''}>${cols.map((c, j) => (j ? `<td class="r num">${c.cell(row.r)}</td>` : `<td><span class="nm-cell"><span class="sw-dot" style="background:${row.color}"></span><span title="${esc(row.name)}">${esc(row.name)}</span></span></td>`)).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr>${foot.map((f, j) => `<td class="${j ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot></table>`;
    box.querySelectorAll('tbody tr').forEach((tr) => {
      const i = +tr.dataset.slice;
      if (i < 0) return;
      tr.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      tr.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }

  // ---------- Mapas de EE. UU. (solo Estados Unidos, por estado: corrige el error de Looker con las siglas) ----------
  let usaReady = false;
  const ensureUSA = () => { if (!usaReady && window.USA_GEO) { echarts.registerMap('USA_FG', window.USA_GEO); usaReady = true; } return usaReady; };
  const STATE_NAME = Object.fromEntries((window.USA_GEO ? window.USA_GEO.features : []).map((f) => [f.properties.name, f.properties.full]));
  const geoTip = (ttl, r, foot = '') => `<div class="chart-tip"><div class="t">${ttl}</div>${r ? `<div class="r"><span>Created</span><b>${fmt.int(r[1])}</b></div><div class="r"><span>Converted</span><b>${fmt.int(r[2])}</b></div><div class="r"><span>Conversión leads</span><b>${fmt.pct2(r[3])}</b></div>` : '<div class="r"><span>Sin leads en el período</span></div>'}${foot ? `<div class="tip-foot">${foot}</div>` : ''}</div>`;
  /**
   * "State por Created" (único mapa de "Ubicación leads" en Looker). Funciona como el filtro cruzado de Looker:
   * clic en un estado = filtro State (el mismo de la píldora y del desplegable de la tarjeta). Los estados elegidos
   * quedan en su naranja y el resto en gris; la escala no cambia (se calcula sin el filtro State, como en Looker 1–155).
   *   rows: estados SIN el filtro State · picked: Set de estados elegidos (vacío = todos) · onPick(st)
   */
  function stateMap(el, rows, picked, onPick) {
    const c = C();
    if (!ensureUSA()) { el.outerHTML = emptyState('No se pudo cargar el mapa de Estados Unidos.'); return null; }
    const by = Object.fromEntries(rows.map((r) => [r[0], r]));
    const mx = Math.max(1, ...rows.map((r) => r[1]));
    const on = (st) => !picked.size || picked.has(st);
    const ch = mk(el, {
      ...base(c),
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => geoTip(`${esc(STATE_NAME[p.name] || p.name)} (${esc(p.name)})`, by[p.name], by[p.name] ? (picked.has(p.name) ? 'Clic para quitarlo del filtro' : picked.size ? 'Clic para sumarlo al filtro' : 'Clic para filtrar la tabla') : '') },
      visualMap: { min: 0, max: mx, left: 8, bottom: 6, orient: 'horizontal', itemWidth: 12, itemHeight: 150, text: [fmt.int(mx), '0'], textGap: 8, textStyle: { color: c.muted, fontSize: 11 }, calculable: false, inRange: { color: c.heat }, outOfRange: { color: c.hair2 } },
      series: [{
        type: 'map', map: 'USA_FG', aspectScale: 1, roam: false, left: 6, right: 6, top: 8, bottom: 44, selectedMode: false,
        itemStyle: { areaColor: c.hair2, borderColor: c.surface, borderWidth: 1 },
        label: { show: true, fontSize: 9.5, color: c.muted, formatter: (p) => (by[p.name] && on(p.name) ? p.name : '') },
        emphasis: { label: { show: true, color: c.ink, fontWeight: 700 }, itemStyle: { areaColor: cv('--accent') } },
        data: Object.keys(STATE_NAME).map((st) => {
          const r = by[st];
          if (!r) return { name: st, value: null };
          // Fuera del filtro: gris (como Looker al filtrar desde el mapa), pero sigue con su tooltip y se puede sumar con clic.
          // Sin valor, el visualMap no lo pinta y queda el gris propio (el tooltip sale de "by", no del valor).
          if (!on(st)) return { name: st, value: null, itemStyle: { areaColor: c.axis }, label: { show: false } };
          return { name: st, value: r[1], label: { color: inkOn(lerpHex(c.heat, r[1] / mx)), fontWeight: picked.has(st) ? 800 : 400 }, itemStyle: picked.has(st) ? { borderColor: c.ink, borderWidth: 1.5 } : undefined };
        }),
      }],
    });
    ch.on('click', (p) => { if (by[p.name]) onPick(p.name); });
    return ch;
  }

  // =====================================================================
  // Bloques HTML
  // =====================================================================
  const card = (ttl, sub, body, extraHead = '', cls = '', expandable = true) => `<div class="card ${cls}"><div class="card-h"><div><h3>${ttl}</h3>${sub ? `<p>${sub}</p>` : ''}</div><div class="card-tools">${extraHead}${expandable ? `<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(ttl)}">${ICON.expand}</button>` : ''}</div></div>${body}</div>`;
  const emptyState = (msg = 'No hay datos para los filtros seleccionados.') => `<div class="empty"><div><b>Sin datos</b>${msg}<br>Prueba ampliando el rango de fechas o limpiando filtros.</div></div>`;

  // ---------- Tarjetas de indicador (estilo "Analytics cards", con detalle al dejar el cursor 1 s) ----------
  function sparkSVG(values, w = 104, hh = 42) {
    const pts = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return '';
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const P = pts.map(([x, y]) => [((x - x0) / (x1 - x0 || 1)) * (w - 6) + 3, hh - 5 - ((y - y0) / (y1 - y0 || 1)) * (hh - 12)]);
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`; }
    const last = P[P.length - 1], gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${hh}" class="k2-spark" role="img" aria-label="Tendencia semanal"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--k)" stop-opacity=".28"/><stop offset="1" stop-color="var(--k)" stop-opacity="0"/></linearGradient></defs><path class="area" d="${d} L${last[0].toFixed(1)},${hh} L${P[0][0].toFixed(1)},${hh} Z" fill="url(#${gid})"/><path class="line" d="${d}" fill="none" stroke-width="2.2" stroke-linecap="round"/><circle class="end" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2"/></svg>`;
  }
  const periodInfo = () => { const g = state.g, n = D.daysBetween(g.from, g.to) + 1; return { cur: { from: g.from, to: g.to, n }, prev: { from: D.addDays(g.from, -n), to: D.addDays(g.from, -1), n }, picked: g.days.size }; };
  const rangeTxt = (a, b) => `${fmt.date(a)} – ${fmt.date(b)}`;
  // La variación es la de Looker: % de cambio frente al período anterior (también para Conversión leads: 30,09 % vs 24,46 % = +23,0 %).
  function kpiPop(key, o) {
    const m = MET[key], P = periodInfo();
    const hasPrev = o.prev != null;
    const d = hasPrev ? o.v - o.prev : 0;
    const cls = !hasPrev || Math.abs(o.rel || 0) < 0.05 ? 'flat' : o.rel > 0 ? 'up' : 'down';
    const mx = Math.max(o.v, o.prev || 0, 1e-9), w = (v) => Math.max(2, (v / mx) * 100).toFixed(1);
    const curDays = P.picked ? `${P.picked} ${P.picked === 1 ? 'día elegido' : 'días elegidos'} de ${P.cur.n}` : `${P.cur.n} días`;
    const dTxt = m.kind === 'pct' ? `${d > 0 ? '+' : d < 0 ? '−' : ''}${NF[2].format(Math.abs(d))} pp` : `${d > 0 ? '+' : d < 0 ? '−' : ''}${NF[0].format(Math.abs(Math.round(d)))}`;
    return `<div class="k2-pop" role="dialog" aria-label="Detalle de ${esc(m.label)}">
      <div class="k2p-h"><span class="k2p-ic">${ICON[m.icon]}</span><div><b>${esc(m.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</div><button class="k2p-x" type="button" aria-label="Cerrar">×</button></div>
      <div class="k2p-cols">
        <div class="k2p-col cur"><span class="k2p-tag">Período actual</span><span class="k2p-range">${rangeTxt(P.cur.from, P.cur.to)}</span><span class="k2p-days">${P.cur.to.slice(0, 4)} · ${curDays}</span><b class="num">${fv(key, o.v)}</b></div>
        <div class="k2p-col prev"><span class="k2p-tag">Período anterior</span><span class="k2p-range">${rangeTxt(P.prev.from, P.prev.to)}</span><span class="k2p-days">${P.prev.to.slice(0, 4)} · ${P.prev.n} días</span><b class="num">${hasPrev ? fv(key, o.prev) : '—'}</b></div>
      </div>
      <div class="k2p-var ${cls}">${hasPrev ? `<span class="k2p-chip">${o.rel > 0 ? ICON.up : o.rel < 0 ? ICON.down : ''}${dTxt} <small>(${o.rel > 0 ? '+' : o.rel < 0 ? '−' : ''}${NF[1].format(Math.abs(o.rel))} %)</small></span><span>${cls === 'flat' ? 'Sin cambio frente al período anterior' : `${o.rel > 0 ? 'Subió' : 'Bajó'} frente al período anterior · ${cls === 'up' ? 'favorable' : 'desfavorable'}`}</span>` : '<span>Sin período anterior.</span>'}</div>
      ${o.note ? `<p class="k2p-note">${esc(o.note)}</p>` : ''}
    </div>`;
  }
  const KCOLOR = (key, c = C()) => ({ created: c.nc, converted: c.conv, conv: c.rate }[key]);
  function kpi(key, o) {
    const m = MET[key], col = KCOLOR(key);
    const cls = o.rel == null || Math.abs(o.rel) < 0.05 ? 'flat' : o.rel > 0 ? 'up' : 'down';
    const viz = o.series && o.series.filter((v) => v != null).length > 1 ? sparkSVG(o.series) : '';
    return `<div class="card kpi2" style="--k:${col};--k-ink:${inkOn(col)}" tabindex="0" aria-expanded="false" aria-label="${esc(m.label)}: deja el cursor 1 segundo o pulsa Enter para ver el detalle">
      <div class="k2-top"><span class="k2-ic">${ICON[m.icon]}</span>${kpiPop(key, o)}</div>
      <div class="k2-body"><div class="k2-main"><div class="k2-v num">${fv(key, o.v)}</div><div class="k2-l">${m.label}</div></div>
        <div class="k2-side">${viz}${o.rel != null ? `<span class="delta ${cls}">${o.rel > 0 ? ICON.up : o.rel < 0 ? ICON.down : ''}${NF[1].format(Math.abs(o.rel))} %</span>` : '<span class="delta flat">sin comparación</span>'}</div></div></div>`;
  }
  const KPI_HOLD_MS = 1000;
  let kpiHover = null, kpiHoldT = null;
  const kpiClose = (k) => { k.classList.remove('pop-open', 'k2-wait', 'pop-right', 'pop-up'); k.setAttribute('aria-expanded', 'false'); };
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
    if (!k) return;
    kpiHover = k; clearTimeout(k._closeT);
    if (k.classList.contains('pop-open')) return;
    void k.offsetWidth; k.classList.add('k2-wait');
    kpiHoldT = setTimeout(() => { if (k.isConnected && kpiHover === k) kpiOpen(k); }, KPI_HOLD_MS);
  });
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget && kpiHover) kpiLeave(kpiHover); });
  document.addEventListener('click', (e) => {
    const k = e.target.closest('.kpi2');
    if (e.target.closest('.k2p-x')) { kpiClose(k); return; }
    document.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && kpiClose(x));
    if (k && e.pointerType && e.pointerType !== 'mouse' && !e.target.closest('.k2-pop')) (k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { document.querySelectorAll('.kpi2.pop-open').forEach(kpiClose); return; }
    const k = e.target.closest && e.target.closest('.kpi2');
    if (k && e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k); }
  });

  // ---------- Tablas con estilo HUB: columnas de Looker, barra de % y color suave por valor ----------
  function dataTable(cols, rows, { foot = null, rank = false, attr = () => '', extra = '' } = {}) {
    const ext = {};
    cols.forEach((c) => { if (c.heat || c.type === 'bar') { const v = rows.map((r) => +r[c.k] || 0); ext[c.k] = [Math.min(...v, 0), Math.max(...v, 1e-9)]; } });
    const cellOf = (c, r) => {
      if (c.cell) return `<td class="${c.type === 'text' ? '' : 'r'}">${c.cell(r)}</td>`;
      const v = r[c.k];
      if (c.type === 'text') return `<td title="${esc(v)}">${esc(v)}</td>`;
      if (c.type === 'bar') { const [, mx] = ext[c.k]; return `<td class="r"><div class="bar-cell"><span class="num">${fmt.pct2(v)}</span><span class="track"><span class="bar" style="width:${Math.max(2, (v / mx) * 100)}%;background:${c.color}"></span></span></div></td>`; }
      const txt = c.type === 'pct' ? fmt.pct2(v) : fmt.int(v);
      if (c.heat) { const [mn, mx] = ext[c.k]; const t = mx > mn ? (v - mn) / (mx - mn) : 0; return `<td class="r num h" style="background:${alpha(c.heat, 0.05 + t * 0.32)}">${txt}</td>`; }
      return `<td class="r num">${txt}</td>`;
    };
    return `<table class="tbl fg-tbl"><thead><tr>${rank ? '<th class="r">#</th>' : ''}${cols.map((c) => `<th class="${c.type === 'text' ? '' : 'r'}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr ${attr(r, i)}>${rank ? `<td class="r rk">${i + 1}.</td>` : ''}${cols.map((c) => cellOf(c, r)).join('')}</tr>`).join('')}${extra}</tbody>
      ${foot ? `<tfoot><tr>${rank ? '<td></td>' : ''}${foot.map((f, j) => `<td class="${j ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
  }

  /**
   * Lista-filtro al costado de una gráfica (como el control de Looker: casilla, valor y "Solamente").
   * selected: Set compartido con la píldora de la barra (vacío = todos). Regla del proyecto: nunca todo desmarcado.
   * items: [{ v, t, n, nTxt?, sw? }] · col: título de la columna del valor (el de Looker).
   */
  function sideFilter(box, { label, items, selected, col }) {
    // "Desmarcar todo" (17/11, pedido del usuario): como en Looker, con nada marcado no se filtra (se ve todo) y el
    // siguiente clic deja marcada solo esa opción. selected._none marca ese estado (el Set vacío también es "todos").
    const none = () => !!selected._none && selected.size === 0;
    const all = () => selected.size === 0 && !none();
    const isOn = (v) => !none() && (selected.size === 0 || selected.has(v));
    const apply = () => { renderFilters(); renderTab(); };
    box.innerHTML = `<div class="dd-search sf-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
      <div class="sf-head dd-opt ${all() ? 'on' : ''}" role="checkbox" aria-checked="${all()}" tabindex="0"><span class="box"></span><span>Todos</span><span class="sf-col">${esc(col)}</span></div>
      <div class="sf-list" role="listbox" aria-label="${esc(label)}"></div>`;
    const list = box.querySelector('.sf-list');
    const draw = (q = '') => {
      list.innerHTML = '';
      items.filter((o) => o.t.toLowerCase().includes(q.toLowerCase())).forEach((o) => {
        const row = h(`<div class="dd-opt sf-row ${isOn(o.v) ? 'on' : ''}" role="option" aria-selected="${isOn(o.v)}" tabindex="0"><span class="box"></span>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}<span class="sf-t">${esc(o.t)}</span><span class="sf-n num">${o.nTxt != null ? o.nTxt : fmt.int(o.n)}</span><button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button></div>`);
        const toggle = () => {
          if (none()) { delete selected._none; if (items.length > 1) selected.add(o.v); apply(); return; }
          const on = isOn(o.v), nOn = all() ? items.length : selected.size;
          if (on && nOn === 1) { selected.clear(); selected._none = true; apply(); return; } // quitar la última = nada marcado
          if (all()) items.filter((x) => x.v !== o.v).forEach((x) => selected.add(x.v));
          else if (on) selected.delete(o.v);
          else { selected.add(o.v); if (items.every((x) => selected.has(x.v))) selected.clear(); }
          apply();
        };
        row.addEventListener('click', (e) => { if (e.target.closest('.sf-only')) { selected.clear(); delete selected._none; if (items.length > 1) selected.add(o.v); apply(); return; } toggle(); });
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint">Sin coincidencias</div>';
    };
    const head = box.querySelector('.sf-head');
    const selAll = () => { if (!all()) { selected.clear(); delete selected._none; apply(); } };
    head.addEventListener('click', selAll);
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selAll(); } });
    box.querySelector('input').addEventListener('input', (e) => draw(e.target.value));
    box.insertAdjacentHTML('beforeend', `<div class="sf-actions"><button type="button" class="btn sf-clear" ${none() ? 'disabled' : ''}>Desmarcar todo</button><button type="button" class="btn sf-all" ${all() ? 'disabled' : ''}>Sel. todo</button></div>`);
    box.querySelector('.sf-clear').addEventListener('click', () => { selected.clear(); selected._none = true; apply(); });
    box.querySelector('.sf-all').addEventListener('click', selAll);
    draw();
  }
  // Cantidades de una lista-filtro: como en Looker, no cambian con su propio filtro.
  const countsWithout = (key) => M.view({ ...filters(), [key]: new Set() });

  // =====================================================================
  // Vistas
  // =====================================================================
  const view = {};

  view.resumen = (vm, root) => {
    const c = C();
    const t = vm.totals;
    const wk = vm.weekly;
    root.innerHTML = `
      <div class="grid g-3">
        ${kpi('created', { v: t.created, prev: t.prevCreated, rel: t.dCreated, series: wk.map((r) => r[4]), sub: 'Leads creados en el período' })}
        ${kpi('converted', { v: t.converted, prev: t.prevConverted, rel: t.dConverted, series: wk.map((r) => r[2]), sub: 'Leads convertidos' })}
        ${kpi('conv', { v: t.conv, prev: t.prevConv, rel: t.dConv, series: wk.map((r) => r[3]), sub: 'Converted ÷ Created', note: 'Looker muestra la variación de la conversión como % de cambio (no en puntos porcentuales).' })}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('Leads Created y Converted', `${NC_LABEL} y Converted por semana (suman Created) · línea punteada: Conversión leads (eje derecho) · clic en la leyenda para ocultar una serie`, '<div class="chart" id="l-week" style="height:370px"></div>', '<span data-rseg></span>')}
        ${card('Created (Día de la semana)', 'Conversión leads por día · marca, desmarca o usa “Solamente”', '<div class="side-filter" id="sf-wd"></div>', '', 'side-card', false)}
      </div>
      <div class="blk-f" data-ctl="cuentas,campaign"></div>
      <div class="grid g-cta">
        ${card('Cuentas · Campaign', `${NC_LABEL}, Converted y Conversión leads por cuenta y campaña · ordenada por ${NC_LABEL}, como Looker · clic en una fila para filtrar por su campaña`, '<div class="tbl-wrap" style="max-height:none" id="t-cta"></div>', '', 'fill-card')}
        ${card('<span id="pie-ttl">Cuentas · Converted</span>', '<span id="pie-sub"></span>', '<div class="donut-row"><div class="chart" id="d-cta" style="height:240px"></div><div id="l-cta"></div></div>', '<span id="sw-pie"></span>', 'cq')}
      </div>`;

    wk.length && t.created ? weeklyCombo($('#l-week'), wk) : ($('#l-week').outerHTML = emptyState());

    // Cuentas · Campaign (tabla de Looker con su fila Total)
    $('#t-cta').innerHTML = vm.cuentas.length ? dataTable([
      { t: 'Cuentas', k: 0, type: 'text', cell: (r) => `<span class="nm-cell"><span class="sw-dot" style="background:${cuentaColor(r[0], c)}"></span><span>${esc(r[0])}</span></span>` },
      { t: 'Campaign', k: 1, type: 'text' },
      { t: NC_LABEL, k: 2, type: 'int', heat: c.heatTint }, { t: 'Converted', k: 3, type: 'int', heat: c.heatTint },
      { t: 'Conversión leads', k: 4, type: 'bar', color: c.heatTint },
    ], vm.cuentas, { rank: true, attr: (r) => xAttr('campaign', r[1], r[1]), foot: (() => { const x = vm.T('campaign'); return ['Total', '', fmt.int(x.nc), fmt.int(x.converted), fmt.pct2(x.conv)]; })() }) : emptyState();

    // Torta de Converted por cuenta + tabla (columnas de Looker: Cuentas · Converted). Muestra lo mismo que Looker
    // (pedido del usuario 17/11): con los datos reales suma 450 (Allitech 339), aunque la tarjeta y la tabla digan 452.
    // Por eso el centro, los % (1 decimal, como Looker) y el Total salen de la suma de la propia torta.
    // Interruptor Cuenta | Campaña (pedido del usuario 17/11). Por Campaign se suman los Converted de la tabla
    // "Cuentas · Campaign" (cuadra con la tarjeta: 452); cada campaña toma un tono del color de su cuenta. Se ven las 8
    // con más Converted + "Otras campañas" en la torta, y todas en la tabla. Clic = filtro de la sección por Campaign.
    {
      let pieCh = null;
      const drawPie = () => {
        const byCmp = state.pieBy === 'campaign';
        $('#pie-ttl').textContent = byCmp ? 'Campaign · Converted' : 'Cuentas · Converted';
        $('#pie-sub').textContent = `Participación de cada ${byCmp ? 'campaña' : 'cuenta'} en los leads convertidos · pasa el mouse por la tabla para resaltar · clic para filtrar la sección`;
        if (pieCh) { charts = charts.filter((x) => x !== pieCh); pieCh.dispose(); pieCh = null; }
        let rows, colorOf, dim, col;
        if (!byCmp) { rows = vm.pie; colorOf = (n) => cuentaColor(n, c); dim = 'cuenta'; col = 'Cuentas'; }
        else {
          const m = new Map(), ctaOf = {};
          vm.cuentas.forEach((r) => { m.set(r[1], (m.get(r[1]) || 0) + r[3]); ctaOf[r[1]] = ctaOf[r[1]] || r[0]; });
          rows = [...m.entries()].filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
          const nth = {}, tone = {};
          rows.forEach(([n]) => { const k = ctaOf[n]; nth[k] = (nth[k] ?? -1) + 1; tone[n] = mixHex(cuentaColor(k, c), Math.min(0.62, nth[k] * 0.2)); });
          colorOf = (n) => tone[n]; dim = 'campaign'; col = 'Campaign';
        }
        if (!rows.length) { $('#d-cta').innerHTML = emptyState(); $('#l-cta').innerHTML = ''; return; }
        const pieTot = rows.reduce((s, r) => s + r[1], 0) || 1;
        const top = byCmp ? rows.slice(0, 8) : rows, rest = byCmp ? rows.slice(8).reduce((s, r) => s + r[1], 0) : 0;
        const slices = top.map(([n, v]) => ({ name: n, key: n, value: v, color: colorOf(n) }));
        if (rest > 0) slices.push({ name: 'Otras campañas', value: rest, color: c.axis }); // agrupa varias: no filtra
        pieCh = donut($('#d-cta'), slices, { value: fmt.int(pieTot), label: 'converted', metric: 'Converted', dim });
        donutTable($('#l-cta'), pieCh, {
          dim,
          cols: [{ t: col }, { t: 'Converted', cell: (r) => fmt.int(r[1]) }, { t: '% Converted', cell: (r) => fmt.pct1((r[1] / pieTot) * 100) }],
          rows: rows.map((r, i) => ({ name: r[0], key: r[0], r, color: i < top.length ? colorOf(r[0]) : c.axis, slice: i < top.length ? i : slices.length - 1 })),
          foot: ['Total', fmt.int(pieTot), '100 %'],
        });
      };
      $('#sw-pie').replaceWith(metricSwitch(state.pieBy, [{ v: 'cuenta', t: 'Cuenta' }, { v: 'campaign', t: 'Campaña' }], (v) => { state.pieBy = v; drawPie(); }, 'Ver Converted por'));
      drawPie();
    }

    // Lista-filtro "Created (Día de la semana)" con la Conversión leads de cada día (como Looker)
    const wd = countsWithout('weekdays').weekday;
    sideFilter($('#sf-wd'), { label: 'Día de la semana', col: 'Conversión leads', selected: state.f.weekdays, items: wd.map((r) => ({ v: r[0], t: r[0], n: r[1], nTxt: fmt.pct2(r[1]) })) });
  };

  view.equipo = (vm, root) => {
    const c = C();
    const t = vm.totals;
    const top = vm.reps.filter((r) => r[1]).slice().sort((a, b) => b[5] - a[5] || b[3] - a[3]).slice(0, 12);
    root.innerHTML = `
      <div class="blk-f" data-ctl="lead,rep"></div>
      <div class="grid g-main-side fg-side-row">
        ${card('Rep', `${NC_LABEL} y Converted de los 12 Rep con más ${NC_LABEL} (como Looker) · al final de cada barra, Created · clic para filtrar la sección`, '<div class="chart" id="e-bars" style="height:470px"></div>')}
        ${card('Lead Rep', 'Created por Lead Rep · marca, desmarca o usa “Solamente”', '<div class="side-filter" id="sf-lead"></div>', '', 'side-card', false)}
      </div>`;
    top.length ? repBars($('#e-bars'), top, 'rep') : ($('#e-bars').outerHTML = emptyState());
    const lc = countsWithout('leads').leads;
    sideFilter($('#sf-lead'), { label: 'Lead Rep', col: 'Created', selected: state.f.leads, items: M.LEADS.map((l) => ({ v: l, t: l, n: (lc.find((r) => r[0] === l) || [0, 0])[1], sw: leadColor(l, c) })).sort((a, b) => b.n - a.n) });
  };

  view.origen = (vm, root) => {
    const c = C();
    const t = vm.totals;
    const note = (n) => (n ? ` · ${fmt.int(n)} ${n === 1 ? 'lead trae' : 'leads traen'} varios valores y cuentan en cada uno, así que la suma de las columnas pasa del total (${fmt.int(t.created)})` : '');
    root.innerHTML = `
      <div class="grid g-main-side fg-side-row">
        ${card('Leads por Proveedor actual', `${NC_LABEL} y Converted por proveedor · nombres limpios (sin comillas, "na" = Sin dato)${note(vm.provCombos)} · clic para filtrar la sección`, '<div class="chart" id="o-prov" style="height:400px"></div>')}
        ${card('Proveedor solicitado/Keyword', 'Created por proveedor · marca, desmarca o usa “Solamente”', '<div class="side-filter" id="sf-prov"></div>', '', 'side-card', false)}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('Leads por Tipo de llamada', `${NC_LABEL} y Converted por tipo de llamada · nombres limpios${note(vm.tipoCombos)} · clic para filtrar la sección`, '<div class="chart" id="o-tipo" style="height:400px"></div>')}
        ${card('Tipo de llamada/ Type of call', 'Created por tipo · marca, desmarca o usa “Solamente”', '<div class="side-filter" id="sf-tipo"></div>', '', 'side-card', false)}
      </div>`;
    vm.prov.length ? stackedCols($('#o-prov'), vm.prov, 'prov') : ($('#o-prov').outerHTML = emptyState());
    vm.tipo.length ? stackedCols($('#o-tipo'), vm.tipo, 'tipo') : ($('#o-tipo').outerHTML = emptyState());
    const pc = countsWithout('provs').prov, tc = countsWithout('tipos').tipo;
    sideFilter($('#sf-prov'), { label: 'Proveedor', col: 'Created', selected: state.f.provs, items: pc.map((r) => ({ v: r[0], t: r[0], n: r[1] })) });
    sideFilter($('#sf-tipo'), { label: 'Tipo de llamada', col: 'Created', selected: state.f.tipos, items: tc.map((r) => ({ v: r[0], t: r[0], n: r[1] })) });
  };

  // Página única, en el orden de Looker: tarjetas, semanal, Cuentas/Campaign, Rep, Proveedor, Tipo de llamada y Ubicación leads.
  view.leads = (vm, root) => {
    root.innerHTML = '<div class="pg-blk" id="pg-res"></div><div class="pg-blk" id="pg-eq"></div><div class="pg-blk" id="pg-or"></div><div class="pg-blk" id="pg-loc"></div>';
    view.resumen(vm, $('#pg-res'));
    view.equipo(vm, $('#pg-eq'));
    view.origen(vm, $('#pg-or'));
    view.mapa(vm, $('#pg-loc'));
    placeCtl(root);
  };

  view.mapa = (vm, root) => {
    const c = C();
    const t = vm.totals, f = state.f;
    const pctOf = (n) => fmt.pct2((n / (t.created || 1)) * 100);
    const applyF = () => { renderFilters(); renderTab(); };
    // Estructura de Looker "Ubicación leads": filtros State y City sobre la tabla, mapa "State por Created" a la izquierda
    // y la tabla State · Ubicación ciudad · Created · Converted · Conversión leads a la derecha. Sin mapa de ciudades.
    const sub = `Clic en un estado del mapa para filtrar la tabla (es el filtro State; clic de nuevo para quitarlo)${vm.noState ? ` · ${fmt.int(vm.noState)} de ${fmt.int(t.created)} leads (${pctOf(vm.noState)}) llegan sin ubicación ("0" en Looker): no se pintan en el mapa y van al final de la tabla` : ''}`;
    root.innerHTML = card('Ubicación leads', sub, `<div class="g-map g-loc"><div><div class="map-ttl">State por Created</div><div class="chart" id="m-st" style="height:440px"></div></div><div class="loc-col"><div class="loc-f" id="loc-f" data-ctl="state,city"><button class="btn pill map-clear" type="button" id="clr-st" ${f.states.size || f.cities.size ? '' : 'hidden'}>Quitar filtro</button></div><div class="tbl-wrap map-tbl" id="t-loc"></div></div></div>`);
    // State y City (controles compartidos, ver ctl) van antes del botón "Quitar filtro".
    placeCtl(root); const clr = $('#clr-st'); clr.parentElement.appendChild(clr);
    $('#clr-st').addEventListener('click', () => { f.states.clear(); f.cities.clear(); applyF(); });
    // Mapa: todos los estados (sin el filtro State, para poder sumar o quitar con clic y para que la escala no cambie).
    const allSt = M.view({ ...filters(), states: new Set() }).states;
    let ch = null;
    if (!allSt.length) $('#m-st').outerHTML = emptyState();
    // Clic en un estado del mapa o en una fila de la tabla = filtro State (clic de nuevo para quitarlo).
    const pickSt = (st) => {
      if (f.states.has(st)) f.states.delete(st); else f.states.add(st);
      if (f.states.size === M.STATES.length) f.states.clear();
      f.cities.clear();
      applyF();
    };
    if (allSt.length) ch = stateMap($('#m-st'), allSt, f.states, pickSt);
    // Tabla de Looker
    const cols = [
      { t: 'State', k: 0, type: 'text', cell: (r) => `<b title="${esc(STATE_NAME[r[0]] || r[0])}">${esc(r[0])}</b>` },
      { t: 'Ubicación ciudad', k: 1, type: 'text', cell: (r) => (r[1] === '0' ? '<span class="muted" title="Con estado pero sin ciudad en el origen">0 (sin ciudad)</span>' : esc(r[1])) },
      { t: 'Created', k: 2, type: 'int', heat: c.heatTint }, { t: 'Converted', k: 3, type: 'int', heat: c.heatTint }, { t: 'Conversión leads', k: 4, type: 'bar', color: c.heatTint },
    ];
    const miss = vm.noState ? `<tr class="no-loc" title="Sin ubicación en el origen"><td></td><td class="muted">0</td><td class="muted">Sin ubicación (0)</td><td class="r num">${fmt.int(vm.noState)}</td><td class="r num">${fmt.int(vm.noStateConv)}</td><td class="r num">${fmt.pct2((vm.noStateConv / vm.noState) * 100)}</td></tr>` : '';
    $('#t-loc').innerHTML = vm.loc.length || vm.noState ? dataTable(cols, vm.loc, { rank: true, foot: ['Total', '', fmt.int(t.created), fmt.int(t.converted), fmt.pct2(t.conv)], attr: (r) => `data-st="${esc(r[0])}"`, extra: miss }) : emptyState();
    // Pasar el mouse por una fila ubica su estado en el mapa.
    if (ch) {
      const idx = new Map(Object.keys(STATE_NAME).map((st, i) => [st, i]));
      $('#t-loc').querySelectorAll('tr[data-st]').forEach((tr) => {
        tr.tabIndex = 0; tr.title = f.states.has(tr.dataset.st) ? 'Clic para quitar este estado del filtro' : 'Clic para filtrar por este estado';
        if (f.states.has(tr.dataset.st)) tr.classList.add('pinned');
        tr.addEventListener('click', () => pickSt(tr.dataset.st));
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSt(tr.dataset.st); } });
        const k = idx.get(tr.dataset.st); if (k == null) return;
        tr.addEventListener('mouseenter', () => { ch.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: k }); ch.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: k }); });
        tr.addEventListener('mouseleave', () => { ch.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: k }); ch.dispatchAction({ type: 'hideTip' }); });
      });
    }
  };

  // =====================================================================
  // Render principal
  // =====================================================================
  function renderTab() {
    if (expanded) setExpanded(null);
    disposeCharts();
    const root = $('#tabContent');
    let vm = M.view(filters());
    // Filtro desde un gráfico: como en Looker, el gráfico de esa dimensión NO se filtra a sí mismo (sigue completo, con
    // lo elegido resaltado y lo demás atenuado); sus datos y su total salen de la vista sin ese filtro.
    {
      const SRC = { cuenta: ['pie'], campaign: ['cuentas'], rep: ['reps'], prov: ['prov'], tipo: ['tipo'] };
      const all = xsel ? M.view(filters(false)) : vm;
      if (xsel) { vm = { ...vm }; (SRC[xsel.dim] || []).forEach((k) => (vm[k] = all[k])); }
      vm.T = (dim) => (xsel && xsel.dim === dim ? all : vm).totals;
    }
    document.documentElement.style.setProperty('--xc', xColor() || 'transparent'); // color de lo elegido (filas, píldora)
    const badge = $('#sourceBadge');
    if (badge) {
      badge.className = 'source ' + vm.source;
      badge.innerHTML = vm.source === 'real_postgres' ? '<span class="dot"></span>Datos reales · Hub (PostgreSQL)'
        : vm.source === 'real' ? `<span class="dot"></span>Datos reales · Looker ${window.FL_REAL.extractedAt}`
        : '<span class="dot"></span>Datos de ejemplo · falta conectar la fuente';
      badge.title = vm.source === 'real' ? 'Mismos filtros que la captura de Looker: los números coinciden 1 a 1.' : 'Con estos filtros se recalcula sobre datos de ejemplo (cada total del período de la captura cuadra con Looker; las combinaciones son de ejemplo). Al conectar la fuente real se reemplazan sin cambiar el diseño.';
    }
    // Sin datos: se dejan visibles los controles para poder deshacer el filtro desde la página.
    if (vm.empty) { root.innerHTML = '<div class="blk-f" data-ctl="cuentas,campaign,lead,rep,state,city"></div>' + emptyState(); placeCtl(root); return; }
    // Página larga: al cambiar un filtro desde un bloque, la vista no salta.
    const y = window.scrollY;
    view[state.tab](vm, root);
    document.querySelectorAll('#tabContent [data-rseg]').forEach((s) => s.replaceWith(...(window.Gran ? [Gran.select(state.gran, (v) => { state.gran = v; const go = () => renderTab(); window.Loader ? Loader.run(go, 'Cambiando la vista') : go(); })] : []), rangeSeg())); if (window.CSV) CSV.decorate(document.querySelector('#tabContent')); // CSV de cada gráfica // cápsula de período en las gráficas por fecha (17/11)
    window.scrollTo(0, y);
  }

  // =====================================================================
  // Marco: tema, menú, avisos, tarjetas ampliables
  // =====================================================================
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  const isDark = () => { const a = document.documentElement.getAttribute('data-theme'); return a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  const syncThemeLabel = () => { if ($('#themeLabel')) $('#themeLabel').innerHTML = isDark() ? 'LIGHT<br>MODE' : 'DARK<br>MODE'; };
  if ($('#themeToggle')) $('#themeToggle').addEventListener('click', () => { const next = isDark() ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', next); store.set('ts-theme', next); syncThemeLabel(); renderFilters(); renderTab(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.getAttribute('data-theme')) { syncThemeLabel(); renderTab(); } });
  if ($('#menuBtn')) $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.toggle('nav-open'); });
  document.addEventListener('click', (e) => { if (document.body.classList.contains('nav-open') && !$('#sidebar').contains(e.target)) document.body.classList.remove('nav-open'); });
  document.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toast('Esta sección todavía no está en la copia: por ahora están Team Sales, Fastgem y Fastgem Leads.'); }));
  if ($('#refreshBtn')) $('#refreshBtn').addEventListener('click', () => { renderTab(); toast('Vista actualizada · captura de Looker del ' + window.FL_REAL.extractedAt); });
  // Filas que filtran la sección (atributos de xAttr): un solo manejador para toda la página.
  const xPickOf = (e) => { const el = e.target.closest && e.target.closest('#tabContent [data-xdim]'); return el && !e.target.closest('button, a, input') ? el : null; };
  // Guard: solo cuando Fastgem-leads es la sección activa.
  document.addEventListener('click', (e) => {
    if (window.HUB_SECCION && window.HUB_SECCION !== 'fastgem-leads') return;
    const el = xPickOf(e);
    if (el) setX(el.dataset.xdim, el.dataset.xv, el.dataset.xl);
  });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = xPickOf(e); if (el && e.target === el) { e.preventDefault(); setX(el.dataset.xdim, el.dataset.xv, el.dataset.xl); } });
  const resizeIn = (root) => root.querySelectorAll('.chart').forEach((el) => { const inst = echarts.getInstanceByDom(el); if (inst) inst.resize(); });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => resizeIn(document), 120); });

  let expanded = null;
  function setExpanded(cardEl) {
    if (expanded) {
      const prev = expanded;
      prev.classList.remove('expanded');
      const b = prev.querySelector('[data-expand]'); b.innerHTML = ICON.expand; b.title = 'Ampliar';
      expanded = null;
      $('#backdrop').classList.remove('show'); document.body.classList.remove('has-expanded');
      requestAnimationFrame(() => resizeIn(prev));
      if (prev === cardEl) return;
    }
    if (!cardEl) return;
    cardEl.classList.add('expanded');
    const b = cardEl.querySelector('[data-expand]'); b.innerHTML = ICON.collapse; b.title = 'Cerrar';
    expanded = cardEl;
    $('#backdrop').classList.add('show'); document.body.classList.add('has-expanded');
    requestAnimationFrame(() => resizeIn(cardEl)); setTimeout(() => resizeIn(cardEl), 240);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-expand]'); if (b) { e.stopPropagation(); setExpanded(b.closest('.card')); } });
  $('#backdrop').addEventListener('click', () => setExpanded(null));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && expanded && !openDD) setExpanded(null); });

  syncThemeLabel();

  const refreshDateFromAnchor = () => {
    const p = PRESETS.find((x) => x.id === state.g.preset);
    if (!p) return;
    Object.assign(state.g, p.range());
    state.g.days.clear();
    state.g.cuentas = ALL_CUENTAS();
    state.f.leads = new Set();
  };

  window.FastgemLeadsApp = {
    render: async () => {
      if (M.loadRealData && !M.isLoaded()) {
        await M.loadRealData();
        refreshDateFromAnchor();
      }
      renderFilters();
      renderSubtabs();
      renderTab();
    },
    refresh: async () => {
      if (M.loadRealData) {
        await M.loadRealData(true);
        refreshDateFromAnchor();
      }
      renderFilters();
      renderSubtabs();
      renderTab();
    },
    dispose: disposeCharts
  };

  if (window.HUB_SECCION === 'fastgem-leads' || document.getElementById('copyNoteText')) {
    window.FastgemLeadsApp.render();
  }

})();

