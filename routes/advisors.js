const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { authMiddleware, adminOnly, teamLeaderOrAdmin, tieneRolAdmin } = require('../middleware');
const { normalizarLista } = require('../cola');

const router = express.Router();

// GET /api/advisors - Admin and Team Leader: list all advisors and team members
router.get('/', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const isTeamLeader = req.user.rol === 'team_leader';
    let params = [];
    const conds = [];

    if (isTeamLeader) {
      // Si el Team Leader tiene permiso explícito de gestión/cruce de usuarios, puede listar a todo el equipo (ej. para editar fotos).
      const ovrUsers = await query(
        `SELECT 1 FROM usuario_overrides
          WHERE usuario_id = $1 AND menu_slug IN ('crm_usuarios', 'cruce_usuarios') AND allowed = TRUE
          LIMIT 1`,
        [req.user.id]
      );
      if (ovrUsers.rowCount === 0) {
        if (req.user.lead_rep) {
          const parenMatch = req.user.lead_rep.match(/\(([^)]+)\)/);
          const grupoMatch = req.user.lead_rep.match(/GRUPO\s+\w+/i);
          const tag = parenMatch ? parenMatch[1].trim() : (grupoMatch ? grupoMatch[0].trim() : null);
          if (tag) {
            params.push(req.user.lead_rep);
            params.push(`%${tag}%`);
            params.push(req.user.id);
            conds.push(`(u.lead_rep = $1 OR u.lead_rep ILIKE $2 OR u.id = $3)`);
          } else {
            params.push(req.user.lead_rep);
            params.push(req.user.id);
            conds.push(`(u.lead_rep = $1 OR u.id = $2)`);
          }
        } else {
          params.push(req.user.id);
          conds.push(`u.id = $1`);
        }
      }
    }

    // ?assignable=1 devuelve solo quien puede recibir leads: excluye a los
    // usuarios inactivos y a los dados de baja, que siguen en la tabla por
    // conservar el historial pero ya no deben aparecer para asignarles trabajo.
    if (req.query.assignable === '1') {
      conds.push(`u.activo = TRUE AND COALESCE(u.archivado, FALSE) = FALSE`);
    }

    const sqlWhere = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const sql = `
      SELECT u.id, u.nombre as name, u.email, u.area, u.cargo, u.ubicacion, u.ext_ringcentral, u.lead_rep, u.prioridad_cola, u.foto_url, u.foto_thumb_url,
        COALESCE(u.cuentas_asignadas, '[]'::jsonb) AS cuentas_asignadas,
        COALESCE(u.campanas_asignadas, '[]'::jsonb) AS campanas_asignadas,
        COALESCE(u.mkt_dashboard_secciones, '["marketing","teamSales","metas","fastgem","fastgemLeads","ringCentral","email"]'::jsonb) AS mkt_dashboard_secciones,
        COALESCE(u.mkt_dashboard_filtros, '{}'::jsonb) AS mkt_dashboard_filtros,
        u.activo as active, u.created_at, u.rol_global, u.permiso_analisis_leads, u.permiso_todos_los_leads, u.permiso_usuarios, u.permiso_vista_asesor, u.permiso_form_enviar, u.permiso_form_editar, u.permiso_carga_leads, u.has_fastgem, u.fastgem_user, u.has_ringcentral, u.ringcentral_user,
        COALESCE(u.archivado, FALSE) as archived, u.archivado_at as archived_at, u.disponible, u.last_seen_at,
        COALESCE(p.rol_sistema, CASE WHEN u.rol_global = 'admin' THEN 'administrador' ELSE 'asesor' END) as role,
        (p.rol_sistema IS NOT NULL AND COALESCE(p.activo, TRUE) OR u.rol_global = 'admin') as has_crm_access,
        ps.rol_sistema as marketing_role,
        (SELECT COUNT(DISTINCT a.lead_id) FROM activity_log a WHERE a.user_id = u.id) as total_leads,
        (SELECT COUNT(DISTINCT a.lead_id) FROM activity_log a JOIN leads l ON l.id = a.lead_id WHERE a.user_id = u.id AND l.estado != 'completado') as pending_leads,
        (SELECT COUNT(DISTINCT a.lead_id) FROM activity_log a JOIN leads l ON l.id = a.lead_id WHERE a.user_id = u.id AND l.estado = 'pendiente') as working_leads,
        (SELECT COUNT(DISTINCT a.lead_id) FROM activity_log a JOIN leads l ON l.id = a.lead_id WHERE a.user_id = u.id AND l.attempt_status = 'contesta') as contestados,
        (SELECT COUNT(DISTINCT a.lead_id) FROM activity_log a JOIN leads l ON l.id = a.lead_id WHERE a.user_id = u.id AND l.resultado = 'venta') as ventas
      FROM usuarios u
      LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
      LEFT JOIN usuario_permisos_sistemas ps ON ps.usuario_id = u.id AND ps.sistema_slug = 'solicitudes'
      ${sqlWhere}
      ORDER BY u.nombre ASC
    `;

    const result = await query(sql, params);

    res.json({ advisors: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error obteniendo usuarios' });
  }
});

// GET /api/advisors/groups - Lista dinámica de grupos (lead_rep) existentes
// Se alimenta de los grupos ya registrados, así al crear un Team Leader con un
// grupo nuevo, éste queda disponible automáticamente para asignar asesores.
router.get('/groups', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const result = await query(`
      SELECT DISTINCT lead_rep AS name
      FROM usuarios
      WHERE lead_rep IS NOT NULL AND TRIM(lead_rep) <> ''
      ORDER BY lead_rep ASC
    `);
    
    // Grupos obligatorios solicitados
    const defaultGroups = [
      'ADRIANA FLOREZ (GRUPO A-B)',
      'NELSON FLOYD (GRUPO 1)',
      'RAMIRO GODOY (GRUPO 3)',
      'DANIELA GIRALDO (GRUPO 5)'
    ];
    const dbGroups = result.rows.map(r => r.name);
    
    // Merge y dedup
    const allGroups = [...new Set([...defaultGroups, ...dbGroups])].sort();
    
    res.json({ groups: allGroups });
  } catch (err) {
    console.error('[ADVISORS GROUPS ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo grupos' });
  }
});

// GET /api/advisors/meta-options - Opciones de cuentas y campañas tomadas de
// la tabla de leads de Meta + reglas de grupo activas para el editor de usuarios.
router.get('/meta-options', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const [cuentasRes, campanasRes, rulesRes] = await Promise.all([
      query(`
        SELECT DISTINCT TRIM(cuenta) AS cuenta
        FROM leads
        WHERE cuenta IS NOT NULL AND TRIM(cuenta) <> ''
        ORDER BY 1 ASC
      `),
      query(`
        SELECT DISTINCT
          COALESCE(NULLIF(TRIM(cuenta), ''), '') AS cuenta,
          TRIM(campaign) AS campaign
        FROM leads
        WHERE campaign IS NOT NULL AND TRIM(campaign) <> ''
        ORDER BY 1 ASC, 2 ASC
      `),
      query(`
        SELECT id, lead_rep,
               COALESCE(cuentas_permitidas, '[]'::jsonb) AS cuentas_permitidas,
               COALESCE(campanas_permitidas, '[]'::jsonb) AS campanas_permitidas,
               COALESCE(max_intentos, 4) AS max_intentos,
               activo, updated_at
        FROM grupo_reglas_leads
        ORDER BY lead_rep ASC
      `)
    ]);

    res.json({
      cuentas: cuentasRes.rows.map(r => r.cuenta),
      campaigns: campanasRes.rows,
      groupRules: rulesRes.rows
    });
  } catch (err) {
    console.error('[ADVISORS META-OPTIONS ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo cuentas y campañas de Meta' });
  }
});

// GET /api/advisors/group-rules - Reglas de asignación por grupo (lead_rep)
router.get('/group-rules', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const r = await query(`
      SELECT id, lead_rep,
             COALESCE(cuentas_permitidas, '[]'::jsonb) AS cuentas_permitidas,
             COALESCE(campanas_permitidas, '[]'::jsonb) AS campanas_permitidas,
             COALESCE(max_intentos, 4) AS max_intentos,
             activo, updated_at
      FROM grupo_reglas_leads
      ORDER BY lead_rep ASC
    `);
    res.json({ rules: r.rows });
  } catch (err) {
    console.error('[GROUP RULES GET ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo reglas de grupo' });
  }
});

// PUT /api/advisors/group-rules - Crear o actualizar regla de grupo (admin)
router.put('/group-rules', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { lead_rep, cuentas_permitidas = [], campanas_permitidas = [], activo = true, max_intentos = 4 } = req.body || {};
    const groupClean = (lead_rep || '').trim();
    if (!groupClean) {
      return res.status(400).json({ error: 'El nombre del grupo (lead_rep) es obligatorio' });
    }
    const cuentasClean = normalizarLista(cuentas_permitidas);
    const campanasClean = normalizarLista(campanas_permitidas);
    const maxIntentosClean = Number(max_intentos) === 3 ? 3 : 4;
    const r = await query(`
      INSERT INTO grupo_reglas_leads (lead_rep, cuentas_permitidas, campanas_permitidas, activo, max_intentos, updated_at)
      VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, NOW())
      ON CONFLICT (lead_rep) DO UPDATE SET
        cuentas_permitidas = EXCLUDED.cuentas_permitidas,
        campanas_permitidas = EXCLUDED.campanas_permitidas,
        activo = EXCLUDED.activo,
        max_intentos = EXCLUDED.max_intentos,
        updated_at = NOW()
      RETURNING *
    `, [groupClean, JSON.stringify(cuentasClean), JSON.stringify(campanasClean), activo !== false, maxIntentosClean]);
    res.json({ rule: r.rows[0] });
  } catch (err) {
    console.error('[GROUP RULES PUT ERROR]', err);
    res.status(500).json({ error: 'Error guardando regla de grupo' });
  }
});

// POST /api/advisors - Admin creates new user/advisor
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    const {
      name, email, role = 'asesor', lead_rep = '', ubicacion = '',
      marketing_role = null, crm_access = true, prioridad_cola = 'Prioridad 1',
      permisos = null, integraciones = null,
      cuentas_asignadas = [], campanas_asignadas = []
    } = req.body;
    if (!name || !email) {
      return res.status(400).json({ error: 'Nombre y email son obligatorios' });
    }
    const prioridadClean = (prioridad_cola === 'Prioridad 2') ? 'Prioridad 2' : 'Prioridad 1';
    const cuentasClean = normalizarLista(cuentas_asignadas);
    const campanasClean = normalizarLista(campanas_asignadas);

    // El grupo (lead_rep) aplica a asesores (grupo al que pertenecen) y a
    // team leaders (grupo que lideran). Los administradores no tienen grupo.
    const groupClean = (lead_rep || '').trim();
    if (crm_access && role !== 'administrador' && !groupClean) {
      const label = role === 'team_leader'
        ? 'Debes indicar el grupo que liderará este Team Leader'
        : 'Debes seleccionar el grupo al que pertenece el asesor';
      return res.status(400).json({ error: label });
    }

    const emailClean = email.toLowerCase().trim();

    // Pre-chequeo de email duplicado para dar un mensaje claro
    const dupRes = await query('SELECT nombre FROM usuarios WHERE LOWER(email) = $1', [emailClean]);
    if (dupRes.rowCount > 0) {
      return res.status(409).json({
        error: `Este usuario ya está registrado con el correo ${emailClean} (${dupRes.rows[0].nombre})`
      });
    }

    // Generate an 8-character random password
    const tempPassword = Math.random().toString(36).slice(-8);
    const hash = await bcrypt.hash(tempPassword, 10);

    const seccionesClean = Array.isArray(req.body.mkt_dashboard_secciones)
      ? JSON.stringify(req.body.mkt_dashboard_secciones)
      : '["marketing","teamSales","metas","fastgem","fastgemLeads","ringCentral","email"]';
    const filtrosClean = (req.body.mkt_dashboard_filtros && typeof req.body.mkt_dashboard_filtros === 'object')
      ? JSON.stringify(req.body.mkt_dashboard_filtros)
      : '{}';

    const userRes = await query(
      `INSERT INTO usuarios (
         nombre, email, password_hash, lead_rep, rol_global, prioridad_cola,
         cuentas_asignadas, campanas_asignadas,
         permiso_analisis_leads, permiso_todos_los_leads, permiso_usuarios,
         permiso_vista_asesor, permiso_form_enviar, permiso_form_editar, permiso_carga_leads,
         has_fastgem, fastgem_user, has_ringcentral, ringcentral_user,
         mkt_dashboard_secciones, mkt_dashboard_filtros
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21::jsonb)
       RETURNING id, nombre, email`,
      [
        name, emailClean, hash, groupClean || null,
        role === 'administrador' || marketing_role === 'administrador' ? 'admin' : 'user',
        prioridadClean,
        JSON.stringify(cuentasClean),
        JSON.stringify(campanasClean),
        !!permisos?.analisis,
        !!permisos?.todos,
        !!permisos?.usuarios,
        permisos?.vistaAsesor !== undefined ? !!permisos.vistaAsesor : true,
        !!permisos?.formEnviar,
        !!permisos?.formEditar,
        !!permisos?.cargaLeads,
        !!integraciones?.hasFastgem,
        integraciones?.fastgemUser ? String(integraciones.fastgemUser).trim() : null,
        !!integraciones?.hasRingcentral,
        integraciones?.ringcentralUser ? String(integraciones.ringcentralUser).trim() : null,
        seccionesClean,
        filtrosClean
      ]
    );

    const newUser = userRes.rows[0];

    // Fase B v1.22.0 — abre el primer intervalo de pertenencia del usuario.
    // Permite reconstruir "a qué grupo y prioridad pertenecia esta persona en
    // cualquier fecha" para los reportes historicos del dashboard.
    try {
      await query(
        'INSERT INTO usuario_grupo_historia (usuario_id, lead_rep, prioridad_cola, rol, desde, hasta) VALUES ($1, $2, $3, $4, NOW(), NULL)',
        [newUser.id, groupClean || null, prioridadClean, (crm_access && role) ? role : null]
      );
    } catch (histErr) {
      console.error('[USUARIO_GRUPO_HISTORIA POST]', histErr.message);
    }

    // Assign system permissions
    if (crm_access) {
      await query(
        'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3) ON CONFLICT (usuario_id, sistema_slug) DO UPDATE SET rol_sistema = EXCLUDED.rol_sistema',
        [newUser.id, 'gestion_leads', role]
      );
    }
    
    if (marketing_role) {
      await query(
        'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3) ON CONFLICT (usuario_id, sistema_slug) DO UPDATE SET rol_sistema = EXCLUDED.rol_sistema',
        [newUser.id, 'solicitudes', marketing_role]
      );
    }

    // Send webhook for onboarding email
    // v1.41.81 — Desactivado temporalmente mientras se configura la gestión de
    // usuarios. Para reactivar, poner USER_WELCOME_EMAIL=1 en el entorno.
    if (process.env.N8N_WEBHOOK_URL && process.env.USER_WELCOME_EMAIL === '1') {
      try {
        await fetch(process.env.N8N_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailClean, password: tempPassword, tipo: 'nuevo_usuario', nombre: name })
        });
      } catch (webhookErr) {
        console.error('[WEBHOOK] Error enviando correo de bienvenida:', webhookErr.message);
      }
    } else {
      console.log('[USER CREATED] Correo de bienvenida DESHABILITADO. Password temporal:', tempPassword, 'Email:', emailClean);
    }

    res.json({ message: 'Usuario creado exitosamente', user: newUser, tempPassword });
  } catch (err) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Este usuario ya está registrado con ese correo' });
    } else {
      console.error('[ADVISORS POST ERROR]', err);
      res.status(500).json({ error: 'Error creando usuario' });
    }
  }
});

// GET /api/advisors/:id/logs - Ver historial de actividad del asesor
router.get('/:id/logs', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const logsRes = await query(`
      SELECT a.id, a.action as action, a.created_at, l.full_name as lead_name, l.id as lead_id
      FROM activity_log a
      LEFT JOIN leads l ON a.lead_id = l.id
      WHERE a.user_id = $1
      ORDER BY a.created_at DESC
      LIMIT 100
    `, [req.params.id]);
    res.json({ logs: logsRes.rows });
  } catch (err) {
    console.error('[ADVISOR LOGS ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo logs del asesor' });
  }
});

// PUT /api/advisors/:id - Update user status or password
router.put('/:id', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const {
      name, email, password, active, role, lead_rep, ubicacion, area,
      permisos, integraciones, marketing_role = null, crm_access = true,
      prioridad_cola, release_leads, cuentas_asignadas, campanas_asignadas,
      foto_url, foto_thumb_url
    } = req.body;
    // Normaliza prioridad_cola: si el body la trae, debe ser 'Prioridad 1' o 'Prioridad 2'.
    // Si no la trae, se pasa null al COALESCE y conserva el valor actual.
    const prioridadClean = prioridad_cola === undefined
      ? null
      : (prioridad_cola === 'Prioridad 2' ? 'Prioridad 2' : 'Prioridad 1');
    const cuentasJson = cuentas_asignadas === undefined
      ? null
      : JSON.stringify(normalizarLista(cuentas_asignadas));
    const campanasJson = campanas_asignadas === undefined
      ? null
      : JSON.stringify(normalizarLista(campanas_asignadas));

    // Fase B v1.22.0 — guardamos el estado previo del usuario para saber si
    // cambia lead_rep o prioridad_cola. Si cambia, cerramos el intervalo
    // actual de usuario_grupo_historia y abrimos uno nuevo.
    // Fase D v1.23.0 — también leemos fastgem_user y ringcentral_user para
    // capturar como alias el valor nuevo cuando cambie.
    const previoRes = await query(
      'SELECT lead_rep, prioridad_cola, fastgem_user, ringcentral_user FROM usuarios WHERE id = $1',
      [req.params.id]
    );
    const previo = previoRes.rows[0] || { lead_rep: null, prioridad_cola: null, fastgem_user: null, ringcentral_user: null };

    // Fase C v1.22.0 — si cambia el grupo y release_leads=true, antes de
    // aplicar el UPDATE liberamos los leads pendientes del asesor para que
    // vuelvan a la cola de su grupo anterior. Si release_leads=false (la otra
    // opcion del dialogo) el asesor se los lleva al grupo nuevo.
    const cambiaLeadRep = lead_rep !== undefined && lead_rep !== null && lead_rep !== previo.lead_rep;
    if (cambiaLeadRep && release_leads === true) {
      const liberados = await query(
        `UPDATE leads SET assigned_to = NULL, assigned_at = NULL, updated_at = NOW()
         WHERE assigned_to = $1 AND estado IN ('pendiente', 'volver_llamar')
         RETURNING id`,
        [req.params.id]
      );
      if (liberados.rowCount > 0) {
        for (const row of liberados.rows) {
          await query(
            'INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
            [row.id, req.user.id, `Lead liberado a la cola al cambiar de grupo (de ${previo.lead_rep || 'sin grupo'} a ${lead_rep})`]
          );
        }
        console.log(`[CAMBIO GRUPO] ${liberados.rowCount} lead(s) de ${previo.lead_rep || 'sin grupo'} liberados al cambiar al usuario ${req.params.id}`);
      }
    }

    // Impedir que se reasigne un correo ya usado por otro usuario
    if (email) {
      const emailClean = email.toLowerCase().trim();
      const dupRes = await query('SELECT nombre FROM usuarios WHERE LOWER(email) = $1 AND id <> $2', [emailClean, req.params.id]);
      if (dupRes.rowCount > 0) {
        return res.status(409).json({
          error: `Este usuario ya está registrado con el correo ${emailClean} (${dupRes.rows[0].nombre})`
        });
      }
    }

    const isAdminCaller = tieneRolAdmin(req.user);
    const passwordHash = (isAdminCaller && password) ? await bcrypt.hash(password, 10) : null;
    await query(
      `UPDATE usuarios SET
         nombre = COALESCE($1, nombre),
         email = COALESCE($2, email),
         activo = COALESCE($3, activo),
         lead_rep = COALESCE($4, lead_rep),
         permiso_analisis_leads = COALESCE($6, permiso_analisis_leads),
         permiso_todos_los_leads = COALESCE($7, permiso_todos_los_leads),
         permiso_usuarios = COALESCE($8, permiso_usuarios),
         permiso_vista_asesor = COALESCE($9, permiso_vista_asesor),
         permiso_form_enviar = COALESCE($10, permiso_form_enviar),
         permiso_form_editar = COALESCE($11, permiso_form_editar),
         has_fastgem = COALESCE($12, has_fastgem),
         fastgem_user = COALESCE($13, fastgem_user),
         has_ringcentral = COALESCE($14, has_ringcentral),
         ringcentral_user = COALESCE($15, ringcentral_user),
         permiso_carga_leads = COALESCE($16, permiso_carga_leads),
         ubicacion = COALESCE($17, ubicacion),
         area = COALESCE($18, area),
         prioridad_cola = COALESCE($19, prioridad_cola),
         password_hash = COALESCE($20, password_hash),
         cuentas_asignadas = COALESCE($21::jsonb, cuentas_asignadas),
         campanas_asignadas = COALESCE($22::jsonb, campanas_asignadas),
         foto_url = CASE WHEN $23::text = '__CLEAR__' THEN NULL WHEN $23::text IS NOT NULL THEN $23::text ELSE foto_url END,
         ext_ringcentral = CASE WHEN $24::text = '__CLEAR__' THEN NULL WHEN $24::text IS NOT NULL THEN $24::text ELSE ext_ringcentral END,
         mkt_dashboard_secciones = COALESCE($25::jsonb, mkt_dashboard_secciones),
         mkt_dashboard_filtros = COALESCE($26::jsonb, mkt_dashboard_filtros),
         cargo = CASE WHEN $27::text = '__CLEAR__' THEN NULL WHEN $27::text IS NOT NULL THEN $27::text ELSE cargo END,
         foto_thumb_url = CASE WHEN $28::text = '__CLEAR__' THEN NULL WHEN $28::text IS NOT NULL THEN $28::text ELSE foto_thumb_url END
       WHERE id = $5`,
      [
        name || null,
        (isAdminCaller && email) ? email.toLowerCase().trim() : null,
        (isAdminCaller && active !== undefined) ? active : null,
        lead_rep !== undefined ? lead_rep : null,
        req.params.id,
        isAdminCaller ? permisos?.analisis : null,
        isAdminCaller ? permisos?.todos : null,
        isAdminCaller ? permisos?.usuarios : null,
        isAdminCaller ? permisos?.vistaAsesor : null,
        isAdminCaller ? permisos?.formEnviar : null,
        isAdminCaller ? permisos?.formEditar : null,
        integraciones?.hasFastgem,
        integraciones?.fastgemUser || null,
        integraciones?.hasRingcentral,
        integraciones?.ringcentralUser || null,
        isAdminCaller ? permisos?.cargaLeads : null,
        ubicacion !== undefined ? ubicacion : null,
        area !== undefined ? area : null,
        prioridadClean,
        passwordHash,
        cuentasJson,
        campanasJson,
        foto_url !== undefined ? foto_url : null,
        req.body.ext_ringcentral !== undefined ? req.body.ext_ringcentral : null,
        (isAdminCaller && req.body.mkt_dashboard_secciones !== undefined) ? JSON.stringify(req.body.mkt_dashboard_secciones) : null,
        (isAdminCaller && req.body.mkt_dashboard_filtros !== undefined) ? JSON.stringify(req.body.mkt_dashboard_filtros) : null,
        req.body.cargo !== undefined ? req.body.cargo : null,
        foto_thumb_url !== undefined ? foto_thumb_url : null
      ]
    );

    if (isAdminCaller && (role || marketing_role)) {
      const isAdminRole = role === 'administrador' || role === 'admin' || marketing_role === 'administrador';
      await query(
        'UPDATE usuarios SET rol_global = $1 WHERE id = $2',
        [isAdminRole ? 'admin' : 'user', req.params.id]
      );
    }

    if (isAdminCaller && crm_access && role) {
      await query(
        'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3) ON CONFLICT (usuario_id, sistema_slug) DO UPDATE SET rol_sistema = EXCLUDED.rol_sistema',
        [req.params.id, 'gestion_leads', role]
      );
    } else if (isAdminCaller && !crm_access && active !== undefined) {
      // If updating systems and crm_access is false, we should remove the permission
      await query('DELETE FROM usuario_permisos_sistemas WHERE usuario_id = $1 AND sistema_slug = $2', [req.params.id, 'gestion_leads']);
    }

    if (isAdminCaller && marketing_role) {
      await query(
        'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3) ON CONFLICT (usuario_id, sistema_slug) DO UPDATE SET rol_sistema = EXCLUDED.rol_sistema',
        [req.params.id, 'solicitudes', marketing_role]
      );
    } else if (isAdminCaller && (marketing_role === false || marketing_role === null)) {
      // Allow passing explicit null or false to remove the permission
      if (req.body.hasOwnProperty('marketing_role')) {
        await query('DELETE FROM usuario_permisos_sistemas WHERE usuario_id = $1 AND sistema_slug = $2', [req.params.id, 'solicitudes']);
      }
    }

    // Fase B v1.22.0 — releer el estado nuevo y, si cambio lead_rep o
    // prioridad_cola, rotar el intervalo en usuario_grupo_historia:
    // cerrar la fila abierta (hasta = NOW()) y abrir una nueva (desde = NOW()).
    // Fase D v1.23.0 — también capturamos como alias el valor nuevo de
    // fastgem_user y ringcentral_user si cambiaron (el viejo ya está en la
    // tabla desde el backfill o desde una captura anterior, y no se borra).
    // v1.41.42: el rol también rota aquí (asesor → team_leader → admin), para
    // que un reporte histórico sepa qué rol tenía la persona al momento del lead.
    try {
      const nuevoRes = await query(
        `SELECT u.lead_rep, u.prioridad_cola, u.fastgem_user, u.ringcentral_user,
                COALESCE(p.rol_sistema, CASE WHEN u.rol_global = 'admin' THEN 'administrador' ELSE NULL END) AS rol
           FROM usuarios u
           LEFT JOIN usuario_permisos_sistemas p ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads' AND COALESCE(p.activo, TRUE)
          WHERE u.id = $1`,
        [req.params.id]
      );
      const nuevo = nuevoRes.rows[0] || {};
      const prevRolRes = await query(
        `SELECT rol FROM usuario_grupo_historia WHERE usuario_id = $1 AND hasta IS NULL ORDER BY desde DESC LIMIT 1`,
        [req.params.id]
      );
      const prevRol = (prevRolRes.rows[0] && prevRolRes.rows[0].rol) || null;
      const cambio = (nuevo.lead_rep !== previo.lead_rep) ||
                     (nuevo.prioridad_cola !== previo.prioridad_cola) ||
                     ((nuevo.rol || null) !== (prevRol || null));
      if (cambio) {
        await query(
          'UPDATE usuario_grupo_historia SET hasta = NOW() WHERE usuario_id = $1 AND hasta IS NULL',
          [req.params.id]
        );
        await query(
          'INSERT INTO usuario_grupo_historia (usuario_id, lead_rep, prioridad_cola, rol, desde, hasta) VALUES ($1, $2, $3, $4, NOW(), NULL)',
          [req.params.id, nuevo.lead_rep || null, nuevo.prioridad_cola || null, nuevo.rol || null]
        );
      }

      // Captura de aliases de FASTGEM y RingCentral.
      if (nuevo.fastgem_user && nuevo.fastgem_user !== previo.fastgem_user) {
        await query(
          `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente) VALUES ($1, $2, 'fastgem')
           ON CONFLICT (alias, fuente) DO UPDATE SET usuario_id = EXCLUDED.usuario_id`,
          [req.params.id, nuevo.fastgem_user]
        );
      }
      if (nuevo.ringcentral_user && nuevo.ringcentral_user !== previo.ringcentral_user) {
        await query(
          `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente) VALUES ($1, $2, 'ringcentral')
           ON CONFLICT (alias, fuente) DO UPDATE SET usuario_id = EXCLUDED.usuario_id`,
          [req.params.id, nuevo.ringcentral_user]
        );
      }
    } catch (histErr) {
      console.error('[USUARIO_GRUPO_HISTORIA PUT]', histErr.message);
    }

    const updatedRes = await query('SELECT id, nombre as name, email, activo as active FROM usuarios WHERE id = $1', [req.params.id]);
    res.json({ user: updatedRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Este usuario ya está registrado con ese correo' });
    } else {
      console.error('[ADVISORS PUT ERROR]', err);
      res.status(500).json({ error: 'Error actualizando usuario' });
    }
  }
});

// GET /api/advisors/:id/pending-count — cuantos leads pendientes tiene este
// usuario asignados. Lo consume el dialogo de UX al cambiar de grupo para
// mostrar el conteo real antes de preguntar que hacer con esos leads.
router.get('/:id/pending-count', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const r = await query(
      `SELECT COUNT(*)::int AS n FROM leads
       WHERE assigned_to = $1 AND estado IN ('pendiente', 'volver_llamar')`,
      [req.params.id]
    );
    const u = await query(
      'SELECT lead_rep, nombre FROM usuarios WHERE id = $1',
      [req.params.id]
    );
    res.json({
      count: r.rows[0].n,
      lead_rep: u.rows[0]?.lead_rep || null,
      nombre: u.rows[0]?.nombre || null
    });
  } catch (err) {
    console.error('[PENDING-COUNT ERROR]', err);
    res.status(500).json({ error: 'Error contando pendientes' });
  }
});

// DELETE /api/advisors/:id - Dar de baja a un usuario (archivado, no borrado)
//
// El usuario pierde el acceso pero su fila permanece, de modo que los leads que
// gestionó, sus comentarios y su registro de actividad conservan la atribución.
// Borrar la fila haría que las FK con ON DELETE SET NULL vaciaran assigned_to,
// user_id de activity_log y de lead_comments, y las métricas históricas
// (ventas por asesor, leads gestionados) quedarían huérfanas.
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    if (!targetId) return res.status(400).json({ error: 'ID inválido' });
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'No puedes dar de baja tu propio usuario' });
    }

    const userRes = await query('SELECT id, nombre FROM usuarios WHERE id = $1', [targetId]);
    if (userRes.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    const target = userRes.rows[0];

    // Solo se libera el trabajo en curso, para que no quede atascado en una
    // cuenta sin dueño. Los leads completados conservan su asesor para siempre.
    const releasedRes = await query(`
      UPDATE leads
      SET assigned_to = NULL, assigned_at = NULL
      WHERE assigned_to = $1 AND estado IN ('pendiente', 'volver_llamar')
      RETURNING id
    `, [targetId]);

    // Archivar: bloquea el login (auth exige activo = true) sin perder la fila
    await query(`
      UPDATE usuarios SET activo = FALSE, disponible = FALSE, archivado = TRUE, archivado_at = NOW(), fecha_salida = CURRENT_DATE
      WHERE id = $1
    `, [targetId]);

    // Cerrar el intervalo activo en usuario_grupo_historia para preservar trazabilidad
    await query(
      'UPDATE usuario_grupo_historia SET hasta = NOW() WHERE usuario_id = $1 AND hasta IS NULL',
      [targetId]
    );

    // Se desactivan los permisos en lugar de eliminarlos, para poder restaurar
    await query('UPDATE usuario_permisos_sistemas SET activo = FALSE WHERE usuario_id = $1', [targetId]);

    // Dejar constancia en el historial de cada lead devuelto a la cola
    for (const row of releasedRes.rows) {
      await query(
        'INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
        [row.id, req.user.id, `Lead devuelto a la cola por baja de ${target.nombre}`]
      );
    }

    res.json({
      message: `${target.nombre} fue dado de baja. Su historial se conserva.`,
      released_leads: releasedRes.rowCount
    });
  } catch (err) {
    console.error('[ADVISORS DELETE ERROR]', err);
    res.status(500).json({ error: 'Error dando de baja al usuario' });
  }
});

// DELETE /api/advisors/:id/purge - Borrado definitivo (usuarios de prueba)
//
// Distinto de la baja normal, que archiva para conservar las métricas. Aquí la
// fila se elimina de verdad, porque el historial de un usuario de prueba
// ensucia los totales en vez de aportar nada.
//
// Sus leads NO se borran: se devuelven a la cola sin asignar, para no perder
// ninguno que resultara legítimo.
router.delete('/:id/purge', authMiddleware, adminOnly, async (req, res) => {
  try {
    if (req.body?.confirmar !== 'ELIMINAR') {
      return res.status(400).json({ error: 'Falta la confirmación explícita. Envía { "confirmar": "ELIMINAR" }.' });
    }
    const targetId = parseInt(req.params.id);
    if (!targetId) return res.status(400).json({ error: 'ID inválido' });
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta' });
    }

    const u = await query('SELECT id, nombre, email FROM usuarios WHERE id = $1', [targetId]);
    if (u.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    const objetivo = u.rows[0];

    // Los leads vuelven a la cola: sin asignar, pendientes y con el contador de
    // intentos a cero, como si nunca hubieran salido a repartirse.
    const liberados = await query(`
      UPDATE leads
      SET assigned_to = NULL, assigned_at = NULL, estado = 'pendiente',
          recall_date = NULL, numero_intento = NULL, updated_at = NOW()
      WHERE assigned_to = $1
      RETURNING id
    `, [targetId]);

    // Sin esto la FK de permisos bloquearía el borrado
    await query('DELETE FROM usuario_permisos_sistemas WHERE usuario_id = $1', [targetId]);
    try { await query('DELETE FROM notificaciones WHERE usuario_id = $1', [targetId]); } catch (e) {}

    await query('DELETE FROM usuarios WHERE id = $1', [targetId]);

    console.log(`[PURGE] ${req.user.email} eliminó definitivamente a ${objetivo.nombre} (${objetivo.email}); ${liberados.rowCount} lead(s) devueltos a la cola`);
    res.json({
      eliminado: objetivo.nombre,
      email: objetivo.email,
      leads_devueltos_a_cola: liberados.rowCount
    });
  } catch (err) {
    console.error('[PURGE ERROR]', err);
    res.status(500).json({ error: 'Error eliminando el usuario: ' + err.message });
  }
});

// POST /api/advisors/:winnerId/merge - Fusiona otro usuario (loser) dentro de
// este (winner): reasigna aliases, bitácora de grupo, leads, comentarios y
// actividad, y elimina al perdedor. Resuelve el caso de usuarios duplicados
// creados cuando ya existía otra fila de la misma persona.
router.post('/:winnerId/merge', authMiddleware, adminOnly, async (req, res) => {
  const winnerId = parseInt(req.params.winnerId, 10);
  const { loser_id, confirmar } = req.body || {};
  const loserId = parseInt(loser_id, 10);

  if (!winnerId || !loserId) return res.status(400).json({ error: 'winner_id y loser_id son obligatorios' });
  if (winnerId === loserId) return res.status(400).json({ error: 'El usuario ganador y el perdedor no pueden ser el mismo' });
  if (confirmar !== 'FUSIONAR') return res.status(400).json({ error: 'Falta la confirmación explícita. Envía { "confirmar": "FUSIONAR" }.' });

  try {
    const wRes = await query('SELECT id, nombre, email FROM usuarios WHERE id = $1', [winnerId]);
    const lRes = await query('SELECT id, nombre, email FROM usuarios WHERE id = $1', [loserId]);
    if (wRes.rowCount === 0) return res.status(404).json({ error: 'Usuario ganador no encontrado' });
    if (lRes.rowCount === 0) return res.status(404).json({ error: 'Usuario perdedor no encontrado' });
    const winner = wRes.rows[0];
    const loser = lRes.rows[0];

    const summary = { aliases: 0, historia: 0, leads: 0, comentarios: 0, actividad: 0 };

    // 1) Aliases: mover solo los que el ganador no tenga ya (evita violar UNIQUE (alias, fuente))
    const migAliases = await query(
      `UPDATE etl_asesor_alias a
          SET usuario_id = $1
        WHERE a.usuario_id = $2
          AND NOT EXISTS (
            SELECT 1 FROM etl_asesor_alias b
             WHERE b.usuario_id = $1
               AND LOWER(TRIM(b.alias)) = LOWER(TRIM(a.alias))
               AND b.fuente = a.fuente
          )
        RETURNING a.id`,
      [winnerId, loserId]
    );
    summary.aliases = migAliases.rowCount;
    // Aliases que SÍ existían en el ganador quedan huérfanos — los eliminamos del perdedor
    await query('DELETE FROM etl_asesor_alias WHERE usuario_id = $1', [loserId]);

    // 2) Historia de grupos — se pasa tal cual al ganador para preservar la línea de tiempo
    const migHist = await query(
      'UPDATE usuario_grupo_historia SET usuario_id = $1 WHERE usuario_id = $2 RETURNING id',
      [winnerId, loserId]
    );
    summary.historia = migHist.rowCount;

    // 3) Leads asignados
    const migLeads = await query(
      'UPDATE leads SET assigned_to = $1 WHERE assigned_to = $2 RETURNING id',
      [winnerId, loserId]
    );
    summary.leads = migLeads.rowCount;

    // 4) Comentarios y actividad (preservar autoría)
    try {
      const mc = await query('UPDATE lead_comments SET user_id = $1 WHERE user_id = $2 RETURNING id', [winnerId, loserId]);
      summary.comentarios = mc.rowCount;
    } catch (e) {}
    try {
      const ma = await query('UPDATE activity_log SET user_id = $1 WHERE user_id = $2 RETURNING id', [winnerId, loserId]);
      summary.actividad = ma.rowCount;
    } catch (e) {}

    // 5) Permisos y notificaciones del perdedor — se descartan (el ganador ya tiene los suyos)
    try { await query('DELETE FROM usuario_permisos_sistemas WHERE usuario_id = $1', [loserId]); } catch (e) {}
    try { await query('DELETE FROM notificaciones WHERE usuario_id = $1', [loserId]); } catch (e) {}

    // 6) Eliminar al perdedor
    await query('DELETE FROM usuarios WHERE id = $1', [loserId]);

    console.log(`[MERGE] ${req.user.email} fusionó usuario ${loser.id} (${loser.email}) dentro de ${winner.id} (${winner.email}). Resumen: ${JSON.stringify(summary)}`);
    res.json({
      ok: true,
      winner: winner.nombre,
      loser: loser.nombre,
      summary
    });
  } catch (err) {
    console.error('[MERGE ERROR]', err);
    res.status(500).json({ error: 'Error fusionando usuarios: ' + err.message });
  }
});

// GET /api/advisors/:id/historia — línea de tiempo del usuario (rol + grupo con fechas)
router.get('/:id/historia', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const r = await query(
      `SELECT lead_rep, prioridad_cola, rol,
              TO_CHAR(desde, 'YYYY-MM-DD HH24:MI') AS desde,
              CASE WHEN hasta IS NULL THEN NULL ELSE TO_CHAR(hasta, 'YYYY-MM-DD HH24:MI') END AS hasta
         FROM usuario_grupo_historia
        WHERE usuario_id = $1
        ORDER BY desde ASC, id ASC`,
      [req.params.id]
    );
    res.json({ historia: r.rows });
  } catch (err) {
    console.error('[HISTORIA ERROR]', err);
    res.status(500).json({ error: 'Error cargando la historia del usuario' });
  }
});

// POST /api/advisors/:id/restore - Reactivar a un usuario archivado
router.post('/:id/restore', authMiddleware, adminOnly, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    if (!targetId) return res.status(400).json({ error: 'ID inválido' });

    const upd = await query(`
      UPDATE usuarios SET activo = TRUE, archivado = FALSE, archivado_at = NULL, fecha_salida = NULL
      WHERE id = $1 RETURNING id, nombre, lead_rep, prioridad_cola
    `, [targetId]);
    if (upd.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    // Reabrir intervalo en usuario_grupo_historia (preserva rol si lo había)
    const prevRolRes = await query(
      `SELECT rol FROM usuario_grupo_historia WHERE usuario_id = $1 ORDER BY desde DESC LIMIT 1`,
      [targetId]
    );
    const prevRol = (prevRolRes.rows[0] && prevRolRes.rows[0].rol) || null;
    await query(
      'INSERT INTO usuario_grupo_historia (usuario_id, lead_rep, prioridad_cola, rol, desde, hasta) VALUES ($1, $2, $3, $4, NOW(), NULL)',
      [targetId, upd.rows[0].lead_rep || null, upd.rows[0].prioridad_cola || null, prevRol]
    );

    await query('UPDATE usuario_permisos_sistemas SET activo = TRUE WHERE usuario_id = $1', [targetId]);

    res.json({ message: `${upd.rows[0].nombre} fue restaurado correctamente` });
  } catch (err) {
    console.error('[ADVISORS RESTORE ERROR]', err);
    res.status(500).json({ error: 'Error restaurando al usuario' });
  }
});

// POST /api/advisors/:id/send-welcome - Genera nueva contraseña temporal y
// dispara el webhook de bienvenida (n8n) si está configurado en el servidor.
router.post('/:id/send-welcome', authMiddleware, adminOnly, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    if (!targetId) return res.status(400).json({ error: 'ID inválido' });

    const uRes = await query('SELECT id, nombre, email FROM usuarios WHERE id = $1', [targetId]);
    if (uRes.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    const target = uRes.rows[0];

    const tempPassword = require('crypto').randomBytes(6).toString('base64url').slice(0, 8);
    const hash = await bcrypt.hash(tempPassword, 10);
    await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [hash, targetId]);

    let webhookSent = false;
    if (process.env.N8N_WEBHOOK_URL) {
      try {
        const wRes = await fetch(process.env.N8N_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: target.email,
            password: tempPassword,
            tipo: 'nuevo_usuario',
            nombre: target.nombre
          })
        });
        webhookSent = wRes.ok;
      } catch (webhookErr) {
        console.error('[WEBHOOK] Error enviando bienvenida:', webhookErr.message);
      }
    }

    res.json({
      ok: true,
      email: target.email,
      webhookSent,
      tempPassword
    });
  } catch (err) {
    console.error('[SEND WELCOME ERROR]', err);
    res.status(500).json({ error: 'Error enviando correo de bienvenida' });
  }
});

// ===== Fase D v1.23.0 — gestión de aliases de FASTGEM / RingCentral =====
//
// Un alias es el string tal como aparece en el CSV externo (Lead Rep de
// FASTGEM, Rep de RingCentral). Un usuario puede tener varios por fuente
// porque los nombres cambian con el tiempo (typos corregidos, renombrados).
//
// Los alias no se borran al cambiar fastgem_user o ringcentral_user: eso
// garantiza que los CSVs históricos sigan cruzando con el usuario correcto.

// v1.41.29 — Asegura columnas desde/hasta en etl_asesor_alias y tabla etl_usuario_leadrep_vigencia
let _userVigenciaEnsured = false;
async function ensureUserVigenciaSchema() {
  if (_userVigenciaEnsured) return;
  await query(`ALTER TABLE etl_asesor_alias ADD COLUMN IF NOT EXISTS desde DATE`);
  await query(`ALTER TABLE etl_asesor_alias ADD COLUMN IF NOT EXISTS hasta DATE`);
  await query(`ALTER TABLE etl_asesor_alias ALTER COLUMN desde SET DEFAULT NULL`);
  await query(`ALTER TABLE etl_asesor_alias DROP CONSTRAINT IF EXISTS etl_asesor_alias_alias_fuente_key`);
  await query(`
    CREATE TABLE IF NOT EXISTS etl_usuario_leadrep_vigencia (
      id SERIAL PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      lead_rep VARCHAR(255) NOT NULL,
      desde DATE,
      hasta DATE,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  // Backfill inicial si la tabla está vacía: copiar usuarios.lead_rep actual como Origen -> Actual
  const cnt = await query(`SELECT COUNT(*)::int AS c FROM etl_usuario_leadrep_vigencia`);
  if ((cnt.rows[0]?.c || 0) === 0) {
    await query(`
      INSERT INTO etl_usuario_leadrep_vigencia (usuario_id, lead_rep, desde, hasta)
      SELECT id, TRIM(lead_rep), NULL, NULL
      FROM usuarios
      WHERE lead_rep IS NOT NULL AND TRIM(lead_rep) <> ''
    `);
  }
  _userVigenciaEnsured = true;
}

function rangesOverlap(d1, h1, d2, h2) {
  const s1 = d1 || '0000-01-01', e1 = h1 || '9999-12-31';
  const s2 = d2 || '0000-01-01', e2 = h2 || '9999-12-31';
  return s1 <= e2 && s2 <= e1;
}

// GET /api/advisors/aliases/all — todos los aliases (con desde/hasta) y vigencias de lead_rep agrupados por usuario_id.
router.get('/aliases/all', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const [r, lr] = await Promise.all([
      query(
        `SELECT id, usuario_id, alias, fuente,
                TO_CHAR(desde, 'YYYY-MM-DD') AS desde,
                TO_CHAR(hasta, 'YYYY-MM-DD') AS hasta
         FROM etl_asesor_alias
         WHERE usuario_id IS NOT NULL
         ORDER BY fuente, alias, desde NULLS FIRST`
      ),
      query(
        `SELECT id, usuario_id, lead_rep,
                TO_CHAR(desde, 'YYYY-MM-DD') AS desde,
                TO_CHAR(hasta, 'YYYY-MM-DD') AS hasta
         FROM etl_usuario_leadrep_vigencia
         ORDER BY usuario_id, desde NULLS FIRST, id ASC`
      )
    ]);
    const porUsuario = {};
    for (const row of r.rows) {
      if (!porUsuario[row.usuario_id]) porUsuario[row.usuario_id] = [];
      porUsuario[row.usuario_id].push({
        id: row.id,
        alias: row.alias,
        fuente: row.fuente,
        desde: row.desde || null,
        hasta: row.hasta || null
      });
    }
    const leadRepVigencias = {};
    for (const row of lr.rows) {
      if (!leadRepVigencias[row.usuario_id]) leadRepVigencias[row.usuario_id] = [];
      leadRepVigencias[row.usuario_id].push({
        id: row.id,
        lead_rep: row.lead_rep,
        desde: row.desde || null,
        hasta: row.hasta || null
      });
    }
    res.json({ aliases: porUsuario, lead_rep_vigencias: leadRepVigencias });
  } catch (err) {
    console.error('[ALIASES ALL ERROR]', err);
    res.status(500).json({ error: 'Error listando aliases' });
  }
});

// GET /api/advisors/aliases/orphans[?fuente=fastgem|ringcentral] — nombres de
// los CSVs que no cruzan con ningún alias. Es la bandeja de entrada de la
// pestaña «aliases sin asignar». Se declara antes de /:id para que Express
// no interprete 'aliases' como id.
//
// v1.26.1: el filtro por fuente se mueve al backend. Antes se hacia solo en
// el frontend y daba la sensacion de que los huerfanos estaban mezclados; con
// la clausula WHERE a nivel SQL queda inequivoco.
router.get('/aliases/orphans', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const fuente = (req.query.fuente || '').toLowerCase();
    const incluyeFastgem     = !fuente || fuente === 'fastgem';
    const incluyeRingcentral = !fuente || fuente === 'ringcentral';
    const partes = [];
    if (incluyeFastgem) {
      partes.push(`
        SELECT DISTINCT TRIM(f.extra_data->>'Rep') AS alias, 'fastgem' AS fuente,
               COUNT(*)::int AS cuantos
        FROM analisis_marketing.fastgem f
        WHERE f.extra_data->>'Rep' IS NOT NULL
          AND TRIM(f.extra_data->>'Rep') <> ''
          AND LOWER(TRIM(f.extra_data->>'Rep')) NOT IN ('desconocido', 'sin asignar', 'otro')
          AND TRIM(f.extra_data->>'Rep') !~ '^\\d{3,5}\\s+'
        GROUP BY 1
      `);
    }
    if (incluyeRingcentral) {
      partes.push(`
        SELECT DISTINCT TRIM(r.nombre) AS alias, 'ringcentral' AS fuente,
               COUNT(*)::int AS cuantos
        FROM analisis_marketing.ring_central r
        WHERE r.nombre IS NOT NULL
          AND TRIM(r.nombre) <> ''
          AND LOWER(TRIM(r.nombre)) NOT IN ('desconocido', 'sin asignar', 'otro')
          AND TRIM(r.nombre) !~* '\\(\\s*[SG]\\d+\\s*\\)$'
        GROUP BY 1
      `);
    }
    if (partes.length === 0) {
      return res.json({ orphans: [] });
    }
    const r = await query(`
      SELECT alias, fuente, cuantos
      FROM (${partes.join(' UNION ALL ')}) s
      WHERE NOT EXISTS (
        SELECT 1 FROM etl_asesor_alias a WHERE LOWER(TRIM(a.alias)) = LOWER(TRIM(s.alias)) AND a.fuente = s.fuente
      )
      ORDER BY cuantos DESC, alias ASC
    `);
    res.json({ orphans: r.rows });
  } catch (err) {
    console.error('[ALIASES ORPHANS ERROR]', err);
    res.status(500).json({ error: 'Error listando aliases huérfanos' });
  }
});

// v1.26.2 — helper: sincroniza usuarios.fastgem_user / ringcentral_user con
// el estado real de etl_asesor_alias. Si el usuario no tiene columna principal
// seteada, se usa el primer alias (en orden alfabetico) de esa fuente. Si no
// hay aliases, la columna queda NULL. Se llama tras cada add/remove de alias
// para que la UI y el ETL vean el mismo estado.
async function sincronizarUsuarioAliasPrincipal(usuarioId, fuente) {
  const columna = fuente === 'fastgem' ? 'fastgem_user' : 'ringcentral_user';
  const aliases = await query(
    "SELECT alias FROM etl_asesor_alias WHERE usuario_id = $1 AND fuente = $2 ORDER BY alias ASC",
    [usuarioId, fuente]
  );
  const principal = aliases.rows.length > 0 ? aliases.rows[0].alias : null;
  await query(`UPDATE usuarios SET ${columna} = $1 WHERE id = $2`, [principal, usuarioId]);
  return principal;
}

// POST /api/advisors/aliases/map — asigna un alias existente (o lo crea) a un
// usuario, validando traslapes de fechas si ya lo usa otro usuario.
router.post('/aliases/map', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const { alias, fuente, usuario_id, desde, hasta } = req.body || {};
    if (!alias || !fuente || !usuario_id) {
      return res.status(400).json({ error: 'alias, fuente y usuario_id son obligatorios' });
    }
    if (!['fastgem', 'ringcentral'].includes(fuente)) {
      return res.status(400).json({ error: "fuente debe ser 'fastgem' o 'ringcentral'" });
    }
    const cleanAlias = String(alias).trim();
    const dVal = desde || null;
    const hVal = hasta || null;
    if (dVal && hVal && dVal > hVal) {
      return res.status(400).json({ error: 'La fecha Desde no puede ser posterior a Hasta.' });
    }

    // Revisar si otro usuario (o registro existente) usa el mismo alias+fuente con traslape
    const existing = await query(
      `SELECT a.id, a.usuario_id, u.nombre AS owner_name,
              TO_CHAR(a.desde, 'YYYY-MM-DD') AS desde,
              TO_CHAR(a.hasta, 'YYYY-MM-DD') AS hasta
       FROM etl_asesor_alias a
       LEFT JOIN usuarios u ON u.id = a.usuario_id
       WHERE LOWER(TRIM(a.alias)) = LOWER($1) AND a.fuente = $2 AND a.usuario_id IS NOT NULL`,
      [cleanAlias, fuente]
    );
    const conflicts = existing.rows.filter(
      (row) => Number(row.usuario_id) !== Number(usuario_id) && rangesOverlap(row.desde, row.hasta, dVal, hVal)
    );
    if (conflicts.length > 0) {
      return res.status(409).json({
        conflict: true,
        error: `El alias "${cleanAlias}" ya está asignado con fechas que se traslapan.`,
        usages: conflicts.map((c) => ({
          id: c.id,
          usuario_id: c.usuario_id,
          owner: c.owner_name || `Usuario #${c.usuario_id}`,
          desde: c.desde || null,
          hasta: c.hasta || null
        }))
      });
    }

    // Reutilizar fila huérfana si existe con usuario_id IS NULL
    const orphan = await query(
      `SELECT id FROM etl_asesor_alias WHERE LOWER(TRIM(alias)) = LOWER($1) AND fuente = $2 AND usuario_id IS NULL LIMIT 1`,
      [cleanAlias, fuente]
    );
    let insertedId;
    if (orphan.rowCount > 0) {
      await query(
        `UPDATE etl_asesor_alias SET usuario_id = $1, alias = $2, desde = $3, hasta = $4 WHERE id = $5`,
        [usuario_id, cleanAlias, dVal, hVal, orphan.rows[0].id]
      );
      insertedId = orphan.rows[0].id;
    } else {
      const sameUser = existing.rows.find((row) => Number(row.usuario_id) === Number(usuario_id) && (row.desde || null) === dVal && (row.hasta || null) === hVal);
      if (sameUser) {
        insertedId = sameUser.id;
      } else {
        const r = await query(
          `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente, desde, hasta) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [usuario_id, cleanAlias, fuente, dVal, hVal]
        );
        insertedId = r.rows[0].id;
      }
    }
    await sincronizarUsuarioAliasPrincipal(usuario_id, fuente);
    res.json({ ok: true, id: insertedId, desde: dVal, hasta: hVal });
  } catch (err) {
    console.error('[ALIASES MAP ERROR]', err);
    res.status(500).json({ error: 'Error mapeando el alias' });
  }
});

// POST /api/advisors/aliases/vigencia-split — divide fechas entre usuarios que comparten un alias
router.post('/aliases/vigencia-split', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const { alias, fuente, usuario_id, previous, new_desde, new_hasta } = req.body || {};
    if (!alias || !fuente || !usuario_id || !Array.isArray(previous)) {
      return res.status(400).json({ error: 'Faltan parámetros para dividir vigencia del alias.' });
    }
    const cleanAlias = String(alias).trim();
    const dNew = new_desde || null;
    const hNew = new_hasta || null;
    if (dNew && hNew && dNew > hNew) {
      return res.status(400).json({ error: 'El nuevo rango tiene Desde posterior a Hasta.' });
    }
    for (const p of previous) {
      const pd = p.desde || null;
      const ph = p.hasta || null;
      if (pd && ph && pd > ph) {
        return res.status(400).json({ error: `Rango inválido en selección anterior (${pd} > ${ph}).` });
      }
      if (rangesOverlap(pd, ph, dNew, hNew)) {
        return res.status(400).json({ error: 'Las fechas ingresadas se traslapan con una selección anterior.' });
      }
    }
    for (const p of previous) {
      if (p.id) {
        await query(`UPDATE etl_asesor_alias SET desde = $1, hasta = $2 WHERE id = $3`, [p.desde || null, p.hasta || null, p.id]);
      }
    }
    const r = await query(
      `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente, desde, hasta) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [usuario_id, cleanAlias, fuente, dNew, hNew]
    );
    await sincronizarUsuarioAliasPrincipal(usuario_id, fuente);
    res.json({ ok: true, id: r.rows[0].id, desde: dNew, hasta: hNew });
  } catch (err) {
    console.error('[ALIASES VIGENCIA SPLIT ERROR]', err);
    res.status(500).json({ error: 'Error dividiendo vigencia del alias' });
  }
});

// PUT /api/advisors/:id/aliases/:aliasId/vigencia — actualiza desde/hasta de un alias del usuario
router.put('/:id/aliases/:aliasId/vigencia', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const { desde, hasta } = req.body || {};
    const dVal = desde || null;
    const hVal = hasta || null;
    if (dVal && hVal && dVal > hVal) {
      return res.status(400).json({ error: 'La fecha Desde no puede ser posterior a Hasta.' });
    }
    const cur = await query(
      `SELECT id, alias, fuente FROM etl_asesor_alias WHERE id = $1 AND usuario_id = $2`,
      [req.params.aliasId, req.params.id]
    );
    if (cur.rowCount === 0) return res.status(404).json({ error: 'Alias no encontrado' });
    const { alias, fuente } = cur.rows[0];
    const others = await query(
      `SELECT a.id, a.usuario_id, u.nombre AS owner_name,
              TO_CHAR(a.desde, 'YYYY-MM-DD') AS desde,
              TO_CHAR(a.hasta, 'YYYY-MM-DD') AS hasta
       FROM etl_asesor_alias a
       LEFT JOIN usuarios u ON u.id = a.usuario_id
       WHERE LOWER(TRIM(a.alias)) = LOWER($1) AND a.fuente = $2 AND a.usuario_id IS NOT NULL AND a.id <> $3`,
      [alias, fuente, req.params.aliasId]
    );
    const conflict = others.rows.find((o) => Number(o.usuario_id) !== Number(req.params.id) && rangesOverlap(o.desde, o.hasta, dVal, hVal));
    if (conflict) {
      return res.status(400).json({
        error: `El rango se traslapa con ${conflict.owner_name || 'otro usuario'} (${conflict.desde || 'Origen'} → ${conflict.hasta || 'Actual'}).`
      });
    }
    await query(`UPDATE etl_asesor_alias SET desde = $1, hasta = $2 WHERE id = $3`, [dVal, hVal, req.params.aliasId]);
    res.json({ ok: true, desde: dVal, hasta: hVal });
  } catch (err) {
    console.error('[ALIAS VIGENCIA PUT ERROR]', err);
    res.status(500).json({ error: 'Error actualizando vigencia del alias' });
  }
});

// GET /api/advisors/:id/leadrep-vigencias — historial de Lead Rep por fechas del usuario
router.get('/:id/leadrep-vigencias', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const r = await query(
      `SELECT id, lead_rep,
              TO_CHAR(desde, 'YYYY-MM-DD') AS desde,
              TO_CHAR(hasta, 'YYYY-MM-DD') AS hasta
       FROM etl_usuario_leadrep_vigencia
       WHERE usuario_id = $1
       ORDER BY desde NULLS FIRST, id ASC`,
      [req.params.id]
    );
    res.json({ vigencias: r.rows });
  } catch (err) {
    console.error('[LEADREP VIGENCIA GET ERROR]', err);
    res.status(500).json({ error: 'Error obteniendo vigencias de Lead Rep' });
  }
});

// PUT /api/advisors/:id/leadrep-vigencias — guarda la lista completa de vigencias de Lead Rep sin traslapes
router.put('/:id/leadrep-vigencias', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const { vigencias } = req.body || {};
    if (!Array.isArray(vigencias)) {
      return res.status(400).json({ error: 'vigencias debe ser un arreglo' });
    }
    const clean = vigencias
      .map((v) => ({
        lead_rep: String(v.lead_rep || '').trim(),
        desde: v.desde || null,
        hasta: v.hasta || null
      }))
      .filter((v) => v.lead_rep);

    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      if (a.desde && a.hasta && a.desde > a.hasta) {
        return res.status(400).json({ error: `Rango inválido en "${a.lead_rep}" (Desde > Hasta).` });
      }
      for (let j = i + 1; j < clean.length; j++) {
        const b = clean[j];
        if (rangesOverlap(a.desde, a.hasta, b.desde, b.hasta)) {
          return res.status(400).json({
            error: `Traslape de fechas entre "${a.lead_rep}" y "${b.lead_rep}". Un asesor no puede estar en dos Lead Rep al mismo tiempo.`
          });
        }
      }
    }

    await query(`DELETE FROM etl_usuario_leadrep_vigencia WHERE usuario_id = $1`, [req.params.id]);
    for (const v of clean) {
      await query(
        `INSERT INTO etl_usuario_leadrep_vigencia (usuario_id, lead_rep, desde, hasta) VALUES ($1, $2, $3, $4)`,
        [req.params.id, v.lead_rep, v.desde, v.hasta]
      );
    }

    // Sincronizar usuarios.lead_rep con el periodo vigente (hasta IS NULL, o el más reciente)
    if (clean.length > 0) {
      const active = clean.find((v) => !v.hasta) || [...clean].sort((a, b) => (b.hasta || '9999-12-31').localeCompare(a.hasta || '9999-12-31'))[0];
      await query(`UPDATE usuarios SET lead_rep = $1 WHERE id = $2`, [active.lead_rep, req.params.id]);
    }
    res.json({ ok: true, count: clean.length });
  } catch (err) {
    console.error('[LEADREP VIGENCIA PUT ERROR]', err);
    res.status(500).json({ error: 'Error guardando vigencias de Lead Rep' });
  }
});

// GET /api/advisors/:id/aliases — todos los aliases de un usuario.
router.get('/:id/aliases', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const r = await query(
      `SELECT id, alias, fuente,
              TO_CHAR(desde, 'YYYY-MM-DD') AS desde,
              TO_CHAR(hasta, 'YYYY-MM-DD') AS hasta
       FROM etl_asesor_alias WHERE usuario_id = $1 ORDER BY fuente, alias, desde NULLS FIRST`,
      [req.params.id]
    );
    res.json({ aliases: r.rows });
  } catch (err) {
    console.error('[ALIASES LIST ERROR]', err);
    res.status(500).json({ error: 'Error listando aliases' });
  }
});

// POST /api/advisors/:id/aliases — añadir un alias manual al usuario.
router.post('/:id/aliases', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureUserVigenciaSchema();
    const { alias, fuente, desde, hasta } = req.body || {};
    if (!alias || !fuente) return res.status(400).json({ error: 'alias y fuente son obligatorios' });
    if (!['fastgem', 'ringcentral'].includes(fuente)) {
      return res.status(400).json({ error: "fuente debe ser 'fastgem' o 'ringcentral'" });
    }
    const cleanAlias = alias.trim();
    const dVal = desde || null;
    const hVal = hasta || null;
    if (dVal && hVal && dVal > hVal) {
      return res.status(400).json({ error: 'La fecha Desde no puede ser posterior a Hasta.' });
    }
    const existing = await query(
      `SELECT a.id, a.usuario_id, u.nombre AS owner_name,
              TO_CHAR(a.desde, 'YYYY-MM-DD') AS desde,
              TO_CHAR(a.hasta, 'YYYY-MM-DD') AS hasta
       FROM etl_asesor_alias a
       LEFT JOIN usuarios u ON u.id = a.usuario_id
       WHERE LOWER(TRIM(a.alias)) = LOWER($1) AND a.fuente = $2 AND a.usuario_id IS NOT NULL`,
      [cleanAlias, fuente]
    );
    const conflicts = existing.rows.filter(
      (row) => Number(row.usuario_id) !== Number(req.params.id) && rangesOverlap(row.desde, row.hasta, dVal, hVal)
    );
    if (conflicts.length > 0) {
      return res.status(409).json({
        conflict: true,
        error: `El alias "${cleanAlias}" ya está asignado con fechas que se traslapan.`,
        usages: conflicts.map((c) => ({
          id: c.id,
          usuario_id: c.usuario_id,
          owner: c.owner_name || `Usuario #${c.usuario_id}`,
          desde: c.desde || null,
          hasta: c.hasta || null
        }))
      });
    }
    const r = await query(
      `INSERT INTO etl_asesor_alias (usuario_id, alias, fuente, desde, hasta) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.params.id, cleanAlias, fuente, dVal, hVal]
    );
    await sincronizarUsuarioAliasPrincipal(req.params.id, fuente);
    res.json({ ok: true, id: r.rows[0].id, desde: dVal, hasta: hVal });
  } catch (err) {
    console.error('[ALIASES POST ERROR]', err);
    res.status(500).json({ error: 'Error añadiendo el alias' });
  }
});

// DELETE /api/advisors/:id/aliases/:aliasId — libera un alias del usuario.
//
// v1.26.2: la operacion deja el alias en la tabla pero con usuario_id = NULL,
// para que vuelva a la bandeja de huerfanos y pueda asignarse a otro usuario.
// Si el alias coincide con usuarios.fastgem_user / ringcentral_user, se
// recalcula el campo principal con el siguiente alias disponible (o NULL).
// Para borrar fisicamente el alias se puede pasar ?hard=1.
router.delete('/:id/aliases/:aliasId', authMiddleware, adminOnly, async (req, res) => {
  try {
    const hard = String(req.query.hard || '').trim() === '1';
    const info = await query(
      'SELECT alias, fuente FROM etl_asesor_alias WHERE id = $1 AND usuario_id = $2',
      [req.params.aliasId, req.params.id]
    );
    if (info.rowCount === 0) return res.status(404).json({ error: 'Alias no encontrado' });
    const { alias, fuente } = info.rows[0];
    if (hard) {
      await query('DELETE FROM etl_asesor_alias WHERE id = $1', [req.params.aliasId]);
    } else {
      await query('UPDATE etl_asesor_alias SET usuario_id = NULL WHERE id = $1', [req.params.aliasId]);
    }
    await sincronizarUsuarioAliasPrincipal(req.params.id, fuente);
    res.json({ ok: true, released_alias: alias, fuente, hard });
  } catch (err) {
    console.error('[ALIASES DELETE ERROR]', err);
    res.status(500).json({ error: 'Error retirando el alias' });
  }
});

module.exports = router;
