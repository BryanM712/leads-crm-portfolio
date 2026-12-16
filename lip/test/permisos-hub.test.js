// Pruebas de lip/permisos-hub.js: los permisos de Lip como filas de la matriz de "Usuarios y Accesos".
// PGlite en memoria (lip/test/ayuda.js): no toca ninguna base real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearBase, conexion, logMudo } = require('./ayuda');
const { crearEsquema } = require('../esquema');
const { MENUS_LIP, rolDeHub, sembrarMenus, leerCasillas, pasarCasillasAHub } = require('../permisos-hub');

let pg;
let query;
test.before(async () => {
  pg = await crearBase(); // ya siembra las filas de Lip, como db.js
  query = conexion(pg).query;
  await crearEsquema(query);
});
test.after(async () => { if (pg) await pg.close(); });

const plantilla = async (rol, slug) => (await query('SELECT allowed FROM role_menu_perm WHERE role_slug = $1 AND menu_slug = $2', [rol, slug])).rows[0]?.allowed;

test('rol de la matriz: misma regla que routes/accesos.js', () => {
  assert.equal(rolDeHub('admin', 'team_leader'), 'administrador', 'rol_global admin manda');
  assert.equal(rolDeHub('user', 'team_leader'), 'team_leader');
  assert.equal(rolDeHub('user', 'asesor'), 'asesor');
  assert.equal(rolDeHub('user', null), 'asesor');
  assert.equal(rolDeHub('user', 'administrador'), 'administrador');
  assert.equal(rolDeHub('user', 'admin'), 'administrador');
});

test('siembra: sección Lip con sus filas y valores de fábrica (chat de líderes apagado)', async () => {
  const menus = (await query("SELECT slug, parent_slug FROM app_menu WHERE slug LIKE 'lip%' ORDER BY orden")).rows;
  assert.equal(menus[0].slug, 'lip');
  assert.equal(menus.length, MENUS_LIP.length + 1);
  assert.ok(menus.slice(1).every((m) => m.parent_slug === 'lip'));
  assert.equal(await plantilla('team_leader', 'lip_chat'), false);
  assert.equal(await plantilla('team_leader', 'lip_indicadores'), true);
  assert.equal(await plantilla('team_leader', 'lip_costos'), false);
  assert.equal(await plantilla('administrador', 'lip_chat'), true);
  assert.equal(await plantilla('supervisor', 'lip_entrar'), undefined, 'supervisor y asesor quedan en No (sin fila)');
});

test('siembra otra vez: no pisa lo que un administrador ya cambió', async () => {
  await query("UPDATE role_menu_perm SET allowed = true WHERE role_slug = 'team_leader' AND menu_slug = 'lip_chat'");
  try {
    await sembrarMenus(query);
    assert.equal(await plantilla('team_leader', 'lip_chat'), true);
  } finally {
    await query("UPDATE role_menu_perm SET allowed = false WHERE role_slug = 'team_leader' AND menu_slug = 'lip_chat'");
  }
});

test('siembra: la fila "Tarjetas de los líderes" pasa a llamarse "Usuarios activos" (7 dic)', async () => {
  await query("UPDATE app_menu SET label = 'Tarjetas de los líderes (súper admin)' WHERE slug = 'lip_lideres'");
  await sembrarMenus(query);
  assert.equal((await query("SELECT label FROM app_menu WHERE slug = 'lip_lideres'")).rows[0].label, 'Usuarios activos (súper admin)');
  // Si un administrador le puso otro nombre, no se pisa.
  await query("UPDATE app_menu SET label = 'Otro nombre' WHERE slug = 'lip_lideres'");
  try {
    await sembrarMenus(query);
    assert.equal((await query("SELECT label FROM app_menu WHERE slug = 'lip_lideres'")).rows[0].label, 'Otro nombre');
  } finally {
    await query("UPDATE app_menu SET label = 'Usuarios activos (súper admin)' WHERE slug = 'lip_lideres'");
  }
});

test('casillas de un administrador de hub fuera de LIP_SUPERADMINS: solo sus excepciones (7 dic)', async () => {
  // id 5 = rol_global admin, sin rol en Gestión de Leads: la matriz lo cuenta como administrador.
  assert.equal((await leerCasillas(query, [5])).get(5).chat, false, 'la plantilla Administrador no le da el chat');
  await query("INSERT INTO usuario_overrides VALUES (5, 'lip_chat', true)");
  try {
    assert.equal((await leerCasillas(query, [5])).get(5).chat, true, 'con su excepción, sí');
  } finally {
    await query('DELETE FROM usuario_overrides');
  }
});

test('casillas efectivas: la excepción de la persona manda sobre la plantilla', async () => {
  await query("INSERT INTO usuario_overrides VALUES (3, 'lip_chat', true)");
  try {
    const c = await leerCasillas(query, [1, 3, 9, 4]);
    assert.equal(c.get(3).chat, true, 'Nelson con excepción');
    assert.equal(c.get(9).chat, false, 'Daniela con la plantilla de Team Leader');
    assert.equal(c.get(1).costos, true, 'administrador');
    assert.equal(c.get(4).entrar, false, 'un asesor no tiene filas de Lip');
    assert.equal((await leerCasillas(query, [])).size, 0);
  } finally {
    await query('DELETE FROM usuario_overrides');
  }
});

test('lo guardado en la antigua Configuración Lip pasa a la matriz una sola vez', async () => {
  await query(`INSERT INTO lip.usuario_config (usuario_id, permisos, limite_propio, limite_usd) VALUES
    (3, '{"chat": true, "alertas": true, "configuracion": true}', true, 2),
    (9, '{"chat": true}', false, NULL),
    (2, '{"costos": false, "configuracion": false}', false, NULL),
    (4, '{"chat": true}', false, NULL),
    (999, '{"chat": true}', false, NULL)`);
  // Daniela ya tiene una decisión en Usuarios y Accesos: se respeta.
  await query("INSERT INTO usuario_overrides VALUES (9, 'lip_chat', false)");
  const r = await pasarCasillasAHub(query, logMudo);
  assert.equal(r.personas, 5);
  const excepciones = (await query('SELECT usuario_id, menu_slug, allowed FROM usuario_overrides ORDER BY usuario_id, menu_slug')).rows
    .map((f) => `${f.usuario_id}|${f.menu_slug}|${f.allowed}`);
  assert.deepEqual(excepciones, ['2|lip_costos|false', '3|lip_chat|true', '9|lip_chat|false'],
    'solo lo distinto a la plantilla; sin "configuracion"; sin asesores ni usuarios que no existen; la de hub no se pisa');
  const cfg = (await query('SELECT usuario_id, permisos, limite_usd FROM lip.usuario_config ORDER BY usuario_id')).rows;
  assert.ok(cfg.every((f) => Object.keys(f.permisos).length === 0), 'las casillas se vacían en lip.usuario_config');
  assert.equal(Number(cfg.find((f) => f.usuario_id === 3).limite_usd), 2, 'el límite mensual se queda');
  assert.deepEqual(await pasarCasillasAHub(query, logMudo), { personas: 0, excepciones: 0 }, 'una segunda vez no hace nada');
  await query('DELETE FROM usuario_overrides');
  await query('DELETE FROM lip.usuario_config');
});
