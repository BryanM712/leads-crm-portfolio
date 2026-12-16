// Lip: conexión propia de SOLO LECTURA a la base de hub, para leer ventas,
// llamadas y leads.
//
// - Usa las mismas credenciales que hub (misma lógica que db.js: DATABASE_URL /
//   POSTGRES_URL, o PGHOST / DB_HOST y compañía), así que no hay que configurar nada nuevo.
// - Cada conexión se abre con default_transaction_read_only=on: aunque hubiera un
//   error en Lip, desde aquí no se puede escribir ni borrar nada en hub.
// - Máximo 3 conexiones y 30 s por consulta, para no quitarle conexiones a hub.
// Lo que Lip escribe (su esquema lip) va por la conexión normal de hub (db.js).
const { Pool } = require('pg');

let pool = null;

function configuracion() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const comun = {
    max: 3,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 30000,
    application_name: 'hub-lip-lectura',
    options: '-c default_transaction_read_only=on -c statement_timeout=30000',
  };
  if (connectionString) {
    return { ...comun, connectionString, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false };
  }
  return {
    ...comun,
    host: process.env.PGHOST || process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.PGPORT || process.env.DB_PORT || '5432', 10),
    user: process.env.PGUSER || process.env.DB_USER || 'postgres',
    password: process.env.PGPASSWORD || process.env.DB_PASSWORD || 'postgres',
    database: process.env.PGDATABASE || process.env.DB_NAME || 'allitech_db',
  };
}

function poolLectura() {
  if (!pool) {
    pool = new Pool(configuracion());
    pool.on('error', (e) => console.error(`[lip] base (lectura): ${e.message}`));
  }
  return pool;
}

module.exports = { poolLectura, configuracion };
