// ===== UTILS.JS - Shared utilities =====
const API = '';  // Same-origin

// Escape obligatorio para todo lo que se incruste con innerHTML.
// El nombre, el telefono y la campana de un lead los escribe quien rellena el
// formulario publico: llegan por Google Sheets sin pasar por nadie. Si se
// pintan tal cual, un nombre como <img src=x onerror=...> ejecuta codigo en la
// sesion de quien abra la tabla, y el token vive en localStorage.
function escHtml(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Theme Init
(function initTheme() {
  const savedTheme = localStorage.getItem('crm_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  
  // Set button text on DOM loaded
  document.addEventListener('DOMContentLoaded', () => {
    updateThemeBtn();
  });
})();

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'light' ? 'dark' : 'light';
  
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('crm_theme', newTheme);
  localStorage.setItem('ts-theme', newTheme);
  
  updateThemeBtn();
  if (window.HubDashboardManager && typeof window.HubDashboardManager.refreshCurrentSection === 'function') {
    window.HubDashboardManager.refreshCurrentSection();
  }
}

function updateThemeBtn() {
  const sw = document.getElementById('themeToggleSwitch');
  if (sw) {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    sw.checked = !isLight; // checked = dark mode (moon side)
  }
}


function getToken() {
  return localStorage.getItem('crm_token');
}

function getUser() {
  const u = localStorage.getItem('crm_user');
  return u ? JSON.parse(u) : null;
}

function logout() {
  localStorage.removeItem('crm_token');
  localStorage.removeItem('crm_user');
  window.location.href = '/leads';
}

// ---------------------------------------------------------------------------
// Preview User (admin viendo como X)
// ---------------------------------------------------------------------------
//
// El admin arranca un preview desde admin.js. Aqui vive solo lo compartido:
// aplicar el token nuevo redirigiendo al panel que toca, salir del preview y
// pintar el banner persistente que avisa al admin que lo que esta viendo no es
// su propia sesion. El banner se renderiza en todas las paginas que carguen
// utils.js (admin, dashboard asesor y, por si acaso, group).
function applyAuth(token, user, redirect) {
  localStorage.setItem('crm_token', token);
  localStorage.setItem('crm_user', JSON.stringify(user));
  if (redirect) window.location.href = redirect;
}

function enPreview() {
  const u = getUser();
  return !!(u && u.preview_of);
}

async function exitPreview() {
  try {
    const data = await apiCall('POST', '/api/auth/exit-preview', {});
    if (!data || !data.token) return;
    applyAuth(data.token, data.user, data.redirect || '/leads-admin');
  } catch (err) {
    // Si el backend ya no reconoce el claim (p.ej. secret rotado), al menos
    // lo sacamos de la sesion para que no quede atrapado.
    console.warn('exit-preview fallo:', err.message);
    logout();
  }
}

function renderPreviewBanner() {
  if (!enPreview()) return;
  if (document.getElementById('previewBanner')) return;
  const u = getUser();
  const bar = document.createElement('div');
  bar.id = 'previewBanner';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#f59e0b;color:#1f2937;padding:8px 16px;display:flex;align-items:center;gap:12px;justify-content:center;font-size:13px;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,0.15);';
  bar.innerHTML = `
    <span style="font-size:16px;">👁️</span>
    <span>VISTA DE PRUEBA — Viendo como <strong>${escHtml(u.nombre || '')}</strong> (${escHtml(u.rol || '')})${u.preview_admin ? ` · iniciada por ${escHtml(u.preview_admin)}` : ''}</span>
    <button id="btnExitPreview" style="margin-left:auto;background:#1f2937;color:#f59e0b;border:none;padding:6px 14px;border-radius:4px;font-weight:700;cursor:pointer;font-size:12px;">Salir del preview</button>
  `;
  document.body.appendChild(bar);
  // El banner se superpone al layout. Se desplaza el contenido hacia abajo
  // para que no tape el topbar ni el sidebar.
  document.body.style.paddingTop = (parseInt(getComputedStyle(document.body).paddingTop) || 0) + bar.offsetHeight + 'px';
  document.getElementById('btnExitPreview').onclick = exitPreview;
}

document.addEventListener('DOMContentLoaded', renderPreviewBanner);

/**
 * El rol de administrador convive escrito de dos formas en la base: unas filas
 * de usuario_permisos_sistemas dicen 'admin' y otras 'administrador'. Y
 * rol_global vale 'user' para casi todo el mundo, incluidos los
 * administradores, asi que por si solo no distingue a nadie.
 *
 * Se normaliza aqui, en el unico punto por el que pasan todas las paginas, para
 * que la grafia deje de decidir quien entra. Sin esto, un administrador con la
 * fila escrita como 'admin' entraba al login, el servidor lo mandaba a
 * /leads-admin, y requireAuth lo rebotaba a /leads-user.
 */
function rolNormalizado(user) {
  const rol = (user.rol || '').toLowerCase();
  const global = (user.rol_global || '').toLowerCase();
  if (rol === 'admin' || rol === 'administrador') return 'administrador';
  if (global === 'admin' || global === 'administrador') return 'administrador';
  return rol;
}

function esAdministrador(user) {
  return rolNormalizado(user) === 'administrador';
}

function requireAuth(roles) {
  const token = getToken();
  const user = getUser();
  if (!token || !user) { window.location.href = '/leads'; return false; }
  // Support single role string or array of roles
  if (roles) {
    const allowedRoles = Array.isArray(roles) ? roles : [roles];
    const rol = rolNormalizado(user);
    if (!allowedRoles.includes(rol)) {
      // Redirect to their correct page
      if (rol === 'administrador') window.location.href = '/leads-admin';
      else if (rol === 'team_leader') window.location.href = '/leads-group';
      else window.location.href = '/leads-user';
      return false;
    }
  }
  return true;
}

async function apiCall(method, path, body, _retry = 0) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  if (res.status === 401) { logout(); return null; }

  // Auto-retry once on rate limit (429) after 5 seconds
  if (res.status === 429 && _retry < 1) {
    showToast('Espera un momento, reintentando...', 'info', 5000);
    await new Promise(r => setTimeout(r, 5000));
    return apiCall(method, path, body, _retry + 1);
  }

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error del servidor');
  return data;
}

// Toast notifications
function showToast(message, type = 'info', duration) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const effectiveDuration = duration || (type === 'error' ? 7500 : type === 'warning' ? 5500 : 3800);
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type} show`;
  toast.style.cssText = 'opacity:1;pointer-events:auto;position:relative;bottom:auto;left:auto;transform:none;';
  toast.innerHTML = `
    <span style="flex-shrink:0;">${icons[type] || ''}</span>
    <span style="flex:1;line-height:1.4;">${escHtml(message)}</span>
    <button type="button" onclick="this.parentElement.remove()" title="Cerrar aviso" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;font-size:16px;line-height:1;padding:0 2px;margin-left:6px;">×</button>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    if (!toast.isConnected) return;
    toast.style.animation = 'slideInRight 0.3s ease reverse';
    setTimeout(() => toast.remove(), 300);
  }, effectiveDuration);
}

// Badge HTML
function badgeAttempt(val) {
  const labels = {
    sin_llamar: '📵 Sin llamar',
    contesta: '🟢 Contesta',
    no_contesta: '🔴 No contesta',
    buzon: '📭 Buzón',
    otro: '❓ Otro',
    intento_1: '🔴 1er intento',
    intento_2: '🟡 2do intento',
    intento_3: '🟠 3er intento',
    contesto: '🟢 Contestó'
  };
  return `<span class="badge badge-${escHtml(val)}">${labels[val] || escHtml(val) || '—'}</span>`;
}

// numero_intento guarda el texto completo ('1er intento'...). Se muestra
// abreviado para que no rompa el ancho de la columna.
function badgeIntento(val) {
  if (!val) return '<span class="badge badge-sin_asignar">Sin intento</span>';
  const cortos = { '1er intento': '1º', '2do intento': '2º', '3er intento': '3º', '4to intento': '4º' };
  const clases = { '1er intento': 'intento_1', '2do intento': 'intento_2', '3er intento': 'intento_3', '4to intento': 'no_contesta' };
  return `<span class="badge badge-${clases[val] || 'sin_asignar'}">${cortos[val] || escHtml(val)}</span>`;
}

function badgeEstado(val) {
  const labels = { pendiente: '⏳ Pendiente', volver_llamar: '🔄 Volver a llamar', completado: '✅ Completado' };
  return `<span class="badge badge-${escHtml(val)}">${labels[val] || escHtml(val)}</span>`;
}

function badgeResultado(val) {
  if (!val) return '';
  // 'prospecto' se conserva para los leads cerrados antes del cambio de regla
  const labels = { venta: 'Venta', no_interesado: 'No interesado', no_califica: 'No califica', prospecto: 'Prospecto (histórico)' };
  return `<span class="badge badge-${escHtml(val)}">${labels[val] || escHtml(val)}</span>`;
}

// Timer from lead date
function getTimerHTML(leadDate) {
  if (!leadDate) return '';
  const now = new Date();
  const then = new Date(leadDate);
  const diffMs = now - then;
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);

  let cls, icon, label;
  if (hours < 1) { cls = 'timer-fresh'; icon = '🟢'; label = `${mins}m`; }
  else if (hours < 4) { cls = 'timer-warm'; icon = '🟡'; label = `${hours}h ${mins}m`; }
  else if (hours < 24) { cls = 'timer-hot'; icon = '🟠'; label = `${hours}h`; }
  else { cls = 'timer-cold'; icon = '🔴'; label = `${Math.floor(hours/24)}d`; }

  return `<span class="timer-display ${cls}">${icon} ${label}</span>`;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatCurrency(val) {
  if (!val) return '$0';
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(val);
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}

// Pareja de closeModal: los modales del admin usan .modal-overlay con
// display:flex para centrar. Antes cada caller hacia el style a mano, lo que
// provocaba inconsistencias cuando algun modal se abria con 'block' y rompia
// el centrado.
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'flex';
}

// Section navigation helper
function activateNav(activeId, allIds) {
  allIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
  });
  const active = document.getElementById(activeId);
  if (active) active.classList.add('active');
}
