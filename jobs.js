// ===== Procesos automáticos de asignación y avisos =====
//
// Diseño en dos capas, porque detectar la ausencia por sí sola no basta:
//   1. marcarAusentes()  — quien no interactúa deja de recibir leads
//   2. rescatarLeads()   — un lead que nadie llamó vuelve a la cola por sí mismo
// La segunda es la red de seguridad real: funciona aunque la detección falle
// (se cayó la red, se durmió el equipo, cerraron el portátil sin salir).

const { query } = require('./db');
const { siguienteParaPrioridadConRegla, combinarReglasLeads } = require('./cola');
const { broadcastEvent } = require('./routes/events');

const MIN_INACTIVIDAD = 10; // sin interacción -> Ausente
const MIN_RESCATE     = 10; // asignado y sin llamar -> vuelve a la cola
const MIN_AVISO_RECALL = 15; // aviso antes de la hora agendada

async function notificar(usuarioId, leadId, tipo, mensaje) {
  if (!usuarioId) return;
  await query(
    'INSERT INTO notificaciones (usuario_id, lead_id, tipo, mensaje) VALUES ($1, $2, $3, $4)',
    [usuarioId, leadId, tipo, mensaje]
  );
}

// Una pestaña abierta no prueba que haya alguien: se exige interacción reciente.
async function marcarAusentes() {
  const r = await query(`
    UPDATE usuarios SET disponible = FALSE
    WHERE disponible = TRUE
      AND (last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '${MIN_INACTIVIDAD} minutes')
    RETURNING id, nombre
  `);
  if (r.rowCount > 0) {
    console.log(`[PRESENCIA] ${r.rowCount} asesor(es) pasaron a Ausente por inactividad`);
  }
  return r.rowCount;
}

// Reparte a quien está disponible y no tiene ningún lead pendiente abierto.
// El orden es por quien lleva más tiempo sin recibir, para no cargar siempre al
// mismo. La toma usa el mismo UPDATE atómico que claim-next.
async function autoAsignar() {
  const libres = await query(`
    SELECT u.id, u.nombre, u.prioridad_cola, u.lead_rep,
           COALESCE(u.cuentas_asignadas, '[]'::jsonb) AS cuentas_asignadas,
           COALESCE(u.campanas_asignadas, '[]'::jsonb) AS campanas_asignadas,
           g.cuentas_permitidas AS grupo_cuentas,
           g.campanas_permitidas AS grupo_campanas,
           g.activo AS grupo_regla_activa,
           COALESCE(g.max_intentos, 4) AS grupo_max_intentos
    FROM usuarios u
    LEFT JOIN grupo_reglas_leads g ON g.lead_rep = u.lead_rep AND g.activo = TRUE
    WHERE u.disponible = TRUE AND u.activo = TRUE
      AND COALESCE(u.archivado, FALSE) = FALSE
      AND u.last_seen_at >= NOW() - INTERVAL '${MIN_INACTIVIDAD} minutes'
      AND NOT EXISTS (
        SELECT 1 FROM leads l WHERE l.assigned_to = u.id AND l.estado = 'pendiente'
      )
    ORDER BY (
      SELECT MAX(assigned_at) FROM leads WHERE assigned_to = u.id
    ) ASC NULLS FIRST
  `);

  let asignados = 0;
  for (const asesor of libres.rows) {
    // Prioridad del asesor decide qué intentos ve en su cola.
    // P1 → sin intento y 1er; P2 → 2do, 3er y 4to.
    // Las reglas de grupo y usuario restringen cuentas/campañas Meta permitidas.
    const prioridad = asesor.prioridad_cola || 'Prioridad 1';
    const regla = combinarReglasLeads(asesor);
    const { sql, params } = siguienteParaPrioridadConRegla(prioridad, regla);

    const cand = await query(sql, params);

    if (cand.rowCount === 0) continue;

    const maxIntentos = regla.max_intentos === 3 ? 3 : 4;
    const upd = await query(`
      UPDATE leads
      SET assigned_to = $1, assigned_at = NOW(), estado = 'pendiente',
          numero_intento = CASE
            WHEN numero_intento IS NULL THEN '1er intento'
            WHEN numero_intento = '1er intento' THEN '2do intento'
            WHEN numero_intento = '2do intento' THEN '3er intento'
            WHEN numero_intento = '3er intento' AND $3::int > 3 THEN '4to intento'
            ELSE numero_intento
          END
      WHERE id = $2 AND assigned_to IS NULL
      RETURNING id, full_name, phone
    `, [asesor.id, cand.rows[0].id, maxIntentos]);

    if (upd.rowCount === 0) continue; // se lo llevó otro: sin drama

    const lead = upd.rows[0];
    await query('INSERT INTO activity_log (lead_id, user_id, action) VALUES ($1, $2, $3)',
      [lead.id, asesor.id, 'Asignado automáticamente por disponibilidad']);
    await notificar(asesor.id, lead.id, 'asignacion',
      `Nuevo lead asignado: ${lead.full_name || lead.phone || 'sin nombre'}`);
    asignados++;
  }

  if (asignados > 0) console.log(`[AUTO-ASIGNACION] ${asignados} lead(s) repartidos`);
  return asignados;
}

// Red de seguridad: el lead se recupera solo, sin importar por qué faltó nadie.
async function rescatarLeads() {
  const r = await query(`
    UPDATE leads
    SET assigned_to = NULL, assigned_at = NULL, updated_at = NOW()
    WHERE assigned_to IS NOT NULL
      AND estado = 'pendiente'
      AND COALESCE(attempt_status, 'sin_llamar') = 'sin_llamar'
      AND assigned_at < NOW() - INTERVAL '${MIN_RESCATE} minutes'
    RETURNING id, assigned_to
  `);
  if (r.rowCount > 0) {
    console.log(`[RESCATE] ${r.rowCount} lead(s) sin trabajar devueltos a la cola`);
  }
  return r.rowCount;
}

// Aviso antes de la hora agendada, una sola vez por lead.
async function avisarRellamadas() {
  const r = await query(`
    UPDATE leads
    SET recall_avisado = TRUE
    WHERE estado = 'volver_llamar'
      AND assigned_to IS NOT NULL
      AND recall_date IS NOT NULL
      AND COALESCE(recall_avisado, FALSE) = FALSE
      AND recall_date <= NOW() + INTERVAL '${MIN_AVISO_RECALL} minutes'
      AND recall_date > NOW() - INTERVAL '2 hours'
    RETURNING id, assigned_to, full_name, phone, recall_date
  `);

  for (const l of r.rows) {
    const hora = new Date(l.recall_date).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    await notificar(l.assigned_to, l.id, 'rellamada',
      `Toca llamar a ${l.full_name || l.phone || 'un cliente'} a las ${hora}`);
  }
  if (r.rowCount > 0) console.log(`[RELLAMADAS] ${r.rowCount} aviso(s) enviados`);
  return r.rowCount;
}

async function ciclo() {
  try { await marcarAusentes(); } catch (e) { console.error('[JOB marcarAusentes]', e.message); }
  try { await rescatarLeads(); } catch (e) { console.error('[JOB rescatarLeads]', e.message); }
  try { await autoAsignar(); } catch (e) { console.error('[JOB autoAsignar]', e.message); }
  try { await avisarRellamadas(); } catch (e) { console.error('[JOB avisarRellamadas]', e.message); }
}

module.exports = { ciclo, marcarAusentes, autoAsignar, rescatarLeads, avisarRellamadas, MIN_INACTIVIDAD, MIN_RESCATE };
