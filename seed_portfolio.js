'use strict';

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query, initDB, usePostgres } = require('./db');

function makeRng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoDateDaysAgo(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return d.toISOString().slice(0, 10);
}

async function seedUsersAndLeads() {
  if (usePostgres) {
    // Limpiar cuentas heredadas de la empresa si existieron antes de la limpieza
    await query(
      "DELETE FROM usuarios WHERE LOWER(email) IN ('carlos.guerra@allitechgroup.com', 'santiago.giraldo@alltegro.com', 'jose.perez@alltegro.com')"
    ).catch(() => {});
  }

  const passAdmin = bcrypt.hashSync('admin123', 10);
  const passLider = bcrypt.hashSync('lider123', 10);
  const passAsesor = bcrypt.hashSync('asesor123', 10);

  const users = [
    { nombre: 'Administrador General', email: 'admin@allitechgroup.com', pass: passAdmin, area: 'IT', rol_global: 'admin', rol_sistema: 'administrador', lead_rep: 'ADMIN', fg: null, rc: null, ubicacion: 'Miami', prioridad: 'Prioridad 1' },
    { nombre: 'Líder de Equipo (Grupo 1)', email: 'lider@allitechgroup.com', pass: passLider, area: 'Ventas', rol_global: 'user', rol_sistema: 'team_leader', lead_rep: 'Líder G1 (GRUPO 1)', fg: 'Lider G1', rc: 'Lider G1', ubicacion: 'Bogotá', prioridad: 'Prioridad 1' },
    { nombre: 'Líder de Equipo (Grupo 3)', email: 'lider2@allitechgroup.com', pass: passLider, area: 'Ventas', rol_global: 'user', rol_sistema: 'team_leader', lead_rep: 'Líder G3 (GRUPO 3)', fg: 'Lider G3', rc: 'Lider G3', ubicacion: 'Medellín', prioridad: 'Prioridad 1' },
    { nombre: 'Carlos Pérez', email: 'asesor1@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor', lead_rep: 'Líder G1 (GRUPO 1)', fg: 'Carlos Perez', rc: 'Carlos Perez', ubicacion: 'Bogotá', prioridad: 'Prioridad 1' },
    { nombre: 'María Rodríguez', email: 'asesor2@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor', lead_rep: 'Líder G1 (GRUPO 1)', fg: 'Maria Rodriguez', rc: 'Maria Rodriguez', ubicacion: 'Cali', prioridad: 'Prioridad 1' },
    { nombre: 'Valentina Ríos', email: 'asesor3@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor', lead_rep: 'Líder G3 (GRUPO 3)', fg: 'Valentina Rios', rc: 'Valentina Rios', ubicacion: 'Medellín', prioridad: 'Prioridad 1' },
    { nombre: 'Santiago Mejía', email: 'asesor4@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor', lead_rep: 'Líder G3 (GRUPO 3)', fg: 'Santiago Mejia', rc: 'Santiago Mejia', ubicacion: 'Bogotá', prioridad: 'Prioridad 2' },
    { nombre: 'Camila Duarte', email: 'asesor5@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor', lead_rep: 'Líder G5 (GRUPO 5)', fg: 'Camila Duarte', rc: 'Camila Duarte', ubicacion: 'Cali', prioridad: 'Prioridad 2' }
  ];

  const userIds = {};
  for (const u of users) {
    if (usePostgres) {
      const existing = await query('SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)', [u.email]);
      let userId;
      if (existing.rowCount > 0) {
        userId = existing.rows[0].id;
        await query(
          `UPDATE usuarios SET nombre = $1, lead_rep = $2, fastgem_user = COALESCE(fastgem_user, $3),
           ringcentral_user = COALESCE(ringcentral_user, $4), ubicacion = COALESCE(ubicacion, $5),
           prioridad_cola = COALESCE(prioridad_cola, $6), has_fastgem = TRUE, has_ringcentral = TRUE,
           permiso_analisis_leads = TRUE, permiso_todos_los_leads = TRUE, permiso_carga_leads = ($7 = 'administrador'),
           bypass_otp = FALSE
           WHERE id = $8`,
          [u.nombre, u.lead_rep, u.fg, u.rc, u.ubicacion, u.prioridad, u.rol_sistema, userId]
        );
      } else {
        const ins = await query(
          `INSERT INTO usuarios (nombre, email, password_hash, area, rol_global, lead_rep, fastgem_user, ringcentral_user,
           ubicacion, prioridad_cola, has_fastgem, has_ringcentral, permiso_analisis_leads, permiso_todos_los_leads,
           permiso_usuarios, permiso_vista_asesor, permiso_carga_leads, bypass_otp, activo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE,TRUE,TRUE,TRUE,$11,TRUE,$11,FALSE,TRUE) RETURNING id`,
          [u.nombre, u.email, u.pass, u.area, u.rol_global, u.lead_rep, u.fg, u.rc, u.ubicacion, u.prioridad, u.rol_sistema === 'administrador']
        );
        userId = ins.rows[0].id;
      }
      userIds[u.email] = userId;

      await query(
        `INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema, activo)
         VALUES ($1, 'gestion_leads', $2, TRUE)
         ON CONFLICT (usuario_id, sistema_slug) DO UPDATE SET rol_sistema = EXCLUDED.rol_sistema, activo = TRUE`,
        [userId, u.rol_sistema]
      );
      await query('DELETE FROM usuario_overrides WHERE usuario_id = $1', [userId]).catch(() => {});

      if (u.fg) {
        await query(
          `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente) VALUES ($1, $2, 'fastgem')
           ON CONFLICT DO NOTHING`,
          [userId, u.fg]
        ).catch(() => {});
      }
      if (u.rc) {
        await query(
          `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente) VALUES ($1, $2, 'ringcentral')
           ON CONFLICT DO NOTHING`,
          [userId, u.rc]
        ).catch(() => {});
      }
      if (u.lead_rep && u.lead_rep !== 'ADMIN') {
        const vig = await query('SELECT 1 FROM etl_usuario_leadrep_vigencia WHERE usuario_id = $1 LIMIT 1', [userId]);
        if (vig.rowCount === 0) {
          await query(
            'INSERT INTO etl_usuario_leadrep_vigencia (usuario_id, lead_rep, desde, hasta) VALUES ($1, $2, NULL, NULL)',
            [userId, u.lead_rep]
          );
        } else {
          await query(
            "UPDATE etl_usuario_leadrep_vigencia SET lead_rep = $1 WHERE usuario_id = $2 AND lead_rep IN ('GRUPO 1', 'GRUPO 3', 'GRUPO 5')",
            [u.lead_rep, userId]
          );
        }
      }
    } else {
      try {
        const uRes = await query(
          'INSERT INTO usuarios (nombre, email, password_hash, area, rol_global) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [u.nombre, u.email, u.pass, u.area, u.rol_global]
        );
        const userId = uRes.rows[0].id;
        await query(
          'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3)',
          [userId, 'gestion_leads', u.rol_sistema]
        );
      } catch (_) {}
    }
  }

  const firstNames = ['Juan', 'Carolina', 'Andrés', 'Diana', 'Roberto', 'Laura', 'Miguel', 'Sofía', 'Diego', 'Paula', 'Sebastián', 'Lucía', 'Mateo', 'Valeria', 'Daniel'];
  const lastNames = ['Torres', 'Gómez', 'Restrepo', 'Silva', 'Mendoza', 'Vargas', 'Salazar', 'Herrera', 'Castro', 'Morales', 'Ortiz', 'Rojas', 'Ramírez', 'Díaz', 'Navarro'];
  const cities = ['Miami, FL', 'Orlando, FL', 'Houston, TX', 'Dallas, TX', 'Atlanta, GA', 'Charlotte, NC'];
  const campaigns = [
    { camp: 'MRF_Fibra_Promo_2026', cuenta: 'META ROYI', plat: 'fb' },
    { camp: 'TMM_Mobile_Unlimited_2026', cuenta: 'META TAEKNO', plat: 'ig' },
    { camp: 'Google_Fiber_Search_2026', cuenta: 'GOOGLE FIBRA', plat: 'google' },
    { camp: 'Meca_Internet_Duo_2026', cuenta: 'MECA TELECOM', plat: 'fb' }
  ];
  const advisorIds = [
    userIds['asesor1@allitechgroup.com'],
    userIds['asesor2@allitechgroup.com'],
    userIds['asesor3@allitechgroup.com'],
    userIds['asesor4@allitechgroup.com'],
    userIds['asesor5@allitechgroup.com']
  ].filter(Boolean);

  // Seed historical CRM leads if fewer than 15
  const leadCountRes = await query('SELECT COUNT(*)::int AS c FROM leads');
  const existingLeads = parseInt(leadCountRes.rows[0]?.c || 0, 10);
  if (existingLeads < 15) {
    const rng = makeRng('crm-leads-portfolio-2026');
    for (let i = 0; i < 45; i++) {
      const fn = firstNames[i % firstNames.length];
      const ln = lastNames[(i * 3 + 2) % lastNames.length];
      const fullName = `${fn} ${ln}`;
      const phone = `+1 (305) ${String(200 + (i * 17) % 700)}-${String(1000 + (i * 137) % 8999)}`;
      const email = `${fn.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.${ln.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.${i + 1}@example.com`;
      const city = cities[i % cities.length];
      const c = campaigns[i % campaigns.length];
      const daysAgo = Math.floor(rng() * 25);
      const bucket = i % 5;
      let assignedTo = null;
      let estado = 'pendiente';
      let attemptStatus = 'sin_llamar';
      let resultado = null;
      let numeroIntento = null;
      let saleAmount = null;
      let planType = null;

      if (bucket === 1 && advisorIds.length) {
        estado = 'pendiente';
        attemptStatus = 'buzon';
        numeroIntento = '1er intento';
      } else if (bucket === 2 && advisorIds.length) {
        assignedTo = advisorIds[i % advisorIds.length];
        estado = 'volver_llamar';
        attemptStatus = 'contesta';
        numeroIntento = '1er intento';
      } else if (bucket === 3 && advisorIds.length) {
        assignedTo = advisorIds[i % advisorIds.length];
        estado = 'completado';
        attemptStatus = 'contesta';
        resultado = 'venta';
        numeroIntento = '1er intento';
        saleAmount = 65 + (i % 4) * 20;
        planType = ['Fiber 300M', 'Fiber 1G', 'Wireless Unlimited', 'Duo TV + Internet'][i % 4];
      } else if (bucket === 4 && advisorIds.length) {
        assignedTo = advisorIds[i % advisorIds.length];
        estado = 'completado';
        attemptStatus = 'contesta';
        resultado = i % 2 === 0 ? 'no_interesado' : 'no_califica';
        numeroIntento = '2do intento';
      }

      const rowId = `portfolio_lead_${i + 1}`;
      if (usePostgres) {
        await query(
          `INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign, cuenta, platform, form_responses,
           lead_date, fecha_meta, hora_agrupada, assigned_to, attempt_status, estado, resultado, numero_intento, sale_amount, plan_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, NOW() - ($10 || ' days')::INTERVAL, (CURRENT_DATE - $10::int), $11, $12, $13, $14, $15, $16, $17, $18)
           ON CONFLICT (sheets_row_id) DO NOTHING`,
          [
            rowId, fullName, phone, email, city, c.camp, c.cuenta, c.plat,
            `Interesado en ${planType || 'Internet Residencial'} - ${city}`,
            daysAgo, `${String(9 + (i % 10)).padStart(2, '0')}:00`,
            assignedTo, attemptStatus, estado, resultado, numeroIntento, saleAmount, planType
          ]
        );
      } else {
        await query(
          `INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign, form_responses)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [rowId, fullName, phone, email, city, c.camp, `Interesado en servicio - ${city}`]
        );
      }
    }
  }

  // Ensure fresh synthetic leads exist for TODAY (Bogota) so "Hoy" in Dashboard Leads is always populated
  if (usePostgres && advisorIds.length) {
    const todayIso = isoDateDaysAgo(0);
    const todayCheck = await query(
      `SELECT COUNT(*)::int AS c FROM leads
       WHERE (COALESCE(lead_date, fecha_meta + hora_meta) AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota')::date = (NOW() AT TIME ZONE 'America/Bogota')::date`
    );
    if ((todayCheck.rows[0]?.c || 0) < 6) {
      for (let i = 0; i < 8; i++) {
        const fn = firstNames[(i + 5) % firstNames.length];
        const ln = lastNames[(i * 2 + 1) % lastNames.length];
        const c = campaigns[i % campaigns.length];
        const city = cities[i % cities.length];
        const assignedTo = i < 2 ? null : advisorIds[i % advisorIds.length];
        const isSale = i === 2 || i === 5;
        const isCallback = i === 3 || i === 6;
        const estado = isSale ? 'completado' : (isCallback ? 'volver_llamar' : 'pendiente');
        const attemptStatus = assignedTo ? (i === 4 ? 'buzon' : 'contesta') : 'sin_llamar';
        const resultado = isSale ? 'venta' : (i === 7 ? 'no_interesado' : null);
        const numeroIntento = assignedTo ? '1er intento' : null;
        const planType = isSale ? 'Fiber 1G' : null;
        const saleAmount = isSale ? 95 : null;
        const hourUtc = 14 + (i % 6); // 09:00-14:00 Bogota
        const rowId = `portfolio_today_${todayIso}_${i + 1}`;
        await query(
          `INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign, cuenta, platform, form_responses,
           lead_date, fecha_meta, hora_agrupada, assigned_to, attempt_status, estado, resultado, numero_intento, sale_amount, plan_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, (CURRENT_DATE + ($10 || ' hours')::INTERVAL), CURRENT_DATE, $11, $12, $13, $14, $15, $16, $17, $18)
           ON CONFLICT (sheets_row_id) DO NOTHING`,
          [
            rowId, `${fn} ${ln}`, `+1 (305) 7${String(10 + i).padStart(2, '0')}-${String(2100 + i * 111)}`,
            `hoy.${i + 1}.${todayIso}@example.com`, city, c.camp, c.cuenta, c.plat,
            `Lead del día interesado en ${c.camp}`,
            hourUtc, `${String(hourUtc - 5).padStart(2, '0')}:00`,
            assignedTo, attemptStatus, estado, resultado, numeroIntento, saleAmount, planType
          ]
        );
      }
    }
  }

  return userIds;
}

async function seedAnalyticsPostgres(userIds) {
  if (!usePostgres) return;

  // Normalize any previous 'Installed'/'Scheduled' Fastgem statuses to match Looker STATUS enum
  await pool.query("UPDATE analisis_marketing.fastgem SET estado = 'Completed', extra_data = jsonb_set(COALESCE(extra_data, '{}'::jsonb), '{WO Status}', '\"Completed\"') WHERE estado = 'Installed'").catch(() => {});
  await pool.query("UPDATE analisis_marketing.fastgem SET estado = 'Pending', extra_data = jsonb_set(COALESCE(extra_data, '{}'::jsonb), '{WO Status}', '\"Pending\"') WHERE estado = 'Scheduled'").catch(() => {});

  // 1. Cuentas & Mapeo de Campañas
  const accounts = [
    { nombre: 'META ROYI', team: 'Marketing Cali', campana: 'Royi Fibra Meta', fg: ['Royi Fibra FG', 'MRF_Fibra_Promo_2026'], rc: ['Queue Royi Fibra', 'Royi Inbound'], gads: ['MRF_Fibra_Promo_2026'], meta: ['MRF_Fibra_Promo_2026'], plat: 'Meta Ads' },
    { nombre: 'META TAEKNO', team: 'Marketing Cali', campana: 'Taekno Mobile', fg: ['Taekno Mob FG', 'TMM_Mobile_Unlimited_2026'], rc: ['Queue Taekno Mobile', 'Taekno Inbound'], gads: ['TMM_Mobile_Unlimited_2026'], meta: ['TMM_Mobile_Unlimited_2026'], plat: 'Meta Ads' },
    { nombre: 'GOOGLE FIBRA', team: 'Marketing Cali', campana: 'Fibra Residencial Google', fg: ['Google Fiber FG', 'Google_Fiber_Search_2026'], rc: ['Queue Fiber Search', 'Fiber Google Queue'], gads: ['Google_Fiber_Search_2026', 'Fiber_Exact_Match'], meta: [], plat: 'Google Ads' },
    { nombre: 'MECA TELECOM', team: 'Otro', campana: 'Meca Internet Pro', fg: ['Meca Internet FG', 'Meca_Internet_Duo_2026'], rc: ['Queue Meca Pro', 'Meca Inbound'], gads: ['Meca_Internet_Duo_2026'], meta: ['Meca_Internet_Duo_2026'], plat: 'Meta Ads' }
  ];

  await pool.query("DELETE FROM analisis_marketing.etl_mapeo_cuentas WHERE cuenta = 'META TAEKNO WL'").catch(() => {});

  for (const acc of accounts) {
    await pool.query(
      `INSERT INTO analisis_marketing.etl_cuentas (nombre, team_a_cargo)
       VALUES ($1, $2) ON CONFLICT (nombre) DO UPDATE SET team_a_cargo = EXCLUDED.team_a_cargo`,
      [acc.nombre, acc.team]
    );

    const existingMap = await pool.query(
      'SELECT id FROM analisis_marketing.etl_mapeo_cuentas WHERE cuenta = $1 AND campana = $2 LIMIT 1',
      [acc.nombre, acc.campana]
    );
    let mapeoId;
    if (existingMap.rowCount === 0) {
      const mRes = await pool.query(
        `INSERT INTO analisis_marketing.etl_mapeo_cuentas
         (cuenta, campana, alias_fastgem, alias_ring_central, alias_google_ads, alias_meta, marketing_cali, team_a_cargo, plataforma)
         VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,$9) RETURNING id`,
        [
          acc.nombre, acc.campana,
          JSON.stringify(acc.fg), JSON.stringify(acc.rc), JSON.stringify(acc.gads), JSON.stringify(acc.meta),
          acc.team === 'Marketing Cali', acc.team, acc.plat
        ]
      );
      mapeoId = mRes.rows[0].id;
    } else {
      mapeoId = existingMap.rows[0].id;
    }

    const existingAn = await pool.query('SELECT 1 FROM analisis_marketing.etl_anuncios WHERE mapeo_id = $1 LIMIT 1', [mapeoId]);
    if (existingAn.rowCount === 0) {
      await pool.query(
        `INSERT INTO analisis_marketing.etl_anuncios (mapeo_id, plataforma, nombre_anuncio, descripcion, nombre_cola)
         VALUES ($1, $2, $3, $4, $5)`,
        [mapeoId, acc.plat, `Anuncio ${acc.campana}`, `Campaña promocional de portafolio para ${acc.campana}.`, acc.rc[0]]
      );
    }
  }

  // 2. Proveedores y Config Global
  const paquetes = [
    ['AT&T Fiber', 'Fiber 300M', 1, 1.0, 1.2, 'INTERNET'],
    ['AT&T Fiber', 'Fiber 1000M', 1, 1.5, 1.8, 'INTERNET'],
    ['AT&T Wireless', '2 Lines Unlimited', 2, 2.0, 2.5, 'WIRELESS'],
    ['Spectrum', 'Internet + TV Duo', 2, 1.8, 2.2, 'VIDEO'],
    ['Frontier', 'Fiber 500M', 1, 1.2, 1.4, 'INTERNET']
  ];
  for (const [prov, pkg, cant, pb, pai, cat] of paquetes) {
    await pool.query(
      `INSERT INTO analisis_marketing.etl_proveedores_paquetes
       (proveedor, paquete, cant_productos, puntos_base, puntos_asesor_integral, categoria_servicio)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (paquete) DO NOTHING`,
      [prov, pkg, cant, pb, pai, cat]
    );
  }
  const cfgCount = await pool.query('SELECT COUNT(*)::int AS c FROM analisis_marketing.etl_configuracion_global');
  if ((cfgCount.rows[0]?.c || 0) === 0) {
    await pool.query(
      `INSERT INTO analisis_marketing.etl_configuracion_global
       (valor_punto, meta_wireless, meta_internet, meta_video, meta_otro, meta_bono_1, valor_bono_1, meta_bono_2, valor_bono_2)
       VALUES (7500, 12, 20, 8, 2, 25, 250000, 40, 500000)`
    );
  }

  // 3. Top up Google Ads, Meta Ads, Fastgem, Fastgem Leads & RingCentral up to CURRENT_DATE
  const { rows: maxRow } = await pool.query("SELECT MAX(fecha)::text AS max_f FROM analisis_marketing.google_ads");
  const todayIso = isoDateDaysAgo(0);
  const maxFecha = maxRow[0]?.max_f ? maxRow[0].max_f.slice(0, 10) : null;

  let startDaysAgo = 59;
  if (maxFecha) {
    if (maxFecha >= todayIso) {
      startDaysAgo = -1; // already up to date
    } else {
      const diff = Math.floor((new Date(`${todayIso}T00:00:00Z`) - new Date(`${maxFecha}T00:00:00Z`)) / 86400000);
      startDaysAgo = Math.min(59, Math.max(0, diff - 1));
    }
  }

  if (startDaysAgo >= 0) {
    console.log(`[SEED PORTFOLIO] Generando datos sintéticos de Marketing (${startDaysAgo + 1} día(s) hasta ${todayIso})...`);
    const advisors = [
      { rep: 'Carlos Perez', leadRep: 'GRUPO 1' },
      { rep: 'Maria Rodriguez', leadRep: 'GRUPO 1' },
      { rep: 'Valentina Rios', leadRep: 'GRUPO 3' },
      { rep: 'Santiago Mejia', leadRep: 'GRUPO 3' },
      { rep: 'Camila Duarte', leadRep: 'GRUPO 5' }
    ];
    const usCities = [
      ['Miami', 'FL'], ['Orlando', 'FL'], ['Tampa', 'FL'],
      ['Houston', 'TX'], ['Dallas', 'TX'], ['Atlanta', 'GA']
    ];
    const firstNames = ['John', 'Emily', 'Carlos', 'Sarah', 'Michael', 'Sofia', 'David', 'Jessica', 'Luis', 'Ana'];
    const lastNames = ['Smith', 'Garcia', 'Johnson', 'Martinez', 'Brown', 'Lopez', 'Davis', 'Hernandez', 'Miller', 'Wilson'];
    const woStatuses = ['Completed', 'Completed', 'Completed', 'Pending', 'In Review', 'Not Schduled', 'Cancelled'];

    const { rows: maxFg } = await pool.query("SELECT COALESCE(MAX(id), 0)::int AS m FROM analisis_marketing.fastgem");
    const { rows: maxRc } = await pool.query("SELECT COALESCE(MAX(id), 0)::int AS m FROM analisis_marketing.ring_central");
    let fgSeq = 100001 + (maxFg[0]?.m || 0) * 10;
    let rcSessionSeq = 500001 + (maxRc[0]?.m || 0) * 10;

    for (let daysAgo = startDaysAgo; daysAgo >= 0; daysAgo--) {
      const fecha = isoDateDaysAgo(daysAgo);
      const rng = makeRng(`day-${fecha}`);
      const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay();
      const dayScale = dow === 0 ? 0.35 : (dow === 6 ? 0.65 : 1.0);

      for (let ai = 0; ai < accounts.length; ai++) {
        const acc = accounts[ai];
        const weight = (1.25 - ai * 0.18) * dayScale;

        if (acc.gads.length > 0) {
          const gCamp = acc.gads[0];
          const impr = Math.round((700 + rng() * 600) * weight);
          const clics = Math.round(impr * (0.045 + rng() * 0.03));
          const costo = Number((clics * (1.8 + rng() * 1.4)).toFixed(2));
          const llamadas = Math.max(1, Math.round(clics * (0.18 + rng() * 0.1)));
          await pool.query(
            `INSERT INTO analisis_marketing.google_ads (fecha, hora, campana_ad, impresiones, clics, costo, cuenta, campana, conversiones, extra_data)
             VALUES ($1, 12, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
             ON CONFLICT (campana, fecha, hora) DO NOTHING`,
            [
              fecha, gCamp, impr, clics, costo, acc.nombre, gCamp, llamadas,
              JSON.stringify({ 'Campaña': gCamp, 'Llamadas telefónicas': String(llamadas), 'Cuenta': acc.nombre })
            ]
          );
        }

        if (acc.meta.length > 0) {
          const mCamp = acc.meta[0];
          const impr = Math.round((1800 + rng() * 1400) * weight);
          const clics = Math.round(impr * (0.025 + rng() * 0.015));
          const costo = Number((clics * (0.85 + rng() * 0.65)).toFixed(2));
          const resultados = Math.max(1, Math.round(clics * (0.14 + rng() * 0.08)));
          await pool.query(
            `INSERT INTO analisis_marketing.meta_ads
             (fecha, campaign, ad_name, tipo_resultado, impresiones, clics, resultados, costo, reporte_desde, reporte_hasta, extra_data)
             VALUES ($1, $2, $3, 'lead', $4, $5, $6, $7, $1, $1, $8::jsonb)
             ON CONFLICT (fecha, campaign, ad_name, tipo_resultado) DO NOTHING`,
            [
              fecha, mCamp, `${acc.campana} Video 1`, impr, clics, resultados, costo,
              JSON.stringify({ 'Campaign': mCamp, 'Cuenta': acc.nombre })
            ]
          );
        }

        const numSales = Math.max(0, Math.round((0.8 + rng() * 2.1) * weight));
        for (let s = 0; s < numSales; s++) {
          const cid = String(fgSeq++);
          const adv = advisors[(daysAgo + ai + s) % advisors.length];
          const pkgInfo = paquetes[(ai + s) % paquetes.length];
          const [city, state] = usCities[(daysAgo + s) % usCities.length];
          const cust = `${firstNames[(daysAgo + s) % firstNames.length]} ${lastNames[(ai + s * 2) % lastNames.length]}`;
          const hour = 9 + ((s * 3 + ai) % 10);
          const revenue = Number((55 + pkgInfo[2] * 35 + rng() * 40).toFixed(2));
          const woStatus = woStatuses[(daysAgo + ai + s) % woStatuses.length];
          const extra = {
            'ID': cid,
            'Install Date': fecha,
            'WO Created Date': `${fecha} ${String(hour).padStart(2, '0')}:15:00`,
            'WO Status': woStatus,
            'Cant. Productos': String(pkgInfo[2]),
            'Cant. Clientes': '1',
            'Provider': pkgInfo[0],
            'Package': pkgInfo[1],
            'Rep': adv.rep,
            'Lead Rep': adv.leadRep,
            'Campaign': acc.fg[0],
            'Cuenta': acc.nombre,
            'City': city,
            'US State': state
          };
          await pool.query(
            `INSERT INTO analisis_marketing.fastgem
             (cliente_id, fecha, customer, biz_name, phone_1, producto, campana_cruda, campana, cuenta, estado, revenue, cantidad_cruda, extra_data)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
             ON CONFLICT (cliente_id) DO NOTHING`,
            [
              cid, fecha, cust, `${cust} Home`, `+1305555${cid.slice(-4)}`,
              pkgInfo[1], acc.fg[0], acc.fg[0], acc.nombre,
              woStatus, revenue, String(pkgInfo[2]), JSON.stringify(extra)
            ]
          );
        }

        const numLeads = Math.max(1, Math.round((1.5 + rng() * 2.5) * weight));
        for (let l = 0; l < numLeads; l++) {
          const adv = advisors[(daysAgo + ai + l) % advisors.length];
          const [city, state] = usCities[(daysAgo + l + 1) % usCities.length];
          const fn = firstNames[(daysAgo + l) % firstNames.length];
          const ln = lastNames[(ai + l) % lastNames.length];
          const converted = l === 0 ? 'Yes' : '';
          const hour = 8 + ((l * 2 + ai) % 11);
          const extra = {
            'State': state,
            'City': city,
            'Rep': adv.rep,
            'Converted': converted,
            'Proveedor solicitado/Keyword': paquetes[(ai + l) % paquetes.length][0],
            'Tipo de llamada/ Type of call': l % 2 === 0 ? 'Inbound Call' : 'Web Form'
          };
          await pool.query(
            `INSERT INTO analisis_marketing.leads_fastgem
             (first_name, last_name, mobile_phone, email, status, campaign, rep, created_date, extra_data)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
            [
              fn, ln, `+1786555${String(1000 + ((daysAgo * 13 + l) % 8999))}`,
              `${fn.toLowerCase()}.${ln.toLowerCase()}@example.com`,
              converted ? 'Converted' : (l % 2 === 0 ? 'Contacted' : 'New'),
              acc.fg[0], adv.rep, `${fecha} ${String(hour).padStart(2, '0')}:30:00`,
              JSON.stringify(extra)
            ]
          );
        }

        const numCalls = Math.max(1, Math.round((2.5 + rng() * 4.0) * weight));
        for (let c = 0; c < numCalls; c++) {
          const sid = `RC_${rcSessionSeq++}`;
          const adv = advisors[(daysAgo + ai + c) % advisors.length];
          const hour = 9 + ((c * 2 + ai) % 10);
          const horaStr = `${String(hour).padStart(2, '0')}:${String((c * 11) % 60).padStart(2, '0')}:00`;
          const isAnswered = rng() > 0.22;
          const resultStr = isAnswered ? 'Answered' : 'Missed';
          const durSeg = isAnswered ? Math.round(90 + rng() * 360) : 0;
          const durTxt = `${String(Math.floor(durSeg / 60)).padStart(2, '0')}:${String(durSeg % 60).padStart(2, '0')}`;
          const queue = acc.rc[0];
          const extra = {
            'Session Id': sid,
            'Result': resultStr,
            'Call Direction': 'Inbound',
            'Queue': queue,
            'To Name': adv.rep,
            'Rep': adv.rep,
            'Call Start Time': `${fecha} ${horaStr}`
          };
          await pool.query(
            `INSERT INTO analisis_marketing.ring_central
             (tipo, direccion, desde_numero, para_numero, nombre, fecha, hora, accion, resultado, duracion_texto, campana_cruda, queue_name, duracion_seg, asesor, cuenta, llamadas_realizadas, extra_data)
             VALUES ('Voice','Inbound',$1,'+18005550199',$2,$3,$4,'Incoming Call',$5,$6,$7,$8,$9,$2,$10,1,$11::jsonb)`,
            [
              `+1305444${String(1000 + ((daysAgo * 17 + c) % 8999))}`,
              adv.rep, fecha, horaStr, resultStr, durTxt,
              queue, queue, durSeg, acc.nombre, JSON.stringify(extra)
            ]
          );
        }
      }
    }
  }

  // 4. Email Marketing (Brevo synthetic campaigns + events)
  const { rows: brevoCount } = await pool.query('SELECT COUNT(*)::int AS c FROM analisis_marketing.brevo_campaigns');
  if ((brevoCount[0]?.c || 0) === 0) {
    const camps = [
      { id: 1001, name: 'Promo Fibra Verano 2026', subject: 'Internet Fibra 1G desde $49/mes', sent: 4200, deliv: 4080, views: 1890, uviews: 1520, clicks: 390, uclicks: 310, days: 4 },
      { id: 1002, name: 'Reactivación Leads Inactivos', subject: 'Oferta exclusiva de portabilidad', sent: 3100, deliv: 2990, views: 1210, uviews: 980, clicks: 245, uclicks: 198, days: 12 },
      { id: 1003, name: 'Bundle Wireless + Internet', subject: 'Ahorra 30% combinando tus servicios', sent: 5400, deliv: 5250, views: 2450, uviews: 1990, clicks: 520, uclicks: 420, days: 22 }
    ];
    for (const bc of camps) {
      const sentDate = isoDateDaysAgo(bc.days);
      await pool.query(
        `INSERT INTO analisis_marketing.brevo_campaigns
         (campaign_id, name, subject, status, type, sender_name, sender_email, sent_date, sent, delivered, viewed, unique_views, opens_rate, clickers, unique_clicks, hard_bounces, soft_bounces, unsubscriptions, stats_by_device, links_stats)
         VALUES ($1,$2,$3,'sent','classic','Marketing Hub','marketing@example.com',$4,$5,$6,$7,$8,$9,$10,$11,35,85,18,$12::jsonb,$13::jsonb)
         ON CONFLICT (campaign_id) DO NOTHING`,
        [
          bc.id, bc.name, bc.subject, `${sentDate} 10:00:00`,
          bc.sent, bc.deliv, bc.views, bc.uviews, Number(((bc.uviews / bc.deliv) * 100).toFixed(2)),
          bc.clicks, bc.uclicks,
          JSON.stringify({ desktop: { viewed: Math.round(bc.uviews * 0.42), clicks: Math.round(bc.uclicks * 0.45) }, mobile: { viewed: Math.round(bc.uviews * 0.58), clicks: Math.round(bc.uclicks * 0.55) } }),
          JSON.stringify({ 'https://example.com/promo-fibra': { clicks: Math.round(bc.uclicks * 0.7) }, 'https://example.com/cotizar': { clicks: Math.round(bc.uclicks * 0.3) } })
        ]
      );
    }
    await pool.query(
      `INSERT INTO analisis_marketing.brevo_lists (list_id, name, unique_subscribers, total_subscribers)
       VALUES (1, 'Leads Fibra Residencial', 6420, 6580), (2, 'Clientes Wireless Activos', 3180, 3210)
       ON CONFLICT (list_id) DO NOTHING`
    );
    await pool.query(
      `INSERT INTO analisis_marketing.brevo_events (campaign_id, campaign_name, email, event_type, url, event_at)
       VALUES
         (1001, 'Promo Fibra Verano 2026', 'juan.torres@example.com', 'opened', NULL, NOW() - INTERVAL '2 hours'),
         (1001, 'Promo Fibra Verano 2026', 'caro.gomez@example.com', 'click', 'https://example.com/promo-fibra', NOW() - INTERVAL '3 hours'),
         (1002, 'Reactivación Leads Inactivos', 'andres.f@example.com', 'delivered', NULL, NOW() - INTERVAL '1 day')`
    );
  }

  // 5. Lip & Costo de Gemini synthetic usage
  try {
    const { crearEsquema } = require('./lip/esquema');
    await crearEsquema(query);
    const { rows: maxLip } = await pool.query('SELECT MAX(dia)::text AS max_d FROM lip.consumo');
    const maxLipDia = maxLip[0]?.max_d ? maxLip[0].max_d.slice(0, 10) : null;
    if (!maxLipDia || maxLipDia < todayIso) {
      const lipStart = maxLipDia ? Math.min(13, Math.max(0, Math.floor((new Date(`${todayIso}T00:00:00Z`) - new Date(`${maxLipDia}T00:00:00Z`)) / 86400000) - 1)) : 13;
      const leaderIds = [userIds['lider@allitechgroup.com'], userIds['lider2@allitechgroup.com'], userIds['admin@allitechgroup.com']].filter(Boolean);
      const mesActual = todayIso.slice(0, 7);
      for (let dAgo = lipStart; dAgo >= 0; dAgo--) {
        const dia = isoDateDaysAgo(dAgo);
        const rng = makeRng(`lip-${dia}`);
        const llamadas = 4 + Math.floor(rng() * 10);
        const entrada = llamadas * (1200 + Math.floor(rng() * 600));
        const cache = Math.round(entrada * 0.45);
        const salida = llamadas * (320 + Math.floor(rng() * 180));
        const costo = Number(((entrada * 0.75 + cache * 0.075 + salida * 3.75) / 1e6).toFixed(6));
        await pool.query(
          `INSERT INTO lip.consumo (dia, tipo, modelo, llamadas, entrada, cache, salida, pensamiento, costo, estimadas)
           VALUES ($1, 'pregunta', 'gemini-2.5-flash', $2, $3, $4, $5, 0, $6, 0)
           ON CONFLICT (dia, tipo, modelo) DO NOTHING`,
          [dia, llamadas, entrada, cache, salida, costo]
        );
        if (leaderIds.length) {
          const uid = leaderIds[dAgo % leaderIds.length];
          await pool.query(
            `INSERT INTO lip.preguntas_dia (usuario_id, dia, n) VALUES ($1, $2, $3)
             ON CONFLICT (usuario_id, dia) DO NOTHING`,
            [uid, dia, Math.max(1, Math.floor(llamadas / 2))]
          );
          await pool.query(
            `INSERT INTO lip.gasto_mensual (usuario_id, mes, usd) VALUES ($1, $2, $3)
             ON CONFLICT (usuario_id, mes) DO UPDATE SET usd = lip.gasto_mensual.usd + EXCLUDED.usd`,
            [uid, mesActual, costo]
          );
        }
      }
      await pool.query(
        `INSERT INTO lip.config (clave, valor) VALUES ('ultimo_modelo', '"gemini-2.5-flash"'::jsonb)
         ON CONFLICT (clave) DO NOTHING`
      );
    }
  } catch (e) {
    console.warn('[SEED PORTFOLIO] Lip consumo aviso:', e.message);
  }

  // 6. Tickets de ejemplo
  try {
    const { asegurarTabla } = require('./routes/tickets');
    await asegurarTabla(query);
    const { rows: tkCnt } = await pool.query('SELECT COUNT(*)::int AS c FROM tickets');
    if ((tkCnt[0]?.c || 0) === 0) {
      const adminId = userIds['admin@allitechgroup.com'] || 4;
      const liderId = userIds['lider@allitechgroup.com'] || adminId;
      await pool.query(
        `INSERT INTO tickets (origen, estado, urgente, descripcion, seccion, usuario_id, usuario_nombre, usuario_email, nota)
         VALUES
           ('reporte', 'pendiente', TRUE, 'Ejemplo de ticket: revisar asignación automática de leads en horario pico.', 'Leads Meta', $1, 'Líder de Equipo (Grupo 1)', 'lider@allitechgroup.com', NULL),
           ('lip', 'en_revision', FALSE, 'Pregunta enviada a revisión desde Lip: comparativa semanal por campaña.', 'Lip', $1, 'Líder de Equipo (Grupo 1)', 'lider@allitechgroup.com', 'En análisis por soporte'),
           ('reporte', 'resuelto', FALSE, 'Validación de filtro de fechas en Dashboard General.', 'Dashboard General', $2, 'Administrador General', 'admin@allitechgroup.com', 'Verificado y resuelto')`,
        [liderId, adminId]
      );
    }
  } catch (e) {
    console.warn('[SEED PORTFOLIO] Tickets aviso:', e.message);
  }

  // 7. Historial ETL sintético
  try {
    const { rows: hCnt } = await pool.query('SELECT COUNT(*)::int AS c FROM analisis_marketing.etl_historial_cargas');
    if ((hCnt[0]?.c || 0) === 0) {
      await pool.query(
        `INSERT INTO analisis_marketing.etl_historial_cargas
         (platform, filename, total_rows, processed_rows, new_rows, updated_rows, date_min, date_max, uploaded_by)
         VALUES
           ('google_ads', 'google_ads_sintetico.csv', 180, 180, 180, 0, $1, $2, 'Administrador General'),
           ('meta_ads', 'meta_ads_sintetico.csv', 180, 180, 180, 0, $1, $2, 'Administrador General'),
           ('fastgem', 'fastgem_ventas_sintetico.xlsx', 394, 394, 394, 0, $1, $2, 'Administrador General')`,
        [isoDateDaysAgo(59), todayIso]
      );
    }
  } catch (e) {
    console.warn('[SEED PORTFOLIO] Historial ETL aviso:', e.message);
  }

  // 8. Biblioteca de medios sintética
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS analisis_marketing.etl_biblioteca_imagenes (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(200) NOT NULL,
        carpeta VARCHAR(120) NOT NULL DEFAULT 'General',
        imagen_data TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS analisis_marketing.etl_biblioteca_carpetas (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(120) UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      INSERT INTO analisis_marketing.etl_biblioteca_carpetas (nombre) VALUES ('General'), ('Logos'), ('Anuncios') ON CONFLICT (nombre) DO NOTHING;
    `);
    const { rows: imgCnt } = await pool.query('SELECT COUNT(*)::int AS c FROM analisis_marketing.etl_biblioteca_imagenes');
    if ((imgCnt[0]?.c || 0) === 0) {
      const svgLogo = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" rx="12" fill="#4f7cff"/><text x="80" y="52" font-family="Arial" font-size="18" font-weight="bold" fill="#fff" text-anchor="middle">HUB DEMO</text></svg>');
      const svgBanner = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" rx="12" fill="#10b981"/><text x="80" y="52" font-family="Arial" font-size="16" font-weight="bold" fill="#fff" text-anchor="middle">FIBRA 1G</text></svg>');
      await pool.query(
        `INSERT INTO analisis_marketing.etl_biblioteca_imagenes (nombre, carpeta, imagen_data)
         VALUES ('Logo Hub Portfolio', 'Logos', $1), ('Banner Campaña Fibra', 'Anuncios', $2)`,
        [svgLogo, svgBanner]
      );
    }
  } catch (e) {
    console.warn('[SEED PORTFOLIO] Biblioteca medios aviso:', e.message);
  }

  // Refresh catalog options so dropdowns populate
  try {
    const { refreshCatalogoOpciones } = require('./etl_processor');
    await refreshCatalogoOpciones(pool);
  } catch (e) {
    console.warn('[SEED PORTFOLIO] refreshCatalogoOpciones aviso:', e.message);
  }

  console.log('[SEED PORTFOLIO] Datos sintéticos de Marketing, Fastgem, RingCentral, Brevo, Lip, Tickets y Medios listos.');
}

async function run() {
  try {
    await initDB();
    const userIds = await seedUsersAndLeads();
    await seedAnalyticsPostgres(userIds);
    console.log('\n[SEED PORTFOLIO] ¡Base de datos lista para el portafolio!');
  } catch (err) {
    console.error('[SEED PORTFOLIO ERROR]', err);
    process.exitCode = 1;
  } finally {
    if (pool && typeof pool.end === 'function') {
      await pool.end().catch(() => {});
    }
  }
}

run();
