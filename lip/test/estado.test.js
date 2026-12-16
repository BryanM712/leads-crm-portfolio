// Pruebas del esquema lip y del estado de Lip (etapa 2 de la migración).
// Corren contra un PostgreSQL real en memoria (PGlite, solo en desarrollo):
// no tocan la base de hub. Correr con: npm run test:lip
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearEstado } = require('../estado');
const { SENTENCIAS } = require('../esquema');

let pg;
let estado;

// Adapta PGlite a la forma de hub: query -> { rows, rowCount }; transaction(cb) -> cb({ query }).
const adaptar = (ejecutor) => async (sql, params = []) => {
  const r = await ejecutor.query(sql, params);
  return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
};

test.before(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  pg = new PGlite();
  // Una tabla de hub de mentira, para comprobar que Lip no la toca.
  await pg.exec("CREATE TABLE public.usuarios (id serial PRIMARY KEY, nombre text); INSERT INTO public.usuarios (nombre) VALUES ('Nelson'), ('Admin');");
  estado = crearEstado({
    query: adaptar(pg),
    transaction: (cb) => pg.transaction((tx) => cb({ query: adaptar(tx) })),
  });
});
test.after(() => pg && pg.close());

const NELSON = 1;
const ADMIN = 2;
const HOY = '2026-12-02';

test('crea el esquema lip y sus 9 tablas, y crearlo otra vez no falla', async () => {
  await estado.listo();
  for (const sql of SENTENCIAS) await pg.query(sql); // IF NOT EXISTS: no falla ni borra
  const r = await pg.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'lip' ORDER BY 1");
  assert.deepEqual(r.rows.map((f) => f.table_name), [
    'analisis', 'comparaciones_vistas', 'config', 'consumo', 'dashboards_guardados', 'gasto_mensual', 'preguntas_dia', 'rechazos', 'usuario_config',
  ]);
});

test('no toca las tablas de hub', async () => {
  const r = await pg.query('SELECT COUNT(*)::int AS n FROM public.usuarios');
  assert.equal(r.rows[0].n, 2);
  const fk = await pg.query("SELECT COUNT(*)::int AS n FROM information_schema.table_constraints WHERE table_schema = 'lip' AND constraint_type = 'FOREIGN KEY'");
  assert.equal(fk.rows[0].n, 0, 'sin claves foráneas hacia hub');
});

test('gasto mensual: aparta, corrige con el costo real y no pasa el límite', async () => {
  assert.equal(await estado.gastoDe(NELSON, HOY), 0);
  assert.equal(await estado.reservarGasto(NELSON, HOY, 1, 0.4), true);
  assert.equal(await estado.reservarGasto(NELSON, HOY, 1, 0.5), true);
  assert.equal(await estado.gastoDe(NELSON, HOY), 0.9);
  assert.equal(await estado.reservarGasto(NELSON, HOY, 1, 0.2), false, 'no cabe en lo que queda');
  assert.equal(await estado.gastoDe(NELSON, HOY), 0.9, 'el rechazo no suma');
  await estado.ajustarGasto(NELSON, HOY, -0.15); // costó menos de lo estimado
  assert.equal(await estado.gastoDe(NELSON, HOY), 0.75);
  await estado.ajustarGasto(NELSON, HOY, -5);
  assert.equal(await estado.gastoDe(NELSON, HOY), 0, 'nunca baja de 0');
});

test('gasto: el límite es por mes y se renueva el día 1', async () => {
  await estado.reservarGasto(ADMIN, '2026-11-30', 1, 0.9);
  assert.equal(await estado.gastoDe(ADMIN, '2026-11-15'), 0.9, 'mismo mes');
  assert.equal(await estado.gastoDe(ADMIN, '2026-12-01'), 0, 'mes nuevo');
  assert.equal(await estado.reservarGasto(ADMIN, '2026-12-01', 1, 0.9), true);
});

test('gasto: límite 0 suspende, null no tiene límite', async () => {
  assert.equal(await estado.reservarGasto(NELSON, HOY, 0, 0), false);
  assert.equal(await estado.reservarGasto(NELSON, HOY, null, 50), true);
  await estado.reiniciarGasto(NELSON, HOY);
  assert.equal(await estado.gastoDe(NELSON, HOY), 0, '"Reiniciar cupo" borra el mes');
});

test('gasto: diez envíos a la vez no pasan el límite', async () => {
  const uid = 30;
  const resultados = await Promise.all(Array.from({ length: 10 }, () => estado.reservarGasto(uid, HOY, 1, 0.3)));
  assert.equal(resultados.filter(Boolean).length, 3);
  assert.equal(await estado.gastoDe(uid, HOY), 0.9);
});

test('preguntas del día y tope global (con envíos a la vez)', async () => {
  const dia = '2026-12-03';
  const resultados = await Promise.all(Array.from({ length: 6 }, (_, i) => estado.reservar(40 + (i % 2), dia, 4)));
  assert.equal(resultados.filter(Boolean).length, 4);
  assert.equal(await estado.totalUsadas(dia), 4);
  assert.equal(await estado.reservar(42, dia, 4), false, 'tope lleno');
  assert.equal(await estado.reservar(42, dia, null), true, 'sin tope pasa');
  await estado.devolver(42, dia);
  assert.equal(await estado.usadas(42, dia), 0);
  await estado.devolver(42, dia);
  assert.equal(await estado.usadas(42, dia), 0, 'no baja de 0');
});

test('comparaciones: semanal cada 7 días y mensual una vez por mes terminado', async () => {
  assert.deepEqual(await estado.comparacionesPendientes(NELSON, HOY, '2026-11'), { semanal: true, mensual: true });
  await estado.marcarComparaciones(NELSON, { semanal: true, mensual: true }, HOY, '2026-11');
  assert.deepEqual(await estado.comparacionesVistas(NELSON), { semanal: HOY, mensual: '2026-11' });
  assert.deepEqual(await estado.comparacionesPendientes(NELSON, '2026-12-08', '2026-11'), { semanal: false, mensual: false });
  assert.deepEqual(await estado.comparacionesPendientes(NELSON, '2026-12-09', '2026-11'), { semanal: true, mensual: false });
  await estado.marcarComparaciones(NELSON, { semanal: true, mensual: false }, '2026-12-09', '2026-11');
  assert.deepEqual(await estado.comparacionesVistas(NELSON), { semanal: '2026-12-09', mensual: '2026-11' }, 'la mensual se conserva');
  assert.deepEqual(await estado.comparacionesVistas(99), {});
});

test('análisis de Gemini: uno por grupo y día; regenerar lo borra', async () => {
  const registro = { dia: HOY, texto: 'Análisis del grupo 1', alertas: [1, 2] };
  await estado.guardarAnalisis(registro, 'GRUPO 1');
  assert.deepEqual(await estado.analisisDe(HOY, 'GRUPO 1'), registro);
  assert.equal(await estado.analisisDe(HOY, 'GRUPO 3'), null);
  assert.equal(await estado.analisisDe('2026-12-01', 'GRUPO 1'), null, 'otro día');
  await estado.guardarAnalisis({ ...registro, texto: 'otro' }, 'GRUPO 1');
  assert.equal((await estado.analisisDe(HOY, 'GRUPO 1')).texto, 'otro', 'reemplaza el del día');
  await estado.borrarAnalisis();
  assert.equal(await estado.analisisDe(HOY, 'GRUPO 1'), null);
});

test('límite personalizado: de fábrica, sin límite o un valor', async () => {
  assert.equal(await estado.limitePersonalizado(NELSON), undefined);
  await estado.fijarLimite(NELSON, 2.5);
  assert.equal(await estado.limitePersonalizado(NELSON), 2.5);
  await estado.fijarLimite(NELSON, null);
  assert.equal(await estado.limitePersonalizado(NELSON), null);
  await estado.fijarLimite(NELSON, undefined);
  assert.equal(await estado.limitePersonalizado(NELSON), undefined);
});

test('casillas de permisos: se mezclan y no borran el límite', async () => {
  await estado.fijarLimite(ADMIN, 3);
  assert.deepEqual(await estado.permisosGuardados(ADMIN), {});
  await estado.fijarPermisos(ADMIN, { chat: true });
  await estado.fijarPermisos(ADMIN, { costos: false });
  assert.deepEqual(await estado.permisosGuardados(ADMIN), { chat: true, costos: false });
  await estado.fijarPermisos(ADMIN, { chat: false });
  assert.deepEqual(await estado.permisosGuardados(ADMIN), { chat: false, costos: false });
  assert.equal(await estado.limitePersonalizado(ADMIN), 3);
});

test('ajustes: tope global y precios', async () => {
  assert.equal(await estado.topeGuardado(), undefined);
  await estado.fijarTopeGlobal(50);
  assert.equal(await estado.topeGuardado(), 50);
  await estado.fijarTopeGlobal(null);
  assert.equal(await estado.topeGuardado(), null, 'null = sin tope');
  await estado.fijarTopeGlobal(undefined);
  assert.equal(await estado.topeGuardado(), undefined);
  const precios = { entrada: 0.75, salida: 3.75, cache: 0.075 };
  await estado.fijarConfig('precios', precios);
  assert.deepEqual(await estado.configDe('precios'), precios);
});

test('consumo: suma por día, tipo y modelo', async () => {
  const v = { llamadas: 1, entrada: 1000, cache: 10, salida: 200, pensamiento: 50, costo: 0.0015, estimadas: 0 };
  await estado.sumarConsumo(HOY, 'pregunta', v, 'gemini-3.8-flash');
  await estado.sumarConsumo(HOY, 'pregunta', v, 'gemini-3.8-flash');
  await estado.sumarConsumo(HOY, 'analisis', { ...v, costo: 0.002 }, 'gemini-3.8-flash');
  await estado.sumarConsumo(HOY, 'analisis', { ...v, llamadas: 1, costo: 0 }, '');
  await estado.sumarConsumo('2026-11-30', 'pregunta', v, 'gemini-3.5-flash');

  const mes = await estado.consumoDe('2026-12');
  assert.equal(mes.length, 1);
  const [dia, tipos] = mes[0];
  assert.equal(dia, HOY);
  assert.deepEqual(tipos.pregunta, { llamadas: 2, entrada: 2000, cache: 20, salida: 400, pensamiento: 100, costo: 0.003, estimadas: 0 });
  assert.equal(tipos.analisis.llamadas, 2, 'con y sin modelo');
  assert.equal(tipos.analisis.costo, 0.002);

  const porModelo = await estado.consumoModeloDe(HOY);
  assert.deepEqual(Object.keys(porModelo), ['gemini-3.8-flash'], 'sin el modelo vacío');
  assert.equal(porModelo['gemini-3.8-flash'].llamadas, 3);
  assert.equal((await estado.consumoDe('2026-11-30')).length, 1);
});

test('consumo: borra lo de más de 400 días', async () => {
  await estado.sumarConsumo('2025-01-01', 'pregunta', { llamadas: 1 }, '');
  await estado.sumarConsumo(HOY, 'pregunta', { llamadas: 1 }, '');
  assert.equal((await estado.consumoDe('2025-01')).length, 0);
});

test('preguntas fuera de tema: registro, recientes primero y solo las últimas 200', async () => {
  await estado.registrarRechazo({ fecha: '2026-12-02T15:00:00.000Z', dia: HOY, uid: ADMIN, como: NELSON, pregunta: 'escribe un poema' });
  await estado.registrarRechazo({ dia: HOY, uid: NELSON, como: null, pregunta: 'receta de arepas' });
  const recientes = await estado.rechazosRecientes(2);
  assert.equal(recientes[0].pregunta, 'receta de arepas');
  assert.equal(recientes[1].fecha, '2026-12-02T15:00:00.000Z');
  assert.equal(recientes[1].como, NELSON);
  assert.equal(recientes[0].como, null);
  assert.equal(await estado.rechazosDelDia(HOY), 2);
  for (let i = 0; i < 205; i++) await estado.registrarRechazo({ dia: '2026-12-04', uid: NELSON, pregunta: `p${i}` });
  const total = await pg.query('SELECT COUNT(*)::int AS n FROM lip.rechazos');
  assert.equal(total.rows[0].n, 200);
  assert.equal((await estado.rechazosRecientes(1))[0].pregunta, 'p204');
});

test('reinicio de prueba: borra preguntas, gasto y comparaciones del usuario, no lo demás', async () => {
  const uid = 50;
  await estado.reservar(uid, HOY, null);
  await estado.reservarGasto(uid, HOY, null, 0.1);
  await estado.marcarComparaciones(uid, { semanal: true }, HOY, '2026-11');
  await estado.fijarPermisos(uid, { chat: true });
  await estado.reiniciarUsuario(uid);
  assert.equal(await estado.usadas(uid, HOY), 0);
  assert.equal(await estado.gastoDe(uid, HOY), 0);
  assert.deepEqual(await estado.comparacionesVistas(uid), {});
  assert.deepEqual(await estado.permisosGuardados(uid), { chat: true }, 'las casillas se quedan');
});
