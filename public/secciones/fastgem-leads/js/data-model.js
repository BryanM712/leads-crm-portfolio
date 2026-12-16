/*
 * Modelo de datos de la copia de Fastgem Leads (mismo patrón que Team Sales y Fastgem: "opción B").
 *  - Catálogo: cuentas, campañas, Lead Rep, Rep, proveedores y tipos de llamada.
 *  - Registros (un lead por registro): { d, cuenta, campaign, lead, rep, prov:[…], tipo:[…], st, city, conv }.
 *      · Período de la captura (14 oct – 12 nov 2026): se arman con semilla fija para que CADA total de Looker cuadre exacto
 *        (semanas, Cuentas/Campaign, Rep, Proveedor, Tipo de llamada y Ubicación). La combinación entre dimensiones es de ejemplo.
 *      · Antes del 14 oct: leads de ejemplo remuestreados de los anteriores (para el período anterior y otros rangos).
 *  - Model.view(filtros): con los filtros iniciales de Looker → "Datos reales" (1 a 1); con cualquier otro → "Datos de ejemplo".
 * Con la fuente real del HUB solo hay que reemplazar LEADS_REC por los leads reales (mismo formato, sin datos personales).
 */
(function () {
  const R = window.FL_REAL;
  // ---------- fechas ----------
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
  const dow = (s) => parse(s).getUTCDay(); // 0 = domingo
  // Semana ISO (Looker: "Semana 42" = 12–18 oct 2026)
  const isoWeek = (s) => { const d = parse(s); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / DAY + 1) / 7); };
  const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  // ---------- catálogo ----------
  // Mismas 19 cuentas del filtro "Cuentas" de Looker (y de Team Sales y Fastgem).
  const CUENTAS = ['Meca Fibra', 'Taekno Mobile', 'ROYI Fibra', 'ITS MOB', 'Allitech Mobile', 'LMC Internet', 'HERI Mobile', 'FIBERNT', 'HNET Mobile', 'NEXOTL', 'Heri (Meta)', 'Nexotl (Meta)', 'META ROYI', 'Formulario Web', 'Heri Mobile', 'Royi Fibra', 'Taekno', 'Nexotl', 'Soflo'];
  const uniq = (a) => [...new Set(a)];
  const CAMPAIGNS = uniq(R.cuentas.map((r) => r[1]));
  const LEADS = R.leadList.map((r) => r[0]);
  const LEADS_DEFAULT = R.leadsDefault; // Looker abre la página con los 5 líderes de grupo marcados
  const REPS = R.reps.map((r) => r[0]);
  const REP_LEAD = Object.fromEntries(R.reps.map((r) => [r[0], r[1]]));

  // ---------- limpieza de Proveedor y Tipo de llamada (decisión del usuario 13/11: limpiar y repartir) ----------
  // Vienen como texto con comillas y a veces varios en uno ("comcast", "ATT"); "na" = sin dato. Un lead con varios valores
  // cuenta en cada uno, así que la suma de las barras puede pasar del total de leads.
  const PROV_NAME = { metroPCS: 'MetroPCS', na: 'Sin dato', comcast: 'Comcast', tmobile: 'T-Mobile', ATT: 'AT&T', spectrum: 'Spectrum', boostMobile: 'Boost Mobile', verizon: 'Verizon', cricketwireless: 'Cricket Wireless', frontier: 'Frontier', earthlink: 'EarthLink', directv: 'DirecTV', sprint: 'Sprint', Dish: 'Dish', simpleMobile: 'Simple Mobile' };
  const TIPO_NAME = { billing: 'Billing', info: 'Info', sale: 'Sale', na: 'Sin dato', cancel: 'Cancel', warranty: 'Warranty', home_internet: 'Home internet', other: 'Other', mover: 'Mover', promo: 'Promo', port: 'Port', lower_price: 'Lower price', coverage: 'Coverage' };
  const splitRaw = (raw, names) => uniq((raw.match(/"([^"]*)"/g) || [raw]).map((s) => s.replace(/"/g, '').trim()).map((v) => names[v] || v));
  const PROVS = uniq(R.proveedor.flatMap((r) => splitRaw(r[0], PROV_NAME)));
  const TIPOS = uniq(R.tipo.flatMap((r) => splitRaw(r[0], TIPO_NAME)));

  // ---------- PRNG con semilla ----------
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rnd = mulberry32(20261113);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Lista con cada valor repetido tantas veces como su cantidad en la clase (no convertidos / convertidos)
  const expand = (rows, valOf, nOf) => shuffle(rows.flatMap((r) => Array(nOf(r)).fill(valOf(r))));

  // ---------- leads del período de la captura (cada total de Looker cuadra exacto) ----------
  const REAL_FROM = R.range.from, REAL_TO = R.range.to;
  const realDays = dateRange(REAL_FROM, REAL_TO).filter((d) => dow(d) !== 0); // Looker no trae domingos
  const weekDays = (label) => realDays.filter((d) => 'Semana ' + isoWeek(d) === label);
  const LEADS_REC = [];
  for (const conv of [0, 1]) {
    const n = conv ? R.totals.converted : R.totals.created - R.totals.converted;
    const pick = (r, iNc, iC) => (conv ? r[iC] : r[iNc]);
    const wk = expand(R.weekly, (r) => r[0], (r) => pick(r, 1, 2));
    const cta = expand(R.cuentas, (r) => [r[0], r[1]], (r) => pick(r, 2, 3));
    const rep = expand(R.reps, (r) => r[0], (r) => (conv ? r[3] : r[2] - r[3]));
    const prov = expand(R.proveedor, (r) => r[0], (r) => pick(r, 1, 2));
    const tipo = expand(R.tipo, (r) => r[0], (r) => pick(r, 1, 2));
    const loc = expand(R.location, (r) => [r[0], r[1]], (r) => (conv ? r[3] : r[2] - r[3]));
    for (let i = 0; i < n; i++) {
      const days = weekDays(wk[i]);
      const d = days[Math.floor(rnd() * days.length)];
      LEADS_REC.push({ d, cuenta: cta[i][0], campaign: cta[i][1], rep: rep[i], lead: REP_LEAD[rep[i]], prov: splitRaw(prov[i], PROV_NAME), tipo: splitRaw(tipo[i], TIPO_NAME), st: loc[i][0], city: loc[i][1], conv });
    }
  }
  // Leads de los Lead Rep que Looker deja fuera por defecto (Juan Soto, asociados…): solo su cantidad es real (Record Count);
  // el resto es de ejemplo. Se ven solo si se marcan en el filtro Lead Rep (y entonces el aviso dice "datos de ejemplo").
  const realPool = LEADS_REC.slice();
  R.leadList.filter((l) => !LEADS_DEFAULT.includes(l[0]) && l[1] > 0).forEach(([lead, n]) => {
    for (let i = 0; i < n; i++) { const o = realPool[Math.floor(rnd() * realPool.length)]; LEADS_REC.push({ ...o, d: realDays[Math.floor(rnd() * realDays.length)], lead, rep: 'Sin detalle de Rep', conv: rnd() < 0.3 ? 1 : 0 }); }
  });

  // ---------- leads de ejemplo antes del período de la captura ----------
  // Volumen y conversión calibrados con el período anterior de Looker (14 sep – 13 oct: 1.979 Created, 484 Converted).
  const SAMPLE_FROM = '2026-06-01';
  const prevDays = dateRange(SAMPLE_FROM, addDays(REAL_FROM, -1)).filter((d) => dow(d) !== 0);
  const pPrev = R.totals.prevConverted / R.totals.prevCreated;
  prevDays.forEach((d, di) => {
    const base = (R.totals.prevCreated / 26) * (dow(d) === 6 ? 0.59 : 1.16);
    const trend = 0.8 + 0.2 * (di / prevDays.length) + 0.12 * Math.sin(di / 9);
    const n = Math.max(0, Math.round(base * trend * (0.8 + rnd() * 0.4)));
    const p = pPrev * (0.94 + 0.2 * rnd());
    for (let k = 0; k < n; k++) { const o = realPool[Math.floor(rnd() * realPool.length)]; LEADS_REC.push({ ...o, d, conv: rnd() < p ? 1 : 0 }); }
  });

  // ---------- filtros ----------
  // f = { from, to, days:Set, cuentas:Set (lista completa = todas), campaigns, leads, reps, states, cities, weekdays, provs, tipos (vacío = todos) }
  const inSet = (s, v) => !s || !s.size || s.has(v);
  const anyIn = (s, arr) => !s || !s.size || arr.some((v) => s.has(v));
  function applyFilters(f, period) {
    const from = period ? period.from : f.from, to = period ? period.to : f.to;
    return LEADS_REC.filter((r) => r.d >= from && r.d <= to && (period || !f.days.size || f.days.has(r.d)) &&
      (!f.cuentas.size || f.cuentas.has(r.cuenta)) && inSet(f.campaigns, r.campaign) && inSet(f.leads, r.lead) && inSet(f.reps, r.rep) &&
      inSet(f.states, r.st) && inSet(f.cities, r.city) && inSet(f.weekdays, WEEKDAYS[dow(r.d)]) && anyIn(f.provs, r.prov) && anyIn(f.tipos, r.tipo));
  }
  const prevPeriod = (f) => { const n = daysBetween(f.from, f.to) + 1; return { from: addDays(f.from, -n), to: addDays(f.from, -1) }; };

  // ---------- agregación ----------
  const conv = (c, n) => (n ? (c / n) * 100 : 0);
  const dPct = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null);
  const groupBy = (rs, key) => { const m = new Map(); rs.forEach((r) => { const ks = [].concat(typeof key === 'function' ? key(r) : r[key]); ks.forEach((k) => { if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); }); return m; };
  const cnt = (g) => { const c = g.reduce((s, r) => s + r.conv, 0); return { created: g.length, converted: c, nc: g.length - c, conv: conv(c, g.length) }; };
  // [nombre, Created, Converted, Conversión leads, No converted]
  const table = (rs, key) => [...groupBy(rs, key).entries()].map(([k, g]) => { const t = cnt(g); return [k, t.created, t.converted, t.conv, t.nc]; }).sort((a, b) => b[1] - a[1] || b[2] - a[2]);

  function build(f) {
    const cur = applyFilters(f), prev = applyFilters(f, prevPeriod(f));
    const T = cnt(cur), P = cnt(prev);
    // Semanas del rango (como el eje de Looker)
    // "Vista" (17/11): por semana como Looker ("Semana 45"), o por día, mes, trimestre o año (js/granular.js).
    const per = (d) => (!f.gran || f.gran === 'semana' || !window.Gran ? 'Semana ' + isoWeek(d) : Gran.label(Gran.key(d, f.gran), f.gran));
    const weeks = uniq(dateRange(f.from, f.to).filter((d) => (!f.days.size || f.days.has(d)) && inSet(f.weekdays, WEEKDAYS[dow(d)])).map(per));
    const byWeek = groupBy(cur, (r) => per(r.d));
    const weekly = weeks.map((w) => { const t = cnt(byWeek.get(w) || []); return [w, t.nc, t.converted, t.conv, t.created]; });
    const byWd = groupBy(cur, (r) => WEEKDAYS[dow(r.d)]);
    const weekday = WEEKDAYS.slice(1).concat('domingo').map((d) => { const t = cnt(byWd.get(d) || []); return [d, t.conv, t.created]; }).filter((r) => r[2] > 0);
    const cuentas = [...groupBy(cur, (r) => r.cuenta + '\u0000' + r.campaign).entries()].map(([k, g]) => { const [a, b] = k.split('\u0000'); const t = cnt(g); return [a, b, t.nc, t.converted, t.conv]; }).sort((a, b) => b[2] - a[2] || b[3] - a[3]);
    const pie = table(cur, 'cuenta').map((r) => [r[0], r[2]]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
    const prevRep = groupBy(prev, 'rep');
    const reps = table(cur, 'rep').map((r) => [r[0], REP_LEAD[r[0]] || null, r[1], r[2], r[3], r[4], cnt(prevRep.get(r[0]) || []).converted]);
    const leads = table(cur, 'lead');
    const prov = table(cur, (r) => r.prov), tipo = table(cur, (r) => r.tipo);
    const states = table(cur.filter((r) => r.st !== '0'), 'st'), cities = table(cur.filter((r) => r.city !== '0'), 'city');
    // Tabla de Looker "State · Ubicación ciudad · Created · Converted · Conversión leads": una fila por State + ciudad.
    // Las filas con State pero ciudad "0" se conservan, como en Looker; la fila "0 / 0" (sin ubicación) va aparte (noState).
    const loc = [...groupBy(cur.filter((r) => r.st !== '0'), (r) => r.st + '\u0000' + r.city).entries()].map(([k, g]) => { const [st, city] = k.split('\u0000'); const t = cnt(g); return [st, city, t.created, t.converted, t.conv]; }).sort((a, b) => b[2] - a[2] || b[3] - a[3]);
    return {
      totals: { created: T.created, converted: T.converted, conv: T.conv, nc: T.nc, prevCreated: P.created, prevConverted: P.converted, prevConv: P.conv, dCreated: dPct(T.created, P.created), dConverted: dPct(T.converted, P.converted), dConv: dPct(T.conv, P.conv) },
      weekly, weekday, cuentas, pie, reps, leads, prov, tipo, states, cities, loc,
      noState: cur.filter((r) => r.st === '0').length, noStateConv: cur.filter((r) => r.st === '0').reduce((s, r) => s + r.conv, 0), noCity: cur.filter((r) => r.city === '0').length, // Looker: State/Ciudad "0" = sin dato
      provCombos: cur.filter((r) => r.prov.length > 1).length, tipoCombos: cur.filter((r) => r.tipo.length > 1).length,
      empty: !cur.length,
      records: {
        title: `Registros Fastgem Leads · ${f.from} a ${f.to}`,
        cols: ['Fecha', 'Cuentas', 'Campaign', 'Lead Rep', 'Rep', 'Proveedor', 'Tipo de llamada', 'State', 'Ubicación ciudad', 'Created', 'Converted', 'No converted'],
        rows: cur.map((r) => [r.d, r.cuenta, r.campaign, r.lead, r.rep, (r.prov || []).join(', '), (r.tipo || []).join(', '), r.st, r.city, 1, r.conv ? 1 : 0, r.conv ? 0 : 1]),
      },
    };
  }

  // ---------- datos reales ----------
  // Los leads del período cuadran con Looker en cada total, así que la vista se calcula igual; aquí se usan además los
  // valores que Looker trae ya calculados (período anterior y conversión por día de la semana).
  function realView(f) {
    const v = build(f), t = R.totals;
    v.totals = { ...v.totals, prevCreated: t.prevCreated, prevConverted: t.prevConverted, prevConv: (t.prevConverted / t.prevCreated) * 100, dCreated: t.dCreated, dConverted: t.dConverted, dConv: t.dConv };
    v.weekday = R.weekday.map(([d, c]) => [d, c, (v.weekday.find((x) => x[0] === d) || [0, 0, 0])[2]]);
    // Torta tal cual Looker (pedido del usuario 17/11): Looker la calcula con otra agregación y suma 450 (Allitech 339),
    // aunque su tarjeta y su tabla digan 452 (Allitech 341).
    v.pie = R.pie.slice();
    return v;
  }
  const sameSet = (s, arr) => s.size === arr.length && arr.every((x) => s.has(x));
  function matchesReal(f) {
    return f.from === REAL_FROM && f.to === REAL_TO && !f.days.size && f.cuentas.size === CUENTAS.length && sameSet(f.leads, LEADS_DEFAULT) &&
      !f.campaigns.size && !f.reps.size && !f.states.size && !f.cities.size && !f.weekdays.size && !f.provs.size && !f.tipos.size;
  }

  let isRealLoaded = false;
  async function loadRealData(force = false) {
    if (isRealLoaded && !force) return true;
    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos de Fastgem Leads en BD...');
    }
    try {
      const res = await fetch(`/api/etl/fastgem-leads-real${force ? '?refresh=1' : ''}`);
      if (!res.ok) return false;
      const json = await res.json();
      if (json.ok && Array.isArray(json.records) && json.records.length > 0) {
        LEADS_REC.length = 0;
        json.records.forEach((r) => {
          LEADS_REC.push({
            d: r.d,
            cuenta: r.cuenta,
            campaign: r.campaign,
            rep: r.rep,
            lead: r.lead,
            prov: splitRaw(r.prov_raw || '', PROV_NAME),
            tipo: splitRaw(r.tipo_raw || '', TIPO_NAME),
            st: r.st || 'US',
            city: r.city || 'Unknown',
            conv: r.conv || 0
          });
        });
        if (json.maxDate) {
          window.FastgemLeadsModel.anchor = addDays(json.maxDate >= '2026-11-19' ? json.maxDate : '2026-11-20', 1);
        }
        const ctas = [...new Set(LEADS_REC.map((r) => r.cuenta).filter(Boolean))];
        if (ctas.length > 0) {
          CUENTAS.length = 0;
          ctas.sort().forEach((c) => CUENTAS.push(c));
        }
        const cmps = [...new Set(LEADS_REC.map((r) => r.campaign).filter(Boolean))];
        if (cmps.length > 0) {
          CAMPAIGNS.length = 0;
          cmps.sort().forEach((c) => CAMPAIGNS.push(c));
        }
        const lds = [...new Set(LEADS_REC.map((r) => r.lead).filter(Boolean))];
        if (lds.length > 0) {
          LEADS.length = 0;
          lds.sort().forEach((c) => LEADS.push(c));
          LEADS_DEFAULT.length = 0;
          lds.sort().forEach((c) => LEADS_DEFAULT.push(c));
        }
        const rps = [...new Set(LEADS_REC.map((r) => r.rep).filter(Boolean))];
        if (rps.length > 0) {
          REPS.length = 0;
          rps.sort().forEach((c) => REPS.push(c));
        }
        LEADS_REC.forEach((r) => {
          if (r.rep && r.lead) REP_LEAD[r.rep] = r.lead;
        });
        isRealLoaded = true;
        return true;
      }
    } catch (e) {
      console.warn('[FastgemLeadsModel] Error cargando datos de Postgres:', e);
    }
    return false;
  }

  window.Model = window.FastgemLeadsModel;
  window.FastgemLeadsModel = {
    CUENTAS, CAMPAIGNS, LEADS, LEADS_DEFAULT, REPS, REP_LEAD, PROVS, TIPOS, WEEKDAYS,
    STATES: uniq(R.location.map((r) => r[0]).filter((s) => s !== '0')).sort(),
    CITIES: uniq(R.location.map((r) => r[1]).filter((s) => s !== '0')),
    dates: { iso, parse, addDays, dateRange, dow, daysBetween, isoWeek },
    anchor: '2026-11-20', // "hoy": permite rango completo hasta la fecha actual en BD
    realRange: R.range,
    loadRealData,
    isLoaded: () => isRealLoaded,
    view(f) {
      if (isRealLoaded) return { ...build(f), source: 'real_postgres' };
      return matchesReal(f) ? { ...realView(f), source: 'real' } : { ...build(f), source: 'sample' };
    },
  };
})();
