/* Ring Central — copia de trabajo. UI, filtros y gráficas (ECharts).
   Una sola página, en el orden de la página "Ring Central" de Looker (leída en vivo el 17/11):
     encabezado (Fecha · Cuenta · Campaña · Lead Rep · Rep · Limpiar filtros) → "Llamadas ANSWERED agrupadas por cuenta" →
     Cuenta | Campaña (torta arriba, tabla abajo) → Lead Rep | Rep → tabla dinámica por hora → combinada por hora → tabla final.
   Mismos componentes y estética que Fastgem Leads y Fastgem: filtros píldora, cápsula de período, CSV, tortas con centro y
   tabla de Looker, calor naranja, filtro desde los gráficos, tarjetas ampliables. */
(function () {
  const M = window.RingCentralModel || window.Model;
  const D = M.dates;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // =====================================================================
  // Formato (es-CO, como Looker)
  // =====================================================================
  const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF = [nf(0), nf(1), nf(2)];
  const p2 = (n) => String(n).padStart(2, '0');
  const fmt = {
    int: (v) => (v == null ? '—' : NF[0].format(Math.round(v))),
    pct1: (v) => (v == null ? '—' : NF[1].format(v) + ' %'), // Looker: -18,2 % · 75,3 %
    hms: (s) => (s == null || isNaN(s) ? '—' : (s = Math.round(s), `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`)), // Handle Time (Ave.): 00:11:20
    date: (iso) => new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(D.parse(iso)).replace('.', ''),
    dateLong: (iso) => new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(D.parse(iso)),
    hora: (hh) => `${hh % 12 || 12} ${hh < 12 ? 'a. m.' : 'p. m.'}`, // encabezado de la tabla dinámica de Looker: 3a.m. … 3p.m.
  };

  // =====================================================================
  // Iconos
  // =====================================================================
  const ICON = {
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    up: '<svg viewBox="0 0 10 10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  };

  // =====================================================================
  // Colores (tokens CSS, respetan claro/oscuro). Fijos por cuenta y por líder, como las otras secciones.
  // =====================================================================
  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const isHex = (s) => /^#[0-9a-f]{6}$/i.test(s || '');
  const mixHex = (hex, t) => { if (!isHex(hex)) return hex; const n = parseInt(hex.slice(1), 16), to = t < 0 ? 0 : 255, a = Math.abs(t); const ch = (s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * a); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const lerpHex = (stops, t) => { t = Math.max(0, Math.min(1, t)); const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i; const a = parseInt(stops[i].replace('#', ''), 16), b = parseInt(stops[i + 1].replace('#', ''), 16); const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * f); return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const alpha = (hex, a) => { const n = parseInt(String(hex).replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  const inkOn = (hex) => { if (!isHex(hex)) return '#0b0b0b'; const n = parseInt(hex.slice(1), 16); const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return (0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]) > 0.36 ? '#0b0b0b' : '#ffffff'; };

  // Filtro desde un gráfico (como el filtro cruzado de Looker y las otras secciones): xsel = { dim, vs: Set, labels: Map }.
  // Mientras está activo, todos los gráficos toman tonos del color de lo elegido; el calor sigue en naranja.
  let xsel = null;
  const XKEYS = ['blue', 'yellow', 'aqua', 'orange', 'magenta', 'violet', 'green', 'red'];
  const XTONES = [0, -0.3, 0.42, -0.52, 0.62, 0.22, -0.16, 0.78];
  const C0 = () => ({
    ink: cv('--ink'), ink2: cv('--ink-2'), muted: cv('--muted'), grid: cv('--grid'), axis: cv('--axis'), surface: cv('--surface'), surface2: cv('--surface-2'), hair: cv('--hair'), hair2: cv('--hair-2'),
    blue: cv('--s-blue'), orange: cv('--s-orange'), aqua: cv('--s-aqua'), yellow: cv('--s-yellow'), magenta: cv('--s-magenta'), green: cv('--s-green'), violet: cv('--s-violet'), red: cv('--s-red'),
    ans: cv('--c-answered'), // mismo color de Answered que Team Sales
    heat: ['--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5', '--heat-6', '--heat-7'].map(cv), // escala naranja (fastgem.css)
    heatTint: cv('--heat-5'),
  });
  const C = () => {
    const c = C0();
    if (!xsel) return c;
    const base = xColor(c);
    const keys = [...XKEYS].sort((a, b) => (c[b] === base) - (c[a] === base)); // el color de lo elegido queda igual
    keys.forEach((k, i) => (c[k] = mixHex(base, XTONES[i])));
    c.ans = base;
    return c;
  };

  // Cuentas: Allitech azul, ROYI magenta, HERI violeta, NEXOTL aqua y el resto en grises distintos (para leer el área).
  const CUENTA_KEY = { 'Allitech Mobile': 'blue', 'ROYI Fibra': 'magenta', 'HERI Mobile': 'violet', NEXOTL: 'aqua' };
  // Grises distinguibles para las otras cuentas con llamadas (ni muy claros ni iguales entre sí).
  const GREY_T = { 'Taekno Mobile': -0.14, 'Heri (Meta)': -0.4, 'HNET Mobile': 0.28 };
  // En oscuro el gris del eje ya es oscuro: los tonos van al revés (más claros) para no perderse en el fondo.
  const cuentaColor = (n, c = C()) => (CUENTA_KEY[n] ? c[CUENTA_KEY[n]] : mixHex(c.axis, (GREY_T[n] ?? -0.05) * (isDark() ? -1 : 1)));
  // Lead Rep: mismo color por grupo que Team Sales, Fastgem y Leads; asociados con el suyo; "0" y CS en gris.
  const leadId = (n) => { const m = /GRUPO\s*(\d)/i.exec(n || ''); return m ? 'G' + m[1] : /^ENLACE/i.test(n) ? 'ENLACE' : /^OCR/i.test(n) ? 'OCR' : /^GBS/i.test(n) ? 'GBS' : null; };
  const idColor = (id, c = C()) => ({ G1: c.blue, G2: c.orange, G3: c.aqua, G4: c.yellow, G5: c.magenta, GBS: c.violet, OCR: c.red, ENLACE: c.green }[id] || c.axis);
  const leadColor = (n, c = C()) => idColor(leadId(n), c);
  // Looker trae el Lead Rep vacío como "0" en las tablas y "null" en la lista: se muestra "0" con su aclaración.
  const leadLabel = (n) => (n === '0' ? '0 (sin Lead Rep)' : n);
  const repColor = (ext, c = C()) => leadColor(M.leadOfRep(ext), c);
  const repName = (ext) => (M.REP[ext] || {}).name || ext;
  // Campaña: cuenta de su Queue ("OTRO" agrupa varias cuentas: gris)
  const campCuenta = (name) => { const cs = [...new Set(M.CAMP.filter((x) => x.name === name).map((x) => x.cuenta))]; return cs.length === 1 ? cs[0] : null; };
  // Tonos dentro de una misma familia (campañas de una cuenta, Rep de un mismo Lead Rep), del más intenso al más claro.
  const tones = (names, familyOf, colorOf) => { const nth = {}, out = {}; names.forEach((n) => { const f = familyOf(n); nth[f] = (nth[f] ?? -1) + 1; out[n] = mixHex(colorOf(n), Math.min(0.62, nth[f] * 0.18)); }); return out; };

  // ---------- Filtro desde los gráficos ----------
  const XDIM_NAME = { cuenta: 'Cuenta', campaign: 'Campaña', lead: 'Lead Rep', rep: 'Rep' };
  const XKEY = { cuenta: 'cuentas', campaign: 'campaigns', lead: 'leadreps', rep: 'reps' };
  function xColor(c0 = C0()) {
    if (!xsel) return null;
    const v = [...xsel.vs][0];
    const col = { cuenta: () => cuentaColor(v, c0), lead: () => leadColor(v, c0), rep: () => repColor(v, c0), campaign: () => (campCuenta(v) ? cuentaColor(campCuenta(v), c0) : null) }[xsel.dim]();
    return !col || col === c0.axis || !isHex(col) ? cv('--accent') : col; // sin color propio o gris: el acento del HUB
  }
  const xOn = (dim, v) => !!xsel && xsel.dim === dim && xsel.vs.has(v);
  const xOff = (dim, v) => !!xsel && xsel.dim === dim && !xsel.vs.has(v);
  const xText = () => { const l = [...new Set(xsel.labels.values())]; return l.length <= 2 ? l.join(', ') : `${l[0]} y ${l.length - 1} más`; };
  const xAttr = (dim, v, label = v, cls = '') => `data-xdim="${dim}" data-xv="${esc(v)}" data-xl="${esc(label)}" class="x-pick ${cls} ${xOn(dim, v) ? 'x-on' : xOff(dim, v) ? 'x-off' : ''}" tabindex="0" title="${xOn(dim, v) ? 'Clic para quitarla del filtro' : xsel && xsel.dim === dim ? `Clic para sumar ${esc(label)} al filtro` : `Clic para filtrar la sección por ${esc(label)}`}"`;
  // Varias a la vez: clic en otra opción de la misma dimensión la suma; clic en una elegida la quita; otra dimensión empieza
  // de nuevo. vals puede traer varias claves (la porción de un Rep cuyo nombre tiene dos extensiones).
  function setX(dim, vals, label, multi = !!window._hubMultiClick) {
    vals = [].concat(vals);
    if (!multi) {
      if (xsel && xsel.dim === dim && xsel.vs.size === vals.length && vals.every((v) => xsel.vs.has(v))) xsel = null;
      else xsel = { dim, vs: new Set(vals), labels: new Map(vals.map((v) => [v, label])) };
    } else {
      if (!xsel || xsel.dim !== dim) xsel = { dim, vs: new Set(vals), labels: new Map(vals.map((v) => [v, label])) };
      else if (vals.every((v) => xsel.vs.has(v))) { vals.forEach((v) => { xsel.vs.delete(v); xsel.labels.delete(v); }); if (!xsel.vs.size) xsel = null; }
      else vals.forEach((v) => { xsel.vs.add(v); xsel.labels.set(v, label); });
    }
    renderFilters(); renderTab();
    if (xsel) toast(`Sección filtrada por ${XDIM_NAME[dim]}: ${xText()}. Clic para ver solo una · Ctrl + clic para seleccionar varias.`);
  }

  // =====================================================================
  // Estado y filtros
  // =====================================================================
  // Looker abre la página con "este mes hasta ayer" (captura: 1–16 nov 2026) y todos los controles en "todos".
  const DEFAULTS = () => ({ preset: 'mes', from: M.realRange.from, to: M.realRange.to, days: new Set(), weekdays: new Set(), cuentas: new Set(), campaigns: new Set(), leadreps: new Set(), reps: new Set() });
  const state = { g: DEFAULTS(), gran: 'dia' };
  // "Vista" de las gráficas por fecha (17/11): Día · Semana · Mes · Trimestre · Anual (js/granular.js).
  const xLab = (s) => (window.Gran ? Gran.label(s, state.gran) : fmt.date(s));
  const xTip = (s) => (window.Gran ? Gran.title(s, state.gran) : fmt.dateLong(s));
  // Cuentas ocultas en el área (tarjeta "Cuenta" de casillas). No es un filtro: "Limpiar filtros" no la toca, como en Fastgem.
  const areaOff = new Set();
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
    { id: 'trim', short: 'Trimestre', range: () => { const y = D.addDays(M.anchor, -1), m = +y.slice(5, 7), q0 = String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0'); return { from: `${y.slice(0, 4)}-${q0}-01`, to: y }; } },
    { id: 'anual', short: 'Anual', range: () => { const y = D.addDays(M.anchor, -1); return { from: `${y.slice(0, 4)}-01-01`, to: y }; } },
  ];
  // withX = false: sin el filtro desde un gráfico (para el gráfico donde se hizo clic, que no se filtra a sí mismo).
  const filters = (withX = true) => {
    const g = state.g;
    const f = { from: g.from, to: g.to, days: g.days, weekdays: g.weekdays, cuentas: g.cuentas, campaigns: g.campaigns, leadreps: g.leadreps, reps: g.reps };
    if (withX && xsel) f[XKEY[xsel.dim]] = new Set(xsel.vs);
    return f;
  };

  // ---------- Selector múltiple (igual al de las otras secciones: nunca todo desmarcado, "Solamente", "Desmarcar todo") ----------
  let openDD = null;
  document.addEventListener('click', (e) => { if (openDD && !openDD.contains(e.target)) { openDD.classList.remove('open'); openDD = null; } });
  function toggleDD(el) { if (openDD && openDD !== el) openDD.classList.remove('open'); el.classList.toggle('open'); openDD = el.classList.contains('open') ? el : null; if (openDD) { const i = el.querySelector('input'); if (i && i.type === 'search') setTimeout(() => i.focus(), 0); } }
  function multiSelect({ label, options, selected, onChange, allLabel = 'Todos', quick = [] }) {
    const el = h(`<div class="dd"><button class="dd-btn" type="button"><span class="lbl">${esc(label)}</span><span class="val"></span><span class="count" hidden></span><span class="chev">${ICON.chev}</span></button>
      <div class="dd-panel" role="listbox" aria-label="${esc(label)}">
        <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar" aria-label="Buscar en ${esc(label)}"></div>
        ${quick.length ? `<div class="dd-hint">Filtros rápidos</div><div class="quick">${quick.map((q, i) => `<button type="button" class="chip" data-q="${i}">${esc(q.label)}</button>`).join('')}</div>` : '<div class="dd-hint">Haz clic para marcar o desmarcar · siempre queda al menos una</div>'}
        <div class="dd-list"></div>
        <div class="dd-actions"><button class="btn" data-a="reset" type="button" title="Vuelve esta lista a como estaba al abrir la página">Desmarcar todo</button><button class="btn" data-a="all" type="button">Sel. todo</button></div>
      </div></div>`);
    const list = el.querySelector('.dd-list');
    const allVals = options.map((o) => o.v);
    const isAll = () => selected.size === 0 || selected.size === options.length;
    const normalize = () => { if (selected.size === options.length) selected.clear(); };
    const sameAs = (vals) => vals.length === selected.size && vals.every((v) => selected.has(v));
    el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      const vals = quick[+b.dataset.q].values;
      if (sameAs(vals)) selected.clear(); else { selected.clear(); vals.forEach((v) => selected.add(v)); normalize(); }
      sync(); onChange();
    }));
    const sync = () => {
      const n = selected.size, all = isAll();
      el.querySelector('.val').textContent = all ? allLabel : n > 1 ? `${n} de ${options.length}` : options.find((o) => selected.has(o.v))?.t || allLabel;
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
    el.querySelector('[data-a=all]').addEventListener('click', () => { selected.clear(); sync(); onChange(); });
    // "Desmarcar todo": deja la lista en su estado de origen (el de "Limpiar filtros": todas)
    el.querySelector('[data-a=reset]').addEventListener('click', () => { selected.clear(); sync(); onChange(); });
    draw();
    return el;
  }

  // ---------- Fecha (una sola píldora: rápidos + rango + días de la semana + selección desplegable de fechas) ----------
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
            <span class="dd-sub-lbl">Selección de fechas (Answered)</span>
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

  // ---------- Cápsula de período (Anual · Trimestre · Mes · 30 d · 14 d · 7 d), como la del HUB ----------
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

  // ---------- CSV: los datos de la página con todos los filtros (también el filtro desde los gráficos) ----------
  const csvName = () => `Ring_Central_${state.g.from}_a_${state.g.to}`;
  function csvTables() {
    const vm = M.view(filters()), t = vm.totals;
    const ctas = Object.keys(vm.area.series).sort((a, b) => vm.area.series[b].reduce((x, y) => x + y, 0) - vm.area.series[a].reduce((x, y) => x + y, 0));
    return [
      { title: `Ring Central · ${state.g.from} a ${state.g.to}${xsel ? ` · ${XDIM_NAME[xsel.dim]}: ${xText()}` : ''}`, cols: ['Métrica', 'Valor'], rows: [['Answered', t.answered], ['Handle Time (Ave.)', fmt.hms(t.handle)]] },
      { title: 'Llamadas ANSWERED agrupadas por cuenta', cols: ['Fecha', ...ctas], rows: vm.area.dates.map((d, i) => [d, ...ctas.map((k) => vm.area.series[k][i])]) },
      { title: 'Cuenta', cols: ['Cuenta', 'Answered', 'Handle Time (Ave.)'], rows: vm.cuenta.map((r) => [r[0], r[1], fmt.hms(r[2])]) },
      { title: 'Campaña', cols: ['Campaña', 'Queue', 'Answered', '% Δ', 'Handle Time (Ave.)', '% Δ'], rows: vm.campaign.map((r) => [r[0], r[1], r[2], r[3] == null ? '' : +r[3].toFixed(1), fmt.hms(r[4]), r[5] == null ? '' : +r[5].toFixed(1)]) },
      { title: 'Lead Rep', cols: ['Lead Rep', 'Answered', 'Handle Time (Ave.)'], rows: vm.leadrep.map((r) => [r[0], r[1], fmt.hms(r[2])]) },
      { title: 'Rep', cols: ['Ext. Ring Central', 'Rep', 'Answered', 'Handle Time (Ave.)'], rows: vm.rep.map((r) => [r[0], r[1], r[2], fmt.hms(r[3])]) },
      { title: 'Hora (Ring Central) / Answered', cols: ['Día de la semana', ...vm.byHour.horas.map(fmt.hora), 'Total'], rows: [['null', ...vm.byHour.valores, t.answered]] },
      { title: 'Mes (fx) · Lead Rep · Cuenta', cols: ['Mes (fx) (Año y mes)', 'Lead Rep', 'Cuentas Marketing', 'Cuenta', 'Answered'], rows: vm.final },
    ];
  }

  // ---------- Barra de filtros = encabezado de la página "Ring Central" de Looker ----------
  function renderFilters() {
    const g = state.g, c = C0();
    const bar = $('#globalFilters');
    bar.innerHTML = '';
    bar.appendChild(fechaControl());
    if (window.CSV) CSV.place(csvTables, csvName, () => M.view(filters()).records); // CSV general: en el encabezado, antes de "Actualizar" (17/11)
    if (xsel) {
      const col = xColor();
      const chip = h(`<span class="x-chip" style="--xc:${col};--xc-ink:${inkOn(col)}"><span class="x-dot"></span><span class="x-t">${esc(XDIM_NAME[xsel.dim])}<b>${esc(xText())}</b></span><button type="button" aria-label="Quitar el filtro ${esc(xText())}" title="Quitar el filtro">×</button></span>`);
      chip.querySelector('button').addEventListener('click', () => { xsel = null; renderFilters(); renderTab(); });
      bar.appendChild(chip);
    }
    const CUENTA_TOP = Object.keys(CUENTA_KEY);
    bar.appendChild(multiSelect({ label: 'Cuenta', allLabel: 'Todas', selected: g.cuentas, onChange: renderTab, options: M.CUENTAS.map((v) => ({ v, t: v, sw: cuentaColor(v, c) })), quick: [{ label: 'Principales', values: CUENTA_TOP }, { label: 'Otras', values: M.CUENTAS.filter((x) => !CUENTA_TOP.includes(x)) }] }));
    bar.appendChild(multiSelect({ label: 'Campaña', allLabel: 'Todas', selected: g.campaigns, onChange: renderTab, options: M.CAMPAIGNS.map((v) => ({ v, t: v, sw: campCuenta(v) ? cuentaColor(campCuenta(v), c) : c.axis })) }));
    // Rep: su lista se rehace con los Rep de los Lead Rep elegidos (como en Fastgem Leads)
    const repDD = () => multiSelect({ label: 'Rep', selected: g.reps, onChange: renderTab, options: M.REPS.filter((r) => !g.leadreps.size || g.leadreps.has(M.leadOfRep(r))).map((r) => ({ v: r, t: r, sw: repColor(r, c) })) });
    let rep = repDD();
    const lead = multiSelect({ label: 'Lead Rep', selected: g.leadreps, onChange: () => { g.reps.clear(); const nr = repDD(); rep.replaceWith(nr); rep = nr; renderTab(); }, options: M.LEADREPS.map((v) => ({ v, t: leadLabel(v), sw: leadColor(v, c) })) });
    bar.appendChild(lead);
    bar.appendChild(rep);
    const clear = h('<button class="btn pill" type="button">Limpiar filtros</button>');
    clear.addEventListener('click', () => { state.g = DEFAULTS(); xsel = null; renderFilters(); renderTab(); toast('Filtros restablecidos al estado inicial de Looker'); });
    bar.appendChild(clear);
    bar.appendChild(h('<span class="source" id="sourceBadge"></span>'));
  }
  function renderSubtabs() { const nav = $('#subtabs'); nav.innerHTML = ''; nav.style.display = 'none'; } // una sola página, como Looker

  // =====================================================================
  // Gráficas
  // =====================================================================
  let charts = [];
  const disposeCharts = () => { charts.forEach((x) => { if (x._ro) x._ro.disconnect(); x.dispose(); }); charts = []; };
  const mk = (el, option) => {
    const x = echarts.init(el, null, { renderer: 'svg' });
    x.setOption(option);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!x.isDisposed()) x.resize(); });
      ro.observe(el);
      x._ro = ro;
    }
    requestAnimationFrame(() => { if (!x.isDisposed()) x.resize(); });
    charts.push(x);
    return x;
  };
  const base = (c) => ({ textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: c.ink2 }, animationDuration: 500 });
  const tipBase = (c) => ({ backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, padding: [8, 12], textStyle: { color: c.ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(16,24,40,.18);' });
  const axTitle = (c) => ({ color: c.ink2, fontSize: 11.5, fontWeight: 600 });
  const Y_GAP = 44, Y_SPACE = 66;
  const yTitle = (c, name) => ({ name, nameLocation: 'middle', nameRotate: 90, nameGap: Y_GAP, nameTextStyle: axTitle(c) });
  const legendTop = (c) => ({ top: 0, left: 0, itemGap: 22, itemWidth: 22, itemHeight: 12, icon: 'roundRect', textStyle: { color: c.ink2, fontSize: 12.5 } });
  const topFor = (el) => (el.clientWidth < 560 ? 70 : 48);
  const roomy = (el, n) => (el.clientWidth || 600) / Math.max(n, 1) >= 44; // total del día solo si cabe

  /**
   * "Llamadas ANSWERED agrupadas por cuenta" (título de Looker): áreas apiladas por día, con el total del día encima.
   * Las cuentas se marcan o desmarcan en la tarjeta "Cuenta" de la derecha (17/11, como "Ventas" de Fastgem): la leyenda
   * de la gráfica se oculta y ch._setSel(sel) muestra u oculta series y recalcula el total. Clic en un área = filtro Cuenta.
   */
  function stackedArea(el, dates, series, { sel = {} } = {}) {
    const c = C();
    const showTot = roomy(el, dates.length);
    const totals = (s0 = {}) => dates.map((_, i) => series.reduce((t, s) => t + (s0[s.name] === false ? 0 : s.data[i] || 0), 0));
    const narrow = el.clientWidth < 560;
    const ch = mk(el, {
      ...base(c), animationDuration: 700,
      legend: { show: false, data: series.map((s) => s.name), selected: { ...sel } },
      grid: { left: narrow ? 44 : Y_SPACE, right: narrow ? 14 : 28, top: 26, bottom: 30 },
      tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => { ps = ps.filter((p) => p.seriesId !== 'tot'); if (!ps.length) return ''; const i = ps[0].dataIndex; let tot = 0; const rows = ps.map((p) => { tot += p.value || 0; return `<div class="r"><span><i style="background:${p.color}"></i>${esc(p.seriesName)}</span><b>${fmt.int(p.value)}</b></div>`; }).join(''); return `<div class="chart-tip"><div class="t">${xTip(dates[i])}</div>${rows}<div class="r"><span>Total</span><b>${fmt.int(tot)}</b></div></div>`; } },
      xAxis: { type: 'category', boundaryGap: false, data: dates.map(xLab), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true } },
      yAxis: { type: 'value', splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [
        ...series.map((s) => ({
          name: s.name, type: 'line', stack: 'v', data: s.data, smooth: 0.25, smoothMonotone: 'x', symbol: 'circle', symbolSize: 7, showSymbol: false, triggerLineEvent: true,
          lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color, borderColor: c.surface, borderWidth: 2 },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(s.color, 0.42) }, { offset: 1, color: alpha(s.color, 0.12) }]) }, emphasis: { focus: 'series' },
        })),
        { id: 'tot', name: 'Total', type: 'line', data: totals(sel), smooth: 0.25, smoothMonotone: 'x', z: 10, silent: true, tooltip: { show: false },
          lineStyle: { opacity: 0 }, symbol: 'circle', symbolSize: 7, showSymbol: showTot, itemStyle: { color: c.surface, borderColor: c.axis, borderWidth: 2 },
          label: { show: showTot, position: 'top', distance: 6, color: c.ink, fontSize: 11, fontWeight: 700, formatter: (p) => fmt.int(p.value) }, labelLayout: { hideOverlap: true } },
      ],
    });
    ch._setSel = (s0) => ch.setOption({ legend: { selected: Object.fromEntries(series.map((x) => [x.name, s0[x.name] !== false])) }, series: [{ id: 'tot', data: totals(s0) }] });
    ch.on('click', (p) => { if (p.componentType === 'series' && p.seriesName && p.seriesName !== 'Total') setX('cuenta', p.seriesName, p.seriesName); });
    return ch;
  }

  /** Torta estilo "Monthly activity" (la de las otras secciones), con el total al centro. items: { name, value, color, off, pick } */
  function donut(el, items, center) {
    const c = C();
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    const big = Math.round(Math.max(17, Math.min(26, s * 0.12))), small = s < 200 ? 10.5 : 12;
    const ch = mk(el, {
      ...base(c), animationDuration: 700, animationEasing: 'cubicOut',
      tooltip: { ...tipBase(c), trigger: 'item', formatter: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color}"></i>${esc(p.name)}</div><div class="r"><span>Answered</span><b>${fmt.int(p.value)}</b></div><div class="r"><span>Participación</span><b>${fmt.pct1(p.percent)}</b></div>${p.data.pick ? '<div class="tip-foot">Clic para filtrar la sección</div>' : ''}</div>` },
      graphic: [
        { type: 'text', left: 'center', top: '41%', style: { text: center.value, fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        { type: 'text', left: 'center', top: '56%', style: { text: center.label, fontSize: small, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
      ],
      series: [{
        type: 'pie', radius: ['52%', '82%'], center: ['50%', '50%'], padAngle: 2.5, minAngle: 2, avoidLabelOverlap: false, itemStyle: { borderRadius: 9 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 6 ? Math.round(p.percent) + '%' : ''), fontSize: small, fontWeight: 700 }, labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 8, itemStyle: { shadowBlur: 20, shadowColor: 'rgba(0,0,0,.28)' }, label: { show: true, fontSize: 13.5, formatter: (p) => fmt.pct1(p.percent) } },
        data: items.map((it) => ({ name: it.name, value: it.value, pick: it.pick || null, itemStyle: { color: it.color, opacity: it.off ? 0.28 : 1 }, label: { color: inkOn(it.color) } })),
      }],
    });
    ch.on('click', (p) => { if (p.data && p.data.pick) p.data.pick(); });
    return ch;
  }

  /** "Answered por Hora": la combinada de Looker (una línea, Answered por hora, con el valor en cada punto). */
  function hourLine(el, horas, vals) {
    const c = C();
    const tot = vals.reduce((a, b) => a + b, 0) || 1;
    return mk(el, {
      ...base(c), animationDuration: 700,
      legend: { ...legendTop(c), data: ['Answered'], selectedMode: false },
      grid: { left: Y_SPACE, right: 28, top: 52, bottom: 52 },
      tooltip: { ...tipBase(c), trigger: 'axis', formatter: (ps) => { const i = ps[0].dataIndex; return `<div class="chart-tip"><div class="t">${fmt.hora(horas[i])}</div><div class="r"><span><i style="background:${c.ans}"></i>Answered</span><b>${fmt.int(vals[i])}</b></div><div class="r"><span>Del total</span><b>${fmt.pct1((vals[i] / tot) * 100)}</b></div></div>`; } },
      xAxis: { type: 'category', data: horas.map(String), name: 'Hora', nameLocation: 'middle', nameGap: 32, nameTextStyle: axTitle(c), boundaryGap: true, axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5 } },
      yAxis: { type: 'value', ...yTitle(c, 'Answered'), min: 0, splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: (v) => fmt.int(v) }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
      series: [{ name: 'Answered', type: 'line', data: vals, smooth: 0.35, symbol: 'circle', symbolSize: 8, lineStyle: { width: 2.6, color: c.ans }, itemStyle: { color: c.ans, borderColor: c.surface, borderWidth: 2 },
        label: { show: true, position: 'top', distance: 8, color: c.ans, fontSize: 11.5, fontWeight: 700, backgroundColor: c.surface, borderRadius: 5, padding: [2, 5], formatter: (p) => fmt.int(p.value) }, labelLayout: { hideOverlap: true } }],
    });
  }

  // =====================================================================
  // Tablas
  // =====================================================================
  const deltaHTML = (v) => (v == null || isNaN(v) ? '<span class="delta flat">-</span>' : `<span class="delta ${Math.abs(v) < 0.05 ? 'flat' : v > 0 ? 'up' : 'down'}">${v > 0.05 ? ICON.up : v < -0.05 ? ICON.down : ''}${fmt.pct1(v)}</span>`);
  /**
   * Tabla con el estilo de las otras secciones (cabecera resaltada y fija, Total al pie, calor naranja suave por columna
   * como el calor de Looker). cols: { t, k, type: text|int|time|delta, heat, cell, cls } · rows: arrays.
   * opts: rank (columna #), attr(r, i) (atributos de la fila: filtro desde la tabla), slice(r, i) (porción de la torta).
   */
  function rcTable(cols, rows, { foot = null, rank = false, attr = () => '', slice = null, cls = '' } = {}) {
    const c = C();
    const ext = {};
    cols.forEach((col) => { if (col.heat) { const v = rows.map((r) => +r[col.k] || 0); ext[col.k] = [Math.min(...v), Math.max(...v)]; } });
    const heatBg = (col, v) => { const [mn, mx] = ext[col.k]; const t = mx > mn ? (v - mn) / (mx - mn) : 0; return `background:${alpha(c.heatTint, 0.05 + t * 0.32)}`; };
    const cellOf = (col, r) => {
      const v = r[col.k];
      const right = col.type !== 'text';
      if (col.cell) return `<td class="${right ? 'r num' : ''} ${col.cls || ''}">${col.cell(r)}</td>`;
      if (col.type === 'text') return `<td class="${col.cls || ''}" title="${esc(v)}">${esc(v)}</td>`;
      if (col.type === 'delta') return `<td class="r num">${deltaHTML(v)}</td>`;
      const txt = col.type === 'time' ? fmt.hms(v) : fmt.int(v);
      return `<td class="r num${col.heat ? ' h' : ''}"${col.heat && v != null ? ` style="${heatBg(col, v)}"` : ''}>${txt}</td>`;
    };
    return `<table class="tbl fg-tbl rc-tbl ${cls}"><thead><tr>${rank ? '<th class="r">#</th>' : ''}${cols.map((col) => `<th class="${col.type === 'text' ? '' : 'r'}">${esc(col.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr ${attr(r, i)}${slice ? ` data-slice="${slice(r, i)}"` : ''}>${rank ? `<td class="r rk">${i + 1}.</td>` : ''}${cols.map((col) => cellOf(col, r)).join('')}</tr>`).join('')}</tbody>
      ${foot ? `<tfoot><tr>${rank ? '<td></td>' : ''}${foot.map((f, j) => `<td class="${j && cols[j] && cols[j].type !== 'text' ? 'r num' : ''}">${f}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
  }
  // Pasar el mouse por una fila resalta su porción en la torta.
  function linkRows(box, chart) {
    box.querySelectorAll('tbody tr[data-slice]').forEach((tr) => {
      const i = +tr.dataset.slice;
      if (!(i >= 0)) return;
      tr.addEventListener('mouseenter', () => { chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i }); });
      tr.addEventListener('mouseleave', () => { chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: i }); chart.dispatchAction({ type: 'hideTip' }); });
    });
  }
  const nameCell = (name, color, label = name) => `<span class="nm-cell"><span class="sw-dot" style="background:${color}"></span><span title="${esc(label)}">${esc(label)}</span></span>`;

  // =====================================================================
  // Bloques
  // =====================================================================
  const card = (ttl, sub, body, extraHead = '', cls = '', expandable = true) => `<div class="card ${cls}"><div class="card-h"><div><h3>${ttl}</h3>${sub ? `<p>${sub}</p>` : ''}</div><div class="card-tools">${extraHead}${expandable ? `<button class="icon-btn" type="button" data-expand title="Ampliar" aria-label="Ampliar ${esc(String(ttl).replace(/<[^>]+>/g, ''))}">${ICON.expand}</button>` : ''}</div></div>${body}</div>`;
  const emptyState = (msg = 'No hay llamadas para los filtros seleccionados.') => `<div class="empty"><div><b>Sin datos</b>${msg}<br>Prueba ampliando el rango de fechas o limpiando filtros.</div></div>`;
  const CLIC = ' · clic para filtrar la sección';
  const pairCard = (id, ttl, sub) => card(ttl, sub, `<div class="rc-pair"><div class="chart rc-pie" id="${id}-pie"></div><div class="tbl-wrap rc-tw" id="${id}-tbl"></div></div>`, '', 'rc-card');
  // Torta: las N mayores + "Otros" (como Looker en Campaña y Rep). "Otros" agrupa varias y no filtra.
  const topN = (rows, n) => (rows.length <= n + 1 ? { top: rows, rest: 0 } : { top: rows.slice(0, n), rest: rows.slice(n).reduce((s, r) => s + r[1], 0) });

  function renderPage(vm) {
    const c = C();
    const t = vm.totals;
    const root = $('#tabContent');
    root.innerHTML = `<div class="pg-blk">
      <div class="grid g-main-side fg-side-row">
        ${card('Llamadas ANSWERED agrupadas por cuenta', `Answered por día · áreas apiladas por cuenta${CLIC.replace(' · clic', ' · clic en un área')}`, '<div class="chart" id="rc-area" style="height:380px"></div>', '<span data-rseg></span>')}
        ${card('Cuenta', 'Marca o desmarca para verla en la gráfica', '<div class="side-filter" id="sf-area"></div>', '', 'side-card', false)}
      </div>
      <div class="grid g-2x rc-row">
        ${pairCard('rc-cta', 'Cuenta', 'Answered y Handle Time (Ave.) por cuenta' + CLIC)}
        ${pairCard('rc-cmp', 'Campaña', 'Answered y Handle Time (Ave.) por campaña y Queue · % Δ frente al período anterior' + CLIC)}
      </div>
      <div class="grid g-2x rc-row">
        ${pairCard('rc-lead', 'Lead Rep', 'Answered y Handle Time (Ave.) por Lead Rep' + CLIC)}
        ${pairCard('rc-rep', 'Rep', `Answered y Handle Time (Ave.) por Rep · ${fmt.int(vm.rep.length)} reps${CLIC}`)}
      </div>
      ${card('Hora (Ring Central) / Answered', 'Tabla dinámica de Looker: Answered por día de la semana y hora · intensidad del color = cantidad de llamadas', '<div class="tbl-wrap rc-hour-wrap" id="rc-hour"></div>')}
      ${card('Answered por Hora', 'Answered por hora del día (Hora de Ring Central) · pasa el mouse para ver el % del total', '<div class="chart" id="rc-line" style="height:340px"></div>')}
      ${card('Mes (fx) · Lead Rep · Cuenta', 'Answered por mes, Lead Rep y cuenta · Cuentas Marketing: Cali u Otros · clic en un Lead Rep o una cuenta para filtrar la sección', '<div class="tbl-wrap rc-final-wrap" id="rc-final"></div>')}
    </div>`;

    // 1. Área por cuenta + tarjeta "Cuenta" con casillas (solo cambia lo que se ve en el área; no filtra la página)
    {
      const sum = (n) => vm.area.series[n].reduce((x, y) => x + y, 0);
      const names = Object.keys(vm.area.series).sort((a, b) => sum(b) - sum(a));
      if (!names.length) { $('#rc-area').outerHTML = emptyState(); $('#sf-area').innerHTML = ''; }
      else {
        const items = names.map((n) => ({ v: n, t: n, n: sum(n), sw: cuentaColor(n, c) }));
        window.SeriesPicker.attach($('#sf-area'), { chart: $('#rc-area'), label: 'Cuenta', col: 'Answered', items, off: areaOff, toast, onChange: () => ch._setSel(SeriesPicker.sel(areaOff)) });
        const A = window.Gran ? Gran.bucket(vm.area.dates, vm.area.series, state.gran) : { dates: vm.area.dates, ...vm.area.series }; // según la Vista
        const ch = stackedArea($('#rc-area'), A.dates, names.map((n) => ({ name: n, data: A[n], color: cuentaColor(n, c) })), { sel: SeriesPicker.sel(areaOff) });
      }
    }

    // 2. Cuenta: torta (todas las cuentas, como Looker) + tabla Cuenta · Answered · Handle Time (Ave.)
    pair('rc-cta', vm.cuenta, {
      dim: 'cuenta', colorOf: (n) => cuentaColor(n, c), tot: vm.T('cuenta'),
      cols: [{ t: 'Cuenta', k: 0, type: 'text', cell: (r) => nameCell(r[0], cuentaColor(r[0], c)) }, { t: 'Answered', k: 1, type: 'int', heat: true }, { t: 'Handle Time (Ave.)', k: 2, type: 'time', heat: true }],
      foot: (T) => ['Total', fmt.int(T.answered), fmt.hms(T.handle)],
    });

    // 3. Campaña: torta por campaña (9 + Otros, como Looker) + tabla Campaña · Queue · Answered · % Δ · Handle Time · % Δ
    {
      const names = vm.campPie.map((r) => r[0]);
      const tone = tones(names, (n) => campCuenta(n) || 'otro', (n) => (campCuenta(n) ? cuentaColor(campCuenta(n), c) : c.axis));
      pair('rc-cmp', vm.campaign, {
        dim: 'campaign', pie: vm.campPie, colorOf: (n) => tone[n] || c.axis, keyOf: (r) => r[0], top: 9, tot: vm.T('campaign'),
        cols: [{ t: 'Campaña', k: 0, type: 'text', cell: (r) => nameCell(r[0], tone[r[0]] || c.axis) }, { t: 'Queue', k: 1, type: 'text', cls: 'muted-t' }, { t: 'Answered', k: 2, type: 'int', heat: true }, { t: '% Δ', k: 3, type: 'delta' }, { t: 'Handle Time (Ave.)', k: 4, type: 'time', heat: true }, { t: '% Δ', k: 5, type: 'delta' }],
        foot: (T) => ['Total', '', fmt.int(T.answered), deltaHTML(T.dAnswered), fmt.hms(T.handle), deltaHTML(T.dHandle)],
      });
    }

    // 4. Lead Rep: torta (los 10, como Looker) + tabla Lead Rep · Answered · Handle Time (Ave.)
    pair('rc-lead', vm.leadrep, {
      dim: 'lead', colorOf: (n) => leadColor(n, c), labelOf: leadLabel, tot: vm.T('lead'),
      cols: [{ t: 'Lead Rep', k: 0, type: 'text', cell: (r) => nameCell(r[0], leadColor(r[0], c), leadLabel(r[0])) }, { t: 'Answered', k: 1, type: 'int', heat: true }, { t: 'Handle Time (Ave.)', k: 2, type: 'time', heat: true }],
      foot: (T) => ['Total', fmt.int(T.answered), fmt.hms(T.handle)],
    });

    // 5. Rep: torta por nombre de Rep (9 + Otros, como Looker) + tabla # · Ext. Ring Central · Rep · Answered · Handle Time
    {
      const extsOf = {}; vm.rep.forEach((r) => (extsOf[r[1]] = (extsOf[r[1]] || []).concat(r[0])));
      const leadOfName = (n) => M.leadOfRep((extsOf[n] || [])[0]);
      const tone = tones(vm.repPie.map((r) => r[0]), leadOfName, (n) => leadColor(leadOfName(n), c));
      const extTone = (ext) => tone[repName(ext)] || repColor(ext, c);
      pair('rc-rep', vm.rep, {
        dim: 'rep', pie: vm.repPie, colorOf: (n) => tone[n] || c.axis, top: 9, tot: vm.T('rep'), rank: true,
        keyOf: (r) => r[0], pieKeys: (n) => extsOf[n] || [], rowName: (r) => r[1],
        cols: [{ t: 'Ext. Ring Central', k: 0, type: 'text', cls: 'muted-t' }, { t: 'Rep', k: 1, type: 'text', cell: (r) => nameCell(r[1], extTone(r[0])) }, { t: 'Answered', k: 2, type: 'int', heat: true }, { t: 'Handle Time (Ave.)', k: 3, type: 'time', heat: true }],
        foot: (T) => ['Total', '', fmt.int(T.answered), fmt.hms(T.handle)],
      });
    }

    // 6. Tabla dinámica "Hora (Ring Central) / Answered": una sola fila "null", como Looker (el día de la semana no viene
    //    calculado en el origen; el usuario decidió dejarla así por ahora). Calor naranja sólido, como el amarillo de Looker.
    {
      const { horas, valores } = vm.byHour;
      if (!horas.length) $('#rc-hour').outerHTML = emptyState();
      else {
        const mn = Math.min(...valores), mx = Math.max(...valores), total = valores.reduce((a, b) => a + b, 0);
        const cell = (v) => { const col = lerpHex(c.heat, mx > mn ? (v - mn) / (mx - mn) : 0.5); return `<td class="r num hc" style="background:${col};color:${inkOn(col)}">${fmt.int(v)}</td>`; };
        $('#rc-hour').innerHTML = `<table class="tbl fg-tbl rc-hour"><thead><tr><th>Día de la semana</th>${horas.map((x) => `<th class="r">${fmt.hora(x)}</th>`).join('')}<th class="r">Total</th></tr></thead>
          <tbody><tr><td title="Así lo trae Looker: el día de la semana no viene calculado en el origen">null</td>${valores.map(cell).join('')}<td class="r num"><b>${fmt.int(total)}</b></td></tr></tbody>
          <tfoot><tr><td>Total</td>${valores.map((v) => `<td class="r num">${fmt.int(v)}</td>`).join('')}<td class="r num">${fmt.int(total)}</td></tr></tfoot></table>`;
      }
    }

    // 7. Combinada por hora
    vm.byHour.horas.length ? hourLine($('#rc-line'), vm.byHour.horas, vm.byHour.valores) : ($('#rc-line').outerHTML = emptyState());

    // 8. Tabla final de Looker: Mes (fx) (Año y mes) · Lead Rep · Cuentas Marketing · Cuenta · Answered (calor)
    $('#rc-final').innerHTML = vm.final.length ? rcTable([
      { t: 'Mes (fx) (Año y mes)', k: 0, type: 'text' },
      { t: 'Lead Rep', k: 1, type: 'text', cell: (r) => `<span ${xAttr('lead', r[1], leadLabel(r[1]), 'rc-lnk')}>${nameCell(r[1], leadColor(r[1], c), leadLabel(r[1]))}</span>` },
      { t: 'Cuentas Marketing', k: 2, type: 'text' },
      { t: 'Cuenta', k: 3, type: 'text', cell: (r) => `<span ${xAttr('cuenta', r[3], r[3], 'rc-lnk')}>${nameCell(r[3], cuentaColor(r[3], c))}</span>` },
      { t: 'Answered', k: 4, type: 'int', heat: true },
    ], vm.final, { foot: ['Total', '', '', '', fmt.int(vm.final.reduce((s, r) => s + r[4], 0))] }) : emptyState();
  }

  /**
   * Tarjeta torta + tabla (como Looker: la torta arriba y la tabla con sus columnas abajo).
   *  rows: filas de la tabla (r[0] = nombre, salvo rowName) · pie: [nombre, Answered] (por defecto, las filas)
   *  dim: dimensión del filtro desde el gráfico · keyOf(r): clave de la fila · pieKeys(nombre): claves de una porción
   */
  function pair(id, rows, o) {
    const c = C();
    const pieEl = $(`#${id}-pie`), tblEl = $(`#${id}-tbl`);
    if (!rows.length) { pieEl.outerHTML = emptyState(); tblEl.innerHTML = ''; return; }
    const keyOf = o.keyOf || ((r) => r[0]);
    const nameOf = o.rowName || ((r) => r[0]);
    const labelOf = o.labelOf || ((n) => n);
    const pieKeys = o.pieKeys || ((n) => [n]);
    const pieRows = o.pie || rows.map((r) => [r[0], r[o.cols.findIndex((x) => x.t === 'Answered')]]);
    const { top, rest } = o.top ? topN(pieRows, o.top) : { top: pieRows, rest: 0 };
    const items = top.map(([n, v]) => { const ks = pieKeys(n); return { name: labelOf(n), value: v, color: o.colorOf(n), off: !!xsel && xsel.dim === o.dim && !ks.some((k) => xsel.vs.has(k)), pick: ks.length ? () => setX(o.dim, ks, labelOf(n)) : null }; });
    if (rest > 0) items.push({ name: 'Otros', value: rest, color: c.axis, off: !!xsel && xsel.dim === o.dim });
    const T = o.tot;
    const ch = donut(pieEl, items, { value: fmt.int(T.answered), label: 'answered' });
    const sliceIdx = Object.fromEntries(top.map(([n], i) => [n, i]));
    tblEl.innerHTML = rcTable(o.cols, rows, {
      rank: o.rank, foot: o.foot(T),
      attr: (r) => xAttr(o.dim, keyOf(r), labelOf(nameOf(r))),
      slice: (r) => (sliceIdx[nameOf(r)] ?? (rest > 0 ? items.length - 1 : -1)),
    });
    linkRows(tblEl, ch);
  }

  // =====================================================================
  // Render principal
  // =====================================================================
  function renderTab() {
    if (expanded) setExpanded(null);
    disposeCharts();
    const root = $('#tabContent');
    let vm = M.view(filters());
    // Filtro desde un gráfico: como en Looker, el gráfico de esa dimensión NO se filtra a sí mismo (sigue completo, con lo
    // elegido resaltado y lo demás atenuado); sus datos y su total salen de la vista sin ese filtro.
    const SRC = { cuenta: ['cuenta'], campaign: ['campaign', 'campPie'], lead: ['leadrep'], rep: ['rep', 'repPie'] };
    const all = xsel ? M.view(filters(false)) : vm;
    if (xsel) { vm = { ...vm }; (SRC[xsel.dim] || []).forEach((k) => (vm[k] = all[k])); }
    vm.T = (dim) => (xsel && xsel.dim === dim ? all : vm).totals;
    document.documentElement.style.setProperty('--xc', xColor() || 'transparent');
    const badge = $('#sourceBadge');
    if (badge) {
      badge.className = 'source ' + vm.source;
      badge.innerHTML = vm.source === 'real_postgres' ? '<span class="dot"></span>Datos reales · Hub (PostgreSQL)'
        : vm.source === 'real' ? `<span class="dot"></span>Datos reales · Looker ${window.RC_REAL.extractedAt || '17/11/2026'}`
        : '<span class="dot"></span>Datos de ejemplo · falta conectar la fuente';
      badge.title = vm.source === 'real' ? 'Mismos filtros que la captura de Looker: los números coinciden 1 a 1.' : 'Con estos filtros se recalcula sobre llamadas de ejemplo (cada total del período de la captura cuadra con Looker; las combinaciones son de ejemplo). Al conectar la fuente real se reemplazan sin cambiar el diseño.';
    }
    if (vm.empty && !xsel) { root.innerHTML = emptyState(); return; }
    const y = window.scrollY; // página larga: al filtrar, la vista no salta
    renderPage(vm);
    document.querySelectorAll('#tabContent [data-rseg]').forEach((s) => s.replaceWith(...(window.Gran ? [Gran.select(state.gran, (v) => { state.gran = v; const go = () => renderTab(); window.Loader ? Loader.run(go, 'Cambiando la vista') : go(); })] : []), rangeSeg())); if (window.CSV) CSV.decorate(document.querySelector('#tabContent')); // CSV de cada gráfica // cápsula de período en las gráficas por fecha (17/11)
    window.scrollTo(0, y);
  }

  // =====================================================================
  // Marco: tema, menú, avisos, filtro desde las tablas, tarjetas ampliables
  // =====================================================================
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  const isDark = () => { const a = document.documentElement.getAttribute('data-theme'); return a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  const syncThemeLabel = () => { if ($('#themeLabel')) $('#themeLabel').innerHTML = isDark() ? 'LIGHT<br>MODE' : 'DARK<br>MODE'; };
  if ($('#themeToggle')) $('#themeToggle').addEventListener('click', () => { const next = isDark() ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', next); store.set('ts-theme', next); syncThemeLabel(); renderFilters(); renderTab(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.getAttribute('data-theme')) { syncThemeLabel(); renderFilters(); renderTab(); } });
  if ($('#menuBtn')) $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.toggle('nav-open'); });
  document.addEventListener('click', (e) => { if (document.body.classList.contains('nav-open') && !$('#sidebar').contains(e.target)) document.body.classList.remove('nav-open'); });
  document.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toast('Esta sección todavía no está en la copia: por ahora están Team Sales, Fastgem, Fastgem Leads y Ring Central.'); }));
  if ($('#refreshBtn')) $('#refreshBtn').addEventListener('click', () => { renderTab(); toast('Vista actualizada · captura de Looker del ' + (window.RC_REAL.extractedAt || '17/11/2026')); });
  // Filas y nombres que filtran la sección (atributos de xAttr): un solo manejador para toda la página.
  const xPickOf = (e) => { const el = e.target.closest && e.target.closest('#tabContent [data-xdim]'); return el && !e.target.closest('button, a, input') ? el : null; };
  document.addEventListener('click', (e) => { const el = xPickOf(e); if (el) { e.stopPropagation(); setX(el.dataset.xdim, el.dataset.xv, el.dataset.xl); } });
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
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openDD) { openDD.classList.remove('open'); openDD = null; return; }
    if (expanded) setExpanded(null);
  });

  syncThemeLabel();

  const refreshDateFromAnchor = () => {
    const p = PRESETS.find((x) => x.id === state.g.preset);
    if (!p) return;
    Object.assign(state.g, p.range());
    state.g.days.clear();
  };

  window.RingCentralApp = {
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

  if (window.HUB_SECCION === 'ring-central' || document.getElementById('copyNoteText')) {
    window.RingCentralApp.render();
  }

})();
