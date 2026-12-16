/**
 * Leads Meta — Frontend App (ECharts + Looker replica styling)
 * Reproduce exactamente la línea visual de Fastgem y Team Sales:
 *  - Filtros píldora con búsqueda, selector de fecha con presets
 *  - Tarjetas KPI con indicador de tendencia y % delta
 *  - Gráficos interactivos ECharts con tema dinámico claro/oscuro
 *  - Tablas de medallas para ranking de asesores
 *  - Mapa de calor de horario de recepción
 *  - Filtrado cruzado interactivo al hacer clic en gráficos
 */
(function () {
  const M = window.LeadsMetaModel;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Formateadores numéricos
  const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF0 = nf(0);
  const NF1 = nf(1);
  const NF2 = nf(2);

  const fmt = {
    int: (v) => (v == null || isNaN(v) ? '0' : NF0.format(Math.round(v))),
    pct1: (v) => (v == null || isNaN(v) ? '0,0 %' : NF1.format(v) + ' %'),
    pct2: (v) => (v == null || isNaN(v) ? '0,00 %' : NF2.format(v) + ' %'),
    currency: (v) => (v == null || isNaN(v) ? '$ 0' : '$ ' + NF0.format(Math.round(v))),
    date: (iso) => {
      try {
        return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z')).replace('.', '');
      } catch (e) {
        return iso;
      }
    },
    dateLong: (iso) => {
      try {
        return new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
      } catch (e) {
        return iso;
      }
    }
  };

  const ICON = {
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" width="18" height="18"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" width="14" height="14"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="14" height="14"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" width="16" height="16"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    up: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M5 1 9 7H1z" fill="currentColor"/></svg>',
    down: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M5 9 1 3h8z" fill="currentColor"/></svg>'
  };

  const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const C = () => ({
    ink: cv('--ink') || '#0f1525',
    ink2: cv('--ink-2') || '#4a5268',
    muted: cv('--muted') || '#7d859a',
    grid: cv('--grid') || '#e7eaf0',
    axis: cv('--axis') || '#c8cedb',
    surface: cv('--surface') || '#ffffff',
    surface2: cv('--surface-2') || '#f7f8fc',
    hair: cv('--hair') || '#e4e7ef',
    hair2: cv('--hair-2') || '#eef0f6',
    blue: cv('--s-blue') || '#2a78d6',
    orange: cv('--s-orange') || '#eb6834',
    aqua: cv('--s-aqua') || '#1baf7a',
    yellow: cv('--s-yellow') || '#eda100',
    magenta: cv('--s-magenta') || '#e87ba4',
    green: cv('--s-green') || '#008300',
    violet: cv('--s-violet') || '#6250d6',
    red: cv('--s-red') || '#e34948',
    answered: cv('--c-answered') || '#1565c0',
    ventas: cv('--c-ventas') || '#4dd0e1',
    conv: cv('--c-conv') || '#6a1b9a',
    heat: ['--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5', '--heat-6', '--heat-7'].map(cv)
  });

  const STATUS_COLORS = {
    contesta: '#1baf7a', // Aqua/Verde
    buzon: '#eda100',    // Amarillo
    no_contesta: '#e34948', // Rojo
    sin_llamar: '#8b94ab',  // Gris
    otro: '#9085e9'       // Violeta
  };

  let activeCharts = [];
  let openDD = null;
  let crossFilter = null; // { dim: 'cta'|'cmp'|'rep'|'st', val: string, label: string }
  let curLMData = null;

  // Configuración de estado inicial
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const D = M.dates;
  const d30ago = D.addDays(todayIso, -30);

  const state = {
    preset: '30d',
    from: d30ago,
    to: todayIso,
    days: new Set(),
    weekdays: new Set(),
    cuentas: new Set(),
    campaigns: new Set(),
    lead_reps: new Set(),
    reps: new Set(),
    intentos: new Set(),
    statuses: new Set()
  };

  const WEEKDAYS_OPTS = [
    { v: 1, t: 'Lunes' }, { v: 2, t: 'Martes' }, { v: 3, t: 'Miércoles' }, { v: 4, t: 'Jueves' },
    { v: 5, t: 'Viernes' }, { v: 6, t: 'Sábado' }, { v: 7, t: 'Domingo' }
  ];

  const PRESETS = [
    { id: 'ayer', short: 'Ayer', range: () => { const y = D.addDays(todayIso, -1); return { from: y, to: y }; } },
    { id: '7d', short: '7 días', range: () => ({ from: D.addDays(todayIso, -7), to: todayIso }) },
    { id: '14d', short: '14 días', range: () => ({ from: D.addDays(todayIso, -14), to: todayIso }) },
    { id: '30d', short: '30 días', range: () => ({ from: D.addDays(todayIso, -30), to: todayIso }) },
    { id: 'mes', short: 'Este mes', range: () => ({ from: todayIso.slice(0, 8) + '01', to: todayIso }) },
    { id: 'mesant', short: 'Mes anterior', range: () => {
      const first = todayIso.slice(0, 8) + '01';
      const last = D.addDays(first, -1);
      return { from: last.slice(0, 8) + '01', to: last };
    }},
    { id: 'todo', short: 'Histórico', range: () => ({ from: M.getMinDate(), to: M.getMaxDate() }) }
  ];

  function disposeCharts() {
    activeCharts.forEach((c) => {
      try {
        if (c._ro) c._ro.disconnect();
        if (!c.isDisposed()) c.dispose();
      } catch (e) {}
    });
    activeCharts = [];
  }

  function registerChart(dom) {
    if (!dom || !window.echarts) return null;
    const inst = window.echarts.init(dom);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!inst.isDisposed()) inst.resize(); });
      ro.observe(dom);
      inst._ro = ro;
    }
    requestAnimationFrame(() => { if (!inst.isDisposed()) inst.resize(); });
    activeCharts.push(inst);
    return inst;
  }

  document.addEventListener('click', (e) => {
    if (openDD && !openDD.contains(e.target)) {
      openDD.classList.remove('open');
      openDD = null;
    }
  });

  function toggleDD(el) {
    if (openDD && openDD !== el) openDD.classList.remove('open');
    el.classList.toggle('open');
    openDD = el.classList.contains('open') ? el : null;
    if (openDD) {
      const input = el.querySelector('input');
      if (input) setTimeout(() => input.focus(), 50);
    }
  }

  // MultiSelect component
  function createMultiSelect({ label, options, selected, onChange, allLabel = 'Todos' }) {
    const el = h(`
      <div class="dd">
        <button class="dd-btn" type="button">
          <span class="lbl">${esc(label)}</span>
          <span class="val"></span>
          <span class="chev">${ICON.chev}</span>
        </button>
        <div class="dd-panel" role="listbox" aria-label="${esc(label)}">
          <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar..." aria-label="Buscar en ${esc(label)}"></div>
          <div class="dd-list"></div>
          <div class="dd-actions">
            <button class="btn" data-a="reset" type="button">Desmarcar todo</button>
            <button class="btn" data-a="all" type="button">Sel. todo</button>
          </div>
        </div>
      </div>
    `);

    const list = el.querySelector('.dd-list');
    const isAll = () => selected.size === 0 || selected.size === options.length;

    const sync = () => {
      const all = isAll();
      const n = selected.size;
      el.querySelector('.val').textContent = all ? allLabel : n > 1 ? `${n} de ${options.length}` : options.find((o) => selected.has(o.v))?.t || allLabel;
      el.classList.toggle('active', !all);
      list.querySelectorAll('.dd-opt').forEach((row) => {
        row.classList.toggle('on', all || selected.has(row._v));
      });
    };

    const draw = (q = '') => {
      list.innerHTML = '';
      const filterStr = q.toLowerCase();
      options.filter((o) => o.t.toLowerCase().includes(filterStr)).forEach((o) => {
        const row = h(`
          <div class="dd-opt" role="option">
            <span class="box"></span>
            <span>${esc(o.t)}</span>
            <button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button>
          </div>
        `);
        row._v = o.v;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) {
            selected.clear();
            selected.add(o.v);
            sync();
            onChange();
            return;
          }
          if (isAll()) {
            selected.clear();
            options.filter((x) => x.v !== o.v).forEach((x) => selected.add(x.v));
          } else if (selected.has(o.v)) {
            selected.delete(o.v);
          } else {
            selected.add(o.v);
            if (selected.size === options.length) selected.clear();
          }
          sync();
          onChange();
        });
        list.appendChild(row);
      });
      if (!list.children.length) list.innerHTML = '<div class="dd-hint" style="padding:10px;text-align:center;color:var(--muted);font-size:12px;">Sin coincidencias</div>';
      sync();
    };

    el.querySelector('.dd-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDD(el);
    });
    el.querySelector('input').addEventListener('input', (e) => draw(e.target.value));
    el.querySelector('[data-a="all"]').addEventListener('click', () => {
      selected.clear();
      sync();
      onChange();
    });
    el.querySelector('[data-a="reset"]').addEventListener('click', () => {
      selected.clear();
      sync();
      onChange();
    });

    draw();
    return el;
  }

  // Date Filter Control
  function createDateControl() {
    const el = h(`
      <div class="dd">
        <button class="dd-btn" type="button">
          ${ICON.cal}
          <span class="lbl">Fecha</span>
          <span class="val"></span>
          <span class="chev">${ICON.chev}</span>
        </button>
        <div class="dd-panel wide" aria-label="Rango de fecha">
          <div class="dd-hint" style="padding:6px 12px 2px;font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;">Filtros rápidos</div>
          <div class="quick" style="display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;">
            ${PRESETS.map((p) => `<button type="button" class="chip ${state.preset === p.id ? 'on' : ''}" data-p="${p.id}" style="padding:4px 10px;font-size:12px;border:1px solid var(--hair);border-radius:9999px;background:var(--surface-2);color:var(--ink);cursor:pointer;">${p.short}</button>`).join('')}
          </div>
          <div class="range-row" style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-top:1px solid var(--hair);border-bottom:1px solid var(--hair);">
            <label style="font-size:12px;display:flex;align-items:center;gap:6px;">Desde <input type="date" value="${state.from}" data-k="from" style="padding:4px 8px;border:1px solid var(--hair);border-radius:6px;font-size:12px;background:var(--surface);color:var(--ink);"></label>
            <label style="font-size:12px;display:flex;align-items:center;gap:6px;">Hasta <input type="date" value="${state.to}" data-k="to" style="padding:4px 8px;border:1px solid var(--hair);border-radius:6px;font-size:12px;background:var(--surface);color:var(--ink);"></label>
            <button class="btn" type="button" data-a="apply" style="padding:5px 12px;font-size:12px;background:var(--accent);color:#fff;border:none;border-radius:6px;cursor:pointer;">Aplicar</button>
          </div>
          <div class="dd-hint-row"><span>Días de la semana</span><button type="button" class="dd-link-btn" data-a="all-wd">Todos</button></div>
          <div class="dd-wd-list" style="padding:0 12px;"></div>
          <div class="dd-sub-drop" style="margin:6px 12px 8px;">
            <button type="button" class="dd-sub-btn" data-a="toggle-dates" aria-expanded="false">
              <span class="dd-sub-lbl">Selección de fechas</span>
              <span class="dd-sub-val"></span>
              <span class="chev">${ICON.chev}</span>
            </button>
            <div class="dd-sub-body" hidden>
              <div class="dd-search">${ICON.search}<input type="search" placeholder="Buscar fecha..." aria-label="Buscar fecha"></div>
              <div class="dd-list"></div>
              <div class="dd-actions"><button class="btn" data-a="all-days" type="button">Todas las fechas</button></div>
            </div>
          </div>
        </div>
      </div>
    `);

    const wdList = el.querySelector('.dd-wd-list');
    const dList = el.querySelector('.dd-list');
    const subDrop = el.querySelector('.dd-sub-drop');
    const subBody = el.querySelector('.dd-sub-body');
    const allWds = WEEKDAYS_OPTS.map((w) => w.v);
    const getDays = () => D.dateRange(state.from, state.to).filter((d) => !state.weekdays.size || state.weekdays.has(D.dow(d))).reverse();

    const sync = () => {
      const days = getDays();
      el.querySelector('.val').textContent = state.from === state.to ? fmt.date(state.from) : `${fmt.date(state.from)} – ${fmt.date(state.to)}`;
      el.classList.toggle('active', state.preset !== '30d' || state.days.size > 0 || state.weekdays.size > 0);
      el.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('on', b.dataset.p === state.preset));
      wdList.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', !state.weekdays.size || state.weekdays.has(row._v)));
      dList.querySelectorAll('.dd-opt').forEach((row) => row.classList.toggle('on', !state.days.size || state.days.has(row._v)));
      el.querySelector('.dd-sub-val').textContent = state.days.size ? `${state.days.size} de ${days.length} fechas` : `Todas (${days.length})`;
      subDrop.classList.toggle('active', state.days.size > 0);
    };

    const drawDays = (q = '') => {
      const days = getDays();
      dList.innerHTML = '';
      days.filter((d) => fmt.dateLong(d).toLowerCase().includes(q.toLowerCase())).forEach((d) => {
        const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(fmt.dateLong(d))}</span><button type="button" class="sf-only">Solamente</button></div>`);
        row._v = d;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) { state.days.clear(); if (days.length > 1) state.days.add(d); sync(); renderDashboard(); return; }
          const on = !state.days.size || state.days.has(d), nOn = state.days.size || days.length;
          if (on && nOn === 1) return;
          if (!state.days.size) days.filter((x) => x !== d).forEach((x) => state.days.add(x));
          else if (on) state.days.delete(d);
          else { state.days.add(d); if (state.days.size === days.length) state.days.clear(); }
          sync(); renderDashboard();
        });
        dList.appendChild(row);
      });
      sync();
    };

    WEEKDAYS_OPTS.forEach((o) => {
      const row = h(`<div class="dd-opt" role="option"><span class="box"></span><span>${esc(o.t)}</span><button type="button" class="sf-only">Solamente</button></div>`);
      row._v = o.v;
      row.addEventListener('click', (e) => {
        if (e.target.closest('.sf-only')) { state.weekdays.clear(); state.weekdays.add(o.v); state.days.clear(); drawDays(); renderDashboard(); return; }
        const on = !state.weekdays.size || state.weekdays.has(o.v), nOn = state.weekdays.size || allWds.length;
        if (on && nOn === 1) return;
        if (!state.weekdays.size) allWds.filter((x) => x !== o.v).forEach((x) => state.weekdays.add(x));
        else if (on) state.weekdays.delete(o.v);
        else { state.weekdays.add(o.v); if (state.weekdays.size === allWds.length) state.weekdays.clear(); }
        state.days.clear(); drawDays(); renderDashboard();
      });
      wdList.appendChild(row);
    });

    el.querySelector('[data-a="toggle-dates"]').addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = subDrop.classList.toggle('open');
      subBody.hidden = !isOpen;
      e.currentTarget.setAttribute('aria-expanded', String(isOpen));
    });
    el.querySelector('.dd-sub-body input[type=search]').addEventListener('input', (e) => drawDays(e.target.value));
    el.querySelector('[data-a="all-wd"]').addEventListener('click', () => { state.weekdays.clear(); state.days.clear(); drawDays(); renderDashboard(); });
    el.querySelector('[data-a="all-days"]').addEventListener('click', () => { state.days.clear(); sync(); renderDashboard(); });

    el.querySelector('.dd-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDD(el);
    });

    el.querySelectorAll('[data-p]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = PRESETS.find((x) => x.id === b.dataset.p);
        if (p) {
          const r = p.range();
          state.preset = p.id;
          state.from = r.from;
          state.to = r.to;
          state.days.clear();
          if (openDD) { openDD.classList.remove('open'); openDD = null; }
          renderFilters();
          renderDashboard();
        }
      });
    });

    el.querySelector('[data-a="apply"]').addEventListener('click', () => {
      const fromInput = el.querySelector('[data-k="from"]').value;
      const toInput = el.querySelector('[data-k="to"]').value;
      if (fromInput && toInput) {
        state.from = fromInput;
        state.to = toInput;
        state.preset = 'custom';
        state.days.clear();
        if (openDD) { openDD.classList.remove('open'); openDD = null; }
        renderFilters();
        renderDashboard();
      }
    });

    drawDays();
    return el;
  }

  function setCrossFilter(dim, val, label) {
    if (crossFilter && crossFilter.dim === dim && crossFilter.val === val) {
      crossFilter = null;
    } else {
      crossFilter = { dim, val, label };
    }
    renderFilters();
    renderDashboard();
  }

  function renderFilters() {
    const wrap = document.getElementById('globalFilters');
    if (!wrap) return;
    wrap.innerHTML = '';

    // 1. Selector de fecha
    wrap.appendChild(createDateControl());
    if (window.CSV) {
      CSV.place(
        () => {
          const d = curLMData || lmView();
          return [
            {
              title: `Leads Meta · Resumen ${state.from} a ${state.to}`,
              cols: ['Categoría', 'Leads', 'Contactados', 'Ventas'],
              rows: (d.campaignsList || []).map((c) => [c.name, c.total, c.contactados, c.ventas]),
            },
            {
              title: 'Desglose por Asesor',
              cols: ['Rep', 'Lead Rep', 'Leads', 'Contactados', 'Ventas'],
              rows: (d.advisorsRanking || []).map((a) => [a.name, a.grp, a.total, a.contactados, a.ventas]),
            },
          ];
        },
        () => `Leads_Meta_${state.from}_a_${state.to}`,
        () => (curLMData || lmView()).records
      );
    }

    // 2. Cuentas
    const ctaOpts = M.getCuentas().map((c) => ({ v: c, t: c }));
    wrap.appendChild(createMultiSelect({
      label: 'Cuenta',
      options: ctaOpts,
      selected: state.cuentas,
      allLabel: 'Todas las cuentas',
      onChange: () => renderDashboard()
    }));

    // 3. Campañas
    const cmpOpts = M.getCampaigns().map((c) => ({ v: c, t: c }));
    wrap.appendChild(createMultiSelect({
      label: 'Campaña',
      options: cmpOpts,
      selected: state.campaigns,
      allLabel: 'Todas las campañas',
      onChange: () => renderDashboard()
    }));

    // 4. Lead Rep / Grupos
    const grpOpts = M.getLeadReps().map((g) => ({ v: g, t: g }));
    wrap.appendChild(createMultiSelect({
      label: 'Lead Rep',
      options: grpOpts,
      selected: state.lead_reps,
      allLabel: 'Todos los grupos',
      onChange: () => renderDashboard()
    }));

    // 5. Asesor
    const repOpts = M.getReps().map((r) => ({ v: r.name, t: r.name }));
    wrap.appendChild(createMultiSelect({
      label: 'Asesor',
      options: repOpts,
      selected: state.reps,
      allLabel: 'Todos los asesores',
      onChange: () => renderDashboard()
    }));

    // 6. Ciclo de Intentos
    const intOpts = M.getIntentos().map((i) => ({ v: i, t: i }));
    wrap.appendChild(createMultiSelect({
      label: 'Intento',
      options: intOpts,
      selected: state.intentos,
      allLabel: 'Todos los intentos',
      onChange: () => renderDashboard()
    }));

    // 7. Botón Limpiar Filtros
    const btnClear = h(`
      <button type="button" class="btn" style="padding:6px 12px;font-size:12.5px;background:transparent;border:1px solid var(--hair);border-radius:9999px;color:var(--muted);cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
        ✕ Limpiar
      </button>
    `);
    btnClear.addEventListener('click', () => {
      state.preset = '30d';
      state.from = D.addDays(todayIso, -30);
      state.to = todayIso;
      state.days.clear();
      state.cuentas.clear();
      state.campaigns.clear();
      state.lead_reps.clear();
      state.reps.clear();
      state.intentos.clear();
      state.statuses.clear();
      crossFilter = null;
      renderFilters();
      renderDashboard();
    });
    wrap.appendChild(btnClear);

    // Banner de filtro cruzado
    if (crossFilter) {
      const banner = h(`
        <div class="lm-xsel-banner">
          <span>Filtro activo: <b>${esc(crossFilter.label)}</b></span>
          <button type="button" title="Quitar filtro">✕</button>
        </div>
      `);
      banner.querySelector('button').addEventListener('click', () => {
        crossFilter = null;
        renderFilters();
        renderDashboard();
      });
      wrap.appendChild(banner);
    }
  }

  function renderKPI(label, valStr, delta, isDeltaPct, iconKey, subLabel = 'vs. período anterior') {
    const isUp = delta > 0.05;
    const isDown = delta < -0.05;
    const cls = isUp ? 'up' : isDown ? 'down' : 'flat';
    const deltaIcon = isUp ? ICON.up : isDown ? ICON.down : '';
    const formattedDelta = isDeltaPct ? fmt.pct1(Math.abs(delta)) : fmt.pct1(Math.abs(delta));

    return `
      <div class="lm-kpi-card">
        <div class="lm-kpi-header">
          <span class="lm-kpi-label">${esc(label)}</span>
          <div class="lm-kpi-icon">${ICON[iconKey] || ICON.chart}</div>
        </div>
        <div class="lm-kpi-value">${esc(valStr)}</div>
        <div class="lm-kpi-sub">
          <span class="lm-delta ${cls}">${deltaIcon} ${formattedDelta}</span>
          <span>${esc(subLabel)}</span>
        </div>
      </div>
    `;
  }

  function renderContactFunnelCard(data) {
    const k = data.kpis;
    const fs = data.funnelStages || {
      nuevos: { key: 'nuevos', label: 'NUEVOS LEADS', count: k.sinLlamar.val, weekCount: 0 },
      no_contactados: { key: 'no_contactados', label: 'LEADS NO CONTACTADOS', count: k.noContactados.val, weekCount: 0 },
      contactados: { key: 'contactados', label: 'LEADS CONTACTADOS', count: k.contactados.val, weekCount: 0 },
      ventas: { key: 'ventas', label: 'VENTAS', count: k.ventas.val, weekCount: 0 }
    };
    const tot = Math.max(1, k.total.val || 0);
    const stages = [
      { ...fs.nuevos, pct: k.total.val > 0 ? Math.round((fs.nuevos.count / tot) * 100) : 0, color: '#c4b5fd', dotColor: '#a78bfa', textColor: '#1e1b4b', barH: 58 },
      { ...fs.no_contactados, pct: k.total.val > 0 ? Math.round((fs.no_contactados.count / tot) * 100) : 0, color: '#93c5fd', dotColor: '#60a5fa', textColor: '#1e3a8a', barH: 42 },
      { ...fs.contactados, pct: k.total.val > 0 ? Math.round((fs.contactados.count / tot) * 100) : 0, color: '#6366f1', dotColor: '#4f46e5', textColor: '#ffffff', barH: 26 },
      { ...fs.ventas, pct: k.total.val > 0 ? Number(((fs.ventas.count / tot) * 100).toFixed(1)) : 0, color: '#1e1b4b', dotColor: '#1e1b4b', textColor: '#ffffff', barH: 14 }
    ];

    return `
      <div class="lm-card">
        <div class="lm-card-h" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          <div>
            <h3 class="lm-card-title">Estado de Contacto (Pipeline)</h3>
            <div class="lm-card-desc">Embudo de progresión de Leads Meta · Clic en una etapa para filtrar todo el dashboard</div>
          </div>
          <div style="font-size:12.5px;font-weight:600;color:var(--muted);">
            ${fmt.int(k.total.val)} leads · ${fmt.int(k.ventas.val)} ventas cerradas
          </div>
        </div>

        <!-- Visual Funnel Ribbon (Estilo referencia Pipeline) -->
        <div style="position:relative;padding:12px 4px 16px;">
          <div style="display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));gap:10px;align-items:center;min-height:76px;">
            ${stages.map((st, idx) => {
              const isSelected = crossFilter && crossFilter.dim === 'funnel' && crossFilter.val === st.key;
              return `
                <div onclick="window.LeadsMetaApp.pickFilter('funnel', '${st.key}', '${esc(st.label)}')"
                     title="${esc(st.label)}: ${fmt.int(st.count)} leads (${st.pct}%)"
                     style="cursor:pointer;position:relative;display:flex;flex-direction:column;justify-content:center;transition:transform 0.15s ease;">
                  ${st.barH < 34 ? `<div style="font-size:12px;font-weight:700;color:var(--ink-2);margin-bottom:6px;">${st.pct}%</div>` : ''}
                  <div style="height:${st.barH}px;background:${st.color};border-radius:10px;display:flex;align-items:center;padding:0 14px;box-shadow:${isSelected ? '0 0 0 3px var(--accent)' : '0 2px 6px rgba(15,23,42,0.08)'};position:relative;overflow:hidden;">
                    ${st.barH >= 34 ? `<span style="font-size:13px;font-weight:700;color:${st.textColor};">${st.pct}%</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));gap:10px;margin-top:16px;padding-top:12px;border-top:1px solid var(--hair);">
            ${stages.map((st) => {
              const isSelected = crossFilter && crossFilter.dim === 'funnel' && crossFilter.val === st.key;
              return `
                <div onclick="window.LeadsMetaApp.pickFilter('funnel', '${st.key}', '${esc(st.label)}')"
                     style="cursor:pointer;padding:6px 8px;border-radius:8px;background:${isSelected ? 'var(--surface-2)' : 'transparent'};">
                  <div style="display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.03em;">
                    <span style="width:9px;height:9px;border-radius:50%;background:${st.dotColor};display:inline-block;flex-shrink:0;"></span>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(st.label)}">${esc(st.label)}</span>
                  </div>
                  <div style="display:flex;align-items:baseline;gap:8px;margin-top:4px;flex-wrap:wrap;">
                    <span style="font-size:24px;font-weight:800;color:var(--ink);letter-spacing:-0.02em;">${fmt.int(st.count)}</span>
                    ${st.weekCount > 0 ? `<span style="font-size:11.5px;font-weight:700;color:var(--good);">+${fmt.int(st.weekCount)} esta sem.</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function lmView() {
    return M.view({
      from: state.from,
      to: state.to,
      days: state.days,
      weekdays: state.weekdays,
      cuentas: state.cuentas,
      campaigns: state.campaigns,
      lead_reps: state.lead_reps,
      reps: state.reps,
      intentos: state.intentos,
      statuses: state.statuses,
      crossFilter
    });
  }

  function renderDashboard() {
    const content = document.getElementById('tabContent');
    if (!content) return;
    disposeCharts();

    const data = lmView();
    curLMData = data;

    const k = data.kpis;
    const c = C();

    let html = `
      <!-- BLOQUE 1: KPIs Principales -->
      <div class="lm-grid-5">
        ${renderKPI('Total Leads Meta', fmt.int(k.total.val), k.total.delta, true, 'doc')}
        ${renderKPI('Contactados (Hablados)', `${fmt.int(k.contactados.val)} (${fmt.pct1(k.tasaContacto.val)})`, k.contactados.delta, true, 'phone')}
        ${renderKPI('Ventas Cerradas', `${fmt.int(k.ventas.val)} (${fmt.pct2(k.tasaConversion.val)})`, k.ventas.delta, true, 'check')}
        ${renderKPI('No Contactados', fmt.int(k.noContactados.val), k.noContactados.delta, true, 'chart', 'Buzón + No contesta')}
        ${renderKPI('Sin Llamar (Pendientes)', fmt.int(k.sinLlamar.val), k.sinLlamar.delta, true, 'clock', 'Backlog en espera')}
      </div>

      <!-- BLOQUE 2: Embudo Estado de Contacto & Ciclo de Intentos -->
      <div class="lm-grid-2">
        ${renderContactFunnelCard(data)}

        <div class="lm-card">
          <div class="lm-card-h">
            <div>
              <h3 class="lm-card-title">Efectividad por Ciclo de Intentos</h3>
              <div class="lm-card-desc">Volumen gestionado y contactabilidad según número de llamada</div>
            </div>
          </div>
          <div id="chartIntentosBar" style="height:260px;width:100%;"></div>
        </div>
      </div>

      <!-- BLOQUE 3: Evolución Diaria -->
      <div class="lm-card" style="margin-bottom:24px;">
        <div class="lm-card-h">
          <div>
            <h3 class="lm-card-title">Evolución Diaria de Leads Meta</h3>
            <div class="lm-card-desc">Leads entrantes, leads hablados y ventas cerradas en el período</div>
          </div>
        </div>
        <div id="chartTimeline" style="height:320px;width:100%;"></div>
      </div>

      <!-- BLOQUE 4: Cuentas y Top Campañas -->
      <div class="lm-grid-2">
        <div class="lm-card">
          <div class="lm-card-h">
            <div>
              <h3 class="lm-card-title">Rendimiento por Cuenta Meta</h3>
              <div class="lm-card-desc">Volumen y efectividad por cuenta comercial</div>
            </div>
          </div>
          <div class="donut-row">
            <div id="chartCuentasDonut" style="height:260px;width:100%;"></div>
            <div>
              <table class="dl-tbl">
                <thead>
                  <tr>
                    <th>Cuenta</th>
                    <th style="text-align:right;">Leads</th>
                    <th style="text-align:right;">Contact.</th>
                    <th style="text-align:right;">Ventas</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.cuentasList.map((ct) => `
                    <tr style="cursor:pointer;" onclick="window.LeadsMetaApp.pickFilter('cta', '${esc(ct.cuenta)}', '${esc(ct.cuenta)}')">
                      <td><b>${esc(ct.cuenta)}</b></td>
                      <td style="text-align:right;">${fmt.int(ct.total)}</td>
                      <td style="text-align:right;color:var(--c-answered);">${fmt.int(ct.contactados)}</td>
                      <td style="text-align:right;color:var(--good);font-weight:700;">${fmt.int(ct.ventas)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="lm-card">
          <div class="lm-card-h">
            <div>
              <h3 class="lm-card-title">Top Campañas Meta Ads</h3>
              <div class="lm-card-desc">Campañas con mayor tracción y conversión</div>
            </div>
          </div>
          <div id="chartCampaignsBar" style="height:260px;width:100%;"></div>
        </div>
      </div>

      <!-- BLOQUE 5: Ranking de Asesores -->
      <div class="lm-card" style="margin-bottom:24px;">
        <div class="lm-card-h">
          <div>
            <h3 class="lm-card-title">Ranking de Asesores con Leads Meta</h3>
            <div class="lm-card-desc">Rendimiento operativo, tasa de contactabilidad y ventas por asesor</div>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table class="lm-ranking-table">
            <thead>
              <tr>
                <th style="width:40px;">#</th>
                <th>Asesor</th>
                <th>Grupo / Lead Rep</th>
                <th>Ubicación</th>
                <th style="text-align:right;">Asignados</th>
                <th style="text-align:right;">Contactados</th>
                <th style="text-align:right;">% Contacto</th>
                <th style="text-align:right;">Ventas</th>
                <th style="text-align:right;">% Conv.</th>
              </tr>
            </thead>
            <tbody>
              ${data.advisorsRanking.slice(0, 15).map((adv, idx) => {
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '';
                const pos = medal ? `<span class="lm-medal">${medal}</span>` : `<span class="lm-pos">${idx + 1}</span>`;
                const initials = adv.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'A';
                const avatar = adv.pic
                  ? `<img src="${esc(adv.pic)}" class="lm-advisor-avatar" alt="${esc(adv.name)}" onerror="this.outerHTML='<span class=\\'lm-advisor-initials\\'>${initials}</span>'">`
                  : `<span class="lm-advisor-initials">${initials}</span>`;
                return `
                  <tr onclick="window.LeadsMetaApp.pickFilter('rep', '${esc(adv.name)}', '${esc(adv.name)}')">
                    <td>${pos}</td>
                    <td>
                      <div class="lm-advisor-cell">
                        ${avatar}
                        <span class="lm-advisor-name">${esc(adv.name)}</span>
                      </div>
                    </td>
                    <td><span class="lm-group-badge">${esc(adv.grp)}</span></td>
                    <td style="color:var(--muted);font-size:12px;">${esc(adv.loc)}</td>
                    <td style="text-align:right;font-weight:700;">${fmt.int(adv.total)}</td>
                    <td style="text-align:right;color:var(--c-answered);font-weight:600;">${fmt.int(adv.contactados)}</td>
                    <td style="text-align:right;">
                      <div class="lm-bar-wrap" style="justify-content:flex-end;">
                        <span style="font-weight:600;">${fmt.pct1(adv.tasaContacto)}</span>
                        <div class="lm-bar-bg" style="max-width:50px;">
                          <div class="lm-bar-fill" style="width:${Math.min(100, adv.tasaContacto)}%;background:var(--c-answered);"></div>
                        </div>
                      </div>
                    </td>
                    <td style="text-align:right;color:var(--good);font-weight:800;">${fmt.int(adv.ventas)}</td>
                    <td style="text-align:right;font-weight:700;color:var(--good);">${fmt.pct2(adv.tasaConversion)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- BLOQUE 6: Mapa de Calor Horario -->
      <div class="lm-card">
        <div class="lm-card-h">
          <div>
            <h3 class="lm-card-title">Mapa de Calor Horario (Día vs Hora de Llegada)</h3>
            <div class="lm-card-desc">Concentración de leads recibidos en hora de Colombia (America/Bogota) para optimizar asignación y turnos</div>
          </div>
        </div>
        <div id="chartHeatmap" style="height:300px;width:100%;"></div>
      </div>
    `;

    content.innerHTML = html;

    // Inicializar Gráficos ECharts
    initCharts(data, c);
  }

  function initCharts(data, c) {
    // 1. Donut de Estado de Contacto
    const domStatus = document.getElementById('chartStatusDonut');
    if (domStatus) {
      const chStatus = registerChart(domStatus);
      chStatus.setOption({
        tooltip: {
          trigger: 'item',
          formatter: '{b}: <b>{c}</b> leads ({d}%)'
        },
        series: [{
          type: 'pie',
          radius: ['52%', '80%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: false,
          label: { show: false },
          emphasis: {
            scale: true,
            scaleSize: 6,
            label: {
              show: true,
              fontSize: 13,
              fontWeight: 'bold',
              color: c.ink
            }
          },
          data: data.statusTable.map((s) => ({
            name: s.label,
            value: s.count,
            itemStyle: { color: STATUS_COLORS[s.key] || c.axis }
          }))
        }]
      });
      chStatus.on('click', (p) => {
        const item = data.statusTable.find((x) => x.label === p.name);
        if (item) setCrossFilter('st', item.key, item.label);
      });
    }

    // 2. Bar chart de Ciclo de Intentos
    const domIntentos = document.getElementById('chartIntentosBar');
    if (domIntentos) {
      const chIntentos = registerChart(domIntentos);
      const labels = ['1er intento', '2do intento', '3er intento', '4to intento', 'Sin intento'];
      const keys = ['1er intento', '2do intento', '3er intento', '4to intento', 'sin_intento'];
      const totalSeries = keys.map((k) => data.intentosMap[k]?.total || 0);
      const contactSeries = keys.map((k) => data.intentosMap[k]?.contactados || 0);

      chIntentos.setOption({
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' }
        },
        legend: {
          data: ['Total Leads', 'Contactados'],
          textStyle: { color: c.ink2, fontSize: 12 },
          top: 0,
          right: 10
        },
        grid: { left: '3%', right: '4%', bottom: '3%', top: '15%', containLabel: true },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: c.axis } },
          axisLabel: { color: c.ink2, fontSize: 11 }
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: c.grid } },
          axisLabel: { color: c.muted, fontSize: 11 }
        },
        series: [
          {
            name: 'Total Leads',
            type: 'bar',
            data: totalSeries,
            barWidth: 16,
            itemStyle: { color: c.blue, borderRadius: [4, 4, 0, 0] }
          },
          {
            name: 'Contactados',
            type: 'bar',
            data: contactSeries,
            barWidth: 16,
            itemStyle: { color: c.aqua, borderRadius: [4, 4, 0, 0] }
          }
        ]
      });
    }

    // 3. Timeline combinado (Leads vs Contactados vs Ventas)
    const domTimeline = document.getElementById('chartTimeline');
    if (domTimeline) {
      const chTimeline = registerChart(domTimeline);
      const dates = data.timeline.map((d) => fmt.date(d.d));
      const totalVals = data.timeline.map((d) => d.total);
      const contVals = data.timeline.map((d) => d.contactados);
      const ventVals = data.timeline.map((d) => d.ventas);

      chTimeline.setOption({
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'cross' }
        },
        legend: {
          data: ['Total Leads', 'Contactados', 'Ventas'],
          textStyle: { color: c.ink2, fontSize: 12 },
          top: 0,
          right: 20
        },
        grid: { left: '3%', right: '4%', bottom: '5%', top: '15%', containLabel: true },
        xAxis: {
          type: 'category',
          data: dates,
          axisLine: { lineStyle: { color: c.axis } },
          axisLabel: { color: c.ink2, fontSize: 11, rotate: dates.length > 20 ? 30 : 0 }
        },
        yAxis: [
          {
            type: 'value',
            name: 'Leads',
            splitLine: { lineStyle: { color: c.grid } },
            axisLabel: { color: c.muted, fontSize: 11 }
          },
          {
            type: 'value',
            name: 'Ventas',
            splitLine: { show: false },
            axisLabel: { color: c.good, fontSize: 11 }
          }
        ],
        series: [
          {
            name: 'Total Leads',
            type: 'bar',
            data: totalVals,
            barMaxWidth: 20,
            itemStyle: { color: c.blue, borderRadius: [4, 4, 0, 0] }
          },
          {
            name: 'Contactados',
            type: 'bar',
            data: contVals,
            barMaxWidth: 20,
            itemStyle: { color: c.aqua, borderRadius: [4, 4, 0, 0] }
          },
          {
            name: 'Ventas',
            type: 'line',
            yAxisIndex: 1,
            data: ventVals,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 3, color: '#0ca30c' },
            itemStyle: { color: '#0ca30c' }
          }
        ]
      });
    }

    // 4. Donut Cuentas
    const domCuentas = document.getElementById('chartCuentasDonut');
    if (domCuentas) {
      const chCuentas = registerChart(domCuentas);
      const colors = [c.blue, c.magenta, c.violet, c.aqua, c.orange];
      chCuentas.setOption({
        tooltip: {
          trigger: 'item',
          formatter: '{b}: <b>{c}</b> leads ({d}%)'
        },
        series: [{
          type: 'pie',
          radius: ['52%', '80%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: false,
          label: { show: false },
          emphasis: {
            scale: true,
            scaleSize: 6,
            label: {
              show: true,
              fontSize: 12,
              fontWeight: 'bold',
              color: c.ink
            }
          },
          data: data.cuentasList.map((ct, idx) => ({
            name: ct.cuenta,
            value: ct.total,
            itemStyle: { color: colors[idx % colors.length] }
          }))
        }]
      });
      chCuentas.on('click', (p) => {
        setCrossFilter('cta', p.name, p.name);
      });
    }

    // 5. Top Campañas Horizontal Bar
    const domCamp = document.getElementById('chartCampaignsBar');
    if (domCamp) {
      const chCamp = registerChart(domCamp);
      const topCamps = data.campaignsList.slice(0, 8).reverse();
      const campNames = topCamps.map((x) => x.campaign.length > 25 ? x.campaign.slice(0, 23) + '…' : x.campaign);
      const campVals = topCamps.map((x) => x.total);

      chCamp.setOption({
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          formatter: (params) => {
            const p = params[0];
            const orig = topCamps[p.dataIndex];
            return `<b>${esc(orig.campaign)}</b><br/>Total Leads: ${fmt.int(orig.total)}<br/>Contactados: ${fmt.int(orig.contactados)}<br/>Ventas: ${fmt.int(orig.ventas)} (${fmt.pct2(orig.tasaConversion)})`;
          }
        },
        grid: { left: '3%', right: '8%', bottom: '3%', top: '5%', containLabel: true },
        xAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: c.grid } },
          axisLabel: { color: c.muted, fontSize: 11 }
        },
        yAxis: {
          type: 'category',
          data: campNames,
          axisLine: { lineStyle: { color: c.axis } },
          axisLabel: { color: c.ink2, fontSize: 11 }
        },
        series: [{
          name: 'Leads',
          type: 'bar',
          data: campVals,
          barMaxWidth: 16,
          itemStyle: { color: c.orange, borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: 'right',
            formatter: '{c}',
            color: c.muted,
            fontSize: 11
          }
        }]
      });
      chCamp.on('click', (p) => {
        const orig = topCamps[p.dataIndex];
        if (orig) setCrossFilter('cmp', orig.campaign, orig.campaign);
      });
    }

    // 6. Mapa de Calor Horario (24h x 7d)
    const domHeatmap = document.getElementById('chartHeatmap');
    if (domHeatmap) {
      const chHeat = registerChart(domHeatmap);
      const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
      const days = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

      chHeat.setOption({
        tooltip: {
          position: 'top',
          formatter: (p) => {
            const h = hours[p.data[0]];
            const d = days[p.data[1]];
            const v = p.data[2];
            return `<div class="lm-heatmap-tip"><b>${d} a las ${h}</b><br/>Leads recibidos: <b>${fmt.int(v)}</b></div>`;
          }
        },
        grid: { left: '4%', right: '3%', bottom: '15%', top: '6%', containLabel: true },
        xAxis: {
          type: 'category',
          data: hours,
          splitArea: { show: true },
          axisLine: { lineStyle: { color: c.axis } },
          axisLabel: { color: c.ink2, fontSize: 11, interval: 1 }
        },
        yAxis: {
          type: 'category',
          data: days,
          splitArea: { show: true },
          axisLine: { lineStyle: { color: c.axis } },
          axisLabel: { color: c.ink2, fontSize: 12, fontWeight: 'bold' }
        },
        visualMap: {
          min: 0,
          max: data.heatmap.max,
          calculable: true,
          orient: 'horizontal',
          left: 'center',
          bottom: '0%',
          inRange: {
            color: c.heat
          },
          textStyle: { color: c.muted, fontSize: 11 }
        },
        series: [{
          name: 'Leads',
          type: 'heatmap',
          data: data.heatmap.matrix,
          label: {
            show: data.heatmap.max < 50,
            fontSize: 10,
            color: c.ink
          },
          emphasis: {
            itemStyle: {
              shadowBlur: 8,
              shadowColor: 'rgba(0, 0, 0, 0.4)'
            }
          }
        }]
      });
    }
    const _tabContent = document.getElementById('tabContent');
    if (_tabContent && window.CSV && typeof CSV.decorate === 'function') CSV.decorate(_tabContent);
  }

  async function render(forceRefresh = false) {
    if (!M.isLoaded() || forceRefresh) {
      if (window.Loader) Loader.show('Consultando Leads de Meta en PostgreSQL...');
      await M.loadData(forceRefresh);
      if (window.Loader) Loader.hide(300);
    }
    renderFilters();
    renderDashboard();
  }

  function dispose() {
    disposeCharts();
    const data = getFilteredData();
    curLMData = data;
    const filters = document.getElementById('globalFilters');
    const subtabs = document.getElementById('subtabs');
    const content = document.getElementById('tabContent');
    if (filters) filters.innerHTML = '';
    if (subtabs) subtabs.innerHTML = '';
    if (content) content.innerHTML = '';
    crossFilter = null;
  }

  window.LeadsMetaApp = {
    render,
    refresh: () => render(true),
    dispose,
    pickFilter: (dim, val, label) => setCrossFilter(dim, val, label)
  };

  // Auto-renderizar de inmediato al cargarse
  render();
})();
