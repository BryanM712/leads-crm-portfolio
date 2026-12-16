const { Pool, types } = require('pg');
types.setTypeParser(1114, str => str);
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const usePostgres = !!(
  process.env.DATABASE_URL ||
  process.env.PGHOST ||
  process.env.POSTGRES_URL ||
  process.env.DB_HOST
);

let pool = null;

if (usePostgres) {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  pool = new Pool(connectionString ? { connectionString, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false } : {
    host: process.env.PGHOST || process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.PGPORT || process.env.DB_PORT || '5432'),
    user: process.env.PGUSER || process.env.DB_USER || 'postgres',
    password: process.env.PGPASSWORD || process.env.DB_PASSWORD || 'postgres',
    database: process.env.PGDATABASE || process.env.DB_NAME || 'allitech_db',
  });
  
  // Establecer la zona horaria por defecto para que los NOW() de PostgreSQL
  // coincidan con la hora local de Colombia (o la sede) y no se guarden en UTC.
  // Esto previene que el front-end reciba horas adelantadas 5 horas.
  pool.on('connect', client => {
    client.query("SET TIME ZONE 'America/Bogota'");
  });
}

const DB_FILE = path.join(__dirname, 'crm_store.json');
let localStore = {
  usuarios: [],
  usuario_permisos_sistemas: [],
  leads: [],
  password_resets: [],
  activity_log: [],
  auto_inc: { usuarios: 1, usuario_permisos_sistemas: 1, leads: 1, activity_log: 1 }
};

function loadLocalStore() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      localStore = {
        usuarios: parsed.usuarios || [],
        usuario_permisos_sistemas: parsed.usuario_permisos_sistemas || [],
        leads: parsed.leads || [],
        password_resets: parsed.password_resets || [],
        activity_log: parsed.activity_log || [],
        auto_inc: parsed.auto_inc || { usuarios: 1, usuario_permisos_sistemas: 1, leads: 1, activity_log: 1 }
      };
    } catch (e) {}
  }
}

function saveLocalStore() {
  fs.writeFileSync(DB_FILE, JSON.stringify(localStore, null, 2), 'utf8');
}

async function query(text, params = []) {
  if (usePostgres) {
    return await pool.query(text, params);
  } else {
    loadLocalStore();
    return executeLocalQuery(text, params);
  }
}

function executeLocalQuery(sql, params) {
  const sqlTrim = sql.trim().replace(/\s+/g, ' ');
  const sqlLower = sqlTrim.toLowerCase();
  const makeResult = (rows) => ({ rows, rowCount: rows.length });

  // INSERT INTO usuarios
  if (sqlLower.includes('insert into usuarios')) {
    const [nombre, email, password_hash, area, rol_global] = params;
    if (localStore.usuarios.some(u => u.email === email)) {
      const err = new Error('duplicate key value violates unique constraint "usuarios_email_key"');
      err.code = '23505';
      throw err;
    }
    const id = localStore.auto_inc.usuarios++;
    const user = { id, nombre, email, password_hash, area: area || 'Ventas', rol_global: rol_global || 'user', activo: true, created_at: new Date().toISOString() };
    localStore.usuarios.push(user);
    saveLocalStore();
    return makeResult([user]);
  }

  // SELECT * FROM usuarios WHERE LOWER(email)
  if (sqlLower.includes('from usuarios') && sqlLower.includes('email')) {
    const email = params[0] || (sqlTrim.match(/email\s*=\s*'([^']+)'/i) || [])[1];
    const user = localStore.usuarios.find(u => u.email.toLowerCase() === (email || '').toLowerCase() && u.activo !== false);
    return makeResult(user ? [user] : []);
  }

  // SELECT * FROM usuarios WHERE id
  if (sqlLower.includes('from usuarios where id =')) {
    const id = params[0];
    const user = localStore.usuarios.find(u => u.id == id);
    return makeResult(user ? [user] : []);
  }

  // SELECT * FROM usuarios
  if (sqlLower.includes('from usuarios')) {
    return makeResult(localStore.usuarios);
  }

  // UPDATE usuarios SET password_hash
  if (sqlLower.includes('update usuarios set password_hash')) {
    const [hash, id] = params;
    const u = localStore.usuarios.find(user => user.id == id);
    if (u) { u.password_hash = hash; saveLocalStore(); }
    return makeResult(u ? [u] : []);
  }

  // INSERT INTO usuario_permisos_sistemas
  if (sqlLower.includes('insert into usuario_permisos_sistemas')) {
    const [usuario_id, sistema_slug, rol_sistema] = params;
    const existing = localStore.usuario_permisos_sistemas.find(p => p.usuario_id == usuario_id && p.sistema_slug === sistema_slug);
    if (existing) {
      existing.rol_sistema = rol_sistema;
      saveLocalStore();
      return makeResult([existing]);
    }
    const id = localStore.auto_inc.usuario_permisos_sistemas++;
    const perm = { id, usuario_id, sistema_slug, rol_sistema, activo: true };
    localStore.usuario_permisos_sistemas.push(perm);
    saveLocalStore();
    return makeResult([perm]);
  }

  // SELECT FROM usuario_permisos_sistemas
  if (sqlLower.includes('from usuario_permisos_sistemas')) {
    const usuario_id = params[0];
    const sistema_slug = params[1];
    let perms = localStore.usuario_permisos_sistemas.filter(p => p.usuario_id == usuario_id);
    if (sistema_slug) perms = perms.filter(p => p.sistema_slug === sistema_slug);
    return makeResult(perms);
  }

  // INSERT INTO leads
  if (sqlLower.includes('insert into leads')) {
    const [sheets_row_id, full_name, phone, email, city, campaign, form_responses] = params;
    if (sheets_row_id && localStore.leads.some(l => l.sheets_row_id === sheets_row_id)) {
      return makeResult([]);
    }
    const id = localStore.auto_inc.leads++;
    const lead = {
      id, sheets_row_id, full_name, phone, email, city, campaign, form_responses,
      lead_date: new Date().toISOString(),
      assigned_to: null, assigned_at: null,
      attempt_status: 'sin_llamar', estado: 'pendiente', resultado: null,
      recall_date: null, sale_amount: null, plan_type: null, notes: null,
      synced_to_sheets: false,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };
    localStore.leads.push(lead);
    saveLocalStore();
    return makeResult([lead]);
  }

  // Claim next lead
  if (sqlLower.includes('assigned_to is null') && sqlLower.includes('limit 1')) {
    const unassigned = localStore.leads.filter(l => l.assigned_to === null);
    unassigned.sort((a, b) => new Date(a.created_at) - new Date(a.created_at));
    return makeResult(unassigned.slice(0, 1));
  }

  // SELECT leads
  if (sqlLower.includes('from leads')) {
    let list = localStore.leads.map(l => {
      const u = localStore.usuarios.find(usr => usr.id === l.assigned_to);
      return { ...l, advisor_name: u ? u.nombre : null };
    });

    if (sqlLower.includes('where assigned_to =')) {
      list = list.filter(l => l.assigned_to == params[0]);
    }
    if (sqlLower.includes('estado =')) {
      const st = params.find(p => ['pendiente', 'volver_llamar', 'completado'].includes(p));
      if (st) list = list.filter(l => l.estado === st);
    }
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return makeResult(list);
  }

  // UPDATE leads assigned_to
  if (sqlLower.includes('update leads set assigned_to')) {
    const [assigned_to, lead_id] = params;
    const l = localStore.leads.find(item => item.id == lead_id);
    if (l) {
      l.assigned_to = assigned_to;
      l.assigned_at = new Date().toISOString();
      l.updated_at = new Date().toISOString();
      saveLocalStore();
    }
    return makeResult(l ? [l] : []);
  }

  // UPDATE leads details
  if (sqlLower.includes('update leads set attempt_status') || (sqlLower.includes('update leads set') && sqlLower.includes('attempt_status'))) {
    const [attempt_status, estado, resultado, recall_date, sale_amount, plan_type, notes, id] = params;
    const l = localStore.leads.find(item => item.id == id);
    if (l) {
      if (attempt_status) l.attempt_status = attempt_status;
      if (estado) l.estado = estado;
      l.resultado = resultado;
      l.recall_date = recall_date;
      l.sale_amount = sale_amount;
      l.plan_type = plan_type;
      l.notes = notes;
      l.updated_at = new Date().toISOString();
      saveLocalStore();
    }
    return makeResult(l ? [l] : []);
  }

  // PASSWORD RESETS
  if (sqlLower.includes('insert into password_resets')) {
    const [email, code, expires_at] = params;
    const reset = { email, code, expires_at, used: false, created_at: new Date().toISOString() };
    localStore.password_resets.push(reset);
    saveLocalStore();
    return makeResult([reset]);
  }

  if (sqlLower.includes('from password_resets')) {
    const email = params[0] || (sqlTrim.match(/email\s*=\s*'([^']+)'/i) || [])[1];
    const code = params[1] || (sqlTrim.match(/code\s*=\s*'([^']+)'/i) || [])[1];

    let resets = localStore.password_resets.filter(r => !r.used);
    if (email) resets = resets.filter(r => r.email === email);
    if (code) resets = resets.filter(r => r.code === code);
    resets.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return makeResult(resets);
  }

  if (sqlLower.includes('update password_resets set used')) {
    const [email, code] = params;
    const r = localStore.password_resets.find(item => item.email === email && item.code === code);
    if (r) { r.used = true; saveLocalStore(); }
    return makeResult([]);
  }

  return makeResult([]);
}

async function initDB() {
  if (usePostgres) {
    console.log('[DB] Conectando a PostgreSQL...');
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS usuarios (
          id SERIAL PRIMARY KEY,
          nombre VARCHAR(255) NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          password_hash VARCHAR(255),
          area VARCHAR(100) DEFAULT 'Ventas',
          rol_global VARCHAR(50) DEFAULT 'user',
          activo BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS usuario_permisos_sistemas (
          id SERIAL PRIMARY KEY,
          usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
          sistema_slug VARCHAR(100) NOT NULL,
          rol_sistema VARCHAR(50) NOT NULL,
          activo BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(usuario_id, sistema_slug)
        );

        CREATE TABLE IF NOT EXISTS leads (
          id SERIAL PRIMARY KEY,
          sheets_row_id VARCHAR(255) UNIQUE,
          full_name VARCHAR(255),
          phone VARCHAR(100),
          email VARCHAR(255),
          city VARCHAR(100),
          campaign VARCHAR(255),
          form_responses TEXT,
          lead_date TIMESTAMP,
          assigned_to INT REFERENCES usuarios(id) ON DELETE SET NULL,
          assigned_at TIMESTAMP,
          attempt_status VARCHAR(50) DEFAULT 'sin_llamar',
          estado VARCHAR(50) DEFAULT 'pendiente',
          resultado VARCHAR(50),
          recall_date TIMESTAMP,
          sale_amount NUMERIC(12,2),
          plan_type VARCHAR(255),
          notes TEXT,
          synced_to_sheets BOOLEAN DEFAULT FALSE,
          fecha_meta DATE,
          hora_meta TIME,
          numero_intento VARCHAR(50),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS password_resets (
          id SERIAL PRIMARY KEY,
          email VARCHAR(255) NOT NULL,
          code VARCHAR(10) NOT NULL,
          expires_at TIMESTAMP NOT NULL,
          used BOOLEAN DEFAULT FALSE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS activity_log (
          id SERIAL PRIMARY KEY,
          lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
          user_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
          action VARCHAR(100) NOT NULL,
          detail TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS lead_comments (
          id SERIAL PRIMARY KEY,
          lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
          user_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
          comentario TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Migraciones: añadir nuevas columnas si no existen
      try { await pool.query('ALTER TABLE leads ADD COLUMN cuenta VARCHAR(100);'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN id_fastgem VARCHAR(100);'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN id_wo VARCHAR(100);'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN fecha_meta DATE;'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN hora_meta TIME;'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN numero_intento VARCHAR(50);'); } catch (e) {}
      try { await pool.query('ALTER TABLE leads ADD COLUMN hora_agrupada VARCHAR(5);'); } catch (e) {}
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN lead_rep VARCHAR(100);'); } catch (e) {}
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bypass_otp BOOLEAN DEFAULT FALSE;'); } catch (e) {}
      // Prioridad de cola del asesor. Reemplaza al reparto por grupo (G6/MGC):
      // P1 recibe leads sin intento y 1er intento (los que mejor convierten);
      // P2 recibe 2do, 3er y 4to intento. Default P1 para que los existentes
      // sigan recibiendo lo mismo que antes mientras se les asigna la prioridad real.
      try { await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS prioridad_cola VARCHAR(20) DEFAULT 'Prioridad 1';"); } catch (e) {}
      try { await pool.query("ALTER TABLE usuarios ADD CONSTRAINT usuarios_prioridad_cola_check CHECK (prioridad_cola IN ('Prioridad 1', 'Prioridad 2'));"); } catch (e) {}
      // Baja de usuarios: se archiva en vez de borrar, para no perder el
      // historial de leads, comentarios y actividad que alimenta las métricas.
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS archivado BOOLEAN DEFAULT FALSE;'); } catch (e) {}
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS archivado_at TIMESTAMP;'); } catch (e) {}

      // Canal de origen del lead (columna PLATFORM de la hoja)
      try { await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS platform VARCHAR(100);'); } catch (e) {}

      // Estado de disponibilidad para la auto-asignación.
      // last_seen_at guarda la última interacción real del asesor, no solo que
      // la pestaña esté abierta: una sesión olvidada late igual pero no atiende.
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS disponible BOOLEAN DEFAULT FALSE;'); } catch (e) {}
      try { await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP;'); } catch (e) {}

      // Marca para no repetir el aviso de rellamada en cada pasada del cron
      try { await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS recall_avisado BOOLEAN DEFAULT FALSE;'); } catch (e) {}

      // MGC trabaja fuera de la plataforma: sus leads se entregan por archivo.
      // Esta marca evita que la descarga del día siguiente repita los ya enviados.
      try { await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS exportado_mgc_at TIMESTAMP;'); } catch (e) {}

      // El Grupo 6 pasa a atender hasta el 3er intento (26-08-2026). Los leads
      // que YA habían salido a la cola de MGC con la regla anterior se quedan
      // ahí: la regla nueva rige desde hoy y no reabre lo que ya se entregó.
      //
      // El marcado corre UNA sola vez, cuando la columna se crea. Repetirlo en
      // cada arranque marcaría también los leads que la regla nueva sí quiere
      // en el Grupo 6, y la cola principal se vaciaría sola.
      try {
        const yaEstaba = await pool.query(`
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'leads' AND column_name = 'cola_mgc'
        `);
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS cola_mgc BOOLEAN DEFAULT FALSE;');

        if (yaEstaba.rowCount === 0) {
          const marcados = await pool.query(`
            UPDATE leads SET cola_mgc = TRUE
            WHERE assigned_to IS NULL
              AND COALESCE(estado, 'pendiente') <> 'completado'
              AND (
                numero_intento = '2do intento'
                OR numero_intento = '3er intento'
                OR (numero_intento = '1er intento' AND updated_at < NOW() - INTERVAL '24 hours')
              )
          `);
          console.log(`[MIGRACION] ${marcados.rowCount} lead(s) ya estaban en la cola de MGC y se quedan ahí`);
        }
      } catch (e) { console.error('[MIGRACION cola_mgc]', e.message); }

      // El importador de hojas de gestión (v1.7.0, retirado en v1.9.0) escribía
      // 'sin_llamar' fijo en attempt_status, aunque sí interpretaba la columna K
      // para poner el número de intento y guardaba el texto original como
      // comentario. Resultado: leads que en la tabla dicen «Sin llamar» y en su
      // historial tienen un intento en buzón. El dato existe, solo se tiró.
      //
      // Se recupera del comentario del importador, y solo cuando el texto dice
      // sin lugar a dudas qué pasó en la llamada. Lo ambiguo se queda como está.
      //
      // Es idempotente por construcción: tras la primera pasada esos leads dejan
      // de cumplir la condición de attempt_status.
      try {
        const arreglados = await pool.query(`
          UPDATE leads l
          SET attempt_status = CASE
                WHEN c.texto ~* '(buz[oó]n|buzon|contestadora|voice ?mail)' THEN 'buzon'
                ELSE 'no_contesta'
              END
          FROM (
            SELECT DISTINCT ON (lead_id) lead_id, comentario AS texto
            FROM lead_comments
            WHERE comentario LIKE '[Hoja de %'
            ORDER BY lead_id, created_at ASC
          ) c
          WHERE c.lead_id = l.id
            AND l.numero_intento IS NOT NULL
            AND COALESCE(l.attempt_status, 'sin_llamar') = 'sin_llamar'
            AND c.texto ~* '(buz[oó]n|buzon|contestadora|voice ?mail|no ?contest|no ?respond|colg[oó]|ocupad)'
        `);
        if (arreglados.rowCount > 0) {
          console.log(`[MIGRACION] ${arreglados.rowCount} lead(s) importados decían «Sin llamar» teniendo un intento registrado; se recuperó el contacto real del comentario`);
        }
      } catch (e) { console.error('[MIGRACION attempt_status importados]', e.message); }

      // Las campañas que empiezan por MRF son de META ROYI. La inferencia de
      // sheets.js mira el campaign_id, así que los leads cuya cuenta llegó
      // vacía o mal —importados a mano, o con el id ausente en la hoja— se
      // quedaron sin ella. Se corrige por el nombre de la campaña.
      try {
        const royi = await pool.query(`
          UPDATE leads SET cuenta = 'META ROYI'
          WHERE UPPER(campaign) LIKE 'MRF%'
            AND cuenta IS DISTINCT FROM 'META ROYI'
        `);
        if (royi.rowCount > 0) console.log(`[MIGRACION] ${royi.rowCount} lead(s) de campañas MRF asignados a META ROYI`);
      } catch (e) { console.error('[MIGRACION cuenta MRF]', e.message); }

      // Un lead agendado sin contacto es una contradicción: nadie acuerda una
      // rellamada sin haber hablado con el cliente. Los dejó así el importador
      // de hojas, que ponía 'sin_llamar' fijo también en las filas AGENDADO.
      // No se tocan los que dicen 'otro': ahí sí hubo un contacto atípico y
      // está registrado a propósito.
      try {
        const agendados = await pool.query(`
          UPDATE leads SET attempt_status = 'contesta'
          WHERE estado = 'volver_llamar'
            AND COALESCE(attempt_status, '') IN ('', 'sin_llamar')
        `);
        if (agendados.rowCount > 0) console.log(`[MIGRACION] ${agendados.rowCount} lead(s) agendados sin contacto pasan a «Contesta»`);
      } catch (e) { console.error('[MIGRACION agendados sin contacto]', e.message); }

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS notificaciones (
            id SERIAL PRIMARY KEY,
            usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
            lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
            tipo VARCHAR(50) NOT NULL,
            mensaje TEXT NOT NULL,
            leida BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
          CREATE INDEX IF NOT EXISTS idx_notif_usuario ON notificaciones(usuario_id, leida, created_at DESC);
        `);
      } catch (e) {}
      try { await pool.query("UPDATE usuarios SET bypass_otp = FALSE WHERE LOWER(email) = 'admin@allitechgroup.com';"); } catch (e) {}
      try {
        await pool.query(`
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_analisis_leads BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_todos_los_leads BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_usuarios BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_vista_asesor BOOLEAN DEFAULT TRUE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_form_enviar BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_form_editar BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS has_fastgem BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fastgem_user VARCHAR(255);
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS has_ringcentral BOOLEAN DEFAULT FALSE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ringcentral_user VARCHAR(255);
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ubicacion VARCHAR(100);
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ext_ringcentral VARCHAR(50);
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_url TEXT;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fecha_ingreso DATE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fecha_inicio_operaciones DATE;
          ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fecha_salida DATE;
          CREATE TABLE IF NOT EXISTS etl_usuario_leadrep_vigencia (
            id SERIAL PRIMARY KEY,
            usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            lead_rep VARCHAR(255) NOT NULL,
            desde DATE,
            hasta DATE,
            created_at TIMESTAMP DEFAULT NOW()
          );
        `);
      } catch (e) {}

      // Migraciones de datos
      try { await pool.query("UPDATE leads SET cuenta = 'META HERI WL' WHERE cuenta = 'Heri (Meta)';"); } catch (e) {}
      try { await pool.query("UPDATE leads SET cuenta = 'META ROYI' WHERE cuenta = 'Royi (Meta)';"); } catch (e) {}
      try { await pool.query("UPDATE leads SET hora_agrupada = TO_CHAR(created_at, 'HH24:00') WHERE hora_agrupada IS NULL AND created_at IS NOT NULL;"); } catch (e) {}
      try { await pool.query("UPDATE leads SET fecha_meta = created_at::date WHERE fecha_meta IS NULL AND created_at IS NOT NULL;"); } catch (e) {}
      // Fix MHM leads missing cuenta (campaign_id prefix MHM → META HERI WL)
      try { await pool.query("UPDATE leads SET cuenta = 'META HERI WL' WHERE (cuenta IS NULL OR cuenta = '') AND (UPPER(campaign) LIKE 'HMM%' OR UPPER(campaign) LIKE 'MHM%' OR UPPER(campaign) LIKE '%HERI%');"); } catch (e) {}
      // v1.24.0: cuenta TMM → META TAEKNO WL retroactivo (y futuro, por fallback).
      try { await pool.query("UPDATE leads SET cuenta = 'META TAEKNO WL' WHERE (cuenta IS NULL OR cuenta = '') AND UPPER(campaign) LIKE 'TMM%';"); } catch (e) {}
      // Fix false lead_dates: leads where lead_date was set to import time (within 5 min of created_at)
      // [BUGFIX]: Esta línea se comentó porque borraba erróneamente las fechas de los leads orgánicos reales que entraban por n8n.
      // try { await pool.query("UPDATE leads SET lead_date = NULL WHERE lead_date IS NOT NULL AND created_at >= '2026-08-07' AND ABS(EXTRACT(EPOCH FROM (lead_date - created_at))) < 300;"); } catch (e) {}

      // Crear esquema y tablas para Marketing Analytics (ETL)
      try {
        await pool.query(`
          CREATE SCHEMA IF NOT EXISTS analisis_marketing;
          
          CREATE TABLE IF NOT EXISTS analisis_marketing.fastgem (
            id SERIAL PRIMARY KEY,
            customer VARCHAR(255),
            biz_name VARCHAR(255),
            phone_1 VARCHAR(50),
            producto VARCHAR(255),
            campana_cruda VARCHAR(255),
            cantidad_cruda VARCHAR(100),
            cliente_id VARCHAR(100) UNIQUE,
            extra_data JSONB
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.google_ads (
            id SERIAL PRIMARY KEY,
            fecha DATE,
            campana_ad VARCHAR(255),
            impresiones INTEGER,
            clics INTEGER,
            costo NUMERIC(10, 2),
            extra_data JSONB
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.leads (
            id SERIAL PRIMARY KEY,
            first_name VARCHAR(255),
            last_name VARCHAR(255),
            mobile_phone VARCHAR(50),
            email VARCHAR(255),
            status VARCHAR(100),
            campaign VARCHAR(255),
            rep VARCHAR(100),
            created_date TIMESTAMP,
            extra_data JSONB
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.ring_central (
            id SERIAL PRIMARY KEY,
            tipo VARCHAR(100),
            direccion VARCHAR(100),
            desde_numero VARCHAR(50),
            para_numero VARCHAR(50),
            extension VARCHAR(50),
            reenviado_a VARCHAR(50),
            nombre VARCHAR(255),
            res_por VARCHAR(255),
            grabacion TEXT,
            fecha DATE,
            hora TIME WITHOUT TIME ZONE,
            accion VARCHAR(100),
            resultado VARCHAR(100),
            duracion_texto VARCHAR(50),
            campana_cruda VARCHAR(255),
            extra_data JSONB
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.usuarios_hub_allitech (
            id SERIAL PRIMARY KEY,
            ring_central_rep VARCHAR(255),
            fastgem_rep VARCHAR(255),
            lead_rep VARCHAR(255),
            extra_data JSONB
          );
        `);
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN IF NOT EXISTS fecha DATE;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN IF NOT EXISTS cuenta VARCHAR(255);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN IF NOT EXISTS campana VARCHAR(255);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN IF NOT EXISTS estado VARCHAR(100);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN IF NOT EXISTS revenue NUMERIC(12, 2) DEFAULT 0;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.google_ads ADD COLUMN IF NOT EXISTS hora INTEGER DEFAULT 0;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.google_ads ADD COLUMN IF NOT EXISTS cuenta VARCHAR(255);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.google_ads ADD COLUMN IF NOT EXISTS campana VARCHAR(255);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.google_ads ADD COLUMN IF NOT EXISTS conversiones INTEGER DEFAULT 0;"); } catch(e){}
        try { await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_gads_camp_fecha_hora ON analisis_marketing.google_ads (campana, fecha, hora);"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD COLUMN extra_data JSONB;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.google_ads ADD COLUMN extra_data JSONB;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.leads ADD COLUMN extra_data JSONB;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.ring_central ADD COLUMN extra_data JSONB;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.usuarios_hub_allitech ADD COLUMN extra_data JSONB;"); } catch(e){}
        try { await pool.query("ALTER TABLE analisis_marketing.fastgem ADD CONSTRAINT fastgem_cliente_id_key UNIQUE (cliente_id);"); } catch(e){}

        await pool.query(`
          CREATE TABLE IF NOT EXISTS analisis_marketing.meta_ads (
            id SERIAL PRIMARY KEY,
            fecha DATE NOT NULL,
            campaign VARCHAR(255) NOT NULL,
            ad_name VARCHAR(255) DEFAULT '',
            tipo_resultado VARCHAR(100) DEFAULT '',
            impresiones INTEGER DEFAULT 0,
            clics INTEGER DEFAULT 0,
            resultados INTEGER DEFAULT 0,
            costo NUMERIC(10, 2) DEFAULT 0,
            reporte_desde DATE,
            reporte_hasta DATE,
            extra_data JSONB DEFAULT '{}'::jsonb,
            source_file TEXT,
            UNIQUE (fecha, campaign, ad_name, tipo_resultado)
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.leads_fastgem (
            id SERIAL PRIMARY KEY,
            first_name VARCHAR(255),
            last_name VARCHAR(255),
            mobile_phone VARCHAR(50),
            email VARCHAR(255),
            status VARCHAR(100),
            campaign VARCHAR(255),
            rep VARCHAR(100),
            created_date TIMESTAMP,
            extra_data JSONB DEFAULT '{}'::jsonb
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_cuentas (
            id SERIAL PRIMARY KEY,
            nombre VARCHAR(255) UNIQUE NOT NULL,
            logo_url TEXT,
            team_a_cargo VARCHAR(100) DEFAULT 'Otro',
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_mapeo_cuentas (
            id SERIAL PRIMARY KEY,
            cuenta VARCHAR(255) NOT NULL,
            campana VARCHAR(255) DEFAULT '',
            alias_fastgem JSONB DEFAULT '[]'::jsonb,
            alias_ring_central JSONB DEFAULT '[]'::jsonb,
            alias_google_ads JSONB DEFAULT '[]'::jsonb,
            alias_meta JSONB DEFAULT '[]'::jsonb,
            marketing_cali BOOLEAN DEFAULT FALSE,
            logo_url TEXT,
            dirigido_a VARCHAR(255),
            team_a_cargo VARCHAR(100),
            numero_campana VARCHAR(100),
            plataforma VARCHAR(100),
            sitio_web TEXT,
            imagen_anuncio TEXT
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_alias_vigencia (
            id SERIAL PRIMARY KEY,
            mapeo_id INTEGER NOT NULL REFERENCES analisis_marketing.etl_mapeo_cuentas(id) ON DELETE CASCADE,
            fuente VARCHAR(30) NOT NULL,
            alias TEXT NOT NULL,
            desde DATE,
            hasta DATE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_anuncios (
            id SERIAL PRIMARY KEY,
            mapeo_id INTEGER REFERENCES analisis_marketing.etl_mapeo_cuentas(id) ON DELETE SET NULL,
            plataforma VARCHAR(100),
            nombre_anuncio TEXT,
            sitio_web TEXT,
            imagen_anuncio TEXT,
            descripcion TEXT,
            numero_anuncio VARCHAR(100),
            nombre_cola VARCHAR(200),
            desde DATE,
            hasta DATE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_catalogo_opciones (
            tipo VARCHAR(50) NOT NULL,
            valor TEXT NOT NULL,
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (tipo, valor)
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_historial_cargas (
            id SERIAL PRIMARY KEY,
            platform VARCHAR(40) NOT NULL,
            filename TEXT,
            total_rows INTEGER DEFAULT 0,
            processed_rows INTEGER DEFAULT 0,
            new_rows INTEGER DEFAULT 0,
            updated_rows INTEGER DEFAULT 0,
            date_min DATE,
            date_max DATE,
            affected_dates TEXT[],
            inserted_keys TEXT[],
            previous_rows JSONB DEFAULT '[]'::jsonb,
            uploaded_by TEXT,
            undone_by TEXT,
            undone BOOLEAN DEFAULT FALSE,
            undone_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_proveedores_paquetes (
            id SERIAL PRIMARY KEY,
            proveedor VARCHAR(255) NOT NULL,
            paquete VARCHAR(255) NOT NULL UNIQUE,
            cant_productos INTEGER NOT NULL DEFAULT 1,
            puntos_base NUMERIC NOT NULL DEFAULT 0,
            puntos_asesor_integral NUMERIC NOT NULL DEFAULT 0,
            categoria_servicio VARCHAR(50) NOT NULL CHECK (categoria_servicio IN ('WIRELESS', 'INTERNET', 'VIDEO', 'OTRO')),
            creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.etl_configuracion_global (
            id SERIAL PRIMARY KEY,
            valor_punto NUMERIC NOT NULL DEFAULT 7300,
            meta_wireless INTEGER NOT NULL DEFAULT 0,
            meta_internet INTEGER NOT NULL DEFAULT 0,
            meta_video INTEGER NOT NULL DEFAULT 0,
            meta_otro INTEGER NOT NULL DEFAULT 0,
            meta_bono_1 INTEGER DEFAULT 0,
            valor_bono_1 NUMERIC DEFAULT 0,
            meta_bono_2 INTEGER DEFAULT 0,
            valor_bono_2 NUMERIC DEFAULT 0,
            actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `);
        
        console.log('[DB] Esquema analisis_marketing y tablas de ETL inicializadas.');
      } catch (e) {
        console.error('[DB ERROR] Creando esquema analisis_marketing:', e.message);
      }

      
      // Normalización de roles en permisos
      try {
        await pool.query("UPDATE usuario_permisos_sistemas SET rol_sistema = 'administrador' WHERE LOWER(TRIM(rol_sistema)) IN ('admin', 'administrador')");
      } catch (e) {
        console.error('[DB FIXES ERROR]', e.message);
      }

      
      // ETL PERMISSION MIGRATION
      try {
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_carga_leads BOOLEAN DEFAULT false;");
        console.log('[DB MIGRATION] Columna permiso_carga_leads añadida.');
      } catch (e) {
        console.error('[DB MIGRATION ERROR]', e.message);
      }

      // ===== Trazabilidad histórica de grupo y prioridad (v1.22.0) =====
      //
      // Problema: lead_rep y prioridad_cola son mutables en usuarios. Si una
      // persona cambia de grupo, todos sus logs y comentarios anteriores
      // quedan atribuidos al grupo NUEVO cuando se agrupa por u.lead_rep. Esto
      // falsea los reportes históricos ("ventas de G1 el mes pasado").
      //
      // Solución en dos capas:
      //
      //   Fase A — snapshot en el log. Cada fila de activity_log y
      //   lead_comments guarda el lead_rep y la prioridad del usuario en el
      //   momento del evento. Se rellena con un trigger antes de cada INSERT,
      //   así ninguno de los 13 call-sites necesita cambiar.
      //
      //   Fase B — tabla usuario_grupo_historia con intervalos [desde, hasta).
      //   Permite reconstruir el estado en cualquier fecha: tamaño del equipo,
      //   promedios con denominadores correctos, series temporales.
      try {
        // Fase A - columnas de snapshot
        await pool.query("ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS lead_rep_al_momento VARCHAR(100);");
        await pool.query("ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS prioridad_al_momento VARCHAR(20);");
        await pool.query("ALTER TABLE lead_comments ADD COLUMN IF NOT EXISTS lead_rep_al_momento VARCHAR(100);");
        await pool.query("ALTER TABLE lead_comments ADD COLUMN IF NOT EXISTS prioridad_al_momento VARCHAR(20);");

        // Función + triggers: antes de cada INSERT, copia del usuario actual.
        // Idempotente: WHEN (NEW.lead_rep_al_momento IS NULL) evita sobreescribir
        // si el call-site lo manda explícito (p. ej. un backfill o un restore).
        await pool.query(`
          CREATE OR REPLACE FUNCTION snapshot_user_grupo() RETURNS trigger AS $$
          BEGIN
            IF NEW.user_id IS NOT NULL THEN
              SELECT u.lead_rep, u.prioridad_cola
                INTO NEW.lead_rep_al_momento, NEW.prioridad_al_momento
              FROM usuarios u WHERE u.id = NEW.user_id;
            END IF;
            RETURN NEW;
          END;
          $$ LANGUAGE plpgsql;
        `);
        await pool.query("DROP TRIGGER IF EXISTS activity_log_snapshot_user ON activity_log;");
        await pool.query(`
          CREATE TRIGGER activity_log_snapshot_user
          BEFORE INSERT ON activity_log
          FOR EACH ROW
          WHEN (NEW.lead_rep_al_momento IS NULL)
          EXECUTE FUNCTION snapshot_user_grupo();
        `);
        await pool.query("DROP TRIGGER IF EXISTS lead_comments_snapshot_user ON lead_comments;");
        await pool.query(`
          CREATE TRIGGER lead_comments_snapshot_user
          BEFORE INSERT ON lead_comments
          FOR EACH ROW
          WHEN (NEW.lead_rep_al_momento IS NULL)
          EXECUTE FUNCTION snapshot_user_grupo();
        `);

        // Backfill único: los eventos ya existentes toman el valor ACTUAL del
        // usuario. Es correcto porque nadie ha cambiado de grupo hasta hoy.
        // El WHERE IS NULL lo hace idempotente: si se arranca varias veces, no
        // reescribe lo que ya tiene valor (importante tras cambios reales).
        const bfLog = await pool.query(`
          UPDATE activity_log a
          SET lead_rep_al_momento = u.lead_rep,
              prioridad_al_momento = u.prioridad_cola
          FROM usuarios u
          WHERE a.user_id = u.id
            AND a.lead_rep_al_momento IS NULL
        `);
        const bfCom = await pool.query(`
          UPDATE lead_comments c
          SET lead_rep_al_momento = u.lead_rep,
              prioridad_al_momento = u.prioridad_cola
          FROM usuarios u
          WHERE c.user_id = u.id
            AND c.lead_rep_al_momento IS NULL
        `);
        if (bfLog.rowCount > 0 || bfCom.rowCount > 0) {
          console.log(`[DB MIGRATION] Snapshot inicial: ${bfLog.rowCount} activity_log + ${bfCom.rowCount} lead_comments rellenados con el grupo actual del usuario.`);
        }
        console.log('[DB MIGRATION] Triggers de snapshot (grupo/prioridad) instalados en activity_log y lead_comments.');
      } catch (e) {
        console.error('[DB MIGRATION snapshot]', e.message);
      }

      // ===== Fase D v1.23.0 — alias de asesor para FASTGEM y RingCentral =====
      //
      // El cruce entre los CSVs externos y usuarios se hacía por string match
      // directo (usuarios.fastgem_user = extra_data->>'Lead Rep'). Si el admin
      // corregía un typo o el nombre cambiaba en la fuente externa, las ventas
      // y llamadas registradas con el string viejo quedaban huérfanas.
      //
      // Se añade un diccionario N-a-1: un usuario puede tener varios alias por
      // fuente. El cruce pasa a hacerse contra la tabla de alias. Al cambiar
      // fastgem_user o ringcentral_user en el PUT, el valor queda guardado
      // como alias y nunca se borra: lo escrito en los CSVs históricos sigue
      // cruzando. Mismo patrón que etl_mapeo_cuentas para campañas.
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS etl_asesor_alias (
            id SERIAL PRIMARY KEY,
            usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
            alias VARCHAR(200) NOT NULL,
            fuente VARCHAR(20) NOT NULL,
            desde TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_asesor_alias_fuente ON etl_asesor_alias (alias, fuente);");
        await pool.query("CREATE INDEX IF NOT EXISTS idx_asesor_alias_usuario ON etl_asesor_alias (usuario_id);");
        await pool.query("ALTER TABLE etl_asesor_alias ADD COLUMN IF NOT EXISTS desde DATE;");
        await pool.query("ALTER TABLE etl_asesor_alias ADD COLUMN IF NOT EXISTS hasta DATE;");

        // Backfill único: una fila por cada valor actual de fastgem_user y
        // ringcentral_user. ON CONFLICT para que repeticiones al reiniciar
        // no fallen. usuario_id puede ser NULL en el futuro (alias huérfanos
        // detectados por el ETL pendientes de asignar).
        const bfFg = await pool.query(`
          INSERT INTO etl_asesor_alias (usuario_id, alias, fuente)
          SELECT u.id, u.fastgem_user, 'fastgem'
          FROM usuarios u
          WHERE u.fastgem_user IS NOT NULL AND TRIM(u.fastgem_user) <> ''
          ON CONFLICT (alias, fuente) DO NOTHING
        `);
        const bfRc = await pool.query(`
          INSERT INTO etl_asesor_alias (usuario_id, alias, fuente)
          SELECT u.id, u.ringcentral_user, 'ringcentral'
          FROM usuarios u
          WHERE u.ringcentral_user IS NOT NULL AND TRIM(u.ringcentral_user) <> ''
          ON CONFLICT (alias, fuente) DO NOTHING
        `);
        if (bfFg.rowCount > 0 || bfRc.rowCount > 0) {
          console.log(`[DB MIGRATION] etl_asesor_alias inicializada con ${bfFg.rowCount} alias de FASTGEM y ${bfRc.rowCount} de RingCentral.`);
        }
      } catch (e) {
        console.error('[DB MIGRATION etl_asesor_alias]', e.message);
      }

      // Vistas de cruce (Fase D4): punto de entrada limpio para el Dashboard.
      // Al tenerlas como vistas, cuando el ETL quiera atribuir ventas o
      // llamadas a un usuario del HUB, basta con JOIN contra ellas; no hay
      // Fase D v1.23.0 + v1.29.10 — Vistas de ventas y llamadas con el usuario
      // resuelto vía etl_asesor_alias. Al cruzar Fastgem por Rep (asesor) y
      // RingCentral por To Name (extensión/nombre), el cruce alcanza >87% sin
      // que repetir la lógica del alias en cada consulta.
      try {
        await pool.query(`
          CREATE OR REPLACE VIEW analisis_marketing.vw_fastgem_asesor AS
          SELECT
            f.*,
            TRIM(f.extra_data->>'Lead Rep') AS lead_rep_csv,
            TRIM(f.extra_data->>'Rep') AS rep_csv,
            a.usuario_id,
            u.nombre AS usuario_nombre,
            u.lead_rep AS usuario_lead_rep_actual,
            u.prioridad_cola AS usuario_prioridad_actual
          FROM analisis_marketing.fastgem f
          LEFT JOIN etl_asesor_alias a
            ON a.alias = COALESCE(NULLIF(TRIM(f.extra_data->>'Rep'), ''), TRIM(f.extra_data->>'Lead Rep'))
            AND a.fuente = 'fastgem'
          LEFT JOIN usuarios u ON u.id = a.usuario_id;
        `);
        await pool.query(`
          CREATE OR REPLACE VIEW analisis_marketing.vw_ring_central_asesor AS
          SELECT
            r.*,
            TRIM(r.extra_data->>'Rep') AS rep_csv,
            TRIM(r.extra_data->>'To Name') AS to_name_csv,
            a.usuario_id,
            u.nombre AS usuario_nombre,
            u.lead_rep AS usuario_lead_rep_actual,
            u.prioridad_cola AS usuario_prioridad_actual
          FROM analisis_marketing.ring_central r
          LEFT JOIN etl_asesor_alias a
            ON a.alias = COALESCE(NULLIF(TRIM(r.extra_data->>'To Name'), ''), TRIM(r.extra_data->>'Rep'))
            AND a.fuente = 'ringcentral'
          LEFT JOIN usuarios u ON u.id = a.usuario_id;
        `);
        console.log('[DB MIGRATION] Vistas vw_fastgem_asesor y vw_ring_central_asesor instaladas.');
      } catch (e) {
        console.error('[DB MIGRATION vw_asesor]', e.message);
      }

      try {
        // Fase B - tabla de pertenencia por intervalo
        await pool.query(`
          CREATE TABLE IF NOT EXISTS usuario_grupo_historia (
            id SERIAL PRIMARY KEY,
            usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            lead_rep VARCHAR(100),
            prioridad_cola VARCHAR(20),
            desde TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            hasta TIMESTAMP
          );
        `);
        await pool.query("CREATE INDEX IF NOT EXISTS idx_ugh_usuario_fecha ON usuario_grupo_historia (usuario_id, desde, hasta);");
        await pool.query("CREATE INDEX IF NOT EXISTS idx_ugh_lead_rep ON usuario_grupo_historia (lead_rep);");
        // v1.41.42: rol también cambia (asesor → team_leader → administrador).
        // Se guarda aquí mismo para que un reporte "histórico" muestre rol + grupo
        // al momento de cada lead, y no se necesite otra tabla paralela.
        try { await pool.query("ALTER TABLE usuario_grupo_historia ADD COLUMN IF NOT EXISTS rol VARCHAR(30);"); } catch (e) {}

        // Backfill único: una fila abierta por cada usuario, con el valor
        // actual. La precisión temporal arranca aquí (sin esta tabla, no se
        // puede reconstruir el histórico anterior al despliegue).
        const bfHist = await pool.query(`
          INSERT INTO usuario_grupo_historia (usuario_id, lead_rep, prioridad_cola, desde, hasta)
          SELECT u.id, u.lead_rep, u.prioridad_cola, NOW(), NULL
          FROM usuarios u
          WHERE NOT EXISTS (
            SELECT 1 FROM usuario_grupo_historia h
            WHERE h.usuario_id = u.id AND h.hasta IS NULL
          )
        `);
        if (bfHist.rowCount > 0) {
          console.log(`[DB MIGRATION] usuario_grupo_historia inicializada con ${bfHist.rowCount} fila(s) abierta(s).`);
        }
      } catch (e) {
        console.error('[DB MIGRATION usuario_grupo_historia]', e.message);
      }

      // ===== v1.41.77 — Columna "cargo" en usuarios =====
      // El spec de Usuarios y Accesos pide cargo distinto de area. Hasta ahora
      // se usaba area como mezcla de ambos; a partir de aquí se separan.
      try {
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cargo VARCHAR(100);");
      } catch (e) {
        console.error('[DB MIGRATION usuarios.cargo]', e.message);
      }

      // ===== v1.41.88 — Catálogos de Área y Ubicación =====
      // Permite crear un valor nuevo sin tener que asignarlo a un usuario primero,
      // tal como Grupo (lead_rep) que siempre fue libre de crear.
      try {
        await pool.query(`CREATE TABLE IF NOT EXISTS app_area (
          id SERIAL PRIMARY KEY,
          valor VARCHAR(100) UNIQUE NOT NULL,
          activo BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT NOW()
        );`);
        await pool.query(`CREATE TABLE IF NOT EXISTS app_ubicacion (
          id SERIAL PRIMARY KEY,
          valor VARCHAR(100) UNIQUE NOT NULL,
          activo BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT NOW()
        );`);
        // Seed desde los valores ya existentes en usuarios
        await pool.query(`INSERT INTO app_area (valor)
          SELECT DISTINCT TRIM(area) FROM usuarios WHERE area IS NOT NULL AND TRIM(area) <> ''
          ON CONFLICT (valor) DO NOTHING`);
        await pool.query(`INSERT INTO app_ubicacion (valor)
          SELECT DISTINCT TRIM(ubicacion) FROM usuarios WHERE ubicacion IS NOT NULL AND TRIM(ubicacion) <> ''
          ON CONFLICT (valor) DO NOTHING`);
      } catch (e) {
        console.error('[DB MIGRATION catalogos]', e.message);
      }

      // ===== v1.41.78 — Sub-config por permiso (cuentas/campañas permitidas) =====
      // subconfig jsonb null = "todas permitidas (incluyendo nuevas)", el default
      // natural del spec. Un objeto { cuentas: ["X","Y"], campanas: ["Z"] }
      // significa "solo estas" (y entonces el rol queda personalizado).
      try {
        await pool.query("ALTER TABLE role_menu_perm ADD COLUMN IF NOT EXISTS subconfig jsonb;");
        await pool.query("ALTER TABLE usuario_overrides ADD COLUMN IF NOT EXISTS subconfig jsonb;");
      } catch (e) {
        console.error('[DB MIGRATION subconfig]', e.message);
      }

      // ===== v1.41.72 — Modelo unificado de permisos (menú × rol × usuario) =====
      // Reemplaza gradualmente los booleanos sueltos en usuarios y usuario_permisos_sistemas.
      // El código viejo sigue leyendo de los campos legacy hasta Commit 7 para no romper nada.
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS app_menu (
            slug VARCHAR(60) PRIMARY KEY,
            label VARCHAR(80) NOT NULL,
            parent_slug VARCHAR(60) REFERENCES app_menu(slug) ON DELETE SET NULL,
            orden INT NOT NULL DEFAULT 0,
            activo BOOLEAN NOT NULL DEFAULT TRUE,
            has_subconfig VARCHAR(40)
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS role_template (
            slug VARCHAR(40) PRIMARY KEY,
            label VARCHAR(80) NOT NULL,
            descripcion TEXT,
            is_system BOOLEAN NOT NULL DEFAULT FALSE,
            orden INT NOT NULL DEFAULT 0
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS role_menu_perm (
            role_slug VARCHAR(40) REFERENCES role_template(slug) ON DELETE CASCADE,
            menu_slug VARCHAR(60) REFERENCES app_menu(slug) ON DELETE CASCADE,
            allowed BOOLEAN NOT NULL DEFAULT FALSE,
            PRIMARY KEY (role_slug, menu_slug)
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS usuario_overrides (
            usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
            menu_slug VARCHAR(60) REFERENCES app_menu(slug) ON DELETE CASCADE,
            allowed BOOLEAN NOT NULL,
            PRIMARY KEY (usuario_id, menu_slug)
          );
        `);

        // Seed de los 4 roles (admin=1, supervisor=2, team_leader=3, asesor=4)
        const roles = [
          { slug: 'administrador', label: 'Administrador', orden: 1, is_system: true,
            descripcion: 'Acceso total al hub, incluida la gestión de usuarios y permisos.' },
          { slug: 'supervisor', label: 'Supervisor', orden: 2, is_system: true,
            descripcion: 'Rol vacío por defecto. Añadir permisos según necesidad.' },
          { slug: 'team_leader', label: 'Team Leader', orden: 3, is_system: true,
            descripcion: 'Dashboard operativo y gestión del grupo a cargo.' },
          { slug: 'asesor', label: 'Asesor', orden: 4, is_system: true,
            descripcion: 'Accede a su cola de leads y panel de llamadas.' }
        ];
        for (const r of roles) {
          await pool.query(
            `INSERT INTO role_template (slug, label, descripcion, is_system, orden)
             VALUES ($1,$2,$3,$4,$5) ON CONFLICT (slug) DO NOTHING`,
            [r.slug, r.label, r.descripcion, r.is_system, r.orden]
          );
        }

        // Seed del árbol de menús (padres primero, luego hijos)
        const menus = [
          // Dashboard
          ['dashboard',           'Dashboard',                 null,            10, null],
          ['dash_leads',          'Dashboard Leads',           'dashboard',     11, null],
          ['dash_main',           'Dashboard (visualización)', 'dashboard',     12, null],
          ['dash_marketing',      'Marketing',                 'dash_main',     13, null],
          ['dash_team_sales',     'Team Sales',                'dash_main',     14, null],
          ['dash_metas',          'Metas',                     'dash_main',     15, null],
          ['dash_fastgem',        'Fastgem',                   'dash_main',     16, null],
          ['dash_fastgem_leads',  'Fastgem Leads',             'dash_main',     17, null],
          ['dash_meta_leads',     'Meta Leads',                'dash_main',     18, null],
          ['dash_ring_central',   'Ring Central',              'dash_main',     19, null],
          ['dash_email',          'Email marketing',           'dash_main',     20, null],
          // Cruce de Datos (con sub-flag "elegible")
          ['cruce',               'Cruce de Datos',            null,            30, null],
          ['cruce_elegible',      'Elegible en el cruce',      'cruce',         31, null],
          ['cruce_usuarios',      'Usuarios',                  'cruce',         32, null],
          ['cruce_cuentas',       'Cuentas y campañas',        'cruce',         33, null],
          ['cruce_proveedores',   'Proveedores y paquetes',    'cruce',         34, null],
          ['cruce_metas',         'Metas y puntos',            'cruce',         35, null],
          // Gestión CRM
          ['crm',                 'Gestión CRM',               null,            40, null],
          ['crm_leads_meta',      'Leads Meta',                'crm',           41, 'cuentas_campanas'],
          ['crm_usuarios',        'Usuarios y Accesos',        'crm',           42, null],
          ['crm_solicitudes',     'Solicitudes marketing',     'crm',           43, null],
          ['crm_etl',             'Carga de datos (ETL)',      'crm',           44, null],
          ['crm_media',           'Biblioteca medios',         'crm',           45, null],
          ['crm_tickets',         'Tickets',                   'crm',           46, null],
          // Herramientas
          ['tools',               'Herramientas',              null,            50, null],
          ['tools_preview_user',  'Preview user',              'tools',         51, null],
          // Acceso asesor
          ['acceso_asesor',       'Acceso asesor',             null,            60, null],
          ['asesor_panel',        'Mi panel de llamadas',      'acceso_asesor', 61, null]
        ];
        for (const [slug, label, parent, orden, sub] of menus) {
          await pool.query(
            `INSERT INTO app_menu (slug, label, parent_slug, orden, has_subconfig)
             VALUES ($1,$2,$3,$4,$5) ON CONFLICT (slug) DO NOTHING`,
            [slug, label, parent, orden, sub]
          );
        }
        // Plantilla por defecto por rol (si falta dash_leads para administrador)
        const { rows: hasRmp } = await pool.query(
          "SELECT 1 FROM role_menu_perm WHERE role_slug = 'administrador' AND menu_slug = 'dash_leads' LIMIT 1"
        );
        if (hasRmp.length === 0) {
          const allMenus = menus.map(m => m[0]);
          const allowFor = {
            administrador: allMenus,
            supervisor: [], // plantilla vacía — el usuario completa según necesidad
            team_leader: [
              'dashboard','dash_leads','dash_main','dash_marketing','dash_team_sales','dash_metas',
              'dash_fastgem','dash_fastgem_leads','dash_meta_leads','dash_ring_central','dash_email',
              'cruce','cruce_elegible','cruce_usuarios','cruce_cuentas','cruce_metas',
              'crm','crm_leads_meta','crm_solicitudes',
              'acceso_asesor','asesor_panel'
            ],
            asesor: ['acceso_asesor','asesor_panel']
          };
          for (const [role, slugs] of Object.entries(allowFor)) {
            const allowed = new Set(slugs);
            for (const menu of allMenus) {
              await pool.query(
                `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed)
                 VALUES ($1,$2,$3) ON CONFLICT (role_slug, menu_slug) DO NOTHING`,
                [role, menu, allowed.has(menu)]
              );
            }
          }
          console.log('[DB MIGRATION] role_menu_perm sembrada con plantillas base para 4 roles.');
        }

        await pool.query(
          `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed)
           VALUES ('administrador', 'crm_media', TRUE)
           ON CONFLICT (role_slug, menu_slug) DO NOTHING`
        ).catch(() => {});
        // Tickets (bandeja de Reportar problema y de Lip): por defecto, solo administradores.
        await pool.query(
          `INSERT INTO role_menu_perm (role_slug, menu_slug, allowed)
           VALUES ('administrador', 'crm_tickets', TRUE)
           ON CONFLICT (role_slug, menu_slug) DO NOTHING`
        ).catch(() => {});
        try {
          await require('./routes/tickets').asegurarTabla(pool.query.bind(pool));
        } catch (e) {
          console.error('[DB MIGRATION tickets]', e.message);
        }

        // Migración de permisos legacy → usuario_overrides. Opción A: fiel al
        // estado actual. Para cada usuario, comparo su permiso efectivo hoy
        // contra la plantilla de su rol; si no coincide, abro un override.
        // Se corre una sola vez: deja un marcador para no repetirse.
        const { rows: markerRows } = await pool.query(
          `SELECT 1 FROM app_menu WHERE slug = '__migrated_legacy__'`
        );
        if (markerRows.length === 0) {
          const legacyMap = [
            // Permiso en usuarios.* → slug de menú equivalente
            ['permiso_analisis_leads', 'dash_leads'],
            ['permiso_todos_los_leads', 'crm_leads_meta'],
            ['permiso_usuarios', 'crm_usuarios'],
            ['permiso_vista_asesor', 'asesor_panel'],
            ['permiso_carga_leads', 'crm_etl']
          ];
          // Cargar plantillas efectivas en memoria
          const { rows: tmplRows } = await pool.query(
            'SELECT role_slug, menu_slug, allowed FROM role_menu_perm'
          );
          const tmpl = {};
          tmplRows.forEach(r => { (tmpl[r.role_slug] = tmpl[r.role_slug] || {})[r.menu_slug] = r.allowed; });

          // Traer todos los usuarios no archivados con sus permisos legacy y su rol efectivo
          const { rows: userRows } = await pool.query(`
            SELECT u.id, u.rol_global,
                   u.permiso_analisis_leads, u.permiso_todos_los_leads,
                   u.permiso_usuarios, u.permiso_vista_asesor, u.permiso_carga_leads,
                   p.rol_sistema AS crm_role
              FROM usuarios u
              LEFT JOIN usuario_permisos_sistemas p
                     ON p.usuario_id = u.id AND p.sistema_slug = 'gestion_leads'
                    AND COALESCE(p.activo, TRUE)
             WHERE COALESCE(u.archivado, FALSE) = FALSE
          `);
          let overridesWritten = 0;
          for (const u of userRows) {
            const role = u.rol_global === 'admin' ? 'administrador'
                      : (u.crm_role === 'team_leader' ? 'team_leader'
                      : (u.crm_role === 'asesor' || u.crm_role === null ? 'asesor'
                      : 'administrador'));
            const effective = {};
            for (const [col, slug] of legacyMap) {
              effective[slug] = !!u[col];
            }
            // Comparar con plantilla; abrir override donde difiera.
            for (const [slug, allowed] of Object.entries(effective)) {
              const base = (tmpl[role] || {})[slug];
              if (base === undefined) continue;
              if (!!base !== !!allowed) {
                await pool.query(
                  `INSERT INTO usuario_overrides (usuario_id, menu_slug, allowed)
                   VALUES ($1,$2,$3) ON CONFLICT (usuario_id, menu_slug) DO NOTHING`,
                  [u.id, slug, allowed]
                );
                overridesWritten++;
              }
            }
          }
          // Marcador para no repetir
          await pool.query(
            `INSERT INTO app_menu (slug, label, orden, activo) VALUES ($1,$2,$3,$4) ON CONFLICT (slug) DO NOTHING`,
            ['__migrated_legacy__', 'Marker: legacy migrado', 9999, false]
          );
          console.log(`[DB MIGRATION] Migración legacy → overrides completada. ${overridesWritten} overrides escritos para ${userRows.length} usuario(s).`);
        }

        // Lip: sus permisos son la sección "Lip" de esta matriz (va después de las plantillas
        // por defecto, para no impedir que se siembren en una base nueva; filas y valores de fábrica en lip/permisos-hub.js).
        try {
          await require('./lip/permisos-hub').sembrarMenus(pool.query.bind(pool));
        } catch (e) {
          console.error('[DB MIGRATION lip menús]', e.message);
        }
      } catch (e) {
        console.error('[DB MIGRATION permisos_unificados]', e.message);
      }

      // ===== v1.24.0 — Seed inicial del diccionario ETL (solo si la tabla está vacía) =====
      // Nota: anteriormente corría en cada arranque y re-creaba las filas
      // META HERI WL / META ROYI / META TAEKNO WL aunque el usuario las borrara.
      try {
        const { rowCount: existingMapeoCount } = await pool.query(
          "SELECT 1 FROM analisis_marketing.etl_mapeo_cuentas LIMIT 1"
        );
        if (existingMapeoCount === 0) {
          // 1) Seed META TAEKNO WL + alias TMM concreto
          const tmmAlias = 'TMM_ campaña mobil _20261005';
          await pool.query(
            `INSERT INTO analisis_marketing.etl_mapeo_cuentas (cuenta, campana, alias_fastgem, alias_ring_central, alias_google_ads, marketing_cali)
             VALUES ('META TAEKNO WL', 'TMM Mobil', '[]'::jsonb, '[]'::jsonb, $1::jsonb, FALSE)`,
            [JSON.stringify([tmmAlias])]
          );

          // 2) Backfill inicial con los campaigns distintos ya en leads, via fallback
          const { fallbackHardcoded } = require('./cuenta_lookup');
          const campaigns = await pool.query(
            "SELECT DISTINCT TRIM(campaign) AS campaign FROM leads WHERE campaign IS NOT NULL AND TRIM(campaign) <> ''"
          );
          let bfAdded = 0;
          for (const row of campaigns.rows) {
            const camp = row.campaign;
            const cuenta = fallbackHardcoded(camp);
            if (!cuenta) continue;
            const existeFila = await pool.query(
              "SELECT id, alias_google_ads FROM analisis_marketing.etl_mapeo_cuentas WHERE UPPER(TRIM(cuenta)) = UPPER(TRIM($1)) LIMIT 1",
              [cuenta]
            );
            const aliasArr = JSON.stringify([camp]);
            if (existeFila.rowCount === 0) {
              await pool.query(
                `INSERT INTO analisis_marketing.etl_mapeo_cuentas (cuenta, campana, alias_fastgem, alias_ring_central, alias_google_ads, marketing_cali)
                 VALUES ($1, '', '[]'::jsonb, '[]'::jsonb, $2::jsonb, FALSE)`,
                [cuenta, aliasArr]
              );
              bfAdded++;
            } else {
              const upd = await pool.query(
                `UPDATE analisis_marketing.etl_mapeo_cuentas
                 SET alias_google_ads = CASE
                       WHEN alias_google_ads IS NULL THEN $2::jsonb
                       WHEN alias_google_ads @> $2::jsonb THEN alias_google_ads
                       ELSE alias_google_ads || $2::jsonb
                     END
                 WHERE id = $1
                   AND NOT COALESCE(alias_google_ads @> $2::jsonb, FALSE)`,
                [existeFila.rows[0].id, aliasArr]
              );
              if (upd.rowCount > 0) bfAdded++;
            }
          }
          if (bfAdded > 0) {
            console.log(`[DB MIGRATION] etl_mapeo_cuentas: ${bfAdded} alias(es) añadidos por backfill inicial.`);
          }
        }
      } catch (e) {
        console.error('[DB MIGRATION etl_mapeo_cuentas seed]', e.message);
      }

      // ===== Reglas de asignación por cuenta/campaña Meta (usuario y grupo) =====
      // Permite restringir qué cuentas y/o campañas de leads Meta puede recibir
      // un grupo (grupo_reglas_leads) o un usuario individual (cuentas_asignadas,
      // campanas_asignadas). Un arreglo vacío significa "sin restricción propia".
      try {
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cuentas_asignadas JSONB DEFAULT '[]'::jsonb;");
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS campanas_asignadas JSONB DEFAULT '[]'::jsonb;");
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mkt_dashboard_secciones JSONB DEFAULT '[\"marketing\",\"teamSales\",\"metas\",\"fastgem\",\"fastgemLeads\",\"leadsMeta\",\"ringCentral\",\"email\"]'::jsonb;");
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mkt_dashboard_filtros JSONB DEFAULT '{}'::jsonb;");
        await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_thumb_url TEXT;");
        await pool.query(`
          CREATE TABLE IF NOT EXISTS grupo_reglas_leads (
            id SERIAL PRIMARY KEY,
            lead_rep VARCHAR(150) UNIQUE NOT NULL,
            cuentas_permitidas JSONB NOT NULL DEFAULT '[]'::jsonb,
            campanas_permitidas JSONB NOT NULL DEFAULT '[]'::jsonb,
            activo BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await pool.query("ALTER TABLE grupo_reglas_leads ADD COLUMN IF NOT EXISTS max_intentos INT DEFAULT 4;");
        await pool.query(`
          INSERT INTO grupo_reglas_leads (lead_rep, cuentas_permitidas, campanas_permitidas, activo)
          VALUES ('ADRIANA FLOREZ (GRUPO A-B)', '["META ROYI"]'::jsonb, '[]'::jsonb, TRUE)
          ON CONFLICT (lead_rep) DO NOTHING;
        `);
      } catch (e) {
        console.error('[DB MIGRATION grupo_reglas_leads]', e.message);
      }

      // ===== v1.30.0 — Tablas Brevo Email Analytics & Webhook Events =====
      try {
        await pool.query(`
          CREATE SCHEMA IF NOT EXISTS analisis_marketing;

          CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_campaigns (
            campaign_id BIGINT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            subject VARCHAR(500),
            status VARCHAR(50),
            type VARCHAR(50),
            sender_name VARCHAR(255),
            sender_email VARCHAR(255),
            sent_date TIMESTAMP,
            scheduled_at TIMESTAMP,
            created_at_brevo TIMESTAMP,
            modified_at_brevo TIMESTAMP,
            sent BIGINT DEFAULT 0,
            delivered BIGINT DEFAULT 0,
            viewed BIGINT DEFAULT 0,
            unique_views BIGINT DEFAULT 0,
            trackable_views BIGINT DEFAULT 0,
            apple_mpp_opens BIGINT DEFAULT 0,
            opens_rate NUMERIC(7, 2) DEFAULT 0,
            clickers BIGINT DEFAULT 0,
            unique_clicks BIGINT DEFAULT 0,
            hard_bounces BIGINT DEFAULT 0,
            soft_bounces BIGINT DEFAULT 0,
            unsubscriptions BIGINT DEFAULT 0,
            complaints BIGINT DEFAULT 0,
            deferred BIGINT DEFAULT 0,
            remaining BIGINT DEFAULT 0,
            list_ids JSONB DEFAULT '[]'::jsonb,
            links_stats JSONB DEFAULT '{}'::jsonb,
            stats_by_device JSONB DEFAULT '{}'::jsonb,
            stats_by_domain JSONB DEFAULT '{}'::jsonb,
            stats_by_browser JSONB DEFAULT '{}'::jsonb,
            utm_campaign VARCHAR(255),
            raw_data JSONB DEFAULT '{}'::jsonb,
            synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_lists (
            list_id BIGINT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            folder_id BIGINT,
            unique_subscribers INTEGER DEFAULT 0,
            total_subscribers INTEGER DEFAULT 0,
            total_blacklisted INTEGER DEFAULT 0,
            synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_events (
            id SERIAL PRIMARY KEY,
            campaign_id BIGINT,
            campaign_name VARCHAR(255),
            email VARCHAR(255),
            event_type VARCHAR(60) NOT NULL,
            url TEXT,
            reason TEXT,
            tag VARCHAR(255),
            ts_event BIGINT,
            event_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            raw_payload JSONB DEFAULT '{}'::jsonb,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );

          CREATE INDEX IF NOT EXISTS idx_brevo_events_camp ON analisis_marketing.brevo_events (campaign_id, event_type, event_at DESC);
          CREATE INDEX IF NOT EXISTS idx_brevo_events_email ON analisis_marketing.brevo_events (email, event_at DESC);

          CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_config (
            id INTEGER PRIMARY KEY DEFAULT 1,
            monthly_plan_cost NUMERIC(10, 2) DEFAULT 0,
            extra_sms_cost NUMERIC(10, 2) DEFAULT 0,
            currency VARCHAR(10) DEFAULT 'USD',
            plan_label VARCHAR(120) DEFAULT '',
            account_snapshot JSONB DEFAULT '{}'::jsonb,
            last_sync_at TIMESTAMP,
            last_sync_error TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );

          INSERT INTO analisis_marketing.brevo_config (id, monthly_plan_cost, extra_sms_cost, currency, plan_label)
          VALUES (1, 0, 0, 'USD', '')
          ON CONFLICT (id) DO NOTHING;
        `);
      } catch (e) {
        console.error('[DB MIGRATION brevo]', e.message);
      }

      try {
        await pool.query(`
          ALTER TABLE analisis_marketing.ring_central ADD COLUMN IF NOT EXISTS queue_name VARCHAR(255);
          ALTER TABLE analisis_marketing.ring_central ADD COLUMN IF NOT EXISTS duracion_seg INTEGER;
          ALTER TABLE analisis_marketing.ring_central ADD COLUMN IF NOT EXISTS asesor VARCHAR(255);
          ALTER TABLE analisis_marketing.ring_central ADD COLUMN IF NOT EXISTS cuenta VARCHAR(255);
          ALTER TABLE analisis_marketing.ring_central ADD COLUMN IF NOT EXISTS llamadas_realizadas INTEGER DEFAULT 1;
          CREATE INDEX IF NOT EXISTS idx_rc_fecha ON analisis_marketing.ring_central (fecha);
          CREATE INDEX IF NOT EXISTS idx_rc_covering_oct ON analisis_marketing.ring_central (fecha, hora, queue_name, campana_cruda, nombre, asesor, resultado, duracion_seg);
          CREATE INDEX IF NOT EXISTS idx_fg_fecha ON analisis_marketing.fastgem (fecha);
          CREATE INDEX IF NOT EXISTS idx_lfg_created_date ON analisis_marketing.leads_fastgem (created_date);
          CREATE INDEX IF NOT EXISTS idx_asesor_alias_clean ON public.etl_asesor_alias (fuente, LOWER(TRIM(alias))) WHERE usuario_id IS NOT NULL;
          CREATE INDEX IF NOT EXISTS idx_leadrep_vig_user ON public.etl_usuario_leadrep_vigencia (usuario_id, desde, hasta);
        `);
      } catch (e) {
        console.error('[DB MIGRATION etl_indexes]', e.message);
      }

      console.log('[DB] Tablas de PostgreSQL inicializadas y actualizadas.');
    } catch (err) {
      console.error('[DB ERROR PostgreSQL]', err.message);
    }
  } else {
    loadLocalStore();
    if (!localStore.usuarios.some(u => u.email === 'admin@allitechgroup.com')) {
      const hash = bcrypt.hashSync('admin123', 10);
      const adminId = localStore.auto_inc.usuarios++;
      localStore.usuarios.push({
        id: adminId, nombre: 'Administrador General', email: 'admin@allitechgroup.com',
        password_hash: hash, area: 'IT', rol_global: 'admin', activo: true, created_at: new Date().toISOString()
      });
      localStore.usuario_permisos_sistemas.push({
        id: localStore.auto_inc.usuario_permisos_sistemas++, usuario_id: adminId,
        sistema_slug: 'gestion_leads', rol_sistema: 'administrador', activo: true
      });
      saveLocalStore();
      console.log('[DB] Admin local creado: admin@allitechgroup.com / admin123');
    }
    console.log('[DB] Almacenamiento local SQLite/JSON activo:', DB_FILE);
  }
}

/**
 * Cierra el pool de conexiones. Lo usa el cierre ordenado de server.js cuando
 * Docker manda SIGTERM en un despliegue: sin esto, el proceso muere dejando
 * conexiones abiertas del lado de PostgreSQL hasta que expiran solas.
 *
 * En modo local (sin DATABASE_URL) no hay pool y no hay nada que cerrar.
 */
async function cerrar() {
  if (pool && typeof pool.end === 'function') await pool.end();
}


async function transaction(cb) {
  if (!usePostgres || !pool) return await cb({ query });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await cb(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { query, initDB, usePostgres, cerrar, pool, transaction };

// We will add the schema creation to initDB using replace_file_content instead to avoid syntax errors

