/* Fastgem — copia de trabajo. UI, filtros y gráficas (ECharts).
   Reutiliza los componentes de la copia de Team Sales (filtros píldora, Fecha, tortas con lista, tarjetas de indicador,
   tarjetas ampliables, tema claro/oscuro) y agrega los propios de Fastgem (barras al 100 %, mapa de calor por hora,
   mapas de EE. UU., ranking combinado y tablas con estilo HUB). */
(function () {
  const M = window.FastgemModel || window.Model;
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
  const NF_TRIM = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const fmt = {
    int: (v) => (v == null ? '—' : NF[0].format(Math.round(v))),
    dec: (v, d = 1) => (v == null ? '—' : NF[d].format(v)),
    pct: (v, d = 1) => (v == null ? '—' : NF[d].format(v) + ' %'),
    pctT: (v) => (v == null ? '—' : NF_TRIM.format(v) + ' %'), // como Looker: 78,38 % · 65 %
    date: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', ''),
    dateLong: (iso) => new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)),
    dateL: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', '').replace(/ de /g, ' '),
  };

  // Métricas. label = nombre EXACTO de Looker (regla del proyecto: los textos son los del original).
  const MET = {
    productos: { label: 'Productos', orig: 'Cant. Productos', kind: 'int', good: 1, icon: 'box' },
    clientes: { label: 'Clientes', orig: 'Clientes', kind: 'int', good: 1, icon: 'user' },
    adicionales: { label: 'Productos adicionales', orig: 'Productos adicionales', kind: 'int', good: 1, icon: 'plus' },
    ordenes: { label: 'Cant. Ordenes', orig: 'Cant. Ordenes', kind: 'int', good: 1, icon: 'doc' },
    // 17/11 (pedido del usuario): reemplazan a "Productos adicionales" y "Cant. Ordenes" en las tarjetas. No existen en
    // Looker: se cuentan las cuentas / campañas con al menos un producto vendido en el período.
    cuentas: { label: 'Cuentas activas', orig: 'Cuentas activas', kind: 'int', good: 1, icon: 'building' },
    campanas: { label: 'Campañas activas', orig: 'Campañas activas', kind: 'int', good: 1, icon: 'doc' },
  };
  const fv = (key, v, kind) => { const k = kind || (MET[key] || {}).kind || 'int'; return k === 'pct' ? fmt.pct(v) : k === 'n1' ? fmt.dec(v, 1) : fmt.int(v); };
  const fdelta = (key, d) => { const sign = d > 0 ? '+' : d < 0 ? '−' : ''; return sign + NF[0].format(Math.round(Math.abs(d))); };

  // =====================================================================
  // Iconos
  // =====================================================================
  const ICON = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.5-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    up: '<svg viewBox="0 0 10 10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>',
    person: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4.5"/><path d="M3 22c.6-5 4.3-8 9-8s8.4 3 9 8z"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
    sort: '<svg viewBox="0 0 10 10"><path d="M5 1 8 4H2zM5 9 2 6h6z" fill="currentColor"/></svg>',
  };

  // =====================================================================
  // Colores (tokens CSS, respetan modo claro/oscuro)
  // =====================================================================
  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // Filtro desde un gráfico (17/11, pedido del usuario): xsel = { dim, vs: Set, labels: Map } o null (varias opciones
  // de una misma dimensión a la vez). Mientras está activo, todos los
  // gráficos toman tonos del color de lo elegido (como el "tema del líder" de Team Sales), para que se entienda de un
  // vistazo que la sección está filtrada. Los mapas de calor siguen en naranja (regla del proyecto).
  let xsel = null;
  const mixHex = (hex, t) => { const n = parseInt(String(hex).replace('#', ''), 16), to = t < 0 ? 0 : 255, a = Math.abs(t); const ch = (s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * a); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const XKEYS = ['blue', 'yellow', 'aqua', 'orange', 'magenta', 'violet', 'green', 'red'];
  const XTONES = [0, -0.3, 0.42, -0.52, 0.62, 0.22, -0.16, 0.78]; // claro/oscuro alternados: vecinos distinguibles
  const C = () => {
    const c = C0();
    if (!xsel) return c;
    const base = xColor(c);
    // El color que coincide con el de lo elegido va primero (queda igual); los demás, en tonos de ese color.
    const keys = [...XKEYS].sort((a, b) => (c[b] === base) - (c[a] === base));
    keys.forEach((k, i) => (c[k] = mixHex(base, XTONES[i])));
    c.seq = [0.7, 0.5, 0.3, 0.1, -0.15, -0.35].map((t) => mixHex(base, t));
    return c;
  };
  const C0 = () => ({
    ink: cv('--ink'), ink2: cv('--ink-2'), muted: cv('--muted'), grid: cv('--grid'), axis: cv('--axis'), surface: cv('--surface'), surface2: cv('--surface-2'), hair: cv('--hair'), hair2: cv('--hair-2'),
    blue: cv('--s-blue'), orange: cv('--s-orange'), aqua: cv('--s-aqua'), yellow: cv('--s-yellow'), magenta: cv('--s-magenta'), green: cv('--s-green'), violet: cv('--s-violet'), red: cv('--s-red'),
    seq: ['--seq-100', '--seq-200', '--seq-300', '--seq-400', '--seq-500', '--seq-600'].map(cv),
    heat: ['--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5', '--heat-6', '--heat-7'].map(cv), // escala de calor (fastgem.css)
    heatTint: cv('--heat-5'), // tono para el "color suave por valor" de las tablas
  });
  // Interpola una escala de colores (t de 0 a 1), igual que visualMap: sirve para elegir la tinta legible de cada celda.
  const lerpHex = (stops, t) => { t = Math.max(0, Math.min(1, t)); const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i; const a = parseInt(stops[i].replace('#', ''), 16), b = parseInt(stops[i + 1].replace('#', ''), 16); const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * f); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const alpha = (hex, a) => { const n = parseInt(String(hex).replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  const inkOn = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; return L > 0.36 ? '#0b0b0b' : '#ffffff'; };

  // Lead Rep: mismo color por grupo que en Team Sales (G1 azul, G2 naranja, G3 aqua, G4 amarillo, G5 rosado; asociados con el suyo).
  // Fotos solo donde el líder es la misma persona de Team Sales (Nelson, Ramiro, Daniela); logos de los asociados.
  const LEAD_INFO = {
    'NELSON FLOYD (GRUPO 1)': { id: 'G1', photo: '/img/lideres/G1.png' },
    'JUAN SOTO (GRUPO 2)': { id: 'G2' },
    'RAMIRO GODOY (GRUPO 3)': { id: 'G3', photo: '/img/lideres/G3.png' },
    'Camilo Pereanez (Grupo 4)': { id: 'G4' },
    'DANIELA GIRALDO (GRUPO 5)': { id: 'G5', photo: '/img/lideres/G5.png' },
    'ENLACE DIGITAL MASTER': { id: 'ENLACE', photo: '/img/asociados/ENLACE.png' },
    'OCR MASTER': { id: 'OCR', photo: '/img/asociados/OCR.png' },
    'GBS MASTER': { id: 'GBS', photo: '/img/asociados/GBS.png' },
  };
  const leadId = (name) => (LEAD_INFO[name] || {}).id || ((/GRUPO\s*(\d)/i.exec(name || '') || [])[1] ? 'G' + /GRUPO\s*(\d)/i.exec(name)[1] : null);
  const idColor = (id, c = C()) => ({ G1: c.blue, G2: c.orange, G3: c.aqua, G4: c.yellow, G5: c.magenta, GBS: c.violet, OCR: c.red, ENLACE: c.green }[id] || c.axis);
  const leadColor = (name, c = C()) => idColor(leadId(name), c);
  const leadPhoto = (name) => (window.getUserThumbPhoto ? window.getUserThumbPhoto(name) : null) || (LEAD_INFO[name] || {}).photo || null;
  const repLead = (rep) => M.REP_LEAD[rep] || (/\((S\d)\)/.exec(rep || '') ? `GRUPO ${/\(S(\d)\)/.exec(rep)[1]}` : /^OCR/.test(rep) ? 'OCR MASTER' : /^GBS/.test(rep) ? 'GBS MASTER' : '');
  const repColor = (rep, c = C()) => leadColor(repLead(rep), c);
  const title = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  const leadShort = (n) => { if (n === 'Otros') return n; let s = n.replace(/\s*\(.*\)$/, ''); if (/\sMASTER$/.test(s)) { s = s.replace(/\s*MASTER$/, ''); return s.length <= 4 ? s : title(s); } return title(s); };
  const repShort = (n) => { const s = n.replace(/\s*\(.*\)$/, ''); return /^(OCR|GBS)\s/.test(s) ? s : title(s).split(' ').slice(0, 2).join(' '); };

  // Cuentas: mismo orden y colores validados de Team Sales (azul · magenta · violeta · aqua · gris "Otras cuentas").
  const CUENTA_TOP = ['Allitech Mobile', 'ROYI Fibra', 'HERI Mobile', 'NEXOTL'];
  const cuentaColor = (name, c = C()) => { const i = CUENTA_TOP.indexOf(name); return i >= 0 ? [c.blue, c.magenta, c.violet, c.aqua][i] : c.axis; };
  // Tipo de producto: tonos de la leyenda de Looker (ámbar, azul, morado, naranja) con la paleta validada.
  const tipoColor = (t, c = C()) => ({ WIRELESS: c.yellow, INTERNET: c.blue, VIDEO: c.violet, OTRO: c.orange }[t] || c.axis);
  // WO Status: mismo orden de colores de la leyenda de Looker.
  const statusColor = (s, c = C()) => ({ Pending: c.aqua, 'Not Schduled': c.orange, Lead: c.violet, 'In Review': c.seq[2], Completed: c.blue, Chargeback: c.red, Cancelled: c.yellow }[s] || c.axis);
  const statusLabel = (s) => (s === 'Not Schduled' ? 'Not Scheduled' : s); // error de escritura de Fastgem, corregido como en Team Sales

  // ---------- Filtro desde los gráficos (17/11) ----------
  // Nombre de cada dimensión (títulos de Looker) y color propio de lo elegido (con la paleta normal, sin el tema).
  const XDIM_NAME = { cuenta: 'Cuenta', campaign: 'Campaign', lead: 'Lead Rep', rep: 'Rep', status: 'WO Status', tipo: 'Tipo de producto', provider: 'Provider', pkg: 'Package' };
  function xColor(c0 = C0()) {
    if (!xsel) return null;
    const dim = xsel.dim, v = [...xsel.vs][0]; // con varias elegidas, el color de la primera
    const f = { cuenta: cuentaColor, tipo: tipoColor, status: statusColor, lead: leadColor, rep: repColor }[dim];
    const col = f ? f(v, c0) : null;
    return !col || col === c0.axis || !/^#[0-9a-f]{6}$/i.test(col) ? cv('--accent') : col; // sin color propio o gris: el acento del HUB
  }
  // ¿Esta fila o porción es de la misma dimensión del filtro, pero no la elegida? (se atenúa, como en Looker)
  const xDim = (dim, v) => !!xsel && xsel.dim === dim && !xsel.vs.has(v);
  const xOn = (dim, v) => !!xsel && xsel.dim === dim && xsel.vs.has(v);
  const xText = () => { const l = [...xsel.labels.values()]; return l.length <= 2 ? l.join(', ') : `${l[0]} y ${l.length - 1} más`; };
  // Atributos para que una fila de tabla filtre al hacer clic (un solo manejador para toda la pestaña, ver más abajo).
  const xAttr = (dim, v, label = v, cls = '') => `data-xdim="${dim}" data-xv="${esc(v)}" data-xl="${esc(label)}" class="x-pick ${cls} ${xOn(dim, v) ? 'x-on' : xDim(dim, v) ? 'x-off' : ''}" tabindex="0" title="${xOn(dim, v) ? 'Clic para quitarla del filtro' : xsel && xsel.dim === dim ? `Clic para sumar ${esc(label)} al filtro` : `Clic para filtrar la sección por ${esc(label)}`}"`;
  // Clic en lo ya elegido = quitar el filtro; en otra cosa = cambiarlo.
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

  // =====================================================================
  // Estado y filtros
  // =====================================================================
  const ALL_CUENTAS = () => new Set(M.CUENTAS);
  // Looker abre la página con "este mes hasta ayer" (captura del 13/11: 1–12 nov 2026) y todos los filtros en "Todos".
  const DEFAULTS = () => ({ g: { preset: 'mes', from: '2026-11-01', to: '2026-11-12', days: new Set(), weekdays: new Set(), cuentas: ALL_CUENTAS() }, f: { campaigns: new Set(), leads: new Set(), reps: new Set(), statuses: new Set(), states: new Set(), cities: new Set() } });
  // 17/11 (pedido del usuario): Productos, Equipo y Mapa van juntos en una sola subpestaña ("Productos"); "Cant. Ordenes"
  // pasa a ser su propia subpestaña, y Detalle sigue aparte.
  const TABS = [
    { id: 'productos', label: 'Productos', icon: 'box' },
    { id: 'ordenes', label: 'Cant. Ordenes', icon: 'doc' },
    { id: 'detalle', label: 'Detalle', icon: 'list' },
  ];
  const state = { tab: TABS.some((t) => t.id === store.get('fg-tab')) ? store.get('fg-tab') : 'productos', ...DEFAULTS(),
    ventas: { metric: 'productos', off: new Set() } }; // gráfica Ventas: Productos | Clientes y Lead Rep ocultos (no son filtros de página)
  state.gran = 'dia';
  // "Vista" de las gráficas por fecha (17/11): Día · Semana · Mes · Trimestre · Anual (js/granular.js).
  const xLab = (s) => (window.Gran ? Gran.label(s, state.gran) : fmt.date(s));
  const xTip = (s) => (window.Gran ? Gran.title(s, state.gran) : fmt.dateLong(s));
  const WEEKDAYS_OPTS = [
    { v: 1, t: 'Lunes' },
    { v: 2, t: 'Martes' },
    { v: 3, t: 'Miércoles' },
    { v: 4, t: 'Jueves' },
    { v: 5, t: 'Viernes' },
    { v: 6, t: 'Sábado' },
    { v: 0, t: 'Domingo' },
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
  const filters = () => ({ from: state.g.from, to: state.g.to, days: state.g.days, weekdays: state.g.weekdays, cuentas: state.g.cuentas, ...state.f, x: xsel ? { dim: xsel.dim, vs: [...xsel.vs] } : null });

  // ---------- Componente: selector múltiple (igual al de Team Sales: nunca todo desmarcado) ----------
  let openDD = null;
  document.addEventListener('click', (e) => { if (openDD && !openDD.contains(e.target)) { openDD.classList.remove('open'); openDD = null; } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openDD) { openDD.classList.remove('open'); openDD = null; } });
  function toggleDD(el) { if (openDD && openDD !== el) openDD.classList.remove('open'); el.classList.toggle('open'); openDD = el.classList.contains('open') ? el : null; if (openDD) { const i = el.querySelector('input'); if (i && i.type === 'search') setTimeout(() => i.focus(), 0); } }

  function multiSelect({ label, options, selected, onChange, allLabel = 'Todos', emptyMeansAll = true, quick = [], fullIsAll = false, origin = null }) {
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
      if (sameAs(vals)) setAll(); else { selected.clear(); vals.forEach((v) => selected.add(v)); normalize(); }
      sync(); onChange();
    }));
    const sync = () => {
      const n = selected.size, all = isAll();
      el.querySelector('.val').textContent = all ? allLabel : options.find((o) => selected.has(o.v))?.t || allLabel;
      const cnt = el.querySelector('.count');
      cnt.hidden = all || n <= 1; cnt.textContent = n;
      el.classList.toggle('active', !all);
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
    if (!g.weekdays) g.weekdays = new Set();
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
            <span class="dd-sub-lbl">Selección de fechas (WO Sale Date)</span>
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
      el.querySelector('.val').textContent = g.from === g.to ? fmt.date(g.from) : `${fmt.date(g.from)} – ${fmt.date(g.to)}`;
      const cnt = el.querySelector('.count');
      const hasWd = g.weekdays.size > 0;
      const hasDays = g.days.size > 0;
      cnt.hidden = !hasWd && !hasDays;
      if (hasWd && hasDays) cnt.textContent = `${g.weekdays.size} sem · ${g.days.size} d`;
      else if (hasWd) cnt.textContent = g.weekdays.size === 1 ? (WEEKDAYS_OPTS.find((w) => g.weekdays.has(w.v))?.t.slice(0, 3) || '1 sem') : `${g.weekdays.size}/7 sem`;
      else if (hasDays) cnt.textContent = `${g.days.size} d`;
      el.classList.toggle('active', hasDays || hasWd || g.preset !== 'mes');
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
            draw(el.querySelector('input[type=search]').value); renderTab(); return;
          }
          const on = !g.weekdays.size || g.weekdays.has(o.v);
          const nOn = g.weekdays.size || allWds.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día de la semana marcado.'); return; }
          if (!g.weekdays.size) allWds.filter((x) => x !== o.v).forEach((x) => g.weekdays.add(x));
          else if (on) g.weekdays.delete(o.v);
          else { g.weekdays.add(o.v); if (g.weekdays.size === allWds.length) g.weekdays.clear(); }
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
    el.querySelector('[data-a="all-wd"]').addEventListener('click', () => { g.weekdays.clear(); g.days.clear(); draw(el.querySelector('input[type=search]').value); renderTab(); });
    el.querySelector('[data-a=all]').addEventListener('click', () => { g.days.clear(); sync(); renderTab(); });
    drawWeekdays();
    draw();
    return el;
  }
  // Cambio de período: es lo que más se demora (Anual recorre todo el año), así que va con la animación de carga.
  function closeAndRefresh() { if (openDD) { openDD.classList.remove('open'); openDD = null; } const go = () => { renderFilters(); renderTab(); }; window.Loader ? Loader.run(go, 'Recalculando el período') : go(); }

  // ---------- Barra de filtros = encabezado de la página de Looker (revisado en vivo el 13/11): Fecha, Cuenta, Campaign, Lead Rep, Rep, Limpiar filtros ----------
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

  // ---------- CSV (17/11): los datos de la pestaña con los filtros aplicados (incluido el filtro desde los gráficos) ----------
  const csvName = () => `Fastgem_${state.g.from}_a_${state.g.to}`;
  function csvTables() {
    const vm = M.view(filters()), t = vm.totals;
    const t4 = (title, first, rows) => ({ title, cols: [first, 'Clientes', 'Productos', '% Productos'], rows: rows.map((r) => [r[0], r[1], r[2], r[3]]) });
    const ord = (title, rows) => ({ title: 'Cant. Ordenes · ' + title, cols: [title, 'Cant. Ordenes', 'Porc. Ordenes'], rows });
    return [
      { title: `Fastgem · ${state.g.from} a ${state.g.to}${xsel ? ` · ${XDIM_NAME[xsel.dim]}: ${xText()}` : ''}`, cols: ['Métrica', 'Valor'], rows: [['Cant. Productos', t.productos], ['Clientes', t.clientes], ['Cuentas activas', t.cuentasAct], ['Campañas activas', t.campanasAct], ['Cant. Ordenes', t.ordenes]] },
      { title: 'Cuenta', cols: ['Cuenta', 'Clientes', 'Productos', '% Productos', 'Productos adicionales'], rows: vm.cuenta.map((r) => [r[0], r[1], r[2], r[3], r[4]]) },
      t4('Tipo de producto', 'Tipo de producto', vm.tipo.map((r) => [r[0], r[1], r[2], r[4]])),
      t4('WO Status', 'WO Status', vm.status.map((r) => [statusLabel(r[0]), r[1], r[2], r[3]])),
      t4('Provider', 'Provider', vm.provider), t4('Package', 'Package', vm.package),
      { title: 'Lead Rep', cols: ['Lead Rep', 'Clientes', 'Productos', '% Productos'], rows: vm.lead.map((r) => [r[0], r[1], r[3], r[5]]) },
      t4('Rep', 'Rep', vm.rep),
      ord('Cuenta', vm.ordenes.cuenta), ord('Campaign', vm.ordenes.campaign), ord('Lead Rep', vm.ordenes.lead), ord('Rep', vm.ordenes.rep),
      t4('US State', 'US State', vm.states), t4('Ciudad', 'Ubicación ciudad', vm.cities),
      { title: 'Detalle por orden', cols: ['WO Sale Date', 'Lead Rep', 'Rep', 'Cuenta', 'Campaign', 'Package', 'WO Status', 'Clientes', 'Productos'], rows: vm.detail.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], statusLabel(r[6]), r[7], r[8]]) },
    ];
  }

  function renderFilters() {
    const bar = $('#globalFilters');
    bar.innerHTML = '';
    const f = state.f;
    bar.appendChild(fechaControl());
    // Descargar en CSV (17/11): junto a la cápsula de período, como en el HUB
    if (window.CSV) CSV.place(csvTables, csvName, () => ({ title: `Registros Fastgem · ${state.g.from} a ${state.g.to}`, cols: ['WO Sale Date', 'Lead Rep', 'Rep', 'Cuenta', 'Campaign', 'Package', 'WO Status', 'Clientes', 'Productos'], rows: M.view(filters()).detail.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], statusLabel(r[6]), r[7], r[8]]) })); // CSV general: en el encabezado, antes de "Actualizar" (17/11)
    bar.appendChild(multiSelect({
      label: 'Cuenta', allLabel: 'Todas', selected: state.g.cuentas, fullIsAll: true, onChange: renderTab,
      options: M.CUENTAS.map((c) => ({ v: c, t: c, sw: CUENTA_TOP.includes(c) ? cuentaColor(c) : null })),
      quick: [{ label: 'Principales', values: CUENTA_TOP }, { label: 'Otras', values: M.CUENTAS.filter((c) => !CUENTA_TOP.includes(c)) }],
    }));
    bar.appendChild(multiSelect({ label: 'Campaign', allLabel: 'Todas', selected: f.campaigns, onChange: renderTab, options: M.CAMPAIGNS.map((c) => ({ v: c, t: c })) }));
    bar.appendChild(h('<span class="f-sep" aria-hidden="true"></span>'));
    // Rep: su lista se rehace con los vendedores de los Lead Rep elegidos.
    const repDD = () => multiSelect({ label: 'Rep', selected: f.reps, onChange: renderTab, options: M.REPS.filter((r) => !f.leads.size || f.leads.has(repLead(r))).map((r) => ({ v: r, t: r, sw: repColor(r) })) });
    let repEl = repDD();
    bar.appendChild(multiSelect({ label: 'Lead Rep', selected: f.leads, onChange: () => { f.reps.clear(); const nr = repDD(); repEl.replaceWith(nr); repEl = nr; renderTab(); }, options: M.LEADS.map((l) => ({ v: l, t: l, sw: leadColor(l) })) }));
    bar.appendChild(repEl);
    // WO Status NO va aquí: en Looker no está en el encabezado, solo como lista junto a "% Wo Status por cuenta / campaña" (13/11).
    // Filtro puesto desde un gráfico (17/11): se muestra como una píldora del color de lo elegido, con × para quitarlo.
    if (xsel) {
      const col = xColor();
      const chip = h(`<span class="x-chip" style="--xc:${col};--xc-ink:${inkOn(col)}"><span class="x-dot"></span><span class="x-t">${esc(XDIM_NAME[xsel.dim])}<b>${esc(xText())}</b></span><button type="button" aria-label="Quitar el filtro ${esc(xsel.label)}" title="Quitar el filtro">×</button></span>`);
      chip.querySelector('button').addEventListener('click', () => { xsel = null; renderFilters(); renderTab(); });
      bar.appendChild(chip);
    }
    const clear = h('<button class="btn pill" type="button">Limpiar filtros</button>');
    clear.addEventListener('click', () => { const d = DEFAULTS(); state.g = d.g; state.f = d.f; xsel = null; renderFilters(); renderTab(); toast('Filtros restablecidos al estado inicial'); });
    bar.appendChild(clear);
    bar.appendChild(h('<span class="source" id="sourceBadge"></span>'));
  }

  function renderSubtabs() {
    const nav = $('#subtabs');
    nav.innerHTML = '';
    TABS.forEach((t) => {
      const on = state.tab === t.id;
      const b = h(`<button role="tab" type="button" aria-selected="${on}" class="${on ? 'active' : ''}">${ICON[t.icon]}<span class="st-l">${t.label}</span></button>`);
      b.addEventListener('click', () => { state.tab = t.id; store.set('fg-tab', t.id); renderSubtabs(); renderTab(); });
      nav.appendChild(b);
    });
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
  const base = (c) => ({ textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: c.ink2 }, animationDuration: 500 });
  const tipBase = (c) => ({ backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, padding: [8, 12], textStyle: { color: c.ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(16,24,40,.18);' });
  const axTitle = (c) => ({ color: c.ink2, fontSize: 11.5, fontWeight: 600 });
  const Y_GAP = 44, Y_SPACE = 66;
  const yTitle = (c, names, colors = []) => ((names = [].concat(names || [])).length ? { name: names.map((n, k) => (colors[k] ? `{m${k}|●} ` : '') + n).join('    '), nameLocation: 'middle', nameRotate: 90, nameGap: Y_GAP, nameTextStyle: { ...axTitle(c), rich: Object.fromEntries(colors.map((col, k) => [`m${k}`, { color: col, fontSize: 13 }])) } } : {});
  const topFor = (el, hasLegend = true) => (!hasLegend ? 20 : el.clientWidth < 560 ? 70 : 48);
  const roomy = (el, n) => n <= 20 && el.clientWidth / Math.max(n, 1) >= 44;
  const legendTop = (c) => ({ top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, icon: 'roundRect', textStyle: { color: c.ink2, fontSize: 12.5 } });

  /** Torta estilo "Monthly activity" (igual a Team Sales). */
  function donut(el, items, center) {
    const c = C();
    // El número central se ajusta al tamaño de la torta (en las tarjetas compactas la torta es más chica).
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    const big = Math.round(Math.max(17, Math.min(26, s * 0.12))), small = s < 200 ? 10.5 : 12;
    const ch = mk(el, {
      ...base(c), animationDuration: 700, animationEasing: 'cubicOut',
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color}"></i>${esc(p.name)}</div><div class="r"><span>${center.metric}</span><b>${fmt.int(p.value)}</b></div><div class="r"><span>Participación</span><b>${fmt.pct(p.percent)}</b></div></div>` },
      // En tortas pequeñas solo el número, centrado (la palabra rozaba el anillo); en las grandes, número + etiqueta.
      graphic: s < 200
        ? [{ type: 'text', left: 'center', top: 'middle', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } }]
        : [
          { type: 'text', left: 'center', top: '42%', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
          { type: 'text', left: 'center', top: '56%', style: { text: center.label, fontSize: small, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        ],
      series: [{
        type: 'pie', radius: s < 200 ? ['44%', '84%'] : ['50%', '80%'], center: ['50%', '50%'], padAngle: 3, minAngle: 2, avoidLabelOverlap: false, itemStyle: { borderRadius: 10 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 5 ? Math.round(p.percent) + '%' : ''), fontSize: s < 200 ? 10.5 : 12, fontWeight: 700 }, labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 10, itemStyle: { shadowBlur: 20, shadowColor: 'rgba(0,0,0,.28)' }, label: { show: true, fontSize: 14, formatter: (p) => fmt.pct(p.percent) } },
        // Con filtro desde esta torta: la porción elegida queda igual y las demás de la misma dimensión se atenúan.
        data: items.map((it) => ({ name: it.name, key: it.key, value: it.value, itemStyle: { color: it.color, opacity: center.dim && xsel && xsel.dim === center.dim && !xOn(center.dim, it.key) ? 0.28 : 1 }, label: { color: inkOn(it.color) } })),
      }],
    });
    // Clic en una porción = filtrar la sección por ella (las que agrupan varias, como "Otras cuentas", no tienen key).
    if (center.dim) ch.on('click', (p) => { if (p.data && p.data.key != null) setX(center.dim, p.data.key, p.name); });
    return ch;
  }
  window.__AV_PERSON_SVG = ICON.person;
  const miniAvatar = (photo, ring) => `<span class="mini-av ${photo ? '' : 'ph'}" style="--ring:${ring}">${photo ? `<img src="${esc(photo)}" alt="" onerror="var p=this.parentElement;if(p){p.classList.add('ph');p.innerHTML=window.__AV_PERSON_SVG||'';}">` : ICON.person}</span>`;
  /** Lista bajo la torta: al pasar el mouse por una fila se resalta su segmento. */
  /**
   * Tabla junto a la torta con las MISMAS columnas de la tabla de Looker (pedido del usuario 13/11: faltaban los títulos).
   * cols: [{ t: título de Looker, cell: (r) => html, num: bool }] · rows: [{ name, color, slice, minor, r }] · foot: [html…]
   * Al pasar el mouse por una fila se resalta su porción de la torta (como la lista anterior).
   */
  function donutTable(box, chart, { cols, rows, foot, dim }) {
    box.innerHTML = `<table class="tbl fg-tbl dl-tbl"><thead><tr>${cols.map((c, j) => `<th class="${j ? 'r' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr data-slice="${row.slice}" ${dim && row.key != null ? xAttr(dim, row.key, row.name, row.minor ? 'minor' : '') : `class="${row.minor ? 'minor' : ''}"`}>${cols.map((c, j) => (j ? `<td class="r num">${c.cell(row.r)}</td>` : `<td><span class="nm-cell"><span class="sw-dot" style="background:${row.color}"></span><span title="${esc(row.name)}">${esc(row.name)}</span></span></td>`)).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr>${foot.map((f, j) => `<td class="${j ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot></table>`;
    box.querySelectorAll('tbody tr').forEach((tr) => {
      const i = +tr.dataset.slice;
      if (i < 0) return;
      tr.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      tr.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }
  function donutLegend(box, chart, rows, total, unit) {
    const withPh = rows.some((r) => r.photo);
    box.innerHTML = `<div class="dl ${withPh ? 'with-ph' : ''}">${rows.map((r) => `<div class="dl-row ${r.minor ? 'minor' : ''}" data-slice="${r.slice}">${r.photo ? miniAvatar(r.photo, r.color) : `<span class="dot" style="background:${r.color}"></span>`}<span class="nm">${esc(r.name)}${r.sub ? `<small>${r.sub}</small>` : ''}</span><span class="val">${fmt.int(r.value)}</span><span class="pct">${r.pct != null ? fmt.pctT(r.pct) : fmt.pct((r.value / (total || 1)) * 100)}</span></div>`).join('')}
      <div class="dl-total"><span>Total</span><span>${fmt.int(total)} ${unit}</span></div></div>`;
    box.querySelectorAll('.dl-row').forEach((row) => {
      const i = +row.dataset.slice;
      if (i < 0) return;
      row.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      row.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }

  /**
   * Áreas apiladas por día (como "Datos por Lead rep" de Team Sales), con el total del día encima.
   * Leyenda interactiva (pedido del usuario 13/11): clic en un líder lo oculta o lo muestra, como en las barras;
   * el total de arriba se recalcula solo con los visibles (serie "tot" invisible, fuera de la leyenda).
   */
  // sel: { nombre: false } para las series ocultas. sideLegend: la leyenda va en una tarjeta aparte (casillas a la derecha,
  // 17/11), así que la de la gráfica se oculta; ch._setSel(sel) muestra u oculta series y recalcula el total del día.
  function stackedArea(el, dates, series, { yName, sel = {}, sideLegend = false } = {}) {
    const c = C();
    const showTot = roomy(el, dates.length);
    const totals = (sel = {}) => dates.map((_, i) => series.reduce((t, s) => t + (sel[s.name] === false ? 0 : s.data[i] || 0), 0));
    const ch = mk(el, {
      ...base(c),
      legend: { ...legendTop(c), show: !sideLegend, data: series.map((s) => s.name), selected: { ...sel }, selectedMode: true, inactiveColor: c.hair },
      grid: { left: Y_SPACE, right: 28, top: sideLegend ? 24 : topFor(el), bottom: 30 }, // 28: la última fecha no se corta
      tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => { ps = ps.filter((p) => p.seriesId !== 'tot'); if (!ps.length) return ''; const idx = ps[0].dataIndex; let tot = 0; const rows = ps.map((p) => { tot += p.value || 0; return `<div class="r"><span><i style="background:${p.color}"></i>${esc(p.seriesName)}</span><b>${fmt.int(p.value)}</b></div>`; }).join(''); return `<div class="chart-tip"><div class="t">${xTip(dates[idx])}</div>${rows}<div class="r"><span>Total</span><b>${fmt.int(tot)}</b></div></div>`; } },
      xAxis: { type: 'category', boundaryGap: false, data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true } },
      yAxis: { type: 'value', ...yTitle(c, yName), splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [
        ...series.map((s) => ({
          name: s.name, type: 'line', stack: 'v', data: s.data, smooth: 0.25, smoothMonotone: 'x', symbol: 'circle', symbolSize: 7, showSymbol: false,
          lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color, borderColor: c.surface, borderWidth: 2 },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(s.color, 0.42) }, { offset: 1, color: alpha(s.color, 0.12) }]) }, emphasis: { focus: 'series' },
        })),
        { id: 'tot', name: 'Total', type: 'line', data: totals(sel), smooth: 0.25, smoothMonotone: 'x', z: 10, silent: true, tooltip: { show: false },
          lineStyle: { opacity: 0 }, symbol: 'circle', symbolSize: 7, showSymbol: showTot, itemStyle: { color: c.surface, borderColor: c.axis, borderWidth: 2 },
          label: { show: showTot, position: 'top', distance: 6, color: c.ink, fontSize: 11, fontWeight: 700, formatter: (p) => fmt.int(p.value) }, labelLayout: { hideOverlap: true } },
      ],
    });
    ch.on('legendselectchanged', (e) => ch.setOption({ series: [{ id: 'tot', data: totals(e.selected) }] }));
    ch._setSel = (s) => ch.setOption({ legend: { selected: Object.fromEntries(series.map((x) => [x.name, s[x.name] !== false])) }, series: [{ id: 'tot', data: totals(s) }] });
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

  /**
   * Casillas para mostrar u ocultar las series de una gráfica (mismo aspecto que la lista-filtro "WO Status").
   * No es un filtro de la página: solo cambia lo que se ve en esa gráfica. off = Set de las series ocultas;
   * regla del proyecto: siempre queda al menos una marcada.
   */
  // Pasó al módulo común js/series-picker.js (17/11: la misma tarjeta va junto a todas las áreas apiladas).
  function seriesPicker(box, opts) { window.SeriesPicker.attach(box, { ...opts, toast }); }

  /**
   * Nombres del eje X en HORIZONTAL (17/11, pedido del usuario: antes se inclinaban 32° en tarjetas angostas). Si un
   * nombre no cabe en el ancho de su columna, pasa a dos líneas; catBottom reserva el alto de esas líneas.
   */
  const catW = (el, cats) => Math.max(40, ((el.clientWidth || 600) - 64) / Math.max(cats.length, 1) - 6);
  const catLines = (el, cats) => Math.min(3, Math.max(1, ...cats.map((s) => Math.ceil((window.BarLabels ? BarLabels.textW(s, 11, 500) : s.length * 6.5) / catW(el, cats)))));
  const catLabels = (el, cats, c) => ({ color: c.muted, fontSize: 11, interval: 0, rotate: 0, margin: 10, lineHeight: 13, width: catW(el, cats), overflow: 'break' });
  const catBottom = (el, cats) => 18 + catLines(el, cats) * 13;

  /** Barras agrupadas por categoría (mismo lenguaje que Team Sales). */
  /**
   * "Ventas por cuenta / campaña": en Looker son columnas APILADAS (Clientes + Productos adicionales = Productos; su eje
   * llega a 350 con Allitech 238 + 92 = 330). Cada segmento lleva su número si cabe (si no, no se pone)
   * y el total va encima (BarLabels.stack, pedido del usuario 17/11).
   */
  function stackedBars(el, cats, defs, dim = null) {
    const c = C();
    const grad = (col) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.7) }]);
    const last = (i) => { for (let j = defs.length - 1; j >= 0; j--) if (defs[j].data[i]) return j; return -1; };
    const ch = mk(el, {
      ...base(c), animationDuration: 700, legend: { ...legendTop(c), data: defs.map((d) => d.name), inactiveColor: c.hair },
      grid: { left: 48, right: 16, top: topFor(el) + 22, bottom: catBottom(el, cats) },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(defs[0].color, 0.06) } }, formatter: (ps) => { const i = ps[0].dataIndex; return `<div class="chart-tip"><div class="t">${esc(cats[i])}</div>${defs.map((d) => `<div class="r"><span><i style="background:${d.color}"></i>${d.name}</span><b>${fmt.int(d.data[i])}</b></div>`).join('')}<div class="r"><span>Total</span><b>${fmt.int(defs.reduce((a, d) => a + (d.data[i] || 0), 0))}</b></div></div>`; } },
      xAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: catLabels(el, cats, c) },
      yAxis: { type: 'value', splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: defs.map((d, j) => ({
        id: 'b' + j, name: d.name, type: 'bar', stack: 'v', barMaxWidth: 44, barCategoryGap: '36%',
        data: d.data.map((v, i) => ({ value: v, itemStyle: { borderRadius: last(i) === j ? [7, 7, 2, 2] : [0, 0, j === 0 ? 2 : 0, j === 0 ? 2 : 0], opacity: dim && xDim(dim, cats[i]) ? 0.28 : 1 } })),
        itemStyle: { color: grad(d.color) }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(d.color, 0.4) } },
        label: { show: true, position: 'inside', color: inkOn(d.color), fontSize: 11, fontWeight: 700 },
      })).concat([{ id: 'tot', type: 'scatter', data: [], symbolSize: 0, silent: true, tooltip: { show: false }, label: { show: true, position: 'top', distance: 4 } }]),
    });
    if (window.BarLabels) BarLabels.stack(ch, { n: cats.length, font: 11, totalId: 'tot', totalColor: c.ink, segs: defs.map((d, j) => ({ id: 'b' + j, name: d.name, color: d.color, ink: inkOn(d.color), values: d.data, text: (i) => fmt.int(d.data[i]) })) });
    if (dim) pickByCategory(ch, dim, cats);
    return ch;
  }

  /**
   * Columnas apiladas al 100 % por cuenta (como "% Ventas por tipo de producto…" y "% Wo Status…" de Looker).
   * keys: series; rows: [[cuenta, v1, v2…]]; el % de cada segmento va dentro si cabe; el tooltip da cantidad y %.
   */
  function stacked100(el, keys, rows, colorOf, labelOf = (k) => k, dim = null) {
    const c = C();
    const tot = rows.map((r) => r.slice(1).reduce((a, b) => a + b, 0) || 1);
    const used = keys.filter((k, j) => rows.some((r) => r[j + 1] > 0));
    // Total (Cant. Productos) encima de cada columna; el % de un segmento que no cabe no se pone, queda en el tooltip
    // (BarLabels.stack, pedido del usuario 17/11: nada de pastillas por fuera).
    const pctOf = (r, i, j) => (r[j + 1] ? (r[j + 1] / tot[i]) * 100 : 0);
    const pctTxt = (v) => fmt.pctT(+v.toFixed(v % 1 ? 2 : 0)).replace(' %', '%');
    const ch = mk(el, {
      ...base(c), animationDuration: 700,
      legend: { ...legendTop(c), data: used.map(labelOf) },
      grid: { left: 48, right: 16, top: topFor(el) + 20, bottom: catBottom(el, rows.map((r) => r[0])) },
      tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(c.axis, 0.12) } }, formatter: (ps) => { const i = ps[0].dataIndex; const r = rows[i]; return `<div class="chart-tip"><div class="t">${esc(r[0])}</div>${keys.map((k, j) => (r[j + 1] ? `<div class="r"><span><i style="background:${colorOf(k)}"></i>${esc(labelOf(k))}</span><b>${fmt.int(r[j + 1])} · ${fmt.pctT((r[j + 1] / tot[i]) * 100)}</b></div>` : '')).join('')}<div class="r"><span>Total productos</span><b>${fmt.int(tot[i])}</b></div></div>`; } },
      xAxis: { type: 'category', data: rows.map((r) => r[0]), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: catLabels(el, rows.map((r) => r[0]), c) },
      yAxis: { type: 'value', max: 100, interval: 20, axisLabel: { color: c.muted, fontSize: 11, formatter: '{value}%' }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      // Mismo lenguaje que las barras de Team Sales: degradado vertical, punta redondeada [7,7,2,2] (solo en el segmento de
      // arriba de cada columna; la base con 2 px), ancho de barra similar, sombra del color al pasar el mouse y etiqueta en negrita.
      series: keys.map((k, j) => {
        const col = colorOf(k);
        const grad = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.72) }]);
        return {
          id: 's' + j, name: labelOf(k), type: 'bar', stack: 'p', barMaxWidth: 56, barCategoryGap: '34%', // 56 px: caben los % con 2 decimales (65,15%)
          data: rows.map((r, i) => {
            if (!r[j + 1]) return null;
            const live = keys.map((_, q) => q).filter((q) => r[q + 1] > 0);
            const top = live[live.length - 1] === j, bottom = live[0] === j;
            return { value: +((r[j + 1] / tot[i]) * 100).toFixed(2), itemStyle: { borderRadius: [top ? 7 : 0, top ? 7 : 0, bottom ? 2 : 0, bottom ? 2 : 0], opacity: dim && xDim(dim, r[0]) ? 0.28 : 1 } };
          }),
          itemStyle: { color: grad, borderColor: c.surface, borderWidth: 1 },
          label: { show: true, position: 'inside', color: inkOn(col), fontSize: 11, fontWeight: 700 },
          emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(col, 0.4) } },
        };
      }).concat([{ id: 'tot', type: 'scatter', data: [], symbolSize: 0, silent: true, tooltip: { show: false }, label: { show: true, position: 'top', distance: 4 } }]),
    });
    if (window.BarLabels) BarLabels.stack(ch, {
      n: rows.length, horizontal: false, font: 11, totalId: 'tot', totalColor: c.ink,
      segs: keys.map((k, j) => { const values = rows.map((r, i) => pctOf(r, i, j)); return { id: 's' + j, name: labelOf(k), color: colorOf(k), ink: inkOn(colorOf(k)), values, text: (i) => pctTxt(values[i]) }; }),
      totalPos: (i, vis) => vis.reduce((a, j) => a + pctOf(rows[i], i, j), 0),
      totalText: (i, vis) => fmt.int(vis.reduce((a, j) => a + (rows[i][j + 1] || 0), 0)),
    });
    if (dim) pickByCategory(ch, dim, rows.map((r) => r[0]));
    return ch;
  }

  /**
   * Clic en una columna (o en su nombre del eje) = filtrar la sección por esa categoría (17/11). Se usa en las gráficas
   * por cuenta; el nombre del eje queda clicable con triggerEvent.
   */
  function pickByCategory(ch, dim, cats) {
    ch.setOption({ xAxis: { triggerEvent: true } });
    ch.on('click', (p) => {
      const v = p.componentType === 'xAxis' ? p.value : p.componentType === 'series' && p.seriesType === 'bar' ? cats[p.dataIndex] : null;
      if (v != null) setX(dim, v);
    });
  }

  /** "Ordenes creadas por hora": mapa de calor Día de la semana × Hora, con totales por fila y columna. */
  function hourHeat(el, hora) {
    const c = C();
    const days = hora.days.map((d) => d[0].toUpperCase() + d.slice(1));
    const rowT = hora.m.map((r) => r.reduce((a, b) => a + b, 0));
    const colT = hora.hours.map((_, j) => hora.m.reduce((s, r) => s + r[j], 0));
    const total = rowT.reduce((a, b) => a + b, 0);
    const mx = Math.max(1, ...hora.m.flat());
    const xs = [...hora.hours.map(String), 'Total'], ys = [...days, 'Total'];
    const data = [], tot = [];
    // Escala de calor naranja (un solo tono); las celdas en 0 quedan neutras con "-", como en Looker.
    const heatOf = (v) => (v ? lerpHex(c.heat, (v - 1) / Math.max(1, mx - 1)) : c.hair2);
    hora.m.forEach((r, i) => r.forEach((v, j) => { const col = heatOf(v); data.push({ value: [j, i, v], itemStyle: { color: col }, label: { color: v ? inkOn(col) : c.muted } }); }));
    rowT.forEach((v, i) => tot.push([xs.length - 1, i, v]));
    colT.forEach((v, j) => tot.push([j, ys.length - 1, v]));
    tot.push([xs.length - 1, ys.length - 1, total]);
    return mk(el, {
      ...base(c),
      grid: { left: 92, right: 10, top: 34, bottom: 10 },
      tooltip: { ...tipBase(c), formatter: (p) => { const [x, y, v] = p.value; const isT = x === xs.length - 1 || y === ys.length - 1; return `<div class="chart-tip"><div class="t">${isT ? 'Total' : `${ys[y]} · ${xs[x]}:00`}</div><div class="r"><span>Cant. Ordenes</span><b>${fmt.int(v)}</b></div>${isT ? '' : `<div class="r"><span>Del total</span><b>${fmt.pct((v / (total || 1)) * 100)}</b></div>`}</div>`; } },
      xAxis: { type: 'category', data: xs, position: 'top', name: 'Hora', nameLocation: 'start', nameGap: 14, nameTextStyle: axTitle(c), splitArea: { show: false }, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.muted, fontSize: 11, fontWeight: 600 } },
      yAxis: { type: 'category', data: ys, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.ink2, fontSize: 12, fontWeight: 600 } },
      series: [
        { type: 'heatmap', data, itemStyle: { borderColor: c.surface, borderWidth: 3, borderRadius: 7 }, label: { show: true, fontSize: 11.5, fontWeight: 600, formatter: (p) => (p.value[2] ? p.value[2] : '-') }, emphasis: { itemStyle: { shadowBlur: 12, shadowColor: 'rgba(0,0,0,.25)' } } },
        { type: 'heatmap', data: tot, itemStyle: { color: c.hair2, borderColor: c.surface, borderWidth: 3, borderRadius: 7 }, label: { show: true, fontSize: 11.5, fontWeight: 800, color: c.ink }, emphasis: { disabled: true } },
      ],
    });
  }

  // ---------- Mapas de EE. UU. (corrige el error de Looker: solo Estados Unidos, por estado) ----------
  let usaReady = false;
  const ensureUSA = () => { if (!usaReady && window.USA_GEO) { echarts.registerMap('USA_FG', window.USA_GEO); usaReady = true; } return usaReady; };
  const STATE_NAME = Object.fromEntries((window.USA_GEO ? window.USA_GEO.features : []).map((f) => [f.properties.name, f.properties.full]));
  /**
   * "US State por Cant. Productos" con el mismo funcionamiento de Fastgem Leads (pedido del usuario 17/11, reemplaza las
   * "marcas" con animación): clic en un estado = filtro State de los mapas (el mismo del desplegable "State"). Los estados
   * elegidos quedan en su naranja y el resto en gris; la escala no cambia (se calcula con todos los estados).
   *   rows: todos los estados · picked: Set de estados elegidos (vacío = todos) · onPick(st)
   */
  function stateMap(el, rows, picked, onPick) {
    const c = C();
    if (!ensureUSA()) { el.outerHTML = emptyState('No se pudo cargar el mapa de Estados Unidos.'); return null; }
    const by = Object.fromEntries(rows.map((r) => [r[0], r]));
    const mx = Math.max(1, ...rows.map((r) => r[2]));
    const on = (st) => !picked.size || picked.has(st);
    const ch = mk(el, {
      ...base(c),
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => { const r = by[p.name]; const foot = r ? (picked.has(p.name) ? 'Clic para quitarlo del filtro' : picked.size ? 'Clic para sumarlo al filtro' : 'Clic para filtrar la tabla') : ''; return `<div class="chart-tip"><div class="t">${esc(STATE_NAME[p.name] || p.name)} (${esc(p.name)})</div>${r ? `<div class="r"><span>Cant. Productos</span><b>${fmt.int(r[2])}</b></div><div class="r"><span>Clientes</span><b>${fmt.int(r[1])}</b></div><div class="r"><span>% Productos</span><b>${fmt.pctT(r[3])}</b></div>` : '<div class="r"><span>Sin ventas en el período</span></div>'}${foot ? `<div class="tip-foot">${foot}</div>` : ''}</div>`; } },
      visualMap: { min: 0, max: mx, left: 8, bottom: 6, orient: 'horizontal', itemWidth: 12, itemHeight: 150, text: [fmt.int(mx), '0'], textGap: 8, textStyle: { color: c.muted, fontSize: 11 }, calculable: false, inRange: { color: c.heat }, outOfRange: { color: c.hair2 } },
      series: [{
        type: 'map', map: 'USA_FG', aspectScale: 1, roam: false, left: 6, right: 6, top: 8, bottom: 44, selectedMode: false,
        itemStyle: { areaColor: c.hair2, borderColor: c.surface, borderWidth: 1 },
        label: { show: true, fontSize: 9.5, color: c.muted, formatter: (p) => (by[p.name] && on(p.name) ? p.name : '') },
        emphasis: { label: { show: true, color: c.ink, fontWeight: 700 }, itemStyle: { areaColor: cv('--accent') } },
        data: Object.keys(STATE_NAME).map((st) => {
          const r = by[st];
          if (!r) return { name: st, value: null };
          // Fuera del filtro: gris, pero con su tooltip y se puede sumar con clic.
          if (!on(st)) return { name: st, value: null, itemStyle: { areaColor: c.axis }, label: { show: false } };
          return { name: st, value: r[2], label: { color: inkOn(lerpHex(c.heat, r[2] / mx)), fontWeight: picked.has(st) ? 800 : 400 }, itemStyle: picked.has(st) ? { borderColor: c.ink, borderWidth: 1.5 } : undefined };
        }),
      }],
    });
    ch.on('click', (p) => { if (by[p.name]) onPick(p.name); });
    return ch;
  }
  function cityMap(el, rows) {
    const c = C();
    if (!ensureUSA()) { el.outerHTML = emptyState('No se pudo cargar el mapa de Estados Unidos.'); return null; }
    const XY = window.USA_CITY_XY || {};
    // Solo ciudades con coordenada exacta (las mal escritas o desconocidas quedan en la tabla, no en el mapa).
    const pts = rows.map((r, i) => ({ r, i, xy: XY[r[0]] })).filter((p) => p.xy && p.xy.length === 2);
    const mx = Math.max(1, ...rows.map((r) => r[2]));
    const tot = pts.reduce((a, p) => a + p.r[2], 0) || 1;
    const col = cv('--heat-5'), colCl = cv('--heat-6');
    const xs = pts.map((p) => p.xy[0]), xMid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const citySize = (w) => 6 + Math.sqrt(w / mx) * 16;
    // El círculo del grupo crece con su total, pero nunca es más chico que su número.
    const clusterSize = (s) => Math.max(s >= 1000 ? 34 : s >= 100 ? 28 : 22, 20 + Math.sqrt(s / tot) * 30);
    const groupTip = (members) => {
      const rs = members.map((k) => pts[k].r).sort((a, b) => b[2] - a[2]);
      const sum = (i) => rs.reduce((a, r) => a + r[i], 0);
      const top = rs.slice(0, 4).map((r) => `<div class="r sub"><span>${esc(r[0])}</span><b>${fmt.int(r[2])}</b></div>`).join('');
      return `<div class="chart-tip"><div class="t">${fmt.int(rs.length)} ciudades cercanas</div><div class="r"><span>Cant. Productos</span><b>${fmt.int(sum(2))}</b></div><div class="r"><span>Clientes</span><b>${fmt.int(sum(1))}</b></div><div class="r"><span>% Productos</span><b>${fmt.pctT(sum(3))}</b></div><div class="tip-sep">Principales · Cant. Productos</div>${top}${rs.length > 4 ? `<div class="r sub muted"><span>y ${fmt.int(rs.length - 4)} más</span></div>` : ''}<div class="tip-foot">Clic para acercar</div></div>`;
    };
    const ch = mk(el, {
      ...base(c),
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => { if (p.seriesId === 'cl') return groupTip(p.data.members); if (p.seriesId !== 'ci') return ''; const r = pts[p.dataIndex].r; return `<div class="chart-tip"><div class="t">${esc(r[0])}</div><div class="r"><span>Cant. Productos</span><b>${fmt.int(r[2])}</b></div><div class="r"><span>Clientes</span><b>${fmt.int(r[1])}</b></div><div class="r"><span>% Productos</span><b>${fmt.pctT(r[3])}</b></div></div>`; } },
      geo: { map: 'USA_FG', aspectScale: 1, roam: 'scale', scaleLimit: { min: 1, max: 16 }, left: 6, right: 6, top: 8, bottom: 8, silent: true, itemStyle: { areaColor: c.hair2, borderColor: c.surface, borderWidth: 1 }, label: { show: false } },
      series: [{
        // Sólidos (pedido del usuario 13/11) y sin sombra: cada sombra era un filtro SVG por punto y daba lag (13/11).
        id: 'ci', type: 'scatter', coordinateSystem: 'geo', z: 3, animationDurationUpdate: 200,
        data: pts.map((p) => ({ name: p.r[0], value: [...p.xy, p.r[2]], select: { label: { position: p.xy[0] > xMid ? 'left' : 'right' } } })), // en la mitad este el nombre va a la izquierda, para que no se corte en el borde
        symbolSize: (v) => citySize(v[2]),
        itemStyle: { color: col, opacity: 1, borderColor: c.surface, borderWidth: 1.5 },
        emphasis: { scale: 1.35, itemStyle: { borderWidth: 2.5 } },
        // Selección fija: clic en el punto o en su fila lo deja marcado (en el color de acento, con su nombre).
        selectedMode: 'multiple',
        select: { itemStyle: { color: cv('--accent'), borderColor: c.surface, borderWidth: 2.5 }, label: { show: true, position: 'right', distance: 6, formatter: (p) => p.name, color: c.ink, fontSize: 11.5, fontWeight: 700, backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, borderRadius: 6, padding: [2, 6] } },
      }, {
        // Grupos de ciudades cercanas (los arma CityCluster según el zoom): número = suma de Cant. Productos.
        id: 'cl', type: 'scatter', coordinateSystem: 'geo', z: 2, data: [], animation: false, cursor: 'zoom-in', selectedMode: false,
        itemStyle: { color: colCl, opacity: 1, borderColor: c.surface, borderWidth: 2 },
        label: { show: true, position: 'inside', formatter: (p) => fmt.int(p.value[2]), color: inkOn(colCl), fontSize: 11, fontWeight: 800 },
        emphasis: { scale: 1.12, itemStyle: { borderWidth: 3 } },
      }],
    });
    ch._pts = pts;
    ch._cc = window.CityCluster ? CityCluster.attach(ch, el, { pts: pts.map((p) => ({ xy: p.xy, w: p.r[2] })), citySize, clusterSize }) : null;
    return ch;
  }

  // =====================================================================
  // Bloques HTML
  // =====================================================================
  const card = (ttl, sub, body, extraHead = '', cls = '', expandable = true) => `<div class="card ${cls}"><div class="card-h"><div><h3>${ttl}</h3>${sub ? `<p>${sub}</p>` : ''}</div><div class="card-tools">${extraHead}${expandable ? `<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(ttl)}">${ICON.expand}</button>` : ''}</div></div>${body}</div>`;
  const legend = (items) => `<div class="legend">${items.map(([n, col]) => `<span><i style="background:${col}"></i>${esc(n)}</span>`).join('')}</div>`;
  const emptyState = (msg = 'No hay datos para los filtros seleccionados.') => `<div class="empty"><div><b>Sin datos</b>${msg}<br>Prueba ampliando el rango de fechas o limpiando filtros.</div></div>`;
  const pctChip = (v) => { if (v == null) return '<span class="delta flat">—</span>'; const cls = Math.abs(v) < 0.05 ? 'flat' : v > 0 ? 'up' : 'down'; return `<span class="delta ${cls}">${v > 0.05 ? ICON.up : v < -0.05 ? ICON.down : ''}${NF[1].format(Math.abs(v))} %</span>`; };

  // ---------- Tarjetas de indicador (estilo "Analytics cards", con detalle al dejar el cursor 1 s) ----------
  let curVM = null;
  function sparkSVG(values, w = 104, hh = 42) {
    const pts = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return '';
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const P = pts.map(([x, y]) => [((x - x0) / (x1 - x0 || 1)) * (w - 6) + 3, hh - 5 - ((y - y0) / (y1 - y0 || 1)) * (hh - 12)]);
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`; }
    const last = P[P.length - 1], gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${hh}" class="k2-spark" role="img" aria-label="Tendencia diaria"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--k)" stop-opacity=".28"/><stop offset="1" stop-color="var(--k)" stop-opacity="0"/></linearGradient></defs><path class="area" d="${d} L${last[0].toFixed(1)},${hh} L${P[0][0].toFixed(1)},${hh} Z" fill="url(#${gid})"/><path class="line" d="${d}" fill="none" stroke-width="2.2" stroke-linecap="round"/><circle class="end" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2"/></svg>`;
  }
  const periodInfo = () => { const g = state.g, n = D.daysBetween(g.from, g.to) + 1; return { cur: { from: g.from, to: g.to, n }, prev: { from: D.addDays(g.from, -n), to: D.addDays(g.from, -1), n }, picked: g.days.size }; };
  const rangeTxt = (a, b) => `${fmt.date(a)} – ${fmt.date(b)}`;
  function kpiPop(key, o) {
    const m = MET[key], P = periodInfo();
    const hasPrev = o.prev != null;
    const d = hasPrev ? o.v - o.prev : 0;
    const cls = !hasPrev || !Math.round(d) ? 'flat' : d > 0 ? 'up' : 'down';
    const rel = hasPrev && o.prev ? (d / o.prev) * 100 : null;
    const mx = Math.max(o.v, o.prev || 0, 1e-9), w = (v) => Math.max(2, (v / mx) * 100).toFixed(1);
    const curDays = P.picked ? `${P.picked} ${P.picked === 1 ? 'día elegido' : 'días elegidos'} de ${P.cur.n}` : `${P.cur.n} días`;
    return `<div class="k2-pop" role="dialog" aria-label="Detalle de ${esc(m.label)}">
      <div class="k2p-h"><span class="k2p-ic">${ICON[m.icon]}</span><div><b>${esc(m.label)}</b>${m.orig !== m.label ? `<small>En Looker: ${esc(m.orig)}</small>` : ''}</div><button class="k2p-x" type="button" aria-label="Cerrar">×</button></div>
      <div class="k2p-cols">
        <div class="k2p-col cur"><span class="k2p-tag">Período actual</span><span class="k2p-range">${rangeTxt(P.cur.from, P.cur.to)}</span><span class="k2p-days">${P.cur.to.slice(0, 4)} · ${curDays}</span><b class="num">${fmt.int(o.v)}</b></div>
        <div class="k2p-col prev"><span class="k2p-tag">Período anterior</span><span class="k2p-range">${rangeTxt(P.prev.from, P.prev.to)}</span><span class="k2p-days">${P.prev.to.slice(0, 4)} · ${P.prev.n} días</span><b class="num">${hasPrev ? fmt.int(o.prev) : '—'}</b></div>
      </div>
      <div class="k2p-var ${cls}">${hasPrev ? `<span class="k2p-chip">${d > 0 ? ICON.up : d < 0 ? ICON.down : ''}${fdelta(key, d)}${rel != null ? ` <small>(${rel > 0 ? '+' : rel < 0 ? '−' : ''}${NF[1].format(Math.abs(rel))} %)</small>` : ''}</span><span>${!Math.round(d) ? 'Sin cambio frente al período anterior' : `${d > 0 ? 'Subió' : 'Bajó'} frente al período anterior · ${cls === 'up' ? 'favorable' : 'desfavorable'}`}</span>` : '<span>Looker no trae el período anterior de esta métrica.</span>'}</div>
      ${o.note ? `<p class="k2p-note">${esc(o.note)}</p>` : ''}
    </div>`;
  }
  const KCOLOR = (key, c = C()) => ({ productos: c.blue, clientes: c.aqua, adicionales: c.yellow, ordenes: c.violet, cuentas: c.yellow, campanas: c.violet }[key]);
  function kpi(key, o) {
    const m = MET[key], col = KCOLOR(key);
    const d = o.prev != null ? o.v - o.prev : null;
    const cls = d == null || !Math.round(d) ? 'flat' : d > 0 ? 'up' : 'down';
    const ser = o.series;
    const viz = ser && ser.filter((v) => v != null).length > 1 ? sparkSVG(ser) : '';
    const rel = d != null && o.prev ? (d / o.prev) * 100 : null;
    return `<div class="card kpi2" style="--k:${col};--k-ink:${inkOn(col)}" tabindex="0" aria-expanded="false" aria-label="${esc(m.label)}: deja el cursor 1 segundo o pulsa Enter para ver el detalle">
      <div class="k2-top"><span class="k2-ic">${ICON[m.icon]}</span>${kpiPop(key, o)}</div>
      <div class="k2-body"><div class="k2-main"><div class="k2-v num">${fmt.int(o.v)}</div><div class="k2-l">${m.label}</div></div>
        <div class="k2-side">${viz}${d != null ? `<span class="delta ${cls}">${d > 0 ? ICON.up : d < 0 ? ICON.down : ''}${rel != null ? NF[1].format(Math.abs(rel)) + ' %' : fdelta(key, d)}</span>` : '<span class="delta flat">sin comparación</span>'}</div></div></div>`;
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
  /**
   * cols: [{ t: título, k: índice, type: 'text'|'int'|'pct'|'delta'|'bar', heat?: color, cell?: (row) => html }]
   * Los totales (fila Total) van en el pie como en Looker.
   */
  function dataTable(cols, rows, { foot = null, rank = false, attr = () => '' } = {}) {
    const ext = {};
    cols.forEach((c) => { if (c.heat || c.type === 'bar') { const v = rows.map((r) => +r[c.k] || 0); ext[c.k] = [Math.min(...v, 0), Math.max(...v, 1e-9)]; } });
    const cellOf = (c, r) => {
      if (c.cell) return `<td class="${c.type === 'text' ? '' : 'r'}">${c.cell(r)}</td>`;
      const v = r[c.k];
      if (c.type === 'text') return `<td title="${esc(v)}">${esc(v)}</td>`;
      if (c.type === 'delta') return `<td class="r">${pctChip(v)}</td>`;
      if (c.type === 'bar') { const [, mx] = ext[c.k]; return `<td class="r"><div class="bar-cell"><span class="num">${fmt.pctT(v)}</span><span class="track"><span class="bar" style="width:${Math.max(2, (v / mx) * 100)}%;background:${c.color}"></span></span></div></td>`; }
      const txt = c.type === 'pct' ? fmt.pctT(v) : fmt.int(v);
      if (c.heat) { const [mn, mx] = ext[c.k]; const t = mx > mn ? (v - mn) / (mx - mn) : 0; return `<td class="r num h" style="background:${alpha(c.heat, 0.05 + t * 0.32)}">${txt}</td>`; }
      return `<td class="r num">${txt}</td>`;
    };
    return `<table class="tbl fg-tbl"><thead><tr>${rank ? '<th class="r">#</th>' : ''}${cols.map((c) => `<th class="${c.type === 'text' ? '' : 'r'}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr ${attr(r, i)}>${rank ? `<td class="r rk">${i + 1}.</td>` : ''}${cols.map((c) => cellOf(c, r)).join('')}</tr>`).join('')}</tbody>
      ${foot ? `<tfoot><tr>${rank ? '<td></td>' : ''}${foot.map((f, j) => `<td class="${j ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
  }
  const nameCell = (name, color, photo) => `<span class="nm-cell">${photo !== undefined ? miniAvatar(photo, color) : `<span class="sw-dot" style="background:${color}"></span>`}<span title="${esc(name)}">${esc(name)}</span></span>`;

  // ---------- Ranking de Rep: combinación del "Top vendedores" (medallas, silueta) y la tabla de Looker ----------
  const MEDAL_NAME = { 1: 'Oro', 2: 'Plata', 3: 'Bronce' };
  function repRanking(rows, total) {
    if (!rows.length) return emptyState();
    const mx = Math.max(...rows.map((r) => r[3]), 1e-9);
    const pos = (i) => (i <= 3 ? `<span class="tr-medal" title="${MEDAL_NAME[i]}">${i}</span>` : `<span class="tr-num">${i}°</span>`);
    const row = (r, k) => { const i = k + 1, ring = repColor(r[0]); return `<div ${xAttr('rep', r[0], repShort(r[0]), `tr-row ${i <= 3 ? 'top' + i : ''}`)}>
        <span class="tr-pos">${pos(i)}</span>${miniAvatar(window.getUserThumbPhoto ? window.getUserThumbPhoto(r[0]) : null, ring)}
        <span class="tr-nm"><b>${esc(repShort(r[0]))}</b><small>${esc(leadShort(repLead(r[0]) || '—'))}</small></span>
        <span class="tr-m rk-m"><span><b>${fmt.int(r[1])}</b></span><span><b>${fmt.int(r[2])}</b></span><span class="rk-pct"><i><em style="width:${Math.max(3, (r[3] / mx) * 100)}%;background:${ring}"></em></i><b>${fmt.pctT(r[3])}</b></span></span></div>`; };
    return `<div class="tr-wrap stack rk"><div class="tr-head with-av"><span>#</span><span></span><span>Rep</span><span class="tr-hm rk-m"><span>Clientes</span><span>Productos</span><span>% Productos</span></span></div>
      <div class="tr-list with-av no-score" style="--visible:9">${rows.map(row).join('')}</div>
      <div class="rk-foot"><span>Total · ${rows.length} vendedores</span><span><b>${fmt.int(total.clientes)}</b> clientes · <b>${fmt.int(total.productos)}</b> productos</span></div></div>`;
  }

  // =====================================================================
  // Vistas
  // =====================================================================
  const view = {};
  const totFoot = (vm) => ['Total', fmt.int(vm.totals.clientes), fmt.int(vm.totals.productos), '100 %'];

  // Subpestaña "Productos": lo que antes eran Productos, Equipo y Mapa, uno debajo del otro (17/11).
  view.productos = (vm, root) => {
    root.innerHTML = '<div class="fg-blk" id="blk-prod"></div><div class="fg-blk" id="blk-eq"></div><div class="fg-blk" id="blk-map"></div>';
    view.ventas(vm, $('#blk-prod'));
    view.equipo(vm, $('#blk-eq'));
    view.mapa(vm, $('#blk-map'));
  };

  view.ventas = (vm, root) => {
    const c = C();
    const t = vm.totals;
    const dly = vm.daily;
    // Clic en los gráficos = filtro de la sección (17/11). Se avisa en el subtítulo de cada gráfico que lo permite.
    const CLIC = ' · clic para filtrar la sección';
    root.innerHTML = `
      <div class="grid g-4">
        ${kpi('productos', { v: t.productos, prev: t.prevProductos, series: dly.productos })}
        ${kpi('clientes', { v: t.clientes, prev: t.prevClientes, series: dly.clientes })}
        ${kpi('cuentas', { v: t.cuentasAct, prev: t.prevCuentasAct, series: dly.cuentas, note: 'Cuentas con al menos un producto vendido en el período. No está en Looker: se cuenta del detalle por orden.' })}
        ${kpi('campanas', { v: t.campanasAct, prev: t.prevCampanasAct, series: dly.campanas, note: 'Campañas (Campaign) con al menos un producto vendido en el período. No está en Looker: se cuenta del detalle por orden.' })}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('Ventas', '<span id="area-sub"></span>', '<div class="chart" id="f-area" style="height:370px"></div>', '<span id="sw-area"></span><span data-rseg></span>')}
        ${card('Lead Rep', 'Marca o desmarca para verlo en Ventas', '<div class="side-filter" id="sf-area"></div>', '', 'side-card', false)}
      </div>
      <div class="grid g-2x">
        ${card('Cuenta', 'Cant. Productos por cuenta · pasa el mouse por la lista para resaltar' + CLIC, '<div class="donut-row"><div class="chart" id="f-d-cta" style="height:240px"></div><div id="l-cta"></div></div>', '', 'cq')}
        ${card('Ventas por cuenta / campaña', 'Clientes y Productos adicionales por cuenta' + CLIC, '<div class="chart fill" id="f-cta-bars"></div>', '', 'fill-card')}
      </div>
      ${card('% Ventas por tipo de producto por cuenta / campaña', 'Participación de cada tipo de producto en los productos de cada cuenta' + CLIC, '<div class="chart" id="f-tipo-cta" style="height:360px"></div>')}
      <div class="grid g-2 fg-stretch">
        ${card('Tipo de producto', 'Cant. Productos por tipo · % Δ frente al período anterior' + CLIC, '<div class="donut-row"><div class="chart" id="f-d-tipo" style="height:240px"></div><div id="l-tipo"></div></div>', '', 'cq')}
        ${card('WO Status', 'Cant. Productos por estado de la orden' + CLIC, '<div class="donut-row"><div class="chart" id="f-d-st" style="height:240px"></div><div id="l-st"></div></div>', '', 'cq')}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('% Wo Status por cuenta / campaña', 'Participación de cada WO Status en los productos de cada cuenta' + CLIC, '<div class="chart" id="f-st-cta" style="height:360px"></div>')}
        ${card('WO Status', 'Filtra los estados · marca, desmarca o usa “Solamente”', '<div class="side-filter" id="sf-st"></div>', '', 'side-card', false)}
      </div>
      <div class="grid g-2">
        ${card('Provider', 'Clic en una fila para filtrar la sección', `<div class="tbl-wrap" style="max-height:440px" id="t-prov"></div>`)}
        ${card('Package', 'Clic en una fila para filtrar la sección', `<div class="tbl-wrap" style="max-height:440px" id="t-pkg"></div>`)}
      </div>`;

    // Ventas (área por Lead Rep). 17/11, pedido del usuario: Productos | Clientes es un interruptor (antes eran dos
    // datos fijos) y los Lead Rep se marcan o desmarcan en la tarjeta de la derecha (antes era la leyenda de arriba).
    {
      const V = state.ventas;
      const colorOf = (l) => (l === 'Otros' ? c.axis : leadColor(l, c));
      const leads = Object.keys(vm.area.series).filter((k) => vm.area.series[k].some((v) => v) || (vm.area.clientes[k] || []).some((v) => v));
      if (leads.length && leads.every((l) => V.off.has(leadShort(l)))) V.off.clear(); // nunca todo desmarcado
      let ch = null;
      const draw = () => {
        const cli = V.metric === 'clientes';
        const src = cli ? vm.area.clientes : vm.area.series;
        $('#area-sub').textContent = `${cli ? 'Clientes' : 'Cant. Productos'} por día (WO Sale Date) · áreas apiladas por Lead Rep`;
        const el = $('#f-area');
        if (!leads.length) { el.innerHTML = emptyState(); return; }
        if (ch) { charts = charts.filter((x) => x !== ch); ch.dispose(); }
        const B = window.Gran ? Gran.bucket(vm.area.dates, src, state.gran) : { dates: vm.area.dates, ...src }; // según la Vista
        const ser = leads.map((l) => ({ name: leadShort(l), data: B[l], color: colorOf(l) }));
        const sel = Object.fromEntries([...V.off].map((n) => [n, false]));
        ch = stackedArea(el, B.dates, ser, { yName: cli ? 'Clientes' : 'Cant. Productos', sel, sideLegend: true });
        seriesPicker($('#sf-area'), { chart: el,
          label: 'Lead Rep', col: cli ? 'Clientes' : 'Cant. Productos', off: V.off,
          items: leads.map((l) => ({ v: leadShort(l), t: leadShort(l), n: src[l].reduce((a, b) => a + (b || 0), 0), sw: colorOf(l) })),
          onChange: () => ch && ch._setSel(Object.fromEntries([...V.off].map((n) => [n, false]))),
        });
      };
      $('#sw-area').replaceWith(metricSwitch(V.metric, [
        { v: 'productos', t: 'Productos', n: fmt.int(t.productos) },
        { v: 'clientes', t: 'Clientes', n: fmt.int(t.clientes) },
      ], (v) => { V.metric = v; draw(); }, 'Ver Ventas por'));
      draw();
    }

    // Cuenta: torta (top 4 + "Otras cuentas") + lista con todas las cuentas
    {
      const rows = vm.cuenta, tc = vm.T('cuenta');
      const slices = [];
      CUENTA_TOP.forEach((name) => { const r = rows.find((x) => x[0] === name); if (r && r[2] > 0) slices.push({ name, key: name, value: r[2], color: cuentaColor(name, c) }); });
      const other = rows.filter((r) => !CUENTA_TOP.includes(r[0])).reduce((s, r) => s + r[2], 0);
      if (other > 0) slices.push({ name: 'Otras cuentas', value: other, color: c.axis }); // agrupa varias: no filtra (las cuentas de la tabla sí)
      if (!slices.length) $('#f-d-cta').outerHTML = emptyState();
      else {
        const ch = donut($('#f-d-cta'), slices, { value: fmt.int(tc.productos), label: 'productos', metric: 'Cant. Productos', dim: 'cuenta' });
        // Tabla de Looker: Cuenta · Clientes · Productos · % Productos (y Total)
        donutTable($('#l-cta'), ch, {
          dim: 'cuenta',
          cols: [{ t: 'Cuenta' }, { t: 'Clientes', cell: (r) => fmt.int(r[1]) }, { t: 'Productos', cell: (r) => fmt.int(r[2]) }, { t: '% Productos', cell: (r) => fmt.pctT(r[3]) }],
          rows: rows.map((r) => ({ name: r[0], key: r[0], r, color: cuentaColor(r[0], c), minor: !CUENTA_TOP.includes(r[0]), slice: slices.findIndex((s) => s.name === (CUENTA_TOP.includes(r[0]) ? r[0] : 'Otras cuentas')) })),
          foot: ['Total', fmt.int(tc.clientes), fmt.int(tc.productos), '100 %'],
        });
      }
      if (rows.length) stackedBars($('#f-cta-bars'), rows.map((r) => r[0]), [
        { name: 'Clientes', data: rows.map((r) => r[1]), color: c.yellow },
        { name: 'Productos adicionales', data: rows.map((r) => r[4]), color: c.orange },
      ], 'cuenta'); else $('#f-cta-bars').outerHTML = emptyState();
    }

    // % por tipo y por WO Status por cuenta (clic en una columna = filtrar por esa cuenta)
    vm.tipoCuenta.rows.length ? stacked100($('#f-tipo-cta'), vm.tipoCuenta.keys, vm.tipoCuenta.rows, (k) => tipoColor(k, c), undefined, 'cuenta') : ($('#f-tipo-cta').outerHTML = emptyState());
    vm.statusCuenta.rows.length ? stacked100($('#f-st-cta'), vm.statusCuenta.keys, vm.statusCuenta.rows, (k) => statusColor(k, c), statusLabel, 'cuenta') : ($('#f-st-cta').outerHTML = emptyState());

    // Tipo de producto y WO Status: torta + tabla con las columnas exactas de Looker
    const donutFor = (dim, rows, el, legendEl, colorOf, labelOf, cols, foot) => {
      const live = rows.filter((r) => r[2] > 0);
      if (!live.length) { el.outerHTML = emptyState(); return; }
      const ch = donut(el, live.map((r) => ({ name: labelOf(r[0]), key: r[0], value: r[2], color: colorOf(r[0]) })), { value: fmt.int(vm.T(dim).productos), label: 'productos', metric: 'Cant. Productos', dim });
      donutTable(legendEl, ch, { dim, cols, foot, rows: rows.map((r) => ({ name: labelOf(r[0]), key: r[0], r, color: colorOf(r[0]), slice: live.indexOf(r) })) });
    };
    const cliCol = { t: 'Clientes', cell: (r) => fmt.int(r[1]) }, prodCol = { t: 'Productos', cell: (r) => fmt.int(r[2]) };
    const tt = vm.T('tipo'), ts = vm.T('status');
    donutFor('tipo', vm.tipo, $('#f-d-tipo'), $('#l-tipo'), (k) => tipoColor(k, c), (k) => k,
      [{ t: 'Tipo de producto' }, cliCol, prodCol, { t: '% Δ', cell: (r) => pctChip(r[3]) }, { t: '% Productos', cell: (r) => fmt.pctT(r[4]) }],
      ['Total', fmt.int(tt.clientes), fmt.int(tt.productos), pctChip(tt.dProductos), '100 %']);
    donutFor('status', vm.status, $('#f-d-st'), $('#l-st'), (k) => statusColor(k, c), statusLabel,
      [{ t: 'WO Status' }, cliCol, prodCol, { t: '% Productos', cell: (r) => fmt.pctT(r[3]) }],
      ['Total', fmt.int(ts.clientes), fmt.int(ts.productos), '100 %']);

    // Provider y Package (tablas de Looker); clic en una fila = filtrar
    const pcols = (first) => [{ t: first, k: 0, type: 'text' }, { t: 'Clientes', k: 1, type: 'int', heat: c.heatTint }, { t: 'Productos', k: 2, type: 'int', heat: c.heatTint }, { t: '% Productos', k: 3, type: 'bar', color: c.heatTint }];
    const tfoot = (dim) => { const x = vm.T(dim); return ['Total', fmt.int(x.clientes), fmt.int(x.productos), '100 %']; };
    $('#t-prov').innerHTML = vm.provider.length ? dataTable(pcols('Provider'), vm.provider, { foot: tfoot('provider'), attr: (r) => xAttr('provider', r[0]) }) : emptyState();
    $('#t-pkg').innerHTML = vm.package.length ? dataTable(pcols('Package'), vm.package, { foot: tfoot('pkg'), attr: (r) => xAttr('pkg', r[0]) }) : emptyState();

    // Lista-filtro al costado (como el control de Looker): sus cantidades no cambian con su propio filtro.
    // La de "WO Sale Date" junto a Ventas se quitó (13/11, pedido del usuario): los días se eligen en la píldora Fecha.
    const f = filters();
    const stCounts = M.view({ ...f, statuses: new Set() }).status;
    const sts = M.STATUS.map((s) => ({ v: s, t: statusLabel(s), n: (stCounts.find((r) => r[0] === s) || [0, 0, 0])[2], sw: statusColor(s, c) })).sort((a, b) => b.n - a.n);
    sideFilter($('#sf-st'), { label: 'WO Status', items: sts, selected: state.f.statuses });
  };

  /**
   * Lista-filtro al costado de una gráfica (como el control de Looker: casilla, cantidad y "Solamente").
   * selected: Set compartido con la píldora de la barra (vacío = todos). Regla del proyecto: nunca todo desmarcado.
   */
  function sideFilter(box, { label, items, selected }) {
    // "Desmarcar todo" (17/11, pedido del usuario): como en Looker, con nada marcado no se filtra (se ve todo) y el
    // siguiente clic deja marcada solo esa opción. selected._none marca ese estado (el Set vacío también es "todos").
    const none = () => !!selected._none && selected.size === 0;
    const all = () => selected.size === 0 && !none();
    const isOn = (v) => !none() && (selected.size === 0 || selected.has(v));
    const apply = () => { renderFilters(); renderTab(); };
    box.innerHTML = `<div class="dd-search sf-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
      <div class="sf-head dd-opt ${all() ? 'on' : ''}" role="checkbox" aria-checked="${all()}" tabindex="0"><span class="box"></span><span>Todos</span><span class="sf-col">Cant. Productos</span></div>
      <div class="sf-list" role="listbox" aria-label="${esc(label)}"></div>`;
    const list = box.querySelector('.sf-list');
    const draw = (q = '') => {
      list.innerHTML = '';
      items.filter((o) => o.t.toLowerCase().includes(q.toLowerCase())).forEach((o) => {
        const row = h(`<div class="dd-opt sf-row ${isOn(o.v) ? 'on' : ''}" role="option" aria-selected="${isOn(o.v)}" tabindex="0"><span class="box"></span>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}<span class="sf-t">${esc(o.t)}</span><span class="sf-n num">${fmt.int(o.n)}</span><button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button></div>`);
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

  view.equipo = (vm, root) => {
    const c = C();
    const t = vm.totals;
    root.innerHTML = `
      <div class="grid g-2">
        ${card('Rep', 'Ranking por Cant. Productos · medallas para los 3 primeros · aro del color de su Lead Rep · clic para filtrar la sección', `<div class="top-pane rk-pane" id="e-rank"></div>`)}
        ${card('Tipo de producto por Rep', 'Cant. Productos de cada Rep por tipo · intensidad = valor dentro de la columna · clic en un Rep para filtrar', `${legend(M.TIPOS.map((k) => [k, tipoColor(k, c)]))}<div class="tbl-wrap" style="max-height:592px;margin-top:8px" id="e-rt"></div>`)}
      </div>
      ${card('Lead Rep', 'Clientes, Productos y % Productos con su % Δ frente al período anterior · clic para filtrar la sección', '<div class="tbl-wrap" style="max-height:none" id="e-lead"></div>')}`;

    $('#e-rank').innerHTML = repRanking(vm.rep, vm.T('rep'));

    // Rep × Tipo de producto (pivote de Looker) como tabla de calor por columna
    $('#e-rt').innerHTML = vm.repTipo.length ? dataTable([
      { t: 'Rep', k: 0, type: 'text', cell: (r) => nameCell(r[0], repColor(r[0], c)) },
      ...M.TIPOS.map((k, j) => ({ t: k, k: j + 1, type: 'int', heat: tipoColor(k, c) })),
      { t: 'Total', k: 5, type: 'int' },
    ], vm.repTipo, { attr: (r) => xAttr('rep', r[0]), foot: ['Total', ...M.TIPOS.map((_, j) => fmt.int(vm.repTipo.reduce((s, r) => s + r[j + 1], 0))), fmt.int(vm.repTipo.reduce((s, r) => s + r[5], 0))] }) : emptyState();

    // Lead Rep con % Δ
    const tl = vm.T('lead');
    $('#e-lead').innerHTML = vm.lead.length ? dataTable([
      { t: 'Lead Rep', k: 0, type: 'text', cell: (r) => nameCell(r[0], leadColor(r[0], c), leadPhoto(r[0])) },
      { t: 'Clientes', k: 1, type: 'int', heat: c.heatTint }, { t: '% Δ', k: 2, type: 'delta' },
      { t: 'Productos', k: 3, type: 'int', heat: c.heatTint }, { t: '% Δ', k: 4, type: 'delta' },
      { t: '% Productos', k: 5, type: 'bar', color: c.heatTint }, { t: '% Δ', k: 6, type: 'delta' },
    ], vm.lead, { attr: (r) => xAttr('lead', r[0], leadShort(r[0])), foot: ['Total', fmt.int(tl.clientes), pctChip(tl.dClientes), fmt.int(tl.productos), pctChip(tl.dProductos), '100 %', pctChip(tl.dProductos == null ? null : 0)] }) : emptyState();
  };

  // Subpestaña "Cant. Ordenes" (17/11, antes era el final de Equipo): las 4 tablas de órdenes de Looker.
  view.ordenes = (vm, root) => {
    const c = C();
    root.innerHTML = `
      <div class="sec-h"><div><h2>Cant. Ordenes</h2><p>Órdenes del período por Cuenta, Campaign, Lead Rep y Rep · total ${fmt.int(vm.ordenes.total)} · clic en una fila para filtrar la sección</p></div></div>
      <div class="grid g-2 ord-grid">
        ${card('Cuenta', '', '<div class="tbl-wrap" id="o-cta"></div>')}
        ${card('Campaign', '', '<div class="tbl-wrap" id="o-cmp"></div>')}
        ${card('Lead Rep', '', '<div class="tbl-wrap" id="o-lead"></div>')}
        ${card('Rep', '', '<div class="tbl-wrap" id="o-rep"></div>')}
      </div>
      ${card('Ordenes creadas por hora', 'Día de la semana × Hora (WO Created Date) · intensidad del color = cantidad de órdenes', '<div class="chart" id="f-hora" style="height:330px"></div>')}`;

    const ocols = (first, colorOf) => [{ t: first, k: 0, type: 'text', cell: colorOf ? (r) => nameCell(r[0], colorOf(r[0])) : null }, { t: 'Cant. Ordenes', k: 1, type: 'int', heat: c.heatTint }, { t: 'Porc. Ordenes', k: 2, type: 'bar', color: c.heatTint }];
    // Cada tabla filtra por su dimensión; la tabla de lo elegido sigue completa (con su propio total), como en Looker.
    const ot = (id, dim, first, rows, colorOf) => ($(id).innerHTML = rows.length ? dataTable(ocols(first, colorOf), rows, { foot: ['Total', fmt.int(vm.ordTotal(dim)), '100 %'], attr: (r) => xAttr(dim, r[0]) }) : emptyState());
    ot('#o-cta', 'cuenta', 'Cuenta', vm.ordenes.cuenta, (n) => cuentaColor(n, c));
    ot('#o-cmp', 'campaign', 'Campaign', vm.ordenes.campaign);
    ot('#o-lead', 'lead', 'Lead Rep', vm.ordenes.lead, (n) => leadColor(n, c));
    ot('#o-rep', 'rep', 'Rep', vm.ordenes.rep, (n) => repColor(n, c));

    // "Ordenes creadas por hora": movido aquí desde la sección Productos (23/11, pedido del usuario)
    hourHeat($('#f-hora'), vm.hora);
  };

  /**
   * Une un mapa con su tabla (pedido del usuario 13/11): pasar el mouse por una fila la ubica en el mapa; un clic en la fila
   * o en el mapa la deja marcada (varias a la vez) hasta otro clic o "Quitar marcas". Las marcas se guardan por nombre en
   * `pins` y sobreviven a los cambios de filtro.
   *   rows: [{ tr, name, k }] con k = dataIndex en la serie del mapa (null si no está en el mapa).
   */
  const mapPins = { st: new Set(), ci: new Set() };
  function linkMapTable(ch, rows, pins, clearBtn) {
    const byName = new Map(rows.map((r) => [r.name, r]));
    const nameOf = new Map(); rows.forEach((r) => { if (r.k != null) nameOf.set(r.k, [...(nameOf.get(r.k) || []), r.name]); }); // un punto puede reunir varias filas
    const sync = () => {
      rows.forEach((r) => { r.tr.classList.toggle('pinned', pins.has(r.name)); r.tr.setAttribute('aria-pressed', pins.has(r.name)); });
      const n = rows.filter((r) => pins.has(r.name)).length;
      clearBtn.hidden = !n; clearBtn.textContent = `Quitar marcas (${n})`;
    };
    const centerRow = (tr) => { const wrap = tr.closest('.tbl-wrap'); if (wrap) wrap.scrollTo({ top: tr.offsetTop - wrap.clientHeight / 2, behavior: 'smooth' }); };
    rows.forEach((r) => {
      r.tr.tabIndex = 0;
      const toggle = () => {
        if (r.k == null) { toast('Esta ciudad no tiene ubicación exacta en el mapa.'); return; }
        ch.dispatchAction({ type: pins.has(r.name) ? 'unselect' : 'select', seriesIndex: 0, dataIndex: r.k });
      };
      r.tr.addEventListener('click', toggle);
      r.tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      if (r.k == null) return;
      // Si la ciudad está dentro de un grupo del mapa, se resalta el grupo y el tooltip muestra la ciudad.
      r.tr.addEventListener('mouseenter', () => { const g = ch._cc && ch._cc.clusterOf(r.k); if (g != null) ch.dispatchAction({ type: 'highlight', seriesId: 'cl', dataIndex: g }); ch.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: r.k }); ch.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: r.k }); });
      r.tr.addEventListener('mouseleave', () => { if (ch._cc) ch.dispatchAction({ type: 'downplay', seriesId: 'cl' }); ch.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: r.k }); ch.dispatchAction({ type: 'hideTip' }); });
    });
    // Toda selección (clic en el mapa, en la fila o "Quitar marcas") pasa por aquí: el mapa manda y la tabla lo refleja.
    ch.on('selectchanged', (e) => {
      const sel = new Set(((e.selected || []).find((s) => s.seriesIndex === 0) || { dataIndex: [] }).dataIndex.flatMap((k) => nameOf.get(k) || []));
      const added = [...sel].filter((n) => !pins.has(n));
      rows.forEach((r) => { if (r.k != null) (sel.has(r.name) ? pins.add(r.name) : pins.delete(r.name)); });
      sync();
      if (e.isFromClick && added.length) centerRow(byName.get(added[0]).tr); // clic en el mapa: muestra su fila
    });
    clearBtn.addEventListener('click', () => { const ks = [...new Set(rows.filter((r) => r.k != null && pins.has(r.name)).map((r) => r.k))]; if (ks.length) ch.dispatchAction({ type: 'unselect', seriesIndex: 0, dataIndex: ks }); });
    // Marcas que ya existían (p. ej. antes de cambiar un filtro)
    const keep = [...new Set(rows.filter((r) => r.k != null && pins.has(r.name)).map((r) => r.k))];
    if (keep.length) ch.dispatchAction({ type: 'select', seriesIndex: 0, dataIndex: keep });
    sync();
  }

  // Mapas (17/11, pedido del usuario): filtros "State" y "City" sobre los mapas, como en Fastgem Leads. Solo filtran este
  // bloque (los mapas y sus tablas); no cambian los datos ni el resto de la pestaña. "Limpiar filtros" también los quita.
  const stOfCity = (name) => { const m = /,\s*([A-Z]{2})\s*$/.exec(name || ''); return m ? m[1] : null; };
  view.mapa = (vm, root) => {
    const c = C();
    const f = state.f;
    const XY = window.USA_CITY_XY || {};
    const applyF = () => { renderTab(); };
    // Ciudades que entran con el filtro State (y City); estados que entran con el filtro State.
    const stOn = (st) => !f.states.size || f.states.has(st);
    const cities = vm.cities.filter((r) => (!f.states.size || f.states.has(stOfCity(r[0]))) && (!f.cities.size || f.cities.has(r[0])));
    const states = vm.states.filter((r) => stOn(r[0]));
    const noXY = cities.filter((r) => !(XY[r[0]] && XY[r[0]].length === 2)).length;
    const clearBtn = (id) => `<button class="btn pill map-clear" type="button" id="${id}" hidden>Quitar marcas</button>`;
    root.innerHTML = `
      ${card('US State por Cant. Productos', 'Solo Estados Unidos, por estado (Looker pintaba las siglas como países) · clic en un estado del mapa para filtrar (es el filtro State; clic de nuevo para quitarlo) · pasa el mouse por la tabla para ubicar el estado y haz clic en una fila para filtrar', `<div class="g-map"><div class="chart" id="m-st" style="height:470px"></div><div class="loc-col"><div class="map-f" id="map-f-st"><button class="btn pill map-clear" type="button" id="clr-f" ${f.states.size || f.cities.size ? '' : 'hidden'}>Quitar filtro</button></div><div class="tbl-wrap map-tbl" id="t-st"></div></div></div>`)}
      ${card('Ciudad por Cant. Productos', `Cada punto es una ciudad (tamaño = Cant. Productos) · los círculos con número juntan ciudades cercanas · clic en un grupo, + / − o Ctrl + rueda para acercar · clic en una ciudad o en su fila para marcarla${noXY ? ` · ${noXY} ${noXY === 1 ? 'ciudad' : 'ciudades'} sin ubicación exacta (mal escritas en Fastgem) solo en la tabla` : ''}`, `<div class="g-map"><div class="map-stage"><div class="chart" id="m-ci" style="height:470px"></div></div><div class="loc-col"><div class="map-f" id="map-f-ci"></div><div class="tbl-wrap map-tbl" id="t-ci"></div></div></div>`, clearBtn('clr-ci'))}`;

    // Controles State y City encima de su tabla, dentro de la tarjeta (como en Leads, pedido del usuario 17/11); City lista las
    // ciudades de los estados elegidos.
    const clr = $('#clr-f');
    $('#map-f-st').insertBefore(multiSelect({ label: 'State', allLabel: 'Todos', selected: f.states, onChange: () => { f.cities.clear(); applyF(); }, options: vm.states.map((r) => ({ v: r[0], t: `${r[0]} · ${STATE_NAME[r[0]] || r[0]}` })) }), clr);
    $('#map-f-ci').appendChild(multiSelect({ label: 'City', allLabel: 'Todas', selected: f.cities, onChange: applyF, options: vm.cities.filter((r) => !f.states.size || f.states.has(stOfCity(r[0]))).map((r) => ({ v: r[0], t: r[0] })) }));
    clr.addEventListener('click', () => { f.states.clear(); f.cities.clear(); applyF(); });

    const mcols = (first) => [{ t: first, k: 0, type: 'text' }, { t: 'Clientes', k: 1, type: 'int', heat: c.heatTint }, { t: 'Productos', k: 2, type: 'int', heat: c.heatTint }, { t: '% Productos', k: 3, type: 'bar', color: c.heatTint }];
    // Total de las filas que se ven (con filtro, solo las elegidas; sin filtro, igual que antes)
    const footOf = (rows) => ['Total', fmt.int(rows.reduce((a, r) => a + r[1], 0)), fmt.int(rows.reduce((a, r) => a + r[2], 0)), fmt.pctT(+rows.reduce((a, r) => a + r[3], 0).toFixed(2))];
    const filtered = f.states.size || f.cities.size;
    if (!vm.states.length) { $('#m-st').outerHTML = emptyState(); $('#t-st').innerHTML = ''; }
    else {
      // Mapa: todos los estados (para poder sumar o quitar con clic y para que la escala no cambie).
      // Clic en un estado del mapa o en su fila de la tabla = filtro State (clic de nuevo para quitarlo).
      const pickSt = (st) => {
        if (f.states.has(st)) f.states.delete(st); else f.states.add(st);
        if (f.states.size === vm.states.length) f.states.clear();
        f.cities.clear();
        applyF();
      };
      const ch = stateMap($('#m-st'), vm.states, f.states, pickSt);
      $('#t-st').innerHTML = states.length ? dataTable([{ t: 'US State', k: 0, type: 'text', cell: (r) => `<span title="${esc(STATE_NAME[r[0]] || r[0])}"><b>${esc(r[0])}</b> <small class="muted">${esc(STATE_NAME[r[0]] || '')}</small></span>` }, ...mcols('').slice(1)], states, { rank: true, foot: filtered ? footOf(states) : totFoot(vm), attr: (r) => `data-st="${esc(r[0])}"` }) : emptyState();
      // Pasar el mouse por una fila ubica su estado en el mapa (como en Leads).
      if (ch) {
        const idx = new Map(Object.keys(STATE_NAME).map((st, i) => [st, i]));
        $('#t-st').querySelectorAll('tr[data-st]').forEach((tr) => {
          tr.tabIndex = 0; tr.title = f.states.has(tr.dataset.st) ? 'Clic para quitarlo del filtro' : 'Clic para filtrar por este estado';
          if (f.states.has(tr.dataset.st)) tr.classList.add('pinned');
          tr.addEventListener('click', () => pickSt(tr.dataset.st));
          tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSt(tr.dataset.st); } });
          const k = idx.get(tr.dataset.st); if (k == null) return;
          tr.addEventListener('mouseenter', () => { ch.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: k }); ch.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: k }); });
          tr.addEventListener('mouseleave', () => { ch.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: k }); ch.dispatchAction({ type: 'hideTip' }); });
        });
      }
    }
    if (!cities.length) { $('#m-ci').outerHTML = emptyState(); $('#t-ci').innerHTML = ''; }
    else {
      const ch = cityMap($('#m-ci'), cities);
      $('#t-ci').innerHTML = dataTable(mcols('Ubicación ciudad'), cities, { rank: true, foot: filtered ? footOf(cities) : totFoot(vm), attr: (r, i) => `data-ci="${i}"` });
      if (ch) {
        const idx = new Map(ch._pts.map((p, k) => [p.i, k])); // fila de la tabla → dataIndex del punto
        const rows = [...$('#t-ci').querySelectorAll('tr[data-ci]')].map((tr) => {
          const k = idx.has(+tr.dataset.ci) ? idx.get(+tr.dataset.ci) : null;
          if (k == null) { tr.classList.add('no-xy'); tr.title = 'Sin ubicación exacta en el mapa'; }
          return { tr, name: cities[+tr.dataset.ci][0], k };
        });
        linkMapTable(ch, rows, mapPins.ci, $('#clr-ci'));
      }
    }
  };

  // Detalle por orden: columnas de Looker, orden por columna (clic en el título) y búsqueda.
  const detState = { sort: 0, dir: 1, q: '' };
  view.detalle = (vm, root) => {
    const c = C();
    const H = ['WO Sale Date', 'Lead Rep', 'Rep', 'Cuenta', 'Campaign', 'Package', 'WO Status', 'Clientes', 'Productos'];
    root.innerHTML = card('Detalle por orden', `${fmt.int(vm.detail.length)} filas · una por fecha, vendedor, cuenta, campaña, paquete y estado · sin datos personales de clientes`, `<div class="det-tools"><div class="dd-search det-search">${ICON.search}<input type="search" placeholder="Buscar Rep, Lead Rep, cuenta, campaña, paquete…" aria-label="Buscar en el detalle" value="${esc(detState.q)}"></div><span class="det-count" id="det-count"></span></div><div class="tbl-wrap det-wrap" id="det"></div>`);
    const draw = () => {
      const q = detState.q.toLowerCase();
      let rows = vm.detail.filter((r) => !q || r.slice(1, 7).some((x) => String(statusLabel(x)).toLowerCase().includes(q)));
      const k = detState.sort, dir = detState.dir;
      rows = [...rows].sort((a, b) => (typeof a[k] === 'number' ? (a[k] - b[k]) * dir : String(a[k]).localeCompare(String(b[k])) * dir) || (a[0] < b[0] ? -1 : 1));
      const sumC = rows.reduce((s, r) => s + r[7], 0), sumP = rows.reduce((s, r) => s + r[8], 0);
      $('#det-count').textContent = `${fmt.int(rows.length)} de ${fmt.int(vm.detail.length)} filas`;
      $('#det').innerHTML = `<table class="tbl fg-tbl det"><thead><tr>${H.map((t, j) => `<th class="${j >= 7 ? 'r' : ''} sortable ${k === j ? 'on' : ''}" data-k="${j}">${esc(t)} <span class="srt">${k === j ? (dir > 0 ? '▲' : '▼') : ICON.sort}</span></th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr><td class="num">${fmt.dateL(r[0])}</td><td>${nameCell(r[1], leadColor(r[1], c))}</td><td>${nameCell(r[2], repColor(r[2], c))}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td><td class="pkg" title="${esc(r[5])}">${esc(r[5])}</td><td><span class="st-pill" style="--st:${statusColor(r[6], c)}">${esc(statusLabel(r[6]))}</span></td><td class="r num">${fmt.int(r[7])}</td><td class="r num">${fmt.int(r[8])}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="6"></td><td class="r">Total</td><td class="r num">${fmt.int(sumC)}</td><td class="r num">${fmt.int(sumP)}</td></tr></tfoot></table>`;
      $('#det').querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => { const j = +th.dataset.k; detState.dir = detState.sort === j ? -detState.dir : j >= 7 ? -1 : 1; detState.sort = j; draw(); }));
    };
    root.querySelector('.det-search input').addEventListener('input', (e) => { detState.q = e.target.value; draw(); });
    draw();
  };

  // =====================================================================
  // Render principal
  // =====================================================================
  function renderTab() {
    if (expanded) setExpanded(null);
    disposeCharts();
    const root = $('#tabContent');
    let vm = M.view(filters());
    // Filtro desde un gráfico: como en Looker, el gráfico donde se hizo clic NO se filtra a sí mismo (sigue mostrando
    // todas sus opciones, con la elegida resaltada y las demás atenuadas) para poder cambiar de opción con otro clic.
    // Para eso sus datos (y sus totales) salen de la vista sin ese filtro; todo lo demás sale filtrado.
    {
      const vmAll = xsel ? M.view({ ...filters(), x: null }) : vm;
      const FIELDS = { cuenta: ['cuenta', 'tipoCuenta', 'statusCuenta'], tipo: ['tipo'], status: ['status'], provider: ['provider'], pkg: ['package'], rep: ['rep', 'repTipo'], lead: ['lead'], campaign: [] };
      const ORD = { cuenta: 'cuenta', campaign: 'campaign', lead: 'lead', rep: 'rep' };
      if (xsel) {
        const merged = { ...vm };
        (FIELDS[xsel.dim] || []).forEach((k) => (merged[k] = vmAll[k]));
        if (ORD[xsel.dim]) merged.ordenes = { ...vm.ordenes, [ORD[xsel.dim]]: vmAll.ordenes[ORD[xsel.dim]] };
        vm = merged;
      }
      vm.T = (dim) => (xsel && xsel.dim === dim ? vmAll : vm).totals;          // totales del bloque de esa dimensión
      vm.ordTotal = (dim) => (xsel && xsel.dim === dim ? vmAll : vm).ordenes.total;
    }
    // Color de lo elegido para la fila resaltada y la píldora (CSS --xc)
    const xc = xColor();
    document.documentElement.style.setProperty('--xc', xc || 'transparent');
    root.classList.toggle('x-active', !!xsel);
    const badge = $('#sourceBadge');
    if (badge) {
      const R0 = window.FG_REAL;
      badge.className = 'source ' + (vm.source === 'sample' ? 'sample' : 'real');
      // 'real_postgres' = BD del Hub (fuente conectada). 'real'/'detalle' = captura de Looker.
      badge.innerHTML = vm.source === 'real_postgres' ? '<span class="dot"></span>Datos reales · Hub (PostgreSQL)'
        : vm.source === 'real' ? `<span class="dot"></span>Datos reales · Looker ${R0.extractedAt}`
        : vm.source === 'detalle' ? `<span class="dot"></span>Datos reales filtrados · Looker ${R0.extractedAt}`
        : '<span class="dot"></span>Datos de ejemplo · falta conectar la fuente';
      badge.title = vm.source === 'real' ? 'Mismos filtros que la captura de Looker: los números coinciden 1 a 1.'
        : vm.source === 'detalle' ? 'Filtrado sobre las órdenes reales del detalle de Looker (mismo período de la captura). Sin comparación con el período anterior, que no está en la captura; los mapas y las horas son aproximados porque el detalle no trae ciudad ni hora.'
        : 'Con estos filtros se recalcula sobre datos de ejemplo. Al conectar la fuente real se reemplazan sin cambiar el diseño.';
    }
    if (vm.empty) { root.innerHTML = emptyState(); return; }
    curVM = vm;
    view[state.tab](vm, root);
    document.querySelectorAll('#tabContent [data-rseg]').forEach((s) => s.replaceWith(...(window.Gran ? [Gran.select(state.gran, (v) => { state.gran = v; const go = () => renderTab(); window.Loader ? Loader.run(go, 'Cambiando la vista') : go(); })] : []), rangeSeg())); if (window.CSV) CSV.decorate(document.querySelector('#tabContent')); // CSV de cada gráfica // cápsula de período en las gráficas por fecha (17/11)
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
  document.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toast('Esta sección todavía no está en la copia: por ahora están Team Sales y Fastgem.'); }));
  if ($('#refreshBtn')) $('#refreshBtn').addEventListener('click', () => { renderTab(); toast('Vista actualizada · captura de Looker del ' + window.FG_REAL.extractedAt); });
  // Filas de tabla y del ranking que filtran la sección (atributos de xAttr): un solo manejador para toda la pestaña.
  const xPickOf = (e) => { const el = e.target.closest && e.target.closest('#tabContent [data-xdim]'); return el && !e.target.closest('button, a, input') ? el : null; };
  // Guard: solo cuando Fastgem es la sección activa. Evita que este handler
  // global reescriba #tabContent al clicar en otra sección.
  document.addEventListener('click', (e) => {
    if (window.HUB_SECCION && window.HUB_SECCION !== 'fastgem') return;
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
  };

  window.FastgemApp = {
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

  if (window.HUB_SECCION === 'fastgem' || document.getElementById('copyNoteText')) {
    window.FastgemApp.render();
  }

})();

