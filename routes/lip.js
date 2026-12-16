// Rutas de Lip (asistente de líderes con Gemini) dentro de hub: /api/lip/*.
//
// Es la traducción del server.js de la app aparte, con estos cambios:
// - Sin login propio: entra quien tenga sesión de hub y el rol que da lip/acceso.js
//   (team_leader -> líder; administrador de Gestión de Leads en LIP_SUPERADMINS -> súper admin).
// - Sin gestión de usuarios: se hace en "Usuarios y Accesos" de hub.
// - "Ver como" = Preview User de hub: se ve el panel del líder, pero el chat se
//   cobra al administrador y no se marca nada como visto.
// - El estado vive en el esquema lip (lip/estado.js), no en archivos.
// - Variables de entorno con prefijo LIP_ (hub ya usa N8N_WEBHOOK_URL para otra cosa).
// Todo lo de Lip vive en lip/; aquí solo se arman las rutas.
const crypto = require('crypto');
const express = require('express');
const { authMiddleware } = require('../middleware');
const { crearTicket, permisoMenu } = require('./tickets');
const { query, usePostgres, transaction } = require('../db');
const { crearAccesoLip } = require('../lip/acceso');
const { crearEstado, MAX_DASHBOARDS_POR_USUARIO } = require('../lip/estado');
const { crearUsuarios, tiene } = require('../lip/usuarios');
const { pasarCasillasAHub } = require('../lip/permisos-hub');
const { crearCostos } = require('../lip/costos');
const datosApp = require('../lip/datos');
const { poolLectura } = require('../lip/base');
const { hoyColombia, fechaLarga } = require('../lip/fechas');
const { construirResumen, contextoParaGemini, mesComparacion, diaReportado } = require('../lip/resumen');
const gemini = require('../lip/gemini');
const analisisIa = require('../lip/analisis-ia');
const { contextoParaPregunta } = require('../lip/contexto-pregunta');
const { resumenAds } = require('../lip/datos-campanas');
const { revisarMarketing, revisarConstruccion } = require('../lip/blindaje');
const { perfilAccesoDashboard, catalogoParaPrompt } = require('../lip/dashboard-catalogo');
const { esPeticionDashboard, validarEspecificacion } = require('../lip/dashboard-spec');
const { ejecutarDashboard } = require('../lip/dashboard-ejecutor');

const {
  construirPrompt, construirPromptDashboard, preguntarGemini, modoGemini, estimarTokens,
  interpretarRespuesta, interpretarRespuestaDashboard, GENERACION_PREGUNTA, GENERACION_DASHBOARD,
} = gemini;
const MAX_PREGUNTA = 500;

// Texto escrito por el usuario antes de ir al registro (L7): sin saltos de línea ni caracteres de control,
// para que una pregunta no pueda fingir líneas del registro a nombre de otra persona.
function paraLog(texto, max = 120) {
  // eslint-disable-next-line no-control-regex
  return String(texto ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').slice(0, max);
}

// Acepta un entero de 0 a 1000, o vacío/null para "sin límite". Devuelve undefined si no es válido.
// Solo números o texto: Number(true) = 1 y Number(false) = Number([]) = 0 colarían valores que nadie escribió.
const esNumeroOTexto = (v) => typeof v === 'number' || typeof v === 'string';
function leerLimite(v) {
  if (v === null || v === '') return null;
  if (!esNumeroOTexto(v)) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : undefined;
}
// Dólares de 0 a 1000 (hasta 2 decimales), o vacío/null para "sin límite".
function leerDolares(v) {
  if (v === null || v === '') return null;
  if (!esNumeroOTexto(v)) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : undefined;
}

// Valores legibles para el registro de cambios del súper admin (L8).
const dolares = (v) => (v == null ? 'sin límite' : `US$${Number(v).toFixed(2)}`);
const textoTope = (v) => (v == null ? 'sin tope' : `${v} preguntas`);
const textoPrecios = (p) => `entrada ${p.entrada} / salida ${p.salida} / caché ${p.cache}`;

// Express 4 no atrapa los errores de las rutas async: con esto llegan al manejador de errores de abajo.
const asincrono = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function crearRouterLip({
  consulta = query, transaccion = transaction, hayBase = usePostgres, auth = authMiddleware,
  datos = datosApp, log = console, precalentar = hayBase && datos === datosApp,
} = {}) {
  const router = express.Router();
  const estado = crearEstado({ query: consulta, transaction: transaccion });
  const usuarios = crearUsuarios({ query: consulta });
  const costos = crearCostos(estado);
  gemini.usarCostos(costos);
  analisisIa.usarEstado(estado);

  // Las tablas del esquema lip se crean al arrancar (IF NOT EXISTS). Si la base
  // no responde en ese momento, se reintenta con la primera petición a Lip.
  if (hayBase) {
    estado.listo().then(
      // Las casillas que quedaron de "Configuración Lip" pasan a la matriz de Usuarios y Accesos.
      () => pasarCasillasAHub(consulta, log)
        .catch((e) => log.error('[lip] no se pudieron pasar las casillas a Usuarios y Accesos:', e && e.message)),
      (e) => log.error('[lip] no se pudo preparar el esquema lip:', e && e.message),
    );
    if (precalentar) datos.precalentar(hoyColombia);
    log.log(`[lip] datos: ${datos.usaBase() ? 'base de hub (solo lectura)' : 'de prueba (sintéticos)'} · Gemini: ${modoGemini()}`);
  }

  /* ---------- reglas de cupo, límite y tope ---------- */

  const permitirReinicio = () => process.env.LIP_PERMITIR_REINICIO === '1';

  // Límite MENSUAL en dólares vigente: el que puso el súper admin desde el panel, o el de fábrica.
  async function limiteDe(u) {
    const p = await estado.limitePersonalizado(u.id);
    return p === undefined ? u.limite : p;
  }

  // Tope diario global (entre todos): el del panel, o LIP_TOPE_DIARIO_GLOBAL, o sin tope.
  function topeEnv() {
    const n = Number.parseInt(process.env.LIP_TOPE_DIARIO_GLOBAL || '', 10);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  async function topeGlobal() {
    const g = await estado.topeGuardado();
    return g === undefined ? topeEnv() : g;
  }

  // Rastro de los cambios del súper admin (L8): quién, qué y el valor de antes y de después.
  // conPermiso ya garantiza que req.yo es un súper admin en su propia cuenta (no Preview User).
  function auditar(req, accion) {
    log.log(`[lip] [admin] ${req.yo.id} ${accion}`);
  }

  // Preguntas sin dato que se pueden mandar a revisión (POST /revision). Viven en memoria un día;
  // si hub se reinicia, el líder solo tiene que repetir la pregunta.
  const paraRevision = new Map();
  const VIGENCIA_REVISION_MS = 24 * 60 * 60 * 1000;
  const MAX_REVISIONES = 500;
  function guardarParaRevision(quien, caso) {
    const ahora = Date.now();
    for (const [k, v] of paraRevision) if (ahora - v.en > VIGENCIA_REVISION_MS) paraRevision.delete(k);
    while (paraRevision.size >= MAX_REVISIONES) paraRevision.delete(paraRevision.keys().next().value);
    const codigo = crypto.randomUUID();
    paraRevision.set(`${quien.id}:${codigo}`, { ...caso, en: ahora });
    return codigo;
  }

  // Dashboards recién generados que se pueden guardar en el historial. El servidor conserva la foto que él
  // mismo calculó y la pantalla solo recibe un código: así el historial guarda las cifras de hub y no lo que
  // mande el navegador. Viven 2 horas en memoria; si hub se reinicia, hay que generar el dashboard de nuevo.
  const borradoresDashboard = new Map();
  const VIGENCIA_BORRADOR_MS = 2 * 60 * 60 * 1000;
  const MAX_BORRADORES = 100;
  function guardarBorradorDashboard(uid, borrador) {
    const ahora = Date.now();
    for (const [k, v] of borradoresDashboard) if (ahora - v.en > VIGENCIA_BORRADOR_MS) borradoresDashboard.delete(k);
    while (borradoresDashboard.size >= MAX_BORRADORES) borradoresDashboard.delete(borradoresDashboard.keys().next().value);
    const codigo = crypto.randomUUID();
    borradoresDashboard.set(`${uid}:${codigo}`, { ...borrador, en: ahora });
    return codigo;
  }

  const publico = async (u) => ({
    id: u.id, nombre: u.nombre, cargo: u.cargo, area: u.area, foto: u.foto, rol: u.rol, grupo: u.grupo, marketing: u.marketing === true,
    limite: await limiteDe(u), permisos: u.permisos,
  });
  const puedePreguntar = (u) => tiene(u, 'chat');
  // Quien no es team leader, súper admin ni del área Marketing (asesor, supervisor u otro rol con la casilla)
  // ve en su panel solo sus propias cifras; en el chat sí puede preguntar por sus compañeros (decisiones del
  // usuario, 8 dic). También en su Preview User.
  // El área Marketing va primero porque ve toda la empresa sea cual sea su rol (decisión del 7 dic).
  const soloSusDatos = (u) => u.rol === 'lider' && u.rolHub !== 'team_leader' && u.marketing !== true;

  // Tokens aproximados de una pregunta típica (instrucción + datos recortados). Se calcula una vez por día.
  let porPreguntaMemo = { dia: null, tokens: 1000 };
  function prepararEstimado(todos, hoy, usuario) {
    if (porPreguntaMemo.dia === hoy) return;
    const contexto = contextoParaPregunta(contextoParaGemini(todos, hoy), '');
    const { system, prompt } = construirPrompt({ usuario, hoy, contexto, pregunta: '' });
    porPreguntaMemo = { dia: hoy, tokens: estimarTokens(system, prompt) };
  }

  // Cupo mensual en dólares (se renueva el día 1). "agotado" = lo que queda ya no alcanza para otra pregunta típica.
  // Al líder se le muestra en porcentaje (disponible); los dólares los ve el súper admin.
  async function cupo(u, hoy) {
    const [gastado, limite, preguntas] = await Promise.all([estado.gastoDe(u.id, hoy), limiteDe(u), estado.usadas(u.id, hoy)]);
    const restantes = limite == null ? null : Math.max(0, limite - gastado);
    const porPregunta = costos.estimarCosto(porPreguntaMemo.tokens);
    return {
      gastado, limite, restantes, porPregunta, preguntas,
      disponible: limite == null ? null : (limite > 0 ? Math.floor((restantes / limite) * 100) : 0),
      agotado: restantes != null && restantes < porPregunta,
    };
  }

  /* ---------- entrada: base, sesión de hub, rol de Lip y estado ---------- */

  router.use((req, res, next) => {
    // Las respuestas tienen datos privados: que ni el navegador ni un proxy las guarden.
    res.set('Cache-Control', 'no-store');
    // Lip lee datos reales de la base; sin Postgres (almacén local de desarrollo) no funciona.
    if (!hayBase) return res.status(503).json({ error: 'Lip necesita la base de datos de hub.' });
    next();
  });
  router.use(auth);
  router.use(crearAccesoLip({ query: consulta, log }));
  router.use(asincrono(async (req, res, next) => {
    try {
      await estado.listo();
    } catch (e) {
      log.error('[lip] esquema lip:', e && e.message);
      return res.status(503).json({ error: 'Lip no pudo preparar sus tablas. Intenta de nuevo en un momento.' });
    }
    await costos.cargar();
    req.lipEstado = estado;
    // yo = la persona cuyo panel se ve (en Preview User, el líder previsualizado).
    req.yo = await usuarios.desdeAcceso(req.lip);
    // Fila "Entrar a Lip" de la matriz de Usuarios y Accesos (plantilla del rol o excepción de la persona).
    if (!tiene(req.yo, 'entrar')) {
      return res.status(403).json({
        error: req.lip.vistaPrevia
          ? 'Esta persona no tiene acceso a Lip en Usuarios y Accesos.'
          : 'No tienes acceso a Lip. Pídelo a un administrador en Usuarios y Accesos.',
      });
    }
    // pagador = quien hace las preguntas y las paga (en Preview User, el administrador).
    if (req.lip.vistaPrevia) {
      const admin = await usuarios.buscar(req.lip.vistaPrevia.adminId);
      if (!admin || admin.rol !== 'superadmin') return res.status(403).json({ error: 'La vista previa de Lip es solo para administradores.' });
      // Igual que el "Ver como" de la app aparte: requiere la casilla "Líderes".
      if (!tiene(admin, 'lideres')) return res.status(403).json({ error: 'No tienes permiso para ver Lip como otro usuario. Pídelo a un administrador en Usuarios y Accesos (fila "Usuarios activos").' });
      req.pagador = admin;
    } else {
      req.pagador = req.yo;
    }
    next();
  }));

  // Súper admin (sin vista previa) con la fila de esa sección en Sí en Usuarios y Accesos.
  const conPermiso = (permiso) => (req, res, next) => {
    if (req.yo.rol !== 'superadmin' || req.lip.vistaPrevia || !tiene(req.yo, permiso)) {
      return res.status(403).json({ error: 'No tienes acceso a esta sección. Pídelo a un administrador en Usuarios y Accesos.' });
    }
    return next();
  };

  /* ---------- rutas ---------- */

  // Quién soy en Lip: lo usa la pantalla para decidir qué mostrar.
  // "accesos": los apartados de Lip que viven fuera de su sección en el menú de hub
  // (Costo de Gemini en Dashboard General). Solo súper admin, sin vista previa.
  router.get('/yo', (req, res) => {
    const { usuario, rol, grupo, vistaPrevia } = req.lip;
    const admin = req.yo.rol === 'superadmin' && !vistaPrevia;
    const accesos = { costos: admin && tiene(req.yo, 'costos') };
    res.json({ usuario, rol, grupo, vistaPrevia, accesos });
  });

  router.get('/inicio', asincrono(async (req, res) => {
    const hoy = hoyColombia();
    const yo = req.yo;
    const vistaComo = Boolean(req.lip.vistaPrevia);
    if (yo.rol === 'superadmin') {
      // El súper admin con la casilla "Chat con Gemini" pregunta desde su propio panel (primera pestaña).
      // Ve los datos de todos los grupos, igual que el chat de los líderes.
      const chat = puedePreguntar(yo);
      if (chat) prepararEstimado(await datos.obtenerDatos(hoy), hoy, yo);
      return res.json({
        usuario: await publico(yo), hoy, gemini: modoGemini(),
        puedePreguntar: chat,
        cupo: chat ? await cupo(yo, hoy) : null,
        dashboardsGuardados: chat ? await estado.contarDashboards(yo.id) : 0,
      });
    }

    const mesTerminado = mesComparacion(hoy);
    const pendientes = await estado.comparacionesPendientes(yo.id, hoy, mesTerminado);
    const todos = await datos.obtenerDatos(hoy);
    // Usuarios del área Marketing: reemplazan las tarjetas de líder (Alertas/Comparaciones) por
    // Resumen de ventas (toda la empresa) + Resumen Google Ads y Meta Ads + Chat (decisión del 7 dic).
    if (yo.marketing === true) {
      const resumen = construirResumen(todos, hoy, pendientes);
      resumen.alertas = [];
      resumen.comparaciones = {};
      const chat = puedePreguntar(req.pagador);
      if (chat) prepararEstimado(todos, hoy, yo);
      return res.json({
        usuario: await publico(yo),
        perfilPanel: 'marketing',
        vistaComo,
        admin: vistaComo ? await publico(req.pagador) : null,
        chatDelLider: vistaComo ? Boolean(yo.permisos.chat) : undefined,
        hoy,
        secciones: { indicadores: true, alertas: false, comparaciones: false },
        puedePreguntar: chat,
        cupo: chat ? await cupo(req.pagador, hoy) : null,
        dashboardsGuardados: (!vistaComo && chat) ? await estado.contarDashboards(yo.id) : 0,
        gemini: modoGemini(),
        permitirReinicio: permitirReinicio() && chat,
        resumen,
        resumenAds: resumenAds(todos.campanas, resumen.dia),
      });
    }
    // Asesores y demás roles que no son líderes: solo sus propias cifras. Sin alertas (son para gestionar un grupo
    // y su análisis con IA se guarda por grupo: nombraría a los compañeros) y sin "Mejor asesor" en las comparaciones.
    if (soloSusDatos(yo)) {
      const resumen = construirResumen(datos.deAsesor(todos, yo.id), hoy, pendientes);
      const p = yo.permisos;
      const secciones = { indicadores: p.indicadores, alertas: false, comparaciones: p.comparaciones };
      resumen.alertas = [];
      if (!secciones.indicadores) { resumen.kpis = null; resumen.mes = null; }
      if (!secciones.comparaciones) resumen.comparaciones = {};
      for (const c of Object.values(resumen.comparaciones)) if (c) delete c.destacado;
      const mostradas = { semanal: Boolean(resumen.comparaciones.semanal), mensual: Boolean(resumen.comparaciones.mensual) };
      if (!vistaComo) await estado.marcarComparaciones(yo.id, mostradas, hoy, mesTerminado);
      const chat = puedePreguntar(req.pagador);
      if (chat) prepararEstimado(todos, hoy, yo);
      return res.json({
        usuario: await publico(yo),
        perfilPanel: 'asesor',
        vistaComo,
        admin: vistaComo ? await publico(req.pagador) : null,
        chatDelLider: vistaComo ? Boolean(p.chat) : undefined,
        hoy,
        secciones,
        puedePreguntar: chat,
        cupo: chat ? await cupo(req.pagador, hoy) : null,
        dashboardsGuardados: (!vistaComo && chat) ? await estado.contarDashboards(yo.id) : 0,
        gemini: modoGemini(),
        permitirReinicio: permitirReinicio() && chat,
        resumen,
      });
    }
    // Panel individual: cada líder ve solo su grupo.
    const deSuGrupo = datos.deGrupo(todos, yo.grupo);
    const resumen = construirResumen(deSuGrupo, hoy, pendientes);
    // Tarjetas que el líder tiene en Sí en Usuarios y Accesos (también en vista previa: se ve lo mismo que él).
    // Lo que no tiene no se envía; sin alertas tampoco se pide el análisis a Gemini.
    const p = yo.permisos;
    const secciones = { indicadores: p.indicadores, alertas: p.alertas, comparaciones: p.comparaciones };
    if (!secciones.alertas) resumen.alertas = [];
    if (!secciones.indicadores) { resumen.kpis = null; resumen.mes = null; }
    if (!secciones.comparaciones) resumen.comparaciones = {};
    await analisisIa.aplicarAnalisis(resumen, () => contextoParaGemini(deSuGrupo, hoy), yo.grupo || 'todos');
    // Solo se marcan como vistas las comparaciones que de verdad salieron, y nunca en vista previa.
    const mostradas = { semanal: Boolean(resumen.comparaciones.semanal), mensual: Boolean(resumen.comparaciones.mensual) };
    if (!vistaComo) await estado.marcarComparaciones(yo.id, mostradas, hoy, mesTerminado);
    const chat = puedePreguntar(req.pagador);
    if (chat) prepararEstimado(todos, hoy, yo);
    return res.json({
      usuario: await publico(yo),
      vistaComo,
      admin: vistaComo ? await publico(req.pagador) : null,
      chatDelLider: vistaComo ? Boolean(p.chat) : undefined,
      hoy,
      secciones,
      puedePreguntar: chat,
      cupo: chat ? await cupo(req.pagador, hoy) : null,
      dashboardsGuardados: (!vistaComo && chat) ? await estado.contarDashboards(yo.id) : 0,
      gemini: modoGemini(),
      permitirReinicio: permitirReinicio() && chat,
      resumen,
    });
  }));

  router.post('/preguntar', asincrono(async (req, res) => {
    const hoy = hoyColombia();
    const quienGasta = req.pagador;
    const objetivo = req.yo;
    const vistaComo = Boolean(req.lip.vistaPrevia);
    if (!puedePreguntar(quienGasta)) {
      return res.status(403).json({ error: 'Tu cuenta no tiene el chat habilitado. Pídeselo al súper admin.' });
    }
    const pregunta = typeof req.body?.pregunta === 'string' ? req.body.pregunta.trim() : '';
    if (!pregunta) return res.status(400).json({ error: 'Escribe una pregunta.', cupo: await cupo(quienGasta, hoy) });
    if (pregunta.length > MAX_PREGUNTA) {
      return res.status(400).json({ error: `La pregunta supera los ${MAX_PREGUNTA} caracteres.`, cupo: await cupo(quienGasta, hoy) });
    }

    // Campañas (decisiones del 7 dic): el súper admin en su propia cuenta y quien tenga el área Marketing
    // en hub (como Santiago), sea cual sea su rol. Los demás usuarios tienen todo el marketing bloqueado.
    // El Preview User se comporta como la persona previsualizada: el de alguien de Marketing ve campañas,
    // el de cualquier otro no, aunque lo use un súper admin. Los costos siguen bloqueados para todos.
    const veCampanas = (objetivo.rol === 'superadmin' && !vistaComo) || objetivo.marketing === true;
    // Quien ve campañas ve también los costos (7 dic, noche: el líder de marketing pregunta cualquier cosa).
    // Cómo está construido Lip o hub: solo el súper admin en su propia cuenta (Bryan y Felipe).
    const veConstruccion = objetivo.rol === 'superadmin' && !vistaComo;

    // Blindaje (P25): se rechaza aquí, sin llamar a Gemini. No gasta tokens ni cupo,
    // y queda anotada en "Preguntas fuera de tema" del súper admin con el motivo.
    const ctxDashRaw = req.body && req.body.dashboard && typeof req.body.dashboard === 'object' ? req.body.dashboard : null;
    const textoBlindaje = ctxDashRaw && typeof ctxDashRaw.promptOriginal === 'string'
      ? `${ctxDashRaw.promptOriginal} ${pregunta}` : pregunta;
    const marketing = revisarMarketing(textoBlindaje, { campanas: veCampanas });
    const construccion = marketing.bloqueada ? marketing : revisarConstruccion(textoBlindaje, { permitido: veConstruccion });
    if (construccion.bloqueada) {
      const motivo = marketing.bloqueada ? 'marketing' : 'construccion';
      await estado.registrarRechazo({ dia: hoy, uid: quienGasta.id, como: vistaComo ? objetivo.id : null, pregunta, motivo });
      log.log(`[lip] [${motivo} bloqueado] ${quienGasta.id}: ${paraLog(pregunta)}`);
      return res.json({ respuesta: construccion.mensaje, fueraDeTema: true, simulada: false, cupo: await cupo(quienGasta, hoy) });
    }

    const respuestaTope = async () => res.status(429).json({
      error: 'Lip alcanzó el máximo de preguntas de hoy para toda la empresa. Vuelve a intentarlo mañana.',
      cupo: await cupo(quienGasta, hoy),
    });
    // Revisión rápida para no leer datos en vano. La que cuenta es la reserva de abajo (con candado en la base).
    const tope = await topeGlobal();
    if (tope != null && (await estado.totalUsadas(hoy)) >= tope) return respuestaTope();

    // Modo dashboard declarativo: solo cuando el usuario lo pide explícitamente, responde una aclaración o ajusta un borrador.
    // El permiso de Tickets se consulta solo si la pregunta puede ser un dashboard (en el chat normal no se usa).
    const posibleDashboard = Boolean(ctxDashRaw && (ctxDashRaw.tipo === 'aclaracion' || ctxDashRaw.tipo === 'ajuste'))
      || esPeticionDashboard(pregunta);
    const veTickets = posibleDashboard
      && (veConstruccion || await permisoMenu(consulta, objetivo.id, 'crm_tickets').catch(() => false));
    const perfilDash = perfilAccesoDashboard(objetivo, { vistaPrevia: vistaComo, veTickets });
    let contextoDashboard = null;
    if (ctxDashRaw && (ctxDashRaw.tipo === 'aclaracion' || ctxDashRaw.tipo === 'ajuste')) {
      const promptOriginal = typeof ctxDashRaw.promptOriginal === 'string' ? ctxDashRaw.promptOriginal.trim().slice(0, MAX_PREGUNTA) : '';
      let borrador = null;
      if (ctxDashRaw.tipo === 'ajuste' && ctxDashRaw.borrador) {
        const valBorrador = validarEspecificacion(ctxDashRaw.borrador, perfilDash);
        if (valBorrador.ok) borrador = valBorrador.spec;
      }
      if (ctxDashRaw.tipo === 'aclaracion' || borrador) {
        contextoDashboard = { tipo: ctxDashRaw.tipo, promptOriginal, borrador };
      }
    }
    const modoDashboard = Boolean(contextoDashboard) || esPeticionDashboard(pregunta);

    // Se puede preguntar por cualquier grupo o compañero: van los datos de todos. También un asesor (u otro rol
    // que no es líder): su panel muestra solo sus cifras, pero en el chat pregunta por sus compañeros (8 dic).
    const todos = await datos.obtenerDatos(hoy);
    prepararEstimado(todos, hoy, objetivo);

    if (modoDashboard) {
      const catalogo = catalogoParaPrompt(perfilDash);
      const permitirAclarar = !contextoDashboard;
      const { system, prompt } = construirPromptDashboard({
        usuario: objetivo,
        hoy,
        corte: todos.corte,
        catalogo,
        gruposDisponibles: datos.grupos(todos),
        pregunta,
        contextoDashboard,
        permitirAclarar,
        campanas: veCampanas,
        tecnico: veConstruccion,
      });
      const estimado = Math.round(costos.estimarCosto(estimarTokens(system, prompt)) * 1e6) / 1e6;
      const limite = await limiteDe(quienGasta);
      if (!(await estado.reservar(quienGasta.id, hoy, await topeGlobal()))) return respuestaTope();
      if (!(await estado.reservarGasto(quienGasta.id, hoy, limite, estimado))) {
        await estado.devolver(quienGasta.id, hoy);
        let error;
        if (limite === 0) error = 'Tu cuenta no tiene cupo habilitado por ahora.';
        else if (estimado > limite) error = 'Tu cupo del mes es menor de lo que cuesta una consulta. Pide al súper admin que lo suba.';
        else error = 'Ya usaste tu cupo de este mes. Se renueva el día 1 a medianoche (hora de Colombia).';
        return res.status(429).json({ error, cupo: await cupo(quienGasta, hoy) });
      }

      let r;
      let salida;
      try {
        r = await preguntarGemini({
          system, prompt, pregunta, generationConfig: GENERACION_DASHBOARD, tipo: 'dashboard',
          contextoDashboard, permitirAclarar,
        });
        salida = interpretarRespuestaDashboard(r.respuesta);
      } catch (e) {
        await estado.ajustarGasto(quienGasta.id, hoy, -estimado);
        await estado.devolver(quienGasta.id, hoy);
        log.error(`[lip] [dashboard] ${quienGasta.id}: ${e.message}`);
        const sinConfig = e.codigo === 'SIN_CONFIG';
        return res.status(sinConfig ? 503 : 502).json({
          error: `${sinConfig ? e.message : 'No se pudo generar el dashboard con Gemini.'} Esta consulta no se descontó.`,
          cupo: await cupo(quienGasta, hoy),
        });
      }
      await estado.ajustarGasto(quienGasta.id, hoy, (r.costo || 0) - estimado);
      if (r.uso) {
        log.log(`[lip] [gemini] [dashboard] ${quienGasta.id}${vistaComo ? ` (como ${objetivo.id})` : ''}: ${r.uso.promptTokenCount || '?'} tokens de entrada, `
          + `${r.uso.candidatesTokenCount || '?'} de salida, ${r.uso.thoughtsTokenCount || 0} de razonamiento · US$${(r.costo || 0).toFixed(5)}`);
      }
      if (!salida.enAlcance) {
        await estado.registrarRechazo({ dia: hoy, uid: quienGasta.id, como: vistaComo ? objetivo.id : null, pregunta });
        log.log(`[lip] [dashboard fuera de tema] ${quienGasta.id}: ${paraLog(pregunta)}`);
        return res.json({ respuesta: salida.respuesta, fueraDeTema: true, simulada: Boolean(r.simulada), cupo: await cupo(quienGasta, hoy) });
      }
      if (salida.modo === 'aclarar') {
        return res.json({
          respuesta: salida.respuesta,
          fueraDeTema: false,
          simulada: Boolean(r.simulada),
          cupo: await cupo(quienGasta, hoy),
          aclaracion: {
            pregunta: salida.preguntaAclaracion,
            opciones: salida.opciones,
            promptOriginal: pregunta,
          },
        });
      }
      if (salida.modo === 'sin_dato') {
        const revision = guardarParaRevision(quienGasta, { pregunta, respuesta: salida.respuesta, lider: objetivo, vistaPrevia: vistaComo });
        return res.json({
          respuesta: salida.respuesta,
          fueraDeTema: false,
          simulada: Boolean(r.simulada),
          cupo: await cupo(quienGasta, hoy),
          revision,
        });
      }

      const validacion = validarEspecificacion(salida.especificacion, perfilDash);
      if (!validacion.ok) {
        if (validacion.bloqueadoPorRol) {
          await estado.registrarRechazo({ dia: hoy, uid: quienGasta.id, como: vistaComo ? objetivo.id : null, pregunta, motivo: 'marketing' });
          return res.json({ respuesta: validacion.error, fueraDeTema: true, simulada: Boolean(r.simulada), cupo: await cupo(quienGasta, hoy) });
        }
        return res.json({ respuesta: validacion.error, fueraDeTema: false, simulada: Boolean(r.simulada), cupo: await cupo(quienGasta, hoy) });
      }

      const datosDashboard = await ejecutarDashboard(validacion.spec, perfilDash, {
        todos, hoy, dbLectura: datos.usaBase() ? poolLectura() : null,
      });
      const promptOrigen = (contextoDashboard && contextoDashboard.promptOriginal) || pregunta;
      // En Preview User no se guarda: no se crea código.
      const codigo = vistaComo ? null
        : guardarBorradorDashboard(objetivo.id, { promptOrigen, especificacion: validacion.spec, datos: datosDashboard });
      return res.json({
        respuesta: salida.respuesta,
        fueraDeTema: false,
        simulada: Boolean(r.simulada),
        cupo: await cupo(quienGasta, hoy),
        dashboard: {
          promptOrigen,
          especificacion: validacion.spec,
          datos: datosDashboard,
          puedeGuardar: !vistaComo,
          codigo,
        },
      });
    }

    // Nombres de los team leaders, para no confundirlos con asesores. Los usuarios de Lip con otro rol
    // (por ejemplo un asesor con chat) no van aquí: su nombre sí es el de un asesor de los datos.
    const otrosNombres = (await usuarios.todos()).filter((u) => u.rolHub === 'team_leader').map((l) => l.nombre);
    // campanas: cifras por cuenta y campaña; solo para el súper admin y el área Marketing, y solo viajan a
    // Gemini si la pregunta las pide (contexto-pregunta.js). A los demás usuarios nunca se les envían.
    const contexto = contextoParaPregunta(contextoParaGemini(todos, hoy), pregunta,
      { otrosNombres, campanas: veCampanas ? todos.campanas?.filas : undefined });
    const { system, prompt } = construirPrompt({
      usuario: objetivo, hoy, contexto, pregunta, campanas: veCampanas, tecnico: veConstruccion, noLider: soloSusDatos(objetivo),
    });
    // Redondeado igual que el gasto guardado: si no, reservar y devolver el estimado dejaba US$0,000001 cobrado aunque fallara.
    const estimado = Math.round(costos.estimarCosto(estimarTokens(system, prompt)) * 1e6) / 1e6;
    const limite = await limiteDe(quienGasta);

    // Primero la pregunta contra el tope global y luego el dinero contra el límite del mes.
    // Las dos reservas son atómicas en la base: varias preguntas a la vez no pueden pasarse.
    if (!(await estado.reservar(quienGasta.id, hoy, await topeGlobal()))) return respuestaTope();
    if (!(await estado.reservarGasto(quienGasta.id, hoy, limite, estimado))) {
      await estado.devolver(quienGasta.id, hoy);
      let error;
      if (limite === 0) error = 'Tu cuenta no tiene cupo habilitado por ahora.';
      else if (estimado > limite) error = 'Tu cupo del mes es menor de lo que cuesta una pregunta. Pide al súper admin que lo suba.';
      else error = 'Ya usaste tu cupo de este mes. Se renueva el día 1 a medianoche (hora de Colombia).';
      return res.status(429).json({ error, cupo: await cupo(quienGasta, hoy) });
    }

    let r;
    let salida;
    try {
      r = await preguntarGemini({ system, prompt, pregunta, generationConfig: GENERACION_PREGUNTA });
      // Si el JSON no es válido, lanza error y se trata como fallo (no se descuenta).
      salida = interpretarRespuesta(r.respuesta);
    } catch (e) {
      await estado.ajustarGasto(quienGasta.id, hoy, -estimado);
      await estado.devolver(quienGasta.id, hoy);
      log.error(`[lip] [preguntar] ${quienGasta.id}: ${e.message}`);
      const sinConfig = e.codigo === 'SIN_CONFIG';
      return res.status(sinConfig ? 503 : 502).json({
        error: `${sinConfig ? e.message : 'No se pudo obtener respuesta de Gemini.'} Esta pregunta no se descontó.`,
        cupo: await cupo(quienGasta, hoy),
      });
    }
    // Fuera de tema también se descuenta: Gemini cobró por leer la pregunta.
    await estado.ajustarGasto(quienGasta.id, hoy, (r.costo || 0) - estimado);
    if (r.uso) {
      log.log(`[lip] [gemini] ${quienGasta.id}${vistaComo ? ` (como ${objetivo.id})` : ''}: ${r.uso.promptTokenCount || '?'} tokens de entrada, `
        + `${r.uso.candidatesTokenCount || '?'} de salida, ${r.uso.thoughtsTokenCount || 0} de razonamiento · US$${(r.costo || 0).toFixed(5)}`);
    }
    if (!salida.enAlcance) {
      await estado.registrarRechazo({ dia: hoy, uid: quienGasta.id, como: vistaComo ? objetivo.id : null, pregunta });
      log.log(`[lip] [fuera de tema] ${quienGasta.id}: ${paraLog(pregunta)}`);
    }
    // Sin dato: se guarda la pregunta y la respuesta en el servidor y la pantalla recibe solo un código
    // para mandarla a revisión. Así el ticket lleva lo que de verdad se preguntó y respondió.
    const revision = salida.enAlcance && salida.sinDato
      ? guardarParaRevision(quienGasta, { pregunta, respuesta: salida.respuesta, lider: objetivo, vistaPrevia: vistaComo })
      : null;
    return res.json({
      respuesta: salida.respuesta, fueraDeTema: !salida.enAlcance, simulada: Boolean(r.simulada), cupo: await cupo(quienGasta, hoy),
      revision,
    });
  }));

  // Manda a la bandeja de Tickets de hub una pregunta que Lip no pudo responder.
  // Cuerpo: { revision: código que dio /preguntar, comentario?: texto opcional del líder }.
  router.post('/revision', asincrono(async (req, res) => {
    const codigo = typeof req.body?.revision === 'string' ? req.body.revision : '';
    const clave = `${req.pagador.id}:${codigo}`;
    const caso = codigo && paraRevision.get(clave);
    if (!caso) return res.status(410).json({ error: 'Esa respuesta ya no está disponible para enviar. Vuelve a hacer la pregunta.' });
    const comentario = typeof req.body?.comentario === 'string' ? req.body.comentario.trim().slice(0, 1000) : '';
    const t = await crearTicket(consulta, {
      origen: 'lip',
      descripcion: comentario || `Lip no encontró la respuesta a: "${caso.pregunta}"`,
      detalle: {
        pregunta: caso.pregunta,
        respuesta: caso.respuesta,
        lider: caso.lider.nombre,
        grupo: caso.lider.grupo || null,
        ...(caso.vistaPrevia ? { vista_previa: true } : {}),
        ...(comentario ? { comentario } : {}),
      },
      usuario: { id: req.pagador.id, nombre: req.pagador.nombre },
      seccion: 'Lip',
    });
    paraRevision.delete(clave);
    log.log(`[lip] [revision] ticket #${t.id} de ${req.pagador.id}`);
    return res.json({ ok: true, id: t.id });
  }));

  /* ---------- historial privado de dashboards guardados (foto congelada por usuario) ---------- */

  const conChat = (req, res, next) => {
    if (!puedePreguntar(req.pagador)) {
      return res.status(403).json({ error: 'Tu cuenta no tiene el chat de Lip habilitado para gestionar dashboards.' });
    }
    return next();
  };

  router.get('/dashboards', conChat, asincrono(async (req, res) => {
    if (req.lip.vistaPrevia) {
      return res.json({ dashboards: [], total: 0, limite: MAX_DASHBOARDS_POR_USUARIO, vistaPrevia: true });
    }
    const dashboards = await estado.listarDashboards(req.yo.id);
    return res.json({ dashboards, total: dashboards.length, limite: MAX_DASHBOARDS_POR_USUARIO, vistaPrevia: false });
  }));

  router.get('/dashboards/:id', conChat, asincrono(async (req, res) => {
    if (req.lip.vistaPrevia) {
      return res.status(403).json({ error: 'En vista previa no se puede abrir el historial privado de otro usuario.' });
    }
    const dashboard = await estado.obtenerDashboard(req.yo.id, req.params.id);
    if (!dashboard) return res.status(404).json({ error: 'Dashboard no encontrado en tu historial.' });
    return res.json({ dashboard });
  }));

  router.post('/dashboards', conChat, asincrono(async (req, res) => {
    if (req.lip.vistaPrevia) {
      return res.status(403).json({ error: 'En vista previa no se pueden guardar dashboards en el historial de otro usuario.' });
    }
    const cuerpo = req.body || {};
    // Se guarda la foto que calculó el servidor al generar el dashboard (el código que dio /preguntar),
    // nunca cifras ni especificación enviadas por el navegador.
    const codigo = typeof cuerpo.codigo === 'string' ? cuerpo.codigo : '';
    const clave = `${req.yo.id}:${codigo}`;
    const borrador = codigo && borradoresDashboard.get(clave);
    if (!borrador || Date.now() - borrador.en > VIGENCIA_BORRADOR_MS) {
      if (borrador) borradoresDashboard.delete(clave);
      return res.status(410).json({ error: 'Este dashboard ya no está disponible para guardar. Vuelve a generarlo.' });
    }
    // Se revisa otra vez contra los permisos de hoy, por si cambiaron desde que se generó.
    const veTickets = req.yo.rol === 'superadmin' || await permisoMenu(consulta, req.yo.id, 'crm_tickets').catch(() => false);
    const perfil = perfilAccesoDashboard(req.yo, { vistaPrevia: false, veTickets });
    const val = validarEspecificacion(borrador.especificacion, perfil);
    if (!val.ok) {
      return res.status(val.bloqueadoPorRol ? 403 : 400).json({ error: val.error });
    }
    const titulo = (typeof cuerpo.titulo === 'string' && cuerpo.titulo.trim()) || val.spec.titulo;
    const descripcion = (typeof cuerpo.descripcion === 'string' && cuerpo.descripcion.trim())
      || (borrador.datos.subtitulo || val.spec.subtitulo || '');
    const guardado = await estado.guardarDashboard(req.yo.id, {
      titulo,
      descripcion,
      promptOrigen: borrador.promptOrigen,
      especificacion: val.spec,
      datos: borrador.datos,
    });
    borradoresDashboard.delete(clave);
    return res.status(201).json({ dashboard: guardado });
  }));

  router.delete('/dashboards/:id', conChat, asincrono(async (req, res) => {
    if (req.lip.vistaPrevia) {
      return res.status(403).json({ error: 'En vista previa no se pueden borrar dashboards del historial de otro usuario.' });
    }
    const borrado = await estado.borrarDashboard(req.yo.id, req.params.id);
    if (!borrado) return res.status(404).json({ error: 'Dashboard no encontrado en tu historial.' });
    return res.json({ ok: true });
  }));

  // Reinicio de prueba (solo con LIP_PERMITIR_REINICIO=1): borra preguntas, gasto y comparaciones del panel que se ve.
  router.post('/demo/reiniciar', asincrono(async (req, res) => {
    if (!permitirReinicio()) return res.status(403).json({ error: 'No permitido' });
    await estado.reiniciarUsuario(req.yo.id);
    return res.json({ ok: true });
  }));

  /* ---------- súper admin ---------- */

  router.get('/admin/resumen', asincrono(async (req, res) => {
    if (req.yo.rol !== 'superadmin' || req.lip.vistaPrevia) return res.status(403).json({ error: 'Solo el súper admin puede hacer esto.' });
    const yo = req.yo;
    const hoy = hoyColombia();
    const mesTerminado = mesComparacion(hoy);
    const [todosDatos, todosUsuarios] = await Promise.all([datos.obtenerDatos(hoy), usuarios.todos()]);
    const grupos = datos.grupos(todosDatos);
    const contexto = contextoParaGemini(todosDatos, hoy);
    const caracteres = JSON.stringify(contextoParaPregunta(contexto, '')).length; // pregunta típica
    const lideres = todosUsuarios.filter((u) => u.rol === 'lider');
    const { system } = construirPrompt({ usuario: yo, hoy, contexto, pregunta: '' });
    prepararEstimado(todosDatos, hoy, yo);
    const corte = diaReportado(hoy, todosDatos);
    const nombreDe = new Map(todosUsuarios.map((u) => [u.id, u.nombre]));
    // Cada sección se envía solo si este súper admin tiene su fila en Sí en Usuarios y Accesos (null = sin acceso).
    const p = yo.permisos;
    const resumenCostosAdmin = await costos.resumenCostos(hoy);
    const cuposUsuarios = await Promise.all(todosUsuarios.map(async (u) => ({
      u,
      chat: puedePreguntar(u),
      cupo: await cupo(u, hoy),
    })));
    const conChatLista = cuposUsuarios.filter((x) => x.chat);
    const conLimite = cuposUsuarios.filter((x) => x.cupo.limite != null && x.cupo.limite > 0);
    const ultimos7 = resumenCostosAdmin?.ultimos7 || [];
    const preguntas7 = ultimos7.reduce((s, d) => s + (Number(d.preguntas) || 0), 0);
    const preguntasHoyAdmin = await estado.totalUsadas(hoy);
    const topeGlobalAdmin = await topeGlobal();
    const gastoPromedioMes = conChatLista.length
      ? Math.round((conChatLista.reduce((s, x) => s + (Number(x.cupo.gastado) || 0), 0) / conChatLista.length) * 10000) / 10000
      : 0;
    const cupoPromedioUsado = conLimite.length
      ? Math.round((conLimite.reduce((s, x) => s + Math.min(100, (x.cupo.gastado / x.cupo.limite) * 100), 0) / conLimite.length) * 10) / 10
      : 0;

    let ticketsPorResolver = { disponible: false, total: 0, pendientes: 0, enRevision: 0, urgentes: 0, deLip: 0 };
    try {
      const rt = await consulta(
        `SELECT
           count(*) FILTER (WHERE estado = 'pendiente')::int AS pendientes,
           count(*) FILTER (WHERE estado = 'en_revision')::int AS en_revision,
           count(*) FILTER (WHERE estado IN ('pendiente', 'en_revision') AND urgente)::int AS urgentes,
           count(*) FILTER (WHERE estado IN ('pendiente', 'en_revision') AND origen = 'lip')::int AS de_lip
         FROM tickets`
      );
      const ft = rt && rt.rows && rt.rows[0];
      if (ft) {
        const pendientesT = Number(ft.pendientes) || 0;
        const enRevisionT = Number(ft.en_revision) || 0;
        ticketsPorResolver = {
          disponible: true,
          total: pendientesT + enRevisionT,
          pendientes: pendientesT,
          enRevision: enRevisionT,
          urgentes: Number(ft.urgentes) || 0,
          deLip: Number(ft.de_lip) || 0,
        };
      }
    } catch (e) {
      // La tarjeta muestra "No se pudo consultar la bandeja de tickets"; el motivo queda en el registro.
      log.error('[lip] [admin] no se pudo consultar la bandeja de tickets:', e && e.message);
    }

    const modoG = modoGemini();
    const faltanCostosAds = Array.isArray(todosDatos.campanas?.faltanCostos) ? todosDatos.campanas.faltanCostos : [];
    const tarjetasAdmin = {
      usuariosPromedio: {
        activos: todosUsuarios.length,
        conChat: conChatLista.length,
        preguntasHoy: preguntasHoyAdmin,
        preguntasPromedioDia: ultimos7.length ? Math.round((preguntas7 / ultimos7.length) * 10) / 10 : 0,
        gastoPromedioMes,
        cupoPromedioUsado,
      },
      ticketsPorResolver,
      servicios: {
        base: {
          ok: todosDatos.fuente === 'base' && !todosDatos.error,
          estado: todosDatos.fuente === 'base' ? (todosDatos.error ? 'aviso' : 'ok') : 'prueba',
          etiqueta: todosDatos.fuente === 'base' ? (todosDatos.error ? 'Con aviso' : 'Conectada') : 'Modo prueba',
          detalle: todosDatos.error || (corte ? `Datos hasta el ${fechaLarga(corte)}` : 'Todavía sin datos'),
        },
        gemini: {
          ok: modoG === 'n8n',
          estado: modoG === 'n8n' ? 'ok' : (modoG === 'simulado' ? 'prueba' : 'aviso'),
          etiqueta: modoG === 'n8n' ? 'Conectado (n8n)' : (modoG === 'simulado' ? 'Simulado' : 'Sin configurar'),
          detalle: topeGlobalAdmin == null
            ? `${preguntasHoyAdmin} preguntas hoy (sin tope)`
            : `${preguntasHoyAdmin} de ${topeGlobalAdmin} preguntas hoy`,
        },
        ads: {
          ok: Boolean(todosDatos.campanas) && faltanCostosAds.length === 0,
          estado: !todosDatos.campanas ? 'aviso' : (faltanCostosAds.length ? 'aviso' : 'ok'),
          etiqueta: !todosDatos.campanas ? 'Sin datos' : (faltanCostosAds.length ? 'Parcial' : 'Activos'),
          detalle: !todosDatos.campanas
            ? 'No se cargaron campañas ni Ads'
            : (faltanCostosAds.length ? faltanCostosAds.join(' · ') : 'Google Ads y Meta Ads cargados'),
        },
      },
    };

    const respuesta = {
      hoy,
      yo: yo.id,
      permisos: p,
      grupos,
      tarjetasAdmin,
      lideres: !p.lideres ? null : await Promise.all(lideres.map(async (l) => ({
        ...(await publico(l)),
        correo: l.correo,
        // Sin grupo (líder de marketing) ve toda la empresa: cuentan todos los asesores activos.
        asesores: todosDatos.asesores.filter((a) => (!l.grupo || a.grupo === l.grupo) && a.activo !== false).length,
        // Límite mensual y gasto del mes (se editan y reinician desde la tarjeta del líder).
        limitePredeterminado: l.limite,
        limitePersonalizado: (await estado.limitePersonalizado(l.id)) !== undefined,
        chat: puedePreguntar(l),
        cupo: await cupo(l, hoy),
        comparaciones: {
          vistas: await estado.comparacionesVistas(l.id),
          pendientes: await estado.comparacionesPendientes(l.id, hoy, mesTerminado),
        },
      }))),
      // Gasto del mes de cada cuenta con chat (súper admin y líderes con la casilla marcada).
      conChat: !p.costos ? null : await Promise.all(todosUsuarios.filter((x) => puedePreguntar(x)).map(async (x) => ({
        ...(await publico(x)),
        limitePredeterminado: x.limite,
        limitePersonalizado: (await estado.limitePersonalizado(x.id)) !== undefined,
        cupo: await cupo(x, hoy),
      }))),
      construccion: {
        costos: p.costos ? resumenCostosAdmin : null,
        rechazos: !p.rechazos ? null : {
          hoy: await estado.rechazosDelDia(hoy),
          recientes: (await estado.rechazosRecientes(20)).map((x) => ({
            fecha: x.fecha,
            pregunta: x.pregunta,
            quien: nombreDe.get(x.uid) || `Usuario ${x.uid}`,
            como: x.como ? (nombreDe.get(x.como) || `Usuario ${x.como}`) : null,
            motivo: x.motivo === 'marketing' ? 'marketing' : 'tema',
          })),
        },
      },
    };
    if (p.construccion) {
      Object.assign(respuesta.construccion, {
        datos: {
          origen: todosDatos.fuente === 'base' ? 'Base de hub (conexión de solo lectura)' : 'De prueba (sintéticos, siempre los mismos para cada fecha)',
          real: todosDatos.fuente === 'base',
          asesores: todosDatos.asesores.filter((a) => a.activo !== false).length,
          inactivos: todosDatos.asesores.filter((a) => a.activo === false).length,
          desde: todosDatos.desde,
          hasta: todosDatos.hasta,
          diaReportado: corte,
          cargas: todosDatos.cargas,
          diasSinLlamadas: (todosDatos.diasSinLlamadas || []).slice(-10),
          error: todosDatos.error || null,
          reglaVenta: 'Productos de las órdenes por fecha de venta, sin filtrar por estado, igual que Team Sales (comprobado contra la base el 1 dic)',
        },
        gemini: {
          modo: modoGemini(),
          ruta: 'hub → webhook de n8n → Vertex AI (Gemini)',
          caracteresPorPregunta: caracteres,
          tokensAproxPorPregunta: Math.round(caracteres / 3),
          topeGlobal: await topeGlobal(),
          topePredeterminado: topeEnv(),
          topePersonalizado: (await estado.topeGuardado()) !== undefined,
          preguntasHoy: await estado.totalUsadas(hoy),
        },
        analisis: await analisisIa.estadoAnalisis(corte, grupos),
        reglas: [
          'Lip usa la sesión de hub. Entran los team leaders, cualquier otro usuario (asesor, supervisor…) al que se le dé "Entrar a Lip" o "Chat con Gemini" en "Usuarios y Accesos → Accesos" (aparece solo en Usuarios activos) y, como súper admin, solo los administradores de Gestión de Leads cuyo id está en la variable LIP_SUPERADMINS; rol_global no cuenta. A un administrador de hub que no está en esa variable, o a un supervisor, se le da con una excepción propia (Personalizar), no con la plantilla de su rol.',
          'Asesores, supervisores y cualquier otro rol que no sea team leader (salvo el área Marketing) ven en su panel solo sus propias cifras (sin alertas); en el chat sí pueden preguntar por sus compañeros, como un líder. Usan Lip en su panel de asesor (/leads-user).',
          'Lip va de primero en el menú y es lo primero que se abre al iniciar sesión para todo el que tenga acceso, sea cual sea su rol.',
          'Cada team leader ve, al entrar, solo su grupo (el de su lead_rep en hub; sin grupo, como el líder de marketing, ve toda la empresa) y solo las tarjetas que tiene en Sí en "Usuarios y Accesos → Accesos" (sección Lip). El chat lo usa quien tenga "Chat con Gemini" en Sí (de fábrica, solo los súper admin).',
          'Marketing: el súper admin y quien tenga el área Marketing en hub preguntan todo el marketing: campañas (con su nombre de hub y el original de FastGem) y costos (inversión, clics, impresiones y resultados de Google Ads y Meta Ads, con las consultas del tablero Marketing). Los demás tienen el marketing bloqueado, salvo los Meta Leads por asesor, grupo o periodo. Redactar anuncios está fuera para todos.',
          'Cómo está construido Lip o hub (instrucciones, consultas, tablas, código, modelo, n8n): solo lo pregunta el súper admin en su propia cuenta. A los demás se les rechaza sin llamar a Gemini y queda en "Preguntas fuera de tema" con el motivo.',
          'Con el Preview User de hub se ve el panel del líder; las preguntas se cobran al administrador y no se marca nada como visto para el líder.',
          'Las cifras salen de la base de hub y las calcula el código; no gastan dinero. El análisis de las alertas lo escribe Gemini una vez al día por grupo; si Gemini no responde, se usan plantillas.',
          'Ventas = productos de todas las órdenes por fecha de venta, sin filtrar por estado (como Team Sales). Clientes = número de órdenes. Comprobado contra la base el 1 dic: da lo mismo que Team Sales.',
          'Conversión = ventas ÷ llamadas contestadas (como Team Sales). Asistió = 1 o más llamadas contestadas; con 0 cuenta como ausente.',
          'Los datos se muestran hasta el último día ya cargado en hub (día de corte). Un día sin ninguna llamada cargada no genera alertas.',
          'El cierre del mes sale cuando su último día ya está cargado, y es preliminar: las cancelaciones pueden bajarlo después.',
          'El chat solo responde sobre el trabajo del equipo. Si Gemini marca una pregunta como fuera de tema, se muestra un mensaje fijo, se descuenta lo que costó y queda en "Preguntas fuera de tema". Las de costos de marketing (inversión, presupuesto, costo por lead, ROI, clics, impresiones) se rechazan antes de llamar a Gemini.',
          'Cuentas y campañas (desde el 7 dic): el chat responde ventas (FASTGEM), leads (FASTGEM LEADS y META LEADS) y llamadas contestadas (RING CENTRAL) por cuenta y campaña, con las mismas consultas de esos tableros de hub. Lip solo consulta: no cambia datos.',
          'Cada pregunta descuenta su costo real (tokens que informa Gemini × precios de la tarjeta "Costo de Gemini"). Si Gemini o n8n fallan, no se descuenta nada. El cupo de cada líder es mensual (de fábrica US$1 al mes) y se reinicia el día 1 a medianoche, hora de Colombia.',
          'Comparación diaria: siempre. Semanal: la primera vez y luego cada 7 días. Mensual: una vez por cada mes terminado.',
          'Los permisos de Lip son filas de la matriz de "Usuarios y Accesos → Accesos": plantilla por rol (Administrador = súper admin, Team Leader = líder) y excepciones por persona. Los cambia cualquier administrador de hub, como el resto de la matriz.',
        ],
        instruccion: system,
      });
    }
    res.json(respuesta);
  }));

  router.post('/admin/analisis/regenerar', conPermiso('construccion'), asincrono(async (req, res) => {
    await analisisIa.regenerar();
    auditar(req, 'regeneró el análisis del día');
    res.json({ ok: true });
  }));

  router.post('/admin/lideres/:id/reiniciar', conPermiso('lideres'), asincrono(async (req, res) => {
    const lider = await usuarios.buscar(req.params.id);
    if (!lider || lider.rol !== 'lider') return res.status(404).json({ error: 'Líder no encontrado.' });
    const hoy = hoyColombia();
    const gastado = await estado.gastoDe(lider.id, hoy);
    await estado.reiniciarGasto(lider.id, hoy);
    auditar(req, `reinició el cupo del usuario ${lider.id} (llevaba ${dolares(gastado)} este mes)`);
    return res.json({ ok: true });
  }));

  // Cambia el límite mensual de un usuario. Cuerpo: { limite: número | null } o { restaurar: true }.
  router.put('/admin/lideres/:id/limite', conPermiso('costos'), asincrono(async (req, res) => {
    const u = await usuarios.buscar(req.params.id);
    if (!u) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const antes = await limiteDe(u);
    if (req.body?.restaurar === true) {
      await estado.fijarLimite(u.id, undefined);
      const despues = await limiteDe(u);
      auditar(req, `restauró el límite del usuario ${u.id}: ${dolares(antes)} → ${dolares(despues)} (de fábrica)`);
      return res.json({ ok: true, limite: despues });
    }
    const valor = leerDolares(req.body?.limite);
    if (valor === undefined) return res.status(400).json({ error: 'El límite debe ser un valor en dólares entre 0 y 1000, o vacío para "sin límite".' });
    await estado.fijarLimite(u.id, valor === u.limite ? undefined : valor);
    const despues = await limiteDe(u);
    auditar(req, `cambió el límite del usuario ${u.id}: ${dolares(antes)} → ${dolares(despues)}`);
    return res.json({ ok: true, limite: despues });
  }));

  // Cambia el tope diario global. Cuerpo: { tope: número | null } o { restaurar: true }.
  router.put('/admin/tope', conPermiso('construccion'), asincrono(async (req, res) => {
    const antes = await topeGlobal();
    if (req.body?.restaurar === true) {
      await estado.fijarTopeGlobal(undefined);
      const despues = await topeGlobal();
      auditar(req, `restauró el tope diario: ${textoTope(antes)} → ${textoTope(despues)}`);
      return res.json({ ok: true, tope: despues });
    }
    const valor = leerLimite(req.body?.tope);
    if (valor === undefined || valor === 0) return res.status(400).json({ error: 'El tope debe ser un número entero entre 1 y 1000, o vacío para "sin tope".' });
    await estado.fijarTopeGlobal(valor === topeEnv() ? undefined : valor);
    const despues = await topeGlobal();
    auditar(req, `cambió el tope diario: ${textoTope(antes)} → ${textoTope(despues)}`);
    return res.json({ ok: true, tope: despues });
  }));

  // Cambia los precios por millón de tokens (USD). Cuerpo: { entrada, salida, cache? } o { restaurar: true }.
  // Aplican a las llamadas que vengan después; lo ya registrado conserva su costo.
  router.put('/admin/precios', conPermiso('costos'), asincrono(async (req, res) => {
    const antes = costos.precios();
    if (req.body?.restaurar === true) {
      await costos.fijarPrecios(null);
      auditar(req, `restauró los precios: ${textoPrecios(antes)} → ${textoPrecios(costos.precios())}`);
      return res.json({ ok: true, precios: costos.precios() });
    }
    const leer = (v) => {
      if (v === '' || v == null) return undefined;
      if (!esNumeroOTexto(v)) return NaN;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : NaN;
    };
    const entrada = leer(req.body?.entrada);
    const salida = leer(req.body?.salida);
    let cache = leer(req.body?.cache);
    if (entrada === undefined || salida === undefined || Number.isNaN(entrada) || Number.isNaN(salida) || Number.isNaN(cache)) {
      return res.status(400).json({ error: 'Escribe los precios en dólares por millón de tokens (números entre 0 y 1000).' });
    }
    if (cache === undefined) cache = Math.round(entrada * 0.1 * 10000) / 10000;
    await costos.fijarPrecios({ entrada, salida, cache });
    auditar(req, `cambió los precios: ${textoPrecios(antes)} → ${textoPrecios(costos.precios())}`);
    return res.json({ ok: true, precios: costos.precios() });
  }));

  router.use((req, res) => res.status(404).json({ error: 'No encontrado' }));

  // Errores de Lip: siempre JSON y sin detalles internos.
  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && (err.status < 500 || err.publico) ? err.status : 500;
    if (status === 500) log.error(`[lip] [error] ${req.method} ${req.baseUrl}${req.path}: ${err.stack || err.message}`);
    const error = err.publico ? err.message : (status < 500 ? 'Petición no válida.' : 'Ocurrió un error en Lip. Intenta de nuevo.');
    return res.status(status).json({ error });
  });

  router.estado = estado;
  return router;
}

const router = crearRouterLip();
router.crearRouterLip = crearRouterLip;
module.exports = router;
