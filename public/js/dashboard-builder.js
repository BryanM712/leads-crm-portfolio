/**
 * Dashboard Builder (Modo Editor - Solo Admin)
 * - En dashboards nativos (Team Sales, Marketing, Fastgem, RingCentral, etc.):
 *   edita IN-PLACE sobre los gráficos y tarjetas reales sin cambiar su diseño:
 *   renombrar título, reordenar (⬆️/⬇️), ajustar ancho, ocultar/mostrar bloques y restaurar.
 * - En páginas personalizadas (+ Nueva página):
 *   lienzo GridStack de 12 columnas con drag & drop, resize, catálogo de KPIs/gráficos y visibilidad.
 */
(function () {
  const SOURCE_CATS = [
    { id: 'all', label: 'Todas' },
    { id: 'fastgem', label: 'Fastgem' },
    { id: 'ringcentral', label: 'RingCentral' },
    { id: 'fastgem_rc', label: 'Fastgem + RingCentral' },
    { id: 'marketing_ads', label: 'Google Ads / Meta' },
    { id: 'leads_meta', label: 'Leads Meta' }
  ];
  const TYPE_CATS = [
    { id: 'all', label: 'Todos' },
    { id: 'ventas', label: 'Ventas' },
    { id: 'llamadas', label: 'Llamadas' },
    { id: 'costos', label: 'Costos' },
    { id: 'leads', label: 'Leads' },
    { id: 'eficiencia', label: 'Eficiencia' }
  ];

  const state = {
    pages: [],
    catalog: [],
    activePage: null,
    editorMode: false,
    nativeTab: null,
    nativeOverrides: {}, // { [tabKey]: { titles:{}, hidden:[], spans:{}, order:[] } }
    grid: null,
    charts: new Map(),
    preset: '14d',
    catMode: 'source',
    catFilter: 'all',
    movingCardKey: null,
    draggingCardKey: null,
    savedSnapshot: null,
    initialized: false
  };

  const isAdmin = () => {
    const u = typeof window.getUser === 'function' ? window.getUser() : null;
    return !!(u && (u.rol === 'administrador' || u.rol === 'admin' || u.rol_global === 'admin'));
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const HB_ICON = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.9 4.2A10.4 10.4 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.2 3.2"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6"/><path d="m2 2 20 20"/></svg>',
    layout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 9-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>',
    grip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    columns: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>'
  };

  function getCardSizeLimits(cardEl) {
    if (!cardEl) return { minW: 35, maxW: 100, defaultW: 100, label: 'bloque' };
    const origW = cardEl.dataset.hbOrigW ? Number(cardEl.dataset.hbOrigW) : null;
    const clampMin = (baseMin) => (origW && origW > 0 ? Math.min(baseMin, Math.max(20, Math.floor(origW / 5) * 5)) : baseMin);
    if (cardEl.classList.contains('side-card') || cardEl.classList.contains('mk-mside') || cardEl.classList.contains('mk-gside')) {
      return { minW: clampMin(20), maxW: 100, defaultW: origW || 25, label: 'panel lateral' };
    }
    if (cardEl.classList.contains('kpi2')) return { minW: clampMin(25), maxW: 100, defaultW: origW || 35, label: 'kpi' };
    const txt = (cardEl.querySelector('.card-h h3, h3')?.textContent || '').toLowerCase();
    const hasTall = !!cardEl.querySelector('.chart.tall') || cardEl.classList.contains('mk-sec1');
    const isDonut = /anillo|torta|donut|participaci[oó]n/.test(txt) || (cardEl.closest('.p-dr-grid.cols-2, .p-dr-grid.cols-3') !== null);
    if (isDonut && !hasTall) return { minW: clampMin(35), maxW: 100, defaultW: origW || 50, label: 'anillo' };
    const isHistorical = hasTall || /hist[oó]rico|datos por|conversi[oó]n|tendencia|timeline|comparativa|vs\.|detalle|ranking|top/.test(txt);
    if (isHistorical) return { minW: clampMin(65), maxW: 100, defaultW: origW || 100, label: 'histórico' };
    return { minW: clampMin(35), maxW: 100, defaultW: origW || 50, label: 'gráfico' };
  }

  function getGridWidgetLimits(it) {
    const cfg = it.config_json || it.config || {};
    const ct = String(cfg.chartType || '').toLowerCase();
    if (it.widget_kind === 'kpi') return { minW: 3, maxW: 12 };
    if (ct === 'pie' || ct === 'donut') return { minW: 4, maxW: 12 }; // ~35% - 100%
    if (ct === 'line' || ct === 'bar' || ct === 'combo' || ct === 'scatter' || ct === 'historical') return { minW: 8, maxW: 12 }; // ~65% - 100%
    return { minW: 4, maxW: 12 };
  }

  function getDateRange(preset) {
    const anchor = (window.TeamSalesModel && window.TeamSalesModel.anchor) || new Date().toISOString().slice(0, 10);
    const end = new Date(anchor + 'T12:00:00');
    const start = new Date(end);
    if (preset === '7d') start.setDate(end.getDate() - 6);
    else if (preset === '30d') start.setDate(end.getDate() - 29);
    else if (preset === 'month') start.setDate(1);
    else start.setDate(end.getDate() - 13);
    const iso = (d) => d.toISOString().slice(0, 10);
    return { from: iso(start), to: iso(end) };
  }

  function formatMetric(metric, val) {
    const n = Number(val || 0);
    if (['conv', 'convCustom'].includes(metric)) return n.toFixed(1) + ' %';
    if (metric === 'aveCall') {
      const m = Math.floor(n / 60), s = Math.round(n % 60);
      return `${m}:${String(s).padStart(2, '0')}`;
    }
    if (['costo', 'cpa', 'cpl'].includes(metric)) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (['salesAgent', 'callsAgent', 'callsSales'].includes(metric)) return n.toFixed(1);
    return Math.round(n).toLocaleString('es-CO');
  }

  function getScopeFilter(page) {
    const u = typeof window.getUser === 'function' ? window.getUser() : null;
    if (!u || page?.data_scope === 'global') return new Set();
    if (u.rol === 'team_leader' && u.lead_rep && window.TeamSalesModel) {
      const m = /GRUPO\s*(\d+)/i.exec(u.lead_rep);
      if (m) return new Set(['G' + m[1]]);
    }
    return new Set();
  }

  async function ensureModelsLoaded(source) {
    if ((source === 'teamSales' || !source) && window.TeamSalesModel && !window.TeamSalesModel.isLoaded()) {
      await window.TeamSalesModel.loadRealData().catch(() => {});
    }
    if (source === 'marketing' && window.MarketingModel && typeof window.MarketingModel.loadRealData === 'function' && !window.MarketingModel.isLoaded?.()) {
      await window.MarketingModel.loadRealData().catch(() => {});
    }
  }

  // ==================== IN-PLACE EDITOR FOR NATIVE DASHBOARDS ====================
  function getNativeRoot(tabKey) {
    if (tabKey === 'email') return document.getElementById('mktEmailContainer');
    const dyn = document.getElementById('mktHubDynamicContainer');
    if (dyn && dyn.style.display !== 'none') return dyn.querySelector('#tabContent') || dyn;
    if (tabKey === 'marketing') return document.getElementById('mktMarketingContainer');
    return document.getElementById('tabContent') || dyn;
  }

  function getScopeKey(tabKey) {
    const sub = document.querySelector('#subtabs .subtab.active, #tabBar .tab.active, .mkt-sub-tab.active');
    const subId = sub ? (sub.getAttribute('data-tab') || sub.getAttribute('data-sub') || (sub.textContent || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')) : '';
    return subId ? `${tabKey}__${subId}` : tabKey;
  }

  function cleanupStrayEditorNodes() {
    const dyn = document.getElementById('mktHubDynamicContainer');
    if (!dyn) return;
    Array.from(dyn.children).forEach((el) => {
      if (el.classList.contains('hb-empty-section') || el.classList.contains('hb-sec-inserter') || el.classList.contains('hb-sec-bar')) {
        el.remove();
      }
    });
  }

  let autoScrollRaf = 0;
  let autoScrollVy = 0;
  function stopAutoScroll() {
    autoScrollVy = 0;
    if (autoScrollRaf) { cancelAnimationFrame(autoScrollRaf); autoScrollRaf = 0; }
  }
  function updateAutoScroll(clientY) {
    const h = window.innerHeight || 800;
    const zone = 95;
    if (clientY < zone) {
      autoScrollVy = -Math.round(((zone - clientY) / zone) * 20 + 6);
    } else if (clientY > h - zone) {
      autoScrollVy = Math.round(((clientY - (h - zone)) / zone) * 20 + 6);
    } else {
      stopAutoScroll();
      return;
    }
    if (!autoScrollRaf) {
      const step = () => {
        if (!autoScrollVy) { autoScrollRaf = 0; return; }
        window.scrollBy(0, autoScrollVy);
        const scroller = document.querySelector('.main-content, main, #mktHubDynamicContainer');
        if (scroller && scroller.scrollHeight > scroller.clientHeight) scroller.scrollTop += autoScrollVy;
        autoScrollRaf = requestAnimationFrame(step);
      };
      autoScrollRaf = requestAnimationFrame(step);
    }
  }

  function getNativeCardKey(cardEl, idx) {
    const ch = cardEl.querySelector('[id]');
    if (ch && ch.id) return ch.id;
    const h3 = cardEl.querySelector('h3, .l');
    const txt = (h3 ? h3.textContent : '').trim().slice(0, 40);
    return txt ? `k_${txt.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` : `idx_${idx}`;
  }

  function ensureInPlaceBanner(show) {
    let bar = document.getElementById('hbInPlaceBar');
    if (!show) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hbInPlaceBar';
      bar.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:10px 14px;background:var(--bg-card,#fff);border:1.5px solid var(--accent);border-radius:10px;margin-bottom:12px;';
      const hdr = document.getElementById('mktNavHeader');
      if (hdr && hdr.parentElement) hdr.parentElement.insertBefore(bar, hdr.nextSibling);
    }
    const moveHint = state.movingCardKey
      ? `<span style="color:var(--accent,#2563eb);font-size:12px;font-weight:600;">Mover tarjeta: haz clic en otra tarjeta o sección vacía para colocarla (Esc para cancelar).</span>`
      : `<span style="color:var(--text-muted);font-size:12px;">Arrastra tarjetas entre secciones tipo Kanban, estira bordes o inserta secciones con +.</span>`;
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;font-size:13px;">
        <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;"><span style="display:inline-flex;width:16px;height:16px;">${HB_ICON.edit}</span> Modo Editor (En vivo)</span>
        ${moveHint}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-ghost btn-sm" onclick="DashboardBuilder.openNewPageModal()" style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.layout}</span> Nueva página</button>
        <button type="button" class="btn btn-success btn-sm" onclick="DashboardBuilder.saveNativeOverrides()" style="background:#16a34a;color:#fff;display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.save}</span> Guardar cambios</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="DashboardBuilder.restoreNativeTab()" style="color:var(--warning,#d97706);display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.undo}</span> Restaurar original</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="DashboardBuilder.toggleEditorMode()" style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.close}</span> Cancelar y salir</button>
      </div>`;
  }

  function bindCardResize(handleEl, cardEl, key, tabKey, mode) {
    handleEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.DashboardBuilder.resetNativeCardSize(key);
    });
    handleEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const limits = getCardSizeLimits(cardEl);
      const startX = e.clientX;
      const startY = e.clientY;
      const rect = cardEl.getBoundingClientRect();
      const parentRect = (cardEl.parentElement || cardEl).getBoundingClientRect();
      const startW = rect.width;
      const startH = rect.height;
      const parentW = Math.max(parentRect.width, 200);
      const scopeKey = getScopeKey(tabKey);
      const ov = state.nativeOverrides[scopeKey] || state.nativeOverrides[tabKey] || (state.nativeOverrides[scopeKey] = { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} });
      state.nativeOverrides[scopeKey] = ov;
      ov.widths = ov.widths || {};
      ov.heights = ov.heights || {};

      document.body.classList.add('hb-resizing');
      const badge = document.createElement('div');
      badge.className = 'hb-resize-badge';
      document.body.appendChild(badge);

      let raf = 0;
      const updatePos = (ev) => {
        badge.style.left = `${ev.clientX + 12}px`;
        badge.style.top = `${ev.clientY + 12}px`;
      };
      updatePos(e);

      const onMove = (ev) => {
        updatePos(ev);
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const rawPct = ((startW + dx) / parentW) * 100;
        const snappedPct = Math.round(rawPct / 5) * 5;
        const nextPct = Math.max(limits.minW, Math.min(limits.maxW, snappedPct));
        ov.widths[key] = nextPct;
        cardEl.setAttribute('data-hb-w', String(nextPct));
        cardEl.style.setProperty('--hb-w', `${nextPct}%`);
        if (cardEl.parentElement) cardEl.parentElement.classList.add('hb-flex-row');

        let hTxt = '';
        if (mode === 'se' && Math.abs(dy) > 3) {
          const nextH = Math.round(Math.max(140, Math.min(760, startH + dy)));
          ov.heights[key] = nextH;
          cardEl.style.minHeight = `${nextH}px`;
          const ch = cardEl.querySelector('.chart');
          if (ch) ch.style.height = `${Math.max(160, nextH - 76)}px`;
          hTxt = ` · ${nextH}px`;
        }
        badge.textContent = `${nextPct}%${hTxt}`;
        if (!raf) {
          raf = requestAnimationFrame(() => {
            raf = 0;
            window.dispatchEvent(new Event('resize'));
          });
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        document.body.classList.remove('hb-resizing');
        badge.remove();
        window.dispatchEvent(new Event('resize'));
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function bindCardPointerDrag(cardEl, key, tabKey, root) {
    const startDragFrom = (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, a, input, select, textarea, .hb-resize-e, .hb-resize-se')) return;
      if (!e.target.closest('.hb-drag-handle, .card-h, .k2-top')) return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX, startY = e.clientY;
      const rect = cardEl.getBoundingClientRect();
      const offX = startX - rect.left, offY = startY - rect.top;
      let started = false;
      let ghost = null;
      let guide = null;
      let dropTargetCard = null;
      let dropPos = 'before';
      let dropTargetSec = null;

      const clearMarks = () => {
        root.querySelectorAll('.hb-sec-drag-over').forEach((el) => el.classList.remove('hb-sec-drag-over'));
        if (guide) guide.style.display = 'none';
      };

      const showGuide = (x, y, len, vertical, label) => {
        if (!guide) {
          guide = document.createElement('div');
          guide.className = 'hb-figma-guide';
          guide.innerHTML = '<span class="hb-figma-pill"></span>';
          document.body.appendChild(guide);
        }
        const sig = `${Math.round(x)}_${Math.round(y)}_${Math.round(len)}_${vertical ? 1 : 0}_${label || ''}`;
        guide.style.display = 'block';
        if (guide.dataset.sig === sig) return;
        guide.dataset.sig = sig;
        guide.className = `hb-figma-guide ${vertical ? 'v' : 'h'}`;
        guide.style.left = `${x}px`;
        guide.style.top = `${y}px`;
        guide.style.height = vertical ? `${len}px` : '3px';
        guide.style.width = vertical ? '3px' : `${len}px`;
        const pill = guide.querySelector('.hb-figma-pill');
        if (pill) pill.textContent = label || 'Insertar aquí';
      };

      const onMove = (ev) => {
        if (!started) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
          started = true;
          state.draggingCardKey = key;
          cardEl.classList.add('hb-dragging');
          ghost = cardEl.cloneNode(true);
          ghost.className = 'card hb-drag-ghost';
          ghost.style.width = `${Math.min(rect.width, 400)}px`;
          ghost.style.maxHeight = `${Math.min(rect.height, 210)}px`;
          ghost.querySelectorAll('.hb-inplace-bar, .hb-resize-e, .hb-resize-se').forEach((x) => x.remove());
          document.body.appendChild(ghost);
        }
        if (ghost) {
          ghost.style.left = `${ev.clientX - Math.min(offX, 180)}px`;
          ghost.style.top = `${ev.clientY - Math.min(offY, 36)}px`;
        }
        updateAutoScroll(ev.clientY);
        clearMarks();
        dropTargetCard = null;
        dropTargetSec = null;

        const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
        const hitCard = stack.find((el) => el.classList && el.classList.contains('hb-inplace-target') && el !== cardEl && root.contains(el));
        if (hitCard) {
          const r = hitCard.getBoundingClientRect();
          const parentStyle = hitCard.parentElement ? getComputedStyle(hitCard.parentElement) : null;
          const isSingleCol = parentStyle && parentStyle.display === 'grid' && parentStyle.gridTemplateColumns.split(' ').length === 1;
          if (isSingleCol) {
            dropPos = (ev.clientY - r.top) < (r.height / 2) ? 'before' : 'after';
            showGuide(r.left + 8, dropPos === 'before' ? r.top - 4 : r.bottom + 2, Math.max(40, r.width - 16), false, dropPos === 'before' ? 'Arriba' : 'Abajo');
          } else {
            dropPos = (ev.clientX - r.left) < (r.width / 2) ? 'before' : 'after';
            showGuide(dropPos === 'before' ? r.left - 5 : r.right + 2, r.top + 6, Math.max(40, r.height - 12), true, dropPos === 'before' ? 'Al lado (izq.)' : 'Al lado (der.)');
          }
          dropTargetCard = hitCard;
          return;
        }
        const hitSec = stack.find((el) => el.classList && (el.classList.contains('hb-sec-block') || el.classList.contains('hb-empty-section')) && !el.classList.contains('card') && root.contains(el));
        if (hitSec) {
          hitSec.classList.add('hb-sec-drag-over');
          const sr = hitSec.getBoundingClientRect();
          showGuide(sr.left + 14, sr.top + 46, Math.max(60, sr.width - 28), false, 'Mover a sección');
          dropTargetSec = hitSec;
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        stopAutoScroll();
        if (ghost) ghost.remove();
        if (guide) guide.remove();
        cardEl.classList.remove('hb-dragging');
        clearMarks();
        if (started) {
          if (dropTargetCard && dropTargetCard.parentElement) {
            const dstParent = dropTargetCard.parentElement;
            dstParent.insertBefore(cardEl, dropPos === 'before' ? dropTargetCard : dropTargetCard.nextSibling);
            dstParent.querySelector('.hb-empty-hint')?.remove();
            dstParent.classList.remove('hb-empty-section');
          } else if (dropTargetSec) {
            dropTargetSec.querySelector('.hb-empty-hint')?.remove();
            dropTargetSec.appendChild(cardEl);
            dropTargetSec.classList.remove('hb-empty-section');
          }
          state.draggingCardKey = null;
          captureLayoutOrder(tabKey);
          applyInPlaceOverrides(tabKey);
          window.dispatchEvent(new Event('resize'));
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };
    cardEl.onpointerdown = startDragFrom;
  }

  function getNativeSecKey(secEl, sIdx) {
    if (secEl.dataset.hbSecKey) return secEl.dataset.hbSecKey;
    const attr = secEl.getAttribute('data-sec') || secEl.getAttribute('data-psec') || secEl.id;
    if (attr) return `sec_${attr}`;
    const firstCard = secEl.classList.contains('card') ? secEl : secEl.querySelector('.card, .kpi2');
    if (firstCard) {
      const ck = firstCard.dataset.hbKey || getNativeCardKey(firstCard, sIdx);
      return `sec_${ck}`;
    }
    return `sec_idx_${sIdx}`;
  }

  function captureLayoutOrder(tabKey) {
    const root = getNativeRoot(tabKey);
    if (!root) return;
    const scopeKey = getScopeKey(tabKey);
    const ov = state.nativeOverrides[scopeKey] || state.nativeOverrides[tabKey] || (state.nativeOverrides[scopeKey] = { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} });
    const isSec = (el) => el.classList.contains('hb-empty-section') || el.querySelector('.card, .kpi2') || el.classList.contains('card');
    const secs = Array.from(root.children).filter(isSec);
    secs.forEach((s, i) => { s.dataset.hbSecKey = getNativeSecKey(s, i); });
    ov.secOrder = secs.map((s) => s.dataset.hbSecKey);
    const cards = Array.from(root.querySelectorAll('.card, .kpi2'));
    ov.cardOrder = cards.map((c, i) => {
      const k = c.dataset.hbKey || getNativeCardKey(c, i);
      c.dataset.hbKey = k;
      const parentSec = secs.find((s) => s === c || s.contains(c));
      return { key: k, sec: parentSec ? parentSec.dataset.hbSecKey : '' };
    });
  }

  let isApplyingOverrides = false;
  let tabObserver = null;
  let tabObsTimer = 0;

  function ensureTabObserver(tabKey) {
    const root = getNativeRoot(tabKey);
    if (!root || typeof MutationObserver === 'undefined') return;
    if (root._hbObserved) return;
    root._hbObserved = true;
    const obs = new MutationObserver(() => {
      if (isApplyingOverrides || state.draggingCardKey || !state.nativeTab) return;
      clearTimeout(tabObsTimer);
      tabObsTimer = setTimeout(() => {
        if (!isApplyingOverrides && !state.draggingCardKey && state.nativeTab) {
          applyInPlaceOverrides(state.nativeTab);
        }
      }, 60);
    });
    obs.observe(root, { childList: true });
    tabObserver = obs;
  }

  function applyInPlaceOverrides(tabKey) {
    if (isApplyingOverrides) return;
    isApplyingOverrides = true;
    const root = getNativeRoot(tabKey);
    if (tabObserver) {
      try { tabObserver.disconnect(); } catch (_) {}
    }
    try {
      applyInPlaceOverridesInner(tabKey);
    } finally {
      if (tabObserver && root) {
        try {
          tabObserver.takeRecords();
          tabObserver.observe(root, { childList: true });
        } catch (_) {}
      }
      isApplyingOverrides = false;
    }
  }

  function applyInPlaceOverridesInner(tabKey) {
    cleanupStrayEditorNodes();
    const root = getNativeRoot(tabKey);
    if (!root) return;
    ensureTabObserver(tabKey);
    const scopeKey = getScopeKey(tabKey);
    const editing = !!(isAdmin() && state.editorMode && state.nativeTab === tabKey);
    root.classList.toggle('hb-editor-grid-bg', editing);

    const page = state.pages.find(p => p.base_section_key === scopeKey) || state.pages.find(p => p.base_section_key === tabKey);
    const ov = (page && page.layout_json && !Array.isArray(page.layout_json))
      ? page.layout_json
      : (state.nativeOverrides[scopeKey] || state.nativeOverrides[tabKey] || { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} });
    ov.widths = ov.widths || {};
    ov.heights = ov.heights || {};
    state.nativeOverrides[scopeKey] = ov;
    state.nativeOverrides[tabKey] = ov;

    // Limpiar controles previos
    root.querySelectorAll('.hb-inplace-bar, .hb-resize-e, .hb-resize-se, .hb-sec-bar, .hb-sec-inserter').forEach(el => el.remove());
    root.querySelectorAll('.hb-sec-block').forEach(el => el.classList.remove('hb-sec-block', 'is-single-card', 'hb-sec-drag-over'));
    root.querySelectorAll('.hb-inplace-target').forEach(el => {
      el.classList.remove('hb-inplace-target', 'hb-inplace-hidden', 'hb-move-source', 'hb-move-dest', 'hb-dragging', 'hb-drop-indicator', 'hb-drop-before', 'hb-drop-after');
      el.removeAttribute('draggable');
    });
    root.querySelectorAll('.hb-empty-section').forEach(el => el.classList.remove('hb-move-dest', 'hb-sec-drag-over'));
    root.querySelectorAll('.hb-flex-row').forEach(el => el.classList.remove('hb-flex-row'));

    const isSectionEl = (el) => el.classList.contains('hb-empty-section') || el.querySelector('.card, .kpi2') || el.classList.contains('card');
    // Etiquetar secciones y tarjetas, y restaurar orden guardado (secOrder + cardOrder)
    const rawSecs = Array.from(root.children).filter(isSectionEl);
    rawSecs.forEach((s, i) => { s.dataset.hbSecKey = getNativeSecKey(s, i); });
    Array.from(root.querySelectorAll('.card, .kpi2')).forEach((c, i) => { c.dataset.hbKey = c.dataset.hbKey || getNativeCardKey(c, i); });
    if (Array.isArray(ov.secOrder) && ov.secOrder.length) {
      const secByKey = new Map(rawSecs.map((s) => [s.dataset.hbSecKey, s]));
      ov.secOrder.forEach((sk) => {
        const el = secByKey.get(sk);
        if (el) root.appendChild(el);
      });
    }
    if (Array.isArray(ov.cardOrder) && ov.cardOrder.length) {
      const cardByKey = new Map(Array.from(root.querySelectorAll('.card, .kpi2')).map((c) => [c.dataset.hbKey, c]));
      const secByKey = new Map(Array.from(root.children).filter(isSectionEl).map((s) => [s.dataset.hbSecKey, s]));
      ov.cardOrder.forEach((item) => {
        const cEl = cardByKey.get(item.key);
        const sEl = item.sec ? secByKey.get(item.sec) : null;
        if (cEl && sEl && !sEl.classList.contains('card') && sEl !== cEl) {
          sEl.appendChild(cEl);
        }
      });
    }
    const makeInserter = (beforeNode) => {
      const div = document.createElement('div');
      div.className = 'hb-sec-inserter';
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `${HB_ICON.plus}<span>Añadir sección</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        window.DashboardBuilder.addEmptySection(beforeNode || null);
      });
      div.appendChild(b);
      return div;
    };

    // Contenedores de sección tipo WordPress Grid + inserters contextuales en cada espacio
    if (editing) {
      const secs = Array.from(root.children).filter(isSectionEl);
      if (secs.length) {
        root.insertBefore(makeInserter(secs[0]), secs[0]);
      } else {
        root.appendChild(makeInserter(null));
      }
      secs.forEach((secEl, sIdx) => {
        const isEmptySec = secEl.classList.contains('hb-empty-section');
        const cnt = secEl.classList.contains('card') ? 1 : secEl.querySelectorAll('.card, .kpi2').length;
        secEl.classList.add('hb-sec-block');
        if (secEl.classList.contains('card')) secEl.classList.add('is-single-card');
        secEl.dataset.hbSecId = secEl.dataset.hbSecId || `sec_${Math.random().toString(36).slice(2, 7)}`;

        const sbar = document.createElement('div');
        sbar.className = 'hb-sec-bar';
        sbar.innerHTML = `
          <span class="hb-sec-label">${HB_ICON.layout}<span>${isEmptySec ? 'Sección vacía' : `Sección ${sIdx + 1}`}</span><span class="hb-sec-count">· ${cnt} ${cnt === 1 ? 'bloque' : 'bloques'}</span></span>
          <span class="hb-sec-actions">
            ${cnt > 0 ? `<button type="button" title="Ajustar ancho al 100% en partes iguales" onclick="event.stopPropagation();DashboardBuilder.equalizeSectionWidth(this.closest('.hb-sec-block'))">${HB_ICON.columns}</button>` : ''}
            <button type="button" title="Subir sección" ${sIdx === 0 ? 'disabled' : ''} onclick="event.stopPropagation();DashboardBuilder.moveSection(this.closest('.hb-sec-block'), -1)">${HB_ICON.up}</button>
            <button type="button" title="Bajar sección" ${sIdx === secs.length - 1 ? 'disabled' : ''} onclick="event.stopPropagation();DashboardBuilder.moveSection(this.closest('.hb-sec-block'), 1)">${HB_ICON.down}</button>
            ${cnt === 0 ? `<button type="button" title="Eliminar sección vacía" onclick="event.stopPropagation();DashboardBuilder.removeEmptySection(this.closest('.hb-sec-block'))">${HB_ICON.trash}</button>` : ''}
          </span>`;
        secEl.insertBefore(sbar, secEl.firstChild);

        // Drop zone de sección (para soltar en sección vacía o al final de cualquier sección)
        secEl.ondragover = (e) => {
          if (!state.draggingCardKey || secEl.classList.contains('card')) return;
          e.preventDefault();
          secEl.classList.add('hb-sec-drag-over');
        };
        secEl.ondragleave = (e) => {
          if (!secEl.contains(e.relatedTarget)) secEl.classList.remove('hb-sec-drag-over');
        };
        secEl.ondrop = (e) => {
          if (!state.draggingCardKey || secEl.classList.contains('card')) return;
          if (e.target.closest('.hb-inplace-target')) return;
          e.preventDefault();
          e.stopPropagation();
          secEl.classList.remove('hb-sec-drag-over');
          const srcEl = root.querySelector(`[data-hb-key="${state.draggingCardKey}"]`);
          if (srcEl) {
            secEl.querySelector('.hb-empty-hint')?.remove();
            secEl.appendChild(srcEl);
            secEl.classList.remove('hb-empty-section');
          }
          state.draggingCardKey = null;
          applyInPlaceOverrides(tabKey);
          window.dispatchEvent(new Event('resize'));
        };

        // Inserter después de cada sección
        root.insertBefore(makeInserter(secs[sIdx + 1] || null), secEl.nextSibling);
      });
    }

    const cards = Array.from(root.querySelectorAll('.card, .kpi2'));
    cards.forEach((cardEl, idx) => {
      const key = getNativeCardKey(cardEl, idx);
      cardEl.dataset.hbKey = key;
      if (!cardEl.dataset.hbOrigW && !cardEl.hasAttribute('data-hb-w')) {
        const pw = cardEl.parentElement?.getBoundingClientRect().width || 0;
        const cw = cardEl.getBoundingClientRect().width || 0;
        if (pw > 0 && cw > 0) cardEl.dataset.hbOrigW = String(Math.round(((cw / pw) * 100) / 5) * 5);
      }
      const limits = getCardSizeLimits(cardEl);

      // Aplicar título personalizado
      const titleEl = cardEl.querySelector('.card-h h3, h3, .l');
      if (titleEl && ov.titles && ov.titles[key]) {
        if (!titleEl.dataset.origTitle) titleEl.dataset.origTitle = titleEl.textContent;
        titleEl.textContent = ov.titles[key];
      }

      // Aplicar ancho responsive personalizado (% limitado según tipo de gráfico)
      let pct = ov.widths[key];
      if (pct == null && ov.spans && ov.spans[key] === 'full') pct = 100;
      if (pct != null) {
        const secEl = cardEl.closest('[data-hb-sec-key]');
        const isEq = !!(secEl && ov.equalizedSecs && ov.equalizedSecs[secEl.dataset.hbSecKey]);
        pct = isEq ? Math.max(20, Math.min(100, Number(pct))) : Math.max(limits.minW, Math.min(limits.maxW, Number(pct)));
        cardEl.setAttribute('data-hb-w', String(pct));
        cardEl.style.setProperty('--hb-w', `${pct}%`);
        cardEl.style.gridColumn = '';
        if (cardEl.parentElement) cardEl.parentElement.classList.add('hb-flex-row');
      } else {
        cardEl.removeAttribute('data-hb-w');
        cardEl.style.removeProperty('--hb-w');
        cardEl.style.gridColumn = '';
      }

      // Aplicar alto personalizado
      if (ov.heights[key]) {
        const h = Number(ov.heights[key]);
        cardEl.style.minHeight = `${h}px`;
        const ch = cardEl.querySelector('.chart');
        if (ch) ch.style.height = `${Math.max(160, h - 76)}px`;
      } else {
        cardEl.style.minHeight = '';
      }

      const isHidden = Array.isArray(ov.hidden) && ov.hidden.includes(key);
      if (isHidden && !(isAdmin() && state.editorMode)) {
        cardEl.style.display = 'none';
      } else {
        cardEl.style.display = '';
      }

      if (editing) {
        cardEl.classList.add('hb-inplace-target');
        if (isHidden) cardEl.classList.add('hb-inplace-hidden');
        const isMovingSource = state.movingCardKey === key;
        if (isMovingSource) cardEl.classList.add('hb-move-source');
        else if (state.movingCardKey) {
          cardEl.classList.add('hb-move-dest');
          cardEl.onclick = (e) => {
            if (!state.movingCardKey || e.target.closest('.hb-inplace-bar')) return;
            e.preventDefault();
            e.stopPropagation();
            window.DashboardBuilder.placeMovingCardAt(key);
          };
        } else {
          cardEl.onclick = null;
        }

        const hasCustomSize = ov.widths[key] != null || ov.heights[key] != null || (ov.spans && ov.spans[key] === 'full');
        const ctrl = document.createElement('div');
        ctrl.className = 'hb-inplace-bar';
        ctrl.innerHTML = `
          <span class="hb-drag-handle" title="Arrastra para mover de posición (desliza hasta arriba o abajo)" style="display:inline-flex;align-items:center;padding:0 3px;color:var(--muted);">${HB_ICON.grip}</span>
          <button type="button" title="Cambiar título" onclick="event.stopPropagation();DashboardBuilder.editNativeCardTitle('${esc(key)}')">${HB_ICON.edit}</button>
          <button type="button" class="${isMovingSource ? 'on' : ''}" title="${isMovingSource ? 'Cancelar movimiento' : 'Seleccionar con clic para mover'}" onclick="event.stopPropagation();DashboardBuilder.selectCardToMove('${esc(key)}')">${HB_ICON.move}</button>
          ${hasCustomSize ? `<button type="button" title="Restablecer tamaño inicial" onclick="event.stopPropagation();DashboardBuilder.resetNativeCardSize('${esc(key)}')">${HB_ICON.undo}</button>` : ''}
          <button type="button" title="${isHidden ? 'Mostrar' : 'Ocultar'}" onclick="event.stopPropagation();DashboardBuilder.toggleNativeCardHidden('${esc(key)}')">${isHidden ? HB_ICON.eye : HB_ICON.eyeOff}</button>`;
        cardEl.style.position = 'relative';
        cardEl.appendChild(ctrl);
        bindCardPointerDrag(cardEl, key, tabKey, root);

        const edgeE = document.createElement('div');
        edgeE.className = 'hb-resize-e';
        edgeE.title = `Arrastra para ajustar ancho (${limits.minW}%–${limits.maxW}%)`;
        cardEl.appendChild(edgeE);
        bindCardResize(edgeE, cardEl, key, tabKey, 'e');

        const cornerSE = document.createElement('div');
        cornerSE.className = 'hb-resize-se';
        cornerSE.title = `Arrastra para ajustar ancho (${limits.minW}%–${limits.maxW}%) y alto`;
        cornerSE.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 6 6 14M14 11l-3 3"/></svg>';
        cardEl.appendChild(cornerSE);
        bindCardResize(cornerSE, cardEl, key, tabKey, 'se');
      } else {
        cardEl.onclick = null;
      }
    });

    // Permitir clic en secciones vacías cuando hay una tarjeta seleccionada para mover
    if (editing && state.movingCardKey) {
      root.querySelectorAll('.hb-empty-section').forEach((secEl) => {
        secEl.classList.add('hb-move-dest');
        secEl.onclick = (e) => {
          if (!state.movingCardKey) return;
          e.preventDefault();
          e.stopPropagation();
          window.DashboardBuilder.placeMovingCardInSection(secEl);
        };
      });
    } else {
      root.querySelectorAll('.hb-empty-section').forEach((secEl) => { secEl.onclick = null; });
    }
  }

  // ==================== CUSTOM GRIDSTACK CANVAS (NEW PAGES) ====================
  function renderWidgetContent(item, container) {
    const cfg = item.config_json || item.config || {};
    const { from, to } = getDateRange(state.preset);
    const scopeLeads = getScopeFilter(state.activePage);

    if (item.widget_kind === 'kpi') {
      const M = window.TeamSalesModel;
      if (cfg.source === 'marketing' && window.MarketingModel && typeof window.MarketingModel.view === 'function') {
        const mv = window.MarketingModel.view({ from, to });
        const val = mv?.kpis?.[cfg.metric]?.v ?? 0;
        container.innerHTML = `<div class="hb-kpi"><div class="hb-kpi-val">${formatMetric(cfg.metric, val)}</div><div class="hb-kpi-sub">${from} → ${to}</div></div>`;
        return;
      }
      if (M) {
        const vm = M.view('grupo', { from, to, days: new Set(), weekdays: new Set(), cuentas: new Set(), leads: scopeLeads });
        const val = vm?.kpis?.[cfg.metric]?.v ?? vm?.total?.[cfg.metric] ?? 0;
        container.innerHTML = `<div class="hb-kpi"><div class="hb-kpi-val">${formatMetric(cfg.metric, val)}</div><div class="hb-kpi-sub">${from} → ${to}</div></div>`;
        return;
      }
      container.innerHTML = '<div class="hb-empty">Sin datos</div>';
      return;
    }

    if (item.widget_kind === 'table' && cfg.chartType === 'topLeaders' && window.TeamSalesModel) {
      const M = window.TeamSalesModel;
      const vm = M.view('grupo', { from, to, days: new Set(), weekdays: new Set(), cuentas: new Set(), leads: scopeLeads });
      const rows = (M.LEADERS || []).filter(l => vm.byLeader && vm.byLeader[l.id])
        .map(l => ({ name: l.short || l.name, ...vm.byLeader[l.id] }))
        .sort((a, b) => b.ventas - a.ventas);
      container.innerHTML = rows.length
        ? `<div class="hb-tbl-wrap"><table class="hb-tbl"><thead><tr><th>Líder</th><th>Ventas</th><th>Llamadas</th><th>% Conv.</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td><b>${Math.round(r.ventas)}</b></td><td>${Math.round(r.answered)}</td><td>${r.conv.toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="hb-empty">Sin datos en el período</div>';
      return;
    }

    const chartEl = document.createElement('div');
    chartEl.style.width = '100%';
    chartEl.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(chartEl);

    if (!window.echarts || !window.TeamSalesModel) {
      container.innerHTML = '<div class="hb-empty">Cargando motor gráfico…</div>';
      return;
    }
    const ch = echarts.init(chartEl);
    state.charts.set(item.id, ch);
    const M = window.TeamSalesModel;
    const vm = M.view('grupo', { from, to, days: new Set(), weekdays: new Set(), cuentas: new Set(), leads: scopeLeads });

    if (cfg.chartType === 'donut') {
      const data = (M.LEADERS || []).filter(l => vm.byLeader?.[l.id]?.[cfg.metric] > 0)
        .map(l => ({ name: l.short || l.name, value: Math.round(vm.byLeader[l.id][cfg.metric]) }));
      ch.setOption({
        color: ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4'],
        tooltip: { trigger: 'item' },
        legend: { bottom: 0, textStyle: { fontSize: 11, color: '#64748b' } },
        series: [{
          type: 'pie', radius: ['48%', '74%'], center: ['50%', '43%'],
          itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
          data, label: { show: false }
        }]
      });
    } else if (cfg.chartType === 'combo') {
      const d = vm.daily || { dates: [] };
      ch.setOption({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc', fontSize: 12 } },
        legend: { top: 0, textStyle: { fontSize: 11, color: '#64748b' } },
        grid: { left: 44, right: 44, top: 32, bottom: 26 },
        xAxis: { type: 'category', data: d.dates || [], axisLine: { lineStyle: { color: '#cbd5e1' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
        yAxis: [
          { type: 'value', axisLabel: { color: '#64748b', fontSize: 11 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.2)', type: 'dashed' } } },
          { type: 'value', axisLabel: { color: '#64748b', fontSize: 11 }, splitLine: { show: false } }
        ],
        series: [
          { name: cfg.metric || 'Answered', type: 'bar', barMaxWidth: 22, data: d[cfg.metric] || [], itemStyle: { color: '#3b82f6', borderRadius: [5, 5, 0, 0] } },
          { name: cfg.metric2 || 'Ventas', type: 'line', yAxisIndex: 1, smooth: 0.35, symbol: 'circle', symbolSize: 6, data: d[cfg.metric2] || [], lineStyle: { width: 2.5, color: '#10b981' }, itemStyle: { color: '#10b981' } }
        ]
      });
    } else {
      const d = vm.daily || { dates: [] };
      const seriesType = cfg.chartType === 'bar' ? 'bar' : 'line';
      ch.setOption({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc', fontSize: 12 } },
        grid: { left: 44, right: 18, top: 20, bottom: 26 },
        xAxis: { type: 'category', boundaryGap: seriesType === 'bar', data: d.dates || [], axisLine: { lineStyle: { color: '#cbd5e1' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
        yAxis: { type: 'value', axisLabel: { color: '#64748b', fontSize: 11 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.2)', type: 'dashed' } } },
        series: [{
          name: item.title,
          type: seriesType,
          smooth: 0.35,
          barMaxWidth: 24,
          areaStyle: cfg.chartType === 'area' ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(37,99,235,0.30)' }, { offset: 1, color: 'rgba(37,99,235,0.02)' }]) } : undefined,
          data: d[cfg.metric] || [],
          lineStyle: { width: 2.5, color: '#2563eb' },
          itemStyle: { color: '#2563eb', borderRadius: seriesType === 'bar' ? [5, 5, 0, 0] : 0 }
        }]
      });
    }
  }

  async function renderCanvas() {
    const gridEl = document.getElementById('hubBuilderGrid');
    const titleEl = document.getElementById('hbActivePageTitle');
    const scopeBadge = document.getElementById('hbActivePageScope');
    const restoreBtn = document.getElementById('hbRestoreOriginalBtn');
    const toolbar = document.getElementById('hbEditorToolbar');
    if (!gridEl || !state.activePage) return;

    state.charts.forEach(ch => { try { ch.dispose(); } catch (_) {} });
    state.charts.clear();
    if (state.grid) {
      try { state.grid.destroy(false); } catch (_) {}
      state.grid = null;
    }
    gridEl.innerHTML = '';

    if (titleEl) titleEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px;"><span style="display:inline-flex;width:18px;height:18px;color:var(--accent);">${HB_ICON.layout}</span>${esc(state.activePage.title)}</span>`;
    if (scopeBadge) {
      const visMap = { private: 'Personal', roles: 'Por rol', users: 'Por usuario', public: 'Público' };
      const scMap = { user_group: 'Alcance: Grupo del usuario', global: 'Alcance: Global' };
      scopeBadge.textContent = `${visMap[state.activePage.visibility] || 'Personal'} · ${scMap[state.activePage.data_scope] || 'Grupo'}`;
    }
    if (restoreBtn) restoreBtn.style.display = 'none';
    if (toolbar) toolbar.style.display = isAdmin() && state.editorMode ? 'flex' : 'none';

    await ensureModelsLoaded('teamSales');

    const layout = Array.isArray(state.activePage.layout_json) ? state.activePage.layout_json : [];
    if (window.GridStack) {
      state.grid = GridStack.init({
        column: 12,
        cellHeight: 74,
        margin: 8,
        float: false,
        disableDrag: !(isAdmin() && state.editorMode),
        disableResize: !(isAdmin() && state.editorMode),
        animate: true
      }, gridEl);

      state.grid.on('resizestop', (_ev, el) => {
        const wid = el?.getAttribute('gs-id');
        const ch = wid ? state.charts.get(wid) : null;
        if (ch) setTimeout(() => ch.resize(), 40);
      });
    }

    layout.forEach((it) => {
      const wid = it.id || `w_${Math.random().toString(36).slice(2, 8)}`;
      it.id = wid;
      const gLim = getGridWidgetLimits(it);
      const wInit = Math.max(gLim.minW, Math.min(gLim.maxW, Number(it.w ?? 6)));
      const box = document.createElement('div');
      box.className = 'grid-stack-item';
      box.setAttribute('gs-id', wid);
      box.setAttribute('gs-x', it.x ?? 0);
      box.setAttribute('gs-y', it.y ?? 0);
      box.setAttribute('gs-w', wInit);
      box.setAttribute('gs-h', it.h ?? 4);
      box.setAttribute('gs-min-w', gLim.minW);
      box.setAttribute('gs-max-w', gLim.maxW);

      const editBtn = isAdmin() && state.editorMode
        ? `<button type="button" class="hb-w-edit" title="Cambiar título" onclick="DashboardBuilder.renameWidget('${wid}')" style="border:1px solid var(--hair);background:transparent;color:var(--ink-2);cursor:pointer;width:24px;height:24px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;padding:0;"><span style="width:12px;height:12px;display:inline-flex;">${HB_ICON.edit}</span></button>`
        : '';
      const removeBtn = isAdmin() && state.editorMode
        ? `<button type="button" class="hb-w-del" title="Quitar widget" onclick="DashboardBuilder.removeWidget('${wid}')" style="border:1px solid var(--hair);background:transparent;color:var(--ink-2);cursor:pointer;width:24px;height:24px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;padding:0;"><span style="width:12px;height:12px;display:inline-flex;">${HB_ICON.close}</span></button>`
        : '';
      box.innerHTML = `
        <div class="grid-stack-item-content hb-widget-card">
          <div class="hb-w-head">
            <span class="hb-w-title" id="hbTitle_${wid}">${esc(it.title || 'Widget')}</span>
            <span style="display:inline-flex;align-items:center;gap:2px;">${editBtn}${removeBtn}</span>
          </div>
          <div class="hb-w-body" id="hbBody_${wid}"></div>
        </div>`;

      if (state.grid) state.grid.addWidget(box);
      else gridEl.appendChild(box);

      const bodyEl = document.getElementById(`hbBody_${wid}`);
      if (bodyEl) renderWidgetContent(it, bodyEl);
    });
  }

  function renderTabs() {
    const tabsEl = document.getElementById('mktNavTabs');
    const subEl = document.getElementById('navMktSubList');
    if (!tabsEl) return;
    tabsEl.querySelectorAll('.mkt-nav-tab[data-builder-page]').forEach(el => el.remove());
    if (subEl) subEl.querySelectorAll('.nav-sub-item[data-builder-page]').forEach(el => el.remove());

    state.pages.forEach(p => {
      if (p.base_section_key) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mkt-nav-tab';
      btn.setAttribute('data-tab', `custom_${p.id}`);
      btn.setAttribute('data-builder-page', String(p.id));
      btn.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.layout}</span>${esc(p.title)}</span>`;
      btn.onclick = () => window.switchMktViewTab(`custom_${p.id}`);
      tabsEl.appendChild(btn);

      if (subEl) {
        const sBtn = document.createElement('button');
        sBtn.type = 'button';
        sBtn.className = 'nav-sub-item';
        sBtn.setAttribute('data-subtab', `custom_${p.id}`);
        sBtn.setAttribute('data-builder-page', String(p.id));
        sBtn.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;"><span style="display:inline-flex;width:14px;height:14px;">${HB_ICON.layout}</span>${esc(p.title)}</span>`;
        sBtn.onclick = () => window.navigateToMktSubTab(`custom_${p.id}`);
        subEl.appendChild(sBtn);
      }
    });
    if (typeof window.updateMktNavResponsive === 'function') window.updateMktNavResponsive();
  }

  let initPromise = null;
  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      state.initialized = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.movingCardKey && state.nativeTab) {
          state.movingCardKey = null;
          ensureInPlaceBanner(true);
          applyInPlaceOverrides(state.nativeTab);
        }
      });
      const edBtn = document.getElementById('btnHubEditorMode');
      if (edBtn) edBtn.style.display = isAdmin() ? 'inline-flex' : 'none';
      try {
        const [pRes, cRes] = await Promise.all([
          apiCall('GET', '/api/dashboard-builder/pages'),
          apiCall('GET', '/api/dashboard-builder/catalog')
        ]);
        state.pages = (pRes && pRes.pages) || [];
        state.catalog = (cRes && cRes.widgets) || [];
        renderTabs();
      } catch (_) {}
    })();
    return initPromise;
  }

  window.DashboardBuilder = {
    init,
    isCustomTab: (tabKey) => String(tabKey || '').startsWith('custom_'),
    applyInPlaceForTab: async (tabKey) => {
      cleanupStrayEditorNodes();
      state.nativeTab = tabKey;
      state.movingCardKey = null;
      state.draggingCardKey = null;
      await init();
      requestAnimationFrame(() => applyInPlaceOverrides(tabKey));
    },
    openPageByTabKey: async (tabKey) => {
      await init();
      ensureInPlaceBanner(false);
      const id = Number(String(tabKey).replace('custom_', ''));
      const page = state.pages.find(p => Number(p.id) === id);
      if (!page) return false;
      state.activePage = page;
      state.nativeTab = null;
      const bc = document.getElementById('mktBuilderContainer');
      if (bc) bc.style.display = 'block';
      await renderCanvas();
      return true;
    },
    toggleEditorMode: async () => {
      if (!isAdmin()) return;
      await init();
      const activeTab = document.querySelector('#mktNavTabs .mkt-nav-tab.active')?.getAttribute('data-tab') || 'marketing';
      state.editorMode = !state.editorMode;
      state.movingCardKey = null;
      state.draggingCardKey = null;
      stopAutoScroll();

      if (String(activeTab).startsWith('custom_')) {
        ensureInPlaceBanner(false);
        await window.DashboardBuilder.openPageByTabKey(activeTab);
        return;
      }

      // Modo Editor IN-PLACE sobre el dashboard real (#tabContent)
      state.nativeTab = activeTab;
      const scopeKey = getScopeKey(activeTab);
      if (state.editorMode) {
        state.savedSnapshot = JSON.parse(JSON.stringify(state.nativeOverrides[scopeKey] || { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} }));
        ensureInPlaceBanner(true);
        applyInPlaceOverrides(activeTab);
      } else {
        // Cancelar y salir: revertir cambios no guardados y re-renderizar vista limpia
        if (state.savedSnapshot) {
          state.nativeOverrides[scopeKey] = state.savedSnapshot;
          state.nativeOverrides[activeTab] = state.savedSnapshot;
          state.savedSnapshot = null;
        }
        cleanupStrayEditorNodes();
        ensureInPlaceBanner(false);
        applyInPlaceOverrides(activeTab);
        if (typeof window.switchMktViewTab === 'function') {
          window.switchMktViewTab(activeTab);
        }
      }
    },
    editNativeCardTitle: (key) => {
      const tab = state.nativeTab;
      if (!tab) return;
      const root = getNativeRoot(tab);
      const cardEl = root?.querySelector(`[data-hb-key="${key}"]`);
      const titleEl = cardEl?.querySelector('.card-h h3, h3, .l');
      const cur = titleEl ? titleEl.textContent.trim() : '';
      const next = prompt('Nuevo título para este bloque:', cur);
      if (next === null || !next.trim()) return;
      state.nativeOverrides[tab] = state.nativeOverrides[tab] || { titles: {}, hidden: [], spans: {} };
      state.nativeOverrides[tab].titles[key] = next.trim();
      applyInPlaceOverrides(tab);
    },
    toggleNativeCardSpan: (key) => {
      const tab = state.nativeTab;
      if (!tab) return;
      state.nativeOverrides[tab] = state.nativeOverrides[tab] || { titles: {}, hidden: [], spans: {}, widths: {} };
      const cur = state.nativeOverrides[tab].spans[key];
      state.nativeOverrides[tab].spans[key] = cur === 'full' ? '' : 'full';
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    stepNativeCardWidth: (key, delta) => {
      const tab = state.nativeTab;
      if (!tab) return;
      const root = getNativeRoot(tab);
      const cardEl = root?.querySelector(`[data-hb-key="${key}"]`);
      const limits = getCardSizeLimits(cardEl);
      state.nativeOverrides[tab] = state.nativeOverrides[tab] || { titles: {}, hidden: [], spans: {}, widths: {} };
      const widths = state.nativeOverrides[tab].widths || (state.nativeOverrides[tab].widths = {});
      const cur = widths[key] != null ? Number(widths[key]) : (state.nativeOverrides[tab].spans?.[key] === 'full' ? 100 : limits.defaultW);
      const next = Math.max(limits.minW, Math.min(limits.maxW, cur + delta));
      widths[key] = next;
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    resetNativeCardSize: (key) => {
      const tab = state.nativeTab;
      if (!tab) return;
      const scopeKey = getScopeKey(tab);
      const ov = state.nativeOverrides[scopeKey] || state.nativeOverrides[tab];
      if (ov) {
        if (ov.widths) delete ov.widths[key];
        if (ov.heights) delete ov.heights[key];
        if (ov.spans) delete ov.spans[key];
      }
      const root = getNativeRoot(tab);
      const cardEl = root?.querySelector(`[data-hb-key="${key}"]`);
      if (cardEl) {
        cardEl.style.minHeight = '';
        const ch = cardEl.querySelector('.chart');
        if (ch) ch.style.height = '';
      }
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    toggleNativeCardHidden: (key) => {
      const tab = state.nativeTab;
      if (!tab) return;
      state.nativeOverrides[tab] = state.nativeOverrides[tab] || { titles: {}, hidden: [], spans: {} };
      const arr = state.nativeOverrides[tab].hidden || (state.nativeOverrides[tab].hidden = []);
      const idx = arr.indexOf(key);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(key);
      applyInPlaceOverrides(tab);
    },
    selectCardToMove: (key) => {
      const tab = state.nativeTab;
      if (!tab) return;
      state.movingCardKey = (state.movingCardKey === key ? null : key);
      ensureInPlaceBanner(true);
      applyInPlaceOverrides(tab);
    },
    placeMovingCardAt: (targetKey) => {
      const tab = state.nativeTab;
      const srcKey = state.movingCardKey;
      if (!tab || !srcKey || srcKey === targetKey) { state.movingCardKey = null; return; }
      const root = getNativeRoot(tab);
      const srcEl = root?.querySelector(`[data-hb-key="${srcKey}"]`);
      const dstEl = root?.querySelector(`[data-hb-key="${targetKey}"]`);
      if (srcEl && dstEl && dstEl.parentElement) {
        const p1 = srcEl.parentElement, p2 = dstEl.parentElement;
        if (p1 === p2) {
          const ph = document.createComment('hb-swap');
          p1.insertBefore(ph, srcEl);
          p2.insertBefore(srcEl, dstEl);
          p1.insertBefore(dstEl, ph);
          ph.remove();
        } else {
          p2.insertBefore(srcEl, dstEl);
        }
        p1?.querySelector('.hb-empty-hint')?.remove();
      }
      state.movingCardKey = null;
      ensureInPlaceBanner(true);
      captureLayoutOrder(tab);
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    placeMovingCardInSection: (secEl) => {
      const tab = state.nativeTab;
      const srcKey = state.movingCardKey;
      if (!tab || !srcKey || !secEl) { state.movingCardKey = null; return; }
      const root = getNativeRoot(tab);
      const srcEl = root?.querySelector(`[data-hb-key="${srcKey}"]`);
      if (srcEl) {
        secEl.querySelector('.hb-empty-hint')?.remove();
        secEl.appendChild(srcEl);
        secEl.classList.remove('hb-empty-section');
      }
      state.movingCardKey = null;
      ensureInPlaceBanner(true);
      captureLayoutOrder(tab);
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    addEmptySection: (beforeNode) => {
      const tab = state.nativeTab;
      const root = getNativeRoot(tab);
      if (!tab || !root) return;
      const sec = document.createElement('div');
      sec.className = 'grid hb-empty-section';
      sec.dataset.hbEmpty = '1';
      sec.dataset.hbSecKey = `sec_empty_${Date.now().toString(36)}`;
      sec.innerHTML = '<div class="hb-empty-hint">Sección vacía — arrastra una tarjeta aquí o usa el botón mover</div>';
      if (beforeNode && beforeNode.parentElement === root) {
        root.insertBefore(sec, beforeNode);
      } else {
        root.appendChild(sec);
      }
      captureLayoutOrder(tab);
      applyInPlaceOverrides(tab);
      sec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    removeEmptySection: (secEl) => {
      const tab = state.nativeTab;
      if (secEl && !secEl.querySelector('.card, .kpi2')) secEl.remove();
      captureLayoutOrder(tab);
      applyInPlaceOverrides(tab);
    },
    moveSection: (secEl, dir) => {
      const tab = state.nativeTab;
      const root = getNativeRoot(tab);
      if (!root || !secEl) return;
      const secs = Array.from(root.children).filter((el) => el.classList.contains('hb-sec-block'));
      const idx = secs.indexOf(secEl);
      if (idx < 0) return;
      if (dir < 0 && idx > 0) {
        root.insertBefore(secEl, secs[idx - 1]);
      } else if (dir > 0 && idx < secs.length - 1) {
        root.insertBefore(secEl, secs[idx + 1].nextSibling);
      }
      captureLayoutOrder(tab);
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
    },
    equalizeSectionWidth: (secEl) => {
      const tab = state.nativeTab;
      if (!tab || !secEl) return;
      const scopeKey = getScopeKey(tab);
      const ov = state.nativeOverrides[scopeKey] || state.nativeOverrides[tab] || (state.nativeOverrides[scopeKey] = { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} });
      ov.widths = ov.widths || {};
      ov.spans = ov.spans || {};
      ov.equalizedSecs = ov.equalizedSecs || {};
      const cards = secEl.classList.contains('card')
        ? [secEl]
        : Array.from(secEl.querySelectorAll('.card, .kpi2')).filter((el) => el.style.display !== 'none');
      if (!cards.length) return;
      const n = cards.length;
      const cols = n <= 4 ? n : (n === 6 ? 3 : 4);
      const eqW = +(100 / cols).toFixed(2);
      if (secEl.dataset.hbSecKey) ov.equalizedSecs[secEl.dataset.hbSecKey] = true;
      cards.forEach((cEl, idx) => {
        const k = cEl.dataset.hbKey || getNativeCardKey(cEl, idx);
        ov.widths[k] = eqW;
        delete ov.spans[k];
      });
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
      showToast(`Sección ajustada al 100% (${cols} por fila · ${eqW}% c/u)`, 'info');
    },
    saveNativeOverrides: async () => {
      const tab = state.nativeTab;
      if (!tab) return;
      // Al guardar, eliminar cualquier sección vacía que no tenga tarjetas dentro
      const root = getNativeRoot(tab);
      if (root) {
        root.querySelectorAll('.hb-empty-section').forEach((sec) => {
          if (!sec.querySelector('.card, .kpi2')) sec.remove();
        });
      }
      captureLayoutOrder(tab);
      state.movingCardKey = null;
      const scopeKey = getScopeKey(tab);
      const ov = state.nativeOverrides[scopeKey] || state.nativeOverrides[tab] || { titles: {}, hidden: [], spans: {}, widths: {}, heights: {} };
      let existing = state.pages.find(p => p.base_section_key === scopeKey) || state.pages.find(p => p.base_section_key === tab);
      if (existing) {
        const res = await apiCall('PUT', `/api/dashboard-builder/pages/${existing.id}`, { visibility: 'public', layout_json: ov });
        if (res && res.page) {
          const idx = state.pages.findIndex(p => p.id === res.page.id);
          if (idx >= 0) state.pages[idx] = res.page;
        }
      } else {
        const res = await apiCall('POST', '/api/dashboard-builder/pages', {
          title: `Personalización ${scopeKey}`,
          visibility: 'public',
          data_scope: 'user_group',
          base_section_key: scopeKey,
          layout_json: ov
        });
        if (res && res.page) state.pages.push(res.page);
      }
      state.savedSnapshot = JSON.parse(JSON.stringify(ov));
      state.editorMode = false;
      state.movingCardKey = null;
      state.draggingCardKey = null;
      stopAutoScroll();
      ensureInPlaceBanner(false);
      applyInPlaceOverrides(tab);
      window.dispatchEvent(new Event('resize'));
      showToast('Cambios guardados para todos los usuarios', 'success');
    },
    restoreNativeTab: async () => {
      const tab = state.nativeTab;
      if (!tab) return;
      const scopeKey = getScopeKey(tab);
      const existing = state.pages.find(p => p.base_section_key === scopeKey) || state.pages.find(p => p.base_section_key === tab);
      if (existing) {
        await apiCall('DELETE', `/api/dashboard-builder/pages/${existing.id}`);
        state.pages = state.pages.filter(p => p.id !== existing.id);
      }
      delete state.nativeOverrides[scopeKey];
      delete state.nativeOverrides[tab];
      state.savedSnapshot = null;
      state.editorMode = false;
      ensureInPlaceBanner(false);
      showToast('Diseño original restaurado', 'info');
      window.switchMktViewTab(tab);
    },
    setPreset: async (preset) => {
      state.preset = preset;
      document.querySelectorAll('#hbPresetBar button').forEach(b => b.classList.toggle('active', b.dataset.preset === preset));
      await renderCanvas();
    },
    saveCurrentLayout: async () => {
      if (!state.activePage || !state.grid) return;
      const nodes = state.grid.engine.nodes || [];
      const curLayout = Array.isArray(state.activePage.layout_json) ? state.activePage.layout_json : [];
      const nextLayout = nodes.map(n => {
        const orig = curLayout.find(x => x.id === n.id) || {};
        return { ...orig, id: n.id, x: n.x, y: n.y, w: n.w, h: n.h };
      });
      const res = await apiCall('PUT', `/api/dashboard-builder/pages/${state.activePage.id}`, { layout_json: nextLayout });
      if (res && res.page) {
        state.activePage = res.page;
        const idx = state.pages.findIndex(p => p.id === res.page.id);
        if (idx >= 0) state.pages[idx] = res.page;
        showToast('Diseño guardado correctamente', 'success');
      }
    },
    renameWidget: (wid) => {
      if (!state.activePage) return;
      const item = (state.activePage.layout_json || []).find(x => x.id === wid);
      if (!item) return;
      const next = prompt('Nuevo título para este gráfico / KPI:', item.title || '');
      if (next === null) return;
      const clean = next.trim();
      if (!clean) return;
      item.title = clean;
      const el = document.getElementById(`hbTitle_${wid}`);
      if (el) el.textContent = clean;
      showToast('Título actualizado (pulsa Guardar diseño para persistir)', 'info');
    },
    removeWidget: (wid) => {
      if (!state.activePage) return;
      state.activePage.layout_json = (state.activePage.layout_json || []).filter(x => x.id !== wid);
      renderCanvas();
    },
    openNewPageModal: () => {
      document.getElementById('hbPageEditId').value = '';
      document.getElementById('hbPageTitle').value = '';
      document.getElementById('hbPageIcon').value = '';
      document.getElementById('hbPageVisibility').value = 'private';
      document.getElementById('hbPageScope').value = 'user_group';
      document.getElementById('modalBuilderPageConfig').style.display = 'flex';
    },
    openPageConfigModal: () => {
      if (!state.activePage) return;
      document.getElementById('hbPageEditId').value = state.activePage.id;
      document.getElementById('hbPageTitle').value = state.activePage.title || '';
      document.getElementById('hbPageIcon').value = state.activePage.icon || '';
      document.getElementById('hbPageVisibility').value = state.activePage.visibility || 'private';
      document.getElementById('hbPageScope').value = state.activePage.data_scope || 'user_group';
      document.getElementById('modalBuilderPageConfig').style.display = 'flex';
    },
    savePageConfig: async () => {
      const id = document.getElementById('hbPageEditId').value;
      const title = (document.getElementById('hbPageTitle').value || '').trim();
      const icon = (document.getElementById('hbPageIcon').value || '').trim();
      const visibility = document.getElementById('hbPageVisibility').value;
      const data_scope = document.getElementById('hbPageScope').value;
      if (!title) { showToast('Escribe un nombre para la página', 'warning'); return; }
      const roles = Array.from(document.querySelectorAll('.hb-role-chk:checked')).map(c => c.value);
      const users = (document.getElementById('hbPageUsersCsv')?.value || '').split(',').map(x => parseInt(x.trim(), 10)).filter(Boolean);
      if (id) {
        const res = await apiCall('PUT', `/api/dashboard-builder/pages/${id}`, { title, icon, visibility, data_scope, allowed_roles: roles, allowed_users: users });
        if (res && res.page) {
          state.activePage = res.page;
          const idx = state.pages.findIndex(p => p.id === res.page.id);
          if (idx >= 0) state.pages[idx] = res.page;
        }
      } else {
        const res = await apiCall('POST', '/api/dashboard-builder/pages', { title, icon, visibility, data_scope, allowed_roles: roles, allowed_users: users, layout_json: [] });
        if (res && res.page) {
          state.pages.push(res.page);
          state.activePage = res.page;
          state.editorMode = true;
        }
      }
      document.getElementById('modalBuilderPageConfig').style.display = 'none';
      renderTabs();
      await window.switchMktViewTab(`custom_${state.activePage.id}`);
      showToast('Página guardada', 'success');
    },
    openCatalogModal: () => {
      window.DashboardBuilder.renderCatalogModal();
      document.getElementById('modalBuilderCatalog').style.display = 'flex';
    },
    setCatalogGrouping: (mode) => {
      state.catMode = mode === 'type' ? 'type' : 'source';
      state.catFilter = 'all';
      window.DashboardBuilder.renderCatalogModal();
    },
    setCatalogFilter: (cat) => {
      state.catFilter = cat || 'all';
      window.DashboardBuilder.renderCatalogModal();
    },
    renderCatalogModal: () => {
      const pillsEl = document.getElementById('hbCatPills');
      const listEl = document.getElementById('hbCatList');
      const cats = state.catMode === 'type' ? TYPE_CATS : SOURCE_CATS;
      if (pillsEl) {
        pillsEl.innerHTML = cats.map(c => `<button type="button" class="btn btn-sm ${state.catFilter === c.id ? 'btn-primary' : 'btn-ghost'}" onclick="DashboardBuilder.setCatalogFilter('${c.id}')">${esc(c.label)}</button>`).join('');
      }
      document.getElementById('hbCatModeSource')?.classList.toggle('btn-primary', state.catMode === 'source');
      document.getElementById('hbCatModeSource')?.classList.toggle('btn-ghost', state.catMode !== 'source');
      document.getElementById('hbCatModeType')?.classList.toggle('btn-primary', state.catMode === 'type');
      document.getElementById('hbCatModeType')?.classList.toggle('btn-ghost', state.catMode !== 'type');

      const filtered = state.catalog.filter(w => {
        if (state.catFilter === 'all') return true;
        return state.catMode === 'type' ? w.kpi_type_cat === state.catFilter : w.source_cat === state.catFilter;
      });
      if (listEl) {
        listEl.innerHTML = filtered.map(w => `
          <div style="border:1px solid var(--border);border-radius:8px;padding:10px;background:var(--bg-secondary);display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="min-width:0;">
              <div style="font-size:12.5px;font-weight:700;color:var(--text-primary);">${esc(w.title)}</div>
              <div style="font-size:11px;color:var(--text-muted);">${esc(w.widget_kind.toUpperCase())} · Fuente: ${esc(w.source_cat)} · Tipo: ${esc(w.kpi_type_cat)}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="DashboardBuilder.addWidgetFromCatalog(${w.id})">+ Añadir</button>
          </div>`).join('');
      }
    },
    addWidgetFromCatalog: (widgetId) => {
      const w = state.catalog.find(x => Number(x.id) === Number(widgetId));
      if (!w || !state.activePage) return;
      const cfg = w.config_json || {};
      const item = {
        id: `w_${Date.now().toString(36)}`,
        x: 0,
        y: 99,
        w: cfg.defaultW || (w.widget_kind === 'kpi' ? 3 : 6),
        h: cfg.defaultH || (w.widget_kind === 'kpi' ? 2 : 5),
        title: w.title,
        widget_kind: w.widget_kind,
        config_json: cfg
      };
      state.activePage.layout_json = [...(state.activePage.layout_json || []), item];
      document.getElementById('modalBuilderCatalog').style.display = 'none';
      renderCanvas();
      showToast(`"${w.title}" añadido al lienzo`, 'success');
    },
    saveCustomWidgetToCatalog: async () => {
      const title = (document.getElementById('hbNewWTitle').value || '').trim();
      const widget_kind = document.getElementById('hbNewWKind').value;
      const chartType = document.getElementById('hbNewWChart').value;
      const metric = document.getElementById('hbNewWMetric').value;
      const source_cat = document.getElementById('hbNewWSourceCat').value;
      const kpi_type_cat = document.getElementById('hbNewWTypeCat').value;
      if (!title) { showToast('Escribe un nombre para el widget', 'warning'); return; }
      const res = await apiCall('POST', '/api/dashboard-builder/catalog', {
        title, widget_kind, source_cat, kpi_type_cat,
        config_json: { chartType, metric, source: 'teamSales', defaultW: widget_kind === 'kpi' ? 3 : 6, defaultH: widget_kind === 'kpi' ? 2 : 5 }
      });
      if (res && res.widget) {
        state.catalog.unshift(res.widget);
        document.getElementById('hbNewWTitle').value = '';
        window.DashboardBuilder.renderCatalogModal();
        showToast('Guardado en el catálogo reutilizable', 'success');
      }
    }
  };
})();
