/* ============================================================================
 * EMAIL CAMPAIGN DASHBOARD (Brevo API v3 + PostgreSQL Cache)
 * Respeta íntegramente el sistema visual de Dashboard Marketing V5.
 * ========================================================================== */

(function () {
  'use strict';

  const EMAIL_METRICS = {
    sent:           { label: 'Enviados',               key: 'sent',           unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    delivered:      { label: 'Entregados',             key: 'delivered',      unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    delivery_rate:  { label: '% Entregabilidad',       key: 'delivery_rate',  unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    unique_views:   { label: 'Aperturas únicas',       key: 'unique_views',   unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    open_rate:      { label: '% Apertura',             key: 'open_rate',      unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    real_open_rate: { label: '% Apertura real (s/MPP)',key: 'real_open_rate', unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    unique_clicks:  { label: 'Clics únicos',           key: 'unique_clicks',  unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    ctr:            { label: '% CTR',                  key: 'ctr',            unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    ctor:           { label: '% CTOR',                 key: 'ctor',           unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    bounces:        { label: 'Rebotes (Hard + Soft)',  key: 'bounces',        unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: true },
    bounce_rate:    { label: '% Rebotes',              key: 'bounce_rate',    unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: true },
    unsubscriptions:{ label: 'Desuscripciones',        key: 'unsubscriptions',unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: true },
    complaints:     { label: 'Quejas Spam',            key: 'complaints',     unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: true },
    estimated_cost: { label: 'Costo estimado Brevo',   key: 'estimated_cost', unit: 'curr', isCurrency: true,  isPercent: false, isInverseGood: true }
  };

  const EMAIL_PALETTE = ['#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#cbd5e1'];

  window.emailDashState = {
    preset: '90',
    from: null,
    to: null,
    granularity: 'day',
    status: 'all',
    selectedCampaignIds: [],
    desgloseActive: false,
    selectedKpis: ['unique_views', 'unique_clicks'],
    activeDrawers: { 2: [], 3: [], 4: [] },
    lastPayload: null,
    charts: {
      timeline: null,
      funnel: null,
      device: null,
      donuts: {}
    }
  };

  function safeFmtNum(v) {
    return typeof formatMktNumber === 'function' ? formatMktNumber(v) : (Number(v) || 0).toLocaleString('en-US');
  }

  function safeFmtMoney(v) {
    return typeof formatMktMoney === 'function' ? formatMktMoney(v) : '$' + (Number(v) || 0).toFixed(2);
  }

  function safeFmtPct(v) {
    return typeof formatMktPercent === 'function' ? formatMktPercent(v) : (Number(v) || 0).toFixed(1) + '%';
  }

  function safeDeltaBadge(curr, prev, inv) {
    return typeof getMktDeltaBadge === 'function'
      ? getMktDeltaBadge(curr, prev, inv)
      : '<span class="mkt-delta-badge neutral">-</span>';
  }

  function formatEmailMetricVal(meta, v) {
    if (!meta) return safeFmtNum(v);
    if (meta.isCurrency) return safeFmtMoney(v);
    if (meta.isPercent) return (Number(v) || 0).toFixed(meta.key === 'ctr' || meta.key === 'bounce_rate' ? 2 : 1) + '%';
    return safeFmtNum(v);
  }

  function toYmd(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function computeRangeFromPreset(preset) {
    const today = new Date();
    const todayStr = toYmd(today);
    let fromStr = todayStr;
    let toStr = todayStr;

    if (preset === 'today') {
      fromStr = todayStr;
      toStr = todayStr;
    } else if (preset === 'yesterday') {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      fromStr = toYmd(y);
      toStr = fromStr;
    } else if (preset === 'month_to_yesterday') {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      fromStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-01`;
      toStr = toYmd(y);
    } else if (preset === 'year') {
      fromStr = `${today.getFullYear()}-01-01`;
      toStr = todayStr;
    } else if (preset === 'all') {
      fromStr = '2024-01-01';
      toStr = todayStr;
    } else {
      const days = Math.max(1, parseInt(preset, 10) || 30);
      const start = new Date(today);
      start.setDate(start.getDate() - (days - 1));
      fromStr = toYmd(start);
      toStr = todayStr;
    }
    return { fromStr, toStr };
  }

  function syncDateInputsAndLabels(preset, fromStr, toStr) {
    const fromEl = document.getElementById('emailFilterFrom');
    const toEl = document.getElementById('emailFilterTo');
    if (fromEl) fromEl.value = fromStr;
    if (toEl) toEl.value = toStr;

    const labelsMap = {
      today: 'Hoy',
      yesterday: 'Ayer',
      '7': '7 días',
      '14': '14 días',
      '30': '30 días',
      month_to_yesterday: 'Mes en curso (hasta ayer)',
      '90': 'Trimestre',
      year: 'Anual',
      all: 'Origen'
    };
    const lbl = document.getElementById('emailPeriodBtnLabel');
    if (lbl) lbl.textContent = labelsMap[preset] || `${fromStr} → ${toStr}`;

    document.querySelectorAll('#emailPeriodPickerDropdown .mkt-date-opt').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === preset);
    });
    document.querySelectorAll('#mktEmailSec1QuickRange .mkt-quick-range-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-range') === preset);
    });
  }

  window.toggleEmailPeriodPicker = function (e) {
    if (e) e.stopPropagation();
    const dp = document.getElementById('emailPeriodPickerDropdown');
    const btn = document.getElementById('emailPeriodPickerBtn');
    const ddPanel = document.querySelector('#emailFilterCampaignDD .mkt-multi-panel');
    const ddBtn = document.querySelector('#emailFilterCampaignDD .mkt-multi-btn');
    if (ddPanel) ddPanel.style.display = 'none';
    if (ddBtn) ddBtn.classList.remove('open');
    if (!dp) return;
    const opening = dp.style.display !== 'block';
    dp.style.display = opening ? 'block' : 'none';
    if (btn) btn.classList.toggle('open', opening);
  };

  window.emailSetQuickDate = function (preset) {
    const { fromStr, toStr } = computeRangeFromPreset(preset);
    window.emailDashState.preset = preset;
    window.emailDashState.from = fromStr;
    window.emailDashState.to = toStr;
    syncDateInputsAndLabels(preset, fromStr, toStr);
    const dp = document.getElementById('emailPeriodPickerDropdown');
    const btn = document.getElementById('emailPeriodPickerBtn');
    if (dp) dp.style.display = 'none';
    if (btn) btn.classList.remove('open');
    window.renderEmailDashboard();
  };

  window.emailApplyCustomDate = function () {
    const fromVal = document.getElementById('emailFilterFrom')?.value;
    const toVal = document.getElementById('emailFilterTo')?.value;
    if (!fromVal || !toVal) {
      if (typeof showToast === 'function') showToast('Selecciona fechas Desde y Hasta', 'warning');
      return;
    }
    window.emailDashState.preset = 'custom';
    window.emailDashState.from = fromVal <= toVal ? fromVal : toVal;
    window.emailDashState.to = fromVal <= toVal ? toVal : fromVal;
    syncDateInputsAndLabels('custom', window.emailDashState.from, window.emailDashState.to);
    const dp = document.getElementById('emailPeriodPickerDropdown');
    const btn = document.getElementById('emailPeriodPickerBtn');
    if (dp) dp.style.display = 'none';
    if (btn) btn.classList.remove('open');
    window.renderEmailDashboard();
  };

  window.toggleEmailMultiPanel = function (e) {
    if (e) e.stopPropagation();
    const dd = document.getElementById('emailFilterCampaignDD');
    if (!dd) return;
    const panel = dd.querySelector('.mkt-multi-panel');
    const btn = dd.querySelector('.mkt-multi-btn');
    const dp = document.getElementById('emailPeriodPickerDropdown');
    const dpBtn = document.getElementById('emailPeriodPickerBtn');
    if (dp) dp.style.display = 'none';
    if (dpBtn) dpBtn.classList.remove('open');
    if (!panel) return;
    const opening = panel.style.display !== 'block';
    panel.style.display = opening ? 'block' : 'none';
    if (btn) btn.classList.toggle('open', opening);
  };

  window.filterEmailCampaignOptions = function (input) {
    const q = (input.value || '').toLowerCase().trim();
    document.querySelectorAll('#emailCampaignOptions label').forEach(lbl => {
      lbl.style.display = lbl.textContent.toLowerCase().includes(q) ? 'flex' : 'none';
    });
  };

  window.onEmailCampaignCheckboxChange = function () {
    const checked = Array.from(document.querySelectorAll('#emailCampaignOptions input[type="checkbox"]:checked'))
      .map(cb => parseInt(cb.value, 10))
      .filter(n => Number.isFinite(n));
    window.emailDashState.selectedCampaignIds = checked;
    const badge = document.getElementById('emailCampaignBadge');
    const btn = document.querySelector('#emailFilterCampaignDD .mkt-multi-btn');
    if (badge) {
      if (checked.length === 0) {
        badge.style.display = 'none';
        badge.textContent = '';
        if (btn) btn.classList.remove('has-selected');
      } else {
        badge.style.display = 'inline-block';
        badge.textContent = String(checked.length);
        if (btn) btn.classList.add('has-selected');
      }
    }
    window.renderEmailDashboard();
  };

  window.emailSelectAllCampaigns = function () {
    document.querySelectorAll('#emailCampaignOptions input[type="checkbox"]').forEach(cb => {
      if (cb.closest('label').style.display !== 'none') cb.checked = true;
    });
    window.onEmailCampaignCheckboxChange();
  };

  window.emailClearAllCampaigns = function () {
    document.querySelectorAll('#emailCampaignOptions input[type="checkbox"]').forEach(cb => {
      cb.checked = false;
    });
    window.onEmailCampaignCheckboxChange();
  };

  window.onEmailStatusFilterChange = function (statusVal) {
    window.emailDashState.status = statusVal || 'all';
    window.renderEmailDashboard();
  };

  window.resetEmailFilters = function () {
    window.emailDashState.status = 'all';
    window.emailDashState.selectedCampaignIds = [];
    const stSel = document.getElementById('emailStatusSelect');
    if (stSel) stSel.value = 'all';
    window.emailClearAllCampaigns();
    window.emailSetQuickDate('90');
  };

  window.changeEmailGranularity = function (g) {
    window.emailDashState.granularity = g || 'day';
    renderEmailTimelineChart();
  };

  window.toggleEmailDesglose = function () {
    window.emailDashState.desgloseActive = !window.emailDashState.desgloseActive;
    const btn = document.getElementById('emailDesgloseBtn');
    const txt = document.getElementById('emailDesgloseBtnText');
    if (btn) {
      btn.style.color = window.emailDashState.desgloseActive ? '#2563eb' : '#64748b';
      btn.style.fontWeight = window.emailDashState.desgloseActive ? '600' : '500';
    }
    if (txt) {
      txt.textContent = window.emailDashState.desgloseActive ? 'Ocultar desglose por campaña' : 'Desglose por campaña';
    }
    renderEmailKpiList();
    renderEmailTimelineChart();
  };

  window.toggleEmailSec1Kpi = function (kpiKey) {
    const state = window.emailDashState;
    if (state.desgloseActive) {
      state.selectedKpis = [kpiKey];
    } else {
      const idx = state.selectedKpis.indexOf(kpiKey);
      if (idx !== -1) {
        if (state.selectedKpis.length > 1) state.selectedKpis.splice(idx, 1);
      } else {
        if (state.selectedKpis.length >= 2) state.selectedKpis.shift();
        state.selectedKpis.push(kpiKey);
      }
    }
    renderEmailKpiList();
    renderEmailTimelineChart();
  };

  function renderEmailKpiList() {
    const items = document.querySelectorAll('#emailSec1KpiList .mkt-kpi-item');
    const sel = window.emailDashState.selectedKpis;
    items.forEach(el => {
      const kpi = el.getAttribute('data-kpi');
      el.classList.remove('primary', 'secondary', 'disabled');
      if (sel[0] === kpi) el.classList.add('primary');
      else if (!window.emailDashState.desgloseActive && sel[1] === kpi) el.classList.add('secondary');
    });
  }

  function populateCampaignDropdown(catalog) {
    const container = document.getElementById('emailCampaignOptions');
    if (!container) return;
    const prevSelected = new Set(window.emailDashState.selectedCampaignIds || []);
    if (!Array.isArray(catalog) || catalog.length === 0) {
      container.innerHTML = '<div style="padding:10px; font-size:12px; color:#9ca3af; text-align:center;">Sin campañas sincronizadas</div>';
      return;
    }

    container.innerHTML = catalog.map(c => {
      const checked = prevSelected.has(Number(c.id)) ? 'checked' : '';
      return `
        <label class="mkt-option-item">
          <input type="checkbox" value="${Number(c.id)}" ${checked} onchange="onEmailCampaignCheckboxChange()">
          <span class="mkt-custom-cb">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escHtml(c.name)}</span>
        </label>
      `;
    }).join('');
  }

  function renderConnectionBanner(connection, syncState, liveError) {
    const box = document.getElementById('emailConnectionBanner');
    const pill = document.getElementById('emailSyncPillStatus');
    if (!box) return;

    if (pill) {
      if (connection && connection.configured) {
        const lastTxt = syncState && syncState.lastSyncAt
          ? new Date(syncState.lastSyncAt).toLocaleString('es-CO')
          : 'Sin sincronizar aún';
        pill.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#10b981;margin-right:6px;"></span>Brevo conectado · Última sincro: ${escHtml(lastTxt)}`;
      } else if (connection && connection.reason === 'only_mcp_token_configured') {
        pill.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#f59e0b;margin-right:6px;"></span>Solo token MCP detectado (falta API key REST v3)`;
      } else {
        pill.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#ef4444;margin-right:6px;"></span>Pendiente configurar BREVO_API_KEY en .env`;
      }
    }

    if (connection && connection.configured && !liveError && !(syncState && syncState.lastSyncError)) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    let title = 'Configura tu clave de Brevo en el entorno (.env / EasyPanel)';
    let detail = 'No se detectó la variable <code>BREVO_API_KEY</code> en el entorno del servidor. Para traer automáticamente tus campañas, aperturas, clics, listas y créditos de envío de Brevo, genera una API Key estándar en <strong>Brevo → SMTP & API → API Keys</strong> (sin marcar la opción MCP) y agrégala en <code>leads-crm/.env</code> (y en EasyPanel → Environment).';
    let bg = '#fffbeb';
    let border = '#fcd34d';
    let titleColor = '#92400e';

    if (connection && connection.reason === 'only_mcp_token_configured') {
      title = 'Token MCP detectado — falta clave REST v3 para el Dashboard';
      detail = '<code>BREVO_MCP_TOKEN</code> conecta asistentes IA por MCP (<code>https://mcp.brevo.com/v1/brevo/mcp</code>), pero para consultar campañas y métricas automáticamente desde el backend de HUB ALLITECH se requiere una clave REST estándar <code>BREVO_API_KEY=xkeysib-...</code>.';
    } else if (liveError || (syncState && syncState.lastSyncError)) {
      const errMsg = liveError || syncState.lastSyncError;
      const isIpBlocked = /unrecognised ip|ip no autorizada|authorised_ips/i.test(String(errMsg));
      title = isIpBlocked
        ? 'IP del servidor pendiente por autorizar en Brevo'
        : 'Aviso al sincronizar con Brevo API';
      detail = isIpBlocked
        ? `Brevo bloqueó temporalmente la petición por seguridad de IP: <strong>${escHtml(errMsg)}</strong>. Agrega la IP mostrada (y la IP del VPS en producción) en <a href="https://app.brevo.com/security/authorised_ips" target="_blank" style="color:#b91c1c;text-decoration:underline;font-weight:700;">Brevo → Security → Authorised IPs</a> y vuelve a sincronizar.`
        : `Detalle reportado por Brevo: <strong>${escHtml(errMsg)}</strong>. Si creaste la clave marcando <em>"Create MCP server API key"</em>, genera una clave REST estándar (<code>xkeysib-...</code>) sin esa casilla para las peticiones automáticas del servidor.`;
      bg = '#fef2f2';
      border = '#fecaca';
      titleColor = '#991b1b';
    }

    box.style.display = 'flex';
    box.style.background = bg;
    box.style.borderColor = border;
    box.innerHTML = `
      <div style="flex:1; min-width:240px;">
        <div style="font-size:13px; font-weight:700; color:${titleColor}; margin-bottom:4px;">${title}</div>
        <div style="font-size:12px; color:#374151; line-height:1.5;">${detail}</div>
      </div>
      <div style="display:flex; gap:8px; align-items:center; flex-shrink:0;">
        <button type="button" onclick="syncAndRenderEmailDashboard()" class="mkt-filter-pill-btn" style="background:#111827; color:#ffffff; border-color:#111827;">
          Reintentar conexión
        </button>
      </div>
    `;
  }

  function updateSummaryCards(data) {
    const curr = (data.summary && data.summary.current) || {};
    const prev = (data.summary && data.summary.previous) || {};
    const acct = data.account || {};

    const bind = (valId, deltaId, prevId, currVal, prevVal, formatter, isInverseGood = false) => {
      const hasVal = currVal !== null && currVal !== undefined && !Number.isNaN(Number(currVal));
      if (typeof setElementText === 'function') {
        setElementText(valId, hasVal && (Number(currVal) > 0 || (curr.sent > 0)) ? formatter(currVal) : '-');
        setElementHTML(deltaId, safeDeltaBadge(currVal, prevVal, isInverseGood));
        const pTxt = Number(prevVal) > 0 ? `vs. ${formatter(prevVal)} periodo anterior` : 'vs. - periodo anterior';
        setElementText(prevId, pTxt);
      }
    };

    // Bloque 2: Entrega y Volumen
    bind('emailKpiSent', 'emailDeltaSent', 'emailPrevSent', curr.sent, prev.sent, safeFmtNum, false);
    bind('emailKpiDelivered', 'emailDeltaDelivered', 'emailPrevDelivered', curr.delivered, prev.delivered, safeFmtNum, false);
    bind('emailKpiDeliveryRate', 'emailDeltaDeliveryRate', 'emailPrevDeliveryRate', curr.delivery_rate, prev.delivery_rate, v => Number(v).toFixed(1) + '%', false);

    // Bloque 3: Engagement (Aperturas, Clics, CTOR)
    bind('emailKpiOpens', 'emailDeltaOpens', 'emailPrevOpens', curr.unique_views, prev.unique_views, safeFmtNum, false);
    const openSub = document.getElementById('emailKpiOpenSub');
    if (openSub) {
      openSub.textContent = curr.delivered > 0
        ? `Open rate ${Number(curr.open_rate || 0).toFixed(1)}% · Real s/MPP ${Number(curr.real_open_rate || 0).toFixed(1)}%`
        : 'Open rate -';
    }

    bind('emailKpiClicks', 'emailDeltaClicks', 'emailPrevClicks', curr.unique_clicks, prev.unique_clicks, safeFmtNum, false);
    const clickSub = document.getElementById('emailKpiClickSub');
    if (clickSub) {
      clickSub.textContent = curr.delivered > 0
        ? `CTR ${Number(curr.ctr || 0).toFixed(2)}% (${safeFmtNum(curr.clickers || 0)} clics totales)`
        : 'CTR -';
    }

    bind('emailKpiCtor', 'emailDeltaCtor', 'emailPrevCtor', curr.ctor, prev.ctor, v => Number(v).toFixed(1) + '%', false);

    // Bloque 4: Salud y Costos Brevo
    bind('emailKpiBounces', 'emailDeltaBounces', 'emailPrevBounces', curr.bounces, prev.bounces, safeFmtNum, true);
    const bounceSub = document.getElementById('emailKpiBounceSub');
    if (bounceSub) {
      bounceSub.textContent = curr.sent > 0
        ? `Hard: ${safeFmtNum(curr.hard_bounces || 0)} · Soft: ${safeFmtNum(curr.soft_bounces || 0)} (${Number(curr.bounce_rate || 0).toFixed(2)}%)`
        : 'Rebotes -';
    }

    bind('emailKpiUnsubs', 'emailDeltaUnsubs', 'emailPrevUnsubs', curr.unsubscriptions, prev.unsubscriptions, safeFmtNum, true);
    const spamSub = document.getElementById('emailKpiSpamSub');
    if (spamSub) {
      spamSub.textContent = `Quejas spam: ${safeFmtNum(curr.complaints || 0)} (${Number(curr.spam_rate || 0).toFixed(2)}%)`;
    }

    const creditsEl = document.getElementById('emailKpiCredits');
    const creditsSub = document.getElementById('emailKpiCreditsSub');
    const costBadge = document.getElementById('emailKpiCostBadge');
    if (creditsEl) {
      creditsEl.textContent = acct.remaining_credits !== null && acct.remaining_credits !== undefined
        ? safeFmtNum(acct.remaining_credits)
        : (curr.estimated_cost > 0 ? safeFmtMoney(curr.estimated_cost) : '-');
    }
    if (creditsSub) {
      const planStr = acct.plan_label || acct.plan_type || 'Plan Brevo';
      creditsSub.textContent = `${planStr} · Costo período: ${safeFmtMoney(curr.estimated_cost || 0)} (${safeFmtMoney(curr.cpm_email || 0)} / 1k)`;
    }
    if (costBadge) {
      costBadge.innerHTML = acct.configured_monthly_cost > 0
        ? `<span class="mkt-delta-badge neutral">CPC ${safeFmtMoney(curr.cost_per_click || 0)}</span>`
        : '<span class="mkt-delta-badge neutral">Configura tarifa</span>';
    }

    // Rellenar inputs de configuración de costo Brevo
    const planCostIn = document.getElementById('emailCfgMonthlyCost');
    const smsCostIn = document.getElementById('emailCfgExtraSmsCost');
    const planLblIn = document.getElementById('emailCfgPlanLabel');
    if (planCostIn && document.activeElement !== planCostIn) planCostIn.value = acct.configured_monthly_cost || 0;
    if (smsCostIn && document.activeElement !== smsCostIn) smsCostIn.value = acct.configured_extra_sms_cost || 0;
    if (planLblIn && document.activeElement !== planLblIn) planLblIn.value = acct.plan_label || '';
  }

  function aggregateEmailTimeline(timelineMap, granularity) {
    if (!timelineMap || Object.keys(timelineMap).length === 0) {
      return { dates: [], labels: [], map: {} };
    }
    const rawDates = Object.keys(timelineMap).sort();
    if (granularity === 'day') {
      const labels = rawDates.map(d => {
        const parts = d.split('-');
        const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
        return `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1] || parts[1]}`;
      });
      return { dates: rawDates, labels, map: timelineMap };
    }

    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const groups = {};
    const keys = [];

    rawDates.forEach(d => {
      const p = d.split('-');
      const y = parseInt(p[0], 10);
      const m = parseInt(p[1], 10);
      let key = d, label = d;
      if (granularity === 'week') {
        const wn = typeof getWeekNumber === 'function' ? getWeekNumber(new Date(d + 'T12:00:00Z')) : 1;
        key = `${y}-W${String(wn).padStart(2, '0')}`;
        label = `S${wn}`;
      } else if (granularity === 'month') {
        key = `${y}-${String(m).padStart(2, '0')}`;
        label = `${months[m - 1]} ${y}`;
      } else if (granularity === 'quarter') {
        const q = Math.ceil(m / 3);
        key = `${y}-Q${q}`;
        label = `Q${q} ${y}`;
      }

      if (!groups[key]) {
        groups[key] = {
          label,
          sent: 0, delivered: 0, unique_views: 0, trackable_views: 0,
          unique_clicks: 0, bounces: 0, unsubscriptions: 0, complaints: 0, estimated_cost: 0,
          byEntity: {}
        };
        keys.push(key);
      }

      const g = groups[key];
      const src = timelineMap[d];
      ['sent', 'delivered', 'unique_views', 'trackable_views', 'unique_clicks', 'bounces', 'unsubscriptions', 'complaints', 'estimated_cost'].forEach(f => {
        g[f] += Number(src[f]) || 0;
      });

      if (src.byEntity) {
        Object.keys(src.byEntity).forEach(ent => {
          if (!g.byEntity[ent]) {
            g.byEntity[ent] = { sent: 0, delivered: 0, unique_views: 0, trackable_views: 0, unique_clicks: 0, bounces: 0, unsubscriptions: 0, estimated_cost: 0 };
          }
          const eg = g.byEntity[ent];
          const es = src.byEntity[ent];
          ['sent', 'delivered', 'unique_views', 'trackable_views', 'unique_clicks', 'bounces', 'unsubscriptions', 'estimated_cost'].forEach(f => {
            eg[f] += Number(es[f]) || 0;
          });
        });
      }
    });

    const finalizeRates = (obj) => {
      obj.delivery_rate = obj.sent > 0 ? (obj.delivered / obj.sent) * 100 : 0;
      obj.open_rate = obj.delivered > 0 ? (obj.unique_views / obj.delivered) * 100 : 0;
      obj.real_open_rate = obj.delivered > 0 ? (obj.trackable_views / obj.delivered) * 100 : 0;
      obj.ctr = obj.delivered > 0 ? (obj.unique_clicks / obj.delivered) * 100 : 0;
      obj.ctor = obj.unique_views > 0 ? (obj.unique_clicks / obj.unique_views) * 100 : 0;
      obj.bounce_rate = obj.sent > 0 ? (obj.bounces / obj.sent) * 100 : 0;
    };

    keys.forEach(k => {
      finalizeRates(groups[k]);
      Object.values(groups[k].byEntity).forEach(finalizeRates);
    });

    return { dates: keys, labels: keys.map(k => groups[k].label), map: groups };
  }

  function renderEmailTimelineChart() {
    const canvas = document.getElementById('emailTimelineChart');
    if (!canvas) return;
    const payload = window.emailDashState.lastPayload;
    if (!payload) return;

    if (window.emailDashState.charts.timeline) {
      window.emailDashState.charts.timeline.destroy();
      window.emailDashState.charts.timeline = null;
    }

    const agg = aggregateEmailTimeline(payload.timelineMap || {}, window.emailDashState.granularity);
    const prevAgg = aggregateEmailTimeline(payload.prevTimelineMap || {}, window.emailDashState.granularity);
    const emptyMsg = document.getElementById('emailTimelineEmpty');

    if (agg.dates.length === 0) {
      if (emptyMsg) emptyMsg.style.display = 'flex';
      return;
    }
    if (emptyMsg) emptyMsg.style.display = 'none';

    const state = window.emailDashState;
    const selected = state.selectedKpis;
    const datasets = [];
    const scales = {
      x: { grid: { display: false }, ticks: { color: '#64748b', font: { size: 11 } } },
      y: { type: 'linear', position: 'left', beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { color: '#64748b', font: { size: 11 } } }
    };

    if (state.desgloseActive) {
      const kpiKey = selected[0] || 'unique_views';
      const meta = EMAIL_METRICS[kpiKey] || EMAIL_METRICS.unique_views;
      const entities = new Set();
      agg.dates.forEach(d => Object.keys((agg.map[d] && agg.map[d].byEntity) || {}).forEach(e => entities.add(e)));
      Array.from(entities).slice(0, 8).forEach((ent, idx) => {
        const color = (typeof MKT_PALETTE_HEX !== 'undefined' ? MKT_PALETTE_HEX : EMAIL_PALETTE)[idx % 9];
        datasets.push({
          label: ent,
          data: agg.dates.map(d => Number((agg.map[d].byEntity && agg.map[d].byEntity[ent] && agg.map[d].byEntity[ent][kpiKey]) || 0)),
          borderColor: color,
          backgroundColor: 'transparent',
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 3,
          pointHoverRadius: 5
        });
      });
    } else {
      const m1 = EMAIL_METRICS[selected[0]] || EMAIL_METRICS.unique_views;
      datasets.push({
        label: m1.label,
        data: agg.dates.map(d => Number((agg.map[d] && agg.map[d][m1.key]) || 0)),
        borderColor: '#2563eb',
        backgroundColor: 'rgba(37, 99, 235, 0.10)',
        fill: selected.length === 1,
        tension: 0.35,
        borderWidth: 2.5,
        pointRadius: 3,
        pointHoverRadius: 5,
        yAxisID: 'y'
      });

      if (selected.length === 1 && prevAgg.dates.length > 0) {
        datasets.push({
          label: 'Periodo anterior',
          data: agg.dates.map((_, idx) => {
            const pk = prevAgg.dates[idx];
            return pk && prevAgg.map[pk] ? Number(prevAgg.map[pk][m1.key] || 0) : null;
          }),
          borderColor: '#94a3b8',
          backgroundColor: 'transparent',
          borderDash: [5, 4],
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 2,
          yAxisID: 'y'
        });
      } else if (selected.length > 1) {
        const m2 = EMAIL_METRICS[selected[1]] || EMAIL_METRICS.unique_clicks;
        datasets.push({
          label: m2.label,
          data: agg.dates.map(d => Number((agg.map[d] && agg.map[d][m2.key]) || 0)),
          borderColor: '#eab308',
          backgroundColor: 'transparent',
          borderDash: [5, 4],
          tension: 0.35,
          borderWidth: 2.2,
          pointRadius: 3,
          pointHoverRadius: 5,
          yAxisID: 'y1'
        });
        scales.y1 = {
          type: 'linear',
          display: true,
          position: 'right',
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          title: { display: true, text: m2.label, color: '#64748b', font: { size: 11, weight: '600' } },
          ticks: { color: '#64748b', font: { size: 11 } }
        };
      }
    }

    const plugins = typeof mktCrosshairPlugin !== 'undefined' ? [mktCrosshairPlugin] : [];
    window.emailDashState.charts.timeline = new Chart(canvas, {
      type: 'line',
      data: { labels: agg.labels, datasets },
      plugins,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { color: '#64748b', font: { size: 11, weight: '500' }, boxWidth: 10 } },
          tooltip: {
            backgroundColor: '#ffffff',
            titleColor: '#111827',
            bodyColor: '#111827',
            borderColor: '#e2e8f0',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 8
          }
        },
        scales
      }
    });
  }

  window.toggleEmailCardDrawer = function (secNum, kpiKey) {
    const active = window.emailDashState.activeDrawers[secNum];
    if (!active) return;
    const idx = active.indexOf(kpiKey);
    const btn = document.getElementById(`emailExpandBtn_${secNum}_${kpiKey}`);
    if (idx !== -1) {
      active.splice(idx, 1);
      if (btn) btn.classList.remove('open', 'active');
    } else {
      active.push(kpiKey);
      if (btn) btn.classList.add('open', 'active');
    }
    renderEmailSectionDrawer(secNum);
  };

  function renderEmailSectionDrawer(secNum) {
    const active = window.emailDashState.activeDrawers[secNum] || [];
    const drawer = document.getElementById(`emailDrawerSec${secNum}`);
    const container = document.getElementById(`emailDrawerSec${secNum}Content`);
    if (!drawer || !container) return;

    if (active.length === 0) {
      drawer.style.display = 'none';
      return;
    }
    drawer.style.display = 'block';

    const campaigns = (window.emailDashState.lastPayload && window.emailDashState.lastPayload.campaigns) || [];
    const colCount = active.length;
    const gridStyle = colCount === 1
      ? 'display:block;'
      : 'display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px;';

    container.innerHTML = `<div style="${gridStyle}">${active.map(kpiKey => {
      const meta = EMAIL_METRICS[kpiKey] || { label: kpiKey };
      const canvasId = `emailCardDonut_${secNum}_${kpiKey}`;
      const tableId = `emailCardTable_${secNum}_${kpiKey}`;
      return `
        <div class="mkt-multi-card-box">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid #f1f5f9;">
            <div style="font-size:13px; font-weight:700; color:#111827;">Desglose por campaña — ${escHtml(meta.label)}</div>
            <button type="button" onclick="toggleEmailCardDrawer(${secNum}, '${escHtml(kpiKey)}')" style="background:transparent; border:none; cursor:pointer; color:#9ca3af; font-size:14px;">✕</button>
          </div>
          ${colCount === 1 ? `
            <div style="display:grid; grid-template-columns:280px 1fr; gap:18px; align-items:flex-start;">
              <div style="height:185px; position:relative;"><canvas id="${canvasId}"></canvas></div>
              <div style="max-height:210px; overflow-y:auto;" id="${tableId}"></div>
            </div>
          ` : `
            <div style="height:160px; position:relative; margin-bottom:12px;"><canvas id="${canvasId}"></canvas></div>
            <div style="max-height:190px; overflow-y:auto;" id="${tableId}"></div>
          `}
        </div>
      `;
    }).join('')}</div>`;

    active.forEach(kpiKey => {
      const meta = EMAIL_METRICS[kpiKey] || { label: kpiKey };
      const canvasId = `emailCardDonut_${secNum}_${kpiKey}`;
      const tableId = `emailCardTable_${secNum}_${kpiKey}`;
      const rows = campaigns
        .map(c => ({ name: c.name, val: Number(c[kpiKey]) || 0 }))
        .filter(r => r.val > 0)
        .sort((a, b) => b.val - a.val);

      const total = rows.reduce((s, r) => s + (meta.isPercent ? 0 : r.val), 0);
      const tableEl = document.getElementById(tableId);
      if (tableEl) {
        if (rows.length === 0) {
          tableEl.innerHTML = '<div style="color:#9ca3af; text-align:center; padding:20px; font-size:12px;">Sin datos para este KPI en el período</div>';
        } else {
          tableEl.innerHTML = `
            <table class="mkt-drawer-table" style="width:100%; border-collapse:collapse;">
              <thead>
                <tr>
                  <th style="text-align:left;">CAMPAÑA</th>
                  <th style="text-align:right;">VALOR</th>
                  <th style="text-align:right;">% PART.</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((item, idx) => {
                  const pct = !meta.isPercent && total > 0 ? ((item.val / total) * 100).toFixed(1) + '%' : '-';
                  return `
                    <tr>
                      <td style="font-weight:600; color:#111827;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${EMAIL_PALETTE[idx % EMAIL_PALETTE.length]};margin-right:7px;"></span>${escHtml(item.name)}</td>
                      <td style="text-align:right; font-weight:700;">${escHtml(formatEmailMetricVal(meta, item.val))}</td>
                      <td style="text-align:right;">${pct}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          `;
        }
      }

      const canvas = document.getElementById(canvasId);
      if (canvas) {
        if (window.emailDashState.charts.donuts[canvasId]) {
          window.emailDashState.charts.donuts[canvasId].destroy();
        }
        const top = rows.slice(0, 7);
        if (top.length > 0) {
          window.emailDashState.charts.donuts[canvasId] = new Chart(canvas, {
            type: 'doughnut',
            data: {
              labels: top.map(r => r.name),
              datasets: [{
                data: top.map(r => r.val),
                backgroundColor: EMAIL_PALETTE.slice(0, top.length),
                borderColor: '#ffffff',
                borderWidth: 2
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: '68%',
              plugins: {
                legend: { position: colCount === 1 ? 'left' : 'top', labels: { boxWidth: 10, color: '#64748b', font: { size: 10 } } }
              }
            }
          });
        }
      }
    });
  }

  function renderFunnelAndDeviceCharts(data) {
    const curr = (data.summary && data.summary.current) || {};
    const funnelCanvas = document.getElementById('emailFunnelChart');
    if (funnelCanvas) {
      if (window.emailDashState.charts.funnel) window.emailDashState.charts.funnel.destroy();
      window.emailDashState.charts.funnel = new Chart(funnelCanvas, {
        type: 'bar',
        data: {
          labels: ['Enviados', 'Entregados', 'Aperturas (c/MPP)', 'Aperturas Reales', 'Clics Únicos'],
          datasets: [{
            label: 'Volumen',
            data: [
              curr.sent || 0,
              curr.delivered || 0,
              curr.unique_views || 0,
              curr.trackable_views || 0,
              curr.unique_clicks || 0
            ],
            backgroundColor: ['#1e3a8a', '#2563eb', '#3b82f6', '#0ea5e9', '#10b981'],
            borderRadius: 8
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { color: '#64748b', font: { size: 11 } } },
            y: { grid: { display: false }, ticks: { color: '#374151', font: { size: 11, weight: '600' } } }
          }
        }
      });
    }

    const devCanvas = document.getElementById('emailDeviceChart');
    const devEmpty = document.getElementById('emailDeviceEmpty');
    if (devCanvas) {
      if (window.emailDashState.charts.device) {
        window.emailDashState.charts.device.destroy();
        window.emailDashState.charts.device = null;
      }
      const dev = data.deviceBreakdown || {};
      const entries = [
        ['Móvil', Number(dev.mobile) || 0],
        ['Desktop', Number(dev.desktop) || 0],
        ['Tablet', Number(dev.tablet) || 0],
        ['Otro / Desconocido', Number(dev.unknown) || 0]
      ].filter(e => e[1] > 0);

      if (entries.length === 0) {
        if (devEmpty) devEmpty.style.display = 'flex';
      } else {
        if (devEmpty) devEmpty.style.display = 'none';
        window.emailDashState.charts.device = new Chart(devCanvas, {
          type: 'doughnut',
          data: {
            labels: entries.map(e => e[0]),
            datasets: [{
              data: entries.map(e => e[1]),
              backgroundColor: ['#2563eb', '#0ea5e9', '#8b5cf6', '#94a3b8'],
              borderColor: '#ffffff',
              borderWidth: 2
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: { legend: { position: 'bottom', labels: { color: '#64748b', font: { size: 11 }, boxWidth: 10 } } }
          }
        });
      }
    }
  }

  function statusBadgeHtml(status) {
    const s = String(status || 'draft').toLowerCase();
    const map = {
      sent:       { bg: '#ecfdf5', fg: '#059669', txt: 'Enviada' },
      draft:      { bg: '#f1f5f9', fg: '#475569', txt: 'Borrador' },
      queued:     { bg: '#eff6ff', fg: '#2563eb', txt: 'Programada' },
      in_process: { bg: '#eff6ff', fg: '#2563eb', txt: 'Enviando' },
      suspended:  { bg: '#fef3c7', fg: '#b45309', txt: 'Pausada' },
      archive:    { bg: '#f3f4f6', fg: '#6b7280', txt: 'Archivada' }
    };
    const st = map[s] || { bg: '#f3f4f6', fg: '#374151', txt: status };
    return `<span style="display:inline-block;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:600;background:${st.bg};color:${st.fg};">${escHtml(st.txt)}</span>`;
  }

  function renderCampaignsTable(campaigns) {
    const tbody = document.getElementById('emailCampaignsTableBody');
    const searchQ = (document.getElementById('emailCampaignSearchInput')?.value || '').toLowerCase().trim();
    if (!tbody) return;

    const filtered = (campaigns || []).filter(c => {
      if (!searchQ) return true;
      return (c.name || '').toLowerCase().includes(searchQ) || (c.subject || '').toLowerCase().includes(searchQ);
    });

    if (filtered.length === 0) {
      const counts = window.emailDashState.lastPayload && window.emailDashState.lastPayload.summary && window.emailDashState.lastPayload.summary.all_status_counts;
      const hint = counts && counts.total > 0
        ? `Hay ${counts.total} campaña(s) registradas en otros rangos de fecha. <button type="button" onclick="emailSetQuickDate('all')" class="mkt-footer-pill" style="margin-left:6px;">Ver todo (Origen)</button>`
        : 'Conecta tu clave de Brevo o sincroniza tus campañas para ver métricas detalladas.';
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:28px; color:#64748b; font-size:12px;">${hint}</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(c => `
      <tr>
        <td>
          <div style="font-weight:600; color:#111827;">${escHtml(c.name)}</div>
          <div style="font-size:11px; color:#64748b; max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escHtml(c.subject || 'Sin asunto')}</div>
        </td>
        <td>${statusBadgeHtml(c.status)}</td>
        <td style="white-space:nowrap; color:#4b5563;">${escHtml(c.sent_date || '-')}</td>
        <td style="text-align:right; font-weight:600; color:#111827;">${safeFmtNum(c.sent)}</td>
        <td style="text-align:right;">${safeFmtNum(c.delivered)} <span style="font-size:10px;color:#64748b;">(${Number(c.delivery_rate || 0).toFixed(1)}%)</span></td>
        <td style="text-align:right;">
          <div style="font-weight:600; color:#111827;">${safeFmtNum(c.unique_views)} (${Number(c.open_rate || 0).toFixed(1)}%)</div>
          <div style="font-size:10px; color:#64748b;">MPP: ${safeFmtNum(c.apple_mpp_opens)} · Real: ${Number(c.real_open_rate || 0).toFixed(1)}%</div>
        </td>
        <td style="text-align:right;">
          <div style="font-weight:600; color:#2563eb;">${safeFmtNum(c.unique_clicks)} (${Number(c.ctr || 0).toFixed(2)}%)</div>
          <div style="font-size:10px; color:#64748b;">CTOR: ${Number(c.ctor || 0).toFixed(1)}%</div>
        </td>
        <td style="text-align:right; color:${c.bounces > 0 ? '#b45309' : '#64748b'};">${safeFmtNum(c.bounces)} <span style="font-size:10px;">(${Number(c.bounce_rate || 0).toFixed(1)}%)</span></td>
        <td style="text-align:right; color:#64748b;">${safeFmtNum(c.unsubscriptions)} / ${safeFmtNum(c.complaints)}</td>
        <td style="text-align:right;">
          <button type="button" class="mkt-footer-pill" onclick="inspectEmailCampaignLinks(${Number(c.id)})">Enlaces</button>
        </td>
      </tr>
    `).join('');
  }

  window.filterEmailCampaignsTable = function () {
    if (window.emailDashState.lastPayload) {
      renderCampaignsTable(window.emailDashState.lastPayload.campaigns || []);
    }
  };

  window.inspectEmailCampaignLinks = async function (campaignId) {
    const box = document.getElementById('emailCampaignDetailDrawer');
    const body = document.getElementById('emailCampaignDetailContent');
    if (!box || !body) return;
    box.style.display = 'block';
    body.innerHTML = '<div style="padding:14px; font-size:12px; color:#64748b;">Consultando clics por enlace en Brevo...</div>';

    try {
      const res = await apiCall('GET', `/api/brevo/campaigns/${Number(campaignId)}`);
      const c = (res && res.campaign) || {};
      const linksObj = c.links_stats || {};
      const entries = Object.entries(linksObj).sort((a, b) => b[1] - a[1]);

      const linksHtml = entries.length === 0
        ? '<div style="font-size:12px; color:#64748b; padding:8px 0;">Esta campaña aún no registra clics por URL en el reporte de Brevo.</div>'
        : `<table class="mkt-drawer-table" style="width:100%; border-collapse:collapse;">
            <thead><tr><th style="text-align:left;">URL Clicada</th><th style="text-align:right;">Clics</th></tr></thead>
            <tbody>
              ${entries.map(([u, cl]) => `<tr><td style="word-break:break-all; color:#2563eb;">${escHtml(u)}</td><td style="text-align:right; font-weight:700;">${safeFmtNum(cl)}</td></tr>`).join('')}
            </tbody>
          </table>`;

      body.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <div>
            <strong style="font-size:13px; color:#111827;">${escHtml(c.name || `Campaña #${campaignId}`)}</strong>
            <span style="font-size:11px; color:#64748b; margin-left:8px;">UTM: ${escHtml(c.utm_campaign || 'N/A')}</span>
          </div>
          <button type="button" onclick="document.getElementById('emailCampaignDetailDrawer').style.display='none'" style="background:transparent;border:none;cursor:pointer;color:#64748b;font-size:14px;">✕</button>
        </div>
        ${linksHtml}
      `;
    } catch (err) {
      body.innerHTML = `<div style="color:#b91c1c; font-size:12px;">No se pudo cargar detalle: ${escHtml(err.message)}</div>`;
    }
  };

  function renderSecondaryPanels(data) {
    // 1. Top Links clicados
    const topLinksEl = document.getElementById('emailTopLinksBody');
    if (topLinksEl) {
      const links = data.topLinks || [];
      if (links.length === 0) {
        topLinksEl.innerHTML = '<div style="color:#64748b; font-size:12px; padding:12px 0;">Sin clics por enlace registrados en el período.</div>';
      } else {
        topLinksEl.innerHTML = links.map(l => `
          <div class="email-link-row" style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <div style="font-size:12px; color:#2563eb; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:340px;" title="${escHtml(l.url)}">${escHtml(l.url)}</div>
            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
              <strong style="font-size:12px; color:#111827;">${safeFmtNum(l.clicks)}</strong>
              <span style="font-size:11px; color:#64748b;">(${Number(l.share_pct || 0).toFixed(1)}%)</span>
            </div>
          </div>
        `).join('');
      }
    }

    // 2. Listas de Brevo
    const listsEl = document.getElementById('emailBrevoListsBody');
    if (listsEl) {
      const lists = data.lists || [];
      if (lists.length === 0) {
        listsEl.innerHTML = '<div style="color:#64748b; font-size:12px; padding:12px 0;">No hay listas sincronizadas todavía.</div>';
      } else {
        listsEl.innerHTML = lists.map(l => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <div>
              <div style="font-size:12px; font-weight:600; color:#111827;">${escHtml(l.name)}</div>
              <div style="font-size:11px; color:#64748b;">ID #${Number(l.id)} · Bloqueados/Baja: ${safeFmtNum(l.total_blacklisted)}</div>
            </div>
            <div style="font-size:13px; font-weight:700; color:#2563eb;">${safeFmtNum(l.unique_subscribers)}</div>
          </div>
        `).join('');
      }
    }

    // 3. Puente Postgres leads_fastgem
    const bridgeEl = document.getElementById('emailFastgemBridgeBody');
    if (bridgeEl) {
      const b = data.leadsFastgemBridge || {};
      if (!b.available) {
        bridgeEl.innerHTML = '<div style="font-size:12px; color:#64748b;">Conecta PostgreSQL del VPS para consultar <code>analisis_marketing.leads_fastgem</code>.</div>';
      } else {
        bridgeEl.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; margin-bottom:12px;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
              <div style="font-size:11px; color:#64748b;">Total leads_fastgem</div>
              <div style="font-size:18px; font-weight:700; color:#111827;">${safeFmtNum(b.total_rows)}</div>
            </div>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
              <div style="font-size:11px; color:#64748b;">Emails válidos únicos</div>
              <div style="font-size:18px; font-weight:700; color:#2563eb;">${safeFmtNum(b.valid_emails)}</div>
            </div>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
              <div style="font-size:11px; color:#64748b;">Listos Retargeting</div>
              <div style="font-size:18px; font-weight:700; color:#059669;">${safeFmtNum(b.ready_for_email)}</div>
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px;">
            ${(b.top_statuses || []).map(st => `<span style="background:#f1f5f9; border:1px solid #e2e8f0; border-radius:9999px; padding:3px 10px; font-size:11px; color:#374151;">${escHtml(st.status)}: <strong>${safeFmtNum(st.emails)}</strong></span>`).join('')}
          </div>
        `;
      }
    }

    // 4. Webhooks recientes
    const whUrlEl = document.getElementById('emailWebhookEndpointUrl');
    if (whUrlEl) {
      whUrlEl.textContent = `${window.location.origin}/api/brevo/webhook`;
    }
    const whBody = document.getElementById('emailRecentEventsBody');
    if (whBody) {
      const evs = data.recentEvents || [];
      if (evs.length === 0) {
        whBody.innerHTML = '<div style="font-size:12px; color:#64748b; padding:8px 0;">Aún no han llegado eventos webhook de Brevo en tiempo real.</div>';
      } else {
        whBody.innerHTML = evs.slice(0, 8).map(ev => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid #f1f5f9; font-size:11.5px;">
            <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
              <span style="font-weight:700; color:#2563eb; text-transform:uppercase;">${escHtml(ev.event_type)}</span>
              <span style="color:#111827; margin-left:6px;">${escHtml(ev.email || '-')}</span>
              ${ev.campaign_name ? `<span style="color:#64748b;"> · ${escHtml(ev.campaign_name)}</span>` : ''}
            </div>
            <span style="color:#94a3b8; white-space:nowrap;">${ev.event_at ? new Date(ev.event_at).toLocaleString('es-CO') : ''}</span>
          </div>
        `).join('');
      }
    }
  }

  window.saveBrevoCostConfig = async function () {
    const monthly_plan_cost = parseFloat(document.getElementById('emailCfgMonthlyCost')?.value || '0') || 0;
    const extra_sms_cost = parseFloat(document.getElementById('emailCfgExtraSmsCost')?.value || '0') || 0;
    const plan_label = (document.getElementById('emailCfgPlanLabel')?.value || '').trim();
    try {
      await apiCall('POST', '/api/brevo/config', {
        monthly_plan_cost,
        extra_sms_cost,
        currency: 'USD',
        plan_label
      });
      if (typeof showToast === 'function') showToast('Configuración de costos Brevo guardada', 'success');
      await window.renderEmailDashboard();
    } catch (err) {
      if (typeof showToast === 'function') showToast('Error guardando costo: ' + err.message, 'error');
    }
  };

  window.previewFastgemSyncToBrevo = async function () {
    try {
      const res = await apiCall('POST', '/api/brevo/sync-leads-fastgem', { dryRun: true, excludeBuyers: true });
      if (res && typeof showToast === 'function') {
        showToast(`Previsualización Postgres: ${safeFmtNum(res.eligibleCount)} leads elegibles listos para Brevo`, 'info', 4500);
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  };

  window.exportEmailCampaignsCSV = function () {
    const campaigns = (window.emailDashState.lastPayload && window.emailDashState.lastPayload.campaigns) || [];
    if (campaigns.length === 0) {
      if (typeof showToast === 'function') showToast('No hay campañas para exportar', 'warning');
      return;
    }
    const headers = ['ID', 'Campaña', 'Asunto', 'Estado', 'Fecha', 'Enviados', 'Entregados', '% Entrega', 'Aperturas Unicas', '% Apertura', 'Apple MPP', '% Real s/MPP', 'Clics Unicos', '% CTR', '% CTOR', 'Rebotes', 'Desuscripciones', 'Spam'];
    const rows = campaigns.map(c => [
      c.id, c.name, c.subject || '', c.status, c.sent_date || '',
      c.sent, c.delivered, c.delivery_rate, c.unique_views, c.open_rate,
      c.apple_mpp_opens, c.real_open_rate, c.unique_clicks, c.ctr, c.ctor,
      c.bounces, c.unsubscriptions, c.complaints
    ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

    const csv = headers.join(',') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `brevo_email_campaigns_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  window.syncAndRenderEmailDashboard = async function () {
    const btn = document.getElementById('emailSyncNowBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Sincronizando...';
    }
    try {
      const syncRes = await apiCall('POST', '/api/brevo/sync', { detailLimit: 12 });
      if (syncRes && syncRes.success && typeof showToast === 'function') {
        showToast(`Brevo sincronizado: ${syncRes.syncedCampaigns} campañas y ${syncRes.syncedLists} listas`, 'success');
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'warning');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Sincronizar Brevo';
      }
      await window.renderEmailDashboard();
    }
  };

  window.renderEmailDashboard = async function () {
    const container = document.getElementById('mktEmailContainer');
    if (!container) return;

    if (!window.emailDashState.from || !window.emailDashState.to) {
      const { fromStr, toStr } = computeRangeFromPreset(window.emailDashState.preset || '90');
      window.emailDashState.from = fromStr;
      window.emailDashState.to = toStr;
      syncDateInputsAndLabels(window.emailDashState.preset || '90', fromStr, toStr);
    }

    const from = window.emailDashState.from;
    const to = window.emailDashState.to;
    const currStart = new Date(from + 'T00:00:00');
    const currEnd = new Date(to + 'T00:00:00');
    const diffDays = Math.max(1, Math.round(Math.abs(currEnd - currStart) / 86400000) + 1);
    const prevEnd = new Date(currStart);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - diffDays + 1);

    const qs = new URLSearchParams({
      from,
      to,
      prevFrom: toYmd(prevStart),
      prevTo: toYmd(prevEnd),
      status: window.emailDashState.status || 'all',
      campaignIds: (window.emailDashState.selectedCampaignIds || []).join(',')
    });

    try {
      const resp = await apiCall('GET', `/api/brevo/analytics?${qs.toString()}`);
      if (!resp || !resp.success) return;
      const data = resp.data || {};
      window.emailDashState.lastPayload = data;

      renderConnectionBanner(resp.connection, data.syncState, resp.liveError);
      populateCampaignDropdown(data.catalog || []);
      renderEmailKpiList();
      updateSummaryCards(data);
      renderEmailTimelineChart();
      [2, 3, 4].forEach(renderEmailSectionDrawer);
      renderFunnelAndDeviceCharts(data);
      renderCampaignsTable(data.campaigns || []);
      renderSecondaryPanels(data);
    } catch (err) {
      console.error('[EMAIL DASHBOARD]', err);
      if (typeof showToast === 'function') showToast('Error cargando Dashboard Email: ' + err.message, 'error');
    }
  };

  document.addEventListener('click', (e) => {
    const dp = document.getElementById('emailPeriodPickerDropdown');
    const dpBtn = document.getElementById('emailPeriodPickerBtn');
    if (dp && dp.style.display === 'block' && !dp.contains(e.target) && !dpBtn?.contains(e.target)) {
      dp.style.display = 'none';
      dpBtn?.classList.remove('open');
    }
    const dd = document.getElementById('emailFilterCampaignDD');
    const ddPanel = dd?.querySelector('.mkt-multi-panel');
    if (dd && ddPanel && ddPanel.style.display === 'block' && !dd.contains(e.target)) {
      ddPanel.style.display = 'none';
      dd.querySelector('.mkt-multi-btn')?.classList.remove('open');
    }
  });
})();
