// Lip: estado propio guardado en el esquema lip (ver lip/esquema.js).
//
// Mismas funciones que src/estado.js de la app aparte, pero:
// - async (van a la base en vez de a un archivo);
// - uid = id de public.usuarios de hub (número), no el id de texto del prototipo;
// - "dia" es AAAA-MM-DD (hora de Colombia) y el mes es AAAA-MM.
// Las operaciones que no deben pasarse de un límite (gasto y tope global) se
// hacen en una sola sentencia o con candado, para que dos envíos a la vez no
// lo superen.

const { crearEsquema } = require('./esquema');

const CAMPOS_CONSUMO = ['llamadas', 'entrada', 'cache', 'salida', 'pensamiento', 'costo', 'estimadas'];
const MAX_RECHAZOS = 200;
const DIAS_CONSUMO = 400;
const MAX_DASHBOARDS_POR_USUARIO = 50;
const MAX_BYTES_DASHBOARD = 1_500_000;
// Candado de la transacción del tope global (número fijo propio de Lip).
const CANDADO_TOPE = 74_105_001;
const CANDADO_DASHBOARDS = 74_200_000;

const mesDe = (dia) => String(dia).slice(0, 7);
const num = (v) => (v == null ? 0 : Number(v));
const iso = (f) => (f instanceof Date ? f.toISOString() : new Date(f).toISOString());

// query(sql, params) -> { rows, rowCount }; transaction(cb) -> cb({ query }) en BEGIN/COMMIT.
function crearEstado({ query, transaction }) {
  let preparado = null;
  // Crea las tablas una sola vez. Si falla, el siguiente intento lo repite.
  function listo() {
    if (!preparado) {
      preparado = crearEsquema(query).catch((e) => { preparado = null; throw e; });
    }
    return preparado;
  }
  const q = async (sql, params) => { await listo(); return query(sql, params); };

  /* ---------- preguntas por día y tope global ---------- */

  async function usadas(uid, dia) {
    const r = await q('SELECT n FROM lip.preguntas_dia WHERE usuario_id = $1 AND dia = $2', [uid, dia]);
    return r.rowCount ? r.rows[0].n : 0;
  }

  async function totalUsadas(dia) {
    const r = await q('SELECT COALESCE(SUM(n), 0)::int AS total FROM lip.preguntas_dia WHERE dia = $1', [dia]);
    return r.rows[0].total;
  }

  // Cuenta una pregunta. tope = tope global del día (null = sin tope).
  // Con candado: dos preguntas a la vez no pueden pasar el tope.
  async function reservar(uid, dia, tope) {
    await listo();
    return transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock($1)', [CANDADO_TOPE]);
      if (tope != null) {
        const t = await tx.query('SELECT COALESCE(SUM(n), 0)::int AS total FROM lip.preguntas_dia WHERE dia = $1', [dia]);
        if (t.rows[0].total >= tope) return false;
      }
      await tx.query(
        `INSERT INTO lip.preguntas_dia (usuario_id, dia, n) VALUES ($1, $2, 1)
         ON CONFLICT (usuario_id, dia) DO UPDATE SET n = lip.preguntas_dia.n + 1`,
        [uid, dia]
      );
      return true;
    });
  }

  // Devuelve la pregunta si la llamada a Gemini falló.
  async function devolver(uid, dia) {
    await q('UPDATE lip.preguntas_dia SET n = n - 1 WHERE usuario_id = $1 AND dia = $2 AND n > 0', [uid, dia]);
  }

  /* ---------- gasto mensual en dólares ---------- */

  async function gastoDe(uid, dia) {
    const r = await q('SELECT usd FROM lip.gasto_mensual WHERE usuario_id = $1 AND mes = $2', [uid, mesDe(dia)]);
    return r.rowCount ? num(r.rows[0].usd) : 0;
  }

  // Aparta el costo estimado antes de llamar a Gemini. No deja pasar si no cabe
  // en lo que queda del mes. limite = null -> sin límite; 0 o menos -> suspendido.
  async function reservarGasto(uid, dia, limite, estimado) {
    if (limite != null && (limite <= 0 || estimado > limite)) return false;
    const r = await q(
      `INSERT INTO lip.gasto_mensual (usuario_id, mes, usd) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id, mes) DO UPDATE SET usd = lip.gasto_mensual.usd + EXCLUDED.usd
       WHERE $4::numeric IS NULL OR lip.gasto_mensual.usd + EXCLUDED.usd <= $4::numeric
       RETURNING usd`,
      [uid, mesDe(dia), estimado, limite]
    );
    return r.rowCount > 0;
  }

  // Corrige con el costo real (real - estimado) o devuelve lo apartado (-estimado). Nunca baja de 0.
  async function ajustarGasto(uid, dia, delta) {
    await q(
      `INSERT INTO lip.gasto_mensual (usuario_id, mes, usd) VALUES ($1, $2, GREATEST(0, $3::numeric))
       ON CONFLICT (usuario_id, mes) DO UPDATE SET usd = GREATEST(0, lip.gasto_mensual.usd + $3::numeric)`,
      [uid, mesDe(dia), delta]
    );
  }

  // "Reiniciar cupo": borra lo gastado en el mes del día dado. No toca comparaciones ni costos.
  async function reiniciarGasto(uid, dia) {
    await q('DELETE FROM lip.gasto_mensual WHERE usuario_id = $1 AND mes = $2', [uid, mesDe(dia)]);
  }

  // Reinicio de prueba (PERMITIR_REINICIO): preguntas, gasto y comparaciones del usuario.
  async function reiniciarUsuario(uid) {
    await listo();
    await transaction(async (tx) => {
      await tx.query('DELETE FROM lip.preguntas_dia WHERE usuario_id = $1', [uid]);
      await tx.query('DELETE FROM lip.gasto_mensual WHERE usuario_id = $1', [uid]);
      await tx.query('DELETE FROM lip.comparaciones_vistas WHERE usuario_id = $1', [uid]);
    });
  }

  /* ---------- comparaciones semanal y mensual ---------- */

  async function comparacionesVistas(uid) {
    const r = await q('SELECT semanal::text AS semanal, mensual FROM lip.comparaciones_vistas WHERE usuario_id = $1', [uid]);
    if (!r.rowCount) return {};
    const v = {};
    if (r.rows[0].semanal) v.semanal = r.rows[0].semanal;
    if (r.rows[0].mensual) v.mensual = r.rows[0].mensual;
    return v;
  }

  // Semanal: la primera vez y luego cada 7 días. Mensual: una vez por cada mes terminado.
  async function comparacionesPendientes(uid, hoy, mesTerminado) {
    const c = await comparacionesVistas(uid);
    const dias = c.semanal ? Math.round((Date.parse(hoy) - Date.parse(c.semanal)) / 86_400_000) : null;
    return {
      semanal: !c.semanal || dias >= 7,
      mensual: c.mensual !== mesTerminado,
    };
  }

  async function marcarComparaciones(uid, mostradas, hoy, mesTerminado) {
    if (!mostradas.semanal && !mostradas.mensual) return;
    await q(
      `INSERT INTO lip.comparaciones_vistas (usuario_id, semanal, mensual) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id) DO UPDATE SET
         semanal = COALESCE(EXCLUDED.semanal, lip.comparaciones_vistas.semanal),
         mensual = COALESCE(EXCLUDED.mensual, lip.comparaciones_vistas.mensual)`,
      [uid, mostradas.semanal ? hoy : null, mostradas.mensual ? mesTerminado : null]
    );
  }

  /* ---------- análisis de alertas (Gemini, uno por grupo y día) ---------- */

  async function analisisDe(dia, grupo = 'todos') {
    const r = await q('SELECT registro FROM lip.analisis WHERE grupo = $1 AND dia = $2', [grupo, dia]);
    return r.rowCount ? r.rows[0].registro : null;
  }

  // registro.dia es el día al que corresponde (AAAA-MM-DD).
  async function guardarAnalisis(registro, grupo = 'todos') {
    await q(
      `INSERT INTO lip.analisis (grupo, dia, registro) VALUES ($1, $2, $3)
       ON CONFLICT (grupo, dia) DO UPDATE SET registro = EXCLUDED.registro, creado = now()`,
      [grupo, registro.dia, JSON.stringify(registro)]
    );
  }

  // "Regenerar análisis" del súper admin.
  async function borrarAnalisis() {
    await q('DELETE FROM lip.analisis');
  }

  /* ---------- permisos y límite de cada usuario ---------- */

  // undefined = usa el de fábrica; null = sin límite; número = ese límite.
  async function limitePersonalizado(uid) {
    const r = await q('SELECT limite_propio, limite_usd FROM lip.usuario_config WHERE usuario_id = $1', [uid]);
    if (!r.rowCount || !r.rows[0].limite_propio) return undefined;
    return r.rows[0].limite_usd == null ? null : num(r.rows[0].limite_usd);
  }

  async function fijarLimite(uid, valor) {
    const propio = valor !== undefined;
    await q(
      `INSERT INTO lip.usuario_config (usuario_id, limite_propio, limite_usd) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id) DO UPDATE SET limite_propio = EXCLUDED.limite_propio,
         limite_usd = EXCLUDED.limite_usd, actualizado = now()`,
      [uid, propio, propio ? valor : null]
    );
  }

  // Casillas guardadas ({ clave: true/false }). Las que falten valen las de fábrica.
  async function permisosGuardados(uid) {
    const r = await q('SELECT permisos FROM lip.usuario_config WHERE usuario_id = $1', [uid]);
    return r.rowCount ? (r.rows[0].permisos || {}) : {};
  }

  // Mezcla las casillas nuevas con las guardadas.
  async function fijarPermisos(uid, cambios) {
    await q(
      `INSERT INTO lip.usuario_config (usuario_id, permisos) VALUES ($1, $2::jsonb)
       ON CONFLICT (usuario_id) DO UPDATE SET permisos = lip.usuario_config.permisos || EXCLUDED.permisos,
         actualizado = now()`,
      [uid, JSON.stringify(cambios)]
    );
  }

  /* ---------- ajustes del panel (tope global, precios, último modelo) ---------- */

  async function configDe(clave) {
    const r = await q('SELECT valor FROM lip.config WHERE clave = $1', [clave]);
    return r.rowCount ? r.rows[0].valor : undefined;
  }

  // valor undefined = borrar (vuelve al de fábrica).
  async function fijarConfig(clave, valor) {
    if (valor === undefined) {
      await q('DELETE FROM lip.config WHERE clave = $1', [clave]);
      return;
    }
    await q(
      `INSERT INTO lip.config (clave, valor) VALUES ($1, $2::jsonb)
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`,
      [clave, JSON.stringify(valor)]
    );
  }

  // Tope diario global de preguntas: undefined = el de fábrica; null = sin tope.
  const topeGuardado = () => configDe('topeGlobal');
  const fijarTopeGlobal = (valor) => fijarConfig('topeGlobal', valor);

  /* ---------- consumo de Gemini ---------- */

  async function sumarConsumo(dia, tipo, valores, modelo) {
    const v = CAMPOS_CONSUMO.map((c) => valores[c] || 0);
    await q(
      `INSERT INTO lip.consumo (dia, tipo, modelo, llamadas, entrada, cache, salida, pensamiento, costo, estimadas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (dia, tipo, modelo) DO UPDATE SET
         llamadas    = lip.consumo.llamadas    + EXCLUDED.llamadas,
         entrada     = lip.consumo.entrada     + EXCLUDED.entrada,
         cache       = lip.consumo.cache       + EXCLUDED.cache,
         salida      = lip.consumo.salida      + EXCLUDED.salida,
         pensamiento = lip.consumo.pensamiento + EXCLUDED.pensamiento,
         costo       = lip.consumo.costo       + EXCLUDED.costo,
         estimadas   = lip.consumo.estimadas   + EXCLUDED.estimadas`,
      [dia, tipo, modelo || '', ...v]
    );
    // Se guardan ~13 meses, como en la app aparte.
    await q(`DELETE FROM lip.consumo WHERE dia < ($1::date - ${DIAS_CONSUMO})`, [dia]);
  }

  const filaConsumo = (f) => Object.fromEntries(CAMPOS_CONSUMO.map((c) => [c, num(f[c])]));
  const SUMAS = CAMPOS_CONSUMO.map((c) => `SUM(${c}) AS ${c}`).join(', ');

  // Días cuyo AAAA-MM-DD empieza por el prefijo ('2026-11' = el mes; '2026-11-26' = el día).
  // Devuelve [[dia, { tipo: { llamadas, entrada, ..., costo } }], ...] ordenado por día.
  async function consumoDe(prefijo) {
    const r = await q(
      `SELECT dia::text AS dia, tipo, ${SUMAS} FROM lip.consumo
        WHERE dia::text LIKE $1 GROUP BY dia, tipo ORDER BY dia, tipo`,
      [`${prefijo}%`]
    );
    const porDia = new Map();
    for (const f of r.rows) {
      if (!porDia.has(f.dia)) porDia.set(f.dia, {});
      porDia.get(f.dia)[f.tipo] = filaConsumo(f);
    }
    return [...porDia.entries()];
  }

  // Consumo de un día separado por modelo: { modelo: { llamadas, ..., costo } }.
  async function consumoModeloDe(dia) {
    const r = await q(
      `SELECT modelo, ${SUMAS} FROM lip.consumo WHERE dia = $1 AND modelo <> '' GROUP BY modelo ORDER BY modelo`,
      [dia]
    );
    return Object.fromEntries(r.rows.map((f) => [f.modelo, filaConsumo(f)]));
  }

  // Todas las filas de consumo entre dos días (incluidos), para calcular el panel de costos
  // con una sola consulta: [{ dia, tipo, modelo, llamadas, ..., costo }].
  async function consumoFilas(desde, hasta) {
    const r = await q(
      `SELECT dia::text AS dia, tipo, modelo, ${CAMPOS_CONSUMO.join(', ')} FROM lip.consumo
        WHERE dia BETWEEN $1 AND $2 ORDER BY dia, tipo, modelo`,
      [desde, hasta]
    );
    return r.rows.map((f) => ({ dia: f.dia, tipo: f.tipo, modelo: f.modelo, ...filaConsumo(f) }));
  }

  /* ---------- preguntas fuera de tema ---------- */

  // registro: { fecha?, dia, uid (quien pagó), como (líder previsualizado o null), pregunta, motivo? ('tema' | 'marketing') }
  async function registrarRechazo(registro) {
    await q(
      `INSERT INTO lip.rechazos (fecha, dia, usuario_id, como_id, pregunta, motivo)
       VALUES (COALESCE($1::timestamptz, now()), $2, $3, $4, $5, $6)`,
      [registro.fecha || null, registro.dia, registro.uid, registro.como == null ? null : registro.como,
        String(registro.pregunta || ''), ['marketing', 'construccion'].includes(registro.motivo) ? registro.motivo : 'tema']
    );
    await q(`DELETE FROM lip.rechazos WHERE id <= (SELECT MAX(id) - ${MAX_RECHAZOS} FROM lip.rechazos)`);
  }

  // Los más recientes primero.
  async function rechazosRecientes(n = 20) {
    const r = await q(
      'SELECT fecha, dia::text AS dia, usuario_id, como_id, pregunta, motivo FROM lip.rechazos ORDER BY id DESC LIMIT $1',
      [n]
    );
    return r.rows.map((f) => ({ fecha: iso(f.fecha), dia: f.dia, uid: f.usuario_id, como: f.como_id, pregunta: f.pregunta, motivo: f.motivo }));
  }

  async function rechazosDelDia(dia) {
    const r = await q('SELECT COUNT(*)::int AS n FROM lip.rechazos WHERE dia = $1', [dia]);
    return r.rows[0].n;
  }

  /* ---------- dashboards guardados (historial privado por usuario, foto congelada) ---------- */

  // Listado ligero (sin datos_congelados) para que el historial abra al instante.
  async function listarDashboards(uid) {
    const r = await q(
      `SELECT id, titulo, descripcion, prompt_origen, peso_bytes, creado
         FROM lip.dashboards_guardados
        WHERE usuario_id = $1
        ORDER BY creado DESC, id DESC`,
      [uid]
    );
    return r.rows.map((f) => ({
      id: Number(f.id),
      titulo: f.titulo,
      descripcion: f.descripcion || '',
      promptOrigen: f.prompt_origen || '',
      pesoBytes: Number(f.peso_bytes) || 0,
      creado: iso(f.creado),
    }));
  }

  async function contarDashboards(uid) {
    const r = await q('SELECT COUNT(*)::int AS n FROM lip.dashboards_guardados WHERE usuario_id = $1', [uid]);
    return r.rows[0].n;
  }

  // Solo devuelve el dashboard si pertenece exactamente a uid (aislamiento estricto por usuario).
  async function obtenerDashboard(uid, id) {
    const idNum = Number.parseInt(id, 10);
    if (!Number.isInteger(idNum) || idNum <= 0) return null;
    const r = await q(
      `SELECT id, titulo, descripcion, prompt_origen, especificacion, datos_congelados, peso_bytes, creado
         FROM lip.dashboards_guardados
        WHERE usuario_id = $1 AND id = $2`,
      [uid, idNum]
    );
    if (!r.rowCount) return null;
    const f = r.rows[0];
    return {
      id: Number(f.id),
      titulo: f.titulo,
      descripcion: f.descripcion || '',
      promptOrigen: f.prompt_origen || '',
      especificacion: f.especificacion,
      datos: f.datos_congelados,
      pesoBytes: Number(f.peso_bytes) || 0,
      creado: iso(f.creado),
    };
  }

  // Guarda una foto congelada respetando el tope por usuario (50) y el peso máximo (1,5 MB).
  async function guardarDashboard(uid, d, maxPorUsuario = MAX_DASHBOARDS_POR_USUARIO) {
    const titulo = String(d?.titulo || '').trim().slice(0, 140);
    if (!titulo) throw Object.assign(new Error('El dashboard debe tener un título.'), { status: 400, publico: true });
    const descripcion = String(d?.descripcion || '').trim().slice(0, 400);
    const promptOrigen = String(d?.promptOrigen || '').trim().slice(0, 500);
    const specJson = JSON.stringify(d?.especificacion || {});
    const datosJson = JSON.stringify(d?.datos || {});
    const pesoBytes = Buffer.byteLength(specJson, 'utf8') + Buffer.byteLength(datosJson, 'utf8');
    if (pesoBytes > MAX_BYTES_DASHBOARD) {
      throw Object.assign(
        new Error('El dashboard supera el tamaño máximo permitido para guardar (1,5 MB). Acota el periodo o descarga los datos en Excel/CSV.'),
        { status: 413, publico: true }
      );
    }
    await listo();
    return transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock($1)', [CANDADO_DASHBOARDS + (Math.abs(Number(uid) || 0) % 100000)]);
      const c = await tx.query('SELECT COUNT(*)::int AS n FROM lip.dashboards_guardados WHERE usuario_id = $1', [uid]);
      if (c.rows[0].n >= maxPorUsuario) {
        throw Object.assign(
          new Error(`Alcanzaste el límite de ${maxPorUsuario} dashboards guardados. Borra alguno de tu historial para guardar uno nuevo.`),
          { status: 409, publico: true }
        );
      }
      const r = await tx.query(
        `INSERT INTO lip.dashboards_guardados
           (usuario_id, titulo, descripcion, prompt_origen, especificacion, datos_congelados, peso_bytes)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
         RETURNING id, titulo, descripcion, prompt_origen, peso_bytes, creado`,
        [uid, titulo, descripcion, promptOrigen, specJson, datosJson, pesoBytes]
      );
      const f = r.rows[0];
      return {
        id: Number(f.id),
        titulo: f.titulo,
        descripcion: f.descripcion || '',
        promptOrigen: f.prompt_origen || '',
        pesoBytes: Number(f.peso_bytes) || pesoBytes,
        creado: iso(f.creado),
      };
    });
  }

  async function borrarDashboard(uid, id) {
    const idNum = Number.parseInt(id, 10);
    if (!Number.isInteger(idNum) || idNum <= 0) return false;
    const r = await q(
      'DELETE FROM lip.dashboards_guardados WHERE usuario_id = $1 AND id = $2 RETURNING id',
      [uid, idNum]
    );
    return r.rowCount > 0;
  }

  return {
    listo,
    usadas, totalUsadas, reservar, devolver,
    gastoDe, reservarGasto, ajustarGasto, reiniciarGasto, reiniciarUsuario,
    comparacionesVistas, comparacionesPendientes, marcarComparaciones,
    analisisDe, guardarAnalisis, borrarAnalisis,
    limitePersonalizado, fijarLimite, permisosGuardados, fijarPermisos,
    configDe, fijarConfig, topeGuardado, fijarTopeGlobal,
    sumarConsumo, consumoDe, consumoModeloDe, consumoFilas,
    registrarRechazo, rechazosRecientes, rechazosDelDia,
    listarDashboards, contarDashboards, obtenerDashboard, guardarDashboard, borrarDashboard,
  };
}

module.exports = { crearEstado, mesDe, MAX_DASHBOARDS_POR_USUARIO, MAX_BYTES_DASHBOARD };
