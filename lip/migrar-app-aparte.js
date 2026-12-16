#!/usr/bin/env node
// Lip: pasa al esquema lip de hub lo que guardaba la app aparte (chatbot_lip).
// Parte G de la puesta en marcha: se usa UNA vez, el día que se decida apagar chatbot_lip.
//
// Qué pasa (y qué no):
//   - Gasto del mes actual de cada usuario: se SUMA al que ya tenga en hub (las dos apps gastaron de verdad).
//   - Casillas de permisos: van a la matriz de "Usuarios y Accesos → Accesos" como excepción de la persona,
//     solo si difieren de la plantilla de su rol y si hub no tiene ya una excepción suya (lo decidido en hub manda).
//   - Límite mensual personalizado: solo si en hub no tiene uno propio.
//   - Comparaciones ya vistas: se queda la fecha más reciente de las dos apps.
//   - Consumo diario de Gemini (Costo de Gemini): se SUMA al de hub, día por día.
//   - NO pasa: contraseñas (Lip usa el inicio de sesión de hub), preguntas del día, análisis diario,
//     preguntas fuera de tema, precios ni tope global (eso ya se configura en hub).
//   - No borra ni cambia nada de la app aparte: sus archivos quedan intactos.
//
// Cómo se usa (desde las consolas de Easypanel; este computador no llega a la base de hub):
//   1. Consola de chatbot_lip: pegar el comando que imprime  node lip/migrar-app-aparte.js --exportador
//      (lee /app/datos y saca una sola línea JSON, SIN contraseñas). Copiar esa línea.
//   2. Consola de hub:  cat > /tmp/lip-app-aparte.json   pegar la línea, Enter y Ctrl+D.
//   3. Consola de hub:  node lip/migrar-app-aparte.js /tmp/lip-app-aparte.json
//      Solo MUESTRA lo que haría. Revisar el informe (sobre todo "sin pareja en hub").
//   4. Si un usuario no se encontró por correo:  --mapa id-viejo=idHub,otro=idHub  (por ejemplo superadmin=913).
//   5. Para escribir:  añadir --aplicar. Todo va en una sola transacción y queda anotado en lip.config;
//      una segunda vez se niega (para no sumar dos veces), salvo con --forzar.
//   6. Borrar el archivo:  rm /tmp/lip-app-aparte.json

const fs = require('fs');
const { crearEsquema } = require('./esquema');
const { rolDeLip } = require('./acceso');
const { PERMISOS } = require('./usuarios');
const { CLAVE_DE, pasarCasillasAHub } = require('./permisos-hub');
const { hoyColombia, mesDe } = require('./fechas');

const MARCA = 'migracionAppAparte';
const CAMPOS_CONSUMO = ['llamadas', 'entrada', 'cache', 'salida', 'pensamiento', 'costo', 'estimadas'];

// Comando para la consola de chatbot_lip. Solo lee; no escribe nada en la app aparte.
// Se queda con id, nombre, correo, rol, activo y casillas de cada usuario: nunca con la contraseña.
const EXPORTADOR = `node -e 'const fs=require("fs");const L=(f)=>JSON.parse(fs.readFileSync("/app/datos/"+f,"utf8"));`
  + `const e=L("estado.json"),u=L("usuarios.json");console.log(JSON.stringify({version:1,exportado:new Date().toISOString(),`
  + `usuarios:u.map(x=>({id:x.id,nombre:x.nombre,correo:x.correo,rol:x.rol,activo:x.activo,permisos:x.permisos||null})),`
  + `limitesDinero:e.limitesDinero||{},gasto:e.gasto||{},comparaciones:e.comparaciones||{},consumo:e.consumo||{},`
  + `consumoModelo:e.consumoModelo||{},config:e.config||{},rechazos:(e.rechazos||[]).length}))'`;

const redondear = (n) => Math.round(Number(n) * 1e6) / 1e6;
const normalizarCorreo = (c) => String(c || '').trim().toLowerCase();
const normalizarNombre = (n) => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');

// Lee el archivo exportado. Si al copiarlo de la consola se partió en varias líneas, se vuelve a unir.
function leerExportado(texto) {
  let datos;
  try { datos = JSON.parse(texto); } catch {
    try { datos = JSON.parse(String(texto).replace(/\r?\n/g, '')); } catch {
      throw new Error('El archivo no es el JSON del exportador. Vuelve a copiar la línea completa desde la consola de chatbot_lip.');
    }
  }
  if (!datos || datos.version !== 1 || !Array.isArray(datos.usuarios)) {
    throw new Error('El archivo no tiene el formato del exportador (version 1).');
  }
  if (datos.usuarios.some((u) => u && (u.clave || u.sesion !== undefined))) {
    throw new Error('El archivo trae contraseñas: usa el exportador, no copies usuarios.json directamente.');
  }
  return datos;
}

// "--mapa superadmin=913,daniela-giraldo=120" -> { superadmin: 913, 'daniela-giraldo': 120 }
function leerMapa(texto) {
  const mapa = {};
  for (const par of String(texto || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const [viejo, nuevo] = par.split('=').map((x) => x && x.trim());
    const id = Number(nuevo);
    if (!viejo || !Number.isInteger(id) || id <= 0) throw new Error(`--mapa: "${par}" debe ser id-viejo=idDeHub (número).`);
    mapa[viejo] = id;
  }
  return mapa;
}

// El gasto viejo podía estar por día ("uid|2026-12-02"); se lleva a mes ("uid|2026-12"), como hacía la app aparte.
function gastoPorMes(gasto) {
  const salida = {};
  for (const [k, v] of Object.entries(gasto || {})) {
    const i = k.lastIndexOf('|');
    if (i <= 0) continue;
    const uid = k.slice(0, i);
    const mes = k.slice(i + 1, i + 8);
    salida[uid] = salida[uid] || {};
    salida[uid][mes] = redondear((salida[uid][mes] || 0) + (Number(v) || 0));
  }
  return salida;
}

// query(sql, params) -> { rows, rowCount }: conexión a la base de hub.
// Devuelve el plan y el informe, sin escribir nada.
async function planear({ exportado, query, mapa = {}, hoy = hoyColombia() }) {
  const mes = mesDe(hoy);
  const informe = { avisos: [], usuarios: [], sinPareja: [], omitidos: [] };

  // 1. Pareja de cada usuario viejo en hub: por --mapa, o por correo.
  const r = await query(
    `SELECT id, nombre, LOWER(TRIM(email)) AS correo FROM public.usuarios
      WHERE COALESCE(archivado, false) = false`
  );
  const porCorreo = new Map(r.rows.map((f) => [f.correo, f]));
  const porId = new Map(r.rows.map((f) => [Number(f.id), f]));
  const parejas = new Map(); // id viejo -> { hubId, nombreHub, rol }
  for (const u of exportado.usuarios) {
    let hub = null;
    let como = '';
    if (mapa[u.id] != null) {
      hub = porId.get(mapa[u.id]) || null;
      como = 'por --mapa';
      if (!hub) { informe.sinPareja.push({ id: u.id, nombre: u.nombre, correo: u.correo, motivo: `--mapa apunta al id ${mapa[u.id]}, que no existe (o está archivado) en hub` }); continue; }
    } else {
      hub = porCorreo.get(normalizarCorreo(u.correo)) || null;
      como = 'por correo';
    }
    if (!hub) {
      const parecidos = r.rows.filter((f) => normalizarNombre(f.nombre) === normalizarNombre(u.nombre));
      informe.sinPareja.push({
        id: u.id, nombre: u.nombre, correo: u.correo,
        motivo: 'su correo no está en hub',
        sugerencia: parecidos.length ? parecidos.map((f) => `${f.nombre} (id ${f.id}, ${f.correo})`).join('; ') : null,
      });
      continue;
    }
    const acceso = await rolDeLip(query, hub.id);
    if (!acceso) {
      informe.sinPareja.push({ id: u.id, nombre: u.nombre, correo: u.correo, motivo: `en hub es ${hub.nombre} (id ${hub.id}), pero no es líder ni súper admin de Lip` });
      continue;
    }
    parejas.set(u.id, { hubId: Number(hub.id), nombreHub: hub.nombre, rol: acceso.rol, como, rolViejo: u.rol });
  }

  // Lo que ya hay en hub para esos usuarios.
  const ids = [...new Set([...parejas.values()].map((p) => p.hubId))];
  const config = new Map();
  const gastoHub = new Map();
  const vistasHub = new Map();
  const excepcionesHub = new Map(); // id -> { clave: true/false } (excepciones de Lip en la matriz de hub)
  if (ids.length) {
    for (const f of (await query('SELECT usuario_id, menu_slug, allowed FROM usuario_overrides WHERE usuario_id = ANY($1)', [ids])).rows) {
      const clave = CLAVE_DE[f.menu_slug];
      if (!clave) continue;
      const id = Number(f.usuario_id);
      excepcionesHub.set(id, { ...(excepcionesHub.get(id) || {}), [clave]: Boolean(f.allowed) });
    }
    for (const f of (await query('SELECT usuario_id, permisos, limite_propio, limite_usd FROM lip.usuario_config WHERE usuario_id = ANY($1)', [ids])).rows) config.set(Number(f.usuario_id), f);
    for (const f of (await query('SELECT usuario_id, usd FROM lip.gasto_mensual WHERE mes = $1 AND usuario_id = ANY($2)', [mes, ids])).rows) gastoHub.set(Number(f.usuario_id), Number(f.usd));
    for (const f of (await query('SELECT usuario_id, semanal::text AS semanal, mensual FROM lip.comparaciones_vistas WHERE usuario_id = ANY($1)', [ids])).rows) vistasHub.set(Number(f.usuario_id), f);
  }

  const gastoViejo = gastoPorMes(exportado.gasto);
  const plan = { mes, gasto: [], permisos: [], limites: [], vistas: [], consumo: [] };

  for (const u of exportado.usuarios) {
    const p = parejas.get(u.id);
    if (!p) continue;
    const linea = { viejo: `${u.nombre} (${u.id})`, hub: `${p.nombreHub} (id ${p.hubId}, ${p.rol === 'lider' ? 'líder' : 'súper admin'}, ${p.como})`, cambios: [] };
    const cfg = config.get(p.hubId) || {};

    // Gasto del mes actual: se suma.
    const usd = (gastoViejo[u.id] || {})[mes] || 0;
    if (usd > 0) {
      const antes = gastoHub.get(p.hubId) || 0;
      plan.gasto.push({ usuarioId: p.hubId, mes, usd });
      linea.cambios.push(`gasto de ${mes}: US$${antes.toFixed(4)} en hub + US$${usd.toFixed(4)} de la app aparte = US$${redondear(antes + usd).toFixed(4)}`);
    }
    for (const otroMes of Object.keys(gastoViejo[u.id] || {}).filter((m) => m !== mes)) {
      informe.omitidos.push(`${u.nombre}: gasto de ${otroMes} (solo cuenta el mes actual)`);
    }

    // Casillas: solo las válidas para su rol en Lip y que hub todavía no tenga como excepción de la persona.
    if (u.permisos && typeof u.permisos === 'object') {
      const validas = new Set(PERMISOS[p.rol] || []);
      const enHub = { ...(cfg.permisos || {}), ...(excepcionesHub.get(p.hubId) || {}) };
      const nuevas = {};
      for (const [clave, valor] of Object.entries(u.permisos)) {
        if (typeof valor !== 'boolean') continue;
        if (!validas.has(clave)) { informe.omitidos.push(`${u.nombre}: casilla "${clave}" (no existe en Lip dentro de hub)`); continue; }
        if (typeof enHub[clave] === 'boolean') {
          if (enHub[clave] !== valor) linea.cambios.push(`casilla "${clave}": se deja la de hub (${enHub[clave] ? 'sí' : 'no'}); en la app aparte era ${valor ? 'sí' : 'no'}`);
          continue;
        }
        nuevas[clave] = valor;
      }
      if (Object.keys(nuevas).length) {
        plan.permisos.push({ usuarioId: p.hubId, permisos: nuevas });
        linea.cambios.push(`casillas: ${Object.entries(nuevas).map(([k, v]) => `${k}=${v ? 'sí' : 'no'}`).join(', ')}`);
      }
    }

    // Límite personalizado: solo si hub no tiene uno propio.
    if (exportado.limitesDinero && Object.prototype.hasOwnProperty.call(exportado.limitesDinero, u.id)) {
      const valor = exportado.limitesDinero[u.id];
      const limite = valor == null ? null : Number(valor);
      if (cfg.limite_propio) {
        linea.cambios.push(`límite: se deja el de hub (${cfg.limite_usd == null ? 'sin límite' : `US$${Number(cfg.limite_usd)}`}); en la app aparte era ${limite == null ? 'sin límite' : `US$${limite}`}`);
      } else if (limite !== null && !Number.isFinite(limite)) {
        informe.omitidos.push(`${u.nombre}: límite "${valor}" no es un número`);
      } else {
        plan.limites.push({ usuarioId: p.hubId, limite });
        linea.cambios.push(`límite mensual: ${limite == null ? 'sin límite' : `US$${limite}`}`);
      }
    }

    // Comparaciones vistas: la fecha más reciente.
    const c = (exportado.comparaciones || {})[u.id];
    if (c && (c.semanal || c.mensual)) {
      const h = vistasHub.get(p.hubId) || {};
      const semanal = [c.semanal, h.semanal].filter(Boolean).sort().pop() || null;
      const mensual = [c.mensual, h.mensual].filter(Boolean).sort().pop() || null;
      if (semanal !== (h.semanal || null) || mensual !== (h.mensual || null)) {
        plan.vistas.push({ usuarioId: p.hubId, semanal, mensual });
        linea.cambios.push(`comparaciones vistas: semanal ${semanal || '—'}, mensual ${mensual || '—'}`);
      }
    }

    if (!linea.cambios.length) linea.cambios.push('nada que pasar');
    informe.usuarios.push(linea);
  }

  // Consumo diario. La app aparte guardaba el total por tipo y, aparte, el total por modelo.
  // Si ese día se usó un solo modelo, se sabe exacto; si hubo varios, va con modelo vacío
  // (cuenta en los totales de Costo de Gemini, pero no en la tabla "Por modelo").
  let diasMezclados = 0;
  for (const [dia, tipos] of Object.entries(exportado.consumo || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) continue;
    const modelos = Object.keys((exportado.consumoModelo || {})[dia] || {});
    const modelo = modelos.length === 1 ? modelos[0] : '';
    if (modelos.length > 1) diasMezclados += 1;
    for (const [tipo, valores] of Object.entries(tipos || {})) {
      if (!['pregunta', 'analisis'].includes(tipo)) continue;
      const fila = { dia, tipo, modelo };
      for (const campo of CAMPOS_CONSUMO) fila[campo] = Number((valores || {})[campo]) || 0;
      if (fila.llamadas || fila.costo) plan.consumo.push(fila);
    }
  }
  if (diasMezclados) informe.avisos.push(`${diasMezclados} día(s) con varios modelos de Gemini: su consumo pasa sin modelo (cuenta en los totales, no en "Por modelo").`);
  if (exportado.rechazos) informe.omitidos.push(`${exportado.rechazos} pregunta(s) fuera de tema (se quedan en la app aparte)`);
  if (exportado.config && Object.keys(exportado.config).length) informe.omitidos.push(`ajustes del panel (${Object.keys(exportado.config).join(', ')}): se revisan a mano en hub`);

  const marca = await query('SELECT valor FROM lip.config WHERE clave = $1', [MARCA]);
  informe.yaAplicada = marca.rowCount ? marca.rows[0].valor : null;
  return { plan, informe };
}

// Escribe el plan en una sola transacción. tx.query(sql, params).
async function aplicar(plan, tx, resumen) {
  for (const g of plan.gasto) {
    await tx.query(
      `INSERT INTO lip.gasto_mensual (usuario_id, mes, usd) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id, mes) DO UPDATE SET usd = lip.gasto_mensual.usd + EXCLUDED.usd`,
      [g.usuarioId, g.mes, g.usd]
    );
  }
  for (const p of plan.permisos) {
    // Las casillas que hub ya tenía ganan: van a la derecha del ||.
    await tx.query(
      `INSERT INTO lip.usuario_config (usuario_id, permisos) VALUES ($1, $2::jsonb)
       ON CONFLICT (usuario_id) DO UPDATE SET permisos = EXCLUDED.permisos || lip.usuario_config.permisos, actualizado = now()`,
      [p.usuarioId, JSON.stringify(p.permisos)]
    );
  }
  for (const l of plan.limites) {
    await tx.query(
      `INSERT INTO lip.usuario_config (usuario_id, limite_propio, limite_usd) VALUES ($1, true, $2)
       ON CONFLICT (usuario_id) DO UPDATE SET limite_propio = true, limite_usd = EXCLUDED.limite_usd, actualizado = now()
       WHERE lip.usuario_config.limite_propio = false`,
      [l.usuarioId, l.limite]
    );
  }
  for (const v of plan.vistas) {
    await tx.query(
      `INSERT INTO lip.comparaciones_vistas (usuario_id, semanal, mensual) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id) DO UPDATE SET semanal = EXCLUDED.semanal, mensual = EXCLUDED.mensual`,
      [v.usuarioId, v.semanal, v.mensual]
    );
  }
  for (const c of plan.consumo) {
    await tx.query(
      `INSERT INTO lip.consumo (dia, tipo, modelo, llamadas, entrada, cache, salida, pensamiento, costo, estimadas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (dia, tipo, modelo) DO UPDATE SET
         llamadas = lip.consumo.llamadas + EXCLUDED.llamadas, entrada = lip.consumo.entrada + EXCLUDED.entrada,
         cache = lip.consumo.cache + EXCLUDED.cache, salida = lip.consumo.salida + EXCLUDED.salida,
         pensamiento = lip.consumo.pensamiento + EXCLUDED.pensamiento, costo = lip.consumo.costo + EXCLUDED.costo,
         estimadas = lip.consumo.estimadas + EXCLUDED.estimadas`,
      [c.dia, c.tipo, c.modelo, ...CAMPOS_CONSUMO.map((k) => c[k])]
    );
  }
  // Las casillas pasan de lip.usuario_config a la matriz de Usuarios y Accesos, en la misma transacción.
  await pasarCasillasAHub((sql, params) => tx.query(sql, params), { log() {} });
  await tx.query(
    `INSERT INTO lip.config (clave, valor) VALUES ($1, $2::jsonb)
     ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`,
    [MARCA, JSON.stringify(resumen)]
  );
}

function imprimirInforme({ plan, informe }, escribir = console.log) {
  escribir(`\nTraspaso de la app aparte (chatbot_lip) al esquema lip de hub — mes ${plan.mes}\n`);
  if (informe.yaAplicada) escribir(`ATENCIÓN: ya se aplicó antes (${informe.yaAplicada.fecha}). Volver a aplicarlo SUMARÍA dos veces el gasto y el consumo.\n`);
  escribir('Usuarios:');
  for (const u of informe.usuarios) {
    escribir(`  - ${u.viejo} -> ${u.hub}`);
    for (const c of u.cambios) escribir(`      · ${c}`);
  }
  if (informe.sinPareja.length) {
    escribir('\nSin pareja en hub (NO se pasa nada de ellos):');
    for (const s of informe.sinPareja) {
      escribir(`  - ${s.nombre} (${s.id}, ${s.correo}): ${s.motivo}`);
      if (s.sugerencia) escribir(`      posible: ${s.sugerencia}. Si es esa persona, añade --mapa ${s.id}=<id>`);
    }
  }
  const costo = plan.consumo.reduce((s, c) => s + c.costo, 0);
  const llamadas = plan.consumo.reduce((s, c) => s + c.llamadas, 0);
  escribir(`\nConsumo de Gemini: ${plan.consumo.length} fila(s), ${llamadas} llamada(s), US$${costo.toFixed(4)} (se suman a Costo de Gemini).`);
  for (const a of informe.avisos) escribir(`Aviso: ${a}`);
  if (informe.omitidos.length) {
    escribir('\nNo se pasa:');
    for (const o of informe.omitidos) escribir(`  - ${o}`);
  }
}

async function principal(argv) {
  const args = argv.slice(2);
  if (args.includes('--exportador')) {
    console.log('Pega este comando en la consola de chatbot_lip (Easypanel) y copia la línea que imprime:\n');
    console.log(EXPORTADOR);
    return 0;
  }
  const archivo = args.find((a) => !a.startsWith('--'));
  const iMapa = args.indexOf('--mapa');
  const mapa = iMapa >= 0 ? leerMapa(args[iMapa + 1]) : {};
  const escribir = args.includes('--aplicar');
  const forzar = args.includes('--forzar');
  if (!archivo || (iMapa >= 0 && archivo === args[iMapa + 1])) {
    console.error('Uso: node lip/migrar-app-aparte.js <archivo.json> [--mapa id-viejo=idHub,...] [--aplicar] [--forzar]');
    console.error('     node lip/migrar-app-aparte.js --exportador   (comando para la consola de chatbot_lip)');
    return 2;
  }

  const exportado = leerExportado(fs.readFileSync(archivo, 'utf8'));
  // Conexión de hub (la de db.js), que sí puede escribir en el esquema lip.
  const { Pool } = require('pg');
  const { configuracion } = require('./base');
  const { options, ...resto } = configuracion();
  const pool = new Pool({ ...resto, max: 1, application_name: 'hub-lip-migracion', options: '-c statement_timeout=30000' });
  const query = (sql, params) => pool.query(sql, params);
  try {
    await crearEsquema(query);
    const resultado = await planear({ exportado, query, mapa });
    imprimirInforme(resultado);
    if (!escribir) {
      console.log('\nNo se escribió nada. Si el informe está bien, repite el comando con --aplicar.');
      return 0;
    }
    if (resultado.informe.yaAplicada && !forzar) {
      console.error('\nNo se aplicó: ya se había aplicado. Usa --forzar solo si sabes que la vez anterior no quedó.');
      return 1;
    }
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await aplicar(resultado.plan, cliente, {
        fecha: new Date().toISOString(), exportado: exportado.exportado, mes: resultado.plan.mes,
        usuarios: resultado.informe.usuarios.length, sinPareja: resultado.informe.sinPareja.map((s) => s.id),
        gasto: resultado.plan.gasto.length, permisos: resultado.plan.permisos.length, limites: resultado.plan.limites.length,
        vistas: resultado.plan.vistas.length, consumo: resultado.plan.consumo.length,
      });
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      cliente.release();
    }
    console.log('\nListo: se aplicó todo en una sola transacción. Revisa Costo de Gemini y las tarjetas de Líderes en Lip.');
    return 0;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  principal(process.argv).then((codigo) => { process.exitCode = codigo; }).catch((e) => {
    console.error(`Error: ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { planear, aplicar, leerExportado, leerMapa, gastoPorMes, imprimirInforme, EXPORTADOR, MARCA };
