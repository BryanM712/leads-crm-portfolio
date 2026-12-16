// Lip: quién puede entrar y con qué rol.
//
// Lip usa la sesión de hub (el JWT que verifica authMiddleware) y no tiene
// login propio. El rol de Lip NO se toma del token: hub pone
// rol = 'administrador' a quien tenga rol_global = 'admin' aunque no tenga
// permiso en Gestión de Leads, y en Lip eso no debe dar súper admin.
// Por eso el rol se consulta siempre en la base:
//   usuario_permisos_sistemas (sistema_slug 'gestion_leads', activo)
//     'administrador' o 'admin'  -> súper admin de Lip, solo si su id está en LIP_SUPERADMINS
//     'team_leader'              -> líder de Lip, con el grupo de su lead_rep (sin grupo = toda la empresa)
//     cualquier otro             -> entra como usuario de Lip (rol 'lider', igual que un team leader) solo si
//                                   tiene "Entrar a Lip" o "Chat con Gemini" en Sí (permisos-hub.js, 7 dic)
//
// Área Marketing (u.area de hub, 7 dic): quien la tenga ve las campañas en el chat, con sus dos nombres,
// sea cual sea su rol. Los costos siguen bloqueados para todos.
//
// Preview User de hub: el token trae preview_of (id del administrador que lo
// abrió). Lip muestra el panel del usuario previsualizado, pero el costo se
// carga al administrador y no se marca nada como visto (vistaPrevia != null).

// LIP_SUPERADMINS (ids de hub separados por comas, decisión del 4 dic: solo Bryan y Felipe) se lee en
// permisos-hub.js: la matriz también la necesita. Sin la variable, nadie es súper admin.
const { conAccesoPorCasilla, esSuperadminPermitido } = require('./permisos-hub');

const ROLES_ADMIN = new Set(['administrador', 'admin']);

const esDeMarketing = (area) => String(area || '').trim().toLowerCase() === 'marketing';

// "NELSON FLOYD (GRUPO 1)" -> "GRUPO 1"; "grupo 5" -> "GRUPO 5"; "a-b" -> "GRUPO A-B".
// Misma regla que normalizarGrupo de la app aparte de Lip.
function grupoDeLeadRep(leadRep) {
  let g = String(leadRep || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const entreParentesis = g.match(/\(([^)]+)\)\s*$/);
  if (entreParentesis) g = entreParentesis[1].trim();
  if (/^[0-9A-Z]{1,3}(-[0-9A-Z]{1,3})?$/.test(g)) g = `GRUPO ${g}`;
  return g || null;
}

const SQL_USUARIO = `
  SELECT u.id, u.nombre, u.email, u.lead_rep, u.cargo, u.foto_url, u.area, p.rol_sistema
    FROM usuarios u
    LEFT JOIN usuario_permisos_sistemas p
           ON p.usuario_id = u.id
          AND p.sistema_slug = 'gestion_leads'
          AND p.activo = true
   WHERE u.id = $1
     AND u.activo = true
     AND COALESCE(u.archivado, false) = false
   ORDER BY p.id
   LIMIT 1`;

// Rol de Lip de una fila de usuarios + gestion_leads: 'superadmin', 'lider' (team leader) o null.
// null = solo entra si sus casillas lo dejan (conAccesoPorCasilla); lo decide quien llama.
function rolPorFila(f) {
  const rolSistema = String(f.rol_sistema || '').trim().toLowerCase();
  if (ROLES_ADMIN.has(rolSistema) && esSuperadminPermitido(f.id)) return 'superadmin';
  if (rolSistema === 'team_leader') return 'lider';
  return null;
}

// Devuelve { id, nombre, email, rol: 'superadmin' | 'lider', grupo, rolHub, marketing } o null si no entra a Lip.
// rolHub: rol en Gestión de Leads ('team_leader', 'asesor', 'administrador'…), para mostrarlo.
async function rolDeLip(query, usuarioId) {
  const id = parseInt(usuarioId, 10);
  if (!Number.isInteger(id) || id <= 0) return null;
  const r = await query(SQL_USUARIO, [id]);
  if (!r || r.rowCount === 0) return null;
  const u = r.rows[0];
  const rolHub = String(u.rol_sistema || '').trim().toLowerCase() || null;
  const base = {
    id: u.id, nombre: u.nombre, email: u.email, cargo: u.cargo || null, foto: u.foto_url || null, leadRep: u.lead_rep || null,
    area: u.area || null, rolHub, marketing: esDeMarketing(u.area),
  };
  const rol = rolPorFila(u);
  if (rol === 'superadmin') return { ...base, rol, grupo: null };
  if (rol === 'lider' || (await conAccesoPorCasilla(query, [u.id])).has(Number(u.id))) {
    return { ...base, rol: 'lider', grupo: grupoDeLeadRep(u.lead_rep) };
  }
  return null;
}

// Middleware que va DESPUÉS de authMiddleware (que deja el token en req.user).
// Deja en req.lip: { usuario, rol, grupo, vistaPrevia, cobrarA }.
function crearAccesoLip({ query, log = console }) {
  return async function accesoLip(req, res, next) {
    try {
      if (!req.user || req.user.id == null) {
        return res.status(401).json({ error: 'Sesión requerida.' });
      }
      const quien = await rolDeLip(query, req.user.id);
      if (!quien) {
        return res.status(403).json({ error: 'No tienes acceso a Lip. Pídelo a un administrador en Usuarios y Accesos.' });
      }
      // Un team leader sin grupo (por ejemplo, el líder de marketing) entra igual y ve toda la empresa
      // (decisión del usuario, 7 dic). En el chat cualquier líder ya podía preguntar por cualquier grupo (H8).

      let vistaPrevia = null;
      if (req.user.preview_of != null) {
        // El administrador original debe seguir siéndolo (pudo perder el rol
        // después de abrir el preview, que dura 2 h).
        const admin = await rolDeLip(query, req.user.preview_of);
        if (!admin || admin.rol !== 'superadmin') {
          return res.status(403).json({ error: 'La vista previa de Lip es solo para administradores.' });
        }
        vistaPrevia = { adminId: admin.id, adminNombre: admin.nombre };
      }

      req.lip = {
        usuario: {
          id: quien.id, nombre: quien.nombre, email: quien.email, cargo: quien.cargo, foto: quien.foto, leadRep: quien.leadRep,
          area: quien.area, rolHub: quien.rolHub, marketing: quien.marketing,
        },
        rol: quien.rol,
        grupo: quien.grupo,
        vistaPrevia,
        // A quién se le carga el costo de Gemini: en vista previa, al administrador.
        cobrarA: vistaPrevia ? vistaPrevia.adminId : quien.id,
      };
      next();
    } catch (err) {
      log.error('[lip] acceso:', err && err.message);
      res.status(500).json({ error: 'No se pudo comprobar el acceso a Lip.' });
    }
  };
}

module.exports = { crearAccesoLip, rolDeLip, rolPorFila, grupoDeLeadRep, esSuperadminPermitido, esDeMarketing, SQL_USUARIO };
