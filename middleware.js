const jwt = require('jsonwebtoken');

// El secreto se resuelve en un unico sitio. Antes habia un fallback distinto
// aqui ('dev_only_secret_' + Date.now()) y otro en routes/auth.js
// ('crm_secret_change_me'): un despliegue sin JWT_SECRET firmaba con una clave
// publica y validaba con otra, asi que cualquiera podia fabricarse un token.
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error('[SECURITY] JWT_SECRET no esta definido. El proceso no arranca sin el.');
  console.error('           Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"');
  process.exit(1);
}

if (JWT_SECRET.length < 32) {
  console.warn(`[SECURITY] JWT_SECRET tiene solo ${JWT_SECRET.length} caracteres; usa 32 o mas.`);
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ error: 'No autorizado. Token requerido.' });
  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token inválido' });

  try {
    // El algoritmo se fija explicitamente: sin esta lista, un token con
    // alg 'none' o firmado con otro esquema podria darse por valido.
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesión expirada o token inválido' });
  }
}

/**
 * El rol de administrador esta escrito de dos formas en la base: unas filas de
 * usuario_permisos_sistemas dicen 'admin' y otras 'administrador'. Y rol_global
 * casi siempre vale 'user', asi que no sirve para distinguir a nadie.
 *
 * Se comprueban las dos formas en un unico sitio. Antes cada guarda tenia su
 * propia condicion y no coincidian: esAdmin() en routes/auth.js aceptaba las dos
 * grafias, pero adminOnly solo aceptaba 'administrador'. Un administrador con la
 * fila escrita como 'admin' pasaba el login y recibia 403 en toda la API.
 */
function tieneRolAdmin(user) {
  const rol = (user.rol || '').toLowerCase();
  const global = (user.rol_global || '').toLowerCase();
  return rol === 'administrador' || rol === 'admin'
      || global === 'administrador' || global === 'admin';
}

// Require role 'administrador'
function adminOnly(req, res, next) {
  if (!tieneRolAdmin(req.user)) {
    return res.status(403).json({ error: 'Acceso reservado únicamente a Administradores' });
  }
  next();
}

// Require role 'team_leader' or 'administrador'
function teamLeaderOrAdmin(req, res, next) {
  if (req.user.rol !== 'team_leader' && !tieneRolAdmin(req.user)) {
    return res.status(403).json({ error: 'Acceso restringido a Team Leaders y Administradores' });
  }
  next();
}

module.exports = { authMiddleware, adminOnly, teamLeaderOrAdmin, tieneRolAdmin, JWT_SECRET };
