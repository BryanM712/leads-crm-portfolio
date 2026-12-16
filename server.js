require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const cron = require('node-cron');
const pkg = require('./package.json');
const { initDB, query } = require('./db');
const { syncLeadsFromSheets, getUltimoDiagnostico } = require('./sheets');
const authRoutes = require('./routes/auth');
const leadsRoutes = require('./routes/leads');
const advisorsRoutes = require('./routes/advisors');
const { router: eventsRouter } = require('./routes/events');
const metricsRoutes = require('./routes/metrics');
const { router: presenceRoutes } = require('./routes/presence');
const { authMiddleware, teamLeaderOrAdmin } = require('./middleware');
const { ciclo: cicloAsignacion } = require('./jobs');
const { DISPONIBLE } = require('./cola');
const importRoutes = require('./routes/import');
const equipoRoutes = require('./routes/equipo');
const docsRoutes = require('./routes/docs');
const etlRoutes = require('./routes/etl');
const brevoRoutes = require('./routes/brevo');
const leadsMetaRoutes = require('./routes/leads_meta');
const accesosRoutes = require('./routes/accesos');
const lipRoutes = require('./routes/lip');
const ticketsRoutes = require('./routes/tickets');
const dashboardBuilderRoutes = require('./routes/dashboard_builder');
const { syncBrevoToDb, getBrevoConfig } = require('./services/brevo');

const app = express();
const PORT = process.env.PORT || 3000;

// Log config on startup for debugging
console.log('[CONFIG] GOOGLE_SHEETS_ID:', process.env.GOOGLE_SHEETS_ID ? '✅ SET' : '❌ NOT SET');
console.log('[CONFIG] GOOGLE_SHEET_NAME:', process.env.GOOGLE_SHEET_NAME || '(default: Registros)');
console.log('[CONFIG] GOOGLE_SERVICE_ACCOUNT_KEY:', process.env.GOOGLE_SERVICE_ACCOUNT_KEY ? '✅ SET' : '❌ NOT SET');
console.log('[CONFIG] DATABASE_URL:', process.env.DATABASE_URL ? '✅ SET' : '❌ NOT SET');
const brevoStartupCfg = getBrevoConfig();
console.log('[CONFIG] BREVO_API_KEY:', brevoStartupCfg.hasApiKey ? '✅ SET' : '❌ NOT SET');
if (brevoStartupCfg.hasMcpToken) {
  console.log('[CONFIG] BREVO_MCP_TOKEN:', '✅ SET');
}

// Cabeceras de seguridad. No se usa helmet para no sumar una dependencia mas:
// son las mismas cabeceras que aplicaria, ajustadas a lo que carga el front
// (Chart.js y SheetJS desde jsDelivr, la fuente Inter de Google, y el webhook
// de reportes en ops.allitechgroup.com). connect-src es lo que impide que un
// script inyectado se lleve el token a un servidor ajeno.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.quilljs.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdn.quilljs.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'"
].join('; ');

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  // Solo tiene sentido anunciarlo cuando la peticion ya llego por HTTPS.
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Middleware
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:3000'];
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) callback(null, true);
    else callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Compresión Gzip con caché en memoria por objeto para respuestas JSON grandes (reduce payloads de ETL de ~6MB a ~350KB en <1ms)
const gzipWeakCache = new WeakMap();
app.use((req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!/\bgzip\b/.test(acceptEncoding)) return next();
  const origJson = res.json.bind(res);
  res.json = (body) => {
    try {
      if (body && typeof body === 'object' && !res.headersSent) {
        let compressed = gzipWeakCache.get(body);
        if (!compressed) {
          const str = JSON.stringify(body);
          if (str && str.length > 2048) {
            compressed = zlib.gzipSync(Buffer.from(str, 'utf8'));
            gzipWeakCache.set(body, compressed);
          } else if (str) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return res.end(str);
          }
        }
        if (compressed) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          return res.end(compressed);
        }
      }
    } catch (_) {}
    return origJson(body);
  };
  next();
});

app.set('trust proxy', 1);

// Rate limiting — 300 req/15min por IP (general)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes, intenta de nuevo más tarde' },
  handler: (req, res, next, options) => {
    const msg = `[RATE LIMIT] IP=${req.ip} ${req.method} ${req.path}`;
    console.warn(msg);
    const alertUrl = process.env.N8N_ALERT_WEBHOOK_URL;
    if (alertUrl) {
      fetch(alertUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'system_alert',
          mensaje: `⚠️ Rate limit alcanzado: IP ${req.ip} — ${req.method} ${req.path}`,
          fecha: new Date().toISOString(),
          email: process.env.ALERT_EMAIL || 'bmalltegro@gmail.com'
        })
      }).catch(() => {});
    }
    res.status(options.statusCode).json(options.message);
  }
});
app.use('/api/', limiter);

// Auth-specific stricter rate limit
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Demasiados intentos de autenticación, espera 15 minutos' }
});
app.use('/api/auth/', authLimiter);

// Interceptor para los HTMLs que llevan el placeholder %%CACHEBUST%% en los
// src de sus assets: antes del static middleware para que el reemplazo pase.
// Sin esto, un bookmark directo a /admin.html serviría el fichero con el
// placeholder literal y los assets no cargarían.
app.get(['/', '/admin.html', '/dashboard.html', '/group.html', '/index.html'], (req, res) => {
  const base = req.path === '/' ? 'index.html' : path.basename(req.path);
  if (base === 'group.html') return sendNoCache(res, 'admin.html');
  sendNoCache(res, base);
});

let _uploadTableReady = false;
async function ensureUploadFilesTable() {
  if (_uploadTableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS public.app_uploaded_files (
      path_key VARCHAR(300) PRIMARY KEY,
      mime_type VARCHAR(100) NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  _uploadTableReady = true;
}

// Servir /uploads/:folder/:filename desde disco o respaldo en PostgreSQL (persiste entre deploys)
app.get('/uploads/:folder/:filename', async (req, res, next) => {
  try {
    const folder = req.params.folder === 'logos' ? 'logos' : req.params.folder === 'avatars' ? 'avatars' : null;
    if (!folder) return next();
    const safeFile = path.basename(req.params.filename || '');
    if (!safeFile) return next();
    const diskPath = path.join(__dirname, 'public', 'uploads', folder, safeFile);
    if (fs.existsSync(diskPath)) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.sendFile(diskPath);
    }
    await ensureUploadFilesTable();
    const key = `/uploads/${folder}/${safeFile}`;
    const r = await query('SELECT mime_type, data FROM public.app_uploaded_files WHERE path_key = $1 LIMIT 1', [key]);
    if (r.rowCount > 0) {
      const row = r.rows[0];
      res.set('Content-Type', row.mime_type || 'image/webp');
      res.set('Cache-Control', 'public, max-age=86400');
      fs.promises.mkdir(path.dirname(diskPath), { recursive: true })
        .then(() => fs.promises.writeFile(diskPath, row.data))
        .catch(() => {});
      return res.send(row.data);
    }
    return res.status(404).end();
  } catch (_) {
    return res.status(404).end();
  }
});

app.use(express.static(path.join(__dirname, 'public'), {
  index: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// Initialize DB Tables
initDB();

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/leads', importRoutes);
app.use('/api/advisors', (req, res, next) => {
  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300 && typeof etlRoutes.invalidateAllEtlCaches === 'function') {
        etlRoutes.invalidateAllEtlCaches();
      }
    });
  }
  next();
}, advisorsRoutes);
app.use('/api/events', eventsRouter);
app.use('/api/metrics', metricsRoutes);
// Equipo de marketing: administra equipo_usuarios, la tabla del sistema de
// solicitudes. Lleva su propio permiso (sistema_slug 'solicitudes') en lugar
// del rol de administrador del hub, para que marketing no vea los leads.
app.use('/api/equipo', equipoRoutes);
// Presencia y notificaciones comparten router; las rutas ya llevan su prefijo
app.use('/api', presenceRoutes);
app.use('/api/docs', docsRoutes);
app.use('/api/etl', etlRoutes);
app.use('/api/brevo', brevoRoutes);
app.use('/api/leads-meta', leadsMetaRoutes);
app.use('/api/accesos', accesosRoutes);
// Lip (asistente de líderes con Gemini): módulo aislado en lip/ y esquema lip.
app.use('/api/lip', lipRoutes);
// Tickets: bandeja de Reportar problema y de las preguntas que Lip manda a revisión.
app.use('/api/tickets', ticketsRoutes);
app.use('/api/dashboard-builder', dashboardBuilderRoutes);

// Endpoint de subida de imágenes (fotos de asesores y logos de cuentas)
app.post('/api/upload-image', authMiddleware, async (req, res) => {
  try {
    const { image, thumbImage, folder = 'avatars', name } = req.body;
    if (!image) return res.status(400).json({ error: 'No se envió imagen' });

    const safeFolder = folder === 'logos' ? 'logos' : 'avatars';
    const uploadDir = path.join(__dirname, 'public', 'uploads', safeFolder);
    await fs.promises.mkdir(uploadDir, { recursive: true });
    await ensureUploadFilesTable().catch(() => {});

    const parseDataUrl = (dataUrl) => {
      const m = String(dataUrl || '').match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!m || m.length !== 3) return null;
      const mimeType = m[1];
      let ext = 'png';
      if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
      else if (mimeType.includes('webp')) ext = 'webp';
      else if (mimeType.includes('svg')) ext = 'svg';
      return { ext, mimeType, buffer: Buffer.from(m[2], 'base64') };
    };

    const parsedMain = parseDataUrl(image);
    if (!parsedMain) {
      return res.status(400).json({ error: 'Formato base64 inválido' });
    }

    const safeName = (name || 'upload')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .substring(0, 40);
    const ts = Date.now();
    const filename = `${safeName}_${ts}.${parsedMain.ext}`;
    const filePath = path.join(uploadDir, filename);

    await fs.promises.writeFile(filePath, parsedMain.buffer);
    const publicUrl = `/uploads/${safeFolder}/${filename}`;
    await query(
      `INSERT INTO public.app_uploaded_files (path_key, mime_type, data)
       VALUES ($1, $2, $3)
       ON CONFLICT (path_key) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data`,
      [publicUrl, parsedMain.mimeType, parsedMain.buffer]
    ).catch(() => {});

    let thumbUrl = null;
    if (thumbImage) {
      const parsedThumb = parseDataUrl(thumbImage);
      if (parsedThumb) {
        const thumbFilename = `${safeName}_${ts}_thumb.${parsedThumb.ext}`;
        await fs.promises.writeFile(path.join(uploadDir, thumbFilename), parsedThumb.buffer);
        thumbUrl = `/uploads/${safeFolder}/${thumbFilename}`;
        await query(
          `INSERT INTO public.app_uploaded_files (path_key, mime_type, data)
           VALUES ($1, $2, $3)
           ON CONFLICT (path_key) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data`,
          [thumbUrl, parsedThumb.mimeType, parsedThumb.buffer]
        ).catch(() => {});
      }
    }

    res.json({ success: true, url: publicUrl, thumbUrl });
  } catch (err) {
    console.error('Error subiendo imagen:', err);
    res.status(500).json({ error: err.message });
  }
});

// Marca de arranque del proceso: sirve como sello de despliegue fiable.
// Antes la version se escribia a mano aqui y se olvidaba de subir; ahora
// sale del package.json, y el cache-buster que se inyecta en los HTMLs usa
// esa misma version mas la marca de arranque, asi los navegadores piden
// assets nuevos en cada deploy sin que haya que acordarse de nada.
const STARTED_AT = new Date();
const CACHEBUST = `${pkg.version}-${STARTED_AT.getTime()}`;
// Placeholder separado para el footer: muestra la version sin el timestamp
// del cachebust. Antes cada HTML llevaba la version a mano (v1.20.0, v1.18.0)
// y nadie la actualizaba; se vuelve a imprimir "v1.20" aun con el 1.26 en
// package.json y el usuario cree que no se desplego. Ahora sale del paquete.
const APP_VERSION = pkg.version;

// Sonda publica: solo confirma que el proceso responde, para los monitores de
// uptime. El desglose de leads y el estado de las integraciones se movio a
// /api/health/full: sin token, cualquiera desde fuera veia cuantos leads hay
// en la base y que conectores estan configurados.
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: pkg.version,
    started_at: STARTED_AT.toISOString(),
    uptime_min: Math.floor((Date.now() - STARTED_AT.getTime()) / 60000)
  });
});

// Health / diagnostic endpoint
app.get('/api/health/full', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  const { query: dbQuery } = require('./db');
  let dbStatus = 'unknown', leadsCount = 0;
  let porEstado = null, enCola = null;
  try {
    const r = await dbQuery('SELECT COUNT(*) as count FROM leads');
    leadsCount = r.rows[0].count;
    dbStatus = 'connected';

    // Desglose por estado, para ver de un vistazo si un cierre masivo se aplico
    try {
      const e = await dbQuery(`SELECT COALESCE(estado,'(null)') AS estado, COUNT(*)::int AS n FROM leads GROUP BY 1 ORDER BY 2 DESC`);
      porEstado = e.rows.reduce((acc, row) => { acc[row.estado] = row.n; return acc; }, {});
    } catch (e) {}

    // Cuantos leads estan AHORA disponibles para repartirse, sin discriminar
    // la prioridad del asesor que preguntaria. Si aqui sale 0, el pool esta
    // realmente vacio y el filtro de completados y de congelamiento esta activo.
    try {
      const q = await dbQuery(`SELECT COUNT(*)::int AS n FROM leads WHERE ${DISPONIBLE}`);
      enCola = q.rows[0].n;
    } catch (e) {}
  } catch (e) { dbStatus = 'error: ' + e.message; }

  const brevoCfg = getBrevoConfig();
  res.json({
    version: pkg.version,
    started_at: STARTED_AT.toISOString(),
    uptime_min: Math.floor((Date.now() - STARTED_AT.getTime()) / 60000),
    db: dbStatus,
    leads_in_db: leadsCount,
    leads_por_estado: porEstado,
    leads_en_cola: enCola,
    sheets_id: process.env.GOOGLE_SHEETS_ID ? 'configured' : 'NOT SET',
    sheet_name: process.env.GOOGLE_SHEET_NAME || 'Registros',
    service_account: process.env.GOOGLE_SERVICE_ACCOUNT_KEY ? 'configured' : 'NOT SET',
    brevo_api: brevoCfg.configured ? 'configured' : 'NOT SET',
    brevo_mcp: brevoCfg.hasMcpToken ? 'configured' : 'NOT SET',
  });
});

// Fuerza el sync con Google Sheets y devuelve el desglose de lo ocurrido.
// Antes estaba sin autenticar: cualquiera podía dispararlo desde fuera.
app.post('/api/sync-now', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const count = await syncLeadsFromSheets();
    const d = getUltimoDiagnostico();
    console.log(`[SYNC MANUAL] ${req.user.email} — ${count} nuevos`, d || '');
    res.json({
      synced: count,
      diagnostico: d,
      message: count > 0
        ? `${count} lead(s) nuevos importados`
        : 'No había leads nuevos que importar'
    });
  } catch (e) {
    console.error('[SYNC MANUAL ERROR]', e);
    res.status(500).json({ error: 'Error sincronizando con Google Sheets: ' + e.message });
  }
});

// Sirve un HTML con cabeceras no-cache y, si trae el placeholder %%CACHEBUST%%,
// lo reemplaza por `<version>-<timestamp de arranque>`. El bump sucede solo
// al redeploy — un restart ya cambia STARTED_AT, asi que los assets viejos
// cacheados en el navegador quedan desalineados y se vuelven a pedir.
const sendNoCache = (res, fileName) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const filePath = path.join(__dirname, 'public', fileName);
  if (fileName.endsWith('.html')) {
    try {
      const html = fs.readFileSync(filePath, 'utf8')
        .replace(/%%CACHEBUST%%/g, CACHEBUST)
        .replace(/%%VERSION%%/g, APP_VERSION);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(html);
    } catch (e) {
      console.error('[sendNoCache]', fileName, e.message);
      return res.status(500).send('Error reading file');
    }
  }
  res.sendFile(filePath);
};

// Unified Navigation & Subdomain Paths
app.get('/leads-user', (req, res) => sendNoCache(res, 'dashboard.html'));
// Team Leader y Administrador comparten el mismo panel: admin.js hace la
// diferenciacion por rol (oculta items del sidebar y acciones de admin) y
// metrics.js filtra automaticamente por lead_rep cuando el token es TL. El
// group.html antiguo quedo con un sidebar/secciones que admin.js ya no gestiona
// -por eso los botones no respondian al TL-, asi que se enruta a admin.html.
app.get('/leads-group', (req, res) => sendNoCache(res, 'admin.html'));
app.get('/leads-admin', (req, res) => sendNoCache(res, 'admin.html'));

// Unified Login Endpoint at /leads and /
app.get('/leads', (req, res) => sendNoCache(res, 'index.html'));
app.get('/', (req, res) => sendNoCache(res, 'index.html'));

// Asignación automática, rescate de leads y avisos de rellamada (cada minuto).
// Un minuto es suficiente: el aviso de rellamada se manda 15 min antes y el
// rescate espera 10, así que no hace falta más resolución.
cron.schedule('* * * * *', () => {
  cicloAsignacion().catch(err => console.error('[JOBS]', err.message));
});

// Google Sheets Sync Cron (Every 2 minutes)
if (process.env.GOOGLE_SHEETS_ID) {
  cron.schedule('*/2 * * * *', async () => {
    try {
      const count = await syncLeadsFromSheets();
      if (count > 0) console.log(`[SYNC] ${count} nuevos leads importados desde Google Sheets`);
    } catch (err) {
      console.error('[SYNC ERROR]', err.message);
    }
  });

  setTimeout(async () => {
    try {
      const count = await syncLeadsFromSheets();
      console.log(`[SYNC INICIAL] ${count} leads importados`);
    } catch (err) {
      console.error('[SYNC ERROR]', err.message);
    }
  }, 3000);
}

// Brevo Email Analytics Sync Cron (Every 30 minutes when BREVO_API_KEY is configured)
if (getBrevoConfig().configured) {
  cron.schedule('*/30 * * * *', async () => {
    try {
      const { pool } = require('./db');
      const r = await syncBrevoToDb(pool, { includeDetails: true, detailLimit: 8 });
      console.log(`[BREVO SYNC] ${r.syncedCampaigns} campañas, ${r.syncedLists} listas`);
    } catch (err) {
      console.error('[BREVO SYNC ERROR]', err.message);
    }
  });
}

// El banner decia "localhost" siempre. Dentro del contenedor eso confunde: la
// app escucha en todas las interfaces y quien la alcanza es Traefik, no nadie
// desde localhost. Se imprime el origen publico cuando se conoce.
const ORIGEN = (process.env.ALLOWED_ORIGINS || '').split(',')[0].trim() || `http://localhost:${PORT}`;

const server = app.listen(PORT, () => {
  console.log(`\n🚀 CRM Allitech Group escuchando en el puerto ${PORT}`);
  console.log(`   Unified Login: ${ORIGEN}/leads`);
  console.log(`   Asesor:        ${ORIGEN}/leads-user`);
  console.log(`   Team Leader:   ${ORIGEN}/leads-group`);
  console.log(`   Admin:         ${ORIGEN}/leads-admin\n`);

  // Pre-calentar cachés ETL en segundo plano para que el primer usuario abra el Dashboard en <50ms
  setTimeout(async () => {
    try {
      const localBase = `http://127.0.0.1:${PORT}/api/etl`;
      await Promise.all([
        fetch(`${localBase}/fastgem-real`).catch(() => {}),
        fetch(`${localBase}/ring-central-real`).catch(() => {}),
        fetch(`${localBase}/fastgem-leads-real`).catch(() => {}),
        fetch(`${localBase}/analytics?group=day`).catch(() => {})
      ]);
      console.log('[ETL CACHE] Cachés del Dashboard pre-calentados en segundo plano.');
    } catch (_) {}
  }, 2000);
});

/**
 * Cierre ordenado.
 *
 * Docker manda SIGTERM al contenedor viejo en cada despliegue. Sin este manejo
 * el proceso moria de golpe: las peticiones en curso se cortaban a mitad y el
 * pool de PostgreSQL quedaba sin cerrar. Ademas npm traducia esa muerte a
 * codigo de salida 1, y por eso cada despliegue dejaba un contenedor marcado
 * como "Exited (1)" que parecia una caida sin serlo.
 *
 * Con node como PID 1 (ver Dockerfile) no hay manejador por defecto: si no se
 * escucha la senal, el contenedor ignora el SIGTERM y Docker acaba matandolo a
 * los 10 segundos con SIGKILL.
 */
let cerrando = false;
function cierreOrdenado(senal) {
  if (cerrando) return;
  cerrando = true;
  console.log(`\n[${senal}] Cerrando: se dejan terminar las peticiones en curso...`);

  server.close(async () => {
    try {
      await require('./db').cerrar();
      console.log('[SHUTDOWN] Conexiones cerradas. Adios.');
    } catch (err) {
      console.error('[SHUTDOWN] Error cerrando el pool:', err.message);
    }
    process.exit(0);
  });

  // Red de seguridad: si algo se queda colgado, no bloquear el despliegue.
  setTimeout(() => {
    console.error('[SHUTDOWN] Se agoto la espera; salida forzada.');
    process.exit(0);
  }, 8000).unref();
}

process.on('SIGTERM', () => cierreOrdenado('SIGTERM'));
process.on('SIGINT', () => cierreOrdenado('SIGINT'));
