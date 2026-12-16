// Pruebas del traspaso de la app aparte (lip/migrar-app-aparte.js) con PGlite: no toca ninguna base real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearBase, conexion } = require('./ayuda');
const { crearEsquema } = require('../esquema');
const { planear, aplicar, leerExportado, leerMapa, gastoPorMes, imprimirInforme, EXPORTADOR } = require('../migrar-app-aparte');

const HOY = '2026-12-10';

// Lo que sacaría el exportador en la consola de chatbot_lip (sin contraseñas).
function exportado(extra = {}) {
  return {
    version: 1,
    exportado: '2026-12-10T15:00:00.000Z',
    usuarios: [
      { id: 'nelson-floyd', nombre: 'Nelson Floyd', correo: 'TL@prueba.co', rol: 'lider', activo: true, permisos: { indicadores: true, alertas: false, comparaciones: true, chat: true } },
      { id: 'daniela-giraldo', nombre: 'Daniela Giraldo', correo: 'daniela.giraldo@allitechgroup.com', rol: 'lider', activo: true, permisos: null },
      { id: 'superadmin', nombre: 'Súper Admin', correo: 'superadmin@allitechgroup.com', rol: 'superadmin', activo: true, permisos: { lideres: true, usuarios: true, crearSuperadmin: false, costos: true } },
      { id: 'asesor-x', nombre: 'Asesor Uno', correo: 'asesor@prueba.co', rol: 'lider', activo: true, permisos: null },
    ],
    limitesDinero: { 'nelson-floyd': 2, 'daniela-giraldo': null },
    gasto: { 'nelson-floyd|2026-12': 0.4, 'nelson-floyd|2026-11': 0.9, 'daniela-giraldo|2026-12-03': 0.1, 'daniela-giraldo|2026-12-05': 0.05, 'superadmin|2026-12': 0.3 },
    comparaciones: { 'nelson-floyd': { semanal: '2026-12-08', mensual: '2026-11' } },
    consumo: {
      '2026-12-02': { pregunta: { llamadas: 3, entrada: 300, cache: 0, salida: 90, pensamiento: 0, costo: 0.01, estimadas: 0 } },
      '2026-12-03': { pregunta: { llamadas: 2, entrada: 200, cache: 10, salida: 60, pensamiento: 5, costo: 0.02, estimadas: 1 }, analisis: { llamadas: 1, entrada: 500, cache: 0, salida: 100, pensamiento: 0, costo: 0.005, estimadas: 0 } },
    },
    consumoModelo: { '2026-12-02': { 'gemini-3.8-flash': {} }, '2026-12-03': { 'gemini-3.8-flash': {}, 'gemini-otro': {} } },
    config: { precios: { entrada: 0.75 } },
    rechazos: 4,
    ...extra,
  };
}

let pg;
let query;
test.before(async () => {
  pg = await crearBase();
  query = conexion(pg).query;
  await crearEsquema(query);
});

async function limpiar() {
  for (const t of ['usuario_config', 'gasto_mensual', 'comparaciones_vistas', 'consumo', 'config']) await query(`DELETE FROM lip.${t}`);
  await query('DELETE FROM usuario_overrides');
}

test('el exportador no lleva contraseñas y el archivo se valida', () => {
  assert.ok(!/clave|sesion/.test(EXPORTADOR.replace('rechazos', '')), 'el comando no toma clave ni sesion');
  assert.ok(EXPORTADOR.startsWith("node -e '"));
  assert.throws(() => leerExportado('esto no es json'), /exportador/);
  assert.throws(() => leerExportado(JSON.stringify({ version: 2, usuarios: [] })), /version 1/);
  assert.throws(() => leerExportado(JSON.stringify({ version: 1, usuarios: [{ id: 'a', clave: 'scrypt$x' }] })), /contraseñas/);
  // Una línea partida al copiarla de la consola se vuelve a unir.
  const partida = JSON.stringify(exportado()).replace('"exportado"', '"expor\ntado"');
  assert.equal(leerExportado(partida).version, 1);
});

test('--mapa y gasto por mes', () => {
  assert.deepEqual(leerMapa('superadmin=1, daniela-giraldo=9'), { superadmin: 1, 'daniela-giraldo': 9 });
  assert.throws(() => leerMapa('superadmin=abc'), /número/);
  assert.deepEqual(gastoPorMes({ 'a|2026-12-01': 0.1, 'a|2026-12-02': 0.2, 'a|2026-11': 1 }), { a: { '2026-12': 0.3, '2026-11': 1 } });
});

test('sin --mapa: empareja por correo y reporta a quien no encuentra', async () => {
  await limpiar();
  const { plan, informe } = await planear({ exportado: exportado(), query, hoy: HOY });
  assert.deepEqual(informe.usuarios.map((u) => u.viejo), ['Nelson Floyd (nelson-floyd)']);
  const sin = Object.fromEntries(informe.sinPareja.map((s) => [s.id, s]));
  assert.match(sin['daniela-giraldo'].motivo, /correo no está/);
  assert.match(sin['daniela-giraldo'].sugerencia, /id 9/, 'sugiere a la Daniela de hub por el nombre');
  assert.ok(sin.superadmin);
  assert.match(sin['asesor-x'].motivo, /no es líder ni súper admin/);
  assert.deepEqual(plan.gasto, [{ usuarioId: 3, mes: '2026-12', usd: 0.4 }], 'solo el mes actual');
  assert.ok(informe.omitidos.some((o) => o.includes('2026-11')));
});

test('con --mapa: plan completo, hub manda y se aplica en la base', async () => {
  await limpiar();
  // Lo que ya existe en hub antes del traspaso.
  await query('INSERT INTO lip.usuario_config (usuario_id, limite_propio, limite_usd) VALUES (9, true, 3)');
  // En Usuarios y Accesos ya se decidió que Nelson no tiene chat (excepción de la persona).
  await query("INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES (3, 'lip_chat', false)");
  await query("INSERT INTO lip.gasto_mensual (usuario_id, mes, usd) VALUES (3, '2026-12', 0.25)");
  await query("INSERT INTO lip.comparaciones_vistas (usuario_id, semanal, mensual) VALUES (3, '2026-12-01', '2026-11')");
  await query("INSERT INTO lip.consumo (dia, tipo, modelo, llamadas, costo) VALUES ('2026-12-02', 'pregunta', 'gemini-3.8-flash', 1, 0.004)");

  const mapa = { 'daniela-giraldo': 9, superadmin: 1 };
  const r = await planear({ exportado: exportado(), query, mapa, hoy: HOY });
  assert.equal(r.informe.sinPareja.length, 1, 'solo queda el asesor');

  const { plan } = r;
  assert.deepEqual(plan.gasto.map((g) => [g.usuarioId, g.usd]).sort(), [[1, 0.3], [3, 0.4], [9, 0.15]]);
  // Nelson: el chat lo decide hub (tiene excepción); el resto pasa. Súper admin: sin "usuarios" ni "crearSuperadmin".
  assert.deepEqual(plan.permisos.find((p) => p.usuarioId === 3).permisos, { indicadores: true, alertas: false, comparaciones: true });
  const nelson = r.informe.usuarios.find((u) => u.viejo.includes('nelson'));
  assert.ok(nelson.cambios.some((c) => c.includes('casilla "chat": se deja la de hub')));
  assert.deepEqual(plan.permisos.find((p) => p.usuarioId === 1).permisos, { lideres: true, costos: true });
  // Límite: Nelson toma el de la app aparte; Daniela conserva el de hub.
  assert.deepEqual(plan.limites, [{ usuarioId: 3, limite: 2 }]);
  const daniela = r.informe.usuarios.find((u) => u.viejo.includes('daniela'));
  assert.ok(daniela.cambios.some((c) => c.includes('se deja el de hub')));
  assert.deepEqual(plan.vistas, [{ usuarioId: 3, semanal: '2026-12-08', mensual: '2026-11' }]);
  // 2 dic: un solo modelo -> exacto. 3 dic: dos modelos -> sin modelo.
  assert.deepEqual(plan.consumo.map((c) => `${c.dia}|${c.tipo}|${c.modelo}`), ['2026-12-02|pregunta|gemini-3.8-flash', '2026-12-03|pregunta|', '2026-12-03|analisis|']);

  const lineas = [];
  imprimirInforme(r, (t) => lineas.push(t));
  assert.ok(lineas.join('\n').includes('Asesor Uno'));

  await conexion(pg).transaction((tx) => aplicar(plan, tx, { fecha: '2026-12-10T15:00:00Z' }));

  const gasto = Object.fromEntries((await query("SELECT usuario_id, usd FROM lip.gasto_mensual WHERE mes = '2026-12'")).rows.map((f) => [f.usuario_id, Number(f.usd)]));
  assert.deepEqual(gasto, { 1: 0.3, 3: 0.65, 9: 0.15 }, 'el gasto se suma al de hub');
  const cfg = Object.fromEntries((await query('SELECT usuario_id, permisos, limite_propio, limite_usd FROM lip.usuario_config')).rows.map((f) => [f.usuario_id, f]));
  assert.equal(Number(cfg[3].limite_usd), 2);
  assert.equal(Number(cfg[9].limite_usd), 3, 'el límite de hub no se toca');
  assert.ok(Object.values(cfg).every((f) => Object.keys(f.permisos).length === 0), 'las casillas ya no quedan en lip.usuario_config');
  // Las casillas quedan en la matriz de Usuarios y Accesos: solo lo que difiere de la plantilla del rol.
  const excepciones = (await query('SELECT usuario_id, menu_slug, allowed FROM usuario_overrides ORDER BY usuario_id, menu_slug')).rows
    .map((f) => `${f.usuario_id}|${f.menu_slug}|${f.allowed}`);
  assert.deepEqual(excepciones, ['3|lip_alertas|false', '3|lip_chat|false'], 'la de hub (chat) no se toca; las iguales a la plantilla no crean excepción');
  const vistas = (await query('SELECT semanal::text AS semanal, mensual FROM lip.comparaciones_vistas WHERE usuario_id = 3')).rows[0];
  assert.deepEqual(vistas, { semanal: '2026-12-08', mensual: '2026-11' });
  const c2 = (await query("SELECT llamadas, costo FROM lip.consumo WHERE dia = '2026-12-02' AND tipo = 'pregunta' AND modelo = 'gemini-3.8-flash'")).rows[0];
  assert.equal(c2.llamadas, 4, 'el consumo se suma al de hub');
  assert.equal(Number(c2.costo), 0.014);

  // Una segunda vez el plan avisa que ya se aplicó.
  const otra = await planear({ exportado: exportado(), query, mapa, hoy: HOY });
  assert.equal(otra.informe.yaAplicada.fecha, '2026-12-10T15:00:00Z');
});

test('si algo falla a mitad, no queda nada escrito', async () => {
  await limpiar();
  const { plan } = await planear({ exportado: exportado(), query, mapa: { 'daniela-giraldo': 9, superadmin: 1 }, hoy: HOY });
  plan.consumo.push({ dia: 'no-es-fecha', tipo: 'pregunta', modelo: '', llamadas: 1, entrada: 0, cache: 0, salida: 0, pensamiento: 0, costo: 0, estimadas: 0 });
  await assert.rejects(conexion(pg).transaction((tx) => aplicar(plan, tx, { fecha: 'x' })));
  assert.equal((await query('SELECT COUNT(*)::int AS n FROM lip.gasto_mensual')).rows[0].n, 0);
  assert.equal((await query('SELECT COUNT(*)::int AS n FROM lip.config')).rows[0].n, 0);
});
