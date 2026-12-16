/*
 * Modelo de datos de la copia de Fastgem (mismo patrón que Team Sales).
 *  - Catálogo: cuentas, campañas, líderes (Lead Rep), vendedores (Rep) y WO Status.
 *  - SAMPLE: órdenes de ejemplo (jun–nov 2026) generadas con semilla fija a partir de las órdenes reales de Looker.
 *  - Model.view(filters): view model de toda la pestaña.
 *      · Filtros iguales a la captura de Looker → datos reales (FG_REAL), 1 a 1.
 *      · Cualquier otro filtro → se recalcula sobre SAMPLE y se marca como "datos de ejemplo".
 * Con la fuente real (tabla analisis_marketing.fastgem del HUB) solo hay que reemplazar SAMPLE por las órdenes reales
 * (mismo formato de registro) y quitar la rama REAL.
 */
(function () {
  const R = window.FG_REAL;
  // ---------- fechas ----------
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
  const dow = (s) => parse(s).getUTCDay(); // 0 = domingo

  // ---------- catálogo ----------
  // Mismas 19 cuentas que el filtro "Cuenta" de Looker (y de Team Sales).
  const CUENTAS = ['Meca Fibra', 'Taekno Mobile', 'ROYI Fibra', 'ITS MOB', 'Allitech Mobile', 'LMC Internet', 'HERI Mobile', 'FIBERNT', 'HNET Mobile', 'NEXOTL', 'Heri (Meta)', 'Nexotl (Meta)', 'META ROYI', 'Formulario Web', 'Heri Mobile', 'Royi Fibra', 'Taekno', 'Nexotl', 'Soflo'];
  const uniq = (a) => [...new Set(a)];
  const CAMPAIGNS = uniq([...R.ordenes.campaign.map((r) => r[0]), ...R.detail.map((r) => r[4])]);
  const LEADS = uniq([...R.lead.map((r) => r[0]), ...R.ordenes.lead.map((r) => r[0]), ...R.detail.map((r) => r[1])]);
  const REPS = uniq([...R.rep.map((r) => r[0]), ...R.ordenes.rep.map((r) => r[0]), ...R.detail.map((r) => r[2])]);
  // Orden y nombres de Looker ("Not Schduled" viene mal escrito en Fastgem; se muestra corregido en la interfaz).
  const STATUS = ['Pending', 'Not Schduled', 'Lead', 'In Review', 'Completed', 'Chargeback', 'Cancelled'];
  const TIPOS = ['WIRELESS', 'INTERNET', 'VIDEO', 'OTRO'];

  // Líder de cada vendedor (de las órdenes reales; si no, por el sufijo del nombre).
  const REP_LEAD = {};
  { const cnt = {}; R.detail.forEach((r) => { const k = r[2]; cnt[k] = cnt[k] || {}; cnt[k][r[1]] = (cnt[k][r[1]] || 0) + 1; });
    Object.entries(cnt).forEach(([rep, m]) => (REP_LEAD[rep] = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0])); }
  const providerOf = (pkg) => { const m = /\(([^()]*)\)\s*$/.exec(pkg || ''); return m ? m[1] : pkg; };
  // Tipo de producto según el proveedor del paquete (reproduce los totales de Looker: 335 / 73 / 11 / 2).
  const tipoOf = (pkg) => { const p = providerOf(pkg); if (p === 'AT&T WIRELESS') return 'WIRELESS'; if (/DIRECTV|DISH/.test(p)) return 'VIDEO'; if (/CRICKET|T-FIBER/.test(p)) return 'OTRO'; return 'INTERNET'; };

  // ---------- PRNG con semilla ----------
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rnd = mulberry32(20261113);
  const pickW = (items, w) => { const tot = w.reduce((a, b) => a + b, 0); let x = rnd() * tot; for (let i = 0; i < items.length; i++) { x -= w[i]; if (x <= 0) return items[i]; } return items[items.length - 1]; };

  // ---------- órdenes de ejemplo ----------
  // Cada orden copia una orden real al azar (líder, vendedor, cuenta, campaña, paquete, cantidades) y le asigna
  // fecha, estado, ciudad y hora con las distribuciones reales de Looker.
  const SAMPLE_FROM = '2026-06-01', SAMPLE_TO = '2026-11-12';
  const cityW = R.cities.filter((c) => /,\s*[A-Z]{2}$/.test(c[0]));
  const stateOfCity = (name) => name.split(',').pop().trim();
  const hourRow = (d) => { const w = dow(d); return R.hora.m[Math.max(0, Math.min(5, w - 1))]; };
  const SAMPLE = [];
  dateRange(SAMPLE_FROM, SAMPLE_TO).forEach((d, di) => {
    const w = dow(d);
    if (w === 0) return; // domingo sin ventas, como en Looker
    const base = w === 6 ? 4 : 30;
    const trend = 0.85 + 0.25 * Math.sin(di / 17) + di / 1200;
    const n = Math.max(0, Math.round(base * trend * (0.75 + rnd() * 0.5)));
    const age = daysBetween(d, SAMPLE_TO);
    for (let k = 0; k < n; k++) {
      const o = R.detail[Math.floor(rnd() * R.detail.length)];
      let status = o[6];
      if (status === 'Pending' && age > 25 && rnd() < 0.75) status = rnd() < 0.9 ? 'Completed' : 'Cancelled';
      if (status === 'Completed' && age > 40 && rnd() < 0.03) status = 'Chargeback';
      const city = pickW(cityW, cityW.map((c) => c[2]))[0];
      const hr = R.hora.hours[pickW([...R.hora.hours.keys()], hourRow(d).map((v) => v + 0.3))];
      SAMPLE.push({ d, lead: o[1], rep: o[2], cuenta: o[3], campaign: o[4], pkg: o[5], status, cli: o[7], prod: o[8], city, st: stateOfCity(city), hour: hr });
    }
  });
  // 17/11 (filtro desde los gráficos): dentro del período de la captura (1–12 nov) las órdenes de ejemplo se cambian por
  // las REALES del detalle de Looker, así al filtrar (p. ej. clic en Allitech Mobile) los números siguen siendo los de
  // Looker. El detalle no trae ciudad ni hora: esas dos se reparten con las distribuciones reales (aproximadas).
  const inCapture = (d) => d >= R.range.from && d <= R.range.to;
  for (let i = SAMPLE.length - 1; i >= 0; i--) if (inCapture(SAMPLE[i].d)) SAMPLE.splice(i, 1);
  R.detail.forEach((o) => {
    const city = pickW(cityW, cityW.map((c) => c[2]))[0];
    const hr = R.hora.hours[pickW([...R.hora.hours.keys()], hourRow(o[0]).map((v) => v + 0.3))];
    SAMPLE.push({ d: o[0], lead: o[1], rep: o[2], cuenta: o[3], campaign: o[4], pkg: o[5], status: o[6], cli: o[7], prod: o[8], city, st: stateOfCity(city), hour: hr });
  });

  // ---------- filtros ----------
  // f = { from, to, days:Set, cuentas:Set (lista completa = todas), campaigns, leads, reps, statuses (vacío = todos), states, cities }
  const inSet = (s, v) => !s || !s.size || s.has(v);
  // f.x = { dim, vs: [...] }: filtro que se aplica al hacer clic en un gráfico (17/11). dim = qué se eligió; vs = una o
  // varias opciones de esa dimensión (se pueden elegir varias a la vez).
  const XDIM = { cuenta: (r) => r.cuenta, campaign: (r) => r.campaign, lead: (r) => r.lead, rep: (r) => r.rep, status: (r) => r.status, tipo: (r) => tipoOf(r.pkg), provider: (r) => providerOf(r.pkg), pkg: (r) => r.pkg, state: (r) => r.st, city: (r) => r.city };
  function applyFilters(f, period) {
    const from = period ? period.from : f.from, to = period ? period.to : f.to;
    return SAMPLE.filter((r) => r.d >= from && r.d <= to && (period || !f.days.size || f.days.has(r.d)) &&
      (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(r.d))) &&
      (!f.cuentas.size || f.cuentas.has(r.cuenta)) && inSet(f.campaigns, r.campaign) && inSet(f.leads, r.lead) && inSet(f.reps, r.rep) && inSet(f.statuses, r.status) &&
      // 23/11 (pedido del usuario): el filtro State/City del mapa ahora aplica a TODA la pestaña,
      // no solo al bloque de mapas. Los otros gráficos (Ventas, Cuenta, Status, Package, etc.)
      // también se recalculan al seleccionar un estado o ciudad.
      inSet(f.states, r.st) && inSet(f.cities, r.city) &&
      (!f.x || f.x.vs.includes(XDIM[f.x.dim](r))));
  }
  // Período dentro de la captura de Looker: las órdenes son las reales (ver arriba), pero el período anterior sería de
  // ejemplo, así que no se compara (las variaciones salen "sin comparación" en vez de mezclar reales con inventados).
  const inCaptureRange = (f) => f.from >= R.range.from && f.to <= R.range.to;
  // Cuentas y campañas activas = con al menos un producto vendido en el período (tarjetas, 17/11).
  const activeOf = (rs, k) => new Set(rs.filter((r) => r.prod > 0).map((r) => r[k])).size;
  const prevPeriod = (f) => { const n = daysBetween(f.from, f.to) + 1; return { from: addDays(f.from, -n), to: addDays(f.from, -1) }; };

  // ---------- agregación ----------
  const sum = (rs, k) => rs.reduce((s, r) => s + r[k], 0);
  const groupBy = (rs, key) => { const m = new Map(); rs.forEach((r) => { const k = typeof key === 'function' ? key(r) : r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return m; };
  const pct = (v, t) => (t ? (v / t) * 100 : 0);
  const dPct = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null);
  // Tabla genérica: [nombre, Clientes, Productos, % Productos] ordenada por Productos (como Looker).
  const table = (rs, key, tot) => [...groupBy(rs, key).entries()].map(([k, g]) => [k, sum(g, 'cli'), sum(g, 'prod'), pct(sum(g, 'prod'), tot)]).sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  // Serie por día de un campo ('cli' o 'prod') con el mismo reparto por Lead Rep del área de Ventas (keys = top 5 + 'Otros').
  const areaBy = (rs, dates, keys, k) => {
    const byDay = groupBy(rs, 'd'), out = {};
    keys.forEach((l) => { out[l] = dates.map((d) => sum((byDay.get(d) || []).filter((r) => (l === 'Otros' ? !keys.includes(r.lead) : r.lead === l)), k)); });
    return out;
  };
  const ordTable =(rs, key) => { const o = rs.filter((r) => r.prod > 0), n = o.length; return [...groupBy(o, key).entries()].map(([k, g]) => [k, g.length, pct(g.length, n)]).sort((a, b) => b[1] - a[1]); };

  function sampleView(f) {
    const noPrev = inCaptureRange(f);
    const cur = applyFilters(f), prev = noPrev ? [] : applyFilters(f, prevPeriod(f));
    const tp = sum(cur, 'prod'), tc = sum(cur, 'cli'), pp = sum(prev, 'prod'), pc = sum(prev, 'cli');
    const dates = dateRange(f.from, f.to).filter((d) => (!f.days.size || f.days.has(d)) && (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d))));
    const byDay = groupBy(cur, 'd');
    // Ventas: Cant. Productos por día, apiladas por Lead Rep (los 5 con más productos + "Otros", como Looker)
    const leadTot = [...groupBy(cur, 'lead').entries()].map(([k, g]) => [k, sum(g, 'prod')]).sort((a, b) => b[1] - a[1]);
    const topLeads = leadTot.slice(0, 5).map((x) => x[0]);
    const series = {}; topLeads.forEach((l) => (series[l] = [])); series.Otros = [];
    dates.forEach((d) => { const rs = byDay.get(d) || []; topLeads.forEach((l) => series[l].push(sum(rs.filter((r) => r.lead === l), 'prod'))); series.Otros.push(sum(rs.filter((r) => !topLeads.includes(r.lead)), 'prod')); });
    const clientes = areaBy(cur, dates, Object.keys(series), 'cli'); // mismo reparto, para el switch Productos | Clientes
    const byCta = groupBy(cur, 'cuenta');
    const cuenta = table(cur, 'cuenta', tp).map((r) => [...r, r[2] - r[1]]);
    const stackBy = (keys, keyFn) => ({ keys, rows: cuenta.map(([name]) => [name, ...keys.map((k) => sum((byCta.get(name) || []).filter((r) => keyFn(r) === k), 'prod'))]) });
    const prevByTipo = groupBy(prev, (r) => tipoOf(r.pkg));
    const tipo = TIPOS.map((t) => { const g = cur.filter((r) => tipoOf(r.pkg) === t); const p = sum(prevByTipo.get(t) || [], 'prod'); return [t, sum(g, 'cli'), sum(g, 'prod'), dPct(sum(g, 'prod'), p), pct(sum(g, 'prod'), tp)]; }).filter((r) => r[1] || r[2]).sort((a, b) => b[2] - a[2]);
    const prevLead = groupBy(prev, 'lead');
    const lead = [...groupBy(cur, 'lead').entries()].map(([k, g]) => {
      const c = sum(g, 'cli'), p = sum(g, 'prod'), pg = prevLead.get(k) || [], c0 = sum(pg, 'cli'), p0 = sum(pg, 'prod');
      return [k, c, dPct(c, c0), p, dPct(p, p0), pct(p, tp), dPct(pct(p, tp), pct(p0, pp))];
    }).sort((a, b) => b[3] - a[3]);
    const repTipo = [...groupBy(cur, 'rep').entries()].map(([k, g]) => [k, ...TIPOS.map((t) => sum(g.filter((r) => tipoOf(r.pkg) === t), 'prod')), sum(g, 'prod')]).sort((a, b) => b[5] - a[5]);
    const hora = { days: R.hora.days, hours: R.hora.hours, m: [1, 2, 3, 4, 5, 6].map((w) => R.hora.hours.map((hh) => cur.filter((r) => dow(r.d) === w && r.hour === hh && r.prod > 0).length)) };
    const ordenes = { cuenta: ordTable(cur, 'cuenta'), campaign: ordTable(cur, 'campaign'), lead: ordTable(cur, 'lead'), rep: ordTable(cur, 'rep'), total: cur.filter((r) => r.prod > 0).length };
    const prevOrd = prev.filter((r) => r.prod > 0).length;
    return {
      totals: {
        clientes: tc, productos: tp, dClientes: dPct(tc, pc), dProductos: dPct(tp, pp), prevClientes: noPrev ? null : pc, prevProductos: noPrev ? null : pp, ordenes: ordenes.total, prevOrdenes: noPrev ? null : prevOrd,
        cuentasAct: activeOf(cur, 'cuenta'), prevCuentasAct: noPrev ? null : activeOf(prev, 'cuenta'),
        campanasAct: activeOf(cur, 'campaign'), prevCampanasAct: noPrev ? null : activeOf(prev, 'campaign'),
      },
      daily: { dates, productos: dates.map((d) => sum(byDay.get(d) || [], 'prod')), clientes: dates.map((d) => sum(byDay.get(d) || [], 'cli')),
        cuentas: dates.map((d) => activeOf(byDay.get(d) || [], 'cuenta')), campanas: dates.map((d) => activeOf(byDay.get(d) || [], 'campaign')) },
      area: { dates, series, clientes },
      cuenta, tipoCuenta: stackBy(TIPOS, (r) => tipoOf(r.pkg)), statusCuenta: stackBy(STATUS, (r) => r.status),
      tipo, status: STATUS.map((s) => { const g = cur.filter((r) => r.status === s); return [s, sum(g, 'cli'), sum(g, 'prod'), pct(sum(g, 'prod'), tp)]; }).filter((r) => r[1] || r[2]).sort((a, b) => b[2] - a[2]),
      provider: table(cur, (r) => providerOf(r.pkg), tp), package: table(cur, 'pkg', tp), lead, rep: table(cur, 'rep', tp), repTipo, hora, ordenes,
      detail: cur.map((r) => [r.d, r.lead, r.rep, r.cuenta, r.campaign, r.pkg, r.status, r.cli, r.prod]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      states: table(cur, 'st', tp), cities: table(cur, 'city', tp),
      empty: tp === 0 && tc === 0 && !cur.length,
    };
  }

  // ---------- datos reales ----------
  function realView() {
    const t = R.totals;
    const dates = R.area.dates;
    const rows = R.detail.map((r) => ({ d: r[0], lead: r[1], cuenta: r[3], campaign: r[4], cli: r[7], prod: r[8] }));
    const byDay = groupBy(rows, 'd');
    // Clientes por Lead Rep y día (switch de Ventas): Looker solo da el área de Productos, pero el detalle la reproduce
    // exacta (0 diferencias, revisado el 17/11) y sus Clientes suman 320 como Looker, así que se calcula de ahí.
    return {
      ...R,
      area: { ...R.area, clientes: areaBy(rows, dates, Object.keys(R.area.series), 'cli') },
      totals: { ...t, prevClientes: t.clientes / (1 + t.dClientes / 100), prevProductos: t.productos / (1 + t.dProductos / 100), ordenes: R.ordenes.total, prevOrdenes: null,
        // Looker no trae el período anterior del detalle: las tarjetas de cuentas y campañas activas van sin comparación.
        cuentasAct: activeOf(rows, 'cuenta'), prevCuentasAct: null, campanasAct: activeOf(rows, 'campaign'), prevCampanasAct: null },
      daily: { dates, productos: dates.map((d) => sum(byDay.get(d) || [], 'prod')), clientes: dates.map((d) => sum(byDay.get(d) || [], 'cli')),
        cuentas: dates.map((d) => activeOf(byDay.get(d) || [], 'cuenta')), campanas: dates.map((d) => activeOf(byDay.get(d) || [], 'campaign')) },
      empty: false,
    };
  }
  function matchesReal(f) {
    return f.from === R.range.from && f.to === R.range.to && !f.days.size && (!f.weekdays || !f.weekdays.size) && f.cuentas.size === CUENTAS.length &&
      !f.campaigns.size && !f.leads.size && !f.reps.size && !f.statuses.size && !f.x;
  }

  let isRealLoaded = false;
  async function loadRealData(force = false) {
    if (isRealLoaded && !force) return true;
    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos de Fastgem en BD...');
    }
    try {
      const res = await fetch(`/api/etl/fastgem-real${force ? '?refresh=1' : ''}`);
      if (!res.ok) return false;
      const json = await res.json();
      if (json.ok && Array.isArray(json.records) && json.records.length > 0) {
        SAMPLE.length = 0;
        json.records.forEach((r) => SAMPLE.push(r));
        const today = new Date().toISOString().slice(0, 10);
        let maxD = '0000-00-00';
        SAMPLE.forEach((r) => { if (r.d && r.d <= today && r.d > maxD) maxD = r.d; });
        const effMax = maxD > '0000-00-00' ? maxD : (json.maxDate || '2026-11-26');
        window.FastgemModel.anchor = addDays(effMax, 1);
        const ctas = [...new Set(SAMPLE.map((r) => r.cuenta).filter(Boolean))];
        if (ctas.length > 0) {
          CUENTAS.length = 0;
          ctas.sort().forEach((c) => CUENTAS.push(c));
        }
        const cmps = [...new Set(SAMPLE.map((r) => r.campaign).filter(Boolean))];
        if (cmps.length > 0) {
          CAMPAIGNS.length = 0;
          cmps.sort().forEach((c) => CAMPAIGNS.push(c));
        }
        const lds = [...new Set(SAMPLE.map((r) => r.lead).filter(Boolean))];
        if (lds.length > 0) {
          LEADS.length = 0;
          lds.sort().forEach((c) => LEADS.push(c));
        }
        const rps = [...new Set(SAMPLE.map((r) => r.rep).filter(Boolean))];
        if (rps.length > 0) {
          REPS.length = 0;
          rps.sort().forEach((c) => REPS.push(c));
        }
        SAMPLE.forEach((r) => {
          if (r.rep && r.lead) REP_LEAD[r.rep] = r.lead;
        });
        isRealLoaded = true;
        return true;
      }
    } catch (e) {
      console.warn('[FastgemModel] Error cargando datos reales de Postgres:', e);
    }
    return false;
  }

  window.Model = window.FastgemModel;
  window.FastgemModel = {
    CUENTAS, CAMPAIGNS, LEADS, REPS, STATUS, TIPOS, REP_LEAD, tipoOf, providerOf,
    dates: { iso, parse, addDays, dateRange, dow, daysBetween },
    anchor: '2026-11-20', // "hoy": permite rango completo hasta la fecha actual en BD
    loadRealData,
    isLoaded: () => isRealLoaded,
    // source: 'real_postgres' = datos en vivo de PostgreSQL
    view(f) {
      if (isRealLoaded) {
        return { ...sampleView(f), source: 'real_postgres' };
      }
      return matchesReal(f) ? { ...realView(), source: 'real' } : { ...sampleView(f), source: inCaptureRange(f) ? 'detalle' : 'sample' };
    },
  };
})();
