// Lip: sus permisos viven en la matriz de "Usuarios y Accesos → Accesos" de hub.
//
// Antes estaban en "Configuración Lip" (casillas por persona en lip.usuario_config).
// Ahora cada casilla es una fila de la matriz de hub (tabla app_menu, sección "Lip"):
//   - plantilla por rol (role_menu_perm): Administrador = súper admin de Lip, Team Leader = líder;
//   - excepción por persona (usuario_overrides), con "Seleccionar usuarios" → Personalizar.
// La lee con la misma regla que /api/accesos/mis-permisos y que Tickets: la excepción manda;
// si no hay, vale la plantilla del rol de hub; si tampoco hay fila, es "No".
// Las edita cualquier administrador de hub, igual que el resto de la matriz.
// Quién entra a Lip como súper admin sigue amarrado a LIP_SUPERADMINS (lip/acceso.js).

// Filas de la sección Lip en la matriz. La raíz "lip" es solo el título de la sección.
// clave = nombre de la casilla dentro de Lip (lip/usuarios.js). lider / superadmin = valor de
// fábrica de la plantilla Team Leader / Administrador (solo se siembra si la fila no existe).
const MENUS_LIP = [
  { slug: 'lip_entrar', clave: 'entrar', label: 'Entrar a Lip', orden: 71, lider: true, superadmin: true },
  { slug: 'lip_indicadores', clave: 'indicadores', label: 'Indicadores del día (líder)', orden: 72, lider: true, superadmin: true },
  { slug: 'lip_alertas', clave: 'alertas', label: 'Alertas (líder)', orden: 73, lider: true, superadmin: true },
  { slug: 'lip_comparaciones', clave: 'comparaciones', label: 'Comparaciones (líder)', orden: 74, lider: true, superadmin: true },
  { slug: 'lip_chat', clave: 'chat', label: 'Chat con Gemini', orden: 75, lider: false, superadmin: true },
  { slug: 'lip_lideres', clave: 'lideres', label: 'Usuarios activos (súper admin)', orden: 76, lider: false, superadmin: true },
  { slug: 'lip_costos', clave: 'costos', label: 'Costo de Gemini (súper admin)', orden: 77, lider: false, superadmin: true },
  { slug: 'lip_rechazos', clave: 'rechazos', label: 'Preguntas fuera de tema (súper admin)', orden: 78, lider: false, superadmin: true },
  { slug: 'lip_construccion', clave: 'construccion', label: 'Cómo está construido (súper admin)', orden: 79, lider: false, superadmin: true },
];
const SLUG_DE = Object.fromEntries(MENUS_LIP.map((m) => [m.clave, m.slug]));
const CLAVE_DE = Object.fromEntries(MENUS_LIP.map((m) => [m.slug, m.clave]));

// Además de ser administrador en Gestión de Leads, el súper admin de Lip debe estar en LIP_SUPERADMINS:
// ids de usuario de hub separados por comas (decisión del usuario, 4 dic: solo Bryan y Felipe).
// Se lee en cada consulta para que un cambio en Easypanel valga sin tocar código.
function superadminsPermitidos() {
  return new Set(String(process.env.LIP_SUPERADMINS || '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => /^[1-9][0-9]*$/.test(x))
    .map(Number));
}
const esSuperadminPermitido = (id) => superadminsPermitidos().has(Number(id));

// Un administrador de hub que no es súper admin de Lip (ni team leader) solo cuenta con sus excepciones:
// la plantilla Administrador es la del súper admin y trae el chat en Sí (decisión del 7 dic).
const soloExcepciones = (f, rol) => rol === 'administrador'
  && String(f.rol_sistema || '').trim().toLowerCase() !== 'team_leader'
  && !esSuperadminPermitido(f.id);

// Rol de la matriz de hub, con la misma regla que routes/accesos.js y routes/tickets.js.
function rolDeHub(rolGlobal, rolCrm) {
  if (rolGlobal === 'admin') return 'administrador';
  if (rolCrm === 'team_leader') return 'team_leader';
  if (rolCrm === 'asesor' || !rolCrm) return 'asesor';
  return 'administrador';
}

// Crea las filas de Lip en la matriz (si no existen) con sus valores de fábrica.
// No cambia nada que un administrador ya haya decidido (ON CONFLICT DO NOTHING).
async function sembrarMenus(query) {
  await query(
    `INSERT INTO app_menu (slug, label, parent_slug, orden, has_subconfig)
     VALUES ('lip', 'Lip', NULL, 70, NULL) ON CONFLICT (slug) DO NOTHING`
  );
  for (const m of MENUS_LIP) {
    await query(
      `INSERT INTO app_menu (slug, label, parent_slug, orden, has_subconfig)
       VALUES ($1, $2, 'lip', $3, NULL) ON CONFLICT (slug) DO NOTHING`,
      [m.slug, m.label, m.orden]
    );
    // La sección "Líderes" pasó a llamarse "Usuarios activos" (7 dic): solo se renombra, sin tocar quién la tiene.
    if (m.slug === 'lip_lideres') {
      await query("UPDATE app_menu SET label = $1 WHERE slug = 'lip_lideres' AND label = 'Tarjetas de los líderes (súper admin)'", [m.label]);
    }
    for (const [rol, valor] of [['administrador', m.superadmin], ['team_leader', m.lider]]) {
      await query(
        `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed)
         SELECT $1::varchar, $2::varchar, $3::boolean WHERE EXISTS (SELECT 1 FROM role_template WHERE slug = $1::varchar)
         ON CONFLICT (role_slug, menu_slug) DO NOTHING`,
        [rol, m.slug, valor]
      );
    }
  }
}

// Rol de hub, plantillas y excepciones de varias personas, para leerCasillas y conAccesoPorCasilla.
async function cargarMatriz(query, lista) {
  const slugs = MENUS_LIP.map((m) => m.slug);
  const [personas, plantillas, excepciones] = await Promise.all([
    query(
      `SELECT DISTINCT ON (u.id) u.id, u.rol_global, p.rol_sistema
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p
                ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
        WHERE u.id = ANY($1::int[])
        ORDER BY u.id, p.id`,
      [lista]
    ),
    query('SELECT role_slug, menu_slug, allowed FROM role_menu_perm WHERE menu_slug = ANY($1::text[])', [slugs]),
    query('SELECT usuario_id, menu_slug, allowed FROM usuario_overrides WHERE usuario_id = ANY($1::int[]) AND menu_slug = ANY($2::text[])', [lista, slugs]),
  ]);
  const plantilla = new Map();
  for (const f of plantillas.rows) plantilla.set(`${f.role_slug}|${f.menu_slug}`, Boolean(f.allowed));
  const excepcion = new Map();
  for (const f of excepciones.rows) excepcion.set(`${f.usuario_id}|${f.menu_slug}`, Boolean(f.allowed));
  return { personas: personas.rows, plantilla, excepcion };
}

const idsValidos = (ids) => [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];

// Casillas efectivas de Lip de varias personas: Map(id -> { clave: true/false }).
async function leerCasillas(query, ids) {
  const lista = idsValidos(ids);
  const resultado = new Map();
  if (!lista.length) return resultado;
  const { personas, plantilla, excepcion } = await cargarMatriz(query, lista);
  for (const f of personas) {
    const rol = rolDeHub(f.rol_global, f.rol_sistema);
    const sinPlantilla = soloExcepciones(f, rol);
    const casillas = {};
    for (const m of MENUS_LIP) {
      const propia = excepcion.get(`${f.id}|${m.slug}`);
      casillas[m.clave] = propia !== undefined ? propia : (!sinPlantilla && plantilla.get(`${rol}|${m.slug}`) === true);
    }
    resultado.set(Number(f.id), casillas);
  }
  return resultado;
}

// Quién entra a Lip sin ser team leader ni súper admin (decisión del usuario, 7 dic): cualquier rol de hub
// (asesor, supervisor u otro) con "Entrar a Lip" o "Chat con Gemini" en Sí en Usuarios y Accesos, por la
// plantilla de su rol o por una excepción suya. Así aparece solo en "Usuarios activos", sin crearlo a mano.
// Los administradores de hub que no están en LIP_SUPERADMINS (y los roles que hub cuenta como
// administrador, como supervisor) solo entran con una excepción propia (soloExcepciones).
// Devuelve el Set de ids que entran.
async function conAccesoPorCasilla(query, ids) {
  const lista = idsValidos(ids);
  const resultado = new Set();
  if (!lista.length) return resultado;
  const { personas, plantilla, excepcion } = await cargarMatriz(query, lista);
  for (const f of personas) {
    const rol = rolDeHub(f.rol_global, f.rol_sistema);
    const sinPlantilla = soloExcepciones(f, rol);
    const entra = [SLUG_DE.entrar, SLUG_DE.chat].some((slug) => {
      const propia = excepcion.get(`${f.id}|${slug}`);
      if (propia !== undefined) return propia;
      return !sinPlantilla && plantilla.get(`${rol}|${slug}`) === true;
    });
    if (entra) resultado.add(Number(f.id));
  }
  return resultado;
}

// Pasa a la matriz las casillas que quedaron guardadas en lip.usuario_config (de la antigua
// "Configuración Lip" o del traspaso de la app aparte) y las borra de ahí.
// - Solo se crea una excepción si el valor es distinto al de la plantilla de su rol.
// - Si la persona ya tiene una excepción en hub, manda la de hub (no se pisa).
// - Las de quien ya no es administrador ni team leader se descartan.
// Se puede correr las veces que sea: lo ya pasado no vuelve a estar en lip.usuario_config.
async function pasarCasillasAHub(query, log = console) {
  await sembrarMenus(query);
  const guardadas = await query("SELECT usuario_id, permisos FROM lip.usuario_config WHERE permisos <> '{}'::jsonb");
  if (!guardadas.rows.length) return { personas: 0, excepciones: 0 };
  const ids = guardadas.rows.map((f) => Number(f.usuario_id));
  const roles = await query(
    `SELECT DISTINCT ON (u.id) u.id, u.rol_global, p.rol_sistema
       FROM usuarios u
       LEFT JOIN usuario_permisos_sistemas p
              ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
      WHERE u.id = ANY($1::int[])
      ORDER BY u.id, p.id`,
    [ids]
  );
  const rolDe = new Map(roles.rows.map((f) => [Number(f.id), rolDeHub(f.rol_global, f.rol_sistema)]));
  const plantillas = await query('SELECT role_slug, menu_slug, allowed FROM role_menu_perm WHERE menu_slug = ANY($1::text[])', [MENUS_LIP.map((m) => m.slug)]);
  const plantilla = new Map(plantillas.rows.map((f) => [`${f.role_slug}|${f.menu_slug}`, Boolean(f.allowed)]));
  let excepciones = 0;
  for (const f of guardadas.rows) {
    const id = Number(f.usuario_id);
    const rol = rolDe.get(id);
    if (rol === 'administrador' || rol === 'team_leader') {
      for (const [clave, valor] of Object.entries(f.permisos || {})) {
        const slug = SLUG_DE[clave];
        if (!slug || typeof valor !== 'boolean') continue; // "configuracion" ya no existe: la matriz la editan los administradores
        if ((plantilla.get(`${rol}|${slug}`) === true) === valor) continue;
        const r = await query(
          `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed) VALUES ($1, $2, $3)
           ON CONFLICT (usuario_id, menu_slug) DO NOTHING`,
          [id, slug, valor]
        );
        excepciones += r.rowCount || 0;
      }
    }
    await query("UPDATE lip.usuario_config SET permisos = '{}'::jsonb, actualizado = now() WHERE usuario_id = $1", [id]);
  }
  log.log(`[lip] casillas pasadas a Usuarios y Accesos: ${guardadas.rows.length} persona(s), ${excepciones} excepción(es) nuevas`);
  return { personas: guardadas.rows.length, excepciones };
}

module.exports = {
  MENUS_LIP, SLUG_DE, CLAVE_DE, rolDeHub, sembrarMenus, leerCasillas, conAccesoPorCasilla, pasarCasillasAHub,
  esSuperadminPermitido,
};
