// Lip: tablas propias en el esquema "lip" de la base de hub.
//
// - Todas viven en el esquema lip: no se mezclan con las de hub y, si algún
//   día se quita Lip, basta con DROP SCHEMA lip CASCADE.
// - Se crean al arrancar con IF NOT EXISTS: si ya existen no se tocan.
// - No tocan ninguna tabla de hub. A propósito NO hay claves foráneas hacia
//   public.usuarios: una FK haría fallar el "purge" de usuarios de hub.
//   usuario_id es el id de public.usuarios (el mismo del token de hub).
//
// Reemplazan a los archivos de la app aparte (que NO se borran):
//   estado.json   -> gasto_mensual, preguntas_dia, comparaciones_vistas,
//                    analisis, config, consumo, rechazos
//   usuarios.json -> usuario_config (casillas de permisos y límite mensual)

const SENTENCIAS = [
  'CREATE SCHEMA IF NOT EXISTS lip',

  // Casillas de permisos y límite mensual de cada usuario.
  // limite_propio = false -> usa el de fábrica (US$1 al mes para líderes).
  // limite_propio = true y limite_usd NULL -> sin límite.
  `CREATE TABLE IF NOT EXISTS lip.usuario_config (
     usuario_id    integer PRIMARY KEY,
     permisos      jsonb   NOT NULL DEFAULT '{}'::jsonb,
     limite_propio boolean NOT NULL DEFAULT false,
     limite_usd    numeric(14,6),
     actualizado   timestamptz NOT NULL DEFAULT now()
   )`,

  // Dólares de Gemini gastados por usuario y mes (AAAA-MM). Se renueva el día 1.
  `CREATE TABLE IF NOT EXISTS lip.gasto_mensual (
     usuario_id integer NOT NULL,
     mes        text    NOT NULL,
     usd        numeric(14,6) NOT NULL DEFAULT 0,
     PRIMARY KEY (usuario_id, mes)
   )`,

  // Preguntas al chat por usuario y día (para el tope global diario).
  `CREATE TABLE IF NOT EXISTS lip.preguntas_dia (
     usuario_id integer NOT NULL,
     dia        date    NOT NULL,
     n          integer NOT NULL DEFAULT 0,
     PRIMARY KEY (usuario_id, dia)
   )`,

  // Última comparación semanal (día) y mensual (mes terminado) que vio cada líder.
  `CREATE TABLE IF NOT EXISTS lip.comparaciones_vistas (
     usuario_id integer PRIMARY KEY,
     semanal    date,
     mensual    text
   )`,

  // Análisis de alertas escrito por Gemini: uno por grupo y día.
  `CREATE TABLE IF NOT EXISTS lip.analisis (
     grupo    text  NOT NULL,
     dia      date  NOT NULL,
     registro jsonb NOT NULL,
     creado   timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (grupo, dia)
   )`,

  // Ajustes del panel: tope global, precios de Gemini, último modelo usado.
  `CREATE TABLE IF NOT EXISTS lip.config (
     clave       text  PRIMARY KEY,
     valor       jsonb NOT NULL,
     actualizado timestamptz NOT NULL DEFAULT now()
   )`,

  // Consumo de Gemini por día, tipo ('pregunta' | 'analisis') y modelo ('' = sin modelo).
  `CREATE TABLE IF NOT EXISTS lip.consumo (
     dia         date    NOT NULL,
     tipo        text    NOT NULL,
     modelo      text    NOT NULL DEFAULT '',
     llamadas    integer NOT NULL DEFAULT 0,
     entrada     bigint  NOT NULL DEFAULT 0,
     cache       bigint  NOT NULL DEFAULT 0,
     salida      bigint  NOT NULL DEFAULT 0,
     pensamiento bigint  NOT NULL DEFAULT 0,
     costo       numeric(14,6) NOT NULL DEFAULT 0,
     estimadas   integer NOT NULL DEFAULT 0,
     PRIMARY KEY (dia, tipo, modelo)
   )`,

  // Preguntas fuera de tema (se guardan las últimas 200).
  // usuario_id = quien pagó; como_id = líder previsualizado (o NULL);
  // motivo = 'tema' (lo decidió Gemini), 'marketing' o 'construccion' (lo rechazó Lip sin llamar a Gemini).
  `CREATE TABLE IF NOT EXISTS lip.rechazos (
     id         bigserial PRIMARY KEY,
     fecha      timestamptz NOT NULL DEFAULT now(),
     dia        date    NOT NULL,
     usuario_id integer NOT NULL,
     como_id    integer,
     pregunta   text    NOT NULL,
     motivo     text    NOT NULL DEFAULT 'tema'
   )`,

  // Dashboards generados bajo demanda desde el chat y guardados por cada usuario (foto congelada).
  // Historial privado e independiente por usuario_id (sin FK hacia public.usuarios).
  `CREATE TABLE IF NOT EXISTS lip.dashboards_guardados (
     id               bigserial PRIMARY KEY,
     usuario_id       integer     NOT NULL,
     titulo           text        NOT NULL,
     descripcion      text        NOT NULL DEFAULT '',
     prompt_origen    text        NOT NULL DEFAULT '',
     especificacion   jsonb       NOT NULL,
     datos_congelados jsonb       NOT NULL,
     peso_bytes       integer     NOT NULL DEFAULT 0,
     creado           timestamptz NOT NULL DEFAULT now()
   )`,

  `CREATE INDEX IF NOT EXISTS lip_dashboards_usuario_creado_idx
     ON lip.dashboards_guardados (usuario_id, creado DESC, id DESC)`,
];

async function crearEsquema(query) {
  for (const sql of SENTENCIAS) await query(sql);
}

module.exports = { crearEsquema, SENTENCIAS };
