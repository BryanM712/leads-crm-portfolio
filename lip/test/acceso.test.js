// Pruebas del acceso a Lip (etapa 1 de la migración). Correr con: npm run test:lip
// Usan un PostgreSQL en memoria con las tablas de hub que Lip lee (lip/test/ayuda.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { crearBase, levantar, token, logMudo, conexion } = require('./ayuda');
const { grupoDeLeadRep, crearAccesoLip } = require('../acceso');

let pg;
let app;
const fallas = { base: false, esquema: false };

test.before(async () => {
  pg = await crearBase();
  app = await levantar({ pg, fallas });
});
test.after(async () => {
  if (app) await app.cerrar();
  if (pg) await pg.close();
});

const yo = (datos, opciones) => app.pedir('GET', '/yo', { datos, ...opciones });

test('sin sesión: 401', async () => {
  assert.equal((await yo(null)).status, 401);
});

test('token firmado con otro secreto: 401', async () => {
  const falso = jwt.sign({ id: 1, rol: 'administrador' }, 'otro-secreto-cualquiera-de-32-caracteres-x', { algorithm: 'HS256' });
  assert.equal((await yo(null, { token: falso })).status, 401);
});

test('token vencido: 401', async () => {
  assert.equal((await yo(null, { token: token({ id: 1, rol: 'administrador' }, { expiresIn: -10 }) })).status, 401);
});

test('token sin firma (alg none): 401', async () => {
  const sinFirma = jwt.sign({ id: 1, rol: 'administrador' }, null, { algorithm: 'none' });
  assert.equal((await yo(null, { token: sinFirma })).status, 401);
});

test('administrador de Gestión de Leads: súper admin', async () => {
  const r = await yo({ id: 1, rol: 'administrador' });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'superadmin');
  assert.equal(r.cuerpo.grupo, null);
  assert.equal(r.cuerpo.vistaPrevia, null);
  assert.equal(r.cuerpo.usuario.nombre, 'Admin Uno');
});

test('administrador escrito "admin" en la base: también súper admin', async () => {
  const r = await yo({ id: 2, rol: 'admin' });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'superadmin');
});

test('rol_global admin sin permiso de administrador: NO entra aunque el token diga administrador', async () => {
  assert.equal((await yo({ id: 5, rol: 'administrador', rol_global: 'admin' })).status, 403);
});

test('el rol del token no cuenta: un asesor con token que dice administrador no entra', async () => {
  assert.equal((await yo({ id: 4, rol: 'administrador', rol_global: 'admin' })).status, 403);
});

test('team leader: líder con el grupo de su lead_rep', async () => {
  const r = await yo({ id: 3, rol: 'team_leader' });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'lider');
  assert.equal(r.cuerpo.grupo, 'GRUPO 1');
  assert.equal(r.cuerpo.usuario.cargo, 'Líder Grupo 1');
});

test('team leader sin grupo en hub (líder de marketing): entra como líder y ve toda la empresa', async () => {
  const r = await yo({ id: 6, rol: 'team_leader' });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'lider');
  assert.equal(r.cuerpo.grupo, null);
});

test('asesor: 403', async () => {
  assert.equal((await yo({ id: 4, rol: 'asesor' })).status, 403);
});

test('usuario desactivado con sesión vigente: 403', async () => {
  assert.equal((await yo({ id: 7, rol: 'team_leader' })).status, 403);
});

test('usuario archivado con sesión vigente: 403', async () => {
  assert.equal((await yo({ id: 8, rol: 'administrador' })).status, 403);
});

test('id raro en el token: 403', async () => {
  assert.equal((await yo({ id: 'abc', rol: 'administrador' })).status, 403);
});

test('Preview User como líder: ve el panel del líder y el costo va al administrador', async () => {
  const r = await yo({ id: 3, rol: 'team_leader', preview_of: 1, preview_admin: 'Admin Uno' });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'lider');
  assert.equal(r.cuerpo.grupo, 'GRUPO 1');
  assert.deepEqual(r.cuerpo.vistaPrevia, { adminId: 1, adminNombre: 'Admin Uno' });
});

test('Preview abierto por alguien que ya no es administrador: 403', async () => {
  assert.equal((await yo({ id: 3, rol: 'team_leader', preview_of: 5 })).status, 403);
});

test('Preview como asesor: 403 (Lip no es para asesores)', async () => {
  assert.equal((await yo({ id: 4, rol: 'asesor', preview_of: 1 })).status, 403);
});

test('cobrarA: el líder paga lo suyo; en vista previa paga el administrador', async () => {
  const acceso = crearAccesoLip({ query: conexion(pg).query, log: logMudo });
  const correr = (user) => new Promise((resolve, reject) => {
    const req = { user };
    const res = { status() { return this; }, json(c) { reject(new Error(JSON.stringify(c))); } };
    acceso(req, res, () => resolve(req.lip));
  });
  assert.equal((await correr({ id: 3 })).cobrarA, 3);
  assert.equal((await correr({ id: 3, preview_of: 1 })).cobrarA, 1);
});

test('base caída: 500 sin dejar pasar', async () => {
  fallas.base = true;
  try {
    assert.equal((await yo({ id: 1 })).status, 500);
  } finally {
    fallas.base = false;
  }
});

test('sin base de datos (almacén local de hub): 503', async () => {
  const otra = await levantar({ pg, hayBase: false });
  try {
    assert.equal((await otra.pedir('GET', '/yo', { datos: { id: 1 } })).status, 503);
  } finally {
    await otra.cerrar();
  }
});

test('si no se pueden crear las tablas de lip: 503 y no deja pasar; se reintenta en la siguiente petición', async () => {
  const otraBase = await crearBase();
  const f = { esquema: true };
  const otra = await levantar({ pg: otraBase, fallas: f });
  try {
    assert.equal((await otra.pedir('GET', '/yo', { datos: { id: 1 } })).status, 503);
    f.esquema = false;
    assert.equal((await otra.pedir('GET', '/yo', { datos: { id: 1 } })).status, 200, 'se recupera sin reiniciar hub');
  } finally {
    await otra.cerrar();
    await otraBase.close();
  }
});

// Cambia LIP_SUPERADMINS solo durante fn y lo deja como estaba.
async function conSuperadmins(valor, fn) {
  const antes = process.env.LIP_SUPERADMINS;
  if (valor === undefined) delete process.env.LIP_SUPERADMINS;
  else process.env.LIP_SUPERADMINS = valor;
  try { await fn(); } finally { process.env.LIP_SUPERADMINS = antes; }
}

test('administrador de hub que no está en LIP_SUPERADMINS: 403', async () => {
  await conSuperadmins('2', async () => {
    assert.equal((await yo({ id: 1, rol: 'administrador' })).status, 403);
    assert.equal((await yo({ id: 2, rol: 'administrador' })).status, 200);
  });
});

test('sin LIP_SUPERADMINS nadie es súper admin, pero los líderes siguen entrando', async () => {
  await conSuperadmins(undefined, async () => {
    assert.equal((await yo({ id: 1, rol: 'administrador' })).status, 403);
    assert.equal((await yo({ id: 2, rol: 'administrador' })).status, 403);
    assert.equal((await yo({ id: 3, rol: 'team_leader' })).status, 200);
  });
});

test('LIP_SUPERADMINS ignora valores raros y no convierte en súper admin a un líder ni a un asesor', async () => {
  await conSuperadmins(' 1x, -2, 0, 2 ,3,4', async () => {
    assert.equal((await yo({ id: 1 })).status, 403, '"1x" no vale como 1');
    assert.equal((await yo({ id: 2 })).status, 200);
    const lider = await yo({ id: 3 });
    assert.equal(lider.cuerpo.rol, 'lider', 'estar en la lista no cambia el rol de un team leader');
    assert.equal((await yo({ id: 4 })).status, 403, 'un asesor en la lista sigue sin entrar');
  });
});

test('Preview User abierto por un administrador fuera de LIP_SUPERADMINS: 403', async () => {
  await conSuperadmins('2', async () => {
    assert.equal((await yo({ id: 3, rol: 'team_leader', preview_of: 1, preview_admin: 'Admin Uno' })).status, 403);
    assert.equal((await yo({ id: 3, rol: 'team_leader', preview_of: 2, preview_admin: 'Admin Dos' })).status, 200);
  });
});

test('el directorio de Lip solo trae los súper admin de LIP_SUPERADMINS', async () => {
  const { crearUsuarios } = require('../usuarios');
  const usuarios = crearUsuarios({ query: conexion(pg).query });
  await conSuperadmins('1', async () => {
    const lista = await usuarios.todos();
    assert.deepEqual(lista.filter((u) => u.rol === 'superadmin').map((u) => u.id), [1]);
    assert.ok(lista.some((u) => u.id === 3 && u.rol === 'lider'), 'los líderes siguen en el directorio');
    assert.equal(await usuarios.buscar(2), null, 'Admin Dos no es de Lip');
  });
});

// Otros roles con Lip (decisión del usuario, 7 dic): quien tenga "Chat con Gemini" o "Entrar a Lip"
// en Sí en Usuarios y Accesos entra solo y aparece en "Usuarios activos", sin crearlo a mano.
async function conExcepciones(filas, fn) {
  for (const [id, slug, valor] of filas) {
    await pg.query('INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES ($1, $2, $3)', [id, slug, valor]);
  }
  try { await fn(); } finally {
    for (const [id, slug] of filas) await pg.query('DELETE FROM usuario_overrides WHERE usuario_id = $1 AND menu_slug = $2', [id, slug]);
  }
}

test('asesor con "Chat con Gemini" en Sí: entra como usuario de Lip con su grupo y aparece en Usuarios activos', async () => {
  const { crearUsuarios } = require('../usuarios');
  const usuarios = crearUsuarios({ query: conexion(pg).query });
  assert.equal((await yo({ id: 4, rol: 'asesor' })).status, 403, 'sin la casilla no entra');
  assert.equal(await usuarios.buscar(4), null, 'sin la casilla no está en Usuarios activos');
  await conExcepciones([[4, 'lip_chat', true]], async () => {
    const r = await yo({ id: 4, rol: 'asesor' });
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.rol, 'lider');
    assert.equal(r.cuerpo.grupo, 'GRUPO 1');
    const u = await usuarios.buscar(4);
    assert.ok(u, 'aparece solo en Usuarios activos');
    assert.equal(u.rolHub, 'asesor');
    assert.equal(u.cargo, 'Asesor');
    assert.equal(u.permisos.chat, true);
    assert.equal(u.permisos.entrar, true, 'el chat también le abre Lip');
    assert.equal(u.permisos.indicadores, false, 'las tarjetas siguen la matriz: la plantilla del asesor no las tiene');
  });
  assert.equal((await yo({ id: 4, rol: 'asesor' })).status, 403, 'al quitarle la casilla deja de entrar');
});

test('asesor solo con "Entrar a Lip" en Sí: entra y aparece en Usuarios activos, sin chat', async () => {
  const { crearUsuarios } = require('../usuarios');
  const usuarios = crearUsuarios({ query: conexion(pg).query });
  await conExcepciones([[4, 'lip_entrar', true]], async () => {
    assert.equal((await yo({ id: 4, rol: 'asesor' })).status, 200);
    const u = await usuarios.buscar(4);
    assert.ok(u, 'aparece en Usuarios activos');
    assert.equal(u.permisos.entrar, true);
    assert.equal(u.permisos.chat, false, 'no recibe el chat si no se lo dan');
  });
});

test('asesor con "Chat con Gemini" en la plantilla de su rol: también entra', async () => {
  await pg.query("INSERT INTO role_menu_perm (role_slug, menu_slug, allowed) VALUES ('asesor', 'lip_chat', true) ON CONFLICT (role_slug, menu_slug) DO UPDATE SET allowed = true");
  try {
    assert.equal((await yo({ id: 4, rol: 'asesor' })).status, 200);
  } finally {
    await pg.query("DELETE FROM role_menu_perm WHERE role_slug = 'asesor' AND menu_slug = 'lip_chat'");
  }
});

test('administrador de hub fuera de LIP_SUPERADMINS: la plantilla no lo deja entrar; una excepción suya sí, como usuario', async () => {
  // Solo Rol Global (id 5) cuenta como administrador en la matriz, y la plantilla Administrador tiene el chat en Sí.
  assert.equal((await yo({ id: 5, rol: 'administrador', rol_global: 'admin' })).status, 403);
  await conExcepciones([[5, 'lip_chat', true]], async () => {
    const r = await yo({ id: 5, rol: 'administrador', rol_global: 'admin' });
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.rol, 'lider', 'entra como usuario, no como súper admin');
    const { crearUsuarios } = require('../usuarios');
    const u = await crearUsuarios({ query: conexion(pg).query }).buscar(5);
    assert.equal(u.permisos.chat, true);
    assert.equal(u.permisos.costos, undefined, 'no recibe casillas de súper admin');
  });
});

test('área Marketing: /yo la marca y el directorio también (como Santiago)', async () => {
  const r = await yo({ id: 6, rol: 'team_leader' });
  assert.equal(r.cuerpo.usuario.marketing, true);
  assert.equal((await yo({ id: 3, rol: 'team_leader' })).cuerpo.usuario.marketing, false);
  const { crearUsuarios } = require('../usuarios');
  const u = await crearUsuarios({ query: conexion(pg).query }).buscar(6);
  assert.equal(u.marketing, true);
});

test('grupoDeLeadRep: misma regla que la app aparte', () => {
  assert.equal(grupoDeLeadRep('NELSON FLOYD (GRUPO 1)'), 'GRUPO 1');
  assert.equal(grupoDeLeadRep('ADRIANA FLOREZ (GRUPO A-B)'), 'GRUPO A-B');
  assert.equal(grupoDeLeadRep('grupo 5'), 'GRUPO 5');
  assert.equal(grupoDeLeadRep('a-b'), 'GRUPO A-B');
  assert.equal(grupoDeLeadRep(''), null);
  assert.equal(grupoDeLeadRep(null), null);
});
