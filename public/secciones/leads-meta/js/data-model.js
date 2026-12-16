/**
 * Leads Meta — Data Model
 * Procesa en memoria los leads reales de Meta cargados de PostgreSQL.
 * Provee cálculo instantáneo de KPIs, comparativas % Δ vs período anterior,
 * filtros multidimensionales y matrices horarias.
 */
(function () {
  const DAY = 86400000;
  const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (from, to) => {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
    return out;
  };
  const dow = (s) => parse(s).getUTCDay() || 7; // 1 = Lunes ... 7 = Domingo

  let ALL_RECORDS = [];
  let isLoaded = false;
  let minDate = '2026-06-25';
  let maxDate = iso(new Date());

  // Catálogos dinámicos
  let CUENTAS = [];
  let CAMPAIGNS = [];
  let LEAD_REPS = [];
  let REPS = [];
  const INTENTOS = ['1er intento', '2do intento', '3er intento', '4to intento', 'sin_intento'];
  const ATTEMPT_STATUSES = [
    { key: 'contesta', label: 'Contestado' },
    { key: 'buzon', label: 'Buzón de voz' },
    { key: 'no_contesta', label: 'No contesta' },
    { key: 'sin_llamar', label: 'Sin llamar' },
    { key: 'otro', label: 'Otro' }
  ];

  function buildCatalogs() {
    const ctaSet = new Set();
    const cmpSet = new Set();
    const grpSet = new Set();
    const repMap = new Map();

    ALL_RECORDS.forEach((r) => {
      if (r.cta) ctaSet.add(r.cta);
      if (r.cmp) cmpSet.add(r.cmp);
      if (r.grp) grpSet.add(r.grp);
      if (r.rep && r.rep !== 'Sin asignar') {
        if (!repMap.has(r.rep)) {
          repMap.set(r.rep, { name: r.rep, pic: r.pic, grp: r.grp, loc: r.loc });
        }
      }
    });

    CUENTAS = Array.from(ctaSet).sort();
    CAMPAIGNS = Array.from(cmpSet).sort();
    LEAD_REPS = Array.from(grpSet).sort();
    REPS = Array.from(repMap.values()).sort((a, b) => a.name.localeCompare(b.name));

    if (ALL_RECORDS.length > 0) {
      const dates = ALL_RECORDS.map((r) => r.d).filter(Boolean).sort();
      if (dates.length > 0) {
        minDate = dates[0];
        maxDate = dates[dates.length - 1];
      }
    }
  }

  async function loadData(forceRefresh = false) {
    try {
      const token = localStorage.getItem('crm_token') || localStorage.getItem('token') || '';
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const url = `/api/leads-meta/data${forceRefresh ? '?refresh=1' : ''}${token ? (forceRefresh ? '&token=' : '?token=') + encodeURIComponent(token) : ''}`;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      if (json.ok && Array.isArray(json.records)) {
        ALL_RECORDS = json.records;
        buildCatalogs();
        isLoaded = true;
        return true;
      }
    } catch (err) {
      console.warn('[LeadsMetaModel] Error al cargar desde API:', err);
    }
    return false;
  }

  const isContacted = (st) => st === 'contesta' || st === 'contesto';

  function applyFilters(records, f) {
    const from = f.from;
    const to = f.to;
    return records.filter((r) => {
      if (!r.d || r.d < from || r.d > to) return false;
      if (f.days && f.days.size > 0 && !f.days.has(r.d)) return false;
      if (f.weekdays && f.weekdays.size > 0 && !f.weekdays.has(dow(r.d))) return false;
      if (f.cuentas && f.cuentas.size > 0 && !f.cuentas.has(r.cta)) return false;
      if (f.campaigns && f.campaigns.size > 0 && !f.campaigns.has(r.cmp)) return false;
      if (f.lead_reps && f.lead_reps.size > 0 && !f.lead_reps.has(r.grp)) return false;
      if (f.reps && f.reps.size > 0 && !f.reps.has(r.rep)) return false;
      if (f.intentos && f.intentos.size > 0 && !f.intentos.has(r.intnt)) return false;
      if (f.statuses && f.statuses.size > 0) {
        const normSt = (r.st === 'contesto') ? 'contesta' : r.st;
        if (!f.statuses.has(normSt)) return false;
      }
      if (f.crossFilter) {
        const { dim, val } = f.crossFilter;
        if (dim === 'cta' && r.cta !== val) return false;
        if (dim === 'cmp' && r.cmp !== val) return false;
        if (dim === 'rep' && r.rep !== val) return false;
        if (dim === 'st') {
          const normSt = (r.st === 'contesto') ? 'contesta' : r.st;
          if (normSt !== val) return false;
        }
        if (dim === 'funnel') {
          const isSale = r.res === 'venta';
          const isCont = isSale || isContacted(r.st) || r.res === 'no_interesado' || r.res === 'no_califica';
          const isNoCont = !isCont && (r.st === 'buzon' || r.st === 'no_contesta');
          const isNew = !isCont && !isNoCont;
          if (val === 'nuevos' && !isNew) return false;
          if (val === 'no_contactados' && !isNoCont) return false;
          if (val === 'contactados' && !isCont) return false;
          if (val === 'ventas' && !isSale) return false;
        }
      }
      return true;
    });
  }

  function computeKPIs(rows) {
    const total = rows.length;
    let contactados = 0;
    let ventas = 0;
    let montoVentas = 0;
    let buzon = 0;
    let noContesta = 0;
    let sinLlamar = 0;
    let otro = 0;

    rows.forEach((r) => {
      if (isContacted(r.st)) contactados++;
      else if (r.st === 'buzon') buzon++;
      else if (r.st === 'no_contesta') noContesta++;
      else if (r.st === 'sin_llamar') sinLlamar++;
      else otro++;

      if (r.res === 'venta') {
        ventas++;
        montoVentas += Number(r.amt) || 0;
      }
    });

    const noContactados = buzon + noContesta;
    const tasaContacto = total > 0 ? (contactados / total) * 100 : 0;
    const tasaConversion = total > 0 ? (ventas / total) * 100 : 0;
    const avgVenta = ventas > 0 ? montoVentas / ventas : 0;

    return {
      total,
      contactados,
      ventas,
      montoVentas,
      buzon,
      noContesta,
      noContactados,
      sinLlamar,
      otro,
      tasaContacto,
      tasaConversion,
      avgVenta
    };
  }

  function pctDelta(cur, prev) {
    if (prev == null || prev === 0) return cur > 0 ? 100 : 0;
    return ((cur - prev) / prev) * 100;
  }

  function view(f) {
    const spanDays = daysBetween(f.from, f.to) + 1;
    const prevTo = addDays(f.from, -1);
    const prevFrom = addDays(prevTo, -(spanDays - 1));

    const curRows = applyFilters(ALL_RECORDS, f);
    const prevRows = applyFilters(ALL_RECORDS, { ...f, from: prevFrom, to: prevTo, days: null });

    const curKpi = computeKPIs(curRows);
    const prevKpi = computeKPIs(prevRows);

    const kpis = {
      total: { val: curKpi.total, prev: prevKpi.total, delta: pctDelta(curKpi.total, prevKpi.total) },
      contactados: { val: curKpi.contactados, prev: prevKpi.contactados, delta: pctDelta(curKpi.contactados, prevKpi.contactados) },
      tasaContacto: { val: curKpi.tasaContacto, prev: prevKpi.tasaContacto, delta: curKpi.tasaContacto - prevKpi.tasaContacto },
      ventas: { val: curKpi.ventas, prev: prevKpi.ventas, delta: pctDelta(curKpi.ventas, prevKpi.ventas) },
      tasaConversion: { val: curKpi.tasaConversion, prev: prevKpi.tasaConversion, delta: curKpi.tasaConversion - prevKpi.tasaConversion },
      noContactados: { val: curKpi.noContactados, prev: prevKpi.noContactados, delta: pctDelta(curKpi.noContactados, prevKpi.noContactados) },
      sinLlamar: { val: curKpi.sinLlamar, prev: prevKpi.sinLlamar, delta: pctDelta(curKpi.sinLlamar, prevKpi.sinLlamar) },
      montoVentas: { val: curKpi.montoVentas, prev: prevKpi.montoVentas, delta: pctDelta(curKpi.montoVentas, prevKpi.montoVentas) }
    };

    // 1. Desglose de Estado de Contacto (Donut + Looker Table + Funnel 4 Etapas)
    const statusMap = { contesta: 0, buzon: 0, no_contesta: 0, sin_llamar: 0, otro: 0 };
    const weekStartIso = addDays(f.to, -6);
    const funnelStages = {
      nuevos: { key: 'nuevos', label: 'NUEVOS LEADS', count: 0, weekCount: 0 },
      no_contactados: { key: 'no_contactados', label: 'LEADS NO CONTACTADOS', count: 0, weekCount: 0 },
      contactados: { key: 'contactados', label: 'LEADS CONTACTADOS', count: 0, weekCount: 0 },
      ventas: { key: 'ventas', label: 'VENTAS', count: 0, weekCount: 0 }
    };

    curRows.forEach((r) => {
      const k = isContacted(r.st) ? 'contesta' : (statusMap[r.st] !== undefined ? r.st : 'otro');
      statusMap[k]++;

      const isWeek = r.d >= weekStartIso && r.d <= f.to;
      const isSale = r.res === 'venta';
      const isCont = isSale || isContacted(r.st) || r.res === 'no_interesado' || r.res === 'no_califica';
      const isNoCont = !isCont && (r.st === 'buzon' || r.st === 'no_contesta');

      if (isSale) {
        funnelStages.ventas.count++;
        if (isWeek) funnelStages.ventas.weekCount++;
      }
      if (isCont) {
        funnelStages.contactados.count++;
        if (isWeek) funnelStages.contactados.weekCount++;
      } else if (isNoCont) {
        funnelStages.no_contactados.count++;
        if (isWeek) funnelStages.no_contactados.weekCount++;
      } else {
        funnelStages.nuevos.count++;
        if (isWeek) funnelStages.nuevos.weekCount++;
      }
    });
    const statusTable = ATTEMPT_STATUSES.map((st) => {
      const cnt = statusMap[st.key] || 0;
      const pct = curKpi.total > 0 ? (cnt / curKpi.total) * 100 : 0;
      return { key: st.key, label: st.label, count: cnt, pct };
    }).sort((a, b) => b.count - a.count);

    // 2. Desglose por Ciclo de Intentos
    const intentosMap = {};
    INTENTOS.forEach((i) => { intentosMap[i] = { total: 0, contactados: 0, ventas: 0 }; });
    curRows.forEach((r) => {
      const i = intentosMap[r.intnt] ? r.intnt : 'sin_intento';
      intentosMap[i].total++;
      if (isContacted(r.st)) intentosMap[i].contactados++;
      if (r.res === 'venta') intentosMap[i].ventas++;
    });

    // 3. Línea de tiempo diaria
    const dayMap = {};
    const allDays = dateRange(f.from, f.to);
    allDays.forEach((d) => {
      dayMap[d] = { d, total: 0, contactados: 0, ventas: 0 };
    });
    curRows.forEach((r) => {
      if (dayMap[r.d]) {
        dayMap[r.d].total++;
        if (isContacted(r.st)) dayMap[r.d].contactados++;
        if (r.res === 'venta') dayMap[r.d].ventas++;
      }
    });
    const timeline = allDays.map((d) => ({
      ...dayMap[d],
      tasaContacto: dayMap[d].total > 0 ? (dayMap[d].contactados / dayMap[d].total) * 100 : 0
    }));

    // 4. Rendimiento por Cuenta
    const cuentasMap = {};
    curRows.forEach((r) => {
      const c = r.cta || 'Sin cuenta';
      if (!cuentasMap[c]) cuentasMap[c] = { cuenta: c, total: 0, contactados: 0, ventas: 0 };
      cuentasMap[c].total++;
      if (isContacted(r.st)) cuentasMap[c].contactados++;
      if (r.res === 'venta') cuentasMap[c].ventas++;
    });
    const cuentasList = Object.values(cuentasMap)
      .map((c) => ({
        ...c,
        tasaContacto: c.total > 0 ? (c.contactados / c.total) * 100 : 0,
        tasaConversion: c.total > 0 ? (c.ventas / c.total) * 100 : 0
      }))
      .sort((a, b) => b.total - a.total);

    // 5. Top Campañas de Meta Ads
    const campMap = {};
    curRows.forEach((r) => {
      const c = r.cmp || 'Sin campaña';
      if (!campMap[c]) campMap[c] = { campaign: c, cuenta: r.cta, total: 0, contactados: 0, ventas: 0 };
      campMap[c].total++;
      if (isContacted(r.st)) campMap[c].contactados++;
      if (r.res === 'venta') campMap[c].ventas++;
    });
    const campaignsList = Object.values(campMap)
      .map((c) => ({
        ...c,
        tasaContacto: c.total > 0 ? (c.contactados / c.total) * 100 : 0,
        tasaConversion: c.total > 0 ? (c.ventas / c.total) * 100 : 0
      }))
      .sort((a, b) => b.total - a.total);

    // 6. Ranking de Asesores con Medallas
    const advisorMap = {};
    curRows.forEach((r) => {
      const name = r.rep || 'Sin asignar';
      if (!advisorMap[name]) {
        advisorMap[name] = {
          name,
          pic: r.pic,
          grp: r.grp,
          loc: r.loc,
          total: 0,
          contactados: 0,
          ventas: 0,
          noContesta: 0,
          buzon: 0
        };
      }
      advisorMap[name].total++;
      if (isContacted(r.st)) advisorMap[name].contactados++;
      else if (r.st === 'no_contesta') advisorMap[name].noContesta++;
      else if (r.st === 'buzon') advisorMap[name].buzon++;

      if (r.res === 'venta') advisorMap[name].ventas++;
    });

    const advisorsRanking = Object.values(advisorMap)
      .map((a) => ({
        ...a,
        tasaContacto: a.total > 0 ? (a.contactados / a.total) * 100 : 0,
        tasaConversion: a.total > 0 ? (a.ventas / a.total) * 100 : 0
      }))
      .sort((a, b) => {
        if (b.ventas !== a.ventas) return b.ventas - a.ventas;
        if (b.contactados !== a.contactados) return b.contactados - a.contactados;
        return b.total - a.total;
      });

    // 7. Mapa de calor Horario (Día de la semana vs Hora)
    // DOW: 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb, 7=Dom
    // Hora: 0 a 23
    const heatmapMatrix = [];
    const hmCounts = Array.from({ length: 7 }, () => Array(24).fill(0));
    curRows.forEach((r) => {
      if (r.dow >= 1 && r.dow <= 7 && r.hr) {
        const hour = parseInt(r.hr.slice(0, 2), 10);
        if (!isNaN(hour) && hour >= 0 && hour < 24) {
          hmCounts[r.dow - 1][hour]++;
        }
      }
    });

    let hmMax = 0;
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const val = hmCounts[d][h];
        if (val > hmMax) hmMax = val;
        heatmapMatrix.push([h, d, val]);
      }
    }

    return {
      kpis,
      funnelStages,
      statusTable,
      intentosMap,
      timeline,
      cuentasList,
      campaignsList,
      advisorsRanking,
      heatmap: { matrix: heatmapMatrix, max: hmMax || 1 },
      records: {
        title: `Registros Leads Meta · ${f.from} a ${f.to}`,
        cols: ['Fecha', 'Cuenta', 'Campaña', 'Lead Rep', 'Rep', 'Intento', 'Estado', 'Resultado', 'Contactado', 'Venta'],
        rows: curRows.map((r) => [
          r.d || '',
          r.cta || '',
          r.cmp || '',
          r.grp || '',
          r.rep || '',
          r.intnt || '',
          r.st || '',
          r.res || '',
          isContacted(r.st) ? 1 : 0,
          r.res === 'venta' ? 1 : 0,
        ]),
      }
    };
  }

  window.LeadsMetaModel = {
    loadData,
    view,
    isLoaded: () => isLoaded,
    getMinDate: () => minDate,
    getMaxDate: () => maxDate,
    getCuentas: () => CUENTAS,
    getCampaigns: () => CAMPAIGNS,
    getLeadReps: () => LEAD_REPS,
    getReps: () => REPS,
    getIntentos: () => INTENTOS,
    getAttemptStatuses: () => ATTEMPT_STATUSES,
    dates: { addDays, parse, iso, daysBetween, dateRange, dow }
  };
})();
