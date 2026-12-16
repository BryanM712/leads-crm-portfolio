const express = require('express');
const { query } = require('../db');
const { authMiddleware, teamLeaderOrAdmin } = require('../middleware');
const { normalizarTelefono } = require('../telefono');
const { resolverCuenta } = require('../cuenta_lookup');
const { parsearFechaLead } = require('../fecha-lead');

const router = express.Router();

// Carga manual de leads: respaldo para cuando la alimentación desde Google
// Sheets falla. Acepta datos pegados desde cualquier hoja de cálculo o la URL
// de una hoja publicada, y los deja listos para repartirse.

function parseTabla(texto) {
  const lineas = String(texto || '').split(/\r?\n/).filter(l => l.trim());
  if (!lineas.length) return [];

  // Se detecta el separador por la primera línea: al pegar desde Excel o
  // Sheets llega con tabuladores; un CSV llega con comas o punto y coma.
  const cabecera = lineas[0];
  const sep = ['\t', ';', ','].reduce((mejor, c) =>
    cabecera.split(c).length > cabecera.split(mejor).length ? c : mejor, '\t');

  const partir = (linea) => {
    const campos = []; let campo = ''; let comillas = false;
    for (let i = 0; i < linea.length; i++) {
      const c = linea[i];
      if (comillas) {
        if (c === '"') { if (linea[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === sep) { campos.push(campo); campo = ''; }
      else campo += c;
    }
    campos.push(campo);
    return campos.map(x => x.trim());
  };

  return lineas.map(partir);
}

// Se reconocen las columnas por el nombre del encabezado, no por su posición:
// así sirve igual una exportación de Meta que una hoja hecha a mano, sin
// obligar a nadie a ordenar las columnas de una forma concreta.
const ALIAS = {
  id:        ['id', 'lead_id', 'leadgen_id', 'lead id', 'leadgen id'],
  full_name: ['nombre', 'name', 'full name', 'full_name', 'nombre completo', 'nombre_completo', 'cliente', 'lead'],
  phone:     ['telefono', 'teléfono', 'phone', 'phone number', 'phone_number', 'celular', 'móvil', 'movil', 'numero', 'número', 'numero de telefono', 'numero_de_telefono', 'número de teléfono', 'número_de_teléfono', 'telefono de contacto', 'telefono_de_contacto'],
  email:     ['email', 'mail', 'correo', 'e-mail', 'correo electrónico', 'correo electronico', 'correo_electronico'],
  city:      ['zipcode', 'zip', 'zip code', 'zip_code', 'codigo postal', 'código postal', 'codigo_postal', 'código_postal', 'ciudad', 'city'],
  campaign:  ['campaign', 'campaña', 'campana', 'campaign name', 'campaign_name', 'nombre de campana', 'nombre de campaña', 'nombre_de_campana', 'nombre_de_campaña'],
  cuenta:    ['cuenta', 'account'],
  platform:  ['platform', 'canal', 'plataforma', 'origen'],
  lead_date: ['fecha', 'date', 'created_time', 'created time', 'created_time', 'fecha lead', 'fecha del lead', 'hora']
};

function mapearColumnas(cabecera) {
  const limpio = s => String(s || '').toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[_\s]+/g, ' ');   // sin acentos y convierte guiones bajos a espacios
  const mapa = {};
  cabecera.forEach((titulo, i) => {
    const t = limpio(titulo);
    for (const [campo, alias] of Object.entries(ALIAS)) {
      if (mapa[campo] !== undefined) continue;
      if (alias.some(a => limpio(a) === t)) { mapa[campo] = i; break; }
    }
  });
  return mapa;
}

// "MARIA  DEL carmen PEÑA" → "Maria Del Carmen Peña"
function limpiarNombre(v) {
  return String(v || '').trim().replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s'-])([a-záéíóúñü])/g, (_, sep, letra) => sep + letra.toUpperCase());
}

// La decision de como leer la fecha vive en fecha-lead.js, compartida con el
// sync: pegar un reporte de Meta por este boton y dejar que lo traiga el sync
// tienen que producir exactamente el mismo instante. Antes no lo hacian, porque
// este camino recibe justo las celdas que Sheets ya reformateo y a las que les
// falta el desfase.

// POST /api/leads/import-manual
// Carga leads a mano cuando el sync desde Sheets no los trajo.
// Con dry_run (por defecto) solo informa qué haría, sin escribir nada.
router.post('/import-manual', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const { texto, sheet_url, advisor_id = null, dry_run = true } = req.body || {};

    let filas = [];
    if (sheet_url) {
      const idm = String(sheet_url).match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (!idm) return res.status(400).json({ error: 'La URL no parece de Google Sheets' });
      const gidm = String(sheet_url).match(/[#&?]gid=(\d+)/);
      const resp = await fetch(`https://docs.google.com/spreadsheets/d/${idm[1]}/export?format=csv&gid=${gidm ? gidm[1] : '0'}`);
      if (!resp.ok) return res.status(400).json({ error: `No se pudo leer la hoja (HTTP ${resp.status}). Revisa que esté compartida con enlace.` });
      filas = parseTabla(await resp.text());
    } else if (texto && String(texto).trim()) {
      filas = parseTabla(texto);
    } else {
      return res.status(400).json({ error: 'Pega los datos o indica la URL de una hoja' });
    }

    if (filas.length < 2) {
      return res.status(400).json({ error: 'Hacen falta al menos una fila de encabezados y una de datos' });
    }

    const mapa = mapearColumnas(filas[0]);
    if (mapa.phone === undefined) {
      return res.status(400).json({
        error: 'No se encontró la columna del teléfono. La primera fila debe traer los encabezados (por ejemplo: Nombre, Teléfono, Email).',
        columnas_detectadas: filas[0]
      });
    }

    let asesor = null;
    if (advisor_id) {
      const a = await query('SELECT id, nombre FROM usuarios WHERE id = $1 AND activo = TRUE', [advisor_id]);
      if (a.rowCount === 0) return res.status(404).json({ error: 'Asesor no encontrado o inactivo' });
      asesor = a.rows[0];
    }

    const r = {
      filas_leidas: filas.length - 1,
      columnas: Object.keys(mapa),
      // v1.24.0: antes el duplicado se descartaba sin tocar al existente;
      // ahora se completa en modo merge no destructivo (opcion B acordada),
      // y actualizados cuenta las filas donde el merge sumo al menos un campo.
      nuevos: 0, duplicados: 0, actualizados: 0, sin_telefono: 0,
      // Anomalias de fecha. Se cuentan tambien en dry_run, que es el modo por
      // defecto, para que quien importa vea el problema en la vista previa y
      // pueda volver a exportar el reporte antes de escribir nada.
      fechas_sin_zona: 0, fechas_ambiguas: 0, sin_fecha: 0, avisos: [],
      destino: asesor ? asesor.nombre : 'la cola',
      ejemplos: []
    };

    const vistos = new Set();
    // Un aviso por tipo de anomalia, no uno por fila.
    const avisados = new Set();
    for (const fila of filas.slice(1)) {
      const val = campo => mapa[campo] !== undefined ? (fila[mapa[campo]] || '').trim() : '';

      const tel = normalizarTelefono(val('phone'));
      if (tel.length !== 10) { r.sin_telefono++; continue; }

      // Duplicado dentro del propio lote, antes de ir a la base
      if (vistos.has(tel)) { r.duplicados++; continue; }
      vistos.add(tel);

      const email = val('email').toLowerCase() || null;
      const nombre = limpiarNombre(val('full_name'));
      const campaignVal = val('campaign') || null;
      const cuentaVal = val('cuenta') || (await resolverCuenta(campaignVal)) || null;
      const cityVal = val('city') || null;
      const platformVal = val('platform') || null;

      const ex = await query(`
        SELECT id, full_name, email, city, campaign, cuenta, platform, lead_date
        FROM leads
        WHERE RIGHT(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = $1
           OR ($2::text IS NOT NULL AND $2 <> '' AND LOWER(email) = LOWER($2::text))
        LIMIT 1
      `, [tel, email]);

      if (ex.rowCount > 0) {
        // v1.24.0: merge no destructivo. Solo completa campos vacios del
        // existente; nunca pisa un valor ya cargado. Si todos los campos del
        // existente ya tenian valor, es un duplicado puro y no se cuenta como
        // actualizado.
        const prev = ex.rows[0];
        const vacio = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
        const nuevosValores = {
          full_name: vacio(prev.full_name) ? (nombre || null) : null,
          email:     vacio(prev.email)     ? email           : null,
          city:      vacio(prev.city)      ? cityVal         : null,
          campaign:  vacio(prev.campaign)  ? campaignVal     : null,
          cuenta:    vacio(prev.cuenta)    ? cuentaVal       : null,
          platform:  vacio(prev.platform)  ? platformVal     : null
        };
        const camposACompletar = Object.entries(nuevosValores)
          .filter(([_, v]) => v !== null && String(v).trim() !== '');
        if (camposACompletar.length === 0) {
          r.duplicados++;
          continue;
        }
        r.actualizados++;
        if (dry_run) continue;
        // UPDATE dinamico: solo las columnas que efectivamente se completan.
        const sets = camposACompletar.map(([k], i) => `${k} = $${i + 2}`).join(', ');
        const params = [prev.id, ...camposACompletar.map(([_, v]) => v)];
        await query(`UPDATE leads SET ${sets}, updated_at = NOW() WHERE id = $1`, params);
        continue;
      }

      // La fecha se interpreta ANTES de la salida por dry_run: si se hiciera
      // dentro del INSERT, la vista previa no podria avisar de nada.
      const fecha = parsearFechaLead(val('lead_date'));
      if (!fecha.iso) r.sin_fecha++;
      else if (fecha.formato === 'sin-desfase-asumido-bogota') r.fechas_sin_zona++;
      else if (fecha.formato === 'dd-mm-asumido') r.fechas_ambiguas++;
      if (fecha.aviso && !avisados.has(fecha.formato)) {
        avisados.add(fecha.formato);
        r.avisos.push(fecha.aviso);
      }

      r.nuevos++;
      if (r.ejemplos.length < 3) r.ejemplos.push({ nombre, telefono: tel });
      if (dry_run) continue;

      // Si el archivo trae el ID del lead de Meta (ej. l:221189... o 221189...), lo usamos
      // para mantener concordancia con Google Sheets y evitar duplicados en la base.
      const rawLeadId = (val('id') || '').replace(/^l:/, '').trim();
      const sheetRowId = (rawLeadId && !rawLeadId.startsWith('ag:') && !rawLeadId.startsWith('1202'))
        ? rawLeadId
        : `manual_${tel}_${Date.now()}`;

      await query(`
        INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign,
                           cuenta, platform, lead_date, estado, attempt_status,
                           numero_intento, assigned_to, assigned_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamp, 'pendiente', 'sin_llamar',
                NULL, $10::int, CASE WHEN $10::int IS NULL THEN NULL ELSE NOW() END)
        ON CONFLICT (sheets_row_id) DO NOTHING
      `, [
        sheetRowId,
        nombre || null, tel, email,
        cityVal,
        campaignVal,
        // Si la hoja no trae cuenta, se deduce del campaign via el diccionario
        // ETL (etl_mapeo_cuentas) con fallback hardcoded por prefijo.
        cuentaVal,
        platformVal,
        fecha.iso,
        asesor ? asesor.id : null
      ]);
    }

    r.dry_run = !!dry_run;
    console.log(`[IMPORT-MANUAL]${dry_run ? ' (simulacion)' : ''} ${req.user.email} — ${r.nuevos} nuevos, ${r.actualizados} actualizados (merge), ${r.duplicados} duplicados puros → ${r.destino}`);
    res.json(r);
  } catch (err) {
    console.error('[IMPORT-MANUAL ERROR]', err);
    res.status(500).json({ error: 'Error cargando los leads: ' + err.message });
  }
});

// POST /api/import/etl
// Recibe un JSON array 'leads' y el 'tipo' de reporte, los limpia e inserta 
// en las tablas de analisis_marketing
router.post('/etl', authMiddleware, async (req, res) => {
  // Check permission (admin or permiso_carga_leads)
  if (req.user.rol_global !== 'admin' && !req.user.permiso_carga_leads) {
    return res.status(403).json({ error: 'No tienes permiso para cargar datos ETL' });
  }

  const { tipo, leads: data } = req.body;
  if (!tipo || !data || !Array.isArray(data)) {
    return res.status(400).json({ error: 'Faltan parámetros o los datos no son válidos' });
  }

  if (data.length === 0) {
    return res.json({ nuevos: 0, actualizados: 0, errores: 0 });
  }

  let nuevos = 0;
  let actualizados = 0;
  let errores = 0;

  try {
    // Si es ring_central, borrar primero las fechas que vengan en este archivo
    // para evitar duplicados si lo suben dos veces
    if (tipo === 'ring_central') {
      const fechasUnicas = [...new Set(data.map(r => r['Fecha'] || r['fecha']).filter(Boolean))];
      if (fechasUnicas.length > 0) {
        // Borramos los registros de esas fechas
        const params = fechasUnicas.map((_, i) => `$${i + 1}`).join(',');
        await query(`DELETE FROM analisis_marketing.ring_central WHERE fecha IN (${params})`, fechasUnicas);
      }
    }

    for (const row of data) {
      try {
        // Extraer todos los campos no mapeados explícitamente a extra_data
        const getExtra = (mappedKeys) => {
          const extra = {};
          const lowerKeys = mappedKeys.map(k => k.toLowerCase());
          for (const key in row) {
            if (!lowerKeys.includes(key.toLowerCase())) {
              extra[key] = row[key];
            }
          }
          return extra;
        };

        if (tipo === 'fastgem') {
          const extra = getExtra(['Customer', 'customer', 'Biz Name', 'biz_name', 'Phone 1', 'phone_1', 'Producto', 'producto', 'Campaña', 'campana_cruda', 'Cantidad', 'cantidad_cruda', 'Cliente ID', 'cliente_id']);
          const res = await query(`
            INSERT INTO analisis_marketing.fastgem (customer, biz_name, phone_1, producto, campana_cruda, cantidad_cruda, cliente_id, extra_data)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
            ON CONFLICT (cliente_id) DO UPDATE SET
              customer = EXCLUDED.customer,
              biz_name = EXCLUDED.biz_name,
              phone_1 = EXCLUDED.phone_1,
              producto = EXCLUDED.producto,
              campana_cruda = EXCLUDED.campana_cruda,
              cantidad_cruda = EXCLUDED.cantidad_cruda,
              extra_data = EXCLUDED.extra_data
            RETURNING (xmax = 0) AS is_insert
          `, [row['Customer'] || row['customer'], row['Biz Name'] || row['biz_name'], row['Phone 1'] || row['phone_1'], row['Producto'] || row['producto'], row['Campaña'] || row['campana_cruda'], row['Cantidad'] || row['cantidad_cruda'], row['Cliente ID'] || row['cliente_id'], JSON.stringify(extra)]);
          
          if (res.rows[0].is_insert) nuevos++;
          else actualizados++;
        } else if (tipo === 'google_ads') {
          const extra = getExtra(['Fecha', 'fecha', 'Campaña', 'campana_ad', 'Impresiones', 'impresiones', 'Clics', 'clics', 'Costo', 'costo']);
          await query(`
            INSERT INTO analisis_marketing.google_ads (fecha, campana_ad, impresiones, clics, costo, extra_data)
            VALUES (NULLIF($1, '')::date, $2, NULLIF($3, '')::int, NULLIF($4, '')::int, NULLIF($5, '')::numeric, $6::jsonb)
          `, [row['Fecha'] || row['fecha'] || null, row['Campaña'] || row['campana_ad'], row['Impresiones'] || row['impresiones'] || 0, row['Clics'] || row['clics'] || 0, row['Costo'] || row['costo'] || 0, JSON.stringify(extra)]);
          nuevos++;
        } else if (tipo === 'leads') {
          const extra = getExtra(['First Name', 'first_name', 'Last Name', 'last_name', 'Mobile Phone', 'mobile_phone', 'Email', 'email', 'Status', 'status', 'Campaign', 'campaign', 'Rep', 'rep', 'Created Date', 'created_date']);
          await query(`
            INSERT INTO analisis_marketing.leads (first_name, last_name, mobile_phone, email, status, campaign, rep, created_date, extra_data)
            VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, '')::timestamp, $9::jsonb)
          `, [row['First Name'] || row['first_name'], row['Last Name'] || row['last_name'], row['Mobile Phone'] || row['mobile_phone'], row['Email'] || row['email'], row['Status'] || row['status'], row['Campaign'] || row['campaign'], row['Rep'] || row['rep'], row['Created Date'] || row['created_date'] || null, JSON.stringify(extra)]);
          nuevos++;
        } else if (tipo === 'ring_central') {
          const extra = getExtra(['Tipo', 'tipo', 'Dirección', 'direccion', 'Desde', 'desde_numero', 'Para', 'para_numero', 'Extensión', 'extension', 'Reenviado a', 'reenviado_a', 'Nombre', 'nombre', 'Res. por', 'res_por', 'Grabación', 'grabacion', 'Fecha', 'fecha', 'Hora', 'hora', 'Acción', 'accion', 'Resultado', 'resultado', 'Duración', 'duracion_texto', 'Campaña', 'campana_cruda']);
          await query(`
            INSERT INTO analisis_marketing.ring_central (tipo, direccion, desde_numero, para_numero, extension, reenviado_a, nombre, res_por, grabacion, fecha, hora, accion, resultado, duracion_texto, campana_cruda, extra_data)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULLIF($10, '')::date, NULLIF($11, '')::time, $12, $13, $14, $15, $16::jsonb)
          `, [row['Tipo'] || row['tipo'], row['Dirección'] || row['direccion'], row['Desde'] || row['desde_numero'], row['Para'] || row['para_numero'], row['Extensión'] || row['extension'], row['Reenviado a'] || row['reenviado_a'], row['Nombre'] || row['nombre'], row['Res. por'] || row['res_por'], row['Grabación'] || row['grabacion'], row['Fecha'] || row['fecha'] || null, row['Hora'] || row['hora'] || null, row['Acción'] || row['accion'], row['Resultado'] || row['resultado'], row['Duración'] || row['duracion_texto'], row['Campaña'] || row['campana_cruda'], JSON.stringify(extra)]);
          nuevos++;
        } else if (tipo === 'usuarios_hub_allitech') {
          const rcRep = row['RingCentral Rep'] || row['ring_central_rep'];
          const fgRep = row['Fastgem Rep'] || row['fastgem_rep'];
          const lRep = row['Lead Rep'] || row['lead_rep'];
          const nombre = fgRep || rcRep || 'Asesor Sin Nombre';
          const email = (row['Email'] || row['email'] || `${nombre.replace(/\s+/g, '.').toLowerCase()}@asesor.local`);
          
          const extra = getExtra(['RingCentral Rep', 'ring_central_rep', 'Fastgem Rep', 'fastgem_rep', 'Lead Rep', 'lead_rep', 'Email', 'email']);
          await query(`
            INSERT INTO analisis_marketing.usuarios_hub_allitech (ring_central_rep, fastgem_rep, lead_rep, extra_data)
            VALUES ($1, $2, $3, $4::jsonb)
          `, [rcRep, fgRep, lRep, JSON.stringify(extra)]);

          // Crear o actualizar en el CRM real, sin enviar correo
          try {
            const ex = await query('SELECT id FROM usuarios WHERE email = $1', [email]);
            if (ex.rowCount === 0) {
              const bcrypt = require('bcryptjs');
              const hash = await bcrypt.hash('Allitech2026!', 10);
              const u = await query(`
                INSERT INTO usuarios (nombre, email, password_hash, rol_global, activo, lead_rep, ringcentral_user, fastgem_user)
                VALUES ($1, $2, $3, 'usuario', true, $4, $5, $6)
                RETURNING id
              `, [nombre, email, hash, lRep, rcRep, fgRep]);
              
              await query(`
                INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema)
                VALUES ($1, 'gestion_leads', 'asesor')
              `, [u.rows[0].id]);
            } else {
              // Update extensions if already exists
              await query(`
                UPDATE usuarios SET lead_rep = COALESCE($2, lead_rep), ringcentral_user = COALESCE($3, ringcentral_user), fastgem_user = COALESCE($4, fastgem_user)
                WHERE id = $1
              `, [ex.rows[0].id, lRep, rcRep, fgRep]);
            }
          } catch (e) {
            console.error('[ETL USER CREATE ERROR]', e.message);
          }
          nuevos++;
        } else {
          throw new Error('Tipo de reporte no soportado: ' + tipo);
        }
      } catch (err) {
        console.error('[ETL ROW ERROR]', err.message);
        errores++;
      }
    }

    res.json({ nuevos, actualizados, errores });
  } catch (err) {
    console.error('[ETL ERROR]', err);
    res.status(500).json({ error: 'Error procesando ETL: ' + err.message });
  }
});

module.exports = router;
