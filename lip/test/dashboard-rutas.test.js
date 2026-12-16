'use strict';

// Pruebas de integración de rutas de dashboards de Lip:
// aclaración previa, generación, ajuste iterativo, guardado congelado, historial privado,
// aislamiento entre usuarios, límite de 50, RBAC por rol y restricciones en Preview User.
process.env.LIP_GEMINI_SIMULADO = '1';
delete process.env.LIP_PERMITIR_REINICIO;
delete process.env.LIP_TOPE_DIARIO_GLOBAL;

const test = require('node:test');
const assert = require('node:assert/strict');
const { crearBase, levantar } = require('./ayuda');
const { SLUG_DE } = require('../permisos-hub');

let pg;
let app;

const ADMIN = { id: 1, rol: 'administrador' };
const NELSON = { id: 3, rol: 'team_leader' };
const ASESOR = { id: 4, rol: 'asesor' };
const MARKETING = { id: 6, rol: 'team_leader' };
const comoNelson = { id: 3, rol: 'team_leader', preview_of: 1, preview_admin: 'Admin Uno' };

async function darChat(id) {
  await pg.query(
    `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES ($1, $2, true)
     ON CONFLICT (usuario_id, menu_slug) DO UPDATE SET allowed = true`,
    [id, SLUG_DE.chat]
  );
}

test.before(async () => {
  pg = await crearBase();
  await darChat(3); // Nelson (TL Grupo 1)
  await darChat(4); // Asesor Uno
  await darChat(6); // Santiago (Área Marketing)
  app = await levantar({ pg });
});
test.after(async () => {
  if (app) await app.cerrar();
  if (pg) await pg.close();
});

test('flujo completo: petición incompleta aclara primero -> responde -> genera dashboard -> ajusta borrador -> guarda foto congelada', async () => {
  // 1. Petición sin periodo -> Lip hace una pregunta de aclaración primero
  const r1 = await app.pedir('POST', '/preguntar', {
    datos: NELSON,
    cuerpo: { pregunta: 'Hazme un dashboard de cómo van mis asesores' },
  });
  assert.equal(r1.status, 200);
  assert.ok(r1.cuerpo.aclaracion, 'debe pedir aclaración cuando falta periodo');
  assert.ok(r1.cuerpo.aclaracion.opciones.length >= 2);
  assert.equal(r1.cuerpo.dashboard, undefined);

  // 2. Usuario responde a la aclaración -> Lip genera el borrador (NO guardado todavía en historial)
  const r2 = await app.pedir('POST', '/preguntar', {
    datos: NELSON,
    cuerpo: {
      pregunta: 'Últimos 7 días, ventas y llamadas',
      dashboard: { tipo: 'aclaracion', promptOriginal: r1.cuerpo.aclaracion.promptOriginal },
    },
  });
  assert.equal(r2.status, 200);
  assert.ok(r2.cuerpo.dashboard);
  assert.equal(r2.cuerpo.dashboard.puedeGuardar, true);
  assert.ok(r2.cuerpo.dashboard.datos.bloques.some((b) => b.tipo === 'kpi_row'));

  // Todavía no debe estar en el historial (solo se guarda al pulsar Guardar)
  const histAntes = await app.pedir('GET', '/dashboards', { datos: NELSON });
  assert.equal(histAntes.status, 200);
  assert.equal(histAntes.cuerpo.dashboards.length, 0);

  // 3. Usuario pide un ajuste en el chat ("quita las tarjetas y cámbialo a dona")
  const r3 = await app.pedir('POST', '/preguntar', {
    datos: NELSON,
    cuerpo: {
      pregunta: 'Quita las tarjetas y cámbialo a dona',
      dashboard: {
        tipo: 'ajuste',
        promptOriginal: r2.cuerpo.dashboard.promptOrigen,
        borrador: r2.cuerpo.dashboard.especificacion,
      },
    },
  });
  assert.equal(r3.status, 200);
  assert.ok(r3.cuerpo.dashboard);
  assert.ok(!r3.cuerpo.dashboard.datos.bloques.some((b) => b.tipo === 'kpi_row'), 'las tarjetas deben haberse quitado');
  const grafica = r3.cuerpo.dashboard.datos.bloques.find((b) => b.tipo === 'chart');
  assert.equal(grafica.chartType, 'donut');

  // 4. Usuario pulsa Guardar -> se guarda la foto congelada
  const rGuardar = await app.pedir('POST', '/dashboards', {
    datos: NELSON,
    cuerpo: {
      codigo: r3.cuerpo.dashboard.codigo,
      titulo: 'Desempeño Grupo 1 (sin tarjetas)',
      // Aunque el navegador mande otras cifras, se ignoran: se guarda la foto del servidor.
      datos: { titulo: 'Inventado', bloques: [{ tipo: 'kpi_row', items: [{ clave: 'ventas', valor: 999999 }] }] },
    },
  });
  assert.equal(rGuardar.status, 201);
  // El código sirve una sola vez.
  const repetido = await app.pedir('POST', '/dashboards', { datos: NELSON, cuerpo: { codigo: r3.cuerpo.dashboard.codigo } });
  assert.equal(repetido.status, 410);
  const idGuardado = rGuardar.cuerpo.dashboard.id;
  assert.ok(idGuardado > 0);

  // Listado ligero (lazy loading: sin datos congelados pesados)
  const histDespues = await app.pedir('GET', '/dashboards', { datos: NELSON });
  assert.equal(histDespues.cuerpo.dashboards.length, 1);
  assert.equal(histDespues.cuerpo.dashboards[0].datos, undefined);

  // Al reabrirlo, devuelve la foto congelada exacta
  const abierto = await app.pedir('GET', `/dashboards/${idGuardado}`, { datos: NELSON });
  assert.equal(abierto.status, 200);
  assert.deepEqual(abierto.cuerpo.dashboard.datos, r3.cuerpo.dashboard.datos);

  // Aislamiento entre usuarios: Admin y Asesor NO pueden ver ni borrar el dashboard de Nelson
  assert.equal((await app.pedir('GET', `/dashboards/${idGuardado}`, { datos: ADMIN })).status, 404);
  assert.equal((await app.pedir('DELETE', `/dashboards/${idGuardado}`, { datos: ASESOR })).status, 404);

  // Nelson sí puede borrarlo
  const borrado = await app.pedir('DELETE', `/dashboards/${idGuardado}`, { datos: NELSON });
  assert.equal(borrado.status, 200);
  assert.equal((await app.pedir('GET', `/dashboards/${idGuardado}`, { datos: NELSON })).status, 404);
});

test('RBAC en dashboards: Team Leader bloqueado en marketing/costos; Marketing y Súper Admin sí generan tablero Ads', async () => {
  const rLider = await app.pedir('POST', '/preguntar', {
    datos: NELSON,
    cuerpo: { pregunta: 'Hazme un dashboard de inversión de Google Ads y Meta Ads de noviembre' },
  });
  assert.equal(rLider.status, 200);
  assert.equal(rLider.cuerpo.fueraDeTema, true);
  assert.equal(rLider.cuerpo.dashboard, undefined);

  // Intento de guardar directo un JSON de Ads como Team Leader, sin código del servidor -> rechazado
  const rTamper = await app.pedir('POST', '/dashboards', {
    datos: NELSON,
    cuerpo: {
      titulo: 'Trampa Ads',
      especificacion: { titulo: 'Trampa', periodo: { tipo: 'relativo', valor: '7d' }, bloques: [{ tipo: 'kpi_row', titulo: 'Ads', dataset: 'ads_costos', metricas: ['inversion'] }] },
      datos: { titulo: 'Trampa', bloques: [{ tipo: 'kpi_row', items: [] }] },
    },
  });
  assert.equal(rTamper.status, 410);

  // Área Marketing (Santiago) sí puede generar dashboard de Ads y campañas
  const rMkt = await app.pedir('POST', '/preguntar', {
    datos: MARKETING,
    cuerpo: { pregunta: 'Ármame un tablero de noviembre con inversión de Google Ads y Meta Ads por campaña' },
  });
  assert.equal(rMkt.status, 200);
  assert.equal(rMkt.cuerpo.fueraDeTema, false);
  assert.ok(rMkt.cuerpo.dashboard);
  assert.ok(rMkt.cuerpo.dashboard.datos.bloques.some((b) => b.dataset === 'ads_costos'));
});

test('asesor con chat: puede generar dashboard con sus clientes permitidos y guardarlo en su historial privado', async () => {
  const r = await app.pedir('POST', '/preguntar', {
    datos: ASESOR,
    cuerpo: { pregunta: 'Hazme un dashboard con listado de clientes de los últimos 7 días' },
  });
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.dashboard);
  assert.equal(r.cuerpo.dashboard.datos.alcanceClientes, 'propio');
  const tabla = r.cuerpo.dashboard.datos.bloques.find((b) => b.tipo === 'table');
  assert.ok(tabla && tabla.esListadoClientes);
  assert.ok(!tabla.columnas.some((c) => c.clave === 'campana' || c.clave === 'cuenta'));

  const g = await app.pedir('POST', '/dashboards', {
    datos: ASESOR,
    cuerpo: {
      codigo: r.cuerpo.dashboard.codigo,
      titulo: 'Mis clientes 7d',
    },
  });
  assert.equal(g.status, 201);
  // El código de un usuario no sirve en la cuenta de otro.
  const ajeno = await app.pedir('POST', '/preguntar', { datos: ASESOR, cuerpo: { pregunta: 'Hazme un dashboard de mis ventas de esta semana' } });
  assert.ok(ajeno.cuerpo.dashboard && ajeno.cuerpo.dashboard.codigo);
  const robo = await app.pedir('POST', '/dashboards', { datos: NELSON, cuerpo: { codigo: ajeno.cuerpo.dashboard.codigo } });
  assert.equal(robo.status, 410);
});

test('Preview User: puede probar dashboards pero NO ver, guardar ni borrar el historial del otro usuario', async () => {
  const r = await app.pedir('POST', '/preguntar', {
    datos: comoNelson,
    cuerpo: { pregunta: 'Hazme un dashboard de ventas de esta semana' },
  });
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.dashboard);
  assert.equal(r.cuerpo.dashboard.puedeGuardar, false);

  const hist = await app.pedir('GET', '/dashboards', { datos: comoNelson });
  assert.equal(hist.status, 200);
  assert.equal(hist.cuerpo.vistaPrevia, true);
  assert.deepEqual(hist.cuerpo.dashboards, []);

  // En Preview User no hay código para guardar, y la ruta también lo bloquea.
  assert.equal(r.cuerpo.dashboard.codigo, null);
  const guardar = await app.pedir('POST', '/dashboards', {
    datos: comoNelson,
    cuerpo: { titulo: 'No debe guardar', codigo: 'cualquiera' },
  });
  assert.equal(guardar.status, 403);
});

test('límite del historial (50 por usuario) y foto congelada inmutable', async () => {
  const { MAX_DASHBOARDS_POR_USUARIO } = require('../estado');
  const generar = async () => {
    const r = await app.pedir('POST', '/preguntar', {
      datos: ADMIN,
      cuerpo: { pregunta: 'Hazme un dashboard de ventas de esta semana' },
    });
    assert.equal(r.status, 200);
    assert.ok(r.cuerpo.dashboard && r.cuerpo.dashboard.codigo);
    return r.cuerpo.dashboard;
  };
  // Admin guarda 50 dashboards; el 51 debe responder 409
  const ids = [];
  let primero = null;
  for (let i = 0; i < MAX_DASHBOARDS_POR_USUARIO; i++) {
    const d = await generar();
    if (!primero) primero = d;
    const r = await app.pedir('POST', '/dashboards', {
      datos: ADMIN,
      cuerpo: { titulo: `Tablero #${i + 1}`, codigo: d.codigo },
    });
    assert.equal(r.status, 201);
    ids.push(r.cuerpo.dashboard.id);
  }
  const extra = await app.pedir('POST', '/dashboards', {
    datos: ADMIN,
    cuerpo: { titulo: 'Tablero #51', codigo: (await generar()).codigo },
  });
  assert.equal(extra.status, 409);

  // El primero conserva exactamente la foto que calculó el servidor
  const leido = await app.pedir('GET', `/dashboards/${ids[0]}`, { datos: ADMIN });
  assert.equal(leido.status, 200);
  assert.deepEqual(leido.cuerpo.dashboard.datos, primero.datos);

  // Al borrar uno, vuelve a permitir guardar
  assert.equal((await app.pedir('DELETE', `/dashboards/${ids[0]}`, { datos: ADMIN })).status, 200);
  const nuevo = await app.pedir('POST', '/dashboards', {
    datos: ADMIN,
    cuerpo: { titulo: 'Tablero reemplazo', codigo: (await generar()).codigo },
  });
  assert.equal(nuevo.status, 201);
});

test('conversión del dashboard como Team Sales: ventas / total de llamadas', () => {
  const { consultarEquipo } = require('../dashboard-ejecutor');
  const todos = {
    asesores: [{ id: 'a1', nombre: 'Asesor Uno', grupo: 'GRUPO 1' }],
    porFecha: { '2026-12-01': { a1: { ventas: 2, ordenes: 2, llamadas: 5, noContestadas: 5, total: 10, leads: 0, metaLeads: 0 } } },
  };
  const [fila] = consultarEquipo(todos, { desde: '2026-12-01', hasta: '2026-12-01' }, {}, 'total');
  assert.equal(fila.conversion, 20); // 2 / 10, no 2 / 5
});
