/*
 * Modelo de datos de la copia de Team Sales.
 *  - CATALOG: líderes, asociados, cuentas y vendedores.
 *  - SAMPLE:  registros de ejemplo (día × vendedor × cuenta), generados con semilla fija.
 *  - Model.view(tab, filters): devuelve el "view model" de cada subpestaña.
 *      · Si los filtros coinciden con el estado capturado en Looker → datos reales (REAL).
 *      · Si no → se recalcula sobre SAMPLE y se marca como "datos de ejemplo".
 * Cuando exista la fuente real, solo hay que reemplazar SAMPLE por los registros reales
 * (mismo formato de registro) y quitar la rama REAL.
 */
(function () {
  // ---------- utilidades de fecha ----------
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
  const dow = (s) => parse(s).getUTCDay(); // 0 = domingo

  // ---------- catálogo ----------
  // Las fotos de los líderes vienen de usuarios.foto_url (Cruce de Datos / login),
  // no de archivos estáticos. Si el usuario del Cruce no tiene foto, se muestra
  // la inicial como avatar y punto. Ver registerDynamicLeader en loadRealData.
  const LEADERS = [
    { id: 'G1', name: 'NELSON FLOYD (GRUPO 1)', short: 'Nelson Floyd', group: 'Team leader G1', country: 'CO', suffix: 'S1', photo: null },
    { id: 'G2', name: 'OLMEDO DAVILA (GRUPO 2)', short: 'Olmedo Davila', group: 'Team leader G2', country: 'CO', suffix: 'S2', photo: null },
    { id: 'G3', name: 'RAMIRO GODOY (GRUPO 3)', short: 'Ramiro Godoy', group: 'Team leader G3', country: 'CO', suffix: 'S3', photo: null },
    { id: 'G4', name: 'HENRY ANGULO (GRUPO 4)', short: 'Henry Angulo', group: 'Team leader G4', country: 'CO', suffix: 'S4', photo: null },
    { id: 'G5', name: 'DANIELA GIRALDO (GRUPO 5)', short: 'Daniela Giraldo', group: 'Team leader G5', country: 'CO', suffix: 'S5', photo: null },
  ];
  const ASSOCIATES = [
    { id: 'GBS', name: 'GBS', full: 'Global Business Services', country: 'SV', countryName: 'Salvador', logo: '/img/asociados/GBS.png' },
    { id: 'OCR', name: 'OCR', full: 'OCR Call Center', country: 'SV', countryName: 'Salvador', logo: '/img/asociados/OCR.png' },
    { id: 'ENLACE', name: 'Enlace Digital', full: 'Enlace Digital', country: 'VE', countryName: 'Venezuela', logo: '/img/asociados/ENLACE.png' },
  ];
  const CUENTAS = ['Meca Fibra', 'Taekno Mobile', 'ROYI Fibra', 'ITS MOB', 'Allitech Mobile', 'LMC Internet', 'HERI Mobile', 'FIBERNT', 'HNET Mobile', 'NEXOTL', 'Heri (Meta)', 'Nexotl (Meta)', 'META ROYI', 'Formulario Web', 'Heri Mobile', 'Royi Fibra', 'Taekno', 'Nexotl', 'Soflo'];

  // reparto de llamadas y conversión por cuenta (calibrado con los datos reales)
  const CUENTA_MIX = [
    ['Allitech Mobile', 0.735, 0.082], ['ROYI Fibra', 0.181, 0.054], ['HERI Mobile', 0.041, 0.052], ['NEXOTL', 0.022, 0.064],
    ['Heri (Meta)', 0.012, 0], ['Taekno Mobile', 0.009, 0], ['HNET Mobile', 0.0004, 0], ['Soflo', 0.0002, 0],
  ];

  // ---------- PRNG con semilla ----------
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rnd = mulberry32(20261111);
  const noise = (k) => 1 + (rnd() * 2 - 1) * k;
  const binom = (n, p) => { let s = 0; for (let i = 0; i < n; i++) if (rnd() < p) s++; return s; };

  // ---------- vendedores ----------
  const REPS = [];
  // Grupo 1: los 20 vendedores reales (totales del período de referencia)
  window.REAL.personas.reps.forEach(([name, ans, ven, cli, ave, color]) => {
    REPS.push({ id: name, name, lead: 'G1', color, base: ans / 12, conv: ans ? ven / ans : 0, cliRatio: ven ? cli / ven : 0.7, ave, add: 0.245 });
  });
  const genReps = (lead, suffix, n, totalAns, conv, ave, add) => {
    for (let i = 1; i <= n; i++) {
      const name = `ASESOR ${String(i).padStart(2, '0')} (${suffix})`;
      REPS.push({ id: `${lead}-${i}`, name, lead, color: null, base: (totalAns / n / 12) * noise(0.35), conv: conv * noise(0.4), cliRatio: 0.72, ave: ave * noise(0.15), add });
    }
  };
  genReps('G3', 'S3', 18, 1103, 0.093, 812, 0.233);
  genReps('G5', 'S5', 17, 1662, 0.078, 648, 0.30);
  genReps('G2', 'S2', 12, 0, 0, 0, 0); // sin actividad en el período (igual que Looker)
  genReps('G4', 'S4', 10, 0, 0, 0, 0);
  genReps('GBS', 'GBS', 7, 88, 0.023, 772, 0);
  genReps('OCR', 'OCR', 5, 220, 0.032, 567, 0);
  genReps('ENLACE', 'ENL', 6, 760, 0.017, 680, 0.077);
  genReps('OTROS', 'OTR', 3, 189, 0.01, 600, 0);

  // ---------- registros de ejemplo ----------
  const SAMPLE_FROM = '2026-07-15';
  const SAMPLE_TO = '2026-11-10';
  const SAMPLE = [];
  const weekdayFactor = [0, 1, 1.05, 0.98, 1.02, 0.95, 0.22]; // dom..sáb
  dateRange(SAMPLE_FROM, SAMPLE_TO).forEach((d, di) => {
    const wf = weekdayFactor[dow(d)];
    if (!wf) return;
    const trend = 0.9 + 0.1 * Math.sin(di / 9);
    REPS.forEach((r) => {
      if (!r.base) return;
      if (rnd() < 0.06) return; // ausencias
      const ans = Math.round(r.base * wf * trend * noise(0.45));
      if (ans <= 0) return;
      let left = ans;
      CUENTA_MIX.forEach(([cuenta, share, cconv], ci) => {
        let a = ci === CUENTA_MIX.length - 1 ? left : Math.min(left, Math.round(ans * share * noise(0.3)));
        if (a <= 0) return;
        left -= a;
        const p = Math.min(0.6, r.conv * (cconv ? cconv / 0.075 : 0));
        const ven = binom(a, p);
        const cli = Math.min(ven, Math.round(ven * r.cliRatio * noise(0.2)));
        const dur = Math.round(a * r.ave * noise(0.2));
        const add = binom(ven, r.add);
        SAMPLE.push({ d, cuenta, lead: r.lead, rep: r.id, ans: a, ven, cli, dur, add });
      });
    });
  });

  // ---------- agregación ----------
  function agg(recs) {
    const o = { ans: 0, ven: 0, cli: 0, dur: 0, add: 0, reps: new Set(), rcReps: new Set(), days: new Set(), repDays: new Map() };
    recs.forEach((r) => {
      o.ans += r.ans; o.ven += r.ven; o.cli += r.cli; o.dur += r.dur; o.add += r.add;
      o.reps.add(r.rep);
      if (r.ans > 0) o.rcReps.add(r.rep);
      o.days.add(r.d);
      if (!o.repDays.has(r.d)) o.repDays.set(r.d, new Set());
      o.repDays.get(r.d).add(r.rep);
    });
    return o;
  }
  function metrics(a) {
    const nReps = a.reps.size, nRcReps = a.rcReps ? a.rcReps.size : nReps, nDays = a.days.size;
    let repDaySum = 0; a.repDays.forEach((s) => (repDaySum += s.size));
    return {
      answered: a.ans,
      ventas: a.ven,
      clientes: a.cli,
      conv: a.ans ? (a.ven / a.ans) * 100 : 0,
      convCustom: a.ans ? (a.cli / a.ans) * 100 : 0,
      callsSales: a.cli ? a.ans / a.cli : 0,
      aveCall: a.ans ? a.dur / a.ans : 0,
      callsAgent: nRcReps ? a.ans / nRcReps : 0,
      salesAgent: nRcReps ? a.ven / nRcReps : 0,
      aveAnswered: nDays ? a.ans / nDays : 0,
      aveRep: nDays ? repDaySum / nDays : 0,
      reps: nReps,
      rcReps: nRcReps,
      empty: a.ans === 0,
    };
  }
  const withDelta = (cur, prev, keys) => { const o = {}; keys.forEach((k) => (o[k] = { v: cur[k], d: cur[k] - prev[k], empty: cur.empty })); return o; };
  const groupBy = (recs, key) => { const m = new Map(); recs.forEach((r) => { const k = typeof key === 'function' ? key(r) : r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return m; };

  // ---------- filtros ----------
  // filters = { from, to, days:Set, cuentas:Set, leads:Set, reps:Set, weekdays:Set }
  function applyFilters(f, period) {
    const from = period ? period.from : f.from, to = period ? period.to : f.to;
    return SAMPLE.filter((r) =>
      r.d >= from && r.d <= to &&
      (period || !f.days.size || f.days.has(r.d)) &&
      (!f.cuentas.size || f.cuentas.has(r.cuenta)) &&
      (!f.leads || !f.leads.size || f.leads.has(r.lead)) &&
      (!f.reps || !f.reps.size || f.reps.has(r.rep)) &&
      (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(r.d))) &&
      (!f.scope || f.scope.has(r.lead))
    );
  }
  const prevPeriod = (f) => { const n = daysBetween(f.from, f.to) + 1; return { from: addDays(f.from, -n), to: addDays(f.from, -1) }; };

  // ---------- view models desde SAMPLE ----------
  const COL_LEADS = new Set(['G1', 'G2', 'G3', 'G4', 'G5']);
  const REP_META = new Map();

  function parseGroupInfo(leadRepStr, fallbackName = '') {
    const raw = String(leadRepStr || fallbackName || '').trim();
    if (!raw || raw.toUpperCase() === 'OTRO') {
      return { id: 'OTRO', name: 'OTRO', short: 'OTRO', group: 'Sin cruce de usuario', country: 'CO', suffix: 'OTR', photo: null };
    }
    const mNum = /GRUPO\s*(\d+)/i.exec(raw);
    if (mNum) {
      const n = mNum[1];
      const base = raw.replace(/\s*\(.*\)$/, '').trim();
      const short = base ? base.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : `Grupo ${n}`;
      // Sin foto hardcodeada: se rellenará con usuarios.foto_url desde /api/etl/team-leaders-ventas.
      return { id: `G${n}`, name: raw, short, group: `Team leader G${n}`, country: 'CO', suffix: `S${n}`, photo: null };
    }
    const mPar = /\(([^)]+)\)/.exec(raw);
    const tag = mPar ? mPar[1].replace(/GRUPO\s*/i, '').trim() : raw.slice(0, 6).toUpperCase().replace(/\s+/g, '');
    const id = 'TL_' + tag.replace(/[^A-Z0-9]/gi, '_').toUpperCase();
    const base = raw.replace(/\s*\(.*\)$/, '').trim();
    const short = (fallbackName || base || raw).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    return { id, name: raw, short, group: mPar ? `Team leader ${mPar[1].trim()}` : 'Team leader Ventas', country: 'CO', suffix: tag, photo: null };
  }

  function sampleView(tab, f) {
    const cur = applyFilters(f);
    const prev = applyFilters(f, prevPeriod(f));
    const mc = metrics(agg(cur)), mp = metrics(agg(prev));
    const dates = [...new Set(cur.map((r) => r.d))].sort();
    const daily = (fields) => {
      const byDay = groupBy(cur, 'd');
      const out = { dates };
      fields.forEach((k) => (out[k] = dates.map((d) => metrics(agg(byDay.get(d) || []))[k])));
      return out;
    };

    if (tab === 'cuenta') {
      const byC = groupBy(cur, 'cuenta');
      const byCuenta = [...byC.entries()].map(([name, rs]) => { const m = metrics(agg(rs)); return [name, m.clientes, m.answered, m.ventas, m.conv, m.aveCall]; }).sort((a, b) => b[2] - a[2]);
      return {
        kpis: withDelta(mc, mp, ['answered', 'ventas', 'conv', 'aveCall', 'callsSales']),
        daily: daily(['answered', 'ventas', 'conv', 'aveCall', 'callsSales']),
        byCuenta,
        totals: { clientes: mc.clientes, answered: mc.answered, ventas: mc.ventas },
        empty: mc.empty,
      };
    }
    if (tab === 'grupo') {
      const allDates = dateRange(f.from, f.to).filter((d) => (!f.days.size || f.days.has(d)) && (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d))));
      const byLead = groupBy(cur, 'lead');
      const areaMetrics = ['ventas', 'answered', 'clientes', 'callsSales', 'aveCall', 'conv', 'convCustom', 'salesAgent', 'callsAgent'];
      const area = { dates: allDates, series: {}, byMetric: {} };
      areaMetrics.forEach((mk) => (area.byMetric[mk] = {}));
      const byLeader = {};
      [...byLead.entries()].filter(([id]) => COL_LEADS.has(id)).forEach(([id, rs]) => {
        const bd = groupBy(rs, 'd');
        const dayM = allDates.map((d) => metrics(agg(bd.get(d) || [])));
        areaMetrics.forEach((mk) => {
          area.byMetric[mk][id] = dayM.map((dm) => dm[mk]);
        });
        area.series[id] = area.byMetric.ventas[id];
        const m = metrics(agg(rs));
        byLeader[id] = { ...m, callsAgentX: m.callsAgent, salesAgentX: m.salesAgent };
      });
      return {
        kpis: withDelta(mc, mp, ['aveCall', 'answered', 'callsSales', 'clientes', 'ventas', 'conv', 'convCustom', 'salesAgent', 'callsAgent']),
        area, daily: daily(['answered', 'ventas', 'conv', 'convCustom', 'aveCall', 'callsSales', 'clientes', 'salesAgent', 'callsAgent']), byLeader, total: mc, empty: mc.empty,
      };
    }
    if (tab === 'cali' || tab === 'asoc') {
      const keys = ['answered', 'aveCall', 'callsAgent', 'ventas', 'callsSales', 'salesAgent', 'conv', 'convCustom'];
      const card = (pred) => { const a = metrics(agg(cur.filter(pred))), b = metrics(agg(prev.filter(pred))); if (a.empty) return null; const o = {}; keys.forEach((k) => (o[k] = [a[k], a[k] - b[k]])); return o; };
      const caliOnly = new Set([...COL_LEADS].filter((id) => id !== 'OTRO'));
      const selCali = f.leads && f.leads.size ? new Set([...f.leads].filter((id) => caliOnly.has(id))) : caliOnly;
      const selAsoc = f.asoc && f.asoc.size ? new Set([...f.asoc]) : new Set(['GBS', 'OCR', 'ENLACE']);
      if (tab === 'cali') {
        const leaders = {};
        LEADERS.forEach((l) => {
          const c = card((r) => r.lead === l.id);
          leaders[l.id] = c || null;
        });
        return { leaders, resCol: card((r) => selCali.has(r.lead)), empty: mc.empty };
      }
      const cards = {};
      ASSOCIATES.forEach((a) => (cards[a.id] = card((r) => r.lead === a.id)));
      cards.RES_ASOC = card((r) => selAsoc.has(r.lead));
      cards.RES_COL = card((r) => selCali.has(r.lead));
      cards.RES_GENERAL = card((r) => selCali.has(r.lead) || selAsoc.has(r.lead));
      return { cards, empty: mc.empty };
    }
    if (tab === 'personas') {
      const byRep = groupBy(cur, 'rep');
      const leadFromRecords = (rs, id) => {
        if (id === 'OTRO') return 'OTRO';
        if (REP_META.has(id)) return REP_META.get(id).lead;
        const counts = new Map();
        rs.forEach((r) => { if (r.lead) counts.set(r.lead, (counts.get(r.lead) || 0) + (r.ven || 1)); });
        if (counts.size) return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const m = /\(\s*S\s*(\d)\s*\)\s*$/i.exec(id || '');
        if (m) return 'G' + m[1];
        return 'OTRO';
      };
      const prevByRep = groupBy(prev, 'rep');
      const reps = [...byRep.entries()].map(([id, rs]) => {
        const m = metrics(agg(rs));
        const pm = metrics(agg(prevByRep.get(id) || []));
        const r = REPS.find((x) => x.id === id) || { name: id, lead: leadFromRecords(rs, id), color: null };
        return { name: r.name, lead: leadFromRecords(rs, id) || r.lead, color: r.color, answered: m.answered, ventas: m.ventas, clientes: m.clientes, aveCall: m.aveCall, prev: pm };
      });
      const allDates = dateRange(f.from, f.to).filter((d) => (!f.days || !f.days.size || f.days.has(d)) && (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d))));
      const bd = groupBy(cur, 'd');
      const d14 = { dates: allDates, callsAgent: [], answered: [], reps: [] };
      allDates.forEach((d) => { const rs = bd.get(d); if (!rs) { d14.callsAgent.push(null); d14.answered.push(null); d14.reps.push(null); return; } const m = metrics(agg(rs)); d14.callsAgent.push(m.callsAgent); d14.answered.push(m.answered); d14.reps.push(m.reps); });
      return {
        kpis: withDelta(mc, mp, ['answered', 'ventas', 'clientes', 'conv', 'convCustom', 'callsSales', 'aveCall', 'aveAnswered', 'aveRep', 'callsAgent']),
        reps, daily: daily(['answered', 'ventas', 'clientes', 'conv', 'convCustom', 'callsSales', 'aveCall']), daily14: d14, empty: mc.empty,
      };
    }
  }

  // ---------- view models desde REAL ----------
  function realView(tab) {
    const R = window.REAL;
    if (tab === 'cuenta') return { ...R.cuenta, empty: false };
    if (tab === 'grupo') return { ...R.grupo, empty: false };
    if (tab === 'cali') return { leaders: R.cali.leaders, empty: false };
    if (tab === 'asoc') return { cards: R.asoc.cards, empty: false };
    if (tab === 'personas') {
      const p = R.personas;
      return { ...p, reps: p.reps.map(([name, answered, ventas, clientes, aveCall, color]) => ({ name, lead: 'G1', color, answered, ventas, clientes, aveCall })), empty: false };
    }
  }

  const sameSet = (set, arr) => set.size === arr.length && arr.every((x) => set.has(x));
  function matchesReal(tab, f) {
    const R = window.REAL;
    if (f.from !== R.range.from || f.to !== R.range.to || f.days.size || (f.weekdays && f.weekdays.size) || f.cuentas.size !== CUENTAS.length) return false;
    if ((tab === 'cali' || tab === 'asoc') && ((f.leads && f.leads.size) || (f.asoc && f.asoc.size))) return false;
    const sig = R[tab].signature;
    if (sig.leads && !sameSet(f.leads || new Set(), sig.leads)) return false;
    if (sig.reps && !sameSet(f.reps || new Set(), sig.reps)) return false;
    if (sig.weekdays && !sameSet(f.weekdays || new Set(), sig.weekdays)) return false;
    return true;
  }

  // Mapeo nombre_completo_lead_rep → id interno (G1..G5 / TL_* / OTRO).
  const LEAD_NAME_TO_ID = (() => {
    const m = new Map();
    LEADERS.forEach((l) => m.set(l.name, l.id));
    m.set('GBS MASTER', 'GBS');
    m.set('OCR MASTER', 'OCR');
    m.set('ENLACE DIGITAL MASTER', 'ENLACE');
    m.set('OTRO', 'OTRO');
    return m;
  })();

  function registerDynamicLeader(rawLeadName, leaderObj = null) {
    const clean = String(rawLeadName || '').trim() || 'OTRO';
    if (LEAD_NAME_TO_ID.has(clean)) {
      const id = LEAD_NAME_TO_ID.get(clean);
      if (leaderObj) {
        const existing = LEADERS.find((l) => l.id === id);
        if (existing) {
          existing.name = clean;
          existing.short = leaderObj.nombre ? leaderObj.nombre.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : existing.short;
          if (leaderObj.foto_thumb_url || leaderObj.foto_url) existing.photo = leaderObj.foto_thumb_url || leaderObj.foto_url;
          existing.isConfiguredTeamLeader = true;
        }
      }
      return id;
    }
    const info = parseGroupInfo(clean, leaderObj ? leaderObj.nombre : '');
    let target = LEADERS.find((l) => l.id === info.id);
    if (target) {
      if (leaderObj) {
        target.name = clean;
        target.short = info.short;
        if (leaderObj.foto_thumb_url || leaderObj.foto_url) target.photo = leaderObj.foto_thumb_url || leaderObj.foto_url;
        target.isConfiguredTeamLeader = true;
      }
      LEAD_NAME_TO_ID.set(clean, target.id);
      return target.id;
    }
    const newLeader = {
      id: info.id,
      name: clean,
      short: info.short,
      group: info.group,
      country: info.country || 'CO',
      suffix: info.suffix,
      photo: (leaderObj && (leaderObj.foto_thumb_url || leaderObj.foto_url)) ? (leaderObj.foto_thumb_url || leaderObj.foto_url) : info.photo,
      isConfiguredTeamLeader: !!leaderObj
    };
    LEADERS.push(newLeader);
    COL_LEADS.add(newLeader.id);
    LEAD_NAME_TO_ID.set(clean, newLeader.id);
    return newLeader.id;
  }

  const toLeadId = (name) => {
    const clean = String(name || '').trim() || 'OTRO';
    if (LEAD_NAME_TO_ID.has(clean)) return LEAD_NAME_TO_ID.get(clean);
    return registerDynamicLeader(clean, null);
  };

  let isRealLoaded = false;
  async function loadRealData(force = false) {
    if (isRealLoaded && !force) return true;
    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos de ventas en BD...');
    }
    try {
      const [fgRes, rcRes, tlRes, upRes] = await Promise.all([
        fetch(`/api/etl/fastgem-real${force ? '?refresh=1' : ''}`),
        fetch(`/api/etl/ring-central-real${force ? '?refresh=1' : ''}`),
        fetch(`/api/etl/team-leaders-ventas`).catch(() => null),
        fetch(`/api/etl/user-photos`).catch(() => null)
      ]);
      if (!fgRes.ok || !rcRes.ok) return false;
      const [fgJson, rcJson, tlJson, upJson] = await Promise.all([
        fgRes.json(),
        rcRes.json(),
        tlRes && tlRes.ok ? tlRes.json().catch(() => null) : Promise.resolve(null),
        upRes && upRes.ok ? upRes.json().catch(() => null) : Promise.resolve(null)
      ]);

      if (upJson && upJson.ok && Array.isArray(upJson.users)) {
        window.__USER_PHOTOS = window.__USER_PHOTOS || {};
        window.__LEADER_PHOTOS = window.__LEADER_PHOTOS || {};
        upJson.users.forEach((u) => {
          const thumb = u.foto_thumb_url || u.foto_url;
          if (!thumb) return;
          const add = (map, val) => { if (!val) return; const s = String(val).trim(); if (s) { map[s] = thumb; map[s.toLowerCase()] = thumb; } };
          add(window.__USER_PHOTOS, u.nombre);
          if (Array.isArray(u.aliases)) u.aliases.forEach((a) => add(window.__USER_PHOTOS, a));
          if (u.is_leader && u.lead_rep) {
            add(window.__LEADER_PHOTOS, u.lead_rep);
            add(window.__LEADER_PHOTOS, u.nombre);
            const m = /GRUPO\s*(\d+)/i.exec(u.lead_rep);
            if (m) add(window.__LEADER_PHOTOS, 'G' + m[1]);
          }
        });
      }

      if (tlJson && tlJson.ok && Array.isArray(tlJson.leaders)) {
        tlJson.leaders.forEach((tl) => {
          if (tl.lead_rep && tl.lead_rep.toLowerCase() !== 'training') {
            registerDynamicLeader(tl.lead_rep, tl);
          }
        });
        window.__LEADER_PHOTOS = window.__LEADER_PHOTOS || {};
        tlJson.leaders.forEach((tl) => {
          const thumbOrFull = tl.foto_thumb_url || tl.foto_url;
          if (thumbOrFull) {
            if (tl.lead_rep) window.__LEADER_PHOTOS[tl.lead_rep] = thumbOrFull;
            if (tl.nombre) window.__LEADER_PHOTOS[tl.nombre] = thumbOrFull;
          }
        });
      }
      LEADERS.forEach((l) => {
        if (!l.photo && window.__LEADER_PHOTOS) {
          l.photo = window.__LEADER_PHOTOS[l.id] || window.__LEADER_PHOTOS[l.name] || window.__LEADER_PHOTOS[String(l.name || '').toLowerCase()] || null;
        }
        if (l.photo && l.id) window.__LEADER_PHOTOS[l.id] = l.photo;
      });

      if (fgJson.ok && rcJson.ok) {
        const keyOf = (d, cuenta, lead, rep) => `${d}__${cuenta}__${lead}__${rep}`;
        const map = new Map();
        const repSet = new Map();
        const cuentasSet = new Set(CUENTAS);

        (rcJson.records || []).forEach((rc) => {
          if (String(rc.res || '').trim().toLowerCase() !== 'answered') return;
          const leadId = toLeadId(rc.lead);
          const repName = rc.rep || 'OTRO';
          const cta = rc.cuenta || 'OTRO';
          cuentasSet.add(cta);
          repSet.set(repName, leadId);
          const k = keyOf(rc.d, cta, leadId, repName);
          if (!map.has(k)) {
            map.set(k, { d: rc.d, cuenta: cta, lead: leadId, rep: repName, ans: 0, ven: 0, cli: 0, dur: 0, add: 0 });
          }
          const item = map.get(k);
          item.ans += (rc.cnt || 1);
          item.dur += (rc.dur || 0);
        });

        (fgJson.records || []).forEach((fg) => {
          const leadId = toLeadId(fg.lead);
          const repName = fg.rep || 'OTRO';
          const cta = fg.cuenta || 'OTRO';
          cuentasSet.add(cta);
          repSet.set(repName, leadId);
          const k = keyOf(fg.d, cta, leadId, repName);
          if (!map.has(k)) {
            map.set(k, { d: fg.d, cuenta: cta, lead: leadId, rep: repName, ans: 0, ven: 0, cli: 0, dur: 0, add: 0 });
          }
          const item = map.get(k);
          item.ven += (fg.prod || 1);
          item.cli += (fg.cli || 1);
        });

        // Asegurar que OTRO exista al final del catálogo de líderes para el cruce estricto
        registerDynamicLeader('OTRO', null);
        const otroIdx = LEADERS.findIndex((l) => l.id === 'OTRO');
        if (otroIdx >= 0 && otroIdx !== LEADERS.length - 1) {
          const [otroItem] = LEADERS.splice(otroIdx, 1);
          LEADERS.push(otroItem);
        }

        CUENTAS.length = 0;
        [...cuentasSet].forEach((c) => CUENTAS.push(c));

        REPS.length = 0;
        REP_META.clear();
        [...repSet.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).forEach(([rName, lId]) => {
          const obj = { id: rName, name: rName, lead: lId, color: null };
          REPS.push(obj);
          REP_META.set(rName, obj);
        });

        if (map.size > 0) {
          SAMPLE.length = 0;
          let maxDate = '0000-00-00';
          const today = new Date().toISOString().slice(0, 10);
          map.forEach((val) => {
            SAMPLE.push(val);
            if (val.d > maxDate && val.d <= today) maxDate = val.d;
          });
          // Ancla = maxDate + 1 día para que los presets (que terminan en addDays(M.anchor, -1)) incluyan hasta la última fecha cargada (ej. ayer 26).
          window.TeamSalesModel.anchor = maxDate > '0000-00-00' ? addDays(maxDate, 1) : today;
          isRealLoaded = true;
          return true;
        }
      }
    } catch (e) {
      console.warn('[TeamSalesModel] Error cargando datos de Postgres:', e);
    }
    return false;
  }

  window.Model = window.TeamSalesModel;
  function activeLeadersForRange(from, to, cuentas) {
    const activeIds = new Set();
    SAMPLE.forEach((r) => {
      if (from && r.d < from) return;
      if (to && r.d > to) return;
      if (cuentas && cuentas.size && !cuentas.has(r.cuenta)) return;
      if (r.lead) activeIds.add(r.lead);
    });
    return LEADERS.filter((l) => activeIds.has(l.id));
  }

  function getTeamLeaderScopeId() {
    try {
      const u = typeof getUser === 'function' ? getUser()
        : (window.parent && typeof window.parent.getUser === 'function' ? window.parent.getUser() : null);
      if (!u || u.rol !== 'team_leader' || !u.lead_rep) return null;
      const raw = String(u.lead_rep).trim();
      return LEAD_NAME_TO_ID.get(raw) || parseGroupInfo(raw, u.nombre || '').id || null;
    } catch (_) { return null; }
  }

  window.TeamSalesModel = {
    SAMPLE,
    CATALOG: { LEADERS, ASSOCIATES, CUENTAS, REPS, CUENTA_MIX },
    LEADERS, ASSOCIATES, CUENTAS, REPS, COL_LEADS,
    WEEKDAYS: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
    dates: { iso, parse, addDays, dateRange, dow, daysBetween },
    anchor: '2026-11-20', // "hoy": permite rango completo hasta la fecha actual en BD
    loadRealData,
    activeLeadersForRange,
    getTeamLeaderScopeId,
    isLoaded: () => isRealLoaded,
    view(tab, f) {
      const scoped = { ...f };
      const tlId = getTeamLeaderScopeId();
      if (tlId) {
        scoped.scope = new Set([tlId]);
      } else {
        if (tab === 'cali' || tab === 'personas') scoped.scope = COL_LEADS;
        if (tab === 'asoc') scoped.scope = new Set(['GBS', 'OCR', 'ENLACE', ...COL_LEADS]);
      }
      const cur = applyFilters(scoped);
      const leadShort = (id) => (LEADERS.find((l) => l.id === id) || ASSOCIATES.find((a) => a.id === id) || { short: id }).short;
      const repName = (id) => (REPS.find((r) => r.id === id) || { name: id }).name;
      const records = {
        title: `Registros Team Sales · ${f.from} a ${f.to}`,
        cols: ['Fecha', 'Cuenta', 'Lead Rep', 'Rep', 'Answered', 'Ventas', 'Clientes', 'Duración (s)'],
        rows: cur.map((r) => [r.d, r.cuenta, leadShort(r.lead), repName(r.rep), r.ans, r.ven, r.cli, r.dur]),
      };
      if (isRealLoaded) return { ...sampleView(tab, scoped), records, source: 'real_postgres' };
      if (matchesReal(tab, f)) return { ...realView(tab), records, source: 'real' };
      return { ...sampleView(tab, scoped), records, source: 'sample' };
    },
  };
})();

