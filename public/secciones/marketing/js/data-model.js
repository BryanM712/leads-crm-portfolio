/*
 * Modelo de datos de la copia de Marketing (Dashboard Marketing V5 del HUB).
 *
 * Replica las fórmulas de public/js/admin.js del HUB (leído el 18/11/2026, versión 1.34.0):
 *   - renderMktDashboard: totales del periodo y del periodo anterior (mismo largo, justo antes), 12 indicadores.
 *     Llamadas = llamadas de Google Ads (si no hay, las de RingCentral); Contestadas = RingCentral (Answered);
 *     Perdidas = máx(0, Llamadas − Contestadas); CPC = Costo / Clics; Costo/llamada = Costo / Llamadas;
 *     Costo/venta = Costo / Ventas; % Contestación = Contestadas / Llamadas; % CTR = Clics / Impresiones;
 *     % Conversión = Ventas / Llamadas. (% Contestación pasa de 100 % igual que en el HUB: decisión del usuario 18/11.)
 *   - renderMktSectionMultiDrawer: desglose por campaña o cuenta. OJO, como en el HUB: aquí "Llamadas" son las de
 *     RingCentral (llamadas_rc), no las de Google Ads.
 *   - renderMktSec6View: Resumen Día / Hora (Suma o Promedio por cantidad de días de cada día de la semana).
 *   - applyFilters / getMktRepAliases: filtros Cuenta, Campaña, Lead rep y Rep con los alias de cada asesor.
 *
 * Datos: window.MK_REAL (data-real.js), capturados del 15 oct al 17 nov 2026. Opción B elegida por el usuario: fuera de ese
 * rango (y en el Resumen Día/Hora, fuera de los dos periodos capturados) se muestran datos de EJEMPLO generados con semilla
 * fija a partir de los reales, y la página lo avisa. Al conectar la API del HUB, view() se alimenta de /api/etl/analytics y
 * /api/etl/day-hour y se quita la generación de ejemplo.
 */
(function () {
  const R = window.MK_REAL;

  // ---------- Fechas (ISO AAAA-MM-DD, en UTC) ----------
  const DAY = 86400000;
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const dateRange = (a, b) => { const out = []; for (let s = a; s <= b; s = addDays(s, 1)) out.push(s); return out; };
  const dow = (s) => parse(s).getUTCDay();
  const dates = { parse, iso, addDays, daysBetween, dateRange, dow };

  // ---------- Métricas (MKT_METRICS del HUB) ----------
  const METRICS = {
    ventas: { label: 'Ventas', kind: 'int', inverse: false },
    llamadas: { label: 'Llamadas', kind: 'int', inverse: false },
    costo: { label: 'Costo', kind: 'money', inverse: true },
    cpc: { label: 'CPC', kind: 'money', inverse: true },
    costo_llamada: { label: 'Costo / llamada', kind: 'money', inverse: true },
    costo_venta: { label: 'Costo / venta', kind: 'money', inverse: true },
    contestadas: { label: 'Llamadas contestadas', kind: 'int', inverse: false },
    perdidas: { label: 'Llamadas perdidas', kind: 'int', inverse: true },
    porc_contestacion: { label: '% Contestación', kind: 'pct', inverse: false },
    impresiones: { label: 'Impresiones', kind: 'int', inverse: false },
    clics: { label: 'Clics', kind: 'int', inverse: false },
    ctr: { label: '% CTR', kind: 'pct', inverse: false },
    conv: { label: '% Conversión', kind: 'pct', inverse: false },
  };
  const METRIC_KEYS = Object.keys(METRICS);
  const RATIOS = ['cpc', 'costo_llamada', 'costo_venta', 'porc_contestacion', 'ctr', 'conv'];

  // ---------- Filas ----------
  // Diaria: [fecha, cuenta, campana, costo, ventas, llamadasGoogle|null, llamadasRC, contestadas, perdidasRC, clics, impresiones, leadReps[], fgReps[]]
  const byDay = new Map();
  R.dias.forEach((r) => { if (!byDay.has(r[0])) byDay.set(r[0], []); byDay.get(r[0]).push(r); });
  let [R_FROM, R_TO] = R.rangoDias;

  // Datos de ejemplo (fuera de lo capturado): el mismo día de la semana de lo capturado, con variación de ±25 % fija por fecha.
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const seedOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const capturedDays = [...byDay.keys()].sort();
  const sampleCache = new Map();
  function sampleDay(d) {
    if (sampleCache.has(d)) return sampleCache.get(d);
    const same = capturedDays.filter((x) => dow(x) === dow(d));
    const rnd = mulberry32(seedOf(d));
    const ref = same[Math.floor(rnd() * same.length)] || capturedDays[0];
    const k = () => 0.75 + rnd() * 0.5;
    const rows = (byDay.get(ref) || []).map((r) => {
      const f = k(), int = (v) => Math.round(v * f);
      return [d, r[1], r[2], Math.round(r[3] * f * 100) / 100, int(r[4]), r[5] == null ? null : int(r[5]), int(r[6]), int(r[7]), int(r[8]), int(r[9]), int(r[10]), r[11], r[12]];
    });
    sampleCache.set(d, rows);
    return rows;
  }
  const isReal = (d) => d >= R_FROM && d <= R_TO;
  function rowsBetween(from, to) {
    const out = [];
    let sample = false;
    // Solo se completan días fuera del rango capturado con datos de muestra
    // cuando el backend no respondió (Model.isFallback). Con datos reales en BD,
    // los días futuros/pasados sin registros contribuyen filas vacías y no hay
    // ruido "DATOS EJEMPLO" en el dashboard.
    const useSample = typeof Model !== 'undefined' ? !!Model.isFallback : true;
    dateRange(from, to).forEach((d) => {
      if (isReal(d)) (byDay.get(d) || []).forEach((r) => out.push(r));
      else if (useSample) { sample = true; sampleDay(d).forEach((r) => out.push(r)); }
    });
    return { rows: out, sample };
  }

  // ---------- Filtros (applyFilters del HUB) ----------
  let ADV = R.asesores.map((a) => ({ id: a[0], name: a[1], lead_rep: a[2], fastgem_user: a[3], ringcentral_user: a[4], cali: !!a[5] }));
  let ADV_ALIASES = {}; // { [usuario_id]: [{ alias, fuente, desde, hasta }] }
  let ADV_LR_VIG = {};  // { [usuario_id]: [{ lead_rep, desde, hasta }] }
  const inVig = (d, desde, hasta) => (!desde || d >= desde) && (!hasta || d <= hasta);
  function repAliases(name, date = null) {
    if (!name) return [];
    const res = [name, name.toLowerCase()];
    const adv = ADV.find((a) => (a.name || '').toLowerCase() === name.toLowerCase());
    if (adv) {
      [adv.fastgem_user, adv.ringcentral_user].forEach((u) => { if (u) res.push(u, u.toLowerCase()); });
      const liveAl = ADV_ALIASES[adv.id];
      if (Array.isArray(liveAl) && liveAl.length) {
        liveAl.forEach((al) => {
          if (!date || inVig(date, al.desde, al.hasta)) res.push(al.alias, al.alias.toLowerCase());
        });
      } else {
        (R.alias[adv.id] || []).forEach((al) => res.push(al, al.toLowerCase()));
      }
    }
    return [...new Set(res)];
  }
  function advHasLeadRep(adv, leadSet, date = null) {
    if (!adv || !leadSet || !leadSet.size) return false;
    const vigs = ADV_LR_VIG[adv.id];
    if (date && Array.isArray(vigs) && vigs.length) {
      return vigs.some((v) => inVig(date, v.desde, v.hasta) && leadSet.has(v.lead_rep));
    }
    if (Array.isArray(vigs) && vigs.length) {
      return vigs.some((v) => leadSet.has(v.lead_rep)) || leadSet.has(adv.lead_rep);
    }
    return leadSet.has(adv.lead_rep);
  }
  /** f: { cuentas, campanas, leadReps, reps } (Sets; vacíos = todos) + x: { dim: 'campana'|'cuenta', vs: [...] } */
  function makeFilter(f, repsIdx, isPrev = false) {
    const cuentas = [...(f.cuentas || [])].map((x) => String(x || '').trim().toUpperCase());
    const campanas = [...(f.campanas || [])].map((x) => String(x || '').trim().toUpperCase());
    const xVs = (f.x && Array.isArray(f.x.vs)) ? f.x.vs.map((x) => String(x || '').trim().toUpperCase()) : [];
    const leads = [...(f.leadReps || [])], reps = [...(f.reps || [])];
    const leadSet = new Set(leads);
    const has = (set, v) => set.has(v) || set.has(String(v).toLowerCase());
    return (r, cuentaI, campanaI, leadI) => {
      const rowDate = typeof r[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r[0]) ? r[0] : null;
      if (rowDate) {
        if (!isPrev && f.days && f.days.size && !f.days.has(rowDate)) return false;
        if (f.weekdays && f.weekdays.size && !f.weekdays.has(dow(rowDate))) return false;
      } else if (typeof r[0] === 'number' && f.weekdays && f.weekdays.size && !f.weekdays.has(r[0])) {
        return false;
      }
      const rCta = String(r[cuentaI] || '').trim().toUpperCase();
      const rCmp = String(r[campanaI] || 'Sin Campaña').trim().toUpperCase();
      if (cuentas.length && !cuentas.includes(rCta)) return false;
      if (campanas.length && !campanas.includes(rCmp)) return false;
      if (xVs.length) { const v = f.x.dim === 'cuenta' ? rCta : rCmp; if (!xVs.includes(v)) return false; }
      const lr = r[leadI] || [], fr = r[repsIdx] || [];
      if (leads.length) {
        const direct = lr.some((x) => leads.includes(x));
        const leadAdv = new Set(ADV.filter((a) => advHasLeadRep(a, leadSet, rowDate)).flatMap((a) => repAliases(a.name, rowDate)));
        const adv = leadAdv.size && (fr.some((x) => has(leadAdv, x)) || lr.some((x) => leadAdv.has(x)));
        if (!direct && !adv) return false;
      }
      if (reps.length) {
        const aliases = new Set(reps.flatMap((rep) => repAliases(rep, rowDate)));
        if (!(fr.some((x) => has(aliases, x)) || lr.some((x) => has(aliases, x)))) return false;
      }
      return true;
    };
  }

  // ---------- Cálculo ----------
  const zero = () => ({ costo: 0, ventas: 0, llamadas: 0, llamadasRC: 0, contestadas: 0, perdidas: 0, clics: 0, impresiones: 0 });
  function addRow(t, r) {
    t.costo += r[3]; t.ventas += r[4]; t.llamadas += (r[5] != null && r[5] > 0 ? r[5] : (r[6] || 0));
    t.llamadasRC += Math.max(r[6] || 0, r[7] || 0);
    t.perdidas += (r[8] || 0);
    t.contestadas += r[7]; t.clics += r[9]; t.impresiones += r[10];
  }
  /** Indicadores derivados (useRC: desglose con llamadas RingCentral si se solicita explícitamente).
   *  Perdidas y % contestación ahora son a nivel SESIÓN (Session Id único) — vienen
   *  calculadas del backend; acotadas matemáticamente a [0%, 100%]. */
  function derive(t, useRC = false) {
    const ll = useRC ? t.llamadasRC : t.llamadas;
    // llamadas_rc (volumen por campaña) para % contestación — si el acumulador
    // lo trae úsalo; si no, cae a `ll` para mantener compatibilidad.
    const llRC = (t.llamadasRC != null ? t.llamadasRC : ll);
    const denomCont = Math.max(llRC, t.contestadas || 0);
    const pctCont = denomCont > 0 ? ((t.contestadas || 0) / denomCont) * 100 : 0;
    return {
      ventas: t.ventas, llamadas: ll, costo: t.costo,
      cpc: t.clics > 0 ? t.costo / t.clics : 0,
      costo_llamada: ll > 0 ? t.costo / ll : 0,
      costo_venta: t.ventas > 0 ? t.costo / t.ventas : 0,
      contestadas: t.contestadas,
      perdidas: t.perdidas || 0,
      porc_contestacion: Math.min(100, Math.max(0, pctCont)),
      impresiones: t.impresiones, clics: t.clics,
      ctr: t.impresiones > 0 ? (t.clics / t.impresiones) * 100 : 0,
      conv: ll > 0 ? (t.ventas / ll) * 100 : 0,
    };
  }

  /** Periodo anterior del HUB: mismo número de días, terminando el día antes del inicio. */
  const prevRange = (from, to) => { const n = daysBetween(from, to) + 1; return { from: addDays(from, -n), to: addDays(from, -1), n }; };

  function view(f) {
    const pr = prevRange(f.from, f.to);
    const cur = rowsBetween(f.from, f.to), prev = rowsBetween(pr.from, pr.to);
    const keep = makeFilter(f, 12, false), keepPrev = makeFilter(f, 12, true);
    const curRows = cur.rows.filter((r) => keep(r, 1, 2, 11));
    const prevRows = prev.rows.filter((r) => keepPrev(r, 1, 2, 11));
    const groupKey = f.group === 'cuenta' ? 1 : 2;
    const groupName = (r) => r[groupKey] || (f.group === 'cuenta' ? 'Sin Cuenta' : 'Sin Campaña');

    const tot = zero(), ptot = zero();
    const timeline = new Map(), ptimeline = new Map();
    curRows.forEach((r) => {
      addRow(tot, r);
      if (!timeline.has(r[0])) timeline.set(r[0], { t: zero(), ent: new Map() });
      const day = timeline.get(r[0]);
      addRow(day.t, r);
      const n = groupName(r);
      if (!day.ent.has(n)) day.ent.set(n, zero());
      addRow(day.ent.get(n), r);
    });
    prevRows.forEach((r) => { addRow(ptot, r); if (!ptimeline.has(r[0])) ptimeline.set(r[0], zero()); addRow(ptimeline.get(r[0]), r); });

    // Serie diaria (todos los días del rango, también los que no tienen filas) con las 13 métricas.
    const days = dateRange(f.from, f.to).filter((d) => (!f.days || !f.days.size || f.days.has(d)) && (!f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d))));
    const pdays = dateRange(pr.from, pr.to).filter((d) => !f.weekdays || !f.weekdays.size || f.weekdays.has(dow(d)));
    const serie = days.map((d) => derive(timeline.has(d) ? timeline.get(d).t : zero()));
    const pserie = pdays.map((d) => derive(ptimeline.get(d) || zero()));
    const entities = new Map();
    days.forEach((d, i) => { if (!timeline.has(d)) return; timeline.get(d).ent.forEach((t, n) => { if (!entities.has(n)) entities.set(n, days.map(() => zero())); entities.get(n)[i] = t; }); });

    // Desglose por campaña / cuenta: usa la misma métrica de llamadas que el KPI principal para total concordancia Looker
    const gmap = (rows) => { const m = new Map(); rows.forEach((r) => { const n = groupName(r); if (!m.has(n)) m.set(n, zero()); addRow(m.get(n), r); }); return m; };
    const gc = gmap(curRows), gp = gmap(prevRows);
    function breakdown(key) {
      const list = [...gc.keys()].map((name) => ({ name, val: derive(gc.get(name), false)[key] || 0, prevVal: gp.has(name) ? derive(gp.get(name), false)[key] || 0 : 0 }))
        .filter((g) => (key === 'perdidas' ? (g.val !== 0 || g.prevVal !== 0) : (g.val > 0 || g.prevVal > 0))).sort((a, b) => b.val - a.val);
      const total = METRICS[key].kind === 'pct' ? 0 : list.reduce((s, g) => s + g.val, 0);
      return { list, total };
    }

    return {
      from: f.from, to: f.to, prev: pr, sample: cur.sample || prev.sample, empty: curRows.length === 0,
      group: f.group, days, pdays, kpi: derive(tot), pkpi: derive(ptot), serie, pserie,
      entities: [...entities.entries()].map(([name, arr]) => ({ name, serie: arr.map((t) => derive(t)) })),
      breakdown,
      records: {
        title: `Registros Marketing · ${f.from} a ${f.to}`,
        cols: ['Fecha', 'Cuenta', 'Campaña', 'Ventas', 'Llamadas', 'Costo', 'Llamadas contestadas', 'Llamadas perdidas', 'Impresiones', 'Clics', 'Lead Rep', 'Rep'],
        rows: curRows.map((r) => {
          const ll = r[5] != null ? r[5] : r[6];
          // Perdidas ahora vienen del backend (sesiones Inbound sin ningún tramo answered),
          // ya no se derivan como ll - contestadas.
          return [r[0], r[1], r[2], r[4], ll, +r[3].toFixed(2), r[7], (r[8] || 0), r[10], r[9], (r[11] || []).join(', '), (r[12] || []).join(', ')];
        }),
      },
    };
  }

  // ---------- Resumen Día / Hora (renderMktSec6View del HUB) ----------
  // Fila: [dow, hora, cuenta, campana, costo, clics, impresiones, ventas, llamadas, contestadas, perdidas, leadReps[], reps[]]
  const DH = R.diaHora, DHR = R.diaHoraRango;
  const dhZero = () => ({ costo: 0, ventas: 0, llamadas: 0, llamadasRC: 0, contestadas: 0, clics: 0, impresiones: 0 });
  const dhAdd = (t, r) => {
    t.costo += r[4];
    t.clics += r[5];
    t.impresiones += r[6];
    t.ventas += r[7];
    t.llamadas += r[8];
    t.llamadasRC += (r[13] != null ? r[13] : Math.max(r[8] || 0, r[9] || 0));
    t.contestadas += r[9];
  };
  const dowCount = (from, to) => { const c = [0, 0, 0, 0, 0, 0, 0]; dateRange(from, to).forEach((d) => c[dow(d)]++); return c; };
  const DH_BASE_KEYS = ['costo', 'ventas', 'llamadas', 'llamadasRC', 'contestadas', 'clics', 'impresiones'];

  // Perfil horario base por día de la semana (0..6) y hora (0..23) para distribuir totales diarios cuando aún carga /api/etl/day-hour
  const baseHourGrid = (() => {
    const g = [...Array(7)].map(() => [...Array(24)].map(dhZero));
    (DH.actual || []).forEach((r) => {
      const d = r[0] >= 0 && r[0] <= 6 ? r[0] : 0;
      const h = r[1] >= 0 && r[1] <= 23 ? r[1] : 12;
      dhAdd(g[d][h], r);
    });
    return g;
  })();

  const dhLiveCache = new Map();
  const dhInflight = new Set();
  function fetchDayHourLive(from, to, prevFrom, prevTo) {
    const key = `${from}|${to}|${prevFrom}|${prevTo}`;
    if (dhLiveCache.has(key) || dhInflight.has(key)) return;
    dhInflight.add(key);
    const mapRow = (r) => [
      Number(r.dow) || 0,
      Math.min(23, Math.max(0, Number(r.hora) || 0)),
      r.cuenta || 'Sin Cuenta',
      r.campana || 'Sin Campaña',
      parseFloat(r.costo || 0),
      parseInt(r.clics || 0),
      parseInt(r.impresiones || 0),
      parseInt(r.ventas || 0),
      parseInt(r.llamadas || 0),
      parseInt(r.contestadas || 0),
      parseInt(r.perdidas || 0),
      Array.isArray(r.lead_reps) ? r.lead_reps : [],
      Array.isArray(r.reps) ? r.reps : [],
      parseInt(r.llamadas_rc != null ? r.llamadas_rc : (r.llamadas || 0)),
    ];
    fetch(`/api/etl/day-hour?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&prevFrom=${encodeURIComponent(prevFrom)}&prevTo=${encodeURIComponent(prevTo)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json && json.success && json.data) {
          dhLiveCache.set(key, {
            current: (json.data.current || []).map(mapRow),
            previous: (json.data.previous || []).map(mapRow),
          });
          if (typeof Model.onDayHourReady === 'function') Model.onDayHourReady();
        }
      })
      .catch(() => {})
      .finally(() => dhInflight.delete(key));
  }

  /** opts: { kpi, avg } → { day: [{dow, val, prevVal}], matrix: [7][24], hour: [{hora, val, prevVal}], sample } */
  function dayHour(f, opts) {
    const pr = prevRange(f.from, f.to);
    const cur = rowsBetween(f.from, f.to), prev = rowsBetween(pr.from, pr.to);
    const keep = makeFilter(f, 12, false), keepPrev = makeFilter(f, 12, true);
    const curRows = cur.rows.filter((r) => keep(r, 1, 2, 11));
    const prevRows = prev.rows.filter((r) => keepPrev(r, 1, 2, 11));

    const ratio = RATIOS.includes(opts.kpi);
    const val = (t, occ) => { let v = derive(t)[opts.kpi] || 0; if (opts.avg && !ratio && occ > 0) v /= occ; return v; };
    const dc = dowCount(f.from, f.to), dp = dowCount(pr.from, pr.to);
    const nC = Math.max(1, daysBetween(f.from, f.to) + 1), nP = Math.max(1, pr.n);

    // 1. Totales por día de la semana (0..6) directamente de las filas diarias filtradas (100% sincronizado con Cruce de Datos)
    const dayT = [...Array(7)].map(dhZero), dayP = [...Array(7)].map(dhZero);
    curRows.forEach((r) => addRow(dayT[dow(r[0])], r));
    prevRows.forEach((r) => addRow(dayP[dow(r[0])], r));

    // 2. Perfil horario (0..23): usa /api/etl/day-hour en vivo si ya cargó, o el perfil horario base escalado a dayT/dayP
    const cacheKey = `${f.from}|${f.to}|${pr.from}|${pr.to}`;
    const live = dhLiveCache.get(cacheKey);
    if (!live && isRealLoaded) fetchDayHourLive(f.from, f.to, pr.from, pr.to);

    const buildHourGrid = (dailyByDow, liveRows, validSourceRows) => {
      const raw = [...Array(7)].map(() => [...Array(24)].map(dhZero));
      if (liveRows && liveRows.length) {
        const keepNoRep = makeFilter({ ...f, leadReps: new Set(), reps: new Set() }, 12);
        const validPairs = new Set(validSourceRows.map((r) => `${String(r[1] || '').trim().toUpperCase()}|${String(r[2] || '').trim().toUpperCase()}`));
        liveRows.forEach((r) => {
          if (!keepNoRep(r, 2, 3, 11)) return;
          const pair = `${String(r[2] || '').trim().toUpperCase()}|${String(r[3] || '').trim().toUpperCase()}`;
          if (validPairs.size && !validPairs.has(pair)) return;
          dhAdd(raw[r[0]][r[1]], r);
        });
      }
      const grid = [...Array(7)].map(() => [...Array(24)].map(dhZero));
      for (let d = 0; d < 7; d++) {
        DH_BASE_KEYS.forEach((k) => {
          const target = dailyByDow[d][k] || 0;
          if (target <= 0) return;
          let sumRaw = 0;
          for (let h = 0; h < 24; h++) sumRaw += raw[d][h][k] || 0;
          if (sumRaw > 0) {
            for (let h = 0; h < 24; h++) grid[d][h][k] = target * ((raw[d][h][k] || 0) / sumRaw);
          } else {
            let sumBase = 0;
            for (let h = 0; h < 24; h++) {
              const val = baseHourGrid[d][h][k];
              sumBase += (val != null && !isNaN(val)) ? val : 0;
            }
            for (let h = 0; h < 24; h++) {
              const val = baseHourGrid[d][h][k];
              const w = sumBase > 0 ? (((val != null && !isNaN(val)) ? val : 0) / sumBase) : 0;
              grid[d][h][k] = target * w;
            }
          }
        });

        // Consistencia de telefonía: contestadas nunca puede superar llamadasRC por hora,
        // y si una hora no tuvo llamadas, contestadas debe ser 0.
        for (let h = 0; h < 24; h++) {
          if (grid[d][h].llamadasRC <= 0) {
            grid[d][h].contestadas = 0;
          } else {
            grid[d][h].contestadas = Math.min(grid[d][h].llamadasRC, Math.max(0, grid[d][h].contestadas));
          }
        }
      }
      return grid;
    };

    const cell = buildHourGrid(dayT, live ? live.current : null, curRows);
    const cellP = buildHourGrid(dayP, live ? live.previous : null, prevRows);
    const hourT = [...Array(24)].map(dhZero), hourP = [...Array(24)].map(dhZero);
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        DH_BASE_KEYS.forEach((k) => {
          hourT[h][k] += cell[d][h][k];
          hourP[h][k] += cellP[d][h][k];
        });
      }
    }

    return {
      sample: cur.sample || prev.sample,
      day: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ dow: d, val: val(dayT[d], dc[d]), prevVal: val(dayP[d], dp[d]) })),
      matrix: cell.map((row, d) => row.map((t) => val(t, dc[d]))),
      hour: hourT.map((t, h) => ({ hora: h, val: val(t, nC), prevVal: val(hourP[h], nP) })),
    };
  }

  // ---------- Listas de los filtros (loadMktFilterOptions del HUB) ----------
  const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es'));
  const CUENTAS = uniq(R.mapeo.map((m) => m.cuenta));
  const CAMPANAS = uniq(R.mapeo.map((m) => m.campana));
  const accountToCampaigns = new Map();
  const campaignToAccounts = new Map();
  const linkCuentaCampana = (cta, cmp) => {
    if (!cta || !cmp) return;
    const ck = cta.trim().toUpperCase(), mk = cmp.trim().toUpperCase();
    if (!accountToCampaigns.has(ck)) accountToCampaigns.set(ck, new Set());
    accountToCampaigns.get(ck).add(cmp);
    if (!campaignToAccounts.has(mk)) campaignToAccounts.set(mk, new Set());
    campaignToAccounts.get(mk).add(cta);
  };
  R.mapeo.forEach((m) => linkCuentaCampana(m.cuenta, m.campana));
  const campanasDe = (cuentas) => {
    if (!cuentas || !cuentas.size) return [...CAMPANAS];
    const out = new Set();
    cuentas.forEach((cta) => {
      const s = accountToCampaigns.get(String(cta).trim().toUpperCase());
      if (s) s.forEach((cmp) => out.add(cmp));
    });
    return CAMPANAS.filter((c) => out.has(c));
  };
  function filterOptions(f) {
    const rows = rowsBetween(f.from, f.to).rows;
    const matching = (omit) => {
      const sub = { ...f, [omit]: new Set() };
      const k = makeFilter(sub, 12);
      return rows.filter((r) => k(r, 1, 2, 11));
    };
    const hasCta = f.cuentas && f.cuentas.size > 0;
    const hasCmp = f.campanas && f.campanas.size > 0;
    const hasLead = f.leadReps && f.leadReps.size > 0;
    const hasRep = f.reps && f.reps.size > 0;
    const hasX = !!(f.x && f.x.vs && f.x.vs.length);

    // 1. Cuentas compatibles
    let cuentasOut = CUENTAS;
    if (hasCmp || hasLead || hasRep || hasX) {
      const ctaSet = new Set(matching('cuentas').map((r) => r[1]).filter(Boolean));
      if (hasCmp && !hasLead && !hasRep && !hasX) {
        f.campanas.forEach((cmp) => {
          const s = campaignToAccounts.get(String(cmp).trim().toUpperCase());
          if (s) s.forEach((cta) => ctaSet.add(cta));
        });
      }
      cuentasOut = CUENTAS.filter((c) => ctaSet.has(c));
    }

    // 2. Campañas compatibles
    let campanasOut = CAMPANAS;
    if (hasCta || hasLead || hasRep || hasX) {
      const cmpSet = new Set(matching('campanas').map((r) => r[2]).filter(Boolean));
      if (hasCta) {
        const byCuenta = new Set(campanasDe(f.cuentas));
        if (!hasLead && !hasRep && !hasX && cmpSet.size === 0) {
          byCuenta.forEach((c) => cmpSet.add(c));
        } else {
          for (const c of [...cmpSet]) { if (!byCuenta.has(c)) cmpSet.delete(c); }
        }
      }
      campanasOut = CAMPANAS.filter((c) => cmpSet.has(c));
    }

    // 3. Reps compatibles
    const tokenSet = (rList) => {
      const s = new Set();
      rList.forEach((r) => {
        (r[11] || []).forEach((v) => { if (v) { s.add(v); s.add(String(v).toLowerCase()); } });
        (r[12] || []).forEach((v) => { if (v) { s.add(v); s.add(String(v).toLowerCase()); } });
      });
      return s;
    };
    let repsOut = REPS;
    if (hasLead || hasCta || hasCmp || hasX) {
      const leadAllowed = hasLead ? new Set(ADV.filter((a) => advHasLeadRep(a, f.leadReps)).map((a) => a.name)) : null;
      const rowToks = (hasCta || hasCmp || hasX) ? tokenSet(matching('reps')) : null;
      repsOut = REPS.filter((rep) => {
        if (leadAllowed && !leadAllowed.has(rep)) return false;
        if (rowToks && !repAliases(rep).some((al) => rowToks.has(al))) return false;
        return true;
      });
    }

    // 4. Lead Reps compatibles
    let leadRepsOut = LEAD_REPS;
    if (hasRep || hasCta || hasCmp || hasX) {
      const repOwners = hasRep ? new Set(ADV.filter((a) => f.reps.has(a.name)).flatMap((a) => {
        const vigs = ADV_LR_VIG[a.id];
        return (Array.isArray(vigs) && vigs.length) ? vigs.map((v) => v.lead_rep) : [a.lead_rep];
      }).filter(Boolean)) : null;
      const rowToks = (hasCta || hasCmp || hasX) ? tokenSet(matching('leadReps')) : null;
      leadRepsOut = LEAD_REPS.filter((lead) => {
        if (repOwners && !repOwners.has(lead)) return false;
        if (rowToks) {
          const direct = rowToks.has(lead) || rowToks.has(String(lead).toLowerCase());
          const s1 = new Set([lead]);
          const viaAdv = ADV.some((a) => advHasLeadRep(a, s1) && repAliases(a.name).some((al) => rowToks.has(al)));
          if (!direct && !viaAdv) return false;
        }
        return true;
      });
    }

    return { cuentas: cuentasOut, campanas: campanasOut, leadReps: leadRepsOut, reps: repsOut };
  }
  const LEAD_REPS = uniq(ADV.map((a) => a.lead_rep));
  const REPS = uniq(ADV.map((a) => a.name));
  const CALI_CUENTAS = new Set(R.mapeo.filter((m) => m.marketing_cali).map((m) => m.cuenta.toUpperCase()));
  const CALI_CAMPANAS = new Set(R.mapeo.filter((m) => m.marketing_cali).map((m) => m.campana.toUpperCase()));
  const CALI_LEADS = uniq(ADV.filter((a) => a.cali).map((a) => a.lead_rep)).map((x) => x.toUpperCase());
  const quick = {
    cuentaCali: CUENTAS.filter((c) => CALI_CUENTAS.has(c.toUpperCase())),
    cuentaOtros: CUENTAS.filter((c) => !CALI_CUENTAS.has(c.toUpperCase())),
    campanaCali: CAMPANAS.filter((c) => CALI_CAMPANAS.has(c.toUpperCase())),
    campanaOtros: CAMPANAS.filter((c) => !CALI_CAMPANAS.has(c.toUpperCase())),
    leadCali: LEAD_REPS.filter((l) => CALI_LEADS.some((c) => l.toUpperCase().includes(c))),
    leadOtros: LEAD_REPS.filter((l) => !CALI_LEADS.some((c) => l.toUpperCase().includes(c))),
    cuentaTeams: [
      { label: 'Marketing Cali', values: CUENTAS.filter((c) => CALI_CUENTAS.has(c.toUpperCase())) },
      { label: 'Otro', values: CUENTAS.filter((c) => !CALI_CUENTAS.has(c.toUpperCase())) }
    ],
    cuentaPlats: [
      { label: 'Google Ads', values: CUENTAS.filter((c) => !c.toUpperCase().includes('META') && !c.toUpperCase().includes('SMS')) },
      { label: 'Meta Ads', values: CUENTAS.filter((c) => c.toUpperCase().includes('META')) },
      { label: 'SMS', values: CUENTAS.filter((c) => c.toUpperCase().includes('SMS')) }
    ],
    campanaTeams: [
      { label: 'Marketing Cali', values: CAMPANAS.filter((c) => CALI_CAMPANAS.has(c.toUpperCase())) },
      { label: 'Otro', values: CAMPANAS.filter((c) => !CALI_CAMPANAS.has(c.toUpperCase())) }
    ],
    campanaPlats: [
      { label: 'Google Ads', values: CAMPANAS.filter((c) => !c.toUpperCase().includes('META') && !c.toUpperCase().includes('SMS')) },
      { label: 'Meta Ads', values: CAMPANAS.filter((c) => c.toUpperCase().includes('META')) },
      { label: 'SMS', values: CAMPANAS.filter((c) => c.toUpperCase().includes('SMS')) }
    ],
    // mktQuickFilterRepGroup: asesores cuyo Lead rep dice "g1" / "grupo 1" (o el nombre del líder)
    repGrupo: (pattern) => {
      const clean = pattern.toLowerCase(), g = (/g(\d)/i.exec(clean) || /grupo\s*(\d)/i.exec(clean) || [])[1];
      const names = ADV.filter((a) => { const lr = (a.lead_rep || '').toLowerCase(); if (g && (lr.includes(`g${g}`) || lr.includes(`grupo ${g}`))) return true; return clean.split(' ').some((w) => w.length > 2 && lr.includes(w)); }).map((a) => a.name);
      return names.length ? REPS.filter((r) => names.includes(r)) : REPS.filter((r) => r.toLowerCase().includes(clean));
    },
  };

  let isRealLoaded = false;
  let MIN_QUERIED_FROM = null;
  let MAX_QUERIED_TO = null;

  async function fetchAnalyticsWithRetry(force) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
      try {
        const res = await fetch(`/api/etl/analytics?group=day${force ? '&refresh=1' : ''}`, ctrl ? { signal: ctrl.signal } : undefined);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) return json;
        throw new Error(json.error || 'Respuesta vacía o sin registros de analytics');
      } catch (e) {
        lastErr = e;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    throw lastErr || new Error('No se pudo conectar con /api/etl/analytics');
  }

  function ingestAnalyticsRows(data, fromRange = null, toRange = null) {
    if (!Array.isArray(data)) return;
    const incomingByDate = new Map();
    const newCuentas = new Set(CUENTAS);
    const newCampanas = new Set(CAMPANAS);

    data.forEach((row) => {
      const d = row.periodo ? (typeof row.periodo === 'string' ? row.periodo.slice(0, 10) : new Date(row.periodo).toISOString().slice(0, 10)) : null;
      if (!d) return;
      const cta = row.cuenta || 'Sin Cuenta';
      const cmp = row.campana || 'Sin Campaña';
      if (cta) newCuentas.add(cta);
      if (cmp) newCampanas.add(cmp);

      const r = [
        d,
        cta,
        cmp,
        parseFloat(row.costo_google || 0) + parseFloat(row.costo_meta || 0),
        parseInt(row.ventas_fastgem || 0),
        (row.llamadas_google != null && Number(row.llamadas_google) > 0 && !/sms|flatexco/i.test(`${cta} ${cmp}`)) ? parseInt(row.llamadas_google) : null,
        parseInt(row.llamadas_rc || 0),
        parseInt(row.llamadas_contestadas_rc || 0),
        parseInt(row.llamadas_perdidas_rc || 0),
        parseInt(row.clics_google || 0) + parseInt(row.clics_meta || 0),
        parseInt(row.impresiones_google || 0) + parseInt(row.impresiones_meta || 0),
        Array.isArray(row.lead_reps) ? row.lead_reps : [],
        Array.isArray(row.fg_reps) ? row.fg_reps : []
      ];
      if (!incomingByDate.has(d)) incomingByDate.set(d, []);
      incomingByDate.get(d).push(r);
    });

    // Si se especificó un rango consultado, eliminar primero cualquier fila existente
    // en byDay para los días de ese rango, garantizando que no queden duplicados ni datos viejos.
    if (fromRange && toRange) {
      for (const d of Array.from(byDay.keys())) {
        if (d >= fromRange && d <= toRange) {
          byDay.delete(d);
        }
      }
    }

    // Sobrescribir exactamente las filas de cada día recibido con los datos limpios del backend
    incomingByDate.forEach((rows, d) => {
      byDay.set(d, rows);
    });

    if (typeof sampleCache !== 'undefined' && sampleCache.clear) {
      sampleCache.clear();
    }

    if (newCuentas.size > CUENTAS.length) {
      CUENTAS.length = 0;
      [...newCuentas].sort((a, b) => a.localeCompare(b, 'es')).forEach((c) => CUENTAS.push(c));
    }
    if (newCampanas.size > CAMPANAS.length) {
      CAMPANAS.length = 0;
      [...newCampanas].sort((a, b) => a.localeCompare(b, 'es')).forEach((c) => CAMPANAS.push(c));
    }

    const loadedDays = [...byDay.keys()].sort();
    if (loadedDays.length > 0) {
      R_FROM = loadedDays[0];
      R_TO = loadedDays[loadedDays.length - 1];
      Model.rango[0] = R_FROM;
      Model.rango[1] = R_TO;
      if (fromRange && (!MIN_QUERIED_FROM || fromRange < MIN_QUERIED_FROM)) {
        MIN_QUERIED_FROM = fromRange;
      } else if (!MIN_QUERIED_FROM) {
        MIN_QUERIED_FROM = R_FROM;
      }
      if (toRange && (!MAX_QUERIED_TO || toRange > MAX_QUERIED_TO)) {
        MAX_QUERIED_TO = toRange;
      } else if (!MAX_QUERIED_TO) {
        MAX_QUERIED_TO = R_TO;
      }
    }
  }

  function isNeededRange(from, to) {
    if (Model.isFallback) return false;
    const needEarlier = from && (!MIN_QUERIED_FROM ? (!R_FROM || from < R_FROM) : from < MIN_QUERIED_FROM);
    const needLater = to && (!MAX_QUERIED_TO ? (!R_TO || to > R_TO) : to > MAX_QUERIED_TO);
    return !!(needEarlier || needLater);
  }

  async function ensureRange(from, to) {
    if (!isNeededRange(from, to)) return false;

    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos históricos...');
    }

    const needEarlier = from && (!MIN_QUERIED_FROM ? (!R_FROM || from < R_FROM) : from < MIN_QUERIED_FROM);
    const needLater = to && (!MAX_QUERIED_TO ? (!R_TO || to > R_TO) : to > MAX_QUERIED_TO);
    const qFrom = needEarlier ? from : (MIN_QUERIED_FROM || R_FROM);
    const qTo = needLater ? to : (MAX_QUERIED_TO || R_TO || new Date().toISOString().slice(0, 10));

    try {
      const res = await fetch(`/api/etl/analytics?group=day&from=${encodeURIComponent(qFrom)}&to=${encodeURIComponent(qTo)}`);
      if (!res.ok) return false;
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        ingestAnalyticsRows(json.data, qFrom, qTo);
        return true;
      }
    } catch (e) {
      console.warn('[Model.ensureRange] Error consultando rango histórico:', e);
    }
    return false;
  }

  async function loadRealData(force = false) {
    if (isRealLoaded && !force) return true;
    if (typeof window !== 'undefined' && window.Loader) {
      window.Loader.show('Consultando datos de marketing en BD...');
    }
    try {
      const tok = (typeof localStorage !== 'undefined' && localStorage.getItem('crm_token')) || (typeof window !== 'undefined' && window.jwtToken) || '';
      const authHdr = tok ? { headers: { Authorization: `Bearer ${tok}` } } : null;
      const [json, accRes, campRes, advRes, aliasesRes] = await Promise.all([
        fetchAnalyticsWithRetry(force),
        fetch('/api/etl/accounts').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/etl/campaigns').then(r => r.ok ? r.json() : null).catch(() => null),
        authHdr ? fetch('/api/advisors', authHdr).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
        authHdr ? fetch('/api/advisors/aliases/all', authHdr).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null)
      ]);
      if (json) {
        Model.isFallback = false;
        Model.loadError = null;
        Model.lastUpdated = json.lastUpdated || new Date().toISOString();
        byDay.clear();
        MIN_QUERIED_FROM = null;
        MAX_QUERIED_TO = new Date().toISOString().slice(0, 10);
        ingestAnalyticsRows(json.data, null, MAX_QUERIED_TO);

        const loadedDays = [...byDay.keys()].sort();
        if (loadedDays.length > 0) {
          const nowD = new Date();
          const todayIso = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
          Model.hoy = R_TO < todayIso ? addDays(R_TO, 1) : R_TO;
          const lag = daysBetween(R_TO, todayIso);
          Model.staleWarning = lag > 2 ? `Última fecha sincronizada en BD: ${R_TO} (${lag} días de atraso).` : null;
        }

        // Conectar filtros de Cuenta y Campaña directamente al Cruce de Datos (/api/etl/accounts y /api/etl/campaigns) + opción OTRO
        const ctasFromCruce = (accRes && Array.isArray(accRes.accounts) && accRes.accounts.length > 0)
          ? [...new Set([...accRes.accounts.map((a) => a.nombre).filter(Boolean), 'OTRO'])].sort((a, b) => a.localeCompare(b, 'es'))
          : [...new Set([...json.data.map((r) => r.cuenta).filter(Boolean), 'OTRO'])].sort((a, b) => a.localeCompare(b, 'es'));
        if (ctasFromCruce.length > 0) {
          CUENTAS.length = 0;
          ctasFromCruce.forEach((c) => CUENTAS.push(c));
        }

        const cmpsFromCruce = (campRes && Array.isArray(campRes.campaigns) && campRes.campaigns.length > 0)
          ? [...new Set([...campRes.campaigns.map((c) => c.campana).filter(Boolean), 'OTRO'])].sort((a, b) => a.localeCompare(b, 'es'))
          : [...new Set([...json.data.map((r) => r.campana).filter(Boolean), 'OTRO'])].sort((a, b) => a.localeCompare(b, 'es'));
        if (cmpsFromCruce.length > 0) {
          CAMPANAS.length = 0;
          cmpsFromCruce.forEach((c) => CAMPANAS.push(c));
        }

        if (campRes && Array.isArray(campRes.campaigns) && campRes.campaigns.length > 0) {
          accountToCampaigns.clear();
          campaignToAccounts.clear();
        }

        // Conectar Lead rep y Rep al Cruce de Datos (/api/advisors y /api/advisors/aliases/all) + opción OTRO
        if (advRes && Array.isArray(advRes.advisors) && advRes.advisors.length > 0) {
          ADV = advRes.advisors.map((a) => ({
            id: a.id,
            name: a.name || a.nombre,
            lead_rep: a.lead_rep || '',
            fastgem_user: a.fastgem_user || '',
            ringcentral_user: a.ringcentral_user || '',
            cali: String(a.ubicacion || '').toLowerCase().includes('cali')
          }));
          if (aliasesRes && aliasesRes.aliases) ADV_ALIASES = aliasesRes.aliases;
          if (aliasesRes && aliasesRes.lead_rep_vigencias) ADV_LR_VIG = aliasesRes.lead_rep_vigencias;

          const lrSet = new Set();
          ADV.forEach((a) => {
            if (a.lead_rep) lrSet.add(a.lead_rep.trim());
            const vigs = ADV_LR_VIG[a.id];
            if (Array.isArray(vigs)) vigs.forEach((v) => { if (v.lead_rep) lrSet.add(v.lead_rep.trim()); });
          });
          lrSet.add('OTRO');
          const nextLR = Array.from(lrSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
          if (nextLR.length > 0) {
            LEAD_REPS.length = 0;
            nextLR.forEach((l) => LEAD_REPS.push(l));
          }
          // Filtrar REPS a los perfiles operativos: Ventas (GRUPO N) y Procesamiento/CS.
          // Esto deja fuera Marketing, IT, Soporte, Training y usuarios sin grupo asignado.
          const esVentasOCs = (a) => {
            const lr = (a.lead_rep || '').toUpperCase();
            return lr.includes('GRUPO') || lr.includes('(CS)');
          };
          const nextReps = uniq([...ADV.filter(esVentasOCs).map((a) => a.name), 'OTRO']);
          if (nextReps.length > 0) {
            REPS.length = 0;
            nextReps.forEach((r) => REPS.push(r));
          }
          const caliLeads = uniq(ADV.filter((a) => a.cali).map((a) => a.lead_rep)).map((x) => x.toUpperCase());
          quick.leadCali = LEAD_REPS.filter((l) => l !== 'OTRO' && caliLeads.some((c) => l.toUpperCase().includes(c)));
          quick.leadOtros = LEAD_REPS.filter((l) => l === 'OTRO' || !caliLeads.some((c) => l.toUpperCase().includes(c)));
        }

        const canonCuenta = new Map(CUENTAS.map((c) => [c.trim().toUpperCase(), c]));
        const canonCampana = new Map(CAMPANAS.map((c) => [c.trim().toUpperCase(), c]));
        const resolveKey = (map, raw) => (raw ? map.get(String(raw).trim().toUpperCase()) || String(raw).trim() : null);
        const addToGroup = (map, group, val) => {
          if (!val) return;
          if (!map.has(group)) map.set(group, new Set());
          map.get(group).add(val);
        };
        const toSortedList = (map) => Array.from(map.entries())
          .sort((a, b) => a[0].localeCompare(b[0], 'es'))
          .map(([label, set]) => ({ label, values: Array.from(set) }));

        const teamByCuentaKey = new Map();
        const cuentasByTeam = new Map();
        if (accRes && Array.isArray(accRes.accounts)) {
          accRes.accounts.forEach((a) => {
            const t = (a.team_a_cargo || 'Otro').trim() || 'Otro';
            const cName = resolveKey(canonCuenta, a.nombre);
            if (a.nombre) teamByCuentaKey.set(String(a.nombre).trim().toUpperCase(), t);
            addToGroup(cuentasByTeam, t, cName);
          });
          if (cuentasByTeam.size > 0) quick.cuentaTeams = toSortedList(cuentasByTeam);
        }
        if (campRes && Array.isArray(campRes.campaigns)) {
          const cuentasByPlat = new Map();
          const campanasByTeam = new Map();
          const campanasByPlat = new Map();
          campRes.campaigns.forEach((c) => {
            const p = (c.plataforma || 'Sin plataforma').trim() || 'Sin plataforma';
            const cTeam = (c.team_a_cargo || (c.cuenta && teamByCuentaKey.get(String(c.cuenta).trim().toUpperCase())) || 'Otro').trim() || 'Otro';
            const ctaName = resolveKey(canonCuenta, c.cuenta);
            const cmpName = resolveKey(canonCampana, c.campana);
            addToGroup(cuentasByPlat, p, ctaName);
            addToGroup(campanasByTeam, cTeam, cmpName);
            addToGroup(campanasByPlat, p, cmpName);
            if (ctaName && cmpName) linkCuentaCampana(ctaName, cmpName);
          });
          if (cuentasByPlat.size > 0) {
            const lst = toSortedList(cuentasByPlat);
            if (!lst.some((x) => x.label.toUpperCase() === 'SMS')) {
              const smsC = CUENTAS.filter((c) => c.toUpperCase().includes('SMS'));
              if (smsC.length) lst.push({ label: 'SMS', values: smsC });
            }
            quick.cuentaPlats = lst;
          }
          if (campanasByTeam.size > 0) quick.campanaTeams = toSortedList(campanasByTeam);
          if (campanasByPlat.size > 0) {
            const lst = toSortedList(campanasByPlat);
            if (!lst.some((x) => x.label.toUpperCase() === 'SMS')) {
              const smsM = CAMPANAS.filter((c) => c.toUpperCase().includes('SMS'));
              if (smsM.length) lst.push({ label: 'SMS', values: smsM });
            }
            quick.campanaPlats = lst;
          }
        }

        isRealLoaded = true;
        return true;
      }
    } catch (e) {
      console.warn('Error cargando live analytics para MarketingModel:', e);
      Model.isFallback = true;
      Model.loadError = e && e.message ? e.message : 'Error de conexión con la base de datos';
    }
    return false;
  }

  const Model = {
    dates, METRICS, METRIC_KEYS, RATIOS, view, dayHour, prevRange,
    CUENTAS, CAMPANAS, campanasDe, filterOptions, LEAD_REPS, REPS, quick,
    hoy: R.hoy, capturado: R.capturado, lastUpdated: R.capturado, rango: R.rangoDias, diaHoraRango: DHR,
    isFallback: false, loadError: null, staleWarning: null,
    loadRealData,
    ensureRange,
    isNeededRange,
    isLoaded: () => isRealLoaded
  };

  window.Model = Model;
  window.MarketingModel = Model;
})();
