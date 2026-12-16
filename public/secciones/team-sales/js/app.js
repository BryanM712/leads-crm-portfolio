/* Team Sales — copia de trabajo. UI, filtros y gráficas (ECharts). */
(function () {
  const M = window.TeamSalesModel || window.Model;
  const D = M.dates;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // =====================================================================
  // Formato (es-CO)
  // =====================================================================
  const NF_TRIM = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF = [nf(0), nf(1), nf(2)];
  const fmt = {
    int: (v) => (v == null ? '—' : NF[0].format(Math.round(v))),
    dec: (v, d = 1) => (v == null ? '—' : NF[d].format(v)),
    pct: (v, d = 1) => (v == null ? '—' : NF[d].format(v) + ' %'),
    dur: (s) => {
      if (s == null) return '—';
      s = Math.round(Math.abs(s));
      const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
      const p = (n) => String(n).padStart(2, '0');
      return hh ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
    },
    date: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', ''),
    dateLong: (iso) => new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)),
  };

  // Diccionario de métricas. label = nombre EXACTO de Looker (pedido del usuario 12/11: los textos deben ser los mismos del original).
  const MET = {
    answered: { label: 'Answered', orig: 'Answered', kind: 'int', good: 1, icon: 'phone' },
    ventas: { label: 'Ventas', orig: 'Ventas', kind: 'int', good: 1, icon: 'deal' },
    clientes: { label: 'Clientes', orig: 'Clientes', kind: 'int', good: 1, icon: 'user' },
    conv: { label: '% Conv. sales', orig: '% Conv. sales', kind: 'pct', good: 1, icon: 'pct' },
    convCustom: { label: '% Conv. custom.', orig: '% Conv. custom.', kind: 'pct', good: 1, icon: 'pct' },
    aveCall: { label: 'Ave. call length', orig: 'Ave. call length', kind: 'dur', good: 1, icon: 'clock' },
    callsSales: { label: 'Calls / Sales', orig: 'Calls / Sales', kind: 'n0', good: -1, icon: 'phone' },
    callsAgent: { label: 'Llamadas / Agente', orig: 'Calls / Agent', kind: 'n1', good: 1, icon: 'users' },
    salesAgent: { label: 'Ventas / Agente', orig: 'Sales / Agent', kind: 'n1', good: 1, icon: 'users' },
    aveAnswered: { label: 'Ave. Answered (fx)', orig: 'Ave. Answered (fx)', kind: 'n0', good: 1, icon: 'phone' },
    aveRep: { label: 'Ave. Rep (fx)', orig: 'Ave. Rep (fx)', kind: 'n0', good: 1, icon: 'users' },
  };
  const fv = (key, v, kindOverride) => {
    const k = kindOverride || MET[key].kind;
    if (k === 'int') return fmt.int(v);
    if (k === 'pct') return fmt.pct(v);
    if (k === 'dur') return fmt.dur(v);
    if (k === 'n0') return fmt.int(v);
    if (k === 'n1') return fmt.dec(v, 1);
    if (k === 'n2') return fmt.dec(v, 2);
    return String(v);
  };
  const fdelta = (key, d) => {
    const k = MET[key].kind;
    const sign = d > 0 ? '+' : d < 0 ? '−' : '';
    const a = Math.abs(d);
    if (k === 'pct') return sign + NF[2].format(a) + ' pp';
    if (k === 'dur') return sign + fmt.dur(a);
    if (k === 'int') return sign + NF[0].format(Math.round(a));
    return sign + NF[2].format(a).replace(/,00$/, '');
  };

  // =====================================================================
  // Iconos y banderas
  // =====================================================================
  const ICON = {
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    deal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.9-3.9a3 3 0 0 0-4.2 0l-.9.9a1 1 0 1 1-3-3l2.8-2.8a5 5 0 0 1 6.1-.8l.5.3a2 2 0 0 0 1.4.3L21 4"/><path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8"/></svg>',
    pct: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.5-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    up: '<svg viewBox="0 0 10 10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    person: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4.5"/><path d="M3 22c.6-5 4.3-8 9-8s8.4 3 9 8z"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
    pie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>',
    compare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>',
  };
  const FLAG = {
    CO: '<svg viewBox="0 0 30 20"><rect width="30" height="10" fill="#FCD116"/><rect y="10" width="30" height="5" fill="#003893"/><rect y="15" width="30" height="5" fill="#CE1126"/></svg>',
    SV: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#0047AB"/><rect y="6.67" width="30" height="6.66" fill="#fff"/><circle cx="15" cy="10" r="2" fill="#7FA650"/></svg>',
    VE: '<svg viewBox="0 0 30 20"><rect width="30" height="6.67" fill="#FFCC00"/><rect y="6.67" width="30" height="6.66" fill="#00247D"/><rect y="13.33" width="30" height="6.67" fill="#CF142B"/><g fill="#fff">' + [...Array(8)].map((_, i) => { const a = Math.PI * (0.15 + (0.7 * i) / 7); return `<circle cx="${(15 - 4.2 * Math.cos(a)).toFixed(2)}" cy="${(11.6 - 3.2 * Math.sin(a)).toFixed(2)}" r=".55"/>`; }).join('') + '</g></svg>',
  };

  // =====================================================================
  // Colores (leídos de tokens CSS para respetar modo claro/oscuro)
  // =====================================================================
  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // Filtro desde un gráfico (17/11, pedido del usuario; igual que en Fastgem): xsel = { dim, vs: Set, labels: Map } o
  // null, con dim = 'cuenta' | 'lead' | 'rep' y una o varias opciones de esa dimensión. Mientras está activo, todos los gráficos toman tonos del color de lo elegido.
  let xsel = null;
  const XKEYS = ['blue', 'yellow', 'aqua', 'orange', 'magenta', 'violet', 'green', 'red'];
  const XTONES = [0, -0.3, 0.42, -0.52, 0.62, 0.22, -0.16, 0.78];
  const C = () => {
    const c = C0();
    if (!xsel) return c;
    const base = xColor(c);
    const keys = [...XKEYS].sort((a, b) => (c[b] === base) - (c[a] === base)); // el color de lo elegido queda igual
    keys.forEach((k, i) => (c[k] = shade(base, XTONES[i])));
    c.seq = [0.7, 0.5, 0.3, 0.1, -0.15, -0.35].map((t) => shade(base, t));
    return c;
  };
  const C0 = () => ({
    ink: cv('--ink'), ink2: cv('--ink-2'), muted: cv('--muted'), grid: cv('--grid'), axis: cv('--axis'), surface: cv('--surface'), hair: cv('--hair'),
    blue: cv('--s-blue'), orange: cv('--s-orange'), aqua: cv('--s-aqua'), yellow: cv('--s-yellow'), magenta: cv('--s-magenta'), green: cv('--s-green'), violet: cv('--s-violet'), red: cv('--s-red'),
    seq: ['--seq-100', '--seq-200', '--seq-300', '--seq-400', '--seq-500', '--seq-600'].map(cv),
  });
  // Color por métrica (siempre el mismo en todo el tablero)
  // Tema del líder (Personas con un líder elegido): cada métrica toma un tono del color del líder.
  // t > 0 aclara (mezcla con blanco), t < 0 oscurece (mezcla con negro).
  let themeLead = null;
  const shade = (hex, t) => { const n = parseInt(hex.replace('#', ''), 16); const f = (v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)); return '#' + [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const THEME_T = { answered: 0, callsAgent: 0, ventas: 0.45, aveCall: 0.4, clientes: 0.3, conv: -0.38, convCustom: 0.2, callsSales: -0.2, reps: 0.25, aveAnswered: 0, aveRep: 0.25, salesAgent: 0.3 };
  // El tema sale del filtro desde un gráfico (si hay) o del líder elegido en Personas.
  const themeOn = () => !!(xsel || themeLead);
  const themeBase = (c = C()) => (xsel ? xColor() : leaderColor(themeLead, c));
  const themeColor = (k, c = C()) => shade(themeBase(c), THEME_T[k] ?? 0);
  const THEME_VARS = { '--c-answered': 0, '--c-ventas': 0.45, '--c-conv': -0.38, '--c-conv-soft': 0.3, '--c-conv-custom': 0.2 };
  function applyLeaderTheme() {
    const root = document.documentElement.style;
    Object.keys(THEME_VARS).forEach((v) => root.removeProperty(v));
    if (!themeOn()) return;
    const base = themeBase();
    Object.entries(THEME_VARS).forEach(([v, t]) => root.setProperty(v, shade(base, t)));
  }
  const metricColor = (k, c = C()) => (themeOn() ? themeColor(k, c) : metricColorBase(k, c));
  const metricColorBase = (k, c = C()) => ({ answered: c.blue, ventas: c.aqua, clientes: c.green, conv: c.violet, convCustom: c.magenta, aveCall: c.orange, callsSales: c.yellow, callsAgent: c.blue, reps: c.orange }[k] || c.blue);
  // Color por entidad (sigue al líder / cuenta, nunca al ranking)
  const leaderColor = (id, c = C()) => {
    const fixed = { G1: c.blue, G2: c.orange, G3: c.aqua, G4: c.yellow, G5: c.magenta, G6: c.green, GBS: c.violet, OCR: c.red, ENLACE: c.green, OTRO: c.axis }[id];
    if (fixed) return fixed;
    const pal = [c.violet, c.green, c.red, c.blue, c.orange, c.aqua, c.yellow, c.magenta];
    let h = 0;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return pal[h % pal.length];
  };
  // Tono k (0 = color pleno) del color de un líder: se aclara mezclando con blanco, hasta un 62 %.
  const leaderTone = (id, k, c = C()) => { const base = leaderColor(id, c) || c.axis; const t = Math.min(0.62, k * 0.07); const n = parseInt(base.replace('#', ''), 16); const mix = (v) => Math.round(v + (255 - v) * t); return '#' + [mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const CUENTA_TOP = ['Allitech Mobile', 'ROYI Fibra', 'HERI Mobile', 'NEXOTL'];
  // Orden validado (pares vecinos de la torta, incluido el cierre): azul · magenta · violeta · aqua · gris "Otras"
  const cuentaColor = (name, c = C()) => { const i = CUENTA_TOP.indexOf(name); return i >= 0 ? [c.blue, c.magenta, c.violet, c.aqua][i] : c.axis; };
  const alpha = (hex, a) => { const n = parseInt(hex.replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  // Tinta legible sobre un relleno (blanco, salvo rellenos claros)
  const inkOn = (hex) => { const n = parseInt(hex.replace('#', ''), 16); const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; return L > 0.36 ? '#0b0b0b' : '#ffffff'; };

  // ---------- Filtro desde los gráficos (17/11) ----------
  const XDIM_NAME = { cuenta: 'Cuenta', lead: 'Lead Rep', rep: 'Rep' };
  // Color propio de lo elegido, con la paleta normal (sin el tema); sin color propio o gris → el acento del HUB.
  function xColor(c0 = C0()) {
    if (!xsel) return null;
    const dim = xsel.dim, v = [...xsel.vs][0]; // con varias elegidas, el color de la primera
    let col = null;
    if (dim === 'cuenta') col = cuentaColor(v, c0);
    else if (dim === 'lead') col = leaderColor(v, c0);
    else if (dim === 'rep') { const r = M.REPS.find((x) => x.name === v); col = r ? r.color || leaderColor(r.lead, c0) : null; }
    return !col || col === c0.axis || !/^#[0-9a-f]{6}$/i.test(col) ? cv('--accent') : col;
  }
  const xDim = (dim, v) => !!xsel && xsel.dim === dim && !xsel.vs.has(v); // misma dimensión, no elegida → atenuada
  const xOn = (dim, v) => !!xsel && xsel.dim === dim && xsel.vs.has(v);
  const xText = () => { const l = [...xsel.labels.values()]; return l.length <= 2 ? l.join(', ') : `${l[0]} y ${l.length - 1} más`; };
  const xOpacity = (dim, v, on = 1) => (dim && xDim(dim, v) ? 0.28 : on);
  // Atributos de una fila que filtra al hacer clic (un solo manejador para toda la pestaña, al final del archivo).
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
    renderFilters(); renderTabFilters(); renderTab();
    if (xsel) toast(`Sección filtrada por ${XDIM_NAME[dim]}: ${xText()}. Clic para ver solo una · Ctrl + clic para seleccionar varias.`);
  }

  // =====================================================================
  // Estado y filtros
  // =====================================================================
  const ALL_CUENTAS = () => new Set(M.CUENTAS);
  const ALL_LEADERS = () => M.LEADERS.map((l) => l.id);
  const COL = ['G1', 'G2', 'G3', 'G4', 'G5'];
  const DEFAULTS = () => ({
    g: { preset: '14d', from: '2026-10-28', to: '2026-11-10', days: new Set(), weekdays: new Set(), cuentas: ALL_CUENTAS() },
    t: {
      cuenta: { leads: new Set() },
      grupo: { leads: new Set() },
      cali: { reps: new Set(), leads: new Set(), asoc: new Set() },
      asoc: { reps: new Set() },
      // Personas arranca con un líder preseleccionado (Nelson Floyd: el equipo con datos reales).
      // VERSIÓN FINAL: preseleccionar al líder que inició sesión (currentUser().id) en vez de G1.
      personas: { leads: new Set(['G1']), reps: new Set() },
    },
  });
  const TABS = [
    { id: 'cuenta', label: 'Eficiencia x Cuenta', icon: 'building' },
    { id: 'grupo', label: 'Eficiencia Personas', icon: 'users' },
    { id: 'cali', label: 'Resumen Grupos', icon: 'user' },
    { id: 'personas', label: 'Eficiencia x Personas', icon: 'chart' },
  ];
  const state = { tab: TABS.some((t) => t.id === store.get('ts-tab')) ? store.get('ts-tab') : 'cuenta', ...DEFAULTS() };
  // "Vista" de las gráficas por fecha (17/11): Día · Semana · Mes · Trimestre · Anual (js/granular.js). Común a toda la sección.
  state.gran = 'dia';
  // Cómo se agrupa cada serie diaria: conteos se suman; tasas y promedios se recalculan con los totales del grupo.
  const DK = { conv: ['wmean', 'answered'], convCustom: ['wmean', 'answered'], aveCall: ['wmean', 'answered'], callsSales: ['hmean', 'answered'], callsAgent: ['hmean', 'answered'], reps: 'mean' };
  const gb = (d) => (window.Gran && d && d.dates ? Gran.bucket(d.dates, d, state.gran, DK) : d);
  const xLab = (s) => (window.Gran ? Gran.label(s, state.gran) : fmt.date(s));
  const xTip = (s) => (window.Gran ? Gran.title(s, state.gran) : fmt.dateLong(s));
  // Personas y Grupo comparten una sola subpestaña: el switch de la barra de filtros elige cuál se ve
  // y la subpestaña muestra solo el nombre de la elegida. state.eff = última vista elegida.
  const EFF = ['personas', 'grupo'];
  state.eff = EFF.includes(state.tab) ? state.tab : EFF.includes(store.get('ts-eff')) ? store.get('ts-eff') : 'personas';
  const NAV = ['cuenta', 'eff', 'cali'];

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
    { id: '7d', short: '7 días', label: 'Últimos 7 días', range: () => ({ from: D.addDays(M.anchor, -7), to: D.addDays(M.anchor, -1) }) },
    { id: '14d', short: '14 días', label: 'Últimos 14 días', range: () => ({ from: D.addDays(M.anchor, -14), to: D.addDays(M.anchor, -1) }) },
    { id: '30d', short: '30 días', label: 'Últimos 30 días', range: () => ({ from: D.addDays(M.anchor, -30), to: D.addDays(M.anchor, -1) }) },
    { id: 'mes', short: 'Este mes', label: 'Este mes', range: () => ({ from: M.anchor.slice(0, 8) + '01', to: D.addDays(M.anchor, -1) }) },
    { id: 'mesant', short: 'Mes anterior', label: 'Mes anterior', range: () => { const first = M.anchor.slice(0, 8) + '01'; const last = D.addDays(first, -1); return { from: last.slice(0, 8) + '01', to: last }; } },
    // Trimestre y año en curso hasta ayer (cápsula de período, 17/11)
    { id: 'trim', short: 'Trimestre', label: 'Este trimestre', range: () => { const y = D.addDays(M.anchor, -1), m = +y.slice(5, 7), q0 = String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0'); return { from: `${y.slice(0, 4)}-${q0}-01`, to: y }; } },
    { id: 'anual', short: 'Anual', label: 'Este año', range: () => { const y = D.addDays(M.anchor, -1); return { from: `${y.slice(0, 4)}-01-01`, to: y }; } },
  ];

  // withX = false: sin el filtro desde un gráfico (para el gráfico donde se hizo clic, que no se filtra a sí mismo).
  // El filtro desde un gráfico se pasa con los mismos filtros que ya entiende el modelo (Cuenta, Lead Rep, Rep): no se
  // toca data-model.js (pedido del usuario 17/11: "no toques los datos").
  const filtersFor = (tab, withX = true) => {
    const f = { from: state.g.from, to: state.g.to, days: state.g.days, weekdays: state.g.weekdays, cuentas: state.g.cuentas, ...state.t[tab] };
    if (withX && xsel) {
      if (xsel.dim === 'cuenta') f.cuentas = new Set(xsel.vs);
      else if (xsel.dim === 'lead') f.leads = new Set(xsel.vs);
      else if (xsel.dim === 'rep') f.reps = new Set([...xsel.vs].map((n) => { const r = M.REPS.find((x) => x.name === n); return r ? r.id : n; }));
    }
    return f;
  };

  // =====================================================================
  // Componente: selector múltiple (búsqueda, Sel. todo, Limpiar)
  // =====================================================================
  let openDD = null;
  document.addEventListener('click', (e) => { if (openDD && !openDD.contains(e.target)) { openDD.classList.remove('open'); openDD = null; } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openDD) { openDD.classList.remove('open'); openDD = null; } });
  function toggleDD(el) { if (openDD && openDD !== el) openDD.classList.remove('open'); el.classList.toggle('open'); openDD = el.classList.contains('open') ? el : null; if (openDD) { const i = el.querySelector('input'); if (i && i.type === 'search') setTimeout(() => i.focus(), 0); } }

  /**
   * Filtro píldora con lista. Regla general: nunca puede quedar todo desmarcado (mínimo una opción).
   * "Todos" = conjunto vacío (emptyMeansAll) o lista completa (fullIsAll, p. ej. Cuenta, que así lo espera la captura real);
   * en ambos casos se ve todo marcado. Desmarcar una opción desde "Todos" deja marcadas las demás.
   * single: una sola opción, con primera fila "Todos".
   */
  function multiSelect({ label, options, selected, onChange, allLabel = 'Todos', emptyMeansAll = true, quick = [], single = false, fullIsAll = false, origin = null }) {
    const draft = new Set(selected);
    const el = h(`<div class="dd ${single ? 'single' : ''}"><button class="dd-btn" type="button"><span class="lbl">${esc(label)}</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel" role="listbox" aria-label="${esc(label)}">
        <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
        ${quick.length ? `<div class="dd-hint">Filtros rápidos</div><div class="quick">${quick.map((q, i) => `<button type="button" class="chip" data-q="${i}">${esc(q.label)}</button>`).join('')}</div>` : '<div class="dd-hint">Marca o desmarca y pulsa Aplicar</div>'}
        <div class="dd-list"></div>
        ${single ? '' : '<div class="dd-actions"><button class="btn" data-a="reset" type="button" title="Vuelve esta lista a como estaba al abrir la página">Desmarcar</button><button class="btn" data-a="all" type="button">Sel. todo</button><button class="btn" data-a="apply" type="button" style="background:var(--accent);color:#fff;border-color:var(--accent);margin-left:auto;">Aplicar</button></div>'}
      </div></div>`);
    const list = el.querySelector('.dd-list');
    const allVals = options.map((o) => o.v);
    const isAllSet = (set) => (emptyMeansAll && set.size === 0) || set.size === options.length;
    const isAll = () => isAllSet(selected);
    const setAllOn = (set) => { set.clear(); if (fullIsAll) allVals.forEach((v) => set.add(v)); };
    const normalizeOn = (set) => { if (set.size === options.length) setAllOn(set); };
    const sameAs = (vals, set = draft) => vals.length === set.size && vals.every((v) => set.has(v));
    const commitApply = () => {
      selected.clear();
      draft.forEach((v) => selected.add(v));
      normalizeOn(selected);
      if (typeof closeDD === 'function') closeDD();
      sync();
      onChange();
    };
    el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      const vals = quick[+b.dataset.q].values;
      if (sameAs(vals, draft)) setAllOn(draft); else { draft.clear(); vals.forEach((v) => draft.add(v)); normalizeOn(draft); }
      sync();
    }));
    const sync = () => {
      const n = selected.size, all = isAll();
      el.querySelector('.val').textContent = all ? allLabel : options.find((o) => selected.has(o.v))?.t || allLabel;
      const cnt = el.querySelector('.count');
      cnt.hidden = all || n <= 1; cnt.textContent = n;
      el.classList.toggle('active', !all);
      const dAll = isAllSet(draft);
      list.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', row._all ? draft.size === 0 : single ? draft.has(row._v) : dAll || draft.has(row._v)));
      el.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', !dAll && sameAs(quick[+b.dataset.q].values, draft)));
    };
    const draw = (q = '') => {
      list.innerHTML = '';
      if (single && allLabel.toLowerCase().includes(q.toLowerCase())) {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(allLabel)}</span></div>`);
        row._all = true;
        row.addEventListener('click', () => { draft.clear(); commitApply(); });
        list.appendChild(row);
      }
      options.filter((o) => o.t.toLowerCase().includes(q.toLowerCase())).forEach((o) => {
        const row = h(`<div class="dd-opt" role="option" data-v="${esc(o.v)}"><span class="box"></span>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}<span>${esc(o.t)}</span>${o.extra != null ? `<span class="extra">${esc(o.extra)}</span>` : ''}${single ? '' : '<button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button>'}</div>`);
        row._v = o.v;
        row.addEventListener('click', (e) => {
          if (!single && e.target.closest('.sf-only')) { draft.clear(); draft.add(o.v); normalizeOn(draft); commitApply(); return; }
          if (single) { draft.clear(); draft.add(o.v); commitApply(); return; }
          const on = isAllSet(draft) || draft.has(o.v);
          const nOn = isAllSet(draft) ? options.length : draft.size;
          if (on && nOn === 1) { toast(`Debe quedar al menos una opción marcada en ${label}.`); return; }
          if (isAllSet(draft)) { draft.clear(); allVals.filter((v) => v !== o.v).forEach((v) => draft.add(v)); }
          else if (on) draft.delete(o.v);
          else { draft.add(o.v); normalizeOn(draft); }
          sync();
        });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint">Sin coincidencias</div>';
      sync();
    };
    el.querySelector('.dd-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      draft.clear();
      selected.forEach((v) => draft.add(v));
      sync();
      toggleDD(el);
    });
    el.querySelector('input').addEventListener('input', (e) => draw(e.target.value));
    if (!single) {
      el.querySelector('[data-a=all]').addEventListener('click', () => { setAllOn(draft); sync(); });
      el.querySelector('[data-a=reset]').addEventListener('click', () => { draft.clear(); if (origin) origin.forEach((v) => draft.add(v)); else setAllOn(draft); normalizeOn(draft); sync(); });
      el.querySelector('[data-a=apply]').addEventListener('click', () => commitApply());
    }
    draw();
    return el;
  }

  /**
   * Filtro "Fecha" (estilo wireframe): una sola píldora que reúne
   *  - filtros rápidos de rango (7/14/30 días, este mes, mes anterior),
   *  - rango personalizado,
   *  - selección de días puntuales (equivale al control "Fecha" de Looker).
   */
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
      el.querySelector('.val').textContent = g.from === g.to ? fmt.date(g.from) : `${fmt.date(g.from)} – ${fmt.date(g.to)}`;
      const cnt = el.querySelector('.count');
      const hasWd = g.weekdays.size > 0;
      const hasDays = g.days.size > 0;
      cnt.hidden = !hasWd && !hasDays;
      if (hasWd && hasDays) cnt.textContent = `${g.weekdays.size} sem · ${g.days.size} d`;
      else if (hasWd) cnt.textContent = g.weekdays.size === 1 ? (WEEKDAYS_OPTS.find((w) => g.weekdays.has(w.v))?.t.slice(0, 3) || '1 sem') : `${g.weekdays.size}/7 sem`;
      else if (hasDays) cnt.textContent = `${g.days.size} d`;
      el.classList.toggle('active', hasDays || hasWd || g.preset !== '14d');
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
            draw(el.querySelector('input[type=search]').value); renderTabFilters(); renderTab(); return;
          }
          const on = !g.weekdays.size || g.weekdays.has(o.v);
          const nOn = g.weekdays.size || allWds.length;
          if (on && nOn === 1) { toast('Debe quedar al menos un día de la semana marcado.'); return; }
          if (!g.weekdays.size) allWds.filter((x) => x !== o.v).forEach((x) => g.weekdays.add(x));
          else if (on) g.weekdays.delete(o.v);
          else { g.weekdays.add(o.v); if (g.weekdays.size === allWds.length) g.weekdays.clear(); }
          g.days.clear();
          draw(el.querySelector('input[type=search]').value); renderTabFilters(); renderTab();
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
    el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
      const p = PRESETS.find((x) => x.id === b.dataset.p); Object.assign(g, p.range(), { preset: p.id }); g.days.clear(); closeAndRefresh();
    }));
    el.querySelector('[data-a=apply]').addEventListener('click', () => {
      const from = el.querySelector('[data-k=from]').value, to = el.querySelector('[data-k=to]').value;
      if (!from || !to || from > to) { toast('Revisa el rango: la fecha inicial debe ser anterior a la final.'); return; }
      Object.assign(g, { from, to, preset: 'custom' }); g.days.clear(); closeAndRefresh();
    });
    el.querySelector('[data-a="all-wd"]').addEventListener('click', () => { g.weekdays.clear(); g.days.clear(); draw(el.querySelector('input[type=search]').value); renderTabFilters(); renderTab(); });
    el.querySelector('[data-a=all]').addEventListener('click', () => { g.days.clear(); sync(); renderTab(); });
    drawWeekdays();
    draw();
    return el;
  }
  // Cambio de período: es lo que más se demora, así que va con la animación de carga.
  function closeAndRefresh() { if (openDD) { openDD.classList.remove('open'); openDD = null; } const go = () => { renderFilters(); renderTabFilters(); renderTab(); }; window.Loader ? Loader.run(go, 'Recalculando el período') : go(); }

  // =====================================================================
  // Filtros globales y por subpestaña
  // =====================================================================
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

  // ---------- CSV (17/11): los datos de la subpestaña que se ve, con los filtros aplicados (incluido el filtro desde los gráficos) ----------
  const csvName = () => `Team_Sales_${(TABS.find((x) => x.id === state.tab) || { label: state.tab }).label}_${state.g.from}_a_${state.g.to}`;
  function csvTables() {
    const tab = state.tab, vm = M.view(tab, filtersFor(tab));
    const val = (k, v) => (v == null ? null : MET[k] && MET[k].kind === 'dur' ? fmt.dur(v) : v);
    const head = { title: `Team Sales · ${(TABS.find((x) => x.id === tab) || {}).label} · ${state.g.from} a ${state.g.to}${xsel ? ` · ${XDIM_NAME[xsel.dim]}: ${xText()}` : ''}`, cols: ['Métrica', 'Valor', 'Variación'], rows: vm.kpis ? Object.entries(vm.kpis).map(([k, o]) => [MET[k] ? MET[k].label : k, val(k, o.v), MET[k] && MET[k].kind === 'dur' ? null : o.d]) : [] };
    const daily = (keys) => (vm.daily && vm.daily.dates ? { title: 'Por día', cols: ['Fecha', ...keys.map((k) => MET[k] ? MET[k].label : k)], rows: vm.daily.dates.map((d, i) => [d, ...keys.map((k) => val(k, vm.daily[k] ? vm.daily[k][i] : null))]) } : null);
    const leadName = (id) => (M.LEADERS.find((l) => l.id === id) || { short: id }).short;
    const MK = ['answered', 'aveCall', 'callsAgent', 'ventas', 'callsSales', 'salesAgent', 'conv', 'convCustom'];
    if (tab === 'cuenta') return [head, { title: 'Cuenta', cols: ['Cuenta', 'Clientes', 'Answered', 'Ventas', '% Conv. sales', 'Ave. call length'], rows: vm.byCuenta.map((r) => [r[0], r[1], r[2], r[3], r[4], fmt.dur(r[5])]) }, daily(['answered', 'ventas', 'conv', 'aveCall', 'callsSales'])];
    if (tab === 'grupo') return [head, { title: 'Resumen eficiencia personas', cols: ['Lead Rep', ...MK.map((k) => MET[k].table || MET[k].label), 'Clientes'], rows: Object.entries(vm.byLeader).map(([id, b]) => [leadName(id), ...MK.map((k) => val(k, b[k])), b.clientes]) }, daily(['answered', 'ventas', 'conv', 'convCustom', 'aveCall', 'callsSales'])];
    if (tab === 'cali') {
      const caliFilter = state.t.cali.leads || new Set();
      const asocFilter = state.t.cali.asoc || new Set();
      const activeLeaders = M.LEADERS.filter((l) => (!caliFilter.size || caliFilter.has(l.id)) && vm.leaders[l.id]);
      const cols = ['Lead Rep', 'Answered', 'Ventas', '% Conv. sales', 'Ave. call length', 'Calls / Agent', 'Calls / Sales', 'Sales / Agent', '% Conv. custom.'];
      const rowFromCard = (name, data) => [
        name,
        Math.round(data.answered?.[0] || 0),
        Math.round(data.ventas?.[0] || 0),
        +(data.conv?.[0] || 0).toFixed(2),
        fmt.dur(data.aveCall?.[0] || 0),
        Math.round(data.callsAgent?.[0] || 0),
        +(data.callsSales?.[0] || 0).toFixed(2),
        Math.round(data.salesAgent?.[0] || 0),
        +(data.convCustom?.[0] || 0).toFixed(2),
      ];
      const rows = activeLeaders.map((l) => rowFromCard(l.short, vm.leaders[l.id]));
      if (canSeeAsociados()) {
        const d = DEFAULTS();
        const av = M.view('asoc', { from: state.g.from, to: state.g.to, days: state.g.days, cuentas: state.g.cuentas, leads: caliFilter, asoc: asocFilter, ...d.t.asoc });
        const activeAsoc = av.empty ? [] : M.ASSOCIATES.filter((a) => (!asocFilter.size || asocFilter.has(a.id)) && av.cards[a.id]);
        activeAsoc.forEach((a) => rows.push(rowFromCard(a.name, av.cards[a.id])));
      }
      return [head, { title: 'Resumen Grupos', cols, rows }];
    }
    return [head, { title: 'Detalle por vendedor', cols: ['Rep', 'Lead Rep', 'Answered', 'Ventas', 'Clientes', '% Conv. sales', 'Ave. call length'], rows: vm.reps.map((r) => [r.name, leadName(r.lead), r.answered, r.ventas, r.clientes, r.answered ? (r.ventas / r.answered) * 100 : 0, fmt.dur(r.aveCall)]) }, daily(['answered', 'ventas', 'conv', 'convCustom', 'callsSales', 'aveCall'])];
  }

  function renderFilters() {
    const bar = $('#globalFilters');
    bar.innerHTML = '';
    // Primero el switch de vista (Personas / Grupo), para que sea lo primero que se vea; lo llena renderTabFilters.
    bar.appendChild(h('<div class="f-slot" id="viewSlot"></div>'));
    bar.appendChild(fechaControl());
    // Descargar en CSV (17/11): junto a la cápsula de período, como en el HUB
    if (window.CSV) CSV.place(csvTables, csvName, () => M.view(state.tab === 'cali' && canSeeAsociados() ? 'asoc' : state.tab, filtersFor(state.tab)).records); // CSV general: en el encabezado, antes de "Actualizar" (17/11)
    bar.appendChild(multiSelect({
      label: 'Cuenta', allLabel: 'Todas', selected: state.g.cuentas, fullIsAll: true, onChange: renderTab,
      options: M.CUENTAS.map((c) => ({ v: c, t: c, sw: CUENTA_TOP.includes(c) ? cuentaColor(c) : null })),
      quick: [{ label: 'Principales', values: CUENTA_TOP }, { label: 'Otras', values: M.CUENTAS.filter((c) => !CUENTA_TOP.includes(c)) }],
    }));
    // Filtros propios de la subpestaña activa (Lead Rep, Rep, Día de la semana) en la misma barra
    bar.appendChild(h('<span class="f-sep" aria-hidden="true"></span>'));
    bar.appendChild(h('<div class="f-slot" id="tabFilters"></div>'));
    // Filtro puesto desde un gráfico (17/11): píldora del color de lo elegido, con × para quitarlo.
    if (xsel) {
      const col = xColor();
      const chip = h(`<span class="x-chip" style="--xc:${col};--xc-ink:${inkOn(col)}"><span class="x-dot"></span><span class="x-t">${esc(XDIM_NAME[xsel.dim])}<b>${esc(xText())}</b></span><button type="button" aria-label="Quitar el filtro ${esc(xsel.label)}" title="Quitar el filtro">×</button></span>`);
      chip.querySelector('button').addEventListener('click', () => { xsel = null; renderFilters(); renderTabFilters(); renderTab(); });
      bar.appendChild(chip);
    }
    const clear = h('<button class="btn pill" type="button">Limpiar filtros</button>');
    clear.addEventListener('click', () => { const d = DEFAULTS(); state.g = d.g; state.t = d.t; xsel = null; renderFilters(); renderTabFilters(); renderTab(); toast('Filtros restablecidos al estado inicial'); });
    bar.appendChild(clear);
    bar.appendChild(h('<span class="source" id="sourceBadge"></span>'));
  }

  function activeLeadersInPeriod() {
    const tlId = M.getTeamLeaderScopeId ? M.getTeamLeaderScopeId() : null;
    const active = M.activeLeadersForRange ? M.activeLeadersForRange(state.g.from, state.g.to, state.g.cuentas) : [];
    const list = active.length ? active : M.LEADERS;
    return tlId ? list.filter((l) => l.id === tlId) : list;
  }
  function leadOptions() { return activeLeadersInPeriod().map((l) => ({ v: l.id, t: l.name, sw: leaderColor(l.id) })); }
  function repOptions(scope) { return M.REPS.filter((r) => scope.includes(r.lead)).map((r) => ({ v: r.id, t: r.name, sw: r.color })); }

  function renderTabFilters() {
    const box = $('#tabFilters');
    box.innerHTML = '';
    const t = state.t[state.tab];
    const add = (el) => box.appendChild(el);
    const vs = $('#viewSlot');
    vs.innerHTML = '';
    if (EFF.includes(state.tab) && canGrupo()) { vs.appendChild(effSwitch()); vs.appendChild(h('<span class="f-sep" aria-hidden="true"></span>')); }
    if (state.tab === 'cuenta') add(multiSelect({ label: 'Lead Rep', options: leadOptions(), selected: t.leads, onChange: renderTab }));
    if (state.tab === 'grupo') add(multiSelect({ label: 'Lead Rep', options: leadOptions(), selected: t.leads, emptyMeansAll: true, fullIsAll: false, onChange: () => { renderTab(); } }));
    if (state.tab === 'cali') {
      add(multiSelect({ label: 'Líderes Cali', options: leadOptions(), selected: t.leads || (t.leads = new Set()), allLabel: 'Todos (Cali)', onChange: renderTab }));
      if (canSeeAsociados()) {
        add(multiSelect({ label: 'Asociados', options: M.ASSOCIATES.map((a) => ({ v: a.id, t: a.name })), selected: t.asoc || (t.asoc = new Set()), allLabel: 'Todos (Asociados)', onChange: renderTab }));
      }
      add(multiSelect({ label: 'Rep', options: repOptions(t.leads && t.leads.size ? [...t.leads] : ALL_LEADERS()), selected: t.reps, onChange: renderTab }));
    }
    if (state.tab === 'personas') {
      // Líder: varios a la vez. Al cambiarlo se vacía Rep y su lista se rehace con los vendedores de los líderes elegidos (el menú de Líder sigue abierto).
      const repDD = () => multiSelect({ label: 'Rep', options: repOptions(t.leads.size ? [...t.leads] : ALL_LEADERS()), selected: t.reps, onChange: renderTab });
      let repEl = repDD();
      add(multiSelect({ label: 'Líder', options: leadOptions(), selected: t.leads, allLabel: 'Todos los líderes', origin: [...DEFAULTS().t.personas.leads], onChange: () => { t.reps.clear(); const nr = repDD(); repEl.replaceWith(nr); repEl = nr; renderTab(); } }));
      add(repEl);
      add(multiSelect({ label: 'Día de la semana', options: WEEKDAYS_OPTS, selected: state.g.weekdays, onChange: () => { renderFilters(); renderTab(); }, quick: [{ label: 'Lun – Vie', values: [1, 2, 3, 4, 5] }, { label: 'Sábado', values: [6] }, { label: 'Domingo', values: [0] }] }));
    }
    box.title = 'Filtros propios de esta vista';
  }

  // Roles: líder y administrador pueden cambiar entre Personas y Grupo; el vendedor solo ve Personas (sin switch).
  const canGrupo = () => currentUser().role !== 'vendedor';
  const effTab = () => (canGrupo() ? state.eff : 'personas');
  function goTab(id) {
    if (EFF.includes(id)) { state.eff = id; store.set('ts-eff', id); }
    state.tab = id; store.set('ts-tab', id);
    renderSubtabs(); renderTabFilters(); renderTab();
  }
  function renderSubtabs() {
    const nav = $('#subtabs');
    nav.innerHTML = '';
    NAV.forEach((id) => {
      const t = TABS.find((x) => x.id === (id === 'eff' ? effTab() : id));
      const on = id === 'eff' ? EFF.includes(state.tab) : state.tab === id;
      const b = h(`<button role="tab" type="button" aria-selected="${on}" class="${on ? 'active' : ''}">${ICON[t.icon]}<span class="st-l">${t.label}</span></button>`);
      b.addEventListener('click', () => goTab(t.id));
      nav.appendChild(b);
    });
  }

  /**
   * Selector de vista Personas | Grupo con el estilo de la cápsula "Cuenta | Campaña" del HUB (mkt-toggle-capsule, 13/11).
   * La opción elegida va rellena en oscuro; la otra conserva el color de texto normal (el usuario no quiere que se vea gris).
   * Animación del interruptor anterior ("liquid glass"): la píldora oscura se desliza con resorte, al presionar crece y se
   * vuelve lente de vidrio, y se puede arrastrar de un lado al otro con borde elástico.
   */
  function effSwitch() {
    const name = (id) => TABS.find((x) => x.id === id).label;
    const opt = (id, txt) => `<button type="button" role="radio" class="vseg-opt ${state.tab === id ? 'active' : ''}" data-v="${id}" aria-checked="${state.tab === id}" tabindex="${state.tab === id ? 0 : -1}" title="${name(id)}">${txt}</button>`;
    const el = h(`<div class="vseg no-anim" role="radiogroup" aria-label="Vista"><span class="vseg-ind" aria-hidden="true"><span class="vseg-face"></span></span>${opt('personas', 'Personas')}${opt('grupo', 'Grupo')}</div>`);
    const ind = el.querySelector('.vseg-ind');
    const btn = { personas: el.querySelector('[data-v="personas"]'), grupo: el.querySelector('[data-v="grupo"]') };
    let cur = state.tab === 'grupo' ? 'grupo' : 'personas', busy = false, drag = null;
    // Píldora: p = 0 sobre "Personas", 1 sobre "Grupo"; over = estiramiento elástico más allá del borde
    const place = (p, over = 0) => {
      const a = btn.personas, b = btn.grupo;
      const x = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * (p + over);
      const w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * p;
      ind.style.setProperty('--x', x + 'px'); ind.style.setProperty('--w', w + 'px');
    };
    const mark = (v) => Object.entries(btn).forEach(([k, b]) => { const on = k === v; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    // Posición inicial sin animación (cuando ya está en la página) y recolocación si cambia el tamaño (p. ej. al cargar la fuente)
    requestAnimationFrame(() => { place(cur === 'grupo' ? 1 : 0); requestAnimationFrame(() => el.classList.remove('no-anim')); });
    if (window.ResizeObserver) new ResizeObserver(() => { if (!drag) place(cur === 'grupo' ? 1 : 0); }).observe(el);
    const commit = (target) => {
      el.classList.remove('dragging');
      place(target === 'grupo' ? 1 : 0); mark(target);
      if (busy || target === state.tab) return;
      busy = true; cur = target;
      const st = $('#subtabs .active .st-l'); if (st) st.textContent = name(target);
      setTimeout(() => goTab(target), 380); // deja ver el deslizamiento antes de redibujar la vista
    };
    el.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || busy) return;
      const t = e.target.closest('.vseg-opt');
      drag = { id: e.pointerId, x0: e.clientX, from: cur === 'grupo' ? 1 : 0, p: null, target: t ? t.dataset.v : null };
      el.classList.add('pressed'); el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (drag.p == null && Math.abs(dx) < 3) return;
      el.classList.add('dragging');
      const travel = btn.grupo.offsetLeft - btn.personas.offsetLeft || 1;
      const raw = drag.from + dx / travel, p = Math.max(0, Math.min(1, raw));
      const over = raw < 0 ? raw / 8 : raw > 1 ? (raw - 1) / 8 : 0; // borde elástico
      drag.p = p; place(p, over); mark(p > 0.5 ? 'grupo' : 'personas');
    });
    const release = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      setTimeout(() => el.classList.remove('pressed'), 110);
      commit(d.p != null ? (d.p > 0.5 ? 'grupo' : 'personas') : d.target || cur);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', () => { drag = null; el.classList.remove('pressed', 'dragging'); place(cur === 'grupo' ? 1 : 0); mark(cur); });
    // Teclado: Enter/Espacio sobre una opción (clic sin mouse) y flechas para alternar
    el.querySelectorAll('.vseg-opt').forEach((b) => b.addEventListener('click', (e) => { if (e.detail === 0) commit(b.dataset.v); }));
    el.addEventListener('keydown', (e) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); commit(cur === 'grupo' ? 'personas' : 'grupo'); } });
    return el;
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
  // Títulos de ejes como en Looker (pedido del usuario 12/11): X centrado debajo; Y vertical al lado de su eje
  // (izquierdo y derecho), con un punto del color de cada serie que se lee en ese eje.
  const axTitle = (c) => ({ color: c.ink2, fontSize: 11.5, fontWeight: 600 });
  const xTitle = (c, name, gap = 30) => (name ? { name, nameLocation: 'middle', nameGap: gap, nameTextStyle: axTitle(c) } : {});
  // El título del eje es exactamente el nombre de la(s) serie(s) que se leen en él (igual que la leyenda), cada uno con su punto
  // de color; nunca un nombre distinto o combinado, para que no se malinterprete (pedido del usuario 12/11).
  const yTitle = (c, names, side = 0, colors = []) => ((names = [].concat(names || [])).length ? {
    name: names.map((n, k) => (colors[k] ? `{m${k}|●} ` : '') + n).join('    '),
    nameLocation: 'middle', nameRotate: 90, nameGap: Y_GAP,
    nameTextStyle: { ...axTitle(c), rich: Object.fromEntries(colors.map((col, k) => [`m${k}`, { color: col, fontSize: 13 }])) },
  } : {});
  const Y_GAP = 44; // distancia del eje al título (deja lugar a etiquetas como "4,5 mil" o "41:40")
  const Y_SPACE = 66; // margen lateral de la gráfica cuando ese eje lleva título
  // Espacio arriba: solo la leyenda (en pantalla angosta pasa a dos líneas).
  const topFor = (el, hasLegend = true) => (!hasLegend ? 20 : el.clientWidth < 560 ? 70 : 48);
  // Valores sobre cada columna/punto solo si hay espacio (≈ 44 px por día); si no, quedan en el tooltip.
  const roomy = (el, n) => n <= 20 && el.clientWidth / Math.max(n, 1) >= 44;
  const axisFmt = (kind) => (v) => (kind === 'pct' ? NF[Number.isInteger(v) ? 0 : 1].format(v) + '%' : kind === 'dur' ? fmt.dur(v) : v >= 1000 ? NF[1].format(v / 1000).replace(/,0$/, '') + ' mil' : NF[Number.isInteger(v) ? 0 : 1].format(v));

  /**
   * Torta estilo "Monthly activity" (captura 3): segmentos separados y redondeados,
   * % dentro de cada segmento, número grande al centro y crecimiento al pasar el mouse.
   */
  function donut(el, items, center) {
    const c = C();
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    const hole = s * 0.50 * 0.86, txtLen = String(center.value || '').length || 1;
    const big = Math.round(Math.max(11, Math.min(24, s * 0.11, hole / (0.62 * txtLen))));
    const valFmt = center.fmt || ((v) => fmt.int(v));
    const ch = mk(el, {
      ...base(c),
      animationDuration: 700, animationEasing: 'cubicOut',
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color}"></i>${esc(p.name)}</div><div class="r"><span>${center.metric}</span><b>${valFmt(p.value)}</b></div><div class="r"><span>Participación</span><b>${fmt.pct(p.percent)}</b></div></div>` },
      graphic: [
        { type: 'text', left: 'center', top: '40%', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        { type: 'text', left: 'center', top: '56%', style: { text: center.label, fontSize: 11, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
      ],
      series: [{
        type: 'pie', radius: ['50%', '80%'], center: ['50%', '50%'], padAngle: 3, minAngle: 2, avoidLabelOverlap: false,
        itemStyle: { borderRadius: 10 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 5 ? Math.round(p.percent) + '%' : ''), fontSize: 11.5, fontWeight: 700 },
        labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 8, itemStyle: { shadowBlur: 18, shadowColor: 'rgba(0,0,0,.26)' }, label: { show: true, fontSize: 13, formatter: (p) => fmt.pct(p.percent) } },
        // center.dim: la torta filtra al hacer clic (17/11); con filtro de su dimensión, las demás porciones se atenúan.
        data: items.map((it) => ({ name: it.name, key: it.key, value: it.value, itemStyle: { color: it.color, opacity: xOpacity(center.dim, it.key) }, label: { color: inkOn(it.color) } })),
      }],
    });
    if (center.dim) ch.on('click', (p) => { if (p.data && p.data.key != null) setX(center.dim, p.data.key, p.name); });
    return ch;
  }

  /** Miniatura con aro del color de la persona: foto si existe; si no, círculo glass con silueta (vendedores). */
  window.__AV_PERSON_SVG = ICON.person;
  const miniAvatar = (photo, ring) => `<span class="mini-av ${photo ? '' : 'ph'}" style="--ring:${ring}">${photo ? `<img src="${esc(photo)}" alt="" onerror="var p=this.parentElement;if(p){p.classList.add('ph');p.innerHTML=window.__AV_PERSON_SVG||'';}">` : ICON.person}</span>`;

  /**
   * Tabla bajo la torta con las MISMAS columnas de la tabla de Looker (pedido del usuario 13/11, igual que en Fastgem).
   * cols: [{ t: título de Looker, cell: (r) => html }] (la 1.ª es el nombre) · rows: [{ name, color, photo, slice, minor, r }] · foot: [html…]
   * Al pasar el mouse por una fila se resalta su porción de la torta.
   */
  const pctT = (v) => (v == null ? '—' : NF_TRIM.format(v) + ' %'); // como Looker: 24,6 % · 100 % · 5,56 %
  function donutTable(box, chart, { cols, rows, foot, dim }) {
    box.innerHTML = `<table class="tbl dl-tbl"><thead><tr>${cols.map((c, j) => `<th class="${j ? 'r' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr data-slice="${row.slice}" ${dim && row.key != null ? xAttr(dim, row.key, row.label || row.name, row.minor ? 'minor' : '') : `class="${row.minor ? 'minor' : ''}"`}>${cols.map((c, j) => (j ? `<td class="r num">${c.cell(row.r)}</td>` : `<td><span class="nm-cell">${row.photo ? miniAvatar(row.photo, row.color) : `<span class="sw-dot" style="background:${row.color}"></span>`}<span title="${esc(row.name)}">${esc(row.name)}</span></span></td>`)).join('')}</tr>`).join('')}</tbody>
      ${foot ? `<tfoot><tr>${foot.map((f, j) => `<td class="${j ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
    box.querySelectorAll('tbody tr').forEach((tr) => {
      const i = +tr.dataset.slice;
      if (i < 0) return;
      tr.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      tr.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }

  /** Leyenda tipo lista (captura 3); al pasar el mouse por una fila se resalta su segmento. (Ya no se usa en las tortas: ver donutTable.) */
  function donutLegend(box, chart, rows, total, unit, dec = 1) {
    const withPh = rows.some((r) => r.photo);
    box.innerHTML = `<div class="dl ${withPh ? 'with-ph' : ''}">${rows.map((r) => `<div class="dl-row ${r.minor ? 'minor' : ''}" data-slice="${r.slice}">${r.photo ? miniAvatar(r.photo, r.color) : `<span class="dot" style="background:${r.color}"></span>`}<span class="nm">${esc(r.name)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span><span class="val">${fmt.int(r.value)}</span><span class="pct">${fmt.pct((r.value / (total || 1)) * 100, dec)}</span></div>`).join('')}
      <div class="dl-total"><span>Total</span><span>${fmt.int(total)} ${unit}</span></div></div>`;
    box.querySelectorAll('.dl-row').forEach((row) => {
      const i = +row.dataset.slice;
      row.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      row.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }

  /**
   * Gráfico combinado como el original de Looker: barras Answered + Ventas y línea % Conv. sales.
   * Ventas lleva su valor sobre la barra y la línea muestra el % de cada día.
   */
  function comboChart(el, dates, d, { custom = false, salesDash = !custom } = {}) {
    const c = C();
    const ca = cv('--c-answered'), cvn = cv('--c-ventas'), cc = cv('--c-conv'), ccu = cv('--c-conv-custom');
    const grad = (col) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.72) }]);
    const maxPct = Math.max(...d.conv.filter((v) => v != null), ...(custom ? d.convCustom.filter((v) => v != null) : []), 1);
    // En Grupo (custom) el original tiene % Conv. sales continua y % Conv. custom. punteada.
    const legendData = custom
      ? [{ name: 'Answered', icon: 'roundRect' }, { name: 'Ventas', icon: 'roundRect' }, { name: '% Conv. sales' }, { name: '% Conv. custom.' }]
      : [{ name: '% Conv. sales' }, { name: 'Answered', icon: 'roundRect' }, { name: 'Ventas', icon: 'roundRect' }];
    const ch = mk(el, {
      ...base(c),
      animationDuration: 700,
      legend: { top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, textStyle: { color: c.ink2, fontSize: 12.5 }, data: legendData },
      // Títulos de ejes pedidos por el usuario (12/11) aunque Looker no los tenga aquí: X "Fecha"; Y con los nombres exactos de la leyenda.
      grid: { left: Y_SPACE, right: Y_SPACE, top: topFor(el), bottom: 52 },
      tooltip: {
        ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(cc.startsWith('#') ? cc : '#6a1b9a', 0.06) } },
        formatter: (ps) => {
          const i = ps[0].dataIndex;
          return `<div class="chart-tip"><div class="t">${xTip(dates[i])}</div>
            <div class="r"><span><i style="background:${ca}"></i>Answered</span><b>${fmt.int(d.answered[i])}</b></div>
            <div class="r"><span><i style="background:${cvn}"></i>Ventas</span><b>${fmt.int(d.ventas[i])}</b></div>
            <div class="r"><span><i style="background:${cc}"></i>% Conv. sales</span><b>${fmt.pct(d.conv[i], 2)}</b></div>
            ${custom ? `<div class="r"><span><i style="background:${ccu}"></i>% Conv. custom.</span><b>${fmt.pct(d.convCustom[i], 2)}</b></div>` : ''}</div>`;
        },
      },
      xAxis: { type: 'category', data: dates.map(xLab), ...xTitle(c, 'Fecha', 34), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5, margin: 12, hideOverlap: true } },
      yAxis: [
        { type: 'value', ...yTitle(c, ['Answered', 'Ventas'], 0, [ca, cvn]), splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt('int') }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
        { type: 'value', ...yTitle(c, custom ? ['% Conv. sales', '% Conv. custom.'] : ['% Conv. sales'], 1, custom ? [cc, ccu] : [cc]), min: 0, max: Math.ceil((maxPct * 1.35) / 4) * 4, interval: Math.ceil((maxPct * 1.35) / 4), axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => NF[0].format(v) + '%' }, splitLine: { show: false } },
      ],
      series: [
        {
          id: 'ans', name: 'Answered', type: 'bar', data: d.answered, barMaxWidth: 26, barGap: '12%', barCategoryGap: '34%', itemStyle: { color: grad(ca), borderRadius: [7, 7, 2, 2] }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(ca, 0.4) } },
          // Valor de cada columna dentro de la barra, en su base (así no choca con las etiquetas de la línea de %).
          // Siempre visible (pedido del usuario 17/11): si la barra es más angosta que el número, va vertical (BarLabels.fitBars).
          label: { show: true, position: 'insideBottom', distance: 8, color: inkOn(ca), fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value ? fmt.int(p.value) : '') },
        },
        {
          id: 'ven', name: 'Ventas', type: 'bar', data: d.ventas, barMaxWidth: 26, itemStyle: { color: grad(cvn), borderRadius: [7, 7, 2, 2] }, emphasis: { focus: 'series' },
          label: { show: true, position: 'top', distance: 4, color: c.ink2, fontSize: 11, fontWeight: 700, formatter: (p) => (p.value ? fmt.int(p.value) : '') },
        },
        {
          name: '% Conv. sales', type: 'line', yAxisIndex: 1, data: d.conv, smooth: 0.35, z: 5,
          lineStyle: { width: 2.5, type: salesDash ? [7, 5] : 'solid', color: cc }, symbol: 'circle', symbolSize: 9, itemStyle: { color: cc, borderColor: c.surface, borderWidth: 2 },
          label: { show: dates.length <= 20, position: 'top', distance: 8, formatter: (p) => fmt.pct(p.value, 2), color: c.ink, fontSize: 11, fontWeight: 600, backgroundColor: c.surface, borderColor: alpha(cc.startsWith('#') ? cc : '#6a1b9a', 0.35), borderWidth: 1, borderRadius: 6, padding: [2, 6] },
          labelLayout: { hideOverlap: true },
          emphasis: { focus: 'series', scale: 1.4 },
        },
        ...(custom ? [{
          name: '% Conv. custom.', type: 'line', yAxisIndex: 1, data: d.convCustom, smooth: 0.35, z: 4,
          lineStyle: { width: 2.2, type: [7, 5], color: ccu }, symbol: 'circle', symbolSize: 8, itemStyle: { color: ccu, borderColor: c.surface, borderWidth: 2 },
          emphasis: { focus: 'series', scale: 1.4 },
        }] : []),
      ],
    });
    if (window.BarLabels) BarLabels.fitBars(ch, ['ans', 'ven'], { font: 10.5, inkOut: c.ink, halo: c.surface, text: (id, i) => { const v = id === 'ans' ? d.answered[i] : d.ventas[i]; return v ? fmt.int(v) : ''; } });
    return ch;
  }

  /**
   * Gráfico diario mixto (barras + líneas, uno o dos ejes) con el mismo lenguaje visual que comboChart.
   * Se usa para los combinados de Looker que no son Answered/Ventas/Conversión.
   * defs: [{ key, name, type:'bar'|'line', data, color, axis: 0|1, kind, labels }] · axes: [{ kind }, { kind }?]
   */
  function mixChart(el, dates, defs, axes, { xName = '', axisTitles = false } = {}) {
    const c = C();
    const grad = (col) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.72) }]);
    const ch = mk(el, {
      ...base(c),
      animationDuration: 700,
      legend: { top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, textStyle: { color: c.ink2, fontSize: 12.5 }, data: defs.map((d) => (d.type === 'bar' ? { name: d.name, icon: 'roundRect' } : { name: d.name })) },
      grid: { left: axisTitles ? Y_SPACE : 52, right: axes.length > 1 ? (axisTitles ? Y_SPACE : 58) : 16, top: topFor(el), bottom: xName ? 50 : 30 },
      tooltip: {
        ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(defs[0].color, 0.06) } },
        formatter: (ps) => { const i = ps[0].dataIndex; return `<div class="chart-tip"><div class="t">${xTip(dates[i])}</div>${defs.map((d) => `<div class="r"><span><i style="background:${d.color}"></i>${d.name}</span><b>${d.data[i] == null ? '—' : fv(d.key, d.data[i], d.kind)}</b></div>`).join('')}</div>`; },
      },
      xAxis: { type: 'category', data: dates.map(xLab), ...xTitle(c, xName, 34), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5, margin: 12, hideOverlap: true } },
      yAxis: axes.map((a, i) => {
        // Duraciones: marcas cada 5 min (como en Looker) mientras el máximo no pase de 30 min.
        const mx = Math.max(0, ...defs.filter((d) => (d.axis || 0) === i).flatMap((d) => d.data.filter((v) => v != null)));
        const durTicks = a.kind === 'dur' && mx <= 1800 ? { interval: 300, max: Math.ceil((mx * 1.1) / 300) * 300 || 300 } : {};
        return { type: 'value', ...(axisTitles ? yTitle(c, defs.filter((d) => (d.axis || 0) === i).map((d) => d.name), i, defs.filter((d) => (d.axis || 0) === i).map((d) => d.color)) : {}), min: 0, splitNumber: 4, ...durTicks, axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(a.kind) }, splitLine: i === 0 ? { lineStyle: { color: c.grid, type: [4, 4] } } : { show: false } };
      }),
      series: defs.map((d) => {
        // Etiquetas como Looker: con 2 decimales se quitan los ceros finales (12,9 y no 12,90); con 1 decimal se deja fijo (7,0).
        const lbl = (p) => (p.value == null ? '' : d.kind === 'n2' ? NF_TRIM.format(p.value) : fv(d.key, p.value, d.kind));
        if (d.type === 'bar') return {
          id: 'mb-' + d.key, name: d.name, type: 'bar', yAxisIndex: d.axis || 0, data: d.data, barMaxWidth: 34, barCategoryGap: '30%',
          itemStyle: { color: grad(d.color), borderRadius: [7, 7, 2, 2] }, emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(d.color, 0.4) } },
          // Valor de la barra en su base: así no choca con las etiquetas de las líneas, que van cerca del tope.
          // Siempre visible (17/11): con muchos días o barras angostas va vertical (BarLabels.fitBars).
          label: { show: d.labels !== false, position: d.labelPos || 'insideBottom', distance: 8, color: inkOn(d.color), fontSize: 11, fontWeight: 700, formatter: lbl },
        };
        return {
          name: d.name, type: 'line', yAxisIndex: d.axis || 0, data: d.data, smooth: 0.3, z: 5, connectNulls: false,
          lineStyle: { width: 2.5, color: d.color, type: d.dash ? [7, 5] : 'solid' }, symbol: 'circle', symbolSize: 8, itemStyle: { color: d.color, borderColor: c.surface, borderWidth: 2 },
          label: { show: d.labels !== false && dates.length <= 20, position: 'top', distance: 8, formatter: lbl, color: c.ink, fontSize: 11, fontWeight: 600, backgroundColor: c.surface, borderColor: alpha(d.color, 0.4), borderWidth: 1, borderRadius: 6, padding: [2, 6] },
          labelLayout: { hideOverlap: true },
          emphasis: { focus: 'series', scale: 1.4 },
        };
      }),
    });
    const bars = defs.filter((d) => d.type === 'bar' && d.labels !== false);
    if (window.BarLabels && bars.length) BarLabels.fitBars(ch, bars.map((d) => 'mb-' + d.key), { font: 11, inkOut: c.ink, halo: c.surface, text: (id, i) => { const d = bars.find((b) => 'mb-' + b.key === id); const v = d.data[i]; return v == null ? '' : d.kind === 'n2' ? NF_TRIM.format(v) : fv(d.key, v, d.kind); } });
    return ch;
  }

  function hbars(el, cats, values, { key, color, kind }) {
    const c = C();
    const col = color || metricColor(key, c);
    return mk(el, {
      ...base(c),
      grid: { left: 8, right: 64, top: 4, bottom: 4, containLabel: true },
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => `<div class="chart-tip"><div class="t">${esc(p.name)}</div><div class="r"><span>${MET[key].label}</span><b>${fv(key, p.value, kind)}</b></div></div>` },
      xAxis: { type: 'value', show: false },
      yAxis: { type: 'category', inverse: true, data: cats, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: c.ink2, fontSize: 12 } },
      series: [{ type: 'bar', data: values, barMaxWidth: 16, itemStyle: { color: col, borderRadius: [0, 4, 4, 0] }, label: { show: true, position: 'right', color: c.ink, fontSize: 12, fontWeight: 600, formatter: (p) => fv(key, p.value, kind) }, showBackground: true, backgroundStyle: { color: alpha(c.grid.startsWith('#') ? c.grid : '#e1e0d9', 0.45), borderRadius: [0, 4, 4, 0] } }],
    });
  }

  /**
   * Barras agrupadas horizontales por categoría (ejes invertidos para evitar colapso de etiquetas).
   * defs: [{ key, name, data, color, axis: 0|1, kind }] · axes: [{ kind }, { kind }?]
   */
  function groupedBars(el, cats, defs, axes, { xName = '', dim = null } = {}) {
    if (!el) return null;
    if (window.echarts) echarts.dispose(el);
    const c = C();
    const grad = (col) => new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: alpha(col, 0.72) }, { offset: 1, color: col }]);
    const targetH = Math.max(350, cats.length * 34 + (axes.length > 1 ? 96 : 72));
    el.style.height = `${targetH}px`;
    const hasTwo = axes.length > 1;
    const ch = mk(el, {
      ...base(c),
      animationDuration: 550,
      legend: { top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, icon: 'roundRect', textStyle: { color: c.ink2, fontSize: 12.5 } },
      grid: { left: 12, right: 54, top: hasTwo ? 64 : 40, bottom: 32, containLabel: true },
      tooltip: {
        ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(defs[0].color, 0.06) } },
        formatter: (ps) => { const i = ps[0].dataIndex; return `<div class="chart-tip"><div class="t">${esc(cats[i])}</div>${defs.map((d) => `<div class="r"><span><i style="background:${d.color}"></i>${d.name}</span><b>${fv(d.key, d.data[i], d.kind)}</b></div>`).join('')}</div>`; },
      },
      yAxis: {
        type: 'category', inverse: true, data: cats,
        axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } },
        axisLabel: { color: c.ink2, fontSize: 11.5, interval: 0, margin: 10, formatter: (s) => (s.length > 24 ? s.slice(0, 23) + '…' : s) },
      },
      xAxis: axes.map((a, i) => ({
        type: 'value',
        position: i === 0 ? 'bottom' : 'top',
        name: defs.filter((d) => (d.axis || 0) === i).map((d) => d.name).join(' / '),
        nameLocation: 'middle',
        nameGap: i === 0 ? 22 : 20,
        nameTextStyle: { color: defs.find((d) => (d.axis || 0) === i)?.color || c.muted, fontSize: 11, fontWeight: 600 },
        splitNumber: 4,
        axisLabel: { color: c.muted, fontSize: 10.5, formatter: axisFmt(a.kind) },
        splitLine: i === 0 ? { lineStyle: { color: c.grid, type: [4, 4] } } : { show: false },
      })),
      series: defs.map((d) => ({
        name: d.name, type: 'bar', xAxisIndex: d.axis || 0,
        data: d.data.map((v, i) => ({ value: v, itemStyle: { opacity: cats[i] === 'Otros' ? 0.78 : xOpacity(dim, cats[i]) } })),
        barMaxWidth: 14, barGap: '16%', barCategoryGap: '28%',
        itemStyle: { color: grad(d.color), borderRadius: [2, 7, 7, 2] },
        emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(d.color, 0.4) } },
        label: { show: true, position: 'right', distance: 5, color: c.ink2, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value ? fv(d.key, p.value, d.kind) : '') },
      })),
    });
    if (dim) {
      ch.setOption({ yAxis: { triggerEvent: true } });
      ch.on('click', (p) => { const v = p.componentType === 'yAxis' ? p.value : p.componentType === 'series' ? cats[p.dataIndex] : null; if (v != null && v !== 'Otros') setX(dim, v); });
    }
    return ch;
  }

  /** Barra Mano + Lupa (zoom/pan) reutilizable para todos los gráficos de dispersión/burbujas. */
  function attachScatterPanZoom(el, ch) {
    if (!el || !ch) return;
    let dz = { x0: 0, x1: 100, y0: 0, y1: 100 };
    let handOn = false;
    ch.setOption({
      dataZoom: [
        { id: 'dzX', type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: false, moveOnMouseWheel: false, start: 0, end: 100 },
        { id: 'dzY', type: 'inside', yAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: false, moveOnMouseWheel: false, start: 0, end: 100 },
      ],
    });
    const applyDz = () => {
      ch.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: dz.x0, end: dz.x1 });
      ch.dispatchAction({ type: 'dataZoom', dataZoomIndex: 1, start: dz.y0, end: dz.y1 });
    };
    ch.on('datazoom', () => {
      const opt = ch.getOption();
      const zx = opt?.dataZoom?.[0], zy = opt?.dataZoom?.[1];
      if (zx && zx.start != null && zx.end != null) { dz.x0 = zx.start; dz.x1 = zx.end; }
      if (zy && zy.start != null && zy.end != null) { dz.y0 = zy.start; dz.y1 = zy.end; }
    });
    const zoomStep = (factor) => {
      const cx = (dz.x0 + dz.x1) / 2, cy = (dz.y0 + dz.y1) / 2;
      const sx = Math.min(100, Math.max(8, (dz.x1 - dz.x0) * factor));
      const sy = Math.min(100, Math.max(8, (dz.y1 - dz.y0) * factor));
      dz.x0 = Math.max(0, cx - sx / 2); dz.x1 = Math.min(100, dz.x0 + sx);
      if (dz.x1 === 100) dz.x0 = Math.max(0, 100 - sx);
      dz.y0 = Math.max(0, cy - sy / 2); dz.y1 = Math.min(100, dz.y0 + sy);
      if (dz.y1 === 100) dz.y0 = Math.max(0, 100 - sy);
      applyDz();
    };

    const tools = el.closest('.card')?.querySelector('.card-tools');
    if (tools) {
      tools.querySelector('.ts-pz-tools')?.remove();
      const bar = document.createElement('div');
      bar.className = 'ts-pz-tools';
      bar.innerHTML = `
        <button type="button" class="ts-pz-btn" data-pz="hand" title="Mano: arrastrar para mover"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg></button>
        <button type="button" class="ts-pz-btn" data-pz="in" title="Acercar (Lupa +)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg></button>
        <button type="button" class="ts-pz-btn" data-pz="out" title="Alejar (Lupa -)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg></button>
        <button type="button" class="ts-pz-btn" data-pz="reset" title="Restablecer vista"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg></button>`;
      const handBtn = bar.querySelector('[data-pz="hand"]');
      handBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handOn = !handOn;
        handBtn.classList.toggle('on', handOn);
        el.dataset.pzHand = handOn ? '1' : '0';
        el.style.cursor = handOn ? 'grab' : '';
      });
      bar.querySelector('[data-pz="in"]').addEventListener('click', (e) => { e.stopPropagation(); zoomStep(0.72); });
      bar.querySelector('[data-pz="out"]').addEventListener('click', (e) => { e.stopPropagation(); zoomStep(1 / 0.72); });
      bar.querySelector('[data-pz="reset"]').addEventListener('click', (e) => {
        e.stopPropagation();
        dz = { x0: 0, x1: 100, y0: 0, y1: 100 };
        applyDz();
      });
      tools.insertBefore(bar, tools.firstChild);
    }

    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (!handOn || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, dz: { ...dz } };
      el.style.cursor = 'grabbing';
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const w = Math.max(120, el.clientWidth - 90), h = Math.max(120, el.clientHeight - 80);
      const spanX = drag.dz.x1 - drag.dz.x0, spanY = drag.dz.y1 - drag.dz.y0;
      const shiftX = -((e.clientX - drag.x) / w) * spanX;
      const shiftY = ((e.clientY - drag.y) / h) * spanY;
      dz.x0 = Math.max(0, Math.min(100 - spanX, drag.dz.x0 + shiftX)); dz.x1 = dz.x0 + spanX;
      dz.y0 = Math.max(0, Math.min(100 - spanY, drag.dz.y0 + shiftY)); dz.y1 = dz.y0 + spanY;
      applyDz();
    });
    const endDrag = () => { if (drag) { drag = null; el.style.cursor = handOn ? 'grab' : ''; } };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  /** Burbujas por cuenta: relleno sólido con el color de la cuenta y aro del color de la superficie. */
  function bubbleChart(el, pts, { xName, yName, xKey, yKey, tip, dim = null }) {
    const c = C();
    const avg = (k) => pts.reduce((s, p) => s + p[k], 0) / (pts.length || 1);
    const xMid = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
    const ch = mk(el, {
      ...base(c),
      animationDuration: 700,
      grid: { left: Y_SPACE, right: 24, top: topFor(el, false), bottom: 50 },
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => tip(pts[p.dataIndex]) },
      xAxis: { type: 'value', min: 0, ...xTitle(c, xName, 32), axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(MET[xKey].kind) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } }, axisLine: { lineStyle: { color: c.axis } }, axisTick: { show: false } },
      yAxis: { type: 'value', min: 0, ...yTitle(c, yName), axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(MET[yKey].kind) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [{
        type: 'scatter',
        labelLayout: { hideOverlap: true, moveOverlap: 'shiftY' },
        data: pts.map((p) => ({
          value: [p.x, p.y], name: p.name, symbolSize: Math.round(Math.min(52, Math.max(20, p.size || 24))),
          itemStyle: { color: p.color, opacity: xOpacity(dim, p.name, p.y > 0 ? 0.92 : 0.55), borderColor: c.surface, borderWidth: 2, shadowBlur: 10, shadowColor: alpha(p.color, 0.35) },
          label: { show: p.y > 0, position: p.x > xMid ? 'left' : 'right', distance: 8, formatter: p.name, color: c.ink2, fontSize: 11.5, fontWeight: 600 },
        })),
        emphasis: { scale: 1.12, focus: 'self', itemStyle: { opacity: 1, shadowBlur: 18 } },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: c.axis, type: [5, 5], width: 1 }, label: { show: true, color: c.muted, fontSize: 10, formatter: 'Prom.' }, data: [{ xAxis: avg('x') }, { yAxis: avg('y') }] },
      }],
    });
    if (dim) ch.on('click', (p) => { if (el.dataset.pzHand === '1') return; if (p.componentType === 'series' && pts[p.dataIndex]) setX(dim, pts[p.dataIndex].name); });
    attachScatterPanZoom(el, ch);
    return ch;
  }

  /** Burbuja "glass": relleno translúcido + contorno del color de la persona (listo para foto). */
  const glassItem = (ring, c) => ({
    color: new echarts.graphic.RadialGradient(0.35, 0.3, 0.85, [{ offset: 0, color: 'rgba(255,255,255,0.92)' }, { offset: 0.6, color: alpha(ring, 0.18) }, { offset: 1, color: alpha(ring, 0.32) }]),
    borderColor: ring, borderWidth: 3, shadowBlur: 14, shadowColor: alpha(ring, 0.4), opacity: 1,
  });

  function glassTip({ name, role, ring, chip, mini, photo }) {
    return `<div class="glass-tip" style="--tip-ring:${ring}"><div class="photo ${photo ? 'has-img' : ''}">${photo ? `<img src="${esc(photo)}" alt="" onerror="var p=this.parentElement;if(p){p.classList.remove('has-img');p.innerHTML=window.__AV_PERSON_SVG||'';}">` : ICON.person}</div><div class="ring"></div>
      <div class="shade"><div class="nm">${esc(name)}</div><div class="rl">${esc(role)}</div>
      ${mini ? `<div class="mini">${mini.map(([l, v]) => `<span>${l}<b>${v}</b></span>`).join('')}</div>` : ''}
      <div class="row"><span class="rl">${chip[0]}</span><span class="chip">${chip[1]}</span></div></div></div>`;
  }

  const _circleImgCache = new Map();
  function toCirclePhoto(url) {
    if (!url) return Promise.resolve(null);
    if (_circleImgCache.has(url)) return _circleImgCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      if (!/^data:/i.test(url)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const s = 128;
          const cvEl = document.createElement('canvas');
          cvEl.width = s; cvEl.height = s;
          const ctx = cvEl.getContext('2d');
          ctx.beginPath();
          ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
          const scale = Math.max(s / iw, s / ih);
          const dw = iw * scale, dh = ih * scale;
          ctx.drawImage(img, (s - dw) / 2, (s - dh) / 2, dw, dh);
          resolve(cvEl.toDataURL('image/png'));
        } catch (_) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    _circleImgCache.set(url, p);
    return p;
  }

  // dim: cada círculo filtra la sección al hacer clic (17/11); p.key = lo que se filtra (si no, p.name).
  function scatterGlass(el, pts, { xKey, yKey, xName, yName, labelTop = 6, labels = true, tip, zero = false, dim = null }) {
    const c = C();
    const top = labels ? [...pts].sort((a, b) => b.y - a.y).slice(0, labelTop).map((p) => p.name) : [];
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    const allNonNeg = x0 >= 0 && y0 >= 0;
    const plotW = Math.max(el.clientWidth || 460, 260) - 90;
    const plotH = Math.max(el.clientHeight || 280, 180) - 82;
    const offsets = pts.map(() => [0, 0]);
    const pxPos = pts.map((p) => [
      ((p.x - (allNonNeg ? 0 : x0)) / ((x1 - (allNonNeg ? 0 : x0)) || 1)) * plotW,
      ((p.y - (allNonNeg ? 0 : y0)) / ((y1 - (allNonNeg ? 0 : y0)) || 1)) * plotH
    ]);
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const ax = pxPos[i][0] + offsets[i][0], ay = pxPos[i][1] - offsets[i][1];
          const bx = pxPos[j][0] + offsets[j][0], by = pxPos[j][1] - offsets[j][1];
          const dx = bx - ax, dy = by - ay;
          const dist = Math.hypot(dx, dy);
          const minD = Math.max(36, ((pts[i].size + pts[j].size) * 0.5) + 8);
          if (dist < minD) {
            const ang = dist > 0.5 ? Math.atan2(dy, dx) : ((i + j) % 2 === 0 ? 0.35 : -2.4);
            const push = (minD - dist) * 0.55;
            const px = Math.cos(ang) * push, py = Math.sin(ang) * push;
            offsets[i][0] -= px; offsets[i][1] += py;
            offsets[j][0] += px; offsets[j][1] -= py;
          }
        }
      }
    }
    const op = (p) => xOpacity(dim, p.key ?? p.name);
    const szOf = (p) => Math.round(Math.min(52, Math.max(24, p.size || 32)));
    const buildScatterData = (circleMap) => pts.map((p, idx) => {
      const cUrl = circleMap && p.photo ? circleMap.get(p.photo) : null;
      const off = [Math.round(offsets[idx][0]), Math.round(offsets[idx][1])];
      const sz = szOf(p);
      return {
        value: [p.x, p.y], name: p.name, symbolSize: cUrl ? sz - 4 : sz, symbolOffset: off,
        ...(cUrl ? { symbol: 'image://' + cUrl, itemStyle: { opacity: op(p) } } : { itemStyle: { ...glassItem(p.ring, c), opacity: op(p) } }),
        label: { show: labels && top.includes(p.name), position: p.x > (x0 + x1) / 2 ? 'left' : 'right', distance: 8, formatter: p.short || p.name, color: c.ink2, fontSize: 11, fontWeight: 600 }
      };
    });
    const buildRingData = (circleMap) => pts.map((p, idx) => {
      const cUrl = circleMap && p.photo ? circleMap.get(p.photo) : null;
      const off = [Math.round(offsets[idx][0]), Math.round(offsets[idx][1])];
      return { value: [p.x, p.y], name: p.name, symbolSize: szOf(p), symbolOffset: off, itemStyle: cUrl ? { color: 'rgba(0,0,0,0)', borderColor: p.ring, borderWidth: 3, shadowBlur: 12, shadowColor: alpha(p.ring, 0.45), opacity: op(p) } : { opacity: 0 } };
    });

    const ch = mk(el, {
      ...base(c),
      grid: { left: Y_SPACE + 6, right: 32, top: Math.max(28, topFor(el, false)), bottom: 54 },
      tooltip: { trigger: 'item', confine: true, appendToBody: true, backgroundColor: 'transparent', borderWidth: 0, padding: 0, extraCssText: 'box-shadow:none;', formatter: (p) => tip(pts[p.dataIndex]) },
      xAxis: { type: 'value', ...(zero || allNonNeg ? { min: 0, boundaryGap: [0, '12%'] } : { scale: true, boundaryGap: ['22%', '22%'] }), ...xTitle(c, xName, 32), axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true, formatter: axisFmt(MET[xKey].kind) }, splitLine: { lineStyle: { color: c.grid } }, axisLine: { lineStyle: { color: c.axis } } },
      yAxis: { type: 'value', ...(zero || allNonNeg ? { min: 0, boundaryGap: [0, '14%'] } : { scale: true, boundaryGap: ['22%', '22%'] }), ...yTitle(c, yName), axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true, formatter: axisFmt(MET[yKey].kind) }, splitLine: { lineStyle: { color: c.grid } } },
      series: [{
        type: 'scatter',
        labelLayout: { hideOverlap: true },
        data: buildScatterData(null),
        emphasis: { scale: pts.some((p) => p.photo) ? false : 1.15, itemStyle: { shadowBlur: 22 } },
      }, ...(pts.some((p) => p.photo) ? [{
        type: 'scatter', z: 3,
        data: buildRingData(null),
        emphasis: { scale: false, itemStyle: { borderWidth: 4.5, shadowBlur: 24 } },
      }] : [])],
    });
    const photoUrls = [...new Set(pts.map((p) => p.photo).filter(Boolean))];
    if (photoUrls.length) {
      Promise.all(photoUrls.map(async (u) => [u, await toCirclePhoto(u)])).then((entries) => {
        if (!el.isConnected) return;
        const circleMap = new Map(entries);
        ch.setOption({ series: [{ data: buildScatterData(circleMap) }, { data: buildRingData(circleMap) }] });
      });
    }
    if (dim) ch.on('click', (p) => { if (el.dataset.pzHand === '1') return; const pt = p.componentType === 'series' && pts[p.dataIndex]; if (pt) setX(dim, pt.key ?? pt.name, pt.short || pt.name); });
    attachScatterPanZoom(el, ch);
    return ch;
  }

  /**
   * Áreas apiladas por día. Leyenda interactiva (pedido del usuario 13/11, igual que en Fastgem): clic en un líder lo
   * oculta o lo muestra, como en las barras; el total de arriba se recalcula con los visibles (serie "tot" invisible).
   */
  // sel: { nombre: false } para las series ocultas. sideLegend (17/11, como "Ventas" de Fastgem): los líderes se marcan en
  // la tarjeta "Lead Rep" de la derecha, la leyenda de la gráfica se oculta y ch._setSel(sel) recalcula el total.
  function stackedArea(el, dates, series, { xName = '', yName = 'Ventas', sel = {}, sideLegend = false } = {}) {
    const c = C();
    const showTot = roomy(el, dates.length);
    const totals = (s0 = {}) => dates.map((_, i) => series.reduce((t, s) => t + (s0[s.name] === false ? 0 : s.data[i] || 0), 0));
    const ch = mk(el, {
      ...base(c),
      legend: { show: !sideLegend, top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, icon: 'roundRect', textStyle: { color: c.ink2, fontSize: 12.5 }, inactiveColor: c.hair, data: series.map((s) => s.name), selected: { ...sel } },
      grid: { left: Y_SPACE - 6, right: 12, top: sideLegend ? 26 : topFor(el), bottom: 28 },
      tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => { ps = ps.filter((p) => p.seriesId !== 'tot'); if (!ps.length) return ''; const idx = ps[0].dataIndex; let tot = 0; let rows = ps.map((p) => { tot += p.value || 0; return `<div class="r"><span><i style="background:${p.color}"></i>${esc(p.seriesName)}</span><b>${fmt.int(p.value)}</b></div>`; }).join(''); return `<div class="chart-tip"><div class="t">${xTip(dates[idx])}</div>${rows}<div class="r"><span>Total</span><b>${fmt.int(tot)}</b></div></div>`; } },
      xAxis: { type: 'category', boundaryGap: false, data: dates.map(xLab), ...xTitle(c, xName, 32), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true } },
      yAxis: { type: 'value', ...yTitle(c, yName), splitNumber: 3, axisLabel: { color: c.muted, fontSize: 11 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [
        ...series.map((s) => ({ name: s.name, type: 'line', stack: 'v', data: s.data,
          smooth: 0.3, smoothMonotone: 'x', symbol: 'circle', symbolSize: 7, showSymbol: false, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color, borderColor: c.surface, borderWidth: 2 }, areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(s.color, 0.38) }, { offset: 1, color: alpha(s.color, 0.12) }]) }, emphasis: { focus: 'series' } })),
        // Total del día encima del área (suma de los líderes visibles).
        { id: 'tot', name: 'Total', type: 'line', data: totals(sel), smooth: 0.3, smoothMonotone: 'x', z: 10, silent: true, tooltip: { show: false },
          lineStyle: { opacity: 0 }, symbol: 'circle', symbolSize: 7, showSymbol: showTot, itemStyle: { color: c.surface, borderColor: c.axis, borderWidth: 2 },
          label: { show: showTot, position: 'top', distance: 6, color: c.ink, fontSize: 11, fontWeight: 700, formatter: (p) => fmt.int(p.value) }, labelLayout: { hideOverlap: true } },
      ],
    });
    ch.on('legendselectchanged', (e) => ch.setOption({ series: [{ id: 'tot', data: totals(e.selected) }] }));
    ch._setSel = (s0) => ch.setOption({ legend: { selected: Object.fromEntries(series.map((x) => [x.name, s0[x.name] !== false])) }, series: [{ id: 'tot', data: totals(s0) }] });
    return ch;
  }

  function spark(el, data, color, { avg = false, kind, dates } = {}) {
    const c = C();
    const vals = data.filter((v) => v != null);
    const mean = vals.reduce((x, y) => x + y, 0) / (vals.length || 1);
    return mk(el, {
      grid: { left: 2, right: 2, top: 8, bottom: 4 }, xAxis: { type: 'category', show: false, data: data.map((_, i) => i) }, yAxis: { type: 'value', show: false, scale: true },
      tooltip: avg ? { ...tipBase(c), trigger: 'axis', formatter: (ps) => `<div class="chart-tip"><div class="t">${dates ? fmt.dateLong(dates[ps[0].dataIndex]) : ''}</div><div class="r"><span><i style="background:${color}"></i>Ave. call length</span><b>${fv('aveCall', ps[0].value, kind)}</b></div><div class="r"><span>Promedio del período</span><b>${fv('aveCall', mean, kind)}</b></div></div>` } : { show: false },
      series: [{
        type: 'line', data, smooth: 0.3, symbol: 'circle', symbolSize: 6, showSymbol: false, lineStyle: { width: 2.2, color }, itemStyle: { color },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(color, 0.25) }, { offset: 1, color: alpha(color, 0) }]) },
        ...(avg ? { markLine: { silent: true, symbol: 'none', lineStyle: { color: c.muted, type: [4, 4], width: 1.2 }, label: { show: false }, data: [{ yAxis: mean }] } } : {}),
      }],
    });
  }

  // =====================================================================
  // Bloques HTML reutilizables
  // =====================================================================
  // ---------- Tarjetas de indicador (estilo "Analytics cards") ----------
  let curVM = null;
  const seriesFor = (key) => {
    const vm = curVM;
    if (!vm) return null;
    if (vm.daily && vm.daily[key]) return vm.daily[key];
    const m14 = { aveAnswered: 'answered', aveRep: 'reps', callsAgent: 'callsAgent' };
    if (vm.daily14 && m14[key]) return vm.daily14[m14[key]];
    return null;
  };
  /** Minigráfica SVG suavizada (sin librería) con área tenue y punto final. */
  function sparkSVG(values, w = 104, h = 42) {
    const pts = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return '';
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const P = pts.map(([x, y]) => [((x - x0) / (x1 - x0 || 1)) * (w - 6) + 3, h - 5 - ((y - y0) / (y1 - y0 || 1)) * (h - 12)]);
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    const last = P[P.length - 1];
    const gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${h}" class="k2-spark" role="img" aria-label="Tendencia diaria">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--k)" stop-opacity=".28"/><stop offset="1" stop-color="var(--k)" stop-opacity="0"/></linearGradient></defs>
      <path class="area" d="${d} L${last[0].toFixed(1)},${h} L${P[0][0].toFixed(1)},${h} Z" fill="url(#${gid})"/>
      <path class="line" d="${d}" fill="none" stroke-width="2.2" stroke-linecap="round"/>
      <circle class="end" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2"/></svg>`;
  }
  /** Sin serie diaria (algunos datos reales de Looker): barras actual vs. período anterior. */
  function compareSVG(cur, prev, w = 104, h = 42) {
    const mx = Math.max(Math.abs(cur), Math.abs(prev), 1e-9);
    const bh = (v) => Math.max(3, (Math.abs(v) / mx) * (h - 14));
    return `<svg viewBox="0 0 ${w} ${h}" class="k2-spark" role="img" aria-label="Actual frente al período anterior">
      <rect class="prev" x="${w - 58}" y="${h - 10 - bh(prev)}" width="20" height="${bh(prev)}" rx="5"/><rect class="cur" x="${w - 30}" y="${h - 10 - bh(cur)}" width="20" height="${bh(cur)}" rx="5"/>
      <text x="${w - 48}" y="${h}" text-anchor="middle">Ant.</text><text x="${w - 20}" y="${h}" text-anchor="middle">Act.</text></svg>`;
  }
  // Períodos que compara cada tarjeta: el actual (filtro Fecha) y el anterior de la misma duración.
  const periodInfo = () => {
    const g = state.g, n = D.daysBetween(g.from, g.to) + 1;
    return { cur: { from: g.from, to: g.to, n }, prev: { from: D.addDays(g.from, -n), to: D.addDays(g.from, -1), n }, picked: g.days.size };
  };
  const dShort = (iso) => fmt.date(iso).replace(' de ', ' ');
  const rangeTxt = (a, b) => `${dShort(a)} – ${dShort(b)}`;
  const yearTxt = (a, b) => (a.slice(0, 4) === b.slice(0, 4) ? b.slice(0, 4) : `${a.slice(0, 4)}–${b.slice(0, 4)}`);
  /** Detalle de la tarjeta: se abre al dejar el cursor 1 s encima (o al tocarla en celular). */
  function kpiPop(key, o) {
    const m = MET[key], P = periodInfo();
    const d = o.d || 0, prev = o.v - d;
    const cls = !d ? 'flat' : m.good * d > 0 ? 'up' : 'down';
    const rel = m.kind !== 'pct' && prev ? (d / Math.abs(prev)) * 100 : null;
    const mx = Math.max(Math.abs(o.v), Math.abs(prev), 1e-9);
    const w = (v) => Math.max(2, (Math.abs(v) / mx) * 100).toFixed(1);
    // En el detalle, los promedios llevan los mismos decimales que la variación (5,25 vs. 4,60 → +0,65).
    const val = (v) => (o.empty ? '—' : m.kind === 'pct' ? fmt.pct(v, 2) : m.kind === 'n0' && !Number.isInteger(v) ? NF[2].format(v).replace(/,00$/, '') : fv(key, v));
    const curDays = P.picked ? `${P.picked} ${P.picked === 1 ? 'día elegido' : 'días elegidos'} de ${P.cur.n}` : `${P.cur.n} días`;
    const verdict = !d ? 'Sin cambio frente al período anterior' : `${d > 0 ? 'Subió' : 'Bajó'} frente al período anterior · ${cls === 'up' ? 'favorable' : 'desfavorable'}`;
    return `<div class="k2-pop" role="dialog" aria-label="Detalle de ${esc(m.label)}">
      <div class="k2p-h"><span class="k2p-ic">${ICON[m.icon]}</span><div><b>${esc(m.label)}</b>${m.orig !== m.label ? `<small>En Looker: ${esc(m.orig)}</small>` : ''}</div><button class="k2p-x" type="button" aria-label="Cerrar">×</button></div>
      <div class="k2p-cols">
        <div class="k2p-col cur"><span class="k2p-tag">Período actual</span><span class="k2p-range">${rangeTxt(P.cur.from, P.cur.to)}</span><span class="k2p-days">${yearTxt(P.cur.from, P.cur.to)} · ${curDays}</span><b class="num">${val(o.v)}</b></div>
        <div class="k2p-col prev"><span class="k2p-tag">Período anterior</span><span class="k2p-range">${rangeTxt(P.prev.from, P.prev.to)}</span><span class="k2p-days">${yearTxt(P.prev.from, P.prev.to)} · ${P.prev.n} días</span><b class="num">${val(prev)}</b></div>
      </div>
      <div class="k2p-var ${cls}"><span class="k2p-chip">${d > 0 ? ICON.up : d < 0 ? ICON.down : ''}${fdelta(key, d)}${rel != null ? ` <small>(${rel > 0 ? '+' : rel < 0 ? '−' : ''}${NF[1].format(Math.abs(rel))} %)</small>` : ''}</span><span>${o.empty ? 'Sin datos para comparar' : verdict}</span></div>
      ${P.picked ? '<p class="k2p-note">Con días puntuales marcados, el período actual suma solo esos días; el anterior toma los días completos previos.</p>' : ''}
    </div>`;
  }
  function kpi(key, o, cmpLabel) {
    const m = MET[key];
    const d = o.d || 0;
    const good = m.good * d;
    const cls = !d ? 'flat' : good > 0 ? 'up' : 'down';
    const col = metricColor(key);
    const ser = seriesFor(key);
    const viz = o.empty ? '' : ser && ser.filter((v) => v != null).length > 1 ? sparkSVG(ser) : compareSVG(o.v, o.v - d);
    return `<div class="card kpi2" style="--k:${col};--k-ink:${inkOn(col)}" tabindex="0" aria-expanded="false" aria-label="${esc(m.label)}: deja el cursor 1 segundo o pulsa Enter para ver el detalle">
      <div class="k2-top"><span class="k2-ic">${ICON[m.icon]}</span>${kpiPop(key, o)}</div>
      <div class="k2-body"><div class="k2-main"><div class="k2-v num">${o.empty ? '—' : fv(key, o.v)}</div><div class="k2-l">${m.label}</div></div>
        <div class="k2-side">${viz}<span class="delta ${cls}">${d > 0 ? ICON.up : d < 0 ? ICON.down : ''}${fdelta(key, d)}</span></div></div></div>`;
  }
  // Apertura del detalle: 1 s con el cursor encima (barra de progreso abajo), toque en celular o Enter con teclado.
  const KPI_HOLD_MS = 1000;
  let kpiHover = null, kpiHoldT = null;
  const kpiClose = (k) => { k.classList.remove('pop-open', 'k2-wait', 'pop-right', 'pop-up'); k.setAttribute('aria-expanded', 'false'); };
  function kpiOpen(k) {
    document.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && kpiClose(x));
    k.classList.remove('k2-wait', 'pop-right', 'pop-up');
    k.classList.add('pop-open');
    k.setAttribute('aria-expanded', 'true');
    const pop = k.querySelector('.k2-pop'), r = k.getBoundingClientRect();
    if (r.left + pop.offsetWidth > window.innerWidth - 12) k.classList.add('pop-right');
    if (window.innerHeight - r.bottom < pop.offsetHeight + 16 && r.top > pop.offsetHeight + 16) k.classList.add('pop-up');
  }
  function kpiLeave(k) {
    clearTimeout(kpiHoldT);
    k.classList.remove('k2-wait');
    if (k.classList.contains('pop-open')) k._closeT = setTimeout(() => kpiClose(k), 220);
    kpiHover = null;
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const k = e.target.closest('.kpi2');
    if (k === kpiHover) return;
    if (kpiHover) kpiLeave(kpiHover);
    if (!k) return;
    kpiHover = k;
    clearTimeout(k._closeT);
    if (k.classList.contains('pop-open')) return;
    void k.offsetWidth; // reinicia la barra de progreso
    k.classList.add('k2-wait');
    kpiHoldT = setTimeout(() => { if (k.isConnected && kpiHover === k) kpiOpen(k); }, KPI_HOLD_MS);
  });
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget && kpiHover) kpiLeave(kpiHover); });
  document.addEventListener('click', (e) => {
    const k = e.target.closest('.kpi2');
    if (e.target.closest('.k2p-x')) { kpiClose(k); return; }
    document.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && kpiClose(x));
    // Con mouse se abre solo por tiempo; con dedo (sin hover) un toque abre o cierra.
    if (k && e.pointerType && e.pointerType !== 'mouse' && !e.target.closest('.k2-pop')) (k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { document.querySelectorAll('.kpi2.pop-open').forEach(kpiClose); return; }
    const k = e.target.closest && e.target.closest('.kpi2');
    if (k && e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); k.classList.contains('pop-open') ? kpiClose(k) : kpiOpen(k); }
  });  const cmpText = () => `vs. ${D.daysBetween(state.g.from, state.g.to) + 1} d previos`;
  const card = (title, sub, body, extraHead = '') => `<div class="card"><div class="card-h"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div><div class="card-tools">${extraHead}<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(title)}">${ICON.expand}</button></div></div>${body}</div>`;
  const legend = (items) => `<div class="legend">${items.map(([n, col, dash]) => `<span><i style="background:${dash ? 'transparent' : col};${dash ? `border-top:2px dashed ${col};height:0;border-radius:0` : ''}"></i>${esc(n)}</span>`).join('')}</div>`;
  const emptyState = (msg = 'No hay datos para los filtros seleccionados.') => `<div class="empty"><div><b>Sin datos</b>${msg}<br>Prueba ampliando el rango de fechas o limpiando filtros.</div></div>`;
  const shortName = (n) => { const p = n.replace(/\s*\(.*\)$/, '').toLowerCase().split(' '); return p.map((w) => w[0].toUpperCase() + w.slice(1)).slice(0, 2).join(' '); };
  const deltaChip = (key, d) => { if (d == null) return ''; const g = MET[key].good * d; const cls = !d ? 'flat' : g > 0 ? 'up' : 'down'; return `<span class="delta ${cls}">${d > 0 ? ICON.up : d < 0 ? ICON.down : ''}${fdelta(key, d)}</span>`; };

  // ---------- Top de líderes / vendedores (puntaje combinado) ----------
  // Puntaje 0–100 relativo al mejor de la lista: 40 % ventas + 40 % % conversión + 20 % llamadas por venta (menos es mejor).
  const SCORE_W = { ventas: 0.4, conv: 0.4, callsSales: 0.2 };
  function rankScores(items) {
    const act = items.filter((i) => i.answered > 0);
    const mxV = Math.max(...act.map((i) => i.ventas), 0), mxC = Math.max(...act.map((i) => i.conv), 0);
    const cs = act.map((i) => i.callsSales).filter((v) => v > 0), mnCS = cs.length ? Math.min(...cs) : 0;
    return act.map((i) => {
      const rv = mxV ? i.ventas / mxV : 0, rc = mxC ? i.conv / mxC : 0, rs = i.callsSales > 0 && mnCS ? mnCS / i.callsSales : 0;
      return { ...i, score: Math.round(100 * (SCORE_W.ventas * rv + SCORE_W.conv * rc + SCORE_W.callsSales * rs)) };
    }).sort((a, b) => b.score - a.score || b.ventas - a.ventas).map((i, k) => ({ ...i, pos: k + 1 }));
  }

  // Usuario actual. En la integración sale de la sesión del HUB: { role: 'admin' | 'lider' | 'vendedor', id (líder), name y lead (vendedor) }.
  // Hoy la copia es solo la vista de administrador.
  // Solo para revisión: window.__TS_USER__ = { role: 'vendedor', name: 'LUZ ANDRADE (S1)', lead: 'G1' } (no hay control visible).
  const currentUser = () => window.__TS_USER__ || { role: 'admin' };
  const viewAs = currentUser;

  const topVM = (tab, extra = {}) => M.view(tab, { from: state.g.from, to: state.g.to, days: state.g.days, weekdays: state.g.weekdays, cuentas: state.g.cuentas, leads: new Set(), reps: new Set(), ...extra });
  const topPeriod = () => `${fmt.date(state.g.from)} – ${fmt.date(state.g.to)}`;

  // Top como la referencia del usuario (12/11): filas limpias sin fondo; los 3 primeros con medalla (oro/plata/bronce) con cinta,
  // desde el 4.º el puesto como "4°"; foto (o silueta) en cada fila; el puesto propio en azul claro con "(Tú)".
  // En Grupo el puesto propio va además en la tarjeta oscura del costado; en Personas, como fila fija debajo.
  const MEDAL_NAME = { 1: 'Oro', 2: 'Plata', 3: 'Bronce' };

  /**
   * layout 'side': lista + tarjeta al costado (Grupo) · 'stack': fila propia fija debajo (Personas, 40 %).
   * me: { key, label, group? } | null · team: Set de keys a resaltar · featured: tarjeta a mostrar si no hay usuario (admin)
   */
  function topRankingHTML(ranked, { visible = 5, me = null, team = null, note = '', score = true, layout = 'stack', featured = null, all = null } = {}) {
    const pool = all || ranked; // ranking global: puesto propio y "de N"
    if (!ranked.length) return emptyState();
    const cs = (i) => (i.callsSales > 0 ? fmt.dec(i.callsSales, 1) : '—');
    const withAv = true; // como la referencia: foto o silueta en todas las filas
    const sameSub = ranked.every((i) => i.sub === ranked[0].sub);
    const maxS = Math.max(...pool.map((i) => i.score), 1);
    const w = (i) => Math.max(4, Math.round((i.score / maxS) * 100));
    const met = (ic, v, t) => `<span title="${t}">${ICON[ic]}<b>${v}</b></span>`;
    const pos = (i) => (i.pos <= 3 ? `<span class="tr-medal" title="${MEDAL_NAME[i.pos]}">${i.pos}</span>` : `<span class="tr-num">${i.pos}°</span>`);
    const row = (i) => `<div class="tr-row ${i.pos <= 3 ? 'top' + i.pos : ''} ${me && i.key === me.key ? 'me' : ''} ${team && team.has(i.key) ? 'team' : ''}">
        <span class="tr-pos">${pos(i)}</span>${withAv ? miniAvatar(i.photo, i.ring) : ''}
        <span class="tr-nm"><b>${esc(i.name)}${me && i.key === me.key ? ` <em>${me.group ? '(tu grupo)' : '(Tú)'}</em>` : ''}</b>${sameSub ? '' : `<small>${esc(i.sub)}</small>`}</span>
        <span class="tr-m cols-4">${met('deal', fmt.int(i.ventas), 'Ventas')}${met('phone', fmt.int(i.answered), 'Llamadas únicas contestadas')}${met('pct', fmt.pct(i.conv), '% Conv. sales')}${met('phone', cs(i), 'Calls / Sales')}</span>
        ${score ? `<span class="tr-pill">${i.score} pts</span>` : ''}</div>`;
    const head = `<div class="tr-head ${withAv ? 'with-av' : ''}"><span>#</span>${withAv ? '<span></span>' : ''}<span>Nombre</span><span class="tr-hm cols-4"><span>Ventas</span><span>Llamadas</span><span>% Conv. sales</span><span>Calls / Sales</span></span></div>`;
    const gap = (i) => (i.pos === 1 ? 'Lidera el ranking del período' : `A ${pool[0].score - i.score} pts del 1.º puesto`);
    const youCard = (i, label, tag) => `<div class="tr-you ${i.pos <= 3 ? 'top' + i.pos : ''}">
        <div class="yc-top"><span class="yc-tag">${esc(label)}</span><span class="yc-rank">${i.pos <= 3 ? `<span class="tr-medal">${i.pos}</span>` : ''}<b>${i.pos}.º</b><small>de ${pool.length}</small></span></div>
        <div class="yc-who">${miniAvatar(i.photo, i.ring)}<span><b class="yc-nm">${esc(i.name)}${tag ? ` <em>${esc(tag)}</em>` : ''}</b><small class="yc-sub">${esc(i.sub)}</small></span></div>
        <div class="yc-score"><span class="yc-bar"><i style="width:${w(i)}%"></i></span><small>${gap(i)}</small></div>
        <div class="yc-grid">
          <div>${ICON.deal}<b>${fmt.int(i.ventas)}</b><small>Ventas</small></div>
          <div>${ICON.pct}<b>${fmt.pct(i.conv)}</b><small>% Conv. sales</small></div>
          <div>${ICON.phone}<b>${cs(i)}</b><small>Calls / Sales</small></div>
        </div></div>`;
    const mine = me && pool.find((i) => i.key === me.key);
    let side = '';
    if (me && layout === 'stack') side = mine ? `<div class="tr-pin ${withAv ? 'with-av' : ''}"><span class="tr-pin-tag">${esc(me.label)}</span>${row(mine)}</div>` : `<div class="tr-pin empty"><span class="tr-pin-tag">${esc(me.label)}</span><small>No aparece en este top con los filtros actuales.</small></div>`;
    // 'list' (Grupo desde el 12/11): solo la lista; el puesto propio se ve como fila azul dentro de ella.
    else if (layout === 'list') side = '';
    else if (me) side = mine ? youCard(mine, me.label, me.group ? '' : '(Tú)') : `<div class="tr-you empty"><span class="yc-tag">${esc(me.label)}</span><small class="yc-sub">No aparece en este top con los filtros actuales.</small></div>`;
    else if (featured) side = youCard(ranked[0], featured);
    const noteHTML = note ? `<div class="tr-note">${esc(note)}</div>` : '';
    const list = head + `<div class="tr-list ${withAv ? 'with-av' : ''} ${score ? '' : 'no-score'}" style="--visible:${visible}">${ranked.map(row).join('')}</div>`;
    return `<div class="tr-wrap ${layout}">${layout === 'side' ? `<div>${list}${noteHTML}</div>${side ? `<div class="tr-side">${side}</div>` : ''}` : `${list}${side ? `<div class="tr-side">${side}</div>` : ''}${noteHTML}`}</div>`;
  }
  // Tarjeta del top (sin banner): título, período/equipos y criterio en el subtítulo; la lista va en .top-pane.
  const topCard = (title, chip, sub, id) => card(title, `${esc(chip)} · ${esc(sub)}`, `<div class="top-pane" id="${id}"></div>`);

  // Subtítulo corto del top: criterio del puntaje (solo cambia con el filtro Líder en Personas; en Grupo no cambia con filtros).
  const scoreSub = () => 'Puntaje: Ventas 40 % · % Conv. sales 40 % · Calls / Sales 20 %';

  // =====================================================================
  // Vistas
  // =====================================================================
  const view = {};
  let cuentaAbSort = 'answered';
  let cuentaCvSort = 'conv';

  view.cuenta = (vm, root) => {
    const c = C();
    const k = vm.kpis;
    const total = vm.totals || { clientes: vm.byCuenta.reduce((s, r) => s + r[1], 0), answered: vm.byCuenta.reduce((s, r) => s + r[2], 0), ventas: vm.byCuenta.reduce((s, r) => s + r[3], 0) };
    const abSortBtns = `<div class="seg" id="c-ab-sort" role="group" aria-label="Ordenar por"><button type="button" data-sort="answered" class="${cuentaAbSort === 'answered' ? 'on' : ''}">Answered</button><button type="button" data-sort="ventas" class="${cuentaAbSort === 'ventas' ? 'on' : ''}">Ventas</button></div>`;
    const cvSortBtns = `<div class="seg" id="c-cv-sort" role="group" aria-label="Ordenar por"><button type="button" data-sort="conv" class="${cuentaCvSort === 'conv' ? 'on' : ''}">% Conv.</button><button type="button" data-sort="aveCall" class="${cuentaCvSort === 'aveCall' ? 'on' : ''}">Ave. call</button></div>`;
    root.innerHTML = `
      <div class="grid g-5">${['answered', 'ventas', 'conv', 'aveCall', 'callsSales'].map((x) => kpi(x, k[x], cmpText())).join('')}</div>
      ${card('Actividad diaria', 'Answered, Ventas y % Conv. sales por día', '<div class="chart" id="c-daily" style="height:400px"></div>', `<span data-rseg></span><div class="head-stats"><span>Answered<b>${fmt.int(k.answered.v)}</b></span><span>Ventas<b>${fmt.int(k.ventas.v)}</b></span><span>% Conv. sales<b>${fmt.pct(k.conv.v)}</b></span></div>`)}
      <div class="grid g-2">
        ${card('Answered', 'Participación de cada cuenta · pasa el mouse para resaltar · clic para filtrar', '<div class="chart" id="c-d1" style="height:270px"></div><div id="l-d1"></div>')}
        ${card('Ventas', 'Participación de cada cuenta · pasa el mouse para resaltar · clic para filtrar', '<div class="chart" id="c-d2" style="height:270px"></div><div id="l-d2"></div>')}
      </div>
      <div class="grid g-2">
        ${card('Answered vs. % Conv. sales', 'Cada burbuja es una cuenta · tamaño = Ventas · líneas punteadas = promedio · clic para filtrar', '<div class="chart" id="c-sc" style="height:360px"></div>')}
        ${card('Answered / Ventas', 'Top 10 + Otros · eje inferior: Answered · eje superior: Ventas', '<div class="ts-hbar-scroll" style="height:360px;overflow-y:auto;overflow-x:hidden;padding-right:4px;"><div class="chart" id="c-ab" style="height:350px"></div></div>', abSortBtns)}
      </div>
      ${card('Average Call / Conversión', 'Top 10 + Otros · eje inferior: % Conv. sales · eje superior: Ave. call length', '<div class="ts-hbar-scroll" style="height:360px;overflow-y:auto;overflow-x:hidden;padding-right:4px;"><div class="chart" id="c-cv" style="height:350px"></div></div>', cvSortBtns)}`;

    { const dd = gb(vm.daily); comboChart($('#c-daily'), dd.dates, dd); }

    const rows = vm.byCuenta;
    // Segmentos en orden fijo por cuenta (orden de color validado) + "Otras cuentas"
    // Tabla de Looker bajo cada torta. "% Answered" y "% Ventas" = participación de cada cuenta en el total.
    // Corrección (13/11, pedido del usuario): Looker calculaba "% Answered" respecto a la cuenta más grande
    // (Allitech 100 %, ROYI 24,6 %), lo que era un error; aquí es la participación (Allitech 73,49 %), como la torta.
    const donutFor = (idx, el, legendEl, center, label) => {
      const slices = [];
      CUENTA_TOP.forEach((name) => { const r = rows.find((x) => x[0] === name); if (r && r[idx] > 0) slices.push({ name, key: name, value: r[idx], color: cuentaColor(name, c) }); });
      const other = rows.filter((r) => !CUENTA_TOP.includes(r[0])).reduce((s, r) => s + r[idx], 0);
      if (other > 0) slices.push({ name: 'Otras cuentas', value: other, color: c.axis });
      if (!slices.length) { el.outerHTML = emptyState(); return; }
      const chart = donut(el, slices, { ...center, dim: 'cuenta' });
      const tot = rows.reduce((s, r) => s + r[idx], 0);
      const sorted = [...rows].sort((a, b) => b[idx] - a[idx]);
      donutTable(legendEl, chart, {
        dim: 'cuenta',
        cols: [{ t: 'Cuenta' }, { t: 'Clientes', cell: (r) => fmt.int(r[1]) }, { t: label, cell: (r) => fmt.int(r[idx]) }, { t: '% ' + label, cell: (r) => pctT((r[idx] / (tot || 1)) * 100) }],
        rows: sorted.map((r) => { const top = CUENTA_TOP.includes(r[0]); return { name: r[0], key: r[0], r, color: cuentaColor(r[0], c), minor: !top, slice: slices.findIndex((s) => s.name === (top ? r[0] : 'Otras cuentas')) }; }),
        foot: ['Total', fmt.int(rows.reduce((s, r) => s + r[1], 0)), fmt.int(tot), '100 %'],
      });
    };
    donutFor(2, $('#c-d1'), $('#l-d1'), { value: fmt.int(total.answered), label: 'Answered', metric: 'Answered' }, 'Answered');
    donutFor(3, $('#c-d2'), $('#l-d2'), { value: fmt.int(total.ventas), label: 'ventas', metric: 'Ventas' }, 'Ventas');

    // Burbujas: mismos colores por cuenta que las tortas
    const pts = rows.filter((r) => r[2] > 0).map((r) => ({ name: r[0], x: r[2], y: r[4], size: 14 + Math.sqrt(r[3]) * 2.3, color: cuentaColor(r[0], c), r }));
    if (pts.length) {
      bubbleChart($('#c-sc'), pts, {
        xKey: 'answered', yKey: 'conv', xName: 'Answered', yName: '% Conv. sales', dim: 'cuenta',
        tip: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color};border-radius:50%"></i>${esc(p.name)}</div><div class="r"><span>Answered</span><b>${fmt.int(p.r[2])}</b></div><div class="r"><span>Ventas</span><b>${fmt.int(p.r[3])}</b></div><div class="r"><span>% Conv. sales</span><b>${fmt.pct(p.r[4], 2)}</b></div><div class="r"><span>Ave. call length</span><b>${fmt.dur(p.r[5])}</b></div><div class="r"><span>Clientes</span><b>${fmt.int(p.r[1])}</b></div></div>`,
      });
    } else $('#c-sc').outerHTML = emptyState();

    // Barras agrupadas horizontales (Top 10 + Otros, ordenables por KPI y con scroll interno)
    const bucketCuentas = (list, sortIdx, tieIdx) => {
      const sorted = [...list].sort((a, b) => (b[sortIdx] - a[sortIdx]) || (b[tieIdx] - a[tieIdx]));
      if (sorted.length <= 10) return sorted;
      const top = sorted.slice(0, 10);
      const rest = sorted.slice(10);
      const sumClientes = rest.reduce((s, r) => s + (r[1] || 0), 0);
      const sumAns = rest.reduce((s, r) => s + (r[2] || 0), 0);
      const sumVentas = rest.reduce((s, r) => s + (r[3] || 0), 0);
      const wConv = sumAns > 0 ? (sumVentas / sumAns) * 100 : (rest.reduce((s, r) => s + (r[4] || 0), 0) / rest.length);
      const wAve = sumAns > 0
        ? rest.reduce((s, r) => s + (r[5] || 0) * (r[2] || 0), 0) / sumAns
        : (rest.reduce((s, r) => s + (r[5] || 0), 0) / rest.length);
      top.push(['Otros', sumClientes, sumAns, sumVentas, wConv, wAve]);
      return top;
    };

    const renderAbChart = () => {
      const sortIdx = cuentaAbSort === 'ventas' ? 3 : 2;
      const tieIdx = cuentaAbSort === 'ventas' ? 2 : 3;
      const dataRows = bucketCuentas(rows, sortIdx, tieIdx);
      groupedBars($('#c-ab'), dataRows.map((r) => r[0]), [
        { key: 'answered', name: 'Answered', data: dataRows.map((r) => r[2]), color: cv('--c-answered'), axis: 0, kind: 'int' },
        { key: 'ventas', name: 'Ventas', data: dataRows.map((r) => r[3]), color: cv('--c-ventas'), axis: 1, kind: 'int' },
      ], [{ kind: 'int' }, { kind: 'int' }], { dim: 'cuenta' });
    };

    const renderCvChart = () => {
      const sortIdx = cuentaCvSort === 'aveCall' ? 5 : 4;
      const tieIdx = 2;
      const dataRows = bucketCuentas(rows, sortIdx, tieIdx);
      groupedBars($('#c-cv'), dataRows.map((r) => r[0]), [
        { key: 'conv', name: '% Conv. sales', data: dataRows.map((r) => r[4]), color: cv('--c-conv-soft'), axis: 0, kind: 'pct' },
        { key: 'aveCall', name: 'Ave. call length', data: dataRows.map((r) => r[5]), color: cv('--c-conv'), axis: 1, kind: 'dur' },
      ], [{ kind: 'pct' }, { kind: 'dur' }], { dim: 'cuenta' });
    };

    renderAbChart();
    renderCvChart();

    const abSeg = $('#c-ab-sort');
    if (abSeg) abSeg.querySelectorAll('button[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cuentaAbSort = btn.dataset.sort;
        abSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
        renderAbChart();
      });
    });
    const cvSeg = $('#c-cv-sort');
    if (cvSeg) cvSeg.querySelectorAll('button[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cuentaCvSort = btn.dataset.sort;
        cvSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
        renderCvChart();
      });
    });
  };

  // Líderes ocultos en "Datos por Lead rep" (tarjeta de casillas). No es un filtro: "Limpiar filtros" no la toca.
  const grupoAreaOff = new Set();
  // Métricas seleccionadas para "Datos por Lead rep": clic = 1 KPI, Ctrl + clic = hasta 2 KPIs (2.º en eje derecho)
  let grupoMetrics = ['ventas'];
  let grupoDesglose = true;
  const GRUPO_METRIC_OPTS = ['answered', 'ventas', 'clientes', 'callsSales', 'aveCall', 'conv', 'convCustom', 'salesAgent', 'callsAgent'];
  const GRUPO_METRIC_COLORS = (c) => ({
    answered: c.blue, ventas: c.green || c.aqua, clientes: c.yellow || c.orange,
    callsSales: c.violet, aveCall: c.magenta, conv: c.aqua, convCustom: c.red,
    salesAgent: c.orange, callsAgent: c.blue,
  });

  function renderGrupoAreaChart(vm, leaders, c) {
    const el = $('#g-area');
    if (!el) return;
    // Limpiar instancia previa de ECharts para evitar residuos de ejes o series al cambiar métrica
    if (window.echarts) echarts.dispose(el);
    const area = vm.area;
    const selKeys = grupoMetrics.filter((k) => GRUPO_METRIC_OPTS.includes(k));
    if (!selKeys.length) selKeys.push('ventas');
    const dates = area.dates || [];
    if (!dates.length || !leaders.length) { el.innerHTML = emptyState(); return; }

    if (grupoDesglose) {
      const mKey = selKeys[0];
      const byM = (area.byMetric && area.byMetric[mKey]) || area.series;
      const isCount = ['ventas', 'answered', 'clientes'].includes(mKey);
      const A = window.Gran ? Gran.bucket(dates, byM, state.gran, isCount ? {} : { [mKey]: ['wmean', 'answered'] }) : { dates, ...byM };
      const ser = leaders.filter((l) => byM[l.id]).map((l) => ({ name: l.short, data: A[l.id], color: leaderColor(l.id, c) }));
      if (!ser.length) { el.innerHTML = emptyState(); return; }
      if (isCount) {
        stackedArea(el, A.dates, ser, { yName: MET[mKey].label, sel: {}, sideLegend: false });
      } else {
        mk(el, {
          ...base(c),
          legend: { show: true, top: 0, left: 0, itemGap: 18, textStyle: { color: c.ink2, fontSize: 12 } },
          grid: { left: Y_SPACE, right: 14, top: 34, bottom: 28 },
          tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => `<div class="chart-tip"><div class="t">${xTip(A.dates[ps[0].dataIndex])}</div>${ps.map((p) => `<div class="r"><span><i style="background:${p.color}"></i>${esc(p.seriesName)}</span><b>${fv(mKey, p.value)}</b></div>`).join('')}</div>` },
          xAxis: { type: 'category', boundaryGap: false, data: A.dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true } },
          yAxis: { type: 'value', ...yTitle(c, MET[mKey].label), axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(MET[mKey].kind) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
          series: ser.map((s) => ({ name: s.name, type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 6, showSymbol: false, data: s.data, lineStyle: { width: 2.2, color: s.color }, itemStyle: { color: s.color } })),
        });
      }
      return;
    }

    // Sin desglose: 1 métrica o 2 métricas (la 2.ª siempre en eje derecho) sobre el total del filtro activo
    const dd = gb(vm.daily);
    const cols = GRUPO_METRIC_COLORS(c);
    const hasTwo = selKeys.length === 2;
    const yAxes = hasTwo
      ? selKeys.map((k, idx) => ({ type: 'value', position: idx === 0 ? 'left' : 'right', ...yTitle(c, MET[k].label), axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(MET[k].kind) }, splitLine: idx === 0 ? { lineStyle: { color: c.grid, type: [4, 4] } } : { show: false } }))
      : [{ type: 'value', ...yTitle(c, MET[selKeys[0]].label), axisLabel: { color: c.muted, fontSize: 11, formatter: axisFmt(MET[selKeys[0]].kind) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } }];
    mk(el, {
      ...base(c),
      legend: { show: true, top: 0, left: 0, itemGap: 18, textStyle: { color: c.ink2, fontSize: 12 } },
      grid: { left: Y_SPACE, right: hasTwo ? Y_SPACE : 16, top: 36, bottom: 28 },
      tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => `<div class="chart-tip"><div class="t">${xTip(dd.dates[ps[0].dataIndex])}</div>${ps.map((p, idx) => { const mkKey = selKeys[idx] || selKeys[0]; return `<div class="r"><span><i style="background:${p.color}"></i>${esc(p.seriesName)}</span><b>${fv(mkKey, p.value)}</b></div>`; }).join('')}</div>` },
      xAxis: { type: 'category', boundaryGap: false, data: dd.dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true } },
      yAxis: yAxes,
      series: selKeys.map((k, idx) => ({ name: MET[k].label, type: 'line', yAxisIndex: hasTwo ? idx : 0, smooth: 0.3, symbol: 'circle', symbolSize: 6, showSymbol: false, data: dd[k] || [], lineStyle: { width: 2.4, color: cols[k] || c.blue }, itemStyle: { color: cols[k] || c.blue }, areaStyle: !hasTwo ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(cols[k] || c.blue, 0.28) }, { offset: 1, color: alpha(cols[k] || c.blue, 0.02) }]) } : undefined })),
    });
  }

  const grupoOpenMap = { 1: new Set(), 2: new Set() };
  const grupoDesgSet = new Set();
  let grupoCompareKeys = [];
  let grupoCompareSort = 0;

  view.grupo = (vm, root) => {
    const c = C();
    const k = vm.kpis;
    const leaders = M.LEADERS.filter((l) => vm.byLeader[l.id]);
    const sel = state.t.grupo.leads;
    const selLabel = grupoMetrics.map((mkKey) => MET[mkKey]?.label).filter(Boolean).join(' vs. ') || 'Ventas';
    /** Reparte totales diarios enteros según pesos manteniendo números naturales exactos que suman el total del día. */
  function splitDailyIntegers(totalPerDay, weights) {
    const out = weights.map(() => []);
    totalPerDay.forEach((rawTot) => {
      const tot = Math.round(Number(rawTot) || 0);
      if (tot <= 0 || !weights.length) { weights.forEach((_, i) => out[i].push(0)); return; }
      const raw = weights.map((w) => tot * Math.max(0, w));
      const fl = raw.map((x) => Math.floor(x));
      let rem = tot - fl.reduce((a, b) => a + b, 0);
      if (rem > 0) {
        const order = raw.map((x, i) => ({ i, frac: x - fl[i] })).sort((a, b) => b.frac - a.frac);
        for (let k = 0; k < rem && k < order.length; k++) fl[order[k].i]++;
      }
      fl.forEach((v, i) => out[i].push(v));
    });
    return out;
  }

  const G_ROWS = [
      { sec: 1, keys: ['answered', 'ventas', 'clientes', 'conv', 'convCustom'] },
      { sec: 2, keys: ['aveCall', 'salesAgent', 'callsAgent'] }
    ];
    const gWrap = (sec, keys, cls) => `<div class="grid ${cls} mk-kpis" data-gsec="${sec}">${keys.map((x) => `<div class="p-kpi-wrap" data-gk="${x}" data-gsec="${sec}">${kpi(x, k[x], cmpText())}</div>`).join('')}</div><div class="p-dr-host" id="g-dr-${sec}"></div>`;

    root.innerHTML = `
      <div id="g-compare-host"></div>
      ${gWrap(1, G_ROWS[0].keys, 'g-5')}
      <div class="grid g-main-side">
        ${topCard('Top líderes', `Período ${topPeriod()}`, scoreSub(), 'g-top')}
        ${card('Lead Rep', 'Clic para filtrar todo el dashboard', '<div class="side-list" id="g-side"></div>')}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('Datos por Lead rep', `<span id="g-area-sub">${esc(selLabel)} por día${grupoDesglose ? ' · desglose por líder' : ''}</span>`, '<div class="chart" id="g-area" style="height:330px"></div>', `<button type="button" class="btn pill mk-desg-btn ${grupoDesglose ? 'on' : ''}" id="g-desg-btn" aria-pressed="${grupoDesglose}">Desglose</button><span data-rseg></span>`)}
        <div class="card side-card mk-mside"><div class="card-h"><div><h3>Métricas</h3><p>Clic: 1 métrica · Ctrl + clic: 2.ª en eje derecho</p></div></div><div class="side-filter" id="g-mside"></div></div>
      </div>
      <div class="grid g-2">
        ${card('Answered', 'Participación de cada líder · pasa el mouse para resaltar · clic para filtrar', '<div class="chart" id="g-d1" style="height:270px"></div><div id="l-g1"></div>')}
        ${card('Ventas', 'Participación de cada líder · pasa el mouse para resaltar · clic para filtrar', '<div class="chart" id="g-d2" style="height:270px"></div><div id="l-g2"></div>')}
      </div>
      ${gWrap(2, G_ROWS[1].keys, 'g-3')}
      ${card('Conversión', 'Answered, Ventas, % Conv. sales y % Conv. custom. por día', '<div class="chart" id="g-daily" style="height:400px"></div>', `<span data-rseg></span><div class="head-stats"><span>Answered<b>${fmt.int(k.answered.v)}</b></span><span>Ventas<b>${fmt.int(k.ventas.v)}</b></span><span>% Conv. sales<b>${fmt.pct(vm.total.conv)}</b></span><span>% Conv. custom.<b>${fmt.pct(k.convCustom.v)}</b></span></div>`)}
      <div class="grid g-2">
        ${card('Answered vs. Clientes', 'Cada círculo es un líder · clic para filtrar', '<div class="chart" id="g-sc1"></div>')}
        ${card('Ventas / Agente vs. Llamadas / Agente', 'Cada círculo es un líder · clic para filtrar', '<div class="chart" id="g-sc2"></div>')}
      </div>
      ${card('Resumen eficiencia personas', 'Intensidad del color = valor relativo dentro de la columna · clic para filtrar', '<div class="tbl-wrap" style="max-height:none" id="g-heat"></div>')}`;

    const syncGrupoKpiBtns = () => {
      root.querySelectorAll('.p-kpi-wrap[data-gk]').forEach((wrap) => {
        const kk = wrap.getAttribute('data-gk');
        const sec = Number(wrap.getAttribute('data-gsec'));
        const kpiEl = wrap.querySelector('.kpi2');
        const desgBtn = wrap.querySelector('.p-kpi-btn-desg');
        const cmpBtn = wrap.querySelector('.p-kpi-btn-cmp');
        const isOpen = grupoOpenMap[sec]?.has(kk);
        const cmpIdx = grupoCompareKeys.indexOf(kk);
        if (desgBtn) { desgBtn.classList.toggle('on', !!isOpen); desgBtn.setAttribute('aria-pressed', String(!!isOpen)); }
        if (cmpBtn) {
          cmpBtn.classList.toggle('on', cmpIdx >= 0);
          cmpBtn.setAttribute('aria-pressed', String(cmpIdx >= 0));
          if (cmpIdx >= 0) cmpBtn.setAttribute('data-badge', String(cmpIdx + 1));
          else cmpBtn.removeAttribute('data-badge');
        }
        if (kpiEl) kpiEl.classList.toggle('open', !!isOpen || cmpIdx >= 0);
      });
    };

    const gDailyOf = (kk) => {
      const dSrc = (vm.daily ? gb(vm.daily) : null) || {};
      return { dates: dSrc.dates || [], vals: (dSrc[kk] || []).map((v) => (v == null ? 0 : +v)) };
    };
    const isAdditiveG = (kk) => ['answered', 'ventas', 'clientes'].includes(kk);

    const renderGrupoCompare = (scrollIfReady = false) => {
      const host = root.querySelector('#g-compare-host');
      if (!host) return;
      syncGrupoKpiBtns();
      if (!grupoCompareKeys.length) { host.innerHTML = ''; return; }
      if (grupoCompareKeys.length === 1) {
        const k1 = grupoCompareKeys[0];
        host.innerHTML = `<div class="card p-cmp-card" style="padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="font-size:12.5px;"><b>Comparativa (1/2):</b> ${esc(MET[k1]?.label || k1)} · <span style="color:var(--muted);">Haz clic en el botón comparar de un 2.º KPI para cruzarlos.</span></div>
          <button type="button" class="icon-btn" id="g-cmp-clear" title="Cancelar comparativa">✕</button>
        </div>`;
        host.querySelector('#g-cmp-clear')?.addEventListener('click', () => { grupoCompareKeys = []; renderGrupoCompare(); });
        return;
      }
      const [k1, k2] = grupoCompareKeys;
      const l1 = MET[k1]?.label || k1, l2 = MET[k2]?.label || k2;
      const col1 = metricColor(k1, c), col2 = metricColor(k2, c);
      host.innerHTML = `<div class="card p-cmp-card">
        <div class="card-h"><div><h3>Comparativa: ${esc(l1)} vs. ${esc(l2)}</h3><p>Línea de tiempo (eje izquierdo / eje derecho) y cruce por líder</p></div>
          <div class="card-tools"><button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar Comparativa">${ICON.expand}</button><button type="button" class="icon-btn" id="g-cmp-clear" title="Cerrar comparativa">✕</button></div></div>
        <div class="chart" id="g-cmp-chart" style="height:290px;"></div>
        <div class="tbl-wrap p-tbl-sticky" id="g-cmp-table" style="max-height:260px;overflow:auto;margin-top:12px;"></div>
      </div>`;
      host.querySelector('#g-cmp-clear')?.addEventListener('click', () => { grupoCompareKeys = []; renderGrupoCompare(); });
      if (scrollIfReady) requestAnimationFrame(() => host.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));

      const chEl = host.querySelector('#g-cmp-chart');
      if (chEl && window.echarts) {
        const s1 = gDailyOf(k1), s2 = gDailyOf(k2);
        const dates = s1.dates.length >= s2.dates.length ? s1.dates : s2.dates;
        const grad1 = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(col1, 0.24) }, { offset: 1, color: alpha(col1, 0.01) }]);
        mk(chEl, {
          ...base(c), legend: { top: 0, textStyle: { fontSize: 11.5, color: c.ink2 } },
          grid: { left: Y_SPACE, right: Y_SPACE, top: 38, bottom: 28 },
          tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => { const idx = ps[0]?.dataIndex ?? 0; return `<div class="chart-tip"><div class="t">${esc(xLab(dates[idx] || ''))}</div><div class="r"><span><i style="background:${col1}"></i>${esc(l1)}</span><b>${fv(k1, s1.vals[idx] || 0)}</b></div><div class="r"><span><i style="background:${col2}"></i>${esc(l2)}</span><b>${fv(k2, s2.vals[idx] || 0)}</b></div></div>`; } },
          xAxis: { type: 'category', data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11 } },
          yAxis: [
            { type: 'value', name: l1, nameTextStyle: { color: col1, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(k1, v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            { type: 'value', name: l2, nameTextStyle: { color: col2, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(k2, v) }, splitLine: { show: false } }
          ],
          series: [
            { name: l1, type: 'line', yAxisIndex: 0, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s1.vals, itemStyle: { color: col1 }, lineStyle: { width: 2.6, color: col1 }, areaStyle: { color: grad1 } },
            { name: l2, type: 'line', yAxisIndex: 1, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s2.vals, itemStyle: { color: col2 }, lineStyle: { width: 2.4, type: 'dashed', color: col2 } }
          ]
        });
      }
      const tblEl = host.querySelector('#g-cmp-table');
      if (tblEl) {
        const sortKey = grupoCompareSort === 1 ? k2 : k1;
        const rows = leaders.map((l) => ({ l, m: vm.byLeader[l.id] || {} })).sort((a, b) => Number(b.m[sortKey] || 0) - Number(a.m[sortKey] || 0));
        const sum1 = rows.reduce((s, r) => s + Number(r.m[k1] || 0), 0);
        const sum2 = rows.reduce((s, r) => s + Number(r.m[k2] || 0), 0);
        const tot1 = isAdditiveG(k1) ? sum1 : (k[k1]?.v || 0);
        const tot2 = isAdditiveG(k2) ? sum2 : (k[k2]?.v || 0);
        tblEl.innerHTML = `<table class="tbl"><thead><tr><th>Posc.</th><th>Líder</th>
          <th class="r" style="cursor:pointer" data-gcmpsort="0">${esc(l1)} ${grupoCompareSort === 0 ? '▼' : ''}</th><th class="r">% Part.</th>
          <th class="r" style="cursor:pointer" data-gcmpsort="1">${esc(l2)} ${grupoCompareSort === 1 ? '▼' : ''}</th><th class="r">% Part.</th>
        </tr></thead><tbody>${rows.map((r, idx) => {
          const v1 = Number(r.m[k1] || 0), v2 = Number(r.m[k2] || 0);
          return `<tr><td class="num">${idx + 1}</td><td><span class="nm-cell">${miniAvatar(r.l.photo, leaderColor(r.l.id, c))}<span>${esc(r.l.short)}</span></span></td>
            <td class="r num"><b>${fv(k1, v1)}</b></td><td class="r num">${sum1 > 0 ? ((v1 / sum1) * 100).toFixed(1) : '0.0'}%</td>
            <td class="r num"><b>${fv(k2, v2)}</b></td><td class="r num">${sum2 > 0 ? ((v2 / sum2) * 100).toFixed(1) : '0.0'}%</td></tr>`;
        }).join('')}</tbody><tfoot><tr><td>—</td><td>Total</td><td class="r num">${fv(k1, tot1)}</td><td class="r num">100%</td><td class="r num">${fv(k2, tot2)}</td><td class="r num">100%</td></tr></tfoot></table>`;
        tblEl.querySelectorAll('[data-gcmpsort]').forEach((th) => th.addEventListener('click', () => { grupoCompareSort = Number(th.dataset.gcmpsort); renderGrupoCompare(); }));
      }
      if (window.HubKpiKit) {
        HubKpiKit.decorateCharts(host);
        const openCount = G_ROWS.reduce((s, r) => s + grupoOpenMap[r.sec].size, 0);
        const totalCount = G_ROWS.reduce((s, r) => s + r.keys.length, 0);
        HubKpiKit.syncFilterDesg({
          openCount,
          totalCount,
          onShowAll: () => { G_ROWS.forEach((r) => r.keys.forEach((kk) => grupoOpenMap[r.sec].add(kk))); [1, 2].forEach(renderGrupoDrawers); },
          onHideAll: () => { G_ROWS.forEach((r) => grupoOpenMap[r.sec].clear()); [1, 2].forEach(renderGrupoDrawers); }
        });
      } else if (window.CSV) CSV.decorate(host);
    };

    const renderGrupoDrawers = (sec) => {
      const host = root.querySelector(`#g-dr-${sec}`);
      const rowDef = G_ROWS.find((r) => r.sec === sec);
      if (!host || !rowDef) return;
      const openKeys = rowDef.keys.filter((kk) => grupoOpenMap[sec].has(kk));
      syncGrupoKpiBtns();
      if (!openKeys.length) { host.innerHTML = ''; return; }
      const nOpen = openKeys.length;
      const colsCls = nOpen === 1 ? 'cols-1' : nOpen === 2 ? 'cols-2' : 'cols-3';
      const is100 = nOpen === 1;
      const showPhoto = nOpen <= 2;
      host.innerHTML = `<div class="p-dr-grid ${colsCls}">${openKeys.map((kk) => {
        const desgBtn = is100 ? `<button type="button" class="btn pill mk-desg-btn ${grupoDesgSet.has(kk) ? 'on' : ''}" data-gdesg="${kk}">${ICON.chart}<span>Desglose</span></button>` : '';
        const chId = `g-drc-${sec}-${kk}`, tblId = `g-drt-${sec}-${kk}`;
        const bodyHtml = is100
          ? `<div class="p-dr-split"><div class="chart" id="${chId}" style="height:265px;"></div><div class="tbl-wrap p-tbl-sticky" id="${tblId}" style="max-height:265px;overflow:auto;"></div></div>`
          : `<div><div class="chart" id="${chId}" style="height:220px;"></div><div class="tbl-wrap p-tbl-sticky" id="${tblId}" style="max-height:220px;overflow:auto;margin-top:8px;"></div></div>`;
        return `<div class="card" style="min-width:0;"><div class="card-h"><div><h3>${esc(MET[kk]?.label || kk)}</h3><p>${is100 ? 'Gráfico de barras y participación por líder' : 'Participación % por líder'}</p></div>
          <div class="card-tools">${desgBtn}<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(MET[kk]?.label || kk)}">${ICON.expand}</button><button type="button" class="icon-btn" data-gclose="${kk}" title="Contraer">✕</button></div></div>${bodyHtml}</div>`;
      }).join('')}</div>`;
      host.querySelectorAll('[data-gclose]').forEach((b) => b.addEventListener('click', () => { grupoOpenMap[sec].delete(b.dataset.gclose); renderGrupoDrawers(sec); }));
      host.querySelectorAll('[data-gdesg]').forEach((b) => b.addEventListener('click', () => {
        const kk = b.dataset.gdesg; if (grupoDesgSet.has(kk)) grupoDesgSet.delete(kk); else grupoDesgSet.add(kk); renderGrupoDrawers(sec);
      }));

      openKeys.forEach((kk) => {
        const sorted = leaders.map((l) => ({ l, v: Number((vm.byLeader[l.id] || {})[kk] || 0), col: leaderColor(l.id, c) })).sort((a, b) => b.v - a.v);
        const sumVal = sorted.reduce((s, r) => s + r.v, 0);
        const totalDisplay = isAdditiveG(kk) ? sumVal : (k[kk]?.v || 0);
        const tblEl = host.querySelector(`#g-drt-${sec}-${kk}`);
        if (tblEl) {
          const rowsHtml = sorted.map((r, idx) => {
            const part = sumVal > 0 ? (r.v / sumVal) * 100 : 0;
            const repCell = showPhoto ? `<span class="nm-cell">${miniAvatar(r.l.photo, r.col)}<span>${esc(r.l.short)}</span></span>` : `<span class="sw-dot" style="background:${r.col}"></span>${esc(r.l.short)}`;
            return `<tr ${xAttr('lead', r.l.id, r.l.short)}><td class="num">${idx + 1}</td><td>${repCell}</td><td class="r num"><b>${fv(kk, r.v)}</b></td><td class="r num">${part.toFixed(1)}%</td></tr>`;
          }).join('');
          tblEl.innerHTML = `<table class="tbl"><thead><tr><th>Posc.</th><th>Líder</th><th class="r">${esc(MET[kk]?.table || MET[kk]?.label || kk)}</th><th class="r">% Part.</th></tr></thead><tbody>${rowsHtml}</tbody><tfoot><tr><td>—</td><td>Total</td><td class="r num">${fv(kk, totalDisplay)}</td><td class="r num">100%</td></tr></tfoot></table>`;
        }
        const chEl = host.querySelector(`#g-drc-${sec}-${kk}`);
        if (chEl && window.echarts) {
          if (is100) {
            const { dates, vals } = gDailyOf(kk);
            const col = metricColor(kk, c);
            const grad = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.7) }]);
            if (grupoDesgSet.has(kk) && sorted.length) {
              const activeSorted = (xsel && xsel.dim === 'lead') ? sorted.filter((r) => xsel.vs.has(r.l.id)) : sorted;
              const useSorted = activeSorted.length ? activeSorted : sorted;
              const useSum = useSorted.reduce((s, r) => s + r.v, 0);
              const weights = useSorted.map((r) => (useSum > 0 ? r.v / useSum : 1 / useSorted.length));
              const intData = isAdditiveG(kk) ? splitDailyIntegers(vals, weights) : null;
              const series = useSorted.map((r, idx) => ({
                name: r.l.short, type: 'bar', stack: 'tot', barMaxWidth: 30,
                data: intData ? intData[idx] : vals.map((v) => +((v || 0) * weights[idx]).toFixed(1)),
                itemStyle: { color: r.col, borderRadius: idx === useSorted.length - 1 ? [7, 7, 0, 0] : [0, 0, 0, 0] }
              }));
              series.push({ name: 'Total', type: 'line', symbolSize: 0, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, data: vals, label: { show: true, position: 'top', distance: 4, color: c.ink, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(kk, p.value) : '') } });
              mk(chEl, { ...base(c), legend: { top: 0, textStyle: { fontSize: 10.5, color: c.ink2 } }, grid: { left: Y_SPACE, right: 14, top: 36, bottom: 26 }, tooltip: { ...tipBase(c), trigger: 'axis' }, xAxis: { type: 'category', data: dates.map(xLab), axisLabel: { color: c.muted, fontSize: 10.5 } }, yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } }, series });
            } else {
              mk(chEl, { ...base(c), grid: { left: Y_SPACE, right: 14, top: 28, bottom: 26 }, tooltip: { ...tipBase(c), trigger: 'axis' }, xAxis: { type: 'category', data: dates.map(xLab), axisLabel: { color: c.muted, fontSize: 10.5 } }, yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } }, series: [{ name: MET[kk]?.label || kk, type: 'bar', data: vals, barMaxWidth: 30, itemStyle: { color: grad, borderRadius: [7, 7, 2, 2] }, label: { show: true, position: 'top', distance: 4, color: c.ink2, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(kk, p.value) : '') } }] });
            }
          } else {
            const slices = sorted.map((r) => ({ name: r.l.short, key: r.l.id, value: +r.v.toFixed(2), color: r.col }));
            donut(chEl, slices, { value: fv(kk, totalDisplay), label: 'Total periodo', metric: MET[kk]?.label || kk, fmt: (v) => fv(kk, v) });
          }
        }
      });
      if (window.HubKpiKit) {
        HubKpiKit.decorateCharts(host);
        const openCount = G_ROWS.reduce((s, r) => s + grupoOpenMap[r.sec].size, 0);
        const totalCount = G_ROWS.reduce((s, r) => s + r.keys.length, 0);
        HubKpiKit.syncFilterDesg({
          openCount,
          totalCount,
          onShowAll: () => { G_ROWS.forEach((r) => r.keys.forEach((kk) => grupoOpenMap[r.sec].add(kk))); [1, 2].forEach(renderGrupoDrawers); },
          onHideAll: () => { G_ROWS.forEach((r) => grupoOpenMap[r.sec].clear()); [1, 2].forEach(renderGrupoDrawers); }
        });
      } else if (window.CSV) CSV.decorate(host);
    };

    root.querySelectorAll('.p-kpi-wrap[data-gk]').forEach((wrap) => {
      const kk = wrap.getAttribute('data-gk');
      const sec = Number(wrap.getAttribute('data-gsec'));
      const topRow = wrap.querySelector('.k2-top') || wrap.querySelector('.kpi2');
      if (!topRow) return;
      const actions = document.createElement('div');
      actions.className = 'p-kpi-actions';
      const cmpBtn = document.createElement('button');
      cmpBtn.type = 'button'; cmpBtn.className = 'p-kpi-btn-cmp'; cmpBtn.title = 'Comparar hasta 2 KPIs'; cmpBtn.innerHTML = ICON.compare;
      cmpBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      cmpBtn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const idx = grupoCompareKeys.indexOf(kk);
        if (idx >= 0) grupoCompareKeys.splice(idx, 1);
        else if (grupoCompareKeys.length < 2) grupoCompareKeys.push(kk);
        else grupoCompareKeys = [grupoCompareKeys[1], kk];
        renderGrupoCompare(grupoCompareKeys.length === 2);
      });
      const desgBtn = document.createElement('button');
      desgBtn.type = 'button'; desgBtn.className = 'p-kpi-btn-desg'; desgBtn.innerHTML = `${ICON.pie}<span>Desglose</span>`;
      desgBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      desgBtn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (grupoOpenMap[sec].has(kk)) grupoOpenMap[sec].delete(kk);
        else grupoOpenMap[sec].add(kk);
        renderGrupoDrawers(sec);
      });
      actions.appendChild(cmpBtn);
      actions.appendChild(desgBtn);
      topRow.appendChild(actions);
    });
    renderGrupoCompare();
    [1, 2].forEach(renderGrupoDrawers);

    // Top líderes (respeta período y filtro Lead Rep activo)
    {
      const tv = topVM('grupo', { leads: state.t.grupo.leads });
      const tl = M.LEADERS.filter((l) => tv.byLeader && tv.byLeader[l.id]);
      const ranked = rankScores(tl.map((l) => ({ key: l.id, name: l.short, sub: l.group, photo: l.photo, ring: leaderColor(l.id, c), ventas: tv.byLeader[l.id].ventas, conv: tv.byLeader[l.id].conv, callsSales: tv.byLeader[l.id].callsSales, answered: tv.byLeader[l.id].answered })));
      const u = currentUser();
      const me = u.role === 'lider' ? { key: u.id, label: 'Tu puesto' } : u.role === 'vendedor' && u.lead ? { key: u.lead, label: 'Tu grupo', group: true } : null;
      $('#g-top').innerHTML = topRankingHTML(ranked, { visible: 5, me, score: false, layout: 'list', note: u.role === 'admin' ? 'Vista de administrador: cada líder verá su fila resaltada en azul (y cada vendedor, la de su grupo).' : '' });
    }

    // Datos por Lead rep + botón Desglose + selector lateral Métricas (mk-mside: clic=1, Ctrl+clic=2 máx en eje derecho)
    const area = vm.area;
    renderGrupoAreaChart(vm, leaders, c);
    const syncGrupoMetricsUI = () => {
      const dBtn = $('#g-desg-btn');
      if (dBtn) { dBtn.classList.toggle('on', grupoDesglose); dBtn.setAttribute('aria-pressed', String(grupoDesglose)); }
      const msideEl = $('#g-mside');
      if (msideEl) {
        msideEl.querySelectorAll('.dd-opt').forEach((el, idx) => {
          const mkKey = GRUPO_METRIC_OPTS[idx];
          const posIdx = grupoMetrics.indexOf(mkKey);
          el.classList.toggle('on', posIdx >= 0);
          const axTag = el.querySelector('.ax-tag');
          if (axTag) axTag.textContent = (!grupoDesglose && posIdx >= 0 && grupoMetrics.length === 2) ? (posIdx === 0 ? 'Izq.' : 'Der.') : '';
        });
      }
      const sub = $('#g-area-sub');
      if (sub) {
        const lbl = grupoMetrics.map((x) => MET[x]?.label).filter(Boolean).join(' vs. ');
        sub.textContent = `${lbl} por día${grupoDesglose ? ' · desglose por líder' : (grupoMetrics.length === 2 ? ' · 2.ª en eje derecho' : '')}`;
      }
    };
    const desgBtn = $('#g-desg-btn');
    if (desgBtn) {
      desgBtn.addEventListener('click', () => {
        grupoDesglose = !grupoDesglose;
        if (grupoDesglose && grupoMetrics.length > 1) grupoMetrics = [grupoMetrics[0]];
        syncGrupoMetricsUI();
        renderGrupoAreaChart(vm, leaders, c);
      });
    }
    const mside = $('#g-mside');
    if (mside) {
      const mColors = GRUPO_METRIC_COLORS(c);
      GRUPO_METRIC_OPTS.forEach((mkKey) => {
        const val = k[mkKey] && !k[mkKey].empty ? fv(mkKey, k[mkKey].v) : '—';
        const posIdx = grupoMetrics.indexOf(mkKey);
        const axTxt = (!grupoDesglose && posIdx >= 0 && grupoMetrics.length === 2) ? (posIdx === 0 ? 'Izq.' : 'Der.') : '';
        const row = h(`<div class="dd-opt ${posIdx >= 0 ? 'on' : ''}"><span class="box"></span><span class="sw" style="background:${mColors[mkKey] || c.blue}"></span><span>${esc(MET[mkKey].label)}</span><span class="ax-tag" style="font-size:10px;color:var(--accent);font-weight:700;margin-left:auto;margin-right:6px;">${axTxt}</span><span class="extra num">${esc(val)}</span></div>`);
        row.addEventListener('click', (e) => {
          const isMulti = !!(e && (e.ctrlKey || e.metaKey));
          const curIdx = grupoMetrics.indexOf(mkKey);
          if (!isMulti) {
            if (grupoMetrics.length === 1 && grupoMetrics[0] === mkKey) return;
            grupoMetrics = [mkKey];
          } else {
            if (curIdx >= 0) {
              if (grupoMetrics.length <= 1) { toast('Debe quedar al menos una métrica.'); return; }
              grupoMetrics.splice(curIdx, 1);
            } else {
              if (grupoMetrics.length >= 2) grupoMetrics.shift();
              grupoMetrics.push(mkKey);
              grupoDesglose = false;
            }
          }
          syncGrupoMetricsUI();
          renderGrupoAreaChart(vm, leaders, c);
        });
        mside.appendChild(row);
      });
    }

    // Lista lateral (filtro Lead Rep: afecta todo el dashboard)
    const side = $('#g-side');
    const actList = activeLeadersInPeriod();
    const isAllSel = sel.size === 0 || actList.every((l) => sel.has(l.id));
    actList.forEach((l) => {
      const checked = isAllSel || sel.has(l.id);
      const tot = area.series[l.id] ? area.series[l.id].reduce((a, b) => a + (b || 0), 0) : 0;
      const row = h(`<div class="dd-opt ${checked ? 'on' : ''}"><span class="box"></span>${l.photo ? miniAvatar(l.photo, leaderColor(l.id, c)) : `<span class="sw" style="background:${leaderColor(l.id, c)}"></span>`}<span>${l.short}</span><span class="extra num">${tot ? fmt.int(tot) : '—'}</span><button type="button" class="sf-only" title="Ver solamente ${esc(l.short)}">Solamente</button></div>`);
      row.addEventListener('click', (e) => {
        if (e.target.closest('.sf-only')) { sel.clear(); sel.add(l.id); renderTabFilters(); renderTab(); return; }
        const activeIds = actList.map((x) => x.id);
        if (isAllSel) {
          sel.clear();
          activeIds.filter((id) => id !== l.id).forEach((id) => sel.add(id));
        } else if (sel.has(l.id)) {
          if (sel.size <= 1) { toast('Debe quedar al menos un líder seleccionado.'); return; }
          sel.delete(l.id);
        } else {
          sel.add(l.id);
          if (activeIds.every((id) => sel.has(id))) sel.clear();
        }
        renderTabFilters(); renderTab();
      });
      side.appendChild(row);
    });

    { const dd = gb(vm.daily); comboChart($('#g-daily'), dd.dates, dd, { custom: true }); }

    // Tortas estilo "Monthly activity" + lista-leyenda (como en Cuenta).
    // El dato extra de las tablas de Looker va como subtítulo de cada fila; el detalle completo está en el resumen de abajo.
    const bl = vm.byLeader;
    // Tabla de Looker bajo cada torta: Answered → Lead Rep · Ave. call length · Answered · % Answered;
    // Ventas → Lead Rep · Clientes · Ventas · % Sales.
    const donutFor = (key, el, legendEl, center, cols, foot) => {
      const slices = leaders.filter((l) => bl[l.id][key] > 0).map((l) => ({ id: l.id, key: l.id, name: l.short, value: bl[l.id][key], color: leaderColor(l.id, c), photo: l.photo }));
      if (!slices.length) { el.outerHTML = emptyState(); return; }
      const chart = donut(el, slices, { ...center, dim: 'lead' });
      donutTable(legendEl, chart, { dim: 'lead', cols, foot, rows: [...slices].sort((a, b) => b.value - a.value).map((s) => ({ name: s.name, key: s.id, r: bl[s.id], color: s.color, photo: s.photo, slice: slices.indexOf(s) })) });
    };
    const share = (key) => (b) => fmt.pct((b[key] / (vm.total[key] || 1)) * 100, 1); // Looker: 37,8 % · 41,2 % (un decimal)
    donutFor('answered', $('#g-d1'), $('#l-g1'), { value: fmt.int(vm.total.answered), label: 'Answered', metric: 'Answered' },
      [{ t: 'Lead Rep' }, { t: 'Ave. call length', cell: (b) => fmt.dur(b.aveCall) }, { t: 'Answered', cell: (b) => fmt.int(b.answered) }, { t: '% Answered', cell: share('answered') }],
      ['Total', fmt.dur(vm.total.aveCall), fmt.int(vm.total.answered), '100 %']);
    donutFor('ventas', $('#g-d2'), $('#l-g2'), { value: fmt.int(vm.total.ventas), label: 'ventas', metric: 'Ventas' },
      [{ t: 'Lead Rep' }, { t: 'Clientes', cell: (b) => fmt.int(b.clientes) }, { t: 'Ventas', cell: (b) => fmt.int(b.ventas) }, { t: '% Sales', cell: share('ventas') }],
      ['Total', fmt.int(vm.total.clientes), fmt.int(vm.total.ventas), '100 %']);

    const lpts = (xk, yk, xx, yy) => leaders.map((l) => ({ name: l.name, short: l.short, x: bl[l.id][xx || xk], y: bl[l.id][yy || yk], size: 48, ring: leaderColor(l.id, c), photo: l.photo, l, key: l.id }));
    const ltip = (p) => glassTip({ name: p.l.short, role: p.l.group, ring: p.ring, photo: p.l.photo, mini: [['Answered', fmt.int(bl[p.l.id].answered)], ['Clientes', fmt.int(bl[p.l.id].clientes)], ['Ventas', fmt.int(bl[p.l.id].ventas)]], chip: ['% Conv. sales', fmt.pct(bl[p.l.id].conv)] });
    scatterGlass($('#g-sc1'), lpts('answered', 'clientes'), { xKey: 'answered', yKey: 'clientes', xName: 'Answered', yName: 'Clientes', labels: false, tip: ltip, dim: 'lead' });
    scatterGlass($('#g-sc2'), lpts('callsAgent', 'salesAgent', 'callsAgentX', 'salesAgentX'), { xKey: 'callsAgent', yKey: 'salesAgent', xName: 'Calls / Agent', yName: 'Sales / Agent', labels: false, tip: ltip, dim: 'lead' });

    // Tabla de calor
    const cols = [['answered', 'int'], ['aveCall', 'dur'], ['callsAgent', 'n0'], ['clientes', 'int'], ['ventas', 'int'], ['callsSales', 'n1'], ['salesAgent', 'n1'], ['conv', 'pct'], ['convCustom', 'pct']];
    const hue = { answered: c.blue, aveCall: c.blue, callsAgent: c.blue, clientes: c.yellow, ventas: c.yellow, callsSales: c.yellow, salesAgent: c.yellow, conv: c.aqua, convCustom: c.aqua };
    const ordered = [...leaders].sort((a, b) => bl[b.id].ventas - bl[a.id].ventas);
    const cell = (key, kind, v) => { const vals = leaders.map((l) => bl[l.id][key]); const mn = Math.min(...vals), mx = Math.max(...vals); const t = mx > mn ? (v - mn) / (mx - mn) : 0.5; return `<td class="h" style="background:${alpha(hue[key], 0.08 + t * 0.42)}">${fv(key, v, kind)}</td>`; };
    $('#g-heat').innerHTML = `<table class="tbl heat"><thead><tr><th>Lead Rep</th>${cols.map(([kk]) => `<th class="r">${MET[kk].table || MET[kk].label}</th>`).join('')}</tr></thead><tbody>${ordered.map((l) => `<tr ${xAttr('lead', l.id, l.short)}><td><span class="nm-cell">${miniAvatar(l.photo, leaderColor(l.id, c))}<span>${l.short}</span></span></td>${cols.map(([kk, kind]) => cell(kk, kind, bl[l.id][kk])).join('')}</tr>`).join('')}</tbody><tfoot><tr><td>Total</td>${cols.map(([kk, kind]) => `<td class="r num">${fv(kk, vm.total[kk], kind)}</td>`).join('')}</tr></tfoot></table>`;
  };

  // Tarjeta de persona (Cali) / asociado (Asoc)
  const CARD_METRICS = ['answered', 'aveCall', 'callsAgent', 'ventas', 'callsSales', 'salesAgent', 'conv', 'convCustom'];
  const DL_SVG_SM = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
  function personCard({ title, sub, country, ring, data, avatar, summary, scopeIds }) {
    const metrics = CARD_METRICS.map((k) => {
      const v = data ? data[k] : null;
      return `<div class="pc-m" title="${MET[k].label}"><div class="l">${MET[k].label}</div><div class="v">${v && v[0] != null ? fv(k, v[0], k === 'salesAgent' || k === 'callsAgent' || k === 'callsSales' ? 'n0' : null) : '—'}</div>${v ? deltaChip(k, v[1]) : ''}</div>`;
    }).join('');
    const dlAttr = data && window.CSV ? `data-pc-dl="${esc(title)}" data-pc-scope="${esc((scopeIds || []).join(','))}"` : '';
    const dlBtn = ''; // Estandarizado: tarjetas de resumen sin botón de descarga
    return `<div class="person-card ${summary ? 'pc-card-summary' : ''}" style="--ring:${ring}">
      <div class="pc-head">${avatar}<div style="min-width:0"><h3>${esc(title)}</h3><div class="pc-sub">${country ? `<span class="flag">${FLAG[country]}</span>` : ''}${esc(sub)}</div></div>${data ? dlBtn : '<span class="status-pill">Sin actividad</span>'}</div>
      <div class="pc-metrics">${metrics}</div></div>`;
  }
  // Círculo glass: hoy sin foto; cuando exista, se pasa photo y se muestra dentro del mismo contorno.
  const avatarHTML = (ring, photo, logoText) => `<div class="avatar ${logoText ? 'logo' : ''}" style="--ring:${ring}">${photo ? `<img src="${esc(photo)}" alt="" onerror="var p=this.parentElement;if(p){p.innerHTML='<span class=\\'ph\\'>'+(window.__AV_PERSON_SVG||'')+'</span>';}">` : logoText ? `<span class="ph-txt">${esc(logoText)}</span>` : `<span class="ph">${ICON.person}</span>`}</div>`;

  // Cali-resumen: tarjetas de líderes activos/seleccionados y, debajo, Asociados y Resumen Grupal.
  // RESTRICCIÓN (para la integración): los líderes de Cali NO pueden ver la sección Asociados; solo accesos mayores (admin).
  const canSeeAsociados = () => currentUser().role === 'admin';
  view.cali = (vm, root) => {
    const gold = cv('--ring-gold');
    const c = C();
    const caliFilter = state.t.cali.leads || new Set();
    const asocFilter = state.t.cali.asoc || new Set();

    // Quitar tarjetas sin actividad o retiradas del filtro
    const activeLeaders = M.LEADERS.filter((l) => (!caliFilter.size || caliFilter.has(l.id)) && vm.leaders[l.id]);
    const leaderCards = activeLeaders.map((l) => personCard({ title: l.short, sub: l.group, country: l.country, ring: gold, data: vm.leaders[l.id], avatar: avatarHTML(gold, l.photo), scopeIds: [l.id] }));

    const bindPersonCardDownloads = (cardItems) => {
      if (!window.CSV) return;
      root.querySelectorAll('.pc-dl-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const title = btn.dataset.pcDl || 'Resumen';
          const rawScope = btn.dataset.pcScope || '';
          const scopeArr = rawScope ? rawScope.split(',').filter(Boolean) : [];
          const item = cardItems.find((x) => x.title === title);
          if (!item || !item.data) return;
          const d = item.data;
          const cols = ['Lead Rep', 'Answered', 'Ventas', '% Conv. sales', 'Ave. call length', 'Calls / Agent', 'Calls / Sales', 'Sales / Agent', '% Conv. custom.'];
          const row = [
            title,
            Math.round(d.answered?.[0] || 0),
            Math.round(d.ventas?.[0] || 0),
            +(d.conv?.[0] || 0).toFixed(2),
            fmt.dur(d.aveCall?.[0] || 0),
            Math.round(d.callsAgent?.[0] || 0),
            +(d.callsSales?.[0] || 0).toFixed(2),
            Math.round(d.salesAgent?.[0] || 0),
            +(d.convCustom?.[0] || 0).toFixed(2),
          ];
          const fRec = { ...filtersFor('cali'), leads: scopeArr.length ? new Set(scopeArr) : new Set(), asoc: scopeArr.length ? new Set(scopeArr) : new Set() };
          const recView = M.view(canSeeAsociados() ? 'asoc' : 'cali', fRec);
          CSV.download(`${title}_${state.g.from}_a_${state.g.to}`, [{ title: `${title} · ${state.g.from} a ${state.g.to}`, cols, rows: [row] }], recView.records);
        });
      });
    };

    if (!canSeeAsociados()) {
      const items = activeLeaders.map((l) => ({ title: l.short, data: vm.leaders[l.id] }));
      if (activeLeaders.length >= 2 && vm.resCol) {
        items.push({ title: 'Resumen grupal', data: vm.resCol });
        leaderCards.push(personCard({ title: 'Resumen grupal', sub: 'Cali', country: 'CO', ring: c.blue, data: vm.resCol, avatar: `<div class="avatar logo" style="--ring:${c.blue}"><span class="ph">${ICON.users}</span></div>`, summary: true, scopeIds: activeLeaders.map((l) => l.id) }));
      }
      root.innerHTML = leaderCards.length ? `<div class="grid g-3">${leaderCards.join('')}</div>` : emptyState();
      bindPersonCardDownloads(items);
      return;
    }

    const d = DEFAULTS();
    const av = M.view('asoc', { from: state.g.from, to: state.g.to, days: state.g.days, cuentas: state.g.cuentas, leads: caliFilter, asoc: asocFilter, ...d.t.asoc });
    const activeAsoc = av.empty ? [] : M.ASSOCIATES.filter((a) => (!asocFilter.size || asocFilter.has(a.id)) && av.cards[a.id]);
    const asocCards = activeAsoc.map((a) => personCard({ title: a.name, sub: a.countryName, country: a.country, ring: gold, data: av.cards[a.id], avatar: avatarHTML(gold, a.logo, a.logo ? null : a.id === 'ENLACE' ? 'ED' : a.name), scopeIds: [a.id] }));

    const combineSummaryCards = (a, b) => {
      const ans = (a.answered?.[0] || 0) + (b.answered?.[0] || 0);
      const ven = (a.ventas?.[0] || 0) + (b.ventas?.[0] || 0);
      const cA = (a.callsAgent?.[0] || 0) + (b.callsAgent?.[0] || 0);
      const sA = (a.salesAgent?.[0] || 0) + (b.salesAgent?.[0] || 0);
      const avgDur = ans ? (((a.aveCall?.[0] || 0) * (a.answered?.[0] || 0)) + ((b.aveCall?.[0] || 0) * (b.answered?.[0] || 0))) / ans : 0;
      return {
        answered: [ans, (a.answered?.[1] || 0) + (b.answered?.[1] || 0)],
        aveCall: [avgDur, 0],
        callsAgent: [Math.round(cA / 2), 0],
        ventas: [ven, (a.ventas?.[1] || 0) + (b.ventas?.[1] || 0)],
        callsSales: [ven ? ans / ven : 0, 0],
        salesAgent: [Math.round(sA / 2), 0],
        conv: [ans ? (ven / ans) * 100 : 0, 0],
        convCustom: [ans ? (ven / ans) * 100 : 0, 0]
      };
    };

    const showResCali = activeLeaders.length >= 2 && (av.cards?.RES_COL || vm.resCol);
    const showResAsoc = activeAsoc.length >= 2 && av.cards?.RES_ASOC;
    const resGeneralData = av.cards?.RES_GENERAL || (showResCali && showResAsoc ? combineSummaryCards(av.cards?.RES_COL || vm.resCol, av.cards.RES_ASOC) : null);
    const showResGeneral = showResCali && showResAsoc && resGeneralData;

    const summaryCards = [];
    if (showResCali) {
      summaryCards.push(personCard({ title: 'RESUMEN CALI', sub: 'Equipo Cali', country: 'CO', ring: c.blue, data: av.cards?.RES_COL || vm.resCol, avatar: `<div class="avatar logo" style="--ring:${c.blue}"><span class="ph">${ICON.users}</span></div>`, summary: true }));
    }
    if (showResAsoc) {
      summaryCards.push(personCard({ title: 'RESUMEN ASOCIADOS', sub: 'Asociados', ring: c.violet, data: av.cards.RES_ASOC, avatar: `<div class="avatar logo" style="--ring:${c.violet}"><span class="ph">${ICON.globe}</span></div>`, summary: true }));
    }
    if (showResGeneral) {
      summaryCards.push(personCard({ title: 'RESUMEN GENERAL', sub: 'Cali + Asociados', ring: gold, data: resGeneralData, avatar: `<div class="avatar logo" style="--ring:${gold}"><span class="ph">${ICON.globe}</span></div>`, summary: true }));
    }

    const leadersHtml = leaderCards.length ? `<div class="grid g-3">${leaderCards.join('')}</div>` : '';
    const src = av.source === vm.source ? '' : `<span class="sec-src ${av.source}">${av.source === 'real' ? 'Datos reales' : 'Datos de ejemplo'}</span>`;
    const asocHtml = asocCards.length
      ? `<div class="sec-h"><div><h2>Asociados</h2><p>Resumen de eficiencia de GBS, OCR y Enlace Digital, y comparativo grupal</p></div><div class="sec-tools">${src}<span class="lock-chip" title="Los líderes de Cali no ven esta sección; solo accesos mayores (administrador).">${ICON.lock || ''}Solo accesos mayores</span></div></div>
         <div class="grid g-3">${asocCards.join('')}</div>`
      : '';
    const summaryHtml = summaryCards.length
      ? `<div class="sec-h"><div><h2>Resumen Grupal</h2><p>Consolidado de los grupos activos seleccionados</p></div></div>
         <div class="grid g-3">${summaryCards.join('')}</div>`
      : '';

    root.innerHTML = (leadersHtml || asocHtml || summaryHtml) ? `${leadersHtml}${asocHtml}${summaryHtml}` : emptyState();
    const allItems = [
      ...activeLeaders.map((l) => ({ title: l.short, data: vm.leaders[l.id] })),
      ...activeAsoc.map((a) => ({ title: a.name, data: av.cards[a.id] })),
      ...(showResCali ? [{ title: 'RESUMEN CALI', data: av.cards?.RES_COL || vm.resCol }] : []),
      ...(showResAsoc ? [{ title: 'RESUMEN ASOCIADOS', data: av.cards.RES_ASOC }] : []),
      ...(showResGeneral ? [{ title: 'RESUMEN GENERAL', data: resGeneralData }] : []),
    ];
    bindPersonCardDownloads(allItems);
  };

  const personasOpenMap = { 1: new Set(), 2: new Set(), 3: new Set() };
  const personasDesgSet = new Set();
  let personasCompareKeys = [];
  let personasCompareSort = 0;
  let personasTableOpen = false;
  let personasMetrics = ['ventas'];
  let personasDesglose = false;
  const PERSONAS_METRIC_OPTS = ['answered', 'ventas', 'clientes', 'callsSales', 'aveCall', 'conv', 'convCustom', 'callsAgent', 'aveRep'];

  view.personas = (vm, root) => {
    const c = C();
    const k = vm.kpis;
    const toneOf = {};
    if (themeLead) { const nth = {}; [...vm.reps].sort((a, b) => b.ventas - a.ventas).forEach((r) => { nth[r.lead] = (nth[r.lead] ?? -1) + 1; toneOf[r.name] = leaderTone(r.lead, nth[r.lead], c); }); }
    const ringOf = (r) => toneOf[r.name] || r.color || leaderColor(r.lead, c) || c.axis;
    const reps = vm.reps.map((r) => {
      const p = r.prev || {};
      const pConv = p.answered ? (p.ventas / p.answered) * 100 : 0;
      const pConvCustom = p.answered ? (p.clientes / p.answered) * 100 : 0;
      const pCallsSales = p.clientes ? p.answered / p.clientes : 0;
      return {
        ...r,
        conv: r.answered ? (r.ventas / r.answered) * 100 : 0,
        convCustom: r.answered ? (r.clientes / r.answered) * 100 : 0,
        callsSales: r.clientes ? r.answered / r.clientes : null,
        callsAgent: r.answered,
        aveRep: 1,
        prevMap: {
          answered: p.answered || 0, ventas: p.ventas || 0, clientes: p.clientes || 0,
          conv: pConv, convCustom: pConvCustom, aveCall: p.aveCall || 0,
          callsSales: pCallsSales, callsAgent: p.answered || 0, aveRep: 1
        },
        ring: ringOf(r)
      };
    });
    const leadName = (id) => (M.LEADERS.find((l) => l.id === id) || { short: id }).short;
    const P_ROWS = [
      { sec: 1, keys: ['answered', 'ventas', 'clientes'] },
      { sec: 2, keys: ['conv', 'convCustom', 'aveCall'] },
      { sec: 3, keys: ['callsSales', 'callsAgent', 'aveRep'] }
    ];
    const P_LABELS = {
      answered: 'Llamadas contestadas', ventas: 'Ventas', clientes: 'Clientes',
      conv: '% Conversión ventas', convCustom: '% Conversión clientes', aveCall: 'Promedio duración llamada',
      callsSales: 'Llamadas para venta (Calls/Sales)', callsAgent: 'Llamadas por asesor (Calls/Agent)', aveRep: 'Promedio de asesores'
    };
    const dailySeriesFor = (kk) => {
      const raw = (kk === 'callsAgent' || kk === 'aveRep') ? vm.daily14 : vm.daily;
      const dSrc = (raw ? gb(raw) : null) || {};
      const field = kk === 'aveRep' ? 'reps' : kk;
      return { dates: dSrc.dates || [], vals: (dSrc[field] || []).map((v) => (v == null ? 0 : +v)) };
    };
    const isAdditiveKpi = (kk) => ['answered', 'ventas', 'clientes', 'callsAgent', 'aveRep'].includes(kk);
    const kpiSecHtml = P_ROWS.map((row) => `
      <div class="grid g-3 mk-kpis" data-psec="${row.sec}">
        ${row.keys.map((kk) => `<div class="p-kpi-wrap" data-pk="${kk}" data-psec="${row.sec}">${kpi(kk, k[kk], cmpText())}</div>`).join('')}
      </div>
      <div class="p-dr-host" id="p-dr-${row.sec}"></div>`).join('');

    const pSelLabel = personasMetrics.map((mkKey) => P_LABELS[mkKey] || MET[mkKey]?.label).filter(Boolean).join(' vs. ') || 'Ventas';
    root.innerHTML = `
      <div class="grid g-top-sc">
        ${topCard('Top vendedores', `${state.t.personas.leads.size ? (state.t.personas.leads.size === 1 ? 'Equipo ' : 'Equipos ') + [...state.t.personas.leads].map(leadName).join(', ') : 'Todos los equipos'} · ${topPeriod()}`, scoreSub('personas'), 'p-top')}
        ${card('Answered vs. Ventas', 'Cada círculo es un Rep · tamaño = % Conv. sales · pasa el mouse para ver su tarjeta · clic para filtrar', '<div class="chart tall" id="p-sc"></div>')}
      </div>
      <div class="grid g-main-side fg-side-row">
        ${card('Datos por Rep', `<span id="p-area-sub">${esc(pSelLabel)} por día${personasDesglose ? ' · desglose por asesor' : ''}</span>`, '<div class="chart" id="p-area" style="height:330px"></div>', `<button type="button" class="btn pill mk-desg-btn ${personasDesglose ? 'on' : ''}" id="p-desg-btn" aria-pressed="${personasDesglose}">Desglose</button><span data-rseg></span>`)}
        <div class="card side-card mk-mside"><div class="card-h"><div><h3>Métricas</h3><p>Clic: 1 métrica · Ctrl + clic: 2.ª en eje derecho</p></div></div><div class="side-filter" id="p-mside"></div></div>
      </div>
      <div id="p-compare-host"></div>
      ${kpiSecHtml}
      <div class="card" id="p-detail-card" style="margin-top:14px;">
        <div class="card-h">
          <div><h3>Detalle por vendedor</h3><p>Resumen consolidado por asesor · clic en Desplegar para ver completo</p></div>
          <div class="card-tools"><button type="button" class="btn pill" id="p-table-toggle">${personasTableOpen ? 'Contraer' : 'Desplegar'}</button></div>
        </div>
        <div class="tbl-wrap" id="p-table" style="max-height:${personasTableOpen ? '440px' : '160px'};overflow:auto;"></div>
      </div>`;

    const syncKpiButtons = () => {
      root.querySelectorAll('.p-kpi-wrap').forEach((wrap) => {
        const kk = wrap.getAttribute('data-pk');
        const sec = Number(wrap.getAttribute('data-psec'));
        const kpiEl = wrap.querySelector('.kpi2');
        const desgBtn = wrap.querySelector('.p-kpi-btn-desg');
        const cmpBtn = wrap.querySelector('.p-kpi-btn-cmp');
        const isOpen = personasOpenMap[sec].has(kk);
        const cmpIdx = personasCompareKeys.indexOf(kk);
        if (desgBtn) {
          desgBtn.classList.toggle('on', isOpen);
          desgBtn.setAttribute('aria-pressed', String(isOpen));
          desgBtn.title = isOpen ? 'Cerrar el desglose' : 'Ver desglose por asesor';
        }
        if (cmpBtn) {
          cmpBtn.classList.toggle('on', cmpIdx >= 0);
          cmpBtn.setAttribute('aria-pressed', String(cmpIdx >= 0));
          if (cmpIdx >= 0) cmpBtn.setAttribute('data-badge', String(cmpIdx + 1));
          else cmpBtn.removeAttribute('data-badge');
        }
        if (kpiEl) kpiEl.classList.toggle('open', isOpen || cmpIdx >= 0);
      });
    };

    const renderComparePanel = (scrollIfReady = false) => {
      const host = root.querySelector('#p-compare-host') || $('#p-compare-host');
      if (!host) return;
      syncKpiButtons();
      if (personasCompareKeys.length === 0) { host.innerHTML = ''; return; }
      if (personasCompareKeys.length === 1) {
        const k1 = personasCompareKeys[0];
        host.innerHTML = `<div class="card p-cmp-card" style="padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="font-size:12.5px;"><b>Comparativa (1/2):</b> ${esc(P_LABELS[k1] || k1)} · <span style="color:var(--muted);">Haz clic en el botón comparar de un 2.º KPI para cruzarlos.</span></div>
          <button type="button" class="icon-btn" id="p-cmp-clear" title="Cancelar comparativa" aria-label="Cancelar comparativa">✕</button>
        </div>`;
        host.querySelector('#p-cmp-clear')?.addEventListener('click', () => { personasCompareKeys = []; renderComparePanel(); });
        return;
      }
      const [k1, k2] = personasCompareKeys;
      const l1 = P_LABELS[k1] || k1, l2 = P_LABELS[k2] || k2;
      const col1 = metricColor(k1, c), col2 = metricColor(k2, c);
      host.innerHTML = `
        <div class="card p-cmp-card">
          <div class="card-h">
            <div>
              <h3>Comparativa: ${esc(l1)} vs. ${esc(l2)}</h3>
              <p>Línea de tiempo (eje izquierdo / eje derecho) y cruce consolidado por vendedor</p>
            </div>
            <div class="card-tools">
              <button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar Comparativa">${ICON.expand}</button>
              <button type="button" class="icon-btn" id="p-cmp-clear" title="Cerrar comparativa" aria-label="Cerrar comparativa">✕</button>
            </div>
          </div>
          <div class="chart" id="p-cmp-chart" style="height:290px;"></div>
          <div class="tbl-wrap p-tbl-sticky" id="p-cmp-table" style="max-height:280px;overflow:auto;margin-top:12px;"></div>
        </div>`;
      host.querySelector('#p-cmp-clear')?.addEventListener('click', () => {
        personasCompareKeys = [];
        renderComparePanel();
      });
      if (scrollIfReady) {
        requestAnimationFrame(() => host.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      }

      // Gráfico línea de tiempo con doble eje Y
      const chEl = $('#p-cmp-chart');
      if (chEl && window.echarts) {
        const s1 = dailySeriesFor(k1), s2 = dailySeriesFor(k2);
        const dates = s1.dates.length >= s2.dates.length ? s1.dates : s2.dates;
        const grad1 = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(col1, 0.24) }, { offset: 1, color: alpha(col1, 0.01) }]);
        mk(chEl, {
          ...base(c),
          legend: { top: 0, textStyle: { fontSize: 11.5, color: c.ink2 } },
          grid: { left: Y_SPACE, right: Y_SPACE, top: 38, bottom: 28 },
          tooltip: {
            ...tipBase(c), trigger: 'axis',
            formatter: (ps) => {
              const idx = ps[0]?.dataIndex ?? 0;
              const d = dates[idx] || '';
              return `<div class="chart-tip"><div class="t">${esc(xLab(d))}</div><div class="r"><span><i style="background:${col1}"></i>${esc(l1)}</span><b>${fv(k1, s1.vals[idx] || 0)}</b></div><div class="r"><span><i style="background:${col2}"></i>${esc(l2)}</span><b>${fv(k2, s2.vals[idx] || 0)}</b></div></div>`;
            }
          },
          xAxis: { type: 'category', data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11 } },
          yAxis: [
            { type: 'value', name: l1, nameTextStyle: { color: col1, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(k1, v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            { type: 'value', name: l2, nameTextStyle: { color: col2, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(k2, v) }, splitLine: { show: false } }
          ],
          series: [
            { name: l1, type: 'line', yAxisIndex: 0, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s1.vals, itemStyle: { color: col1 }, lineStyle: { width: 2.6, color: col1 }, areaStyle: { color: grad1 } },
            { name: l2, type: 'line', yAxisIndex: 1, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s2.vals, itemStyle: { color: col2 }, lineStyle: { width: 2.4, type: 'dashed', color: col2 } }
          ]
        });
      }

      // Tabla combinada por vendedor
      const tblEl = $('#p-cmp-table');
      if (tblEl) {
        const sortKey = personasCompareSort === 1 ? k2 : k1;
        const rows = [...reps].filter((r) => Number(r[k1] || 0) > 0 || Number(r[k2] || 0) > 0).sort((a, b) => Number(b[sortKey] || 0) - Number(a[sortKey] || 0));
        const sum1 = rows.reduce((s, r) => s + Number(r[k1] || 0), 0);
        const sum2 = rows.reduce((s, r) => s + Number(r[k2] || 0), 0);
        const tot1 = isAdditiveKpi(k1) ? sum1 : (k[k1]?.v || 0);
        const tot2 = isAdditiveKpi(k2) ? sum2 : (k[k2]?.v || 0);
        const rowsHtml = rows.map((r, idx) => {
          const v1 = Number(r[k1] || 0), v2 = Number(r[k2] || 0);
          const p1 = sum1 > 0 ? (v1 / sum1) * 100 : 0;
          const p2 = sum2 > 0 ? (v2 / sum2) * 100 : 0;
          const photo = window.getUserThumbPhoto ? window.getUserThumbPhoto(r.name) : null;
          return `<tr>
            <td class="num">${idx + 1}</td>
            <td><span class="nm-cell">${miniAvatar(photo, r.ring)}<span>${esc(shortName(r.name))}</span></span></td>
            <td class="r num"><b>${fv(k1, v1)}</b></td>
            <td class="r num">${p1.toFixed(1)}%</td>
            <td class="r num"><b>${fv(k2, v2)}</b></td>
            <td class="r num">${p2.toFixed(1)}%</td>
          </tr>`;
        }).join('');
        tblEl.innerHTML = `<table class="tbl">
          <thead><tr>
            <th>Posc.</th><th>Rep</th>
            <th class="r" style="cursor:pointer" data-cmpsort="0">${esc(l1)} ${personasCompareSort === 0 ? '▼' : ''}</th><th class="r">% Part.</th>
            <th class="r" style="cursor:pointer" data-cmpsort="1">${esc(l2)} ${personasCompareSort === 1 ? '▼' : ''}</th><th class="r">% Part.</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot><tr><td>—</td><td>Total</td><td class="r num">${fv(k1, tot1)}</td><td class="r num">100%</td><td class="r num">${fv(k2, tot2)}</td><td class="r num">100%</td></tr></tfoot>
        </table>`;
        tblEl.querySelectorAll('[data-cmpsort]').forEach((th) => th.addEventListener('click', () => {
          personasCompareSort = Number(th.dataset.cmpsort);
          renderComparePanel();
        }));
      }
      if (window.HubKpiKit) HubKpiKit.decorateCharts(host); else if (window.CSV) CSV.decorate(host);
    };

    // Inyectar botones Comparar + Desglose (estilo Marketing) dentro de .k2-top en cada tarjeta KPI
    root.querySelectorAll('.p-kpi-wrap').forEach((wrap) => {
      const kk = wrap.getAttribute('data-pk');
      const sec = Number(wrap.getAttribute('data-psec'));
      const kpiEl = wrap.querySelector('.kpi2');
      const lblEl = wrap.querySelector('.kpi2 .l');
      if (lblEl && P_LABELS[kk]) lblEl.textContent = P_LABELS[kk];
      if (kpiEl) {
        const topRow = kpiEl.querySelector('.k2-top') || kpiEl;
        const actions = document.createElement('div');
        actions.className = 'p-kpi-actions';

        const cmpBtn = document.createElement('button');
        cmpBtn.type = 'button';
        cmpBtn.className = 'p-kpi-btn-cmp';
        cmpBtn.title = 'Comparar hasta 2 KPIs';
        cmpBtn.setAttribute('aria-label', `Comparar ${P_LABELS[kk] || kk}`);
        cmpBtn.innerHTML = ICON.compare;
        cmpBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        cmpBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const idx = personasCompareKeys.indexOf(kk);
          if (idx >= 0) personasCompareKeys.splice(idx, 1);
          else if (personasCompareKeys.length < 2) personasCompareKeys.push(kk);
          else personasCompareKeys = [personasCompareKeys[1], kk];
          renderComparePanel(personasCompareKeys.length === 2);
        });

        const desgBtn = document.createElement('button');
        desgBtn.type = 'button';
        desgBtn.className = 'p-kpi-btn-desg';
        desgBtn.innerHTML = `${ICON.pie}<span>Desglose</span>`;
        desgBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        desgBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (personasOpenMap[sec].has(kk)) personasOpenMap[sec].delete(kk);
          else personasOpenMap[sec].add(kk);
          renderRowDrawers(sec);
        });

        actions.appendChild(cmpBtn);
        actions.appendChild(desgBtn);
        topRow.appendChild(actions);
      }
    });

    const renderRowDrawers = (sec) => {
      const host = $(`#p-dr-${sec}`);
      const rowDef = P_ROWS.find((r) => r.sec === sec);
      if (!host || !rowDef) return;
      const openKeys = rowDef.keys.filter((kk) => personasOpenMap[sec].has(kk));
      syncKpiButtons();

      if (!openKeys.length) { host.innerHTML = ''; return; }
      const nOpen = openKeys.length; // 1 = 100%, 2 = 50%, 3 = 33%
      const showPhoto = nOpen <= 2;
      const showCmp = nOpen <= 2;
      const is100 = nOpen === 1;

      host.innerHTML = `<div class="p-dr-grid cols-${nOpen}">${openKeys.map((kk) => {
        const desgBtn = is100
          ? `<button type="button" class="btn pill mk-desg-btn ${personasDesgSet.has(kk) ? 'on' : ''}" data-pdesg="${kk}">${ICON.pie}<span>Desglose</span></button>`
          : '';
        const chId = `p-drc-${sec}-${kk}`;
        const tblId = `p-drt-${sec}-${kk}`;
        const bodyHtml = is100
          ? `<div class="p-dr-split"><div class="chart" id="${chId}" style="height:265px;"></div><div class="tbl-wrap p-tbl-sticky" id="${tblId}" style="max-height:265px;overflow:auto;"></div></div>`
          : `<div><div class="chart" id="${chId}" style="height:220px;"></div><div class="tbl-wrap p-tbl-sticky" id="${tblId}" style="max-height:220px;overflow:auto;margin-top:8px;"></div></div>`;
        return `<div class="card" style="min-width:0;">
          <div class="card-h">
            <div><h3>${esc(P_LABELS[kk] || kk)}</h3><p>${is100 ? 'Gráfico de barras y participación por asesor' : 'Participación % por asesor'}</p></div>
            <div class="card-tools">${desgBtn}<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(P_LABELS[kk] || kk)}">${ICON.expand}</button><button type="button" class="icon-btn" data-pclose="${kk}" data-psec="${sec}" title="Contraer">✕</button></div>
          </div>
          ${bodyHtml}
        </div>`;
      }).join('')}</div>`;

      host.querySelectorAll('[data-pclose]').forEach((b) => b.addEventListener('click', () => {
        personasOpenMap[sec].delete(b.dataset.pclose);
        renderRowDrawers(sec);
      }));
      host.querySelectorAll('[data-pdesg]').forEach((b) => b.addEventListener('click', () => {
        const kk = b.dataset.pdesg;
        if (personasDesgSet.has(kk)) personasDesgSet.delete(kk); else personasDesgSet.add(kk);
        renderRowDrawers(sec);
      }));

      openKeys.forEach((kk) => {
        const valOf = (r) => Number(r[kk] || 0);
        const sorted = [...reps].filter((r) => valOf(r) > 0 || kk === 'aveRep').sort((a, b) => valOf(b) - valOf(a));
        const sumVal = sorted.reduce((s, r) => s + valOf(r), 0);
        const totalDisplay = isAdditiveKpi(kk) ? sumVal : (k[kk]?.v || 0);

        // Tabla con Posc., Rep (foto si <=2), Valor (+ comp si <=2), % Part., Total fijo abajo
        const tblEl = $(`#${`p-drt-${sec}-${kk}`}`);
        if (tblEl) {
          const rowsHtml = sorted.map((r, idx) => {
            const v = valOf(r);
            const prevV = r.prevMap ? Number(r.prevMap[kk] || 0) : 0;
            const dVal = v - prevV;
            const pctCmp = prevV > 0 ? ((dVal / prevV) * 100) : (v > 0 ? 100 : 0);
            const part = sumVal > 0 ? (v / sumVal) * 100 : 0;
            const photo = showPhoto && window.getUserThumbPhoto ? window.getUserThumbPhoto(r.name) : null;
            const repCell = showPhoto
              ? `<span class="nm-cell">${miniAvatar(photo, r.ring)}<span>${esc(shortName(r.name))}</span></span>`
              : `<span class="sw-dot" style="background:${r.ring}"></span>${esc(shortName(r.name))}`;
            const cmpHtml = showCmp
              ? `<span style="font-size:10px;margin-left:4px;color:${dVal >= 0 ? 'var(--success,#16a34a)' : 'var(--danger,#dc2626)'};">${dVal >= 0 ? '+' : ''}${pctCmp.toFixed(0)}%</span>`
              : '';
            return `<tr ${xAttr('rep', r.name, shortName(r.name))}><td class="num">${idx + 1}</td><td>${repCell}</td><td class="r num"><b>${fv(kk, v)}</b>${cmpHtml}</td><td class="r num">${part.toFixed(1)}%</td></tr>`;
          }).join('');
          tblEl.innerHTML = `<table class="tbl"><thead><tr><th>Posc.</th><th>Rep</th><th class="r">${esc(P_LABELS[kk] || MET[kk]?.table || MET[kk]?.label || kk)}</th><th class="r">% Part.</th></tr></thead><tbody>${rowsHtml}</tbody><tfoot><tr><td>—</td><td>Total</td><td class="r num">${fv(kk, totalDisplay)}</td><td class="r num">100%</td></tr></tfoot></table>`;
        }

        // Gráfico: 100% = barras estilo Marketing (con Desglose apilado + solo total arriba); 50%/33% = anillo estilo Marketing
        const chEl = $(`#${`p-drc-${sec}-${kk}`}`);
        if (chEl && window.echarts) {
          if (is100) {
            const { dates, vals: totalPerDay } = dailySeriesFor(kk);
            const col = metricColor(kk, c);
            const grad = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: col }, { offset: 1, color: alpha(col, 0.7) }]);
            if (personasDesgSet.has(kk) && sorted.length) {
              const activeSorted = (xsel && xsel.dim === 'rep') ? sorted.filter((r) => xsel.vs.has(r.name)) : sorted;
              const useSorted = activeSorted.length ? activeSorted : sorted;
              const useSum = useSorted.reduce((s, r) => s + valOf(r), 0);
              const topReps = useSorted.slice(0, 6);
              const weights = topReps.map((r) => (useSum > 0 ? valOf(r) / useSum : 1 / topReps.length));
              const wSum = weights.reduce((a, b) => a + b, 0);
              const restW = Math.max(0, 1 - wSum);
              const allWeights = [...weights];
              if (restW > 0.005) allWeights.push(restW);
              const intData = isAdditiveKpi(kk) ? splitDailyIntegers(totalPerDay, allWeights) : null;
              const barEntries = topReps.map((r, i) => ({
                name: shortName(r.name), color: r.ring,
                data: intData ? intData[i] : totalPerDay.map((v) => +((v || 0) * weights[i]).toFixed(1))
              }));
              if (restW > 0.005) {
                barEntries.push({
                  name: 'Otros', color: c.axis,
                  data: intData ? intData[topReps.length] : totalPerDay.map((v) => +((v || 0) * restW).toFixed(1))
                });
              }
              const series = barEntries.map((be, idx) => ({
                name: be.name, type: 'bar', stack: 'tot', barMaxWidth: 30,
                data: be.data,
                itemStyle: { color: be.color, borderRadius: idx === barEntries.length - 1 ? [7, 7, 0, 0] : [0, 0, 0, 0] }
              }));
              series.push({
                name: 'Total', type: 'line', symbolSize: 0, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false },
                data: totalPerDay,
                label: { show: true, position: 'top', distance: 4, color: c.ink, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(kk, p.value) : '') }
              });
              mk(chEl, {
                ...base(c),
                legend: { top: 0, textStyle: { fontSize: 10.5, color: c.ink2 } },
                grid: { left: Y_SPACE, right: 14, top: 36, bottom: 26 },
                tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(col, 0.06) } } },
                xAxis: { type: 'category', data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 10.5 } },
                yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
                series
              });
            } else {
              mk(chEl, {
                ...base(c),
                grid: { left: Y_SPACE, right: 14, top: 28, bottom: 26 },
                tooltip: { ...tipBase(c), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(col, 0.06) } } },
                xAxis: { type: 'category', data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 10.5 } },
                yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10.5 }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
                series: [{
                  name: P_LABELS[kk] || kk, type: 'bar', data: totalPerDay, barMaxWidth: 30,
                  itemStyle: { color: grad, borderRadius: [7, 7, 2, 2] },
                  emphasis: { focus: 'series', itemStyle: { shadowBlur: 12, shadowColor: alpha(col, 0.4) } },
                  label: { show: true, position: 'top', distance: 4, color: c.ink2, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(kk, p.value) : '') }
                }]
              });
            }
          } else {
            // 50% o 33%: anillo estilo Marketing (padAngle, borderRadius, total al centro, % blanco dentro)
            const slices = sorted.slice(0, 7).map((r) => ({ name: shortName(r.name), key: r.name, value: +valOf(r).toFixed(2), color: r.ring }));
            const rest = sorted.slice(7).reduce((s, r) => s + valOf(r), 0);
            if (rest > 0) slices.push({ name: 'Otros', key: 'Otros', value: +rest.toFixed(2), color: c.axis });
            donut(chEl, slices, { value: fv(kk, totalDisplay), label: 'Total periodo', metric: P_LABELS[kk] || kk, fmt: (v) => fv(kk, v) });
          }
        }
      });
      if (window.HubKpiKit) {
        HubKpiKit.decorateCharts(host);
        const openCount = P_ROWS.reduce((s, r) => s + personasOpenMap[r.sec].size, 0);
        const totalCount = P_ROWS.reduce((s, r) => s + r.keys.length, 0);
        HubKpiKit.syncFilterDesg({
          openCount,
          totalCount,
          onShowAll: () => { P_ROWS.forEach((r) => r.keys.forEach((kk) => personasOpenMap[r.sec].add(kk))); [1, 2, 3].forEach(renderRowDrawers); },
          onHideAll: () => { P_ROWS.forEach((r) => personasOpenMap[r.sec].clear()); [1, 2, 3].forEach(renderRowDrawers); }
        });
      } else if (window.CSV) CSV.decorate(host);
    };

    renderComparePanel();
    [1, 2, 3].forEach(renderRowDrawers);

    // Datos por Rep + Desglose por asesor + Métricas (clic = 1, Ctrl+clic = 2 en eje derecho)
    const renderPersonasArea = () => {
      const el = $('#p-area');
      if (!el || !window.echarts) return;
      const m1 = personasMetrics[0] || 'ventas';
      const s1 = dailySeriesFor(m1);
      if (!s1.dates.length) { el.innerHTML = emptyState(); return; }
      if (personasDesglose) {
        const baseReps = [...reps].filter((r) => Number(r[m1] || 0) > 0).sort((a, b) => Number(b[m1] || 0) - Number(a[m1] || 0));
        const activeReps = (xsel && xsel.dim === 'rep') ? baseReps.filter((r) => xsel.vs.has(r.name)) : baseReps;
        const sortedReps = activeReps.length ? activeReps : baseReps;
        const topR = sortedReps.slice(0, 6);
        const totR = sortedReps.reduce((s, r) => s + Number(r[m1] || 0), 0);
        const weights = topR.map((r) => (totR > 0 ? Number(r[m1] || 0) / totR : 1 / Math.max(topR.length, 1)));
        const wSum = weights.reduce((a, b) => a + b, 0);
        const restW = Math.max(0, 1 - wSum);
        const allW = [...weights];
        if (restW > 0.005) allW.push(restW);
        const intData = isAdditiveKpi(m1) ? splitDailyIntegers(s1.vals, allW) : null;
        const ser = topR.map((r, i) => ({
          name: shortName(r.name), color: r.ring,
          data: intData ? intData[i] : s1.vals.map((v) => +((v || 0) * weights[i]).toFixed(1))
        }));
        if (restW > 0.005) ser.push({ name: 'Otros', color: c.axis, data: intData ? intData[topR.length] : s1.vals.map((v) => +((v || 0) * restW).toFixed(1)) });
        if (isAdditiveKpi(m1)) {
          stackedArea(el, s1.dates, ser, { yName: P_LABELS[m1] || m1, sel: {}, sideLegend: false });
        } else {
          mk(el, {
            ...base(c), legend: { show: true, top: 0, left: 0, textStyle: { color: c.ink2, fontSize: 11.5 } },
            grid: { left: Y_SPACE, right: 14, top: 34, bottom: 28 },
            tooltip: { ...tipBase(c), trigger: 'axis' },
            xAxis: { type: 'category', boundaryGap: false, data: s1.dates.map(xLab), axisLabel: { color: c.muted, fontSize: 11 } },
            yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fv(m1, v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            series: ser.map((s) => ({ name: s.name, type: 'line', smooth: 0.3, showSymbol: false, data: s.data, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color } }))
          });
        }
      } else if (personasMetrics.length === 2) {
        const m2 = personasMetrics[1], s2 = dailySeriesFor(m2);
        const col1 = metricColor(m1, c), col2 = metricColor(m2, c);
        const grad1 = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(col1, 0.24) }, { offset: 1, color: alpha(col1, 0.01) }]);
        mk(el, {
          ...base(c), legend: { top: 0, textStyle: { fontSize: 11.5, color: c.ink2 } },
          grid: { left: Y_SPACE, right: Y_SPACE, top: 34, bottom: 28 },
          tooltip: { ...tipBase(c), trigger: 'axis' },
          xAxis: { type: 'category', boundaryGap: false, data: s1.dates.map(xLab), axisLabel: { color: c.muted, fontSize: 11 } },
          yAxis: [
            { type: 'value', name: P_LABELS[m1] || m1, nameTextStyle: { color: col1, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(m1, v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
            { type: 'value', name: P_LABELS[m2] || m2, nameTextStyle: { color: col2, fontSize: 10.5 }, axisLabel: { color: c.muted, fontSize: 10.5, formatter: (v) => fv(m2, v) }, splitLine: { show: false } }
          ],
          series: [
            { name: P_LABELS[m1] || m1, type: 'line', yAxisIndex: 0, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s1.vals, itemStyle: { color: col1 }, lineStyle: { width: 2.5, color: col1 }, areaStyle: { color: grad1 } },
            { name: P_LABELS[m2] || m2, type: 'line', yAxisIndex: 1, smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s2.vals, itemStyle: { color: col2 }, lineStyle: { width: 2.3, type: 'dashed', color: col2 } }
          ]
        });
      } else {
        const col1 = metricColor(m1, c);
        const grad1 = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(col1, 0.28) }, { offset: 1, color: alpha(col1, 0.02) }]);
        mk(el, {
          ...base(c), grid: { left: Y_SPACE, right: 16, top: 26, bottom: 28 },
          tooltip: { ...tipBase(c), trigger: 'axis' },
          xAxis: { type: 'category', boundaryGap: false, data: s1.dates.map(xLab), axisLabel: { color: c.muted, fontSize: 11 } },
          yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fv(m1, v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
          series: [{ name: P_LABELS[m1] || m1, type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 6, data: s1.vals, itemStyle: { color: col1 }, lineStyle: { width: 2.5, color: col1 }, areaStyle: { color: grad1 }, label: { show: s1.dates.length <= 16, position: 'top', color: c.ink, fontSize: 10.5, fontWeight: 700, formatter: (p) => (p.value > 0 ? fv(m1, p.value) : '') } }]
        });
      }
    };
    const syncPersonasMetricsUI = () => {
      const dBtn = $('#p-desg-btn');
      if (dBtn) { dBtn.classList.toggle('on', personasDesglose); dBtn.setAttribute('aria-pressed', String(personasDesglose)); }
      const msideEl = $('#p-mside');
      if (msideEl) {
        msideEl.querySelectorAll('.dd-opt').forEach((el, idx) => {
          const mkKey = PERSONAS_METRIC_OPTS[idx];
          const posIdx = personasMetrics.indexOf(mkKey);
          el.classList.toggle('on', posIdx >= 0);
          const axTag = el.querySelector('.ax-tag');
          if (axTag) axTag.textContent = (!personasDesglose && posIdx >= 0 && personasMetrics.length === 2) ? (posIdx === 0 ? 'Izq.' : 'Der.') : '';
        });
      }
      const sub = $('#p-area-sub');
      if (sub) {
        const lbl = personasMetrics.map((x) => P_LABELS[x] || MET[x]?.label).filter(Boolean).join(' vs. ');
        sub.textContent = `${lbl} por día${personasDesglose ? ' · desglose por asesor' : (personasMetrics.length === 2 ? ' · 2.ª en eje derecho' : '')}`;
      }
    };
    renderPersonasArea();
    $('#p-desg-btn')?.addEventListener('click', () => {
      personasDesglose = !personasDesglose;
      if (personasDesglose && personasMetrics.length > 1) personasMetrics = [personasMetrics[0]];
      syncPersonasMetricsUI();
      renderPersonasArea();
    });
    const pMside = $('#p-mside');
    if (pMside) {
      const mColors = GRUPO_METRIC_COLORS(c);
      PERSONAS_METRIC_OPTS.forEach((mkKey) => {
        const val = k[mkKey] && !k[mkKey].empty ? fv(mkKey, k[mkKey].v) : '—';
        const posIdx = personasMetrics.indexOf(mkKey);
        const axTxt = (!personasDesglose && posIdx >= 0 && personasMetrics.length === 2) ? (posIdx === 0 ? 'Izq.' : 'Der.') : '';
        const row = h(`<div class="dd-opt ${posIdx >= 0 ? 'on' : ''}"><span class="box"></span><span class="sw" style="background:${mColors[mkKey] || c.blue}"></span><span>${esc(MET[mkKey]?.label || P_LABELS[mkKey])}</span><span class="ax-tag" style="font-size:10px;color:var(--accent);font-weight:700;margin-left:auto;margin-right:6px;">${axTxt}</span><span class="extra num">${esc(val)}</span></div>`);
        row.addEventListener('click', (e) => {
          const isMulti = !!(e && (e.ctrlKey || e.metaKey));
          const curIdx = personasMetrics.indexOf(mkKey);
          if (!isMulti) {
            if (personasMetrics.length === 1 && personasMetrics[0] === mkKey) return;
            personasMetrics = [mkKey];
          } else {
            if (curIdx >= 0) {
              if (personasMetrics.length <= 1) { toast('Debe quedar al menos una métrica.'); return; }
              personasMetrics.splice(curIdx, 1);
            } else {
              if (personasMetrics.length >= 2) personasMetrics.shift();
              personasMetrics.push(mkKey);
              personasDesglose = false;
            }
          }
          syncPersonasMetricsUI();
          renderPersonasArea();
        });
        pMside.appendChild(row);
      });
    }

    // Top vendedores
    {
      const pool = ALL_LEADERS().filter((L) => L !== 'OTRO').flatMap((L) => topVM('personas', { leads: new Set([L]) }).reps || []);
      const tr = pool.map((r) => ({ ...r, conv: r.answered ? (r.ventas / r.answered) * 100 : 0, callsSales: r.clientes ? r.answered / r.clientes : null, ring: ringOf(r) }));
      const sel = state.t.personas.leads;
      const ranked = rankScores(tr.filter((r) => !sel.size || sel.has(r.lead)).map((r) => ({ key: r.name, name: shortName(r.name), sub: `Equipo ${leadName(r.lead)}`, photo: (window.getUserThumbPhoto ? window.getUserThumbPhoto(r.name) : null), ring: r.ring, ventas: r.ventas, conv: r.conv, callsSales: r.callsSales, answered: r.answered, lead: r.lead })));
      const u = currentUser();
      const me = u.role === 'vendedor' ? { key: u.name, label: 'Tu puesto' } : null;
      const team = u.role === 'lider' ? new Set(ranked.filter((i) => i.lead === u.id).map((i) => i.key)) : null;
      const note = u.role === 'admin' ? 'Vista de administrador: ves el ranking completo. Cada vendedor verá debajo su puesto.' : u.role === 'lider' ? (team.size ? `Resaltados los ${team.size} vendedores de tu equipo.` : 'Tu equipo no tiene actividad en el período.') : '';
      $('#p-top').innerHTML = topRankingHTML(ranked, { visible: 7, me, team, note, score: false, layout: 'stack' });
    }

    const withVol = reps.filter((r) => r.ventas > 0);
    if (withVol.length) {
      scatterGlass($('#p-sc'), withVol.map((r) => ({ name: r.name, short: shortName(r.name), x: r.answered, y: r.ventas, size: Math.round(Math.min(50, Math.max(24, 20 + Math.sqrt(Math.max(0, r.conv)) * 3.0))), ring: r.ring, photo: (window.getUserThumbPhoto ? window.getUserThumbPhoto(r.name) : null), r })), {
        xKey: 'answered', yKey: 'ventas', xName: 'Answered', yName: 'Ventas', labelTop: 5, zero: true, dim: 'rep',
        tip: (p) => glassTip({ name: shortName(p.r.name), role: `Vendedor · ${leadName(p.r.lead)}`, ring: p.ring, photo: p.photo || (window.getUserThumbPhoto ? window.getUserThumbPhoto(p.r.name) : null), mini: [['Answered', fmt.int(p.r.answered)], ['Ventas', fmt.int(p.r.ventas)], ['Clientes', fmt.int(p.r.clientes)]], chip: ['% Conv. sales', fmt.pct(p.r.conv)] }),
      });
    } else $('#p-sc').outerHTML = emptyState();

    // Detalle por vendedor (compacto abajo con botón Desplegar)
    $('#p-table-toggle')?.addEventListener('click', () => {
      personasTableOpen = !personasTableOpen;
      const tbl = $('#p-table');
      const btn = $('#p-table-toggle');
      if (tbl) tbl.style.maxHeight = personasTableOpen ? '440px' : '160px';
      if (btn) btn.textContent = personasTableOpen ? 'Contraer' : 'Desplegar';
    });
    $('#p-table').innerHTML = (() => {
      const mxA = Math.max(...reps.map((r) => r.answered), 1), mxV = Math.max(...reps.map((r) => r.ventas), 1), mxD = Math.max(...reps.map((r) => r.aveCall), 1), mxC = Math.max(...reps.map((r) => r.conv), 1);
      const b = (v, m, col) => `<span class="track"><span class="bar" style="width:${(v / m) * 100}%;background:${col}"></span></span>`;
      return `<table class="tbl"><thead><tr><th>Rep</th><th class="r">Answered</th><th class="r">Ventas</th><th class="r">Calls / Sales</th><th class="r">Ave. call length</th><th class="r">% Conv. sales</th></tr></thead><tbody>${[...reps].sort((a, b2) => b2.conv - a.conv).map((r) => `<tr ${xAttr('rep', r.name, shortName(r.name))}><td><span class="nm-cell">${miniAvatar(window.getUserThumbPhoto ? window.getUserThumbPhoto(r.name) : null, r.ring)}<span>${esc(r.name)}</span></span></td>
        <td class="r"><div class="bar-cell"><span class="num">${fmt.int(r.answered)}</span>${b(r.answered, mxA, metricColor('answered', c))}</div></td>
        <td class="r"><div class="bar-cell"><span class="num">${fmt.int(r.ventas)}</span>${b(r.ventas, mxV, metricColor('ventas', c))}</div></td>
        <td class="r num">${r.callsSales == null ? '—' : fmt.dec(r.callsSales, 2)}</td>
        <td class="r"><div class="bar-cell"><span class="num">${fmt.dur(r.aveCall)}</span>${b(r.aveCall, mxD, metricColor('aveCall', c))}</div></td>
        <td class="r"><div class="bar-cell"><span class="num">${fmt.pct(r.conv, 2)}</span>${b(r.conv, mxC, metricColor('conv', c))}</div></td></tr>`).join('')}</tbody></table>`;
    })();
  };

  // =====================================================================
  // Render principal
  // =====================================================================
  function renderTab() {
    if (typeof expanded !== 'undefined' && expanded) setExpanded(null);
    disposeCharts();
    const root = $('#tabContent');
    themeLead = state.tab === 'personas' && state.t.personas.leads.size === 1 ? [...state.t.personas.leads][0] : null;
    applyLeaderTheme();
    let vm = M.view(state.tab, filtersFor(state.tab));
    // Filtro desde un gráfico: como en Looker, los gráficos de esa dimensión NO se filtran a sí mismos (siguen
    // completos, con lo elegido resaltado y lo demás atenuado); sus datos salen de la vista sin ese filtro.
    if (xsel) {
      const SRC = { cuenta: { cuenta: ['byCuenta', 'totals'] }, grupo: { lead: ['byLeader', 'total'] }, personas: { rep: ['reps'] } };
      const keys = (SRC[state.tab] || {})[xsel.dim];
      if (keys) { const all = M.view(state.tab, filtersFor(state.tab, false)); vm = { ...vm, all }; keys.forEach((k2) => (vm[k2] = all[k2])); }
    }
    // Color de lo elegido para la fila resaltada y la píldora (CSS --xc)
    document.documentElement.style.setProperty('--xc', xColor() || 'transparent');
    const badge = $('#sourceBadge');
    if (badge) {
      badge.className = 'source ' + vm.source;
      // 'real_postgres' = datos cargados desde BD del Hub (fuente conectada).
      // 'real' = captura congelada de Looker. Ambos son reales.
      const isRealSrc = vm.source === 'real' || vm.source === 'real_postgres';
      const srcLabel = vm.source === 'real_postgres' ? 'Datos reales · Hub (PostgreSQL)' : `Datos reales · Looker ${window.REAL ? window.REAL.extractedAt : ''}`;
      badge.innerHTML = isRealSrc ? `<span class="dot"></span>${srcLabel}` : '<span class="dot"></span>Datos de ejemplo · falta conectar la fuente';
      badge.title = isRealSrc ? 'Datos leídos directamente de la BD del Hub.' : 'Con estos filtros se recalcula sobre datos de ejemplo. Al conectar la fuente real se reemplazan sin cambiar el diseño.';
    }
    if (vm.empty) { root.innerHTML = emptyState(); return; }
    curVM = vm;
    if (window.HubKpiKit && state.tab !== 'grupo' && state.tab !== 'personas') HubKpiKit.clearFilterDesg();
    view[state.tab](vm, root);
    document.querySelectorAll('#tabContent [data-rseg]').forEach((s) => s.replaceWith(...(window.Gran ? [Gran.select(state.gran, (v) => { state.gran = v; const go = () => renderTab(); window.Loader ? Loader.run(go, 'Cambiando la vista') : go(); })] : []), rangeSeg())); if (window.CSV) CSV.decorate(document.querySelector('#tabContent')); // CSV de cada gráfica // cápsula de período en las gráficas por fecha (17/11)
  }

  // =====================================================================
  // Marco: tema, menú, avisos
  // =====================================================================
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  const isDark = () => { const a = document.documentElement.getAttribute('data-theme'); return a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  const syncThemeLabel = () => { if ($('#themeLabel')) $('#themeLabel').innerHTML = isDark() ? 'LIGHT<br>MODE' : 'DARK<br>MODE'; };
  if ($('#themeToggle')) $('#themeToggle').addEventListener('click', () => { const next = isDark() ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', next); store.set('ts-theme', next); syncThemeLabel(); renderFilters(); renderTabFilters(); renderTab(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.getAttribute('data-theme')) { syncThemeLabel(); renderTab(); } });
  if ($('#menuBtn')) $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.toggle('nav-open'); });
  document.addEventListener('click', (e) => { if (document.body.classList.contains('nav-open') && !$('#sidebar').contains(e.target)) document.body.classList.remove('nav-open'); });
  document.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toast('Esta sección todavía no está en la copia: por ahora están Team Sales y Fastgem.'); }));
  if ($('#refreshBtn')) $('#refreshBtn').addEventListener('click', () => { renderTab(); toast('Vista actualizada · captura de Looker del ' + window.REAL.extractedAt); });
  // Filas de tabla y del ranking que filtran la sección (atributos de xAttr): un solo manejador para toda la pestaña.
  const xPickOf = (e) => { const el = e.target.closest && e.target.closest('#tabContent [data-xdim]'); return el && !e.target.closest('button, a, input') ? el : null; };
  // Guard: solo procesar clics cuando Team Sales es la sección activa. Si el
  // usuario está en otra (p. ej. Marketing) este listener global del documento
  // también vería el clic y, al llamar renderTab(), reescribiría #tabContent
  // trayendo al usuario de regreso aquí por accidente.
  document.addEventListener('click', (e) => {
    if (window.HUB_SECCION && window.HUB_SECCION !== 'team-sales') return;
    const el = xPickOf(e);
    if (!el) return;
    if (!XDIM_NAME[el.dataset.xdim]) return;
    setX(el.dataset.xdim, el.dataset.xv, el.dataset.xl);
  });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = xPickOf(e); if (el && e.target === el) { e.preventDefault(); setX(el.dataset.xdim, el.dataset.xv, el.dataset.xl); } });
  // Redimensiona las gráficas dentro de un contenedor (los paneles se recalculan con _rebuild)
  const resizeIn = (root) => root.querySelectorAll('.chart').forEach((el) => { const inst = echarts.getInstanceByDom(el); if (!inst) return; el._rebuild ? el._rebuild() : inst.resize(); });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => resizeIn(document), 120); });

  // ---------- Tarjetas ampliables ----------
  let expanded = null;
  function setExpanded(cardEl) {
    if (expanded) {
      const prev = expanded;
      prev.classList.remove('expanded');
      const b = prev.querySelector('[data-expand]'); b.innerHTML = ICON.expand; b.title = 'Ampliar';
      expanded = null;
      $('#backdrop').classList.remove('show');
      document.body.classList.remove('has-expanded');
      requestAnimationFrame(() => resizeIn(prev));
      if (prev === cardEl) return;
    }
    if (!cardEl) return;
    cardEl.classList.add('expanded');
    const b = cardEl.querySelector('[data-expand]'); b.innerHTML = ICON.collapse; b.title = 'Cerrar';
    expanded = cardEl;
    $('#backdrop').classList.add('show');
    document.body.classList.add('has-expanded');
    requestAnimationFrame(() => resizeIn(cardEl));
    setTimeout(() => resizeIn(cardEl), 240);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-expand]'); if (b) { e.stopPropagation(); setExpanded(b.closest('.card')); } });
  $('#backdrop').addEventListener('click', () => setExpanded(null));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && expanded && !openDD) setExpanded(null); });

  syncThemeLabel();
  if (!canGrupo() && state.tab === 'grupo') state.tab = 'personas'; // el vendedor no ve Grupo

  // 23/11 (pedido del usuario): al cargar datos reales, el ancla (M.anchor) se actualiza con la
  // fecha más reciente de los registros; hay que recalcular el rango activo con el preset
  // actual (p.ej. '14d') para que el dashboard muestre hasta hoy y no hasta la fecha fija del DEFAULTS.
  const refreshDateFromAnchor = () => {
    const p = PRESETS.find((x) => x.id === state.g.preset);
    if (!p) return;
    const nr = p.range();
    state.g.from = nr.from;
    state.g.to = nr.to;
    state.g.days.clear();
    state.g.cuentas = ALL_CUENTAS();
    state.t.grupo.leads = new Set();
  };

  window.TeamSalesApp = {
    render: async () => {
      try {
        if (M.loadRealData && !M.isLoaded()) {
          await M.loadRealData();
          refreshDateFromAnchor();
        }
        renderFilters();
        renderSubtabs();
        renderTabFilters();
        renderTab();
      } catch (err) {
        console.error('Error iniciando TeamSalesApp:', err);
      } finally {
        if (window.Loader) Loader.hide(0);
      }
    },
    refresh: async () => {
      try {
        if (M.loadRealData) {
          await M.loadRealData(true);
          refreshDateFromAnchor();
        }
        renderFilters();
        renderSubtabs();
        renderTabFilters();
        renderTab();
      } catch (err) {
        console.error('Error refrescando TeamSalesApp:', err);
      } finally {
        if (window.Loader) Loader.hide(0);
      }
    },
    dispose: disposeCharts
  };

  if (window.HUB_SECCION === 'team-sales' || document.getElementById('copyNoteText')) {
    window.TeamSalesApp.render();
  }

})();
