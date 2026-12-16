// Prueba de las consultas de cuentas y campañas (lip/datos-campanas.js) contra un PostgreSQL en memoria
// (PGlite) con las columnas que usan los tableros de hub. Comprueba que el SQL corre y que cuenta igual que
// esos tableros: cruce de cuentas, órdenes sin asesor, llamadas internas fuera y una por "Session Id".
// Correr con: npm run test:lip
const test = require('node:test');
const assert = require('node:assert/strict');
const { leerCampanas } = require('../datos-campanas');
const { SQL, etiquetaGrupo } = require('../datos-reales');

// MAPAS de datos-reales.js: se saca del texto de una de sus consultas.
const MAPAS = SQL.ventas.slice('WITH '.length, SQL.ventas.indexOf(',\n  Ventas AS'));

let pg;
test.before(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  pg = new PGlite();
  await pg.exec(`
    CREATE SCHEMA analisis_marketing;
    CREATE TABLE public.usuarios (id serial PRIMARY KEY, nombre text, lead_rep text);
    CREATE TABLE public.etl_asesor_alias (id serial PRIMARY KEY, usuario_id int, fuente text, alias text, desde date, hasta date);
    CREATE TABLE public.etl_usuario_leadrep_vigencia (id serial PRIMARY KEY, usuario_id int, lead_rep text, desde date, hasta date);
    CREATE TABLE analisis_marketing.etl_mapeo_cuentas (id serial PRIMARY KEY, cuenta text, campana text,
      alias_fastgem jsonb, alias_ring_central jsonb, alias_google_ads jsonb, alias_meta jsonb);
    CREATE TABLE analisis_marketing.etl_alias_vigencia (id serial PRIMARY KEY, mapeo_id int, fuente text, alias text, desde date, hasta date);
    CREATE TABLE analisis_marketing.fastgem (id serial PRIMARY KEY, fecha date, cliente_id text, campana text, campana_cruda text, extra_data jsonb);
    CREATE TABLE analisis_marketing.leads_fastgem (id serial PRIMARY KEY, created_date timestamp, campaign text, rep text, extra_data jsonb);
    CREATE TABLE analisis_marketing.ring_central (id serial PRIMARY KEY, fecha date, queue_name text, campana_cruda text, nombre text,
      asesor text, resultado text, direccion text, duracion_seg int, extra_data jsonb);
    CREATE TABLE analisis_marketing.google_ads (id serial PRIMARY KEY, fecha date, campana text, costo numeric, clics int, impresiones int, extra_data jsonb);
    CREATE TABLE analisis_marketing.meta_ads (id serial PRIMARY KEY, fecha date, campaign text, costo numeric, clics int, impresiones int, resultados int);
    CREATE TABLE public.leads (id serial PRIMARY KEY, lead_date timestamp, fecha_meta text, hora_meta text, created_at timestamp,
      cuenta text, campaign text, assigned_to int);

    INSERT INTO public.usuarios (id, nombre, lead_rep) VALUES (1, 'Ana Ruiz', 'NELSON FLOYD (GRUPO 1)');
    INSERT INTO public.etl_asesor_alias (usuario_id, fuente, alias) VALUES (1, 'fastgem', 'ana r'), (1, 'ringcentral', 'ana ruiz');
    INSERT INTO analisis_marketing.etl_mapeo_cuentas (cuenta, campana, alias_fastgem, alias_ring_central, alias_google_ads, alias_meta) VALUES
      ('ROYI Fibra', 'ROYI FIBRA GOOGLE', '["royi fibra g"]', '["royi queue"]', '["royi search"]', NULL),
      ('ROYI (Meta)', 'ROYI META LEADS', NULL, NULL, NULL, '["royi fb leads"]');
    -- Costos (7 dic, noche): dos días de Google en la misma campaña (se suman) y uno sin cruce; Meta por su alias.
    INSERT INTO analisis_marketing.google_ads (fecha, campana, costo, clics, impresiones, extra_data) VALUES
      ('2026-12-01', 'Royi Search', 10.5, 4, 100, '{"Llamadas telefónicas":"2"}'),
      ('2026-12-01', 'Royi Search', 4.25, 1, 50, '{}'),
      ('2026-12-01', 'Sin cruce', 3, 1, 10, '{}');
    INSERT INTO analisis_marketing.meta_ads (fecha, campaign, costo, clics, impresiones, resultados) VALUES
      ('2026-12-01', 'ROYI FB LEADS', 20, 8, 900, 3);

    -- 2 órdenes de ROYI (una de Ana, otra sin asesor) y 1 sin campaña en el cruce; 1 sin Install Date (no cuenta).
    INSERT INTO analisis_marketing.fastgem (fecha, cliente_id, campana, extra_data) VALUES
      ('2026-12-01', '101', 'ROYI FIBRA G', '{"Rep":"Ana R","Install Date":"12/05/2026","Cant. Productos":"2","Cant. Clientes":"1"}'),
      ('2026-12-01', '102', 'ROYI FIBRA G', '{"Rep":"Nadie","Install Date":"12/05/2026","Cant. Productos":"1"}'),
      ('2026-12-01', '103', 'OTRA', '{"Rep":"Ana R","Install Date":"12/05/2026"}'),
      ('2026-12-01', '104', 'ROYI FIBRA G', '{"Rep":"Ana R","Install Date":""}');
    INSERT INTO analisis_marketing.leads_fastgem (created_date, campaign, rep, extra_data) VALUES
      ('2026-12-01 10:00', 'ROYI FIBRA G', 'Ana R', '{"Converted":"yes"}'),
      ('2026-12-01 11:00', 'ROYI FIBRA G', 'Ana R', '{}');
    -- Dos tramos de la misma llamada (mismo Session Id) cuentan una; la interna y la perdida no cuentan.
    INSERT INTO analisis_marketing.ring_central (fecha, queue_name, nombre, resultado, direccion, duracion_seg, extra_data) VALUES
      ('2026-12-01', 'ROYI QUEUE', 'Ana Ruiz', 'Answered', 'Inbound', 60, '{"Session Id":"s1"}'),
      ('2026-12-01', 'ROYI QUEUE', 'Ana Ruiz', 'Answered', 'Inbound', 30, '{"Session Id":"s1"}'),
      ('2026-12-01', 'ROYI QUEUE', 'Ana Ruiz', 'Answered', 'Internal', 30, '{"Session Id":"s2"}'),
      ('2026-12-01', 'ROYI QUEUE', 'Ana Ruiz', 'Missed', 'Inbound', 0, '{"Session Id":"s3"}');
    INSERT INTO public.leads (lead_date, cuenta, campaign, assigned_to) VALUES
      ('2026-12-01 15:00', 'ROYI (Meta)', 'ROYI META', 1),
      ('2026-12-01 16:00', 'ROYI (Meta)', 'ROYI META', NULL);
  `);
});
test.after(async () => { if (pg) await pg.close(); });

test('campañas: las cuatro consultas corren y cuentan como los tableros de hub', async () => {
  const { filas } = await leerCampanas(pg, MAPAS, '2026-11-01', '2026-12-06', etiquetaGrupo);
  const de = (fuente) => filas.filter((f) => f.fuente === fuente)
    .map((f) => `${f.cuenta}|${f.campana}|${f.grupo}|${f.a}|${f.b}`).sort();

  assert.deepEqual(de('fastgem'), [
    'OTRO|OTRO|GRUPO 1|1|1',
    'ROYI Fibra|ROYI FIBRA GOOGLE|GRUPO 1|2|1',
    'ROYI Fibra|ROYI FIBRA GOOGLE|SIN GRUPO|1|1',
  ]);
  assert.deepEqual(de('fastgem_leads'), ['ROYI Fibra|ROYI FIBRA GOOGLE|GRUPO 1|2|1']);
  assert.deepEqual(de('ring_central'), ['ROYI Fibra|ROYI FIBRA GOOGLE|GRUPO 1|1|0']);
  assert.deepEqual(de('meta_leads'), ['ROYI (Meta)|ROYI META|GRUPO 1|1|0', 'ROYI (Meta)|ROYI META|SIN GRUPO|1|0']);
  assert.ok(filas.every((f) => f.fecha === '2026-12-01'));

  // Costos (7 dic, noche), como el tablero Marketing: costo, clics, impresiones y llamadas (Google) o resultados (Meta).
  const costos = (fuente) => filas.filter((f) => f.fuente === fuente)
    .map((f) => `${f.cuenta}|${f.campana}|${f.grupo}|${f.a}|${f.b}|${f.c}|${f.d}`).sort();
  assert.deepEqual(costos('google_ads'), ['OTRO|OTRO|SIN GRUPO|3|1|10|0', 'ROYI Fibra|ROYI FIBRA GOOGLE|SIN GRUPO|14.75|5|150|2']);
  assert.deepEqual(costos('meta_ads'), ['ROYI (Meta)|ROYI META LEADS|SIN GRUPO|20|8|900|3']);

  // Campaña original de FastGem (7 dic): la de "OTRO" conserva su nombre real; las demás fuentes no la traen.
  const fg = (fuente) => filas.filter((f) => f.fuente === fuente).map((f) => `${f.campana}|${f.campanaFg}`).sort();
  assert.deepEqual(fg('fastgem'), ['OTRO|OTRA', 'ROYI FIBRA GOOGLE|ROYI FIBRA G', 'ROYI FIBRA GOOGLE|ROYI FIBRA G']);
  assert.deepEqual(fg('fastgem_leads'), ['ROYI FIBRA GOOGLE|ROYI FIBRA G']);
  assert.ok(filas.filter((f) => !f.fuente.startsWith('fastgem')).every((f) => f.campanaFg === ''));
});

test('llamadas por asesor (7 dic): como Ring Central y Team Sales, una por Session Id, sin internas, solo contestadas', async () => {
  // Datos de arriba: s1 en dos tramos contestados (cuenta 1), s2 interna (no cuenta) y s3 perdida.
  // Antes Lip daba total 4 y llamadas 3; hub, desde el 4 dic, da 1.
  const { rows } = await pg.query(SQL.llamadas, ['2026-11-01', '2026-12-06']);
  assert.deepEqual(rows.map((r) => `${r.fecha}|${r.id}|${etiquetaGrupo(r.lead)}|${r.total}|${r.llamadas}|${r.no_contestadas}`),
    ['2026-12-01|1|GRUPO 1|1|1|1'], 'no contestadas sigue con el cálculo anterior (hasta hablarlo con Bryan)');
});

test('Meta Leads por asesor (7 dic): cuenta los asignados, con el grupo actual del asesor; los sin asesor no entran', async () => {
  const { rows } = await pg.query(SQL.metaLeads, ['2026-11-01', '2026-12-06']);
  assert.deepEqual(rows.map((r) => `${r.fecha}|${r.id}|${etiquetaGrupo(r.lead)}|${r.meta_leads}`), ['2026-12-01|1|GRUPO 1|1']);
});
