// Lip: quiénes son sus usuarios ("Usuarios activos") y súper admin, y sus casillas de permisos.
//
// Reemplaza a src/usuarios.js de la app aparte, SIN contraseñas ni gestión de
// cuentas: los usuarios se crean y desactivan en "Usuarios y Accesos" de hub.
// - Team leader en Gestión de Leads: usuario de Lip; su grupo sale de su lead_rep.
// - Cualquier otro rol (asesor, supervisor…) con "Entrar a Lip" o "Chat con Gemini" en Sí en Usuarios y
//   Accesos: usuario de Lip igual que un team leader (decisión del usuario, 7 dic). Aparece solo, sin crearlo.
// - Súper admin = administrador (o "admin") en Gestión de Leads Y con su id en
//   LIP_SUPERADMINS (ver permisos-hub.js). rol_global no cuenta.
// Dentro de Lip todos los que no son súper admin tienen rol 'lider'; rolHub dice su rol real en hub.
// Las casillas salen de la matriz de "Usuarios y Accesos → Accesos" de hub (lip/permisos-hub.js).
// La pestaña del súper admin que las muestra se llama "Usuarios activos" (antes "Líderes").

const { grupoDeLeadRep, rolPorFila, esDeMarketing } = require('./acceso');
const { leerCasillas, conAccesoPorCasilla } = require('./permisos-hub');

// Límite mensual de fábrica, en dólares. Los súper admin no tienen límite.
const LIMITE_LIDER = 1;

/* Casillas de cada rol de Lip (filas de la sección Lip de la matriz de hub).
   "entrar" decide si la persona puede abrir Lip. */
const PERMISOS = {
  lider: ['entrar', 'indicadores', 'alertas', 'comparaciones', 'chat'],
  superadmin: ['entrar', 'lideres', 'costos', 'rechazos', 'construccion', 'chat'],
};

// Solo las casillas del rol; la que falte vale "No". A un usuario (no súper admin) el chat también le
// abre Lip: con darle "Chat con Gemini" basta, sin marcar además "Entrar a Lip" (7 dic).
function permisosDe(rol, casillas = {}) {
  const p = Object.fromEntries((PERMISOS[rol] || []).map((clave) => [clave, casillas[clave] === true]));
  if (rol === 'lider' && p.chat) p.entrar = true;
  return p;
}

const area = (rol, grupo) => (rol === 'lider' ? (grupo ? grupo.replace(/^GRUPO/, 'Grupo') : 'Toda la empresa') : 'Administración');

// Rol de hub -> cargo que se muestra si la persona no tiene cargo en hub.
const CARGO_DE_ROL = { team_leader: 'Team leader', asesor: 'Asesor', supervisor: 'Supervisor', administrador: 'Administrador', admin: 'Administrador' };

// Fila de la base -> usuario de Lip (sin casillas). rol = 'superadmin' | 'lider' (ya decidido por quien llama).
function deFila(f, rol) {
  const grupo = rol === 'lider' ? grupoDeLeadRep(f.lead_rep) : null;
  const rolHub = String(f.rol_sistema || '').trim().toLowerCase() || null;
  return {
    id: f.id,
    nombre: f.nombre,
    correo: f.email,
    rol,
    rolHub,
    grupo,
    cargo: (f.cargo && String(f.cargo).trim()) || (rol === 'lider' ? (CARGO_DE_ROL[rolHub] || 'Usuario') : 'Administrador'),
    area: area(rol, grupo),
    // Área Marketing de hub: ve las campañas en el chat (decisión del usuario, 7 dic).
    marketing: esDeMarketing(f.area_hub),
    foto: f.foto_url || null,
    limite: rol === 'lider' ? LIMITE_LIDER : null,
  };
}

// Candidatos a Lip, activos: team leaders, administradores y quien tenga "Entrar a Lip" o "Chat con Gemini"
// en Sí por excepción propia o por la plantilla de un rol que no sea administrador ni team leader.
// La decisión final la toman rolPorFila y conAccesoPorCasilla. Un usuario con dos filas de permiso en
// gestion_leads se toma una sola vez (la de menor id, como acceso.js).
const SQL_DIRECTORIO = `
  SELECT * FROM (
    SELECT DISTINCT ON (u.id) u.id, u.nombre, u.email, u.cargo, u.foto_url, u.lead_rep, u.area AS area_hub, p.rol_sistema
      FROM usuarios u
      LEFT JOIN usuario_permisos_sistemas p
        ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND p.activo = true
     WHERE u.activo = true
       AND COALESCE(u.archivado, false) = false
     ORDER BY u.id, p.id
  ) x
  WHERE LOWER(TRIM(COALESCE(x.rol_sistema, ''))) IN ('team_leader', 'administrador', 'admin')
     OR EXISTS (SELECT 1 FROM usuario_overrides o
                 WHERE o.usuario_id = x.id AND o.menu_slug IN ('lip_entrar', 'lip_chat') AND o.allowed)
     OR EXISTS (SELECT 1 FROM role_menu_perm r
                 WHERE r.menu_slug IN ('lip_entrar', 'lip_chat') AND r.allowed
                   AND r.role_slug NOT IN ('administrador', 'team_leader'))`;

function crearUsuarios({ query }) {
  async function conPermisos(lista) {
    const casillas = await leerCasillas(query, lista.map((u) => u.id));
    return lista.map((u) => ({ ...u, permisos: permisosDe(u.rol, casillas.get(Number(u.id))) }));
  }

  async function todos() {
    const r = await query(SQL_DIRECTORIO);
    const sinRol = r.rows.filter((f) => !rolPorFila(f));
    const porCasilla = await conAccesoPorCasilla(query, sinRol.map((f) => f.id));
    const deLip = r.rows
      .map((f) => {
        const rol = rolPorFila(f) || (porCasilla.has(Number(f.id)) ? 'lider' : null);
        return rol ? deFila(f, rol) : null;
      })
      .filter(Boolean);
    const lista = await conPermisos(deLip);
    return lista.sort((a, b) => (a.rol === b.rol ? a.nombre.localeCompare(b.nombre, 'es') : (a.rol === 'superadmin' ? -1 : 1)));
  }

  async function buscar(id) {
    const n = parseInt(id, 10);
    if (!Number.isInteger(n) || n <= 0) return null;
    return (await todos()).find((u) => u.id === n) || null;
  }

  // Usuario de Lip a partir de req.lip (acceso.js), con sus casillas.
  async function desdeAcceso(lip) {
    return (await conPermisos([deFila({
      id: lip.usuario.id,
      nombre: lip.usuario.nombre,
      email: lip.usuario.email,
      cargo: lip.usuario.cargo,
      foto_url: lip.usuario.foto,
      lead_rep: lip.usuario.leadRep,
      area_hub: lip.usuario.area,
      rol_sistema: lip.usuario.rolHub !== undefined ? lip.usuario.rolHub : (lip.rol === 'lider' ? 'team_leader' : 'administrador'),
    }, lip.rol)]))[0];
  }

  return { todos, buscar, desdeAcceso };
}

const tiene = (u, clave) => Boolean(u && u.permisos && u.permisos[clave] === true);

module.exports = { crearUsuarios, permisosDe, tiene, PERMISOS, LIMITE_LIDER, SQL_DIRECTORIO, deFila };
