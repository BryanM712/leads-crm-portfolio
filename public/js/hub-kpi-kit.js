/**
 * HUB KPI & Chart Standardization Kit (Referencia Visual: Marketing)
 * - Estandariza que ninguna tarjeta KPI (.kpi, .kpi2) tenga descarga de datos.
 * - Estandariza que todo gráfico (.card con .chart / table) tenga descarga CSV/Excel.
 * - Provee componentes reutilizables de Desglose 100%/50%/33%, Donut estilo Marketing
 *   y Comparativa de hasta 2 KPIs para cualquier sección del HUB.
 */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICON = {
    pie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>',
    compare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  };

  /**
   * Estandariza descargas en un contenedor:
   * 1) Quita cualquier botón de descarga dentro de tarjetas resumen (.kpi, .kpi2)
   * 2) Añade botón de descarga (CSV.decorate) a toda tarjeta con gráfico o tabla (.card)
   */
  function decorateCharts(root) {
    const scope = root || document;
    scope.querySelectorAll('.kpi [data-csv], .kpi2 [data-csv], .kpi .csv-card-btn, .kpi2 .csv-card-btn, .kpi .csv-btn, .kpi2 .csv-btn').forEach((el) => el.remove());
    if (window.CSV && typeof window.CSV.decorate === 'function') {
      window.CSV.decorate(scope);
    }
    scope.querySelectorAll('.kpi [data-csv], .kpi2 [data-csv]').forEach((el) => el.remove());
  }

  /**
   * Donut estilo Marketing: padAngle 3, borderRadius 10, total centrado autoescalado, % interno.
   */
  function donut(el, items, center, helpers) {
    if (!el || !window.echarts) return null;
    const h = helpers || {};
    const c = h.colors || { ink: '#0f172a', muted: '#64748b', surface: '#ffffff', tipBg: '#0f172a' };
    const mk = h.mk || ((dom, opt) => { const ch = echarts.init(dom); ch.setOption(opt); return ch; });
    const inkOn = h.inkOn || (() => '#ffffff');
    const valFmt = center.fmt || ((v) => String(v));
    const s = Math.min(el.clientWidth || 240, el.clientHeight || 240);
    const hole = s * 0.50 * 0.86, txtLen = String(center.value || '').length || 1;
    const big = Math.round(Math.max(11, Math.min(24, s * 0.11, hole / (0.62 * txtLen))));
    return mk(el, {
      ...(h.base || {}),
      animationDuration: 700,
      animationEasing: 'cubicOut',
      tooltip: {
        ...(h.tipBase || {}),
        trigger: 'item',
        formatter: (p) => `<div class="chart-tip"><div class="t"><i style="background:${p.color}"></i>${esc(p.name)}</div><div class="r"><span>${esc(center.metric || '')}</span><b>${valFmt(p.value)}</b></div><div class="r"><span>Participación</span><b>${Number(p.percent || 0).toFixed(1)}%</b></div></div>`
      },
      graphic: [
        { type: 'text', left: 'center', top: '40%', style: { text: String(center.value || ''), fontSize: big, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        { type: 'text', left: 'center', top: '56%', style: { text: String(center.label || ''), fontSize: 11, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } }
      ],
      series: [{
        type: 'pie',
        radius: ['50%', '80%'],
        center: ['50%', '50%'],
        padAngle: 3,
        minAngle: 2,
        avoidLabelOverlap: false,
        itemStyle: { borderRadius: 10 },
        label: { show: true, position: 'inside', formatter: (p) => (p.percent >= 5 ? Math.round(p.percent) + '%' : ''), fontSize: 11.5, fontWeight: 700 },
        labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 8, itemStyle: { shadowBlur: 18, shadowColor: 'rgba(0,0,0,.26)' }, label: { show: true, fontSize: 13, formatter: (p) => `${Number(p.percent || 0).toFixed(1)}%` } },
        data: items.map((it) => ({ name: it.name, key: it.key, value: it.value, itemStyle: { color: it.color, opacity: it.opacity ?? 1 }, label: { color: inkOn(it.color || '#2563eb') } }))
      }]
    });
  }

  function clearFilterDesg() {
    document.querySelectorAll('#globalFilters .hub-f-desg').forEach((el) => el.remove());
  }

  function syncFilterDesg({ openCount = 0, totalCount = 0, onShowAll, onHideAll } = {}) {
    const bar = document.getElementById('globalFilters');
    if (!bar) return;
    if (!totalCount) { clearFilterDesg(); return; }
    let wrap = bar.querySelector('.hub-f-desg');
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.className = 'hub-f-desg';
      wrap.innerHTML = `
        <button class="btn pill mk-hide-desg" id="hubShowDesg" type="button" title="Abrir todos los desgloses">${ICON.pie}<span>Desplegar todos</span></button>
        <button class="btn pill mk-hide-desg" id="hubHideDesg" type="button" hidden title="Cerrar todos los desgloses abiertos">${ICON.close}<span>Ocultar desgloses</span><b>0</b></button>`;
      const right = bar.querySelector('.mk-f-right') || bar;
      const anchor = right.querySelector('.source, #sourceBadge, .mk-clear-btn, .fg-clear');
      if (anchor) right.insertBefore(wrap, anchor);
      else right.appendChild(wrap);
    }
    const showBtn = wrap.querySelector('#hubShowDesg');
    const hideBtn = wrap.querySelector('#hubHideDesg');
    if (showBtn) {
      showBtn.hidden = openCount >= totalCount;
      showBtn.onclick = () => { if (typeof onShowAll === 'function') onShowAll(); };
    }
    if (hideBtn) {
      hideBtn.hidden = openCount <= 0;
      const b = hideBtn.querySelector('b');
      if (b) b.textContent = String(openCount);
      hideBtn.onclick = () => { if (typeof onHideAll === 'function') onHideAll(); };
    }
  }

  window.HubKpiKit = {
    ICON,
    decorateCharts,
    donut,
    syncFilterDesg,
    clearFilterDesg
  };
})();
