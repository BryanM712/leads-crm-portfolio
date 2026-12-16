'use strict';

// Pruebas de Entrega 2: conectores de Tickets y Brevo
// — SQL real en PGlite, RBAC por rol y rutas HTTP completas.
// Leads CRM, Liquidaciones y Solicitudes a Marketing no están habilitados todavía (decisión del usuario, 7 dic).
process.env.LIP_GEMINI_SIMULADO = '1';
delete process.env.LIP_PERMITIR_REINICIO;
delete process.env.LIP_TOPE_DIARIO_GLOBAL;

const test = require('node:test');
const assert = require('node:assert/strict');
const { crearBase, levantar, adaptar } = require('./ayuda');
const { SLUG_DE } = require('../permisos-hub');
const { perfilAccesoDashboard, DATASETS } = require('../dashboard-catalogo');
const { validarEspecificacion } = require('../dashboard-spec');
const { ejecutarDashboard } = require('../dashboard-ejecutor');

const ADMIN = { id: 1, rol: 'administrador' };
const NELSON = { id: 3, rol: 'team_leader' };
const ASESOR = { id: 4, rol: 'asesor' };
const MARKETING = { id: 6, rol: 'team_leader' };
const HOY = '2026-12-07';

const P_ADMIN = perfilAccesoDashboard(
  { id: 1, nombre: 'Admin Uno', rol: 'superadmin', rolHub: 'administrador', grupo: null, marketing: false },
  { veTickets: true }
);
const P_MKT = perfilAccesoDashboard(
  { id: 6, nombre: 'TL Sin Grupo', rol: 'lider', rolHub: 'team_leader', grupo: null, marketing: true },
  { veTickets: false }
);
const P_LIDER = perfilAccesoDashboard(
  { id: 3, nombre: 'Nelson Floyd', rol: 'lider', rolHub: 'team_leader', grupo: 'GRUPO 1', marketing: false },
  { veTickets: false }
);
const P_ASESOR = perfilAccesoDashboard(
  { id: 4, nombre: 'Asesor Uno', rol: 'lider', rolHub: 'asesor', grupo: 'GRUPO 1', marketing: false },
  { veTickets: false }
);

test('RBAC Entrega 2: matriz de permisos por rol para Tickets y Brevo (sin Leads CRM, Liquidaciones ni Solicitudes)', () => {
  // Leads CRM, Liquidaciones y Solicitudes NO están activos todavía
  assert.equal(DATASETS.leads_crm, undefined);
  assert.equal(DATASETS.clientes_leads_crm, undefined);
  assert.equal(DATASETS.liquidaciones_equipo, undefined);
  assert.equal(DATASETS.solicitudes_marketing, undefined);

  // Brevo solo Súper Admin y Marketing
  assert.ok(P_ADMIN.datasetsPermitidos.includes('brevo_email'));
  assert.ok(P_MKT.datasetsPermitidos.includes('brevo_email'));
  assert.ok(!P_LIDER.datasetsPermitidos.includes('brevo_email'));
  assert.ok(!P_ASESOR.datasetsPermitidos.includes('brevo_email'));

  // Tickets solo con permiso crm_tickets o Súper Admin
  assert.ok(P_ADMIN.datasetsPermitidos.includes('tickets_hub'));
  assert.ok(!P_MKT.datasetsPermitidos.includes('tickets_hub'));
  assert.ok(!P_LIDER.datasetsPermitidos.includes('tickets_hub'));

  const vBloqTk = validarEspecificacion({
    titulo: 'Tickets sin permiso',
    bloques: [{ tipo: 'kpi_row', titulo: 'Tickets', dataset: 'tickets_hub', metricas: ['total'] }],
  }, P_LIDER);
  assert.equal(vBloqTk.ok, false);
  assert.equal(vBloqTk.bloqueadoPorRol, true);
});

test('SQL real en PGlite: Tickets y Brevo ejecutan con tablas y fechas iguales a hub', async () => {
  const pg = await crearBase();
  try {
    await pg.exec(`
      CREATE SCHEMA IF NOT EXISTS analisis_marketing;

      CREATE TABLE public.tickets (
        id serial PRIMARY KEY, origen varchar(20), estado varchar(20), urgente boolean DEFAULT false,
        seccion varchar(160), usuario_nombre varchar(255), creado_en timestamptz DEFAULT now()
      );
      INSERT INTO public.tickets (origen, estado, urgente, seccion, usuario_nombre, creado_en) VALUES
        ('lip', 'pendiente', false, 'Lip', 'Nelson Floyd', '2026-12-05 15:00:00-05'),
        ('reporte', 'pendiente', true, 'Dashboard General', 'Admin Uno', '2026-12-05 16:00:00-05'),
        ('reporte', 'resuelto', false, 'ETL', 'Admin Uno', '2026-12-05 17:00:00-05');

      CREATE TABLE analisis_marketing.brevo_campaigns (
        campaign_id bigint PRIMARY KEY, name varchar(255), status varchar(50),
        sent_date timestamp, scheduled_at timestamp, created_at_brevo timestamp,
        sent bigint, delivered bigint, unique_views bigint, unique_clicks bigint,
        hard_bounces bigint, soft_bounces bigint, unsubscriptions bigint
      );
      -- Fechas en UTC, como las guarda hub. La fecha que cuenta es la de envío, si no la programada, si no la de creación,
      -- en hora de Bogotá (services/brevo.js, getEffectiveDateStr). El rango de la prueba va del 1 al 6 de diciembre.
      INSERT INTO analisis_marketing.brevo_campaigns
        (campaign_id, name, status, sent_date, scheduled_at, created_at_brevo, sent, delivered, unique_views, unique_clicks, hard_bounces, soft_bounces, unsubscriptions) VALUES
        (1001, 'Campaña Fibra Dic', 'sent', '2026-12-05 10:00:00', NULL, '2026-12-05 09:00:00', 1000, 950, 380, 95, 30, 20, 5),
        -- 7 dic 03:00 UTC = 6 dic 22:00 en Bogotá: entra.
        (1002, 'Campaña Noche', 'sent', '2026-12-07 03:00:00', NULL, '2026-12-01 12:00:00', 1000, 1000, 400, 100, 0, 0, 0),
        -- 7 dic 06:00 UTC = 7 dic 01:00 en Bogotá: queda fuera.
        (1003, 'Campaña Madrugada', 'sent', '2026-12-07 06:00:00', NULL, '2026-12-01 12:00:00', 9000, 9000, 9000, 9000, 0, 0, 0),
        -- Sin envío: cuenta la fecha programada (2 dic), no la de creación (noviembre).
        (1004, 'Campaña Programada', 'queued', NULL, '2026-12-02 15:00:00', '2026-11-01 12:00:00', 50, 50, 20, 5, 0, 0, 0);
    `);

    const dbLectura = { query: adaptar(pg) };
    const todosBase = { fuente: 'base', corte: '2026-12-05', asesores: [], porFecha: {} };
    const rango = { tipo: 'rango', desde: '2026-12-01', hasta: '2026-12-06' };

    const specAdmin = validarEspecificacion({
      titulo: 'Panel módulos hub',
      periodo: rango,
      bloques: [
        { tipo: 'kpi_row', titulo: 'Tickets', dataset: 'tickets_hub', metricas: ['total', 'pendientes', 'urgentes', 'resueltos'] },
        { tipo: 'kpi_row', titulo: 'Brevo', dataset: 'brevo_email', metricas: ['enviados', 'entregados', 'tasaApertura', 'tasaClic'] },
      ],
    }, P_ADMIN);
    assert.equal(specAdmin.ok, true);
    const resAdmin = await ejecutarDashboard(specAdmin.spec, P_ADMIN, { todos: todosBase, hoy: HOY, dbLectura });

    assert.deepEqual(resAdmin.bloques[0].items.map((x) => x.valor), [3, 2, 1, 1]);
    // Brevo: entran 1001, 1002 (por la hora de Bogotá) y 1004 (por la fecha programada); 1003 queda fuera.
    assert.deepEqual(resAdmin.bloques[1].items.map((x) => x.valor), [2050, 2000, 40, 10]);
    assert.deepEqual(resAdmin.avisos, []);

    // Filtro de estado en Tickets: "pendientes" se aplica; "vendido" (estado de clientes) no es de tickets y se ignora.
    const conEstado = async (estado) => {
      const v = validarEspecificacion({
        titulo: 'Tickets con filtro', periodo: rango, filtros: { estado },
        bloques: [{ tipo: 'kpi_row', titulo: 'Tickets', dataset: 'tickets_hub', metricas: ['total'] }],
      }, P_ADMIN);
      assert.equal(v.ok, true);
      const r = await ejecutarDashboard(v.spec, P_ADMIN, { todos: todosBase, hoy: HOY, dbLectura });
      return r.bloques[0].items[0].valor;
    };
    assert.equal(await conEstado('pendientes'), 2);
    assert.equal(await conEstado('Resueltos'), 1);
    assert.equal(await conEstado('vendido'), 3);
  } finally {
    await pg.close();
  }
});

test('rutas HTTP Entrega 2: permiso dinámico crm_tickets y Brevo', async () => {
  const pg = await crearBase();
  let app;
  try {
    await pg.exec(`
      INSERT INTO app_menu (slug, label, parent_slug, orden) VALUES ('crm_tickets', 'Tickets', NULL, 46) ON CONFLICT DO NOTHING;
      INSERT INTO role_menu_perm (role_slug, menu_slug, allowed) VALUES ('administrador', 'crm_tickets', true) ON CONFLICT DO NOTHING;
    `);
    for (const uid of [3, 4, 6]) {
      await pg.query(
        `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES ($1, $2, true)
         ON CONFLICT (usuario_id, menu_slug) DO UPDATE SET allowed = true`,
        [uid, SLUG_DE.chat]
      );
    }
    app = await levantar({ pg });

    // Team Leader sin crm_tickets pide dashboard de Tickets -> rechazado
    const rTkNo = await app.pedir('POST', '/preguntar', {
      datos: NELSON,
      cuerpo: { pregunta: 'Hazme un dashboard de tickets de los últimos 7 días' },
    });
    assert.equal(rTkNo.status, 200);
    assert.equal(rTkNo.cuerpo.fueraDeTema, true);
    assert.equal(rTkNo.cuerpo.dashboard, undefined);

    // Se le da excepción crm_tickets a Nelson -> ahora SÍ puede generar dashboard de Tickets
    await pg.query("INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES (3, 'crm_tickets', true)");
    const rTkSi = await app.pedir('POST', '/preguntar', {
      datos: NELSON,
      cuerpo: { pregunta: 'Hazme un dashboard de tickets de los últimos 7 días' },
    });
    assert.equal(rTkSi.status, 200);
    assert.equal(rTkSi.cuerpo.fueraDeTema, false);
    assert.ok(rTkSi.cuerpo.dashboard.datos.bloques.some((b) => b.dataset === 'tickets_hub'));
    assert.ok(rTkSi.cuerpo.dashboard.codigo);

    // Si pierde crm_tickets antes de guardar, POST /dashboards rechaza con 403 aunque tenga código válido
    await pg.query("UPDATE usuario_overrides SET allowed = false WHERE usuario_id = 3 AND menu_slug = 'crm_tickets'");
    const rTkGuardarNo = await app.pedir('POST', '/dashboards', {
      datos: NELSON,
      cuerpo: { codigo: rTkSi.cuerpo.dashboard.codigo, titulo: 'Tickets revocados' },
    });
    assert.equal(rTkGuardarNo.status, 403);

    // Marketing (Santiago) pide Brevo -> permitido
    const rBrevo = await app.pedir('POST', '/preguntar', {
      datos: MARKETING,
      cuerpo: { pregunta: 'Ármame un tablero de Brevo de los últimos 30 días' },
    });
    assert.equal(rBrevo.status, 200);
    assert.ok(rBrevo.cuerpo.dashboard.datos.bloques.some((b) => b.dataset === 'brevo_email'));

    // Líder pide Brevo -> bloqueado sin gastar
    const rBrevoNo = await app.pedir('POST', '/preguntar', {
      datos: NELSON,
      cuerpo: { pregunta: 'Hazme un dashboard de Brevo de este mes' },
    });
    assert.equal(rBrevoNo.status, 200);
    assert.equal(rBrevoNo.cuerpo.fueraDeTema, true);

    // Súper Admin consulta Tickets y guarda en su historial (compatible con código del servidor tras PR #16)
    const rAdmTk = await app.pedir('POST', '/preguntar', {
      datos: ADMIN,
      cuerpo: { pregunta: 'Hazme un dashboard de tickets de esta semana' },
    });
    assert.equal(rAdmTk.status, 200);
    const cuerpoGuardar = rAdmTk.cuerpo.dashboard.codigo
      ? { codigo: rAdmTk.cuerpo.dashboard.codigo, titulo: 'Tickets semana' }
      : { titulo: 'Tickets semana', especificacion: rAdmTk.cuerpo.dashboard.especificacion, datos: rAdmTk.cuerpo.dashboard.datos };
    const rSave = await app.pedir('POST', '/dashboards', { datos: ADMIN, cuerpo: cuerpoGuardar });
    assert.equal(rSave.status, 201);
  } finally {
    if (app) await app.cerrar();
    await pg.close();
  }
});
