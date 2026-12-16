// routes/accesos.js — Endpoints del nuevo modelo de permisos (menú × rol × usuario).
// Introducido en v1.41.72. El código viejo (permiso_* booleans + usuario_permisos_sistemas)
// sigue siendo autoridad hasta que terminemos de migrar todo el hub (Commit 7).

const express = require('express');
const router = express.Router();
const { pool, query } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware');

// GET /api/accesos/catalogo — árbol de menús y lista de roles. Lectura pública
// para que la UI de "Usuarios y Accesos → Accesos" pueda poblar la tabla.
router.get('/catalogo', authMiddleware, adminOnly, async (req, res) => {
  try {
    const [menus, roles] = await Promise.all([
      query(`SELECT slug, label, parent_slug, orden, activo, has_subconfig
               FROM app_menu
              WHERE activo = TRUE AND slug <> '__migrated_legacy__'
              ORDER BY orden ASC, slug ASC`),
      query(`SELECT slug, label, descripcion, is_system, orden
               FROM role_template
              ORDER BY orden ASC, slug ASC`)
    ]);
    res.json({ ok: true, menus: menus.rows, roles: roles.rows });
  } catch (err) {
    console.error('[ACCESOS catalogo]', err);
    res.status(500).json({ ok: false, error: 'Error cargando el catálogo de accesos' });
  }
});

// GET /api/accesos/matriz — plantilla por rol (role × menu → allowed).
router.get('/matriz', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(
      `SELECT role_slug, menu_slug, allowed FROM role_menu_perm`
    );
    const matriz = {};
    r.rows.forEach(row => {
      (matriz[row.role_slug] = matriz[row.role_slug] || {})[row.menu_slug] = !!row.allowed;
    });
    res.json({ ok: true, matriz });
  } catch (err) {
    console.error('[ACCESOS matriz]', err);
    res.status(500).json({ ok: false, error: 'Error cargando la matriz de roles' });
  }
});

// GET /api/accesos/usuario/:id — permisos efectivos de UN usuario (plantilla + overrides).
router.get('/usuario/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ ok: false, error: 'id inválido' });

    const uRes = await query(
      `SELECT u.id, u.email, u.rol_global, p.rol_sistema AS crm_role
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p
                ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
               AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!uRes.rowCount) return res.status(401).json({ ok: false, error: 'Sesión desactualizada, vuelve a iniciar sesión' });
    const u = uRes.rows[0];
    if (req.user.email && u.email && req.user.email.toLowerCase() !== u.email.toLowerCase()) {
      return res.status(401).json({ ok: false, error: 'Sesión desactualizada, vuelve a iniciar sesión' });
    }
    const rol = u.rol_global === 'admin' ? 'administrador'
             : (u.crm_role === 'team_leader' ? 'team_leader'
             : (u.crm_role === 'asesor' || !u.crm_role ? 'asesor' : 'administrador'));

    const [tmpl, ovr] = await Promise.all([
      query('SELECT menu_slug, allowed FROM role_menu_perm WHERE role_slug = $1', [rol]),
      query('SELECT menu_slug, allowed FROM usuario_overrides WHERE usuario_id = $1', [id])
    ]);
    const effective = {};
    tmpl.rows.forEach(r => { effective[r.menu_slug] = { allowed: !!r.allowed, source: 'rol' }; });
    ovr.rows.forEach(r => { effective[r.menu_slug] = { allowed: !!r.allowed, source: 'override' }; });

    res.json({
      ok: true,
      usuario_id: id,
      rol_base: rol,
      personalizado: ovr.rowCount > 0,
      permisos: effective
    });
  } catch (err) {
    console.error('[ACCESOS usuario]', err);
    res.status(500).json({ ok: false, error: 'Error leyendo permisos del usuario' });
  }
});

// GET /api/accesos/mis-permisos — permisos efectivos del usuario autenticado (incluye preview)
router.get('/mis-permisos', authMiddleware, async (req, res) => {
  try {
    const id = parseInt(req.user.id, 10);
    if (!id) return res.status(400).json({ ok: false, error: 'Usuario inválido' });

    const uRes = await query(
      `SELECT u.id, u.email, u.rol_global, p.rol_sistema AS crm_role
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p
                ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
               AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!uRes.rowCount) return res.status(401).json({ ok: false, error: 'Sesión desactualizada, vuelve a iniciar sesión' });
    const u = uRes.rows[0];
    if (req.user.email && u.email && req.user.email.toLowerCase() !== u.email.toLowerCase()) {
      return res.status(401).json({ ok: false, error: 'Sesión desactualizada, vuelve a iniciar sesión' });
    }
    const rol = u.rol_global === 'admin' ? 'administrador'
             : (u.crm_role === 'team_leader' ? 'team_leader'
             : (u.crm_role === 'asesor' || !u.crm_role ? 'asesor' : 'administrador'));

    const [tmpl, ovr] = await Promise.all([
      query('SELECT menu_slug, allowed FROM role_menu_perm WHERE role_slug = $1', [rol]),
      query('SELECT menu_slug, allowed FROM usuario_overrides WHERE usuario_id = $1', [id])
    ]);
    const effective = {};
    tmpl.rows.forEach(r => { effective[r.menu_slug] = { allowed: !!r.allowed, source: 'rol' }; });
    ovr.rows.forEach(r => { effective[r.menu_slug] = { allowed: !!r.allowed, source: 'override' }; });

    res.json({ ok: true, usuario_id: id, rol_base: rol, personalizado: ovr.rowCount > 0, permisos: effective });
  } catch (err) {
    console.error('[ACCESOS mis-permisos]', err);
    res.status(500).json({ ok: false, error: 'Error leyendo permisos propios' });
  }
});

// PUT /api/accesos/matriz — actualiza la plantilla de un rol. Body: { role_slug, perms: {menu_slug: boolean} }
router.put('/matriz', authMiddleware, adminOnly, async (req, res) => {
  const { role_slug, perms } = req.body || {};
  if (!role_slug || !perms || typeof perms !== 'object') {
    return res.status(400).json({ ok: false, error: 'role_slug y perms son obligatorios' });
  }
  try {
    const roleRes = await query('SELECT slug FROM role_template WHERE slug = $1', [role_slug]);
    if (!roleRes.rowCount) return res.status(404).json({ ok: false, error: 'Rol no encontrado' });
    const entries = Object.entries(perms);
    for (const [menu, allowed] of entries) {
      await query(
        `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed)
         VALUES ($1,$2,$3)
         ON CONFLICT (role_slug, menu_slug) DO UPDATE SET allowed = EXCLUDED.allowed`,
        [role_slug, menu, !!allowed]
      );
    }
    res.json({ ok: true, updated: entries.length });
  } catch (err) {
    console.error('[ACCESOS put matriz]', err);
    res.status(500).json({ ok: false, error: 'Error guardando la plantilla de rol' });
  }
});

// PUT /api/accesos/usuario/:id — graba overrides del usuario. Body: { perms: {menu_slug: boolean} }
// Solo se guardan overrides cuyo valor difiera de la plantilla del rol base del usuario.
router.put('/usuario/:id', authMiddleware, adminOnly, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { perms } = req.body || {};
  if (!id || !perms || typeof perms !== 'object') {
    return res.status(400).json({ ok: false, error: 'id y perms son obligatorios' });
  }
  try {
    const uRes = await query(
      `SELECT u.rol_global, p.rol_sistema AS crm_role
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p
                ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
               AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!uRes.rowCount) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    const u = uRes.rows[0];
    const rol = u.rol_global === 'admin' ? 'administrador'
             : (u.crm_role === 'team_leader' ? 'team_leader'
             : (u.crm_role === 'asesor' || !u.crm_role ? 'asesor' : 'administrador'));
    const tmpl = {};
    (await query('SELECT menu_slug, allowed FROM role_menu_perm WHERE role_slug = $1', [rol]))
      .rows.forEach(r => { tmpl[r.menu_slug] = !!r.allowed; });

    let kept = 0, removed = 0;
    for (const [menu, allowedRaw] of Object.entries(perms)) {
      const allowed = !!allowedRaw;
      if (tmpl[menu] === allowed) {
        // Igual a plantilla → quitar override si existía
        const d = await query(
          'DELETE FROM usuario_overrides WHERE usuario_id = $1 AND menu_slug = $2 RETURNING 1',
          [id, menu]
        );
        removed += d.rowCount;
      } else {
        await query(
          `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed)
           VALUES ($1,$2,$3)
           ON CONFLICT (usuario_id, menu_slug) DO UPDATE SET allowed = EXCLUDED.allowed`,
          [id, menu, allowed]
        );
        kept++;
      }
    }
    const left = await query('SELECT COUNT(*)::int AS n FROM usuario_overrides WHERE usuario_id = $1', [id]);
    res.json({ ok: true, kept, removed, overrides_total: left.rows[0].n, personalizado: left.rows[0].n > 0 });
  } catch (err) {
    console.error('[ACCESOS put usuario]', err);
    res.status(500).json({ ok: false, error: 'Error guardando overrides del usuario' });
  }
});

// POST /api/accesos/rol — crear un rol nuevo
router.post('/rol', authMiddleware, adminOnly, async (req, res) => {
  const { slug, label, descripcion } = req.body || {};
  if (!slug || !label) return res.status(400).json({ ok: false, error: 'slug y label son obligatorios' });
  const slugClean = String(slug).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
  try {
    const existing = await query('SELECT slug FROM role_template WHERE slug = $1', [slugClean]);
    if (existing.rowCount) return res.status(409).json({ ok: false, error: 'Ya existe un rol con ese slug' });
    const maxOrd = await query('SELECT COALESCE(MAX(orden),0) + 10 AS n FROM role_template');
    await query(
      `INSERT INTO role_template (slug, label, descripcion, is_system, orden) VALUES ($1,$2,$3,FALSE,$4)`,
      [slugClean, label, descripcion || null, maxOrd.rows[0].n]
    );
    // Crear filas vacías en role_menu_perm para todos los menús
    const menus = await query('SELECT slug FROM app_menu WHERE activo = TRUE AND slug <> $1', ['__migrated_legacy__']);
    for (const m of menus.rows) {
      await query(
        `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed) VALUES ($1,$2,FALSE)`,
        [slugClean, m.slug]
      );
    }
    res.json({ ok: true, slug: slugClean });
  } catch (err) {
    console.error('[ACCESOS post rol]', err);
    res.status(500).json({ ok: false, error: 'Error creando rol' });
  }
});

// DELETE /api/accesos/rol/:slug — eliminar un rol (si no es system)
router.delete('/rol/:slug', authMiddleware, adminOnly, async (req, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  try {
    const r = await query('SELECT is_system FROM role_template WHERE slug = $1', [slug]);
    if (!r.rowCount) return res.status(404).json({ ok: false, error: 'Rol no encontrado' });
    if (r.rows[0].is_system) return res.status(400).json({ ok: false, error: 'No se puede eliminar un rol del sistema' });
    await query('DELETE FROM role_template WHERE slug = $1', [slug]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[ACCESOS delete rol]', err);
    res.status(500).json({ ok: false, error: 'Error eliminando rol' });
  }
});

// ---------- Sub-config por permiso (cuentas/campañas permitidas) ----------
// subconfig jsonb null = "todas permitidas" (default); objeto = lista restringida.

// GET /api/accesos/subconfig/rol/:role_slug/:menu_slug
router.get('/subconfig/rol/:role_slug/:menu_slug', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { role_slug, menu_slug } = req.params;
    const r = await query(
      'SELECT subconfig FROM role_menu_perm WHERE role_slug = $1 AND menu_slug = $2',
      [role_slug, menu_slug]
    );
    res.json({ ok: true, subconfig: (r.rows[0] && r.rows[0].subconfig) || null });
  } catch (err) {
    console.error('[ACCESOS get subconfig rol]', err);
    res.status(500).json({ ok: false, error: 'Error leyendo sub-config' });
  }
});

// GET /api/accesos/subconfig/usuario/:id/:menu_slug
// Si el usuario no tiene override, devuelve la subconfig de la plantilla del rol.
router.get('/subconfig/usuario/:id/:menu_slug', authMiddleware, adminOnly, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const menu = req.params.menu_slug;
    const ovr = await query(
      'SELECT subconfig FROM usuario_overrides WHERE usuario_id = $1 AND menu_slug = $2',
      [id, menu]
    );
    if (ovr.rowCount && ovr.rows[0].subconfig !== null) {
      return res.json({ ok: true, subconfig: ovr.rows[0].subconfig, source: 'override' });
    }
    // Caer al rol base del usuario
    const uRes = await query(
      `SELECT u.rol_global, p.rol_sistema AS crm_role
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!uRes.rowCount) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    const u = uRes.rows[0];
    const rol = u.rol_global === 'admin' ? 'administrador'
             : (u.crm_role === 'team_leader' ? 'team_leader'
             : (u.crm_role === 'asesor' || !u.crm_role ? 'asesor' : 'administrador'));
    const tmpl = await query(
      'SELECT subconfig FROM role_menu_perm WHERE role_slug = $1 AND menu_slug = $2',
      [rol, menu]
    );
    res.json({ ok: true, subconfig: (tmpl.rows[0] && tmpl.rows[0].subconfig) || null, source: 'rol' });
  } catch (err) {
    console.error('[ACCESOS get subconfig usuario]', err);
    res.status(500).json({ ok: false, error: 'Error leyendo sub-config usuario' });
  }
});

// PUT /api/accesos/subconfig/rol/:role_slug/:menu_slug
// Body: { subconfig: null | {cuentas:[...], campanas:[...]} }
router.put('/subconfig/rol/:role_slug/:menu_slug', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { role_slug, menu_slug } = req.params;
    const subconfig = req.body && (req.body.subconfig === null ? null : req.body.subconfig);
    const r = await query(
      `UPDATE role_menu_perm SET subconfig = $1 WHERE role_slug = $2 AND menu_slug = $3 RETURNING 1`,
      [subconfig === null ? null : JSON.stringify(subconfig), role_slug, menu_slug]
    );
    if (!r.rowCount) {
      await query(
        `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed, subconfig) VALUES ($1,$2,TRUE,$3)`,
        [role_slug, menu_slug, subconfig === null ? null : JSON.stringify(subconfig)]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[ACCESOS put subconfig rol]', err);
    res.status(500).json({ ok: false, error: 'Error guardando sub-config' });
  }
});

// PUT /api/accesos/subconfig/usuario/:id/:menu_slug
router.put('/subconfig/usuario/:id/:menu_slug', authMiddleware, adminOnly, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const menu = req.params.menu_slug;
    const subconfig = req.body && (req.body.subconfig === null ? null : req.body.subconfig);
    const r = await query(
      `UPDATE usuario_overrides SET subconfig = $1 WHERE usuario_id = $2 AND menu_slug = $3 RETURNING 1`,
      [subconfig === null ? null : JSON.stringify(subconfig), id, menu]
    );
    if (!r.rowCount) {
      await query(
        `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed, subconfig) VALUES ($1,$2,TRUE,$3)`,
        [id, menu, subconfig === null ? null : JSON.stringify(subconfig)]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[ACCESOS put subconfig usuario]', err);
    res.status(500).json({ ok: false, error: 'Error guardando sub-config usuario' });
  }
});

// ---------- Sub-config EFECTIVA con herencia (v1.41.83) ----------
// Para usuarios asesores, la sub-config se evalúa en cascada:
// 1) override propio del usuario (usuario_overrides.subconfig)
// 2) override del team_leader del mismo lead_rep (si existe)
// 3) plantilla del rol del usuario (role_menu_perm.subconfig)
// Null en cualquier nivel significa "todas permitidas, incl. nuevas".
router.get('/subconfig/effective/:id/:menu_slug', authMiddleware, adminOnly, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const menu = req.params.menu_slug;
    if (!id) return res.status(400).json({ ok: false, error: 'id inválido' });

    // 1) Override propio
    const own = await query(
      'SELECT subconfig FROM usuario_overrides WHERE usuario_id = $1 AND menu_slug = $2',
      [id, menu]
    );
    if (own.rowCount && own.rows[0].subconfig !== null) {
      return res.json({ ok: true, subconfig: own.rows[0].subconfig, source: 'usuario', inherited_from: null });
    }

    // Leer datos del usuario para saber su rol y su lead_rep
    const uRes = await query(
      `SELECT u.lead_rep, u.rol_global, p.rol_sistema AS crm_role
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!uRes.rowCount) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    const u = uRes.rows[0];
    const rol = u.rol_global === 'admin' ? 'administrador'
             : (u.crm_role === 'team_leader' ? 'team_leader'
             : (u.crm_role === 'asesor' || !u.crm_role ? 'asesor' : 'administrador'));

    // 2) Si es asesor y tiene lead_rep, heredar del team_leader del mismo grupo
    if (rol === 'asesor' && u.lead_rep) {
      const tlRes = await query(
        `SELECT u2.id, u2.nombre, o.subconfig
           FROM usuarios u2
           JOIN usuario_permisos_sistemas p2 ON p2.usuario_id = u2.id AND p2.sistema_slug = 'gestion_leads' AND COALESCE(p2.activo, TRUE)
           LEFT JOIN usuario_overrides o ON o.usuario_id = u2.id AND o.menu_slug = $2
          WHERE p2.rol_sistema = 'team_leader'
            AND u2.lead_rep = $1
            AND COALESCE(u2.archivado, FALSE) = FALSE
            AND u2.activo = TRUE
          ORDER BY o.subconfig IS NULL ASC
          LIMIT 1`,
        [u.lead_rep, menu]
      );
      if (tlRes.rowCount && tlRes.rows[0].subconfig !== null) {
        return res.json({
          ok: true,
          subconfig: tlRes.rows[0].subconfig,
          source: 'team_leader',
          inherited_from: { id: tlRes.rows[0].id, nombre: tlRes.rows[0].nombre, lead_rep: u.lead_rep }
        });
      }
    }

    // 3) Plantilla del rol
    const tmpl = await query(
      'SELECT subconfig FROM role_menu_perm WHERE role_slug = $1 AND menu_slug = $2',
      [rol, menu]
    );
    return res.json({
      ok: true,
      subconfig: (tmpl.rows[0] && tmpl.rows[0].subconfig) || null,
      source: 'rol',
      inherited_from: { rol }
    });
  } catch (err) {
    console.error('[ACCESOS get subconfig effective]', err);
    res.status(500).json({ ok: false, error: 'Error calculando sub-config efectiva' });
  }
});

// GET /api/accesos/team-leader-info/:id — devuelve si el usuario es team_leader
// y cuántos asesores tiene a cargo (para mostrar aviso de "afectará N asesores").
router.get('/team-leader-info/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const r = await query(
      `SELECT u.lead_rep, p.rol_sistema
         FROM usuarios u
         LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
        WHERE u.id = $1`,
      [id]
    );
    if (!r.rowCount) return res.json({ ok: true, is_team_leader: false });
    const isTL = r.rows[0].rol_sistema === 'team_leader';
    if (!isTL) return res.json({ ok: true, is_team_leader: false });
    const leadRep = r.rows[0].lead_rep;
    if (!leadRep) return res.json({ ok: true, is_team_leader: true, lead_rep: null, asesores: 0 });
    const c = await query(
      `SELECT COUNT(*)::int AS n
         FROM usuarios u
         JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
        WHERE u.lead_rep = $1 AND p.rol_sistema = 'asesor' AND COALESCE(u.archivado, FALSE) = FALSE`,
      [leadRep]
    );
    res.json({ ok: true, is_team_leader: true, lead_rep: leadRep, asesores: c.rows[0].n });
  } catch (err) {
    console.error('[ACCESOS team-leader-info]', err);
    res.status(500).json({ ok: false, error: 'Error consultando info de team leader' });
  }
});

// ---------- Catálogos de Área / Ubicación / Grupo (v1.41.88) ----------
// GET devuelve la lista con conteos; POST permite crear una opción nueva sin
// necesidad de asignarla ya a un usuario.

// GET /api/accesos/areas → lista de áreas con conteo de usuarios y grupos distintos
router.get('/areas', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(`
      WITH base AS (
        SELECT COALESCE(NULLIF(TRIM(u.area), ''), '(sin área)') AS area, u.lead_rep, u.id
          FROM usuarios u
         WHERE COALESCE(u.archivado, FALSE) = FALSE
      )
      SELECT a.id, a.valor, a.activo,
             COALESCE(b.usuarios, 0) AS usuarios,
             COALESCE(b.grupos, 0)   AS grupos,
             COALESCE(b.grupos_lista, ARRAY[]::text[]) AS grupos_lista
        FROM app_area a
        LEFT JOIN (
          SELECT area,
                 COUNT(*)::int AS usuarios,
                 COUNT(DISTINCT NULLIF(TRIM(lead_rep), ''))::int AS grupos,
                 array_agg(DISTINCT NULLIF(TRIM(lead_rep), '')) FILTER (WHERE lead_rep IS NOT NULL AND TRIM(lead_rep) <> '') AS grupos_lista
            FROM base GROUP BY area
        ) b ON LOWER(TRIM(b.area)) = LOWER(TRIM(a.valor))
       ORDER BY a.valor ASC`);
    res.json({ ok: true, areas: r.rows });
  } catch (err) {
    console.error('[ACCESOS areas]', err); res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/areas', authMiddleware, adminOnly, async (req, res) => {
  const valor = (req.body && req.body.valor || '').trim();
  if (!valor) return res.status(400).json({ ok: false, error: 'valor es obligatorio' });
  try {
    const r = await query(
      `INSERT INTO app_area (valor) VALUES ($1) ON CONFLICT (valor) DO UPDATE SET activo = TRUE RETURNING id, valor`,
      [valor]
    );
    res.json({ ok: true, area: r.rows[0] });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

router.delete('/areas/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(`SELECT valor FROM app_area WHERE id = $1`, [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ ok: false, error: 'No encontrado' });
    const used = await query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE LOWER(TRIM(COALESCE(area, ''))) = LOWER($1)`, [r.rows[0].valor]);
    if (used.rows[0].n > 0) return res.status(409).json({ ok: false, error: `No se puede eliminar: ${used.rows[0].n} usuario(s) aún tienen esta área.` });
    await query(`DELETE FROM app_area WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// GET /api/accesos/ubicaciones → lista con conteo de usuarios
router.get('/ubicaciones', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(`
      SELECT u.id, u.valor, u.activo,
             COALESCE(b.n, 0) AS usuarios
        FROM app_ubicacion u
        LEFT JOIN (
          SELECT TRIM(ubicacion) AS ubicacion, COUNT(*)::int AS n
            FROM usuarios WHERE COALESCE(archivado, FALSE) = FALSE AND ubicacion IS NOT NULL AND TRIM(ubicacion) <> ''
           GROUP BY 1
        ) b ON LOWER(b.ubicacion) = LOWER(TRIM(u.valor))
       ORDER BY u.valor ASC`);
    res.json({ ok: true, ubicaciones: r.rows });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

router.post('/ubicaciones', authMiddleware, adminOnly, async (req, res) => {
  const valor = (req.body && req.body.valor || '').trim();
  if (!valor) return res.status(400).json({ ok: false, error: 'valor es obligatorio' });
  try {
    const r = await query(
      `INSERT INTO app_ubicacion (valor) VALUES ($1) ON CONFLICT (valor) DO UPDATE SET activo = TRUE RETURNING id, valor`,
      [valor]
    );
    res.json({ ok: true, ubicacion: r.rows[0] });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

router.delete('/ubicaciones/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(`SELECT valor FROM app_ubicacion WHERE id = $1`, [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ ok: false, error: 'No encontrado' });
    const used = await query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE LOWER(TRIM(COALESCE(ubicacion, ''))) = LOWER($1)`, [r.rows[0].valor]);
    if (used.rows[0].n > 0) return res.status(409).json({ ok: false, error: `No se puede eliminar: ${used.rows[0].n} usuario(s) aún tienen esta ubicación.` });
    await query(`DELETE FROM app_ubicacion WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// GET /api/accesos/grupos → lista de lead_reps con conteo de TL + asesores + usuarios totales
router.get('/grupos', authMiddleware, adminOnly, async (req, res) => {
  try {
    const r = await query(`
      SELECT lead_rep AS valor,
             COUNT(*)::int AS usuarios,
             COUNT(*) FILTER (WHERE p.rol_sistema = 'team_leader')::int AS team_leaders,
             COUNT(*) FILTER (WHERE p.rol_sistema = 'asesor')::int AS asesores
        FROM usuarios u
        LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
       WHERE COALESCE(u.archivado, FALSE) = FALSE
         AND u.lead_rep IS NOT NULL AND TRIM(u.lead_rep) <> ''
       GROUP BY lead_rep
       ORDER BY lead_rep ASC`);
    res.json({ ok: true, grupos: r.rows });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

module.exports = router;
