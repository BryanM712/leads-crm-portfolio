// Ayuda para las pruebas de Lip: un PostgreSQL en memoria (PGlite) con las tablas
// de hub que Lip lee (usuarios, usuario_permisos_sistemas y la matriz de permisos de
// "Usuarios y Accesos"), usuarios de prueba, y un servidor express con las rutas de Lip.
// No toca ninguna base real.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-prueba-para-lip-con-mas-de-32-caracteres';
// Los dos administradores de prueba (ids 1 y 2) pueden ser súper admin de Lip.
process.env.LIP_SUPERADMINS = '1,2';

const express = require('express');
const jwt = require('jsonwebtoken');

const SECRETO = process.env.JWT_SECRET;

// id 7 está desactivado y el 8 archivado: no deben entrar.
const USUARIOS = [
  { id: 1, nombre: 'Admin Uno', email: 'admin1@prueba.co', lead_rep: null, rol: 'administrador' },
  { id: 2, nombre: 'Admin Dos', email: 'admin2@prueba.co', lead_rep: null, rol: 'admin' },
  { id: 3, nombre: 'Nelson Floyd', email: 'tl@prueba.co', lead_rep: 'NELSON FLOYD (GRUPO 1)', rol: 'team_leader', cargo: 'Líder Grupo 1', foto_url: '/uploads/nelson.png' },
  { id: 4, nombre: 'Asesor Uno', email: 'asesor@prueba.co', lead_rep: 'NELSON FLOYD (GRUPO 1)', rol: 'asesor' },
  { id: 5, nombre: 'Solo Rol Global', email: 'global@prueba.co', lead_rep: null, rol: null, rol_global: 'admin' },
  // Como Santiago: team leader sin grupo, del área Marketing (ve campañas, 7 dic).
  { id: 6, nombre: 'TL Sin Grupo', email: 'tl2@prueba.co', lead_rep: null, rol: 'team_leader', area: 'Marketing' },
  { id: 7, nombre: 'TL Desactivado', email: 'tl3@prueba.co', lead_rep: 'RAMIRO GODOY (GRUPO 3)', rol: 'team_leader', activo: false },
  { id: 8, nombre: 'Admin Archivado', email: 'admin3@prueba.co', lead_rep: null, rol: 'administrador', archivado: true },
  { id: 9, nombre: 'Daniela Giraldo', email: 'dg@prueba.co', lead_rep: 'DANIELA GIRALDO (GRUPO 5)', rol: 'team_leader' },
];

async function crearBase() {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  // Solo las columnas que Lip usa, con los mismos nombres que en hub.
  await pg.exec(`
    CREATE TABLE public.usuarios (
      id serial PRIMARY KEY, nombre varchar(255), email varchar(255), lead_rep varchar(255),
      cargo varchar(100), foto_url text, area varchar(100), rol_global varchar(50) DEFAULT 'user',
      activo boolean DEFAULT true, archivado boolean DEFAULT false
    );
    CREATE TABLE public.usuario_permisos_sistemas (
      id serial PRIMARY KEY, usuario_id integer, sistema_slug varchar(50), rol_sistema varchar(50), activo boolean DEFAULT true
    );
    -- Matriz de permisos de hub (db.js), con sus claves foráneas.
    CREATE TABLE public.role_template (
      slug varchar(40) PRIMARY KEY, label varchar(80) NOT NULL, descripcion text, is_system boolean NOT NULL DEFAULT false, orden int NOT NULL DEFAULT 0
    );
    INSERT INTO public.role_template (slug, label, is_system, orden) VALUES ('administrador', 'Administrador', true, 1),
      ('supervisor', 'Supervisor', true, 2), ('team_leader', 'Team Leader', true, 3), ('asesor', 'Asesor', true, 4);
    CREATE TABLE public.app_menu (
      slug varchar(60) PRIMARY KEY, label varchar(80) NOT NULL, parent_slug varchar(60) REFERENCES public.app_menu(slug) ON DELETE SET NULL,
      orden int NOT NULL DEFAULT 0, activo boolean NOT NULL DEFAULT true, has_subconfig varchar(40)
    );
    CREATE TABLE public.role_menu_perm (
      role_slug varchar(40) REFERENCES public.role_template(slug) ON DELETE CASCADE,
      menu_slug varchar(60) REFERENCES public.app_menu(slug) ON DELETE CASCADE,
      allowed boolean NOT NULL DEFAULT false, PRIMARY KEY (role_slug, menu_slug)
    );
    CREATE TABLE public.usuario_overrides (
      usuario_id int REFERENCES public.usuarios(id) ON DELETE CASCADE,
      menu_slug varchar(60) REFERENCES public.app_menu(slug) ON DELETE CASCADE,
      allowed boolean NOT NULL, PRIMARY KEY (usuario_id, menu_slug)
    );
  `);
  for (const u of USUARIOS) {
    await pg.query(
      'INSERT INTO public.usuarios (id, nombre, email, lead_rep, cargo, foto_url, area, rol_global, activo, archivado) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [u.id, u.nombre, u.email, u.lead_rep, u.cargo || null, u.foto_url || null, u.area || null, u.rol_global || 'user', u.activo !== false, u.archivado === true]
    );
    if (u.rol) {
      await pg.query("INSERT INTO public.usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, 'gestion_leads', $2)", [u.id, u.rol]);
    }
  }
  // Filas de Lip en la matriz, igual que las siembra db.js al arrancar hub.
  await require('../permisos-hub').sembrarMenus(adaptar(pg));
  return pg;
}

// Adapta PGlite a la forma de hub (db.js): query -> { rows, rowCount }; transaction(cb) -> cb({ query }).
const adaptar = (ejecutor) => async (sql, params = []) => {
  const r = await ejecutor.query(sql, params);
  return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
};

// fallas: { base: false, esquema: false } se puede cambiar en la prueba para simular caídas.
function conexion(pg, fallas = {}) {
  const base = adaptar(pg);
  return {
    query: async (sql, params) => {
      if (fallas.esquema && /^\s*CREATE /.test(sql)) throw new Error('sin permiso para crear el esquema');
      if (fallas.base) throw new Error('base caída');
      return base(sql, params);
    },
    transaction: (cb) => pg.transaction((tx) => cb({ query: adaptar(tx) })),
  };
}

const logMudo = { log() {}, error() {}, warn() {} };

// Datos de prueba (sintéticos) en lugar de la base de hub.
function datosDePrueba() {
  const datosApp = require('../datos');
  const sinteticos = require('../datos-sinteticos');
  return { ...datosApp, usaBase: () => false, obtenerDatos: sinteticos.obtenerDatos, precalentar() {} };
}

async function levantar({ pg, fallas = {}, ...opciones }) {
  const { crearRouterLip } = require('../../routes/lip');
  const c = conexion(pg, fallas);
  const app = express();
  app.use(express.json());
  app.use('/api/lip', crearRouterLip({
    consulta: c.query, transaccion: c.transaction, hayBase: true, datos: datosDePrueba(), log: logMudo, ...opciones,
  }));
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/lip`;

  // Petición con el token de un usuario de prueba. datos = { id, preview_of?, ... } o null (sin sesión).
  async function pedir(metodo, ruta, { datos = null, cuerpo, token: tk } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const t = tk || (datos ? token(datos) : null);
    if (t) headers.Authorization = `Bearer ${t}`;
    const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    let json = null;
    try { json = await r.json(); } catch { /* sin cuerpo */ }
    return { status: r.status, cuerpo: json };
  }
  return { server, base, pedir, cerrar: () => new Promise((r) => server.close(r)) };
}

function token(datos, opciones = {}) {
  return jwt.sign(datos, SECRETO, { algorithm: 'HS256', expiresIn: '12h', ...opciones });
}

module.exports = { crearBase, conexion, adaptar, levantar, token, logMudo, datosDePrueba, USUARIOS, SECRETO };
