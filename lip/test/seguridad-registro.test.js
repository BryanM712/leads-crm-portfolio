'use strict';

// Pruebas de los arreglos de seguridad L7, L8 y L14 (DOCUMENTACION_SEGURIDAD.md, sección 10.3).
// L7: la pregunta llega al registro sin saltos de línea ni caracteres de control.
// L8: los cambios del súper admin (precios, límite, tope, "Reiniciar cupo", "Regenerar análisis") dejan rastro.
// L14: un dataset con nombre heredado de JavaScript ("constructor", "__proto__") no tumba la validación.
process.env.LIP_GEMINI_SIMULADO = '1';
delete process.env.LIP_PERMITIR_REINICIO;
delete process.env.LIP_TOPE_DIARIO_GLOBAL;

const test = require('node:test');
const assert = require('node:assert/strict');
const { crearBase, levantar } = require('./ayuda');
const { SLUG_DE } = require('../permisos-hub');
const { perfilAccesoDashboard, datasetPermitido, datasetDe } = require('../dashboard-catalogo');
const { validarEspecificacion } = require('../dashboard-spec');

const ADMIN = { id: 1, rol: 'administrador' };
const NELSON = { id: 3, rol: 'team_leader' };

// Registro que guarda las líneas en vez de imprimirlas.
const lineas = [];
const logCaptura = { log: (...a) => lineas.push(a.join(' ')), error: (...a) => lineas.push(a.join(' ')), warn() {} };
const lineasCon = (texto) => lineas.filter((l) => l.includes(texto));

let pg;
let app;
test.before(async () => {
  pg = await crearBase();
  app = await levantar({ pg, log: logCaptura });
});
test.after(async () => {
  if (app) await app.cerrar();
  if (pg) await pg.close();
});
const pedir = (...a) => app.pedir(...a);

test('L7: una pregunta con saltos de línea no puede fingir líneas del registro', async () => {
  await pg.query(
    `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES ($1, $2, true)
     ON CONFLICT (usuario_id, menu_slug) DO UPDATE SET allowed = EXCLUDED.allowed`,
    [3, SLUG_DE.chat]
  );
  const falsa = '[lip] [gemini] 913: 200 tokens de entrada';
  const pregunta = `¿Cuál fue el costo por lead de ROYI?\n${falsa}\r\n\u2028\u001b[31mrojo`;
  const r = await pedir('POST', '/preguntar', { datos: NELSON, cuerpo: { pregunta } });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.fueraDeTema, true, 'la pregunta de marketing se bloquea y se registra');

  const registradas = lineasCon('[marketing bloqueado] 3:');
  assert.equal(registradas.length, 1);
  assert.doesNotMatch(registradas[0], /[\r\n\u2028\u2029\u001b]/, 'sin saltos de línea ni caracteres de control');
  assert.ok(registradas[0].includes(falsa), 'el texto sigue ahí, pero dentro de la misma línea');
  assert.ok(!lineas.some((l) => l.startsWith(falsa)), 'ninguna línea empieza con la entrada falsa');
});

test('L8: precios, límite, tope, "Reiniciar cupo" y "Regenerar análisis" dejan rastro con quién y qué', async () => {
  lineas.length = 0;
  assert.equal((await pedir('PUT', '/admin/precios', { datos: ADMIN, cuerpo: { entrada: 1.5, salida: 7.5 } })).status, 200);
  assert.equal((await pedir('PUT', '/admin/precios', { datos: ADMIN, cuerpo: { restaurar: true } })).status, 200);
  assert.equal((await pedir('PUT', '/admin/lideres/3/limite', { datos: ADMIN, cuerpo: { limite: 2.5 } })).status, 200);
  assert.equal((await pedir('PUT', '/admin/lideres/3/limite', { datos: ADMIN, cuerpo: { restaurar: true } })).status, 200);
  assert.equal((await pedir('PUT', '/admin/tope', { datos: ADMIN, cuerpo: { tope: 40 } })).status, 200);
  assert.equal((await pedir('PUT', '/admin/tope', { datos: ADMIN, cuerpo: { restaurar: true } })).status, 200);
  assert.equal((await pedir('POST', '/admin/lideres/3/reiniciar', { datos: ADMIN })).status, 200);
  assert.equal((await pedir('POST', '/admin/analisis/regenerar', { datos: ADMIN })).status, 200);

  const admin = lineasCon('[lip] [admin] 1 ');
  const esperadas = [
    /cambió los precios: entrada 0\.75 \/ salida 3\.75 \/ caché 0\.075 → entrada 1\.5 \/ salida 7\.5 \/ caché 0\.15/,
    /restauró los precios: entrada 1\.5 .* → entrada 0\.75/,
    /cambió el límite del usuario 3: US\$1\.00 → US\$2\.50/,
    /restauró el límite del usuario 3: US\$2\.50 → US\$1\.00 \(de fábrica\)/,
    /cambió el tope diario: sin tope → 40 preguntas/,
    /restauró el tope diario: 40 preguntas → sin tope/,
    /reinició el cupo del usuario 3 \(llevaba US\$\d+\.\d{2} este mes\)/,
    /regeneró el análisis del día/,
  ];
  for (const rx of esperadas) assert.ok(admin.some((l) => rx.test(l)), `falta en el registro: ${rx}`);
  assert.equal(admin.length, esperadas.length, 'una línea por cambio');

  // Lo rechazado (400 o sin permiso) no deja rastro de cambio.
  lineas.length = 0;
  assert.equal((await pedir('PUT', '/admin/tope', { datos: ADMIN, cuerpo: { tope: 0 } })).status, 400);
  assert.equal((await pedir('PUT', '/admin/precios', { datos: NELSON, cuerpo: { entrada: 9, salida: 9 } })).status, 403);
  assert.equal(lineasCon('[lip] [admin]').length, 0);
});

test('L14: "constructor", "__proto__" y otros nombres de JavaScript no son datasets ni tumban la validación', () => {
  const perfiles = [
    perfilAccesoDashboard({ id: 3, rol: 'lider', rolHub: 'team_leader', grupo: 'GRUPO 1', marketing: false }),
    perfilAccesoDashboard({ id: 1, rol: 'superadmin', rolHub: 'administrador', grupo: null, marketing: false }),
  ];
  const nombres = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf'];
  for (const nombre of nombres) {
    assert.equal(datasetDe(nombre), null, nombre);
    for (const perfil of perfiles) {
      assert.equal(datasetPermitido(nombre, perfil), false, nombre);
      for (const bloque of [
        { tipo: 'kpi_row', dataset: nombre, metricas: ['ventas'] },
        { tipo: 'chart', dataset: nombre, metricas: ['ventas'] },
        { tipo: 'table', dataset: nombre },
      ]) {
        const r = validarEspecificacion({ bloques: [bloque] }, perfil);
        assert.equal(r.ok, false, `${nombre} / ${bloque.tipo}`);
      }
    }
  }
  assert.ok(datasetDe('ventas_equipo'), 'los datasets reales siguen funcionando');
});

test('L14 por la ruta: un borrador manipulado con dataset "constructor" no da error 500', async () => {
  const r = await pedir('POST', '/preguntar', {
    datos: NELSON,
    cuerpo: {
      pregunta: 'agrega una gráfica de ventas por asesor',
      dashboard: {
        tipo: 'ajuste',
        promptOriginal: 'Hazme un dashboard de ventas',
        borrador: { titulo: 'x', bloques: [{ tipo: 'table', dataset: 'constructor' }, { tipo: 'kpi_row', dataset: '__proto__', metricas: ['ventas'] }] },
      },
    },
  });
  assert.equal(r.status, 200);
});

test('tarjetas de Admin: si falla la consulta de Tickets el motivo queda en el registro, y la fecha sale en palabras', async () => {
  lineas.length = 0;
  // Sin la tabla tickets la consulta falla. En esta base de prueba puede no existir (la crea la ruta de Tickets).
  const habia = (await pg.query("SELECT to_regclass('public.tickets') IS NOT NULL AS hay")).rows[0].hay;
  if (habia) await pg.query('ALTER TABLE tickets RENAME TO tickets_oculta');
  try {
    const r = await pedir('GET', '/admin/resumen', { datos: ADMIN });
    assert.equal(r.status, 200, 'el panel carga igual');
    const t = r.cuerpo.tarjetasAdmin;
    assert.equal(t.ticketsPorResolver.disponible, false);
    assert.equal(lineasCon('[lip] [admin] no se pudo consultar la bandeja de tickets').length, 1);
    // "Datos hasta el sábado, 5 de diciembre", no "Datos hasta 2026-12-05".
    assert.match(t.servicios.base.detalle, /^Datos hasta el [a-záéíóúñ]+, \d{1,2} de [a-z]+$/);
  } finally {
    if (habia) await pg.query('ALTER TABLE tickets_oculta RENAME TO tickets');
  }
});
