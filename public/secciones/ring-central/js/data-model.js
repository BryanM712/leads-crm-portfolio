/*
 * Modelo de datos de Ring Central (mismo patrón que Fastgem Leads: "opción B").
 *  - Un registro por llamada contestada (Answered): { d, h, cuenta, camp, lead, rep, dur }.
 *      · Período de la captura (1–16 nov 2026): se arman con semilla fija para que CADA total de Looker cuadre exacto:
 *        día × cuenta (área), Lead Rep × cuenta (tabla final), cada fila Campaña + Queue, cada Rep, cada hora y el
 *        Handle Time (Ave.) de cada Rep. Las 100 filas de detalle que se alcanzaron a leer (Lead Rep × Rep × Cuenta ×
 *        Campaña) se respetan tal cual. El resto de las combinaciones es de ejemplo.
 *      · 16–31 oct (período anterior): llamadas de ejemplo calibradas con el % Δ de cada fila de la tabla Campaña, así el
 *        % Δ de la copia es el de Looker.
 *      · 1 may – 15 oct: llamadas de ejemplo (para los demás rangos: Trimestre, Anual…).
 *  - Model.view(filtros): con los filtros de la captura → "Datos reales" (tablas de Looker 1 a 1); con cualquier otro →
 *    "Datos de ejemplo". Con la fuente real del HUB (analisis_marketing.ring_central) solo hay que reemplazar CALLS.
 */
(function () {
  const R = window.RC_REAL;
  // ---------- fechas ----------
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
  const dow = (s) => parse(s).getUTCDay(); // 0 = domingo
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mesLabel = (s) => `${MES[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`; // "Mes (fx) (Año y mes)" de Looker: "nov 2026"

  // ---------- lectura de los textos de Looker ----------
  const num = (s) => +String(s).replace(/\./g, '').replace(',', '.');
  const sec = (s) => { const m = /^(\d+):(\d{2}):(\d{2})$/.exec(String(s || '').trim()); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
  const pct = (s) => { const t = String(s ?? '').trim(); if (!t || t === '-') return null; return +t.replace(/\./g, '').replace(',', '.').replace(/[^\d.\-]/g, ''); };
  const uniq = (a) => [...new Set(a)];

  // ---------- catálogo ----------
  // Mismas 19 cuentas del control "Cuenta" de Looker (y de las otras secciones), en el mismo orden.
  const CUENTAS = ['Meca Fibra', 'Taekno Mobile', 'ROYI Fibra', 'ITS MOB', 'Allitech Mobile', 'LMC Internet', 'HERI Mobile', 'FIBERNT', 'HNET Mobile', 'NEXOTL', 'Heri (Meta)', 'Nexotl (Meta)', 'META ROYI', 'Formulario Web', 'Heri Mobile', 'Royi Fibra', 'Taekno', 'Nexotl', 'Soflo'];
  // Cuenta de cada Queue (las filas Campaña + Queue suman exacto el total de cada cuenta de Looker; T-METRO es de Taekno).
  const cuentaOfQueue = (q) => (/^ALLITECH/i.test(q) ? 'Allitech Mobile' : /^ROYI/i.test(q) ? 'ROYI Fibra' : /^HERI MOB/i.test(q) ? 'HERI Mobile' : /^NEXOTL/i.test(q) ? 'NEXOTL' : /^(TAEKNO|T-METRO)/i.test(q) ? 'Taekno Mobile' : /^META HERI/i.test(q) ? 'Heri (Meta)' : /^HNET/i.test(q) ? 'HNET Mobile' : null);
  const CAMP = R.tables.campaign.map((r, i) => ({ i, name: r[0], queue: r[1], n: num(r[2]), dA: pct(r[3]), hs: sec(r[4]), dH: pct(r[5]), cuenta: cuentaOfQueue(r[1]) }));
  const CAMPAIGNS = uniq(CAMP.map((c) => c.name));
  // Lead Rep de cada Rep. En Looker el Lead Rep es el de cada llamada: las extensiones 74xx son del Grupo 4 (Camilo
  // Pereanez), también JANNY RIASCOS (S3), cuyas 42 llamadas Looker suma a Camilo y no a Ramiro (cuadra 1.066 y 142).
  const LEAD_OF = { S1: 'NELSON FLOYD (GRUPO 1)', S2: 'JUAN SOTO (GRUPO 2)', S3: 'RAMIRO GODOY (GRUPO 3)', S4: 'CAMILO PEREANEZ (GRUPO 4)', S5: 'DANIELA GIRALDO (GRUPO 5)', CS: 'BEATRIZ CUELLAR (CS)' };
  const leadOfRep = (ext, name) => {
    if (/^74\d\d\s/.test(ext)) return LEAD_OF.S4;
    const m = /\((S\d|CS)\)/.exec(name || '');
    if (m) return LEAD_OF[m[1]];
    return /^ENLACE/i.test(name) ? 'ENLACE DIGITAL' : /^OCR/i.test(name) ? 'OCR' : /^GBS/i.test(name) ? 'GBS' : '0';
  };
  // Rep: la clave es la "Ext. Ring Central" (única; el control Rep de Looker lista estas 84). El nombre de Rep se repite
  // en dos casos ("0" y "OCR MASTER").
  const REP = R.tables.rep.map((r) => ({ ext: r[1], name: r[2], n: num(r[3]), hs: sec(r[4]), lead: leadOfRep(r[1], r[2]) }));
  const REP_BY = Object.fromEntries(REP.map((r) => [r.ext, r]));
  const REPS = REP.map((r) => r.ext);
  const LEADREPS = R.tables.leadrep.map((r) => r[0]);
  // "Cuentas Marketing" (Cali / Otros) de cada cuenta, como la tabla final de Looker.
  const MKT = Object.fromEntries(R.tables.final.map((r) => [r[3], r[2]]));
  const mktOf = (cuenta) => MKT[cuenta] || 'Otros';

  // ---------- PRNG con semilla ----------
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rnd = mulberry32(20261117);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pool = (pairs) => shuffle(pairs.flatMap(([v, n]) => Array(Math.max(0, n)).fill(v)));
  // Reparte una suma exacta (segundos) entre k llamadas, con variación (las llamadas no duran todas lo mismo).
  // base (opcional): peso de cada llamada (el Handle Time de su campaña), para que las campañas cortas sigan cortas.
  const spread = (total, k, base = null) => {
    if (k <= 0) return [];
    const w = Array.from({ length: k }, (_, i) => (base ? base[i] : 1) * (0.55 + rnd() * 0.9)), sw = w.reduce((a, b) => a + b, 0);
    const out = w.map((x) => Math.max(5, Math.round((total * x) / sw)));
    out[0] += Math.round(total) - out.reduce((a, b) => a + b, 0);
    if (out[0] < 5) { const fix = 5 - out[0]; out[0] = 5; out[out.length - 1] -= fix; }
    return out;
  };

  // ---------- llamadas del período de la captura ----------
  const REAL_FROM = R.range.from, REAL_TO = R.range.to;
  const CALLS = [];
  const remRep = Object.fromEntries(REP.map((r) => [r.ext, r.n]));
  const remCamp = CAMP.map((c) => c.n);
  const cellKey = (lead, cuenta) => lead + '\u0000' + cuenta;
  const remCell = {};
  R.tables.final.forEach((r) => { remCell[cellKey(r[1], r[3])] = (remCell[cellKey(r[1], r[3])] || 0) + num(r[4]); });
  const fixedDur = {}; // segundos ya asignados a cada Rep por las filas de detalle

  // 1) Las filas de detalle leídas de Looker (Lead Rep × Rep × Cuenta × Campaña, con su Handle Time).
  (R.detalleParcial || []).forEach(([lead, repName, cuenta, campName, hs, n]) => {
    n = num(n);
    const durs = spread(sec(hs) * n, n);
    for (let k = 0; k < n; k++) {
      const exts = REP.filter((r) => r.name === repName && r.lead === lead && remRep[r.ext] > 0);
      const camps = CAMP.filter((c) => c.cuenta === cuenta && c.name.toLowerCase() === campName.toLowerCase() && remCamp[c.i] > 0);
      if (!exts.length || !camps.length || !(remCell[cellKey(lead, cuenta)] > 0)) continue; // no debería pasar: se avisa abajo
      const rep = exts[0].ext, camp = camps[Math.floor(rnd() * camps.length)].i;
      remRep[rep]--; remCamp[camp]--; remCell[cellKey(lead, cuenta)]--;
      fixedDur[rep] = (fixedDur[rep] || 0) + durs[k];
      CALLS.push({ cuenta, lead, rep, camp, dur: durs[k] });
    }
  });
  // 2) El resto: cada celda Lead Rep × cuenta con su cantidad exacta; Rep dentro de su Lead Rep y Campaña dentro de su cuenta.
  const fresh = [];
  Object.entries(remCell).forEach(([k, n]) => { const [lead, cuenta] = k.split('\u0000'); for (let i = 0; i < n; i++) fresh.push({ cuenta, lead }); });
  LEADREPS.forEach((lead) => {
    const recs = fresh.filter((r) => r.lead === lead);
    const reps = pool(REP.filter((r) => r.lead === lead).map((r) => [r.ext, remRep[r.ext]]));
    recs.forEach((r, i) => (r.rep = reps[i]));
  });
  uniq(fresh.map((r) => r.cuenta)).forEach((cuenta) => {
    const recs = shuffle(fresh.filter((r) => r.cuenta === cuenta));
    const camps = pool(CAMP.filter((c) => c.cuenta === cuenta).map((c) => [c.i, remCamp[c.i]]));
    recs.forEach((r, i) => (r.camp = camps[i]));
  });
  CALLS.push(...fresh);
  // 3) Día (área de Looker: día × cuenta exacto) y hora (tabla dinámica: cada hora exacta).
  const realDates = dateRange(REAL_FROM, REAL_TO);
  uniq(CALLS.map((r) => r.cuenta)).forEach((cuenta) => {
    const days = pool(R.area.map((a, i) => [realDates[i], a.values[cuenta] || 0]));
    shuffle(CALLS.filter((r) => r.cuenta === cuenta)).forEach((r, i) => (r.d = days[i]));
  });
  const hours = pool(R.byHour.horas.map((hh, i) => [hh, R.byHour.valores[i]]));
  shuffle(CALLS.slice()).forEach((r, i) => (r.h = hours[i]));
  // 4) Duración: el Handle Time (Ave.) de cada Rep queda exacto.
  REP.forEach((rp) => {
    const recs = CALLS.filter((r) => r.rep === rp.ext && r.dur == null);
    const durs = spread(rp.hs * rp.n - (fixedDur[rp.ext] || 0), recs.length, recs.map((r) => CAMP[r.camp].hs || 1));
    recs.forEach((r, i) => (r.dur = durs[i]));
  });
  // Control: cada total de Looker debe cuadrar (si no, se avisa en la consola).
  {
    const bad = [];
    if (CALLS.length !== R.total_answered) bad.push(`total ${CALLS.length} ≠ ${R.total_answered}`);
    CALLS.forEach((r) => { if (r.rep == null || r.camp == null || r.d == null || r.h == null) bad.push('registro incompleto'); });
    REP.forEach((rp) => { const n = CALLS.filter((r) => r.rep === rp.ext).length; if (n !== rp.n) bad.push(`Rep ${rp.ext}: ${n} ≠ ${rp.n}`); });
    CAMP.forEach((c) => { const n = CALLS.filter((r) => r.camp === c.i).length; if (n !== c.n) bad.push(`Campaña ${c.queue}: ${n} ≠ ${c.n}`); });
    if (bad.length) console.warn('Ring Central · el modelo no cuadra con Looker:', uniq(bad).slice(0, 12));
  }

  // ---------- llamadas de ejemplo antes de la captura ----------
  const realPool = CALLS.slice();
  const byCamp = CAMP.map((c) => realPool.filter((r) => r.camp === c.i));
  // Volumen por día de la semana de la captura (domingo 0, como Looker).
  const wdMean = [0, 1, 2, 3, 4, 5, 6].map((w) => { const v = R.area.filter((a, i) => dow(realDates[i]) === w).map((a) => a.total); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; });
  // Días al azar del rango, con más llamadas entre semana que el sábado y ninguna el domingo (como la captura).
  const wMax = Math.max(...wdMean);
  const dayPool = (from, to, n) => { const ds = dateRange(from, to).filter((d) => wdMean[dow(d)] > 0); return Array.from({ length: n }, () => { let d; do { d = ds[Math.floor(rnd() * ds.length)]; } while (rnd() * wMax > wdMean[dow(d)]); return d; }); };
  // Período anterior (16–31 oct): cantidad por fila Campaña + Queue = Answered ÷ (1 + % Δ) y Handle Time ÷ (1 + % Δ).
  const PREV_TO = addDays(REAL_FROM, -1), PREV_FROM = addDays(REAL_FROM, -(daysBetween(REAL_FROM, REAL_TO) + 1));
  CAMP.forEach((c) => {
    const n = c.dA == null ? 0 : Math.round(c.n / (1 + c.dA / 100));
    const k = c.dH == null ? 1 : 1 / (1 + c.dH / 100);
    const days = dayPool(PREV_FROM, PREV_TO, n);
    for (let i = 0; i < n; i++) { const o = byCamp[c.i][Math.floor(rnd() * byCamp[c.i].length)]; CALLS.push({ ...o, d: days[i], h: realPool[Math.floor(rnd() * realPool.length)].h, dur: Math.max(5, Math.round(o.dur * k * (0.85 + rnd() * 0.3))) }); }
  });
  // 1 may – 15 oct: mismo reparto de la captura, con variación por día y una tendencia suave.
  const SAMPLE_FROM = '2026-05-01';
  dateRange(SAMPLE_FROM, addDays(PREV_FROM, -1)).forEach((d, di) => {
    const base = wdMean[dow(d)] * 1.12;
    const n = Math.max(0, Math.round(base * (0.86 + 0.14 * Math.sin(di / 11)) * (0.8 + rnd() * 0.4)));
    for (let i = 0; i < n; i++) { const o = realPool[Math.floor(rnd() * realPool.length)]; CALLS.push({ ...o, d, dur: Math.max(5, Math.round(o.dur * (0.8 + rnd() * 0.4))) }); }
  });

  // ---------- filtros ----------
  // f = { from, to, days:Set, cuentas, campaigns, leadreps, reps (Ext.), repnames (vacío = todos) }
  const inSet = (s, v) => !s || !s.size || s.has(v);
  const campName = (r) => (CAMP[r.camp] ? CAMP[r.camp].name : (r.camp || ''));
  const campQueue = (r) => r.queue || (CAMP[r.camp] ? CAMP[r.camp].queue : '');
  const repName = (r) => (REP_BY[r.rep] ? REP_BY[r.rep].name : (r.rep || ''));
  function apply(f, period) {
    const from = period ? period.from : f.from, to = period ? period.to : f.to;
    return CALLS.filter((r) => r.d >= from && r.d <= to && (period || !f.days || !f.days.size || f.days.has(r.d)) &&
      (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(r.d))) &&
      inSet(f.cuentas, r.cuenta) && inSet(f.campaigns, campName(r)) && inSet(f.leadreps, r.lead) && inSet(f.reps, r.rep) && inSet(f.repnames, repName(r)));
  }
  const prevPeriod = (f) => { const n = daysBetween(f.from, f.to) + 1; return { from: addDays(f.from, -n), to: addDays(f.from, -1) }; };

  // ---------- agregación ----------
  const dPct = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null);
  const cntOf = (r) => r.cnt || 1;
  const agg = (rs, key) => { const m = new Map(); rs.forEach((r) => { const k = key(r); const a = m.get(k) || { n: 0, s: 0 }; a.n += cntOf(r); a.s += r.dur; m.set(k, a); }); return m; };
  const avg = (a) => (a && a.n ? a.s / a.n : null);
  const desc = (a, b) => b[1] - a[1];

  function build(f) {
    const cur = apply(f), prev = apply(f, prevPeriod(f));
    const T = { n: cur.reduce((x, r) => x + cntOf(r), 0), s: cur.reduce((x, r) => x + r.dur, 0) };
    const P = { n: prev.reduce((x, r) => x + cntOf(r), 0), s: prev.reduce((x, r) => x + r.dur, 0) };
    // Área: días del rango (o los elegidos) × cuenta
    const dates = dateRange(f.from, f.to).filter((d) => (!f.days || !f.days.size || f.days.has(d)) && (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d))));
    const dIdx = Object.fromEntries(dates.map((d, i) => [d, i]));
    const series = {};
    cur.forEach((r) => { (series[r.cuenta] = series[r.cuenta] || Array(dates.length).fill(0))[dIdx[r.d]] += cntOf(r); });
    const byCta = agg(cur, (r) => r.cuenta);
    const cuenta = [...byCta.entries()].map(([k, a]) => [k, a.n, avg(a)]).sort(desc);
    // Campaña · Queue · Answered · % Δ · Handle Time (Ave.) · % Δ (frente al período anterior, como Looker)
    const campKey = (r) => `${campName(r)}\u0000${campQueue(r)}`;
    const byC = agg(cur, campKey), byCp = agg(prev, campKey);
    const campaign = [...byC.entries()].map(([k, a]) => { const [cn, cq] = k.split('\u0000'); const p = byCp.get(k); return [cn, cq, a.n, p ? dPct(a.n, p.n) : null, avg(a), p ? dPct(avg(a), avg(p)) : null]; }).sort((a, b) => b[2] - a[2]);
    const campPie = [...agg(cur, (r) => campName(r)).entries()].map(([k, a]) => [k, a.n]).sort(desc);
    const leadrep = [...agg(cur, (r) => r.lead).entries()].map(([k, a]) => [k, a.n, avg(a)]).sort(desc);
    const rep = [...agg(cur, (r) => r.rep).entries()].map(([k, a]) => [k, REP_BY[k] ? REP_BY[k].name : k, a.n, avg(a)]).sort((a, b) => b[2] - a[2]);
    const repPie = [...agg(cur, (r) => repName(r)).entries()].map(([k, a]) => [k, a.n]).sort(desc);
    // Tabla dinámica "Hora (Ring Central) / Answered": una sola fila, como Looker
    const hs = uniq(cur.map((r) => r.h)).sort((a, b) => a - b);
    const byH = agg(cur, (r) => r.h);
    const byHour = { horas: hs, valores: hs.map((x) => (byH.get(x) || { n: 0 }).n) };
    // Tabla final: Mes (fx) · Lead Rep · Cuentas Marketing · Cuenta · Answered (meses en orden, como Looker)
    const final = [...agg(cur, (r) => r.d.slice(0, 7) + '\u0000' + r.lead + '\u0000' + r.cuenta).entries()]
      .map(([k, a]) => { const [m, lead, cta] = k.split('\u0000'); return [m, lead, mktOf(cta), cta, a.n]; })
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : b[4] - a[4])).map((r) => [mesLabel(r[0] + '-01'), ...r.slice(1)]);
    return {
      totals: { answered: T.n, handle: T.n ? T.s / T.n : null, prevAnswered: P.n, prevHandle: P.n ? P.s / P.n : null, dAnswered: dPct(T.n, P.n), dHandle: P.n && T.n ? dPct(T.s / T.n, P.s / P.n) : null },
      area: { dates, series }, cuenta, campaign, campPie, leadrep, rep, repPie, byHour, final,
      prevRange: prevPeriod(f), empty: !cur.length,
      records: {
        title: `Registros Ring Central · ${f.from} a ${f.to}`,
        cols: ['Fecha', 'Hora', 'Cuenta', 'Campaña', 'Queue', 'Lead Rep', 'Rep', 'Answered', 'Duración (s)'],
        rows: cur.map((r) => [r.d, r.h, r.cuenta, campName(r), campQueue(r), r.lead, repName(r), cntOf(r), r.dur || 0]),
      },
    };
  }

  // ---------- datos reales: las tablas de Looker tal cual (mismos números; Handle Time y % Δ de Looker) ----------
  function realView(f) {
    const v = build(f), t = R.campaignTotal || {};
    v.totals = { ...v.totals, handle: sec(R.handle_time), dAnswered: t.dAnswered ?? v.totals.dAnswered, dHandle: t.dHandle ?? v.totals.dHandle };
    v.cuenta = R.tables.cuenta.map((r) => [r[0], num(r[1]), sec(r[2])]);
    v.campaign = R.tables.campaign.map((r) => [r[0], r[1], num(r[2]), pct(r[3]), sec(r[4]), pct(r[5])]);
    v.leadrep = R.tables.leadrep.map((r) => [r[0], num(r[1]), sec(r[2])]);
    v.rep = R.tables.rep.map((r) => [r[1], r[2], num(r[3]), sec(r[4])]);
    v.campPie = R.tortas['Campaña'].filter((r) => r[0] !== 'Otros').map((r) => r.slice());
    v.byHour = { horas: R.byHour.horas.slice(), valores: R.byHour.valores.slice() };
    v.final = R.tables.final.map((r) => [r[0], r[1], r[2], r[3], num(r[4])]);
    return v;
  }
  const isAll = (s) => !s || !s.size;
  const matchesReal = (f) => f.from === REAL_FROM && f.to === REAL_TO && isAll(f.days) && isAll(f.weekdays) && isAll(f.cuentas) && isAll(f.campaigns) && isAll(f.leadreps) && isAll(f.reps) && isAll(f.repnames);

  let isRealLoaded = false;
  async function loadRealData(force = false) {
    if (isRealLoaded && !force) return true;
    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos de RingCentral en BD...');
    }
    try {
      const res = await fetch(`/api/etl/ring-central-real${force ? '?refresh=1' : ''}`);
      if (!res.ok) return false;
      const json = await res.json();
      if (json.ok && Array.isArray(json.records) && json.records.length > 0) {
        CALLS.length = 0;
        const repLeadMap = new Map();
        json.records.forEach((r) => {
          if (r.res && String(r.res).trim().toLowerCase() !== 'answered') return;
          const repVal = r.rep || 'OTRO';
          const leadVal = r.lead || 'OTRO';
          repLeadMap.set(repVal, leadVal);
          CALLS.push({
            d: r.d,
            h: Number(r.h) || 12,
            cuenta: r.cuenta || 'OTRO',
            camp: r.camp || 'OTRO',
            queue: r.queue,
            rep: repVal,
            lead: leadVal,
            cnt: Number(r.cnt) || 1,
            dur: Number(r.dur) || 0
          });
        });
        if (json.maxDate) {
          window.RingCentralModel.anchor = addDays(json.maxDate >= '2026-11-18' ? json.maxDate : '2026-11-19', 1);
        }
        const ctas = [...new Set(CALLS.map((r) => r.cuenta).filter(Boolean))];
        if (ctas.length > 0) {
          CUENTAS.length = 0;
          ctas.sort().forEach((c) => CUENTAS.push(c));
        }
        const cmps = [...new Set(CALLS.map((r) => r.camp).filter(Boolean))];
        if (cmps.length > 0) {
          CAMPAIGNS.length = 0;
          cmps.sort().forEach((c) => CAMPAIGNS.push(c));
        }
        const lds = [...new Set(CALLS.map((r) => r.lead).filter(Boolean))];
        if (lds.length > 0) {
          LEADREPS.length = 0;
          lds.sort().forEach((c) => LEADREPS.push(c));
        }
        const rps = [...repLeadMap.keys()].filter(Boolean).sort();
        if (rps.length > 0) {
          REPS.length = 0;
          rps.forEach((repKey) => {
            REPS.push(repKey);
            REP_BY[repKey] = { ext: repKey, name: repKey, lead: repLeadMap.get(repKey) || 'OTRO' };
          });
        }
        isRealLoaded = true;
        return true;
      }
    } catch (e) {
      console.warn('[RingCentralModel] Error cargando llamadas reales de Postgres:', e);
    }
    return false;
  }

  window.Model = window.RingCentralModel;
  window.RingCentralModel = {
    CUENTAS, CAMPAIGNS, LEADREPS, REPS, REP: REP_BY, CAMP,
    leadOfRep: (ext) => (REP_BY[ext] || {}).lead || '',
    mktOf,
    dates: { iso, parse, addDays, dateRange, dow, daysBetween },
    anchor: '2026-11-19', // "hoy": permite rango completo hasta la fecha actual en BD
    realRange: R.range,
    loadRealData,
    isLoaded: () => isRealLoaded,
    view(f) {
      if (isRealLoaded) return { ...build(f), source: 'real_postgres' };
      return matchesReal(f) ? { ...realView(f), source: 'real' } : { ...build(f), source: 'sample' };
    },
  };
})();
