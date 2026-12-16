// ===== DASHBOARD.JS — Advisor Panel =====
if (!requireAuth()) throw new Error('Not authorized');

const user = getUser();
let allLeads = [];
let filteredLeads = [];
let currentLead = null;
let currentAttempt = null;
let currentEstado = null;
let currentResultado = null;
let autoRefreshInterval = null;

// ---- INIT ----
document.addEventListener('DOMContentLoaded', () => {
  initUserInfo();
  loadMyLeads();
  loadCounts();
  cargarEstado();

  let notifsPrevias = 0;
  cargarNotifs().then(n => { notifsPrevias = n; });

  // Auto-refresh every 60 seconds
  
  // Server-Sent Events for instant notification
  const token = localStorage.getItem('crm_token');
  if (token) {
    const evs = new EventSource('/api/events?token=' + token);
    evs.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'reload_leads') {
          showToast('Tienes una actualización de Leads', 'info', 5000);
          loadMyLeads(true);
          loadCounts();
        }
      } catch (err) {}
    };
  }

  autoRefreshInterval = setInterval(() => {
    loadMyLeads(true);
    loadCounts();
  }, 60000);

  // Las notificaciones van más rápido que el refresco general: un lead recién
  // asignado debe avisarse enseguida, no hasta el siguiente minuto.
  setInterval(async () => {
    const n = await cargarNotifs();
    if (n > notifsPrevias) {
      showToast('Tienes una notificación nueva', 'info', 5000);
      loadMyLeads(true);
      loadCounts();
    }
    notifsPrevias = n;
  }, 20000);

  // --- Heartbeat Logic (Evita que la regla de 10 minutos quite el lead) ---
  let lastActivityTime = Date.now();
  const resetActivity = () => { lastActivityTime = Date.now(); };
  
  // Escuchar a nivel de documento, pero podríamos limitarlo al panel si queremos.
  // Escuchar a nivel de todo el CRM asegura que si navega en otras pestañas del CRM,
  // mantenga vivo el lead que tiene abierto.
  document.addEventListener('mousemove', resetActivity);
  document.addEventListener('keydown', resetActivity);
  document.addEventListener('scroll', resetActivity, true);
  document.addEventListener('click', resetActivity);

  setInterval(() => {
    // Si hay un lead abierto y hubo actividad en los últimos 3 minutos...
    if (currentLead && currentLead.id && (Date.now() - lastActivityTime < 3 * 60000)) {
      apiCall('POST', `/api/leads/${currentLead.id}/heartbeat`).catch(() => {});
    }
  }, 2.5 * 60000); // Se envía cada 2.5 minutos (antes del límite de 10)

});

function initUserInfo() {
  const displayName = user.nombre || user.name || 'Usuario';
  document.getElementById('userName').textContent = displayName;
  document.getElementById('userAvatar').textContent = displayName.charAt(0).toUpperCase();

  if (['administrador', 'admin', 'team_leader'].includes(user.rol) || user.rol_global === 'admin') {
    const backBtn = document.getElementById('btnBackToAdmin');
    if (backBtn) {
      backBtn.style.display = 'flex';
      if (user.rol === 'team_leader') {
        backBtn.innerHTML = `<svg class="nav-icon-svg" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> Volver a Hub TL`;
      }
    }
  }

  // La búsqueda por teléfono está disponible para todos: el caso de uso es que
  // el cliente devuelva la llamada. Antes se comprobaba que lead_rep contuviera
  // 'G6', pero el grupo real se llama "JOSE ROJAS (GRUPO 6)" y nunca coincidía,
  // así que solo los administradores llegaban a verla.
  const wrap = document.getElementById('phoneSearchWrap');
  if (wrap) wrap.style.display = 'block';
}

// Close phone search dropdown on outside click
document.addEventListener('click', (e) => {
  const results = document.getElementById('phoneSearchResults');
  const input = document.getElementById('phoneSearchInput');
  if (results && results.style.display !== 'none' && !results.contains(e.target) && e.target !== input) {
    results.style.display = 'none';
  }
});

// ---- SECTIONS ----
// Una sola vista de leads con chips de estado. Antes eran tres secciones
// separadas, y la de agendados no dejaba abrir la ficha completa del lead.
const sections = {
  leads:   { el: 'sectionLeads',   nav: 'navLeads',   title: 'Leads',             sub: 'Gestiona tus oportunidades de venta' },
  myStats: { el: 'sectionMyStats', nav: 'navMyStats', title: 'Mis Estadísticas',  sub: 'Tu rendimiento de ventas' },
  // Lip (public/secciones/lip/js/lip.js): solo aparece en el menú si la persona tiene acceso en Usuarios y Accesos.
  lip:     { el: 'sectionLip',     nav: 'navLip',     title: 'Lip',               sub: 'Tus ventas, leads y llamadas, con Gemini' }
};

// Filtro múltiple. Arranca en asignados: los agendados tienen su propio chip y
// no deben mezclarse con lo que toca llamar ahora.
const estadosVisibles = new Set(['pendiente']);

function toggleEstadoChip(estado) {
  const chip = document.querySelector(`.estado-chip[data-estado="${estado}"]`);
  if (estadosVisibles.has(estado)) {
    // Nunca dejar los tres apagados: la lista quedaría vacía sin explicación
    if (estadosVisibles.size === 1) return;
    estadosVisibles.delete(estado);
    chip?.classList.remove('active');
  } else {
    estadosVisibles.add(estado);
    chip?.classList.add('active');
  }
  loadMyLeads();
}

function showSection(name) {
  const sec = sections[name];
  if (!sec) return;

  Object.keys(sections).forEach(k => {
    document.getElementById(sections[k].el).style.display = 'none';
  });
  document.getElementById(sec.el).style.display = 'block';

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (sec.nav) document.getElementById(sec.nav).classList.add('active');

  document.getElementById('sectionTitle').textContent = sec.title;
  document.getElementById('sectionSubtitle').textContent = sec.sub;

  if (name === 'myStats') loadMyStats();
  if (name === 'lip' && window.Lip) window.Lip.abrir();
}

// ---- LOAD LEADS ----
async function loadMyLeads(silent = false) {
  try {
    // Una consulta por estado seleccionado; el backend filtra de a uno
    const partes = await Promise.all(
      [...estadosVisibles].map(e =>
        apiCall('GET', `/api/leads?limit=100&estado=${e}&view=advisor`).catch(() => null))
    );
    const juntos = partes.filter(Boolean).flatMap(d => d.leads || []);

    allLeads = juntos;
    filteredLeads = [...allLeads];
    renderLeadsList(filteredLeads);

    if (!silent) {
      const ind = document.getElementById('syncIndicator');
      ind.textContent = `Actualizado: ${new Date().toLocaleTimeString('es-CO')}`;
    }
  } catch (err) {
    if (!silent) showToast('Error cargando leads: ' + err.message, 'error');
  }
}

// ---- RENDER LEADS LIST ----
function renderLeadsList(leads) {
  const list = document.getElementById('leadsList');
  if (!leads || leads.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <h3>No tienes leads activos</h3>
        <p>Haz clic en "Tomar Siguiente Lead" para recibir uno</p>
      </div>`;
    return;
  }

  list.innerHTML = leads.map(l => leadCardHTML(l, false)).join('');
}

function leadCardHTML(lead, fullWidth) {
  const timerHtml = getTimerHTML(lead.lead_date || lead.created_at);
  const initials = escHtml((lead.full_name || '?').split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase());
  const isActive = currentLead && currentLead.id === lead.id;

  return `
    <div class="lead-item ${lead.estado} ${isActive ? 'active-item' : ''}" onclick="openLead(${lead.id})" id="lead-item-${lead.id}">
      <div class="lead-avatar">${initials}</div>
      <div class="lead-info">
        <div class="lead-name">${escHtml(lead.full_name) || 'Sin nombre'}</div>
        <div class="lead-phone"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px;"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 13.5 19.79 19.79 0 0 1 1.57 4.9 2 2 0 0 1 3.54 2.72h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.91 10a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>${escHtml(lead.phone) || '—'}</div>
        <div class="lead-meta"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px;"><path d="M11 5H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h5"/><path d="m17 5 3-1v16l-3-1-8-4V9l8-4z"/></svg>${escHtml(lead.campaign) || 'Sin campaña'} ${lead.cuenta ? `| ${escHtml(lead.cuenta)}` : ''}</div>
      </div>
      <div class="lead-badges">
        ${timerHtml}
        ${badgeEstado(lead.estado)}
        ${badgeAttempt(lead.attempt_status)}
      </div>
    </div>`;
}

function filterLeads(query) {
  const q = query.toLowerCase();
  filteredLeads = allLeads.filter(l =>
    (l.full_name || '').toLowerCase().includes(q) ||
    (l.phone || '').includes(q) ||
    (l.campaign || '').toLowerCase().includes(q)
  );
  renderLeadsList(filteredLeads);
}

// ---- CLAIM NEXT LEAD ----
async function claimNextLead() {
  const btn = document.getElementById('claimBtn');
  btn.disabled = true;
  btn.innerHTML = 'Asignando...';

  try {
    const data = await apiCall('POST', '/api/leads/claim-next', {});
    if (!data) return;

    if (!data.lead) {
      showToast(data.message || 'No hay leads disponibles', 'info');
      return;
    }

    showToast(`Lead asignado: ${data.lead.full_name || data.lead.phone}`, 'success');
    await loadMyLeads(true);
    openLead(data.lead.id);
    await loadCounts();

  } catch (err) {
    const msg = err.message || 'Error desconocido';
    if (msg.includes('cerrar') || msg.includes('lead actual') || msg.includes('Debe cerrar')) {
      showToast('⚠️ ' + msg, 'warning', 6000);
    } else {
      showToast('Error: ' + msg, 'error');
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> Tomar Siguiente Lead';
  }
}

// ---- DISPONIBILIDAD Y NOTIFICACIONES ----
let estoyDisponible = false;
let ultimaInteraccion = Date.now();

// Solo cuenta la interacción real. Tener la pestaña abierta no prueba que haya
// alguien delante, y es justo el caso que deja leads asignados sin atender.
['mousedown', 'keydown', 'touchstart', 'wheel'].forEach(ev =>
  document.addEventListener(ev, () => { ultimaInteraccion = Date.now(); }, { passive: true })
);

function pintarEstado() {
  const dot = document.getElementById('statusDot');
  const lbl = document.getElementById('statusLabel');
  const btn = document.getElementById('statusToggle');
  if (!dot || !lbl || !btn) return;
  dot.style.background = estoyDisponible ? 'var(--success)' : 'var(--text-muted)';
  lbl.textContent = estoyDisponible ? 'Disponible' : 'Ausente';
  btn.style.borderColor = estoyDisponible ? 'var(--success)' : 'var(--border)';
  btn.style.color = estoyDisponible ? 'var(--success)' : 'var(--text-secondary)';
}

async function cargarEstado() {
  try {
    const r = await apiCall('GET', '/api/presence/me');
    estoyDisponible = r?.disponible === true;
    pintarEstado();
  } catch (e) {}
}

async function toggleDisponible() {
  try {
    const r = await apiCall('POST', '/api/presence', { disponible: !estoyDisponible });
    estoyDisponible = r.disponible;
    ultimaInteraccion = Date.now();
    pintarEstado();
    showToast(estoyDisponible
      ? 'Disponible: el sistema empezará a asignarte leads'
      : 'Ausente: no recibirás leads automáticos', 'info');
    if (estoyDisponible) setTimeout(() => { loadMyLeads(true); loadCounts(); }, 2000);
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// El latido solo sale si hubo interacción reciente y la pestaña está visible.
// Chrome ralentiza las pestañas en segundo plano, así que el margen del
// servidor (10 min) es holgado respecto a este intervalo de 60 s.
setInterval(async () => {
  if (document.visibilityState !== 'visible') return;
  if (Date.now() - ultimaInteraccion > 5 * 60 * 1000) return;
  try {
    const r = await apiCall('POST', '/api/presence/heartbeat', {});
    if (r && r.disponible !== estoyDisponible) { estoyDisponible = r.disponible; pintarEstado(); }
  } catch (e) {}
}, 60000);

async function cargarNotifs(silencioso = true) {
  try {
    const r = await apiCall('GET', '/api/notificaciones');
    const lista = r?.notificaciones || [];
    const badge = document.getElementById('notifCount');
    if (badge) {
      badge.textContent = lista.length > 9 ? '9+' : String(lista.length);
      badge.style.display = lista.length ? 'flex' : 'none';
    }
    const cont = document.getElementById('notifList');
    if (cont) {
      cont.innerHTML = lista.length
        ? lista.map(n => `
            <div style="padding:10px 14px;border-bottom:1px solid var(--border-light);cursor:${n.lead_id ? 'pointer' : 'default'};"
                 ${n.lead_id ? `onclick="abrirDesdeNotif(${n.lead_id}, ${n.id})"` : ''}>
              <div style="font-size:12px;color:var(--text-primary);">${escHtml(n.mensaje)}</div>
              <div style="font-size:10px;color:var(--text-muted);margin-top:3px;">${formatDate(n.created_at)}</div>
            </div>`).join('')
        : '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-muted);">Sin notificaciones</div>';
    }
    return lista.length;
  } catch (e) { return 0; }
}

function toggleNotifs(e) {
  e?.stopPropagation();
  const d = document.getElementById('notifDrop');
  if (!d) return;
  const abrir = d.style.display === 'none';
  d.style.display = abrir ? 'block' : 'none';
  if (abrir) cargarNotifs();
}

async function marcarNotifsLeidas() {
  try { await apiCall('POST', '/api/notificaciones/leer', {}); } catch (e) {}
  cargarNotifs();
}

async function abrirDesdeNotif(leadId, notifId) {
  document.getElementById('notifDrop').style.display = 'none';
  try { await apiCall('POST', '/api/notificaciones/leer', { ids: [notifId] }); } catch (e) {}
  cargarNotifs();
  openLead(leadId);
}

document.addEventListener('click', (e) => {
  const d = document.getElementById('notifDrop');
  const b = document.getElementById('notifBtn');
  if (d && d.style.display !== 'none' && !d.contains(e.target) && !b?.contains(e.target)) {
    d.style.display = 'none';
  }
});

// ---- PHONE SEARCH (G6) ----
let _phoneSearchTimer = null;

// En EE.UU. el número real son los últimos 10 dígitos. Aceptamos que el asesor
// escriba +1 555 000 1234, 15550001234 o 5550001234 indistintamente.
// Un '1' inicial siempre es código de país: en NANP ningún área empieza por 1.
function normalizePhone(value) {
  let digits = (value || '').replace(/[^0-9]/g, '');
  if (digits.length > 1 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length > 10) digits = digits.slice(-10);
  return digits;
}

function handlePhoneSearch(value) {
  const q = normalizePhone(value);
  const resultsEl = document.getElementById('phoneSearchResults');
  clearTimeout(_phoneSearchTimer);
  if (q.length < 6) { if (resultsEl) resultsEl.style.display = 'none'; return; }

  _phoneSearchTimer = setTimeout(async () => {
    try {
      const data = await apiCall('GET', `/api/leads/by-phone/${encodeURIComponent(q)}`);
      if (!data) return;
      if (!data.leads || data.leads.length === 0) {
        resultsEl.innerHTML = '<div style="padding:12px 16px;font-size:13px;color:var(--text-muted);">Sin resultados</div>';
        resultsEl.style.display = 'block';
        return;
      }
      resultsEl.innerHTML = data.leads.map(l => {
        const assignedLabel = l.assigned_to
          ? escHtml(l.advisor_name || 'Otro asesor')
          : '<span style="color:var(--success)">Sin asignar</span>';
        return `<div style="padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--border-light);"
                     onclick="openLeadFromSearch(${l.id})"
                     onmouseover="this.style.background='var(--bg-secondary)'"
                     onmouseout="this.style.background=''">
          <div style="font-size:13px;font-weight:600;">${escHtml(l.full_name) || 'Sin nombre'}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${escHtml(l.phone)}</div>
          <div style="font-size:11px;margin-top:3px;display:flex;align-items:center;gap:6px;">${badgeEstado(l.estado)} ${assignedLabel}</div>
        </div>`;
      }).join('');
      resultsEl.style.display = 'block';
    } catch (err) {
      resultsEl.innerHTML = `<div style="padding:12px;font-size:13px;color:var(--danger);">${escHtml(err.message)}</div>`;
      resultsEl.style.display = 'block';
    }
  }, 400);
}

async function openLeadFromSearch(id) {
  document.getElementById('phoneSearchResults').style.display = 'none';
  document.getElementById('phoneSearchInput').value = '';

  try {
    const data = await apiCall('GET', `/api/leads/${id}`);
    if (!data) return;

    currentLead = data.lead;
    currentAttempt = data.lead.attempt_status;
    currentEstado = data.lead.estado;
    currentResultado = data.lead.resultado;

    renderLeadDetail(data.lead);
    await loadLeadActivity(id);

    // Post-render: adapt footer based on assignment
    const panel = document.getElementById('leadDetailPanel');
    const footer = panel.querySelector('.detail-footer > div:first-child');
    if (!footer) return;

    if (data.lead.assigned_to === null) {
      // Form must be locked so they claim it first, preventing two advisors from working on the same lead simultaneously.
      panel.querySelectorAll('input, textarea, select, .option-btn').forEach(el => el.disabled = true);
      footer.innerHTML = `<button class="btn btn-success btn-full" id="saveBtn" onclick="claimLeadDirect(${data.lead.id})" style="display:flex;align-items:center;justify-content:center;gap:6px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
        Tomar este Lead
      </button>`;
    } else if (data.lead.assigned_to !== user.id) {
      panel.querySelectorAll('input, textarea, select, .option-btn').forEach(el => el.disabled = true);
      footer.innerHTML = `<div style="text-align:center;padding:10px 14px;font-size:13px;color:var(--text-muted);border:1px solid var(--border);border-radius:var(--radius);">
        Asignado a <strong>${data.lead.advisor_name || 'otro asesor'}</strong> — solo lectura
      </div>`;
    }
  } catch (err) {
    showToast('Error cargando lead: ' + err.message, 'error');
  }
}

// Toma el lead y guarda de una vez la gestión que el asesor ya rellenó.
async function claimAndSave(id) {
  const btn = document.getElementById('saveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  try {
    const data = await apiCall('POST', `/api/leads/${id}/claim-direct`, {});
    if (!data) return;
    currentLead = data.lead;   // ya es suyo: saveLead puede escribir sobre él
    await saveLead();          // conserva lo que tenía escrito en el formulario
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
    if (btn) { btn.disabled = false; btn.textContent = 'Asignarme y guardar'; }
  }
}

async function claimLeadDirect(id) {
  const btn = document.getElementById('saveBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = 'Asignando...'; }
  try {
    const data = await apiCall('POST', `/api/leads/${id}/claim-direct`, {});
    if (!data) return;
    showToast('Lead asignado correctamente', 'success');
    await loadMyLeads(true);
    openLead(data.lead.id);
    await loadCounts();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> Asignarme este lead';
    }
  }
}

// Devuelve el panel a su estado inicial tras guardar
function limpiarFichaLead() {
  const panel = document.getElementById('leadDetailPanel');
  if (!panel) return;
  panel.classList.remove('has-lead');
  panel.innerHTML = `
    <div class="empty-state" style="height:100%;display:flex;flex-direction:column;justify-content:center;padding:48px;">
      <div class="claim-banner">
        <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:12px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        <h3>Lead guardado</h3>
        <p>Selecciona otro lead de la lista o toma el siguiente disponible.</p>
        <button class="btn btn-primary" onclick="claimNextLead()" style="margin-top:8px;">
          Tomar Siguiente Lead
        </button>
      </div>
    </div>`;
  document.querySelectorAll('.lead-item').forEach(el => el.classList.remove('active-item'));
}

// ---- OPEN LEAD DETAIL ----
async function openLead(id) {
  window.currentLeadCommentsCount = 0;
  try {
    const data = await apiCall('GET', `/api/leads/${id}`);
    if (!data) return;

    currentLead = data.lead;
    currentAttempt = data.lead.attempt_status;
    currentEstado = data.lead.estado;
    currentResultado = data.lead.resultado;

    renderLeadDetail(data.lead);

    // Load activities
    await loadLeadActivity(id);

    // Update active state in list
    document.querySelectorAll('.lead-item').forEach(el => el.classList.remove('active-item'));
    const leadItem = document.getElementById(`lead-item-${id}`);
    if (leadItem) leadItem.classList.add('active-item');

  } catch (err) {
    showToast('Error cargando lead: ' + err.message, 'error');
  }
}

window.toggleDashboardLeadAdDetails = async function() {
  const box = document.getElementById('d_ad_details_box');
  const btn = document.getElementById('btnLeadAdDetails');
  if (!box || !btn || !currentLead) return;
  if (box.style.display === 'block') {
    box.style.display = 'none';
    btn.textContent = 'Ver detalles';
    return;
  }
  box.style.display = 'block';
  btn.textContent = 'Ocultar detalles';
  if (box.dataset.loaded === '1') return;

  box.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">Cargando detalles del anuncio…</div>';
  try {
    const fecha = (currentLead.lead_date || currentLead.created_at || '').toString().slice(0, 10);
    const qs = new URLSearchParams({ campaign: currentLead.campaign || '', cuenta: currentLead.cuenta || '', fecha });
    const res = await apiCall('GET', `/api/etl/ads/by-lead?${qs.toString()}`);
    const ad = res && res.ad;
    if (!ad) {
      box.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">Sin imagen o descripción registrada.</div>';
      box.dataset.loaded = '1';
      return;
    }
    box.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${ad.imagen_anuncio ? `<img src="${escHtml(ad.imagen_anuncio)}" alt="Anuncio" style="max-width:100%;max-height:260px;object-fit:contain;border-radius:6px;border:1px solid var(--border);background:var(--bg-card);">` : ''}
        ${ad.descripcion ? `<div style="font-size:12.5px;color:var(--text-primary);white-space:pre-wrap;">${escHtml(ad.descripcion)}</div>` : ''}
      </div>`;
    box.dataset.loaded = '1';
  } catch (err) {
    box.innerHTML = `<div style="font-size:12px;color:var(--danger);">Error: ${escHtml(err.message)}</div>`;
  }
};

function renderLeadDetail(lead) {
  const panel = document.getElementById('leadDetailPanel');
  const tpl = document.getElementById('leadDetailTemplate');
  panel.innerHTML = '';
  const clone = tpl.content.cloneNode(true);
  panel.appendChild(clone);
  // Activa la disposición en dos columnas; el estado vacío no la usa
  panel.classList.add('has-lead');

  // Fill info
  document.getElementById('d_name').textContent = lead.full_name || 'Sin nombre';
  document.getElementById('d_campaign').textContent = lead.campaign || 'Sin campaña';
  document.getElementById('d_timer').innerHTML = getTimerHTML(lead.lead_date || lead.created_at);

  if (lead.cuenta) {
    const cBadge = document.getElementById('d_cuenta_badge');
    cBadge.textContent = lead.cuenta;
    cBadge.style.display = 'inline-block';
  }
  const btnAd = document.getElementById('btnLeadAdDetails');
  const boxAd = document.getElementById('d_ad_details_box');
  if (boxAd) { boxAd.style.display = 'none'; boxAd.innerHTML = ''; delete boxAd.dataset.loaded; }
  if (btnAd) {
    btnAd.style.display = lead.has_ad_details ? 'inline-block' : 'none';
    btnAd.textContent = 'Ver detalles';
  }

  if (lead.phone) {
    document.getElementById('d_phone_block').style.display = 'block';
    document.getElementById('d_phone').textContent = lead.phone;
    document.getElementById('d_phone_link').href = `tel:${lead.phone}`;
  } else {
    document.getElementById('d_phone_block').style.display = 'none';
  }

  if (lead.email) {
    document.getElementById('d_email_block').style.display = 'block';
    document.getElementById('d_email').textContent = lead.email;
  } else {
    document.getElementById('d_email_block').style.display = 'none';
  }

  // Canal (columna PLATFORM): solo se muestra si el lead trae el dato
  const platBlock = document.getElementById('d_platform_block');
  if (platBlock) {
    if (lead.platform && String(lead.platform).trim()) {
      platBlock.style.display = 'block';
      document.getElementById('d_platform').textContent = lead.platform;
    } else {
      platBlock.style.display = 'none';
    }
  }

  if (lead.city) {
    document.getElementById('d_city_block').style.display = 'block';
    document.getElementById('d_city').textContent = lead.city;
  } else {
    document.getElementById('d_city_block').style.display = 'none';
  }

  document.getElementById('d_date').textContent = formatDate(lead.lead_date || lead.created_at);

  if (lead.form_responses && lead.form_responses !== '{}') {
    document.getElementById('d_formResponses').style.display = 'block';
    try {
      const obj = JSON.parse(lead.form_responses);
      // Las claves y los valores salen del formulario publico tal cual.
      const str = Object.keys(obj).map(k => `<b>${escHtml(k)}:</b> ${escHtml(obj[k])}`).join('<br>');
      document.getElementById('d_formResponsesContent').innerHTML = str;
    } catch(e) {
      document.getElementById('d_formResponsesContent').textContent = lead.form_responses;
    }
  }

  // Fastgem fields
  if (lead.id_fastgem) document.getElementById('d_id_fastgem').value = lead.id_fastgem;
  if (lead.id_wo) document.getElementById('d_id_wo').value = lead.id_wo;

  // Set option buttons
  selectAttempt(lead.attempt_status || 'sin_llamar', true);
  selectEstado(lead.estado || 'pendiente', true);
  if (lead.resultado) selectResultado(lead.resultado, true);
  // Enforce estado lock rule now that both attempt and estado are loaded
  updateEstadoLeadState(currentAttempt);

  // recall_date llega como objeto Date desde node-postgres, no como texto:
  // llamar .replace() sobre él lanzaba TypeError y rompía el render del lead.
  if (lead.recall_date) {
    const d = new Date(lead.recall_date);
    if (!Number.isNaN(d.getTime())) {
      document.getElementById('d_recall_date').value =
        String(lead.recall_date).replace(' ', 'T').substring(0, 16);
    }
  }
  // Restrict to future dates
  // El mínimo es el inicio de hoy, no el minuto actual: con "ahora" como tope
  // el navegador impedía agendar para hoy más temprano (p. ej. las 9:00 cuando
  // ya han pasado), y el campo se quedaba vacío sin explicar por qué.
  const inicioHoy = new Date();
  inicioHoy.setHours(0, 0, 0, 0);
  document.getElementById('d_recall_date').min =
    new Date(inicioHoy.getTime() - inicioHoy.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  selectIntento(lead.numero_intento || null, true);

  // Visibilidad del selector de intento y del historial.
  // Antes había una rama especial para MGC MASTER que ocultaba ambos; con el
  // retiro del modelo G6/MGC todos los asesores usan la misma vista.
  const intentoGrp = document.getElementById('intentoGroup');
  if (intentoGrp) intentoGrp.style.display = 'block';
  const logCnt = document.getElementById('activityLogContainer');
  if (logCnt) logCnt.style.display = 'block';

  const opt3 = document.getElementById('opt_3er_intento');
  if (opt3) opt3.style.display = 'none';

  const opt1 = document.getElementById('opt_1er_intento');
  if (opt1) {
    if (lead.numero_intento === '1er intento') {
      opt1.disabled = true;
      opt1.style.opacity = '0.5';
      opt1.style.cursor = 'not-allowed';
    } else {
      opt1.disabled = false;
      opt1.style.opacity = '1';
      opt1.style.cursor = 'pointer';
    }
  }
}

async function loadLeadActivity(id) {
  try {
    const data = await apiCall('GET', `/api/leads/${id}/activity`);
    if (!data) return;
    
    const logContainer = document.getElementById('leadActivityLog');
    if (!logContainer) return;
    
    if (!data.activity || data.activity.length === 0) {
      logContainer.innerHTML = '<div class="empty-state">No hay actividad registrada</div>';
      return;
    }
    
    const items = data.activity.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    logContainer.innerHTML = items.map(i => {
      const dateStr = new Date(i.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
      if (i.type === 'comment') {
        return `<div style="background:var(--info-bg);padding:8px 12px;border-radius:12px;border-bottom-left-radius:2px;align-self:flex-start;max-width:85%;">
          <div style="font-size:11px;opacity:0.7;margin-bottom:4px;">[${dateStr}] ${escHtml(i.author || 'Usuario')}:</div>
          <div>${escHtml(i.detail)}</div>
        </div>`;
      } else {
        return `<div style="font-size:12px;color:var(--text-muted);text-align:center;padding:4px;">
          <i>[${dateStr}] ${escHtml(i.author || 'Sistema')}: ${escHtml(i.detail)}</i>
        </div>`;
      }
    }).join('');
  } catch (err) {
    console.error('Error loading activity:', err);
  }
}

async function addLeadComment() {
  if (!currentLead) return;
  const input = document.getElementById('newCommentText');
  const text = input.value.trim();
  if (!text) return;
  
  try {
    await apiCall('POST', `/api/leads/${currentLead.id}/comments`, { comentario: text });
    input.value = '';
    window.currentLeadCommentsCount = (window.currentLeadCommentsCount || 0) + 1;
    await loadLeadActivity(currentLead.id);
  } catch (err) {
    showToast('Error al agregar comentario: ' + err.message, 'error');
  }
}

// ---- FASTGEM LOGIC ----
// Solo se exige si el cliente contestó y hubo gestión que registrar. Queda
// exento si no está interesado, o si únicamente se agendó una rellamada.
function fastgemEsObligatorio() {
  if (currentAttempt !== 'contesta') return false;
  if (currentEstado === 'volver_llamar') return false;
  if (currentResultado === 'no_interesado') return false;
  if (currentResultado === 'no_califica') return false;
  return true;
}

function updateFastgemVisibility() {
  const fgGroup = document.getElementById('fastgemGroup');
  const woGroup = document.getElementById('woGroup');
  if (!fgGroup) return;

  if (currentAttempt === 'contesta') {
    fgGroup.style.display = 'block';
    if (currentEstado === 'completado' && currentResultado === 'venta') {
      woGroup.style.display = 'block';
    } else {
      woGroup.style.display = 'none';
    }
    // El asterisco y el placeholder deben reflejar la regla real: si no es
    // obligatorio, marcarlo como tal solo confunde al asesor.
    const obligatorio = fastgemEsObligatorio();
    const marca = document.getElementById('fgRequiredMark');
    const input = document.getElementById('d_id_fastgem');
    if (marca) marca.style.display = obligatorio ? 'inline' : 'none';
    if (input) input.placeholder = obligatorio ? 'Obligatorio' : 'Opcional en este caso';
  } else {
    fgGroup.style.display = 'none';
    woGroup.style.display = 'none';
  }
}

// ---- ATTEMPT SELECTION ----
const attemptOptions = ['contesta', 'no_contesta', 'buzon', 'otro'];

function selectAttempt(val, silent = false) {
  currentAttempt = val;
  attemptOptions.forEach(a => {
    const btn = document.getElementById(`opt_${a}`);
    if (!btn) return;
    btn.className = `option-btn${a === val ? ` selected-${a}` : ''}`;
  });
  updateFastgemVisibility();
  updateEstadoLeadState(val);

  // Auto-select completado if it's the 3er intento or if we want to enforce it for non-answers
  if (val !== 'contesta' && currentIntento === '3er intento' && !silent) {
    selectEstado('completado');
  }
}

function updateEstadoLeadState(attemptVal) {
  const isContesta = attemptVal === 'contesta';
  // "Otro" también permite agendar: hubo algún contacto y puede requerir volver
  // a llamar, aunque no da para cerrar la gestión (eso sigue pidiendo Contesta).
  const permiteVolver = isContesta || attemptVal === 'otro';

  const btnVolver = document.getElementById('opt_volver_llamar');
  const btnCompletado = document.getElementById('opt_completado');
  if (btnVolver) btnVolver.disabled = !permiteVolver;
  if (btnCompletado) btnCompletado.disabled = !isContesta;

  // Si el estado elegido deja de estar permitido por el nuevo contacto, se
  // vuelve a pendiente para no guardar una combinación inválida.
  if (!permiteVolver && currentEstado === 'volver_llamar') selectEstado('pendiente', true);
  if (!isContesta && currentEstado === 'completado') selectEstado('pendiente', true);
}

let currentIntento = null;
const intentoOptions = ['1er intento', '2do intento', '3er intento'];

function selectIntento(val, silent = false) {
  if (document.getElementById('opt_1er_intento')?.disabled && val !== '1er intento' && val !== '2do intento' && val !== '3er intento') {
    // UI logic prevents unchecking if disabled, just ignore if val is null
    if (!val && currentIntento === '1er intento') return;
  }
  currentIntento = val;
  intentoOptions.forEach(a => {
    const idFriendly = a.replace(' ', '_');
    const btn = document.getElementById(`opt_${idFriendly}`);
    if (!btn) return;
    btn.className = `option-btn${a === val ? ` selected-${idFriendly}` : ''}`;
  });

  // Auto-select completado if 3er intento is selected and not in silent mode
  if (val === '3er intento' && !silent) {
    selectEstado('completado');
  }
}

// ---- ESTADO SELECTION ----
const estadoOptions = ['pendiente', 'volver_llamar', 'completado'];

function selectEstado(val, silent = false) {
  currentEstado = val;
  estadoOptions.forEach(s => {
    const btn = document.getElementById(`opt_${s}`);
    if (!btn) return;
    btn.className = `option-btn${s === val ? ` selected-${s}` : ''}`;
  });

  const recallGrp = document.getElementById('recallDateGroup');
  const resultGrp = document.getElementById('resultadoGroup');
  if (recallGrp) recallGrp.style.display = val === 'volver_llamar' ? 'block' : 'none';
  if (resultGrp) resultGrp.style.display = val === 'completado' ? 'block' : 'none';
  
  updateFastgemVisibility();
}

// ---- RESULTADO SELECTION ----
function selectResultado(val, silent = false) {
  currentResultado = val;
  ['venta', 'no_interesado', 'no_califica'].forEach(r => {
    const btn = document.getElementById(`opt_resultado_${r}`);
    if (!btn) return;
    btn.className = `option-btn${r === val ? ` selected-${r === 'venta' ? 'contesto' : r === 'no_interesado' ? 'intento_1' : 'no_contesta'}` : ''}`;
  });

  updateFastgemVisibility();
}

// ---- SAVE LEAD ----
async function saveLead() {
  if (!currentLead) return;

  // Validation: contesta requires estado change
  if (currentAttempt === 'contesta' && currentEstado === 'pendiente') {
    showToast('⚠️ Debes seleccionar Volver a llamar o Completado cuando el cliente contesta', 'warning');
    return;
  }
  // Validation: otro requires a comment
  if (currentAttempt === 'otro') {
    const commentVal = document.getElementById('newCommentText')?.value?.trim();
    // Si ya agregó un comentario recientemente y le dio al boton azul (está en la lista), lo dejamos pasar
    const hasAddedComment = (window.currentLeadCommentsCount && window.currentLeadCommentsCount > 0);
    if (!commentVal && !hasAddedComment) {
      showToast('⚠️ Añadir un comentario es obligatorio cuando Estado de Contacto es Otro', 'warning');
      document.getElementById('newCommentText')?.focus();
      return;
    }
  }

  // Un lead agendado necesita cuándo volver a llamar. Ojo: el input
  // datetime-local devuelve cadena vacía si la fecha quedó incompleta.
  if (currentEstado === 'volver_llamar' && !document.getElementById('d_recall_date')?.value) {
    showToast('Indica la fecha y hora para volver a llamar', 'warning');
    document.getElementById('d_recall_date')?.focus();
    return;
  }

  // FASTGEM: obligatorio solo si hubo gestión que registrar
  if (fastgemEsObligatorio() && !document.getElementById('d_id_fastgem')?.value?.trim()) {
    showToast('El ID FASTGEM es obligatorio en este caso', 'warning');
    document.getElementById('d_id_fastgem')?.focus();
    return;
  }

  const saveBtn = document.getElementById('saveBtn');
  const saveStatus = document.getElementById('saveStatus');
  saveBtn.disabled = true;
  saveBtn.textContent = '⏳ Guardando...';
  saveStatus.textContent = '';

  const payload = {
    attempt_status: currentAttempt,
    estado: currentEstado,
    resultado: currentEstado === 'completado' ? currentResultado : null,
    recall_date: currentEstado === 'volver_llamar' ? (document.getElementById('d_recall_date')?.value || null) : null,
    numero_intento: currentIntento,
    id_fastgem: document.getElementById('d_id_fastgem')?.value || null,
    id_wo: document.getElementById('d_id_wo')?.value || null,
    new_comment: document.getElementById('newCommentText')?.value?.trim() || null
  };

  try {
    const data = await apiCall('PUT', `/api/leads/${currentLead.id}`, payload);
    if (!data) return;

    showToast('Lead actualizado correctamente', 'success');

    // La ficha se cierra al guardar: el lead ya se gestionó, y dejarlo abierto
    // invitaba a seguir editándolo o a creer que faltaba algo por hacer.
    currentLead = null;
    currentAttempt = currentEstado = currentResultado = null;
    limpiarFichaLead();

    await loadMyLeads(true);
    await loadCounts();
    return;

  } catch (err) {
    showToast('Error al guardar: ' + err.message, 'error');
  } finally {
    // Si el guardado salió bien la ficha ya se cerró y el botón no existe:
    // solo se restaura cuando sigue en pantalla, es decir, tras un error.
    if (saveBtn && saveBtn.isConnected) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Guardar Cambios';
    }
  }
}

// ---- COUNTS (sidebar badges) ----
async function loadCounts() {
  try {
    const data = await apiCall('GET', '/api/leads/my/counts?view=advisor');
    if (!data) return;
    // El contador del menú refleja lo que hay que atender: asignados + agendados
    const pendEl = document.getElementById('navPendingCount');
    if (pendEl) pendEl.textContent = (data.pendiente || 0) + (data.volver_llamar || 0);

    // Los chips llevan su propio conteo, para saber qué hay detrás sin pulsarlos
    const conteos = { pendiente: data.pendiente || 0, volver_llamar: data.volver_llamar || 0, completado: data.completado || 0 };
    const etiquetas = { pendiente: 'Asignados', volver_llamar: 'Agendados', completado: 'Completados' };
    Object.keys(etiquetas).forEach(e => {
      const chip = document.querySelector(`.estado-chip[data-estado="${e}"]`);
      if (chip) chip.textContent = conteos[e] ? `${etiquetas[e]} (${conteos[e]})` : etiquetas[e];
    });
  } catch {}
}

// ---- MY STATS ----
async function loadMyStats() {
  try {
    const filterEl = document.getElementById('myDateFilter');
    const days = filterEl ? filterEl.value : '30';
    const params = days ? `?days=${days}` : '';
    const data = await apiCall('GET', `/api/metrics/my${params}`);
    if (!data || !data.metrics) return;
    const m = data.metrics;
    document.getElementById('statTotal').textContent = m.total || 0;
    document.getElementById('statContestaron').textContent = m.contestaron || 0;
    document.getElementById('statVentas').textContent = m.ventas || 0;
    document.getElementById('statConversion').textContent = `${m.conversion_rate || 0}%`;
  } catch {}
}
