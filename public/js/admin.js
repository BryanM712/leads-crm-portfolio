let allAdvisors = [];
// ===== ADMIN.JS — Admin Panel =====
if (!requireAuth(['administrador', 'team_leader'])) throw new Error('Not authorized');

const HUB_ICONS = {
  cal: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;flex-shrink:0;"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  lock: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;flex-shrink:0;"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  user: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  building: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></svg>',
  edit: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;flex-shrink:0;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
  warn: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><path d="m10.29 3.86-8.18 14A2 2 0 0 0 3.82 21h16.36a2 2 0 0 0 1.71-3l-8.18-14a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  x: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
  refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
  bolt: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;flex-shrink:0;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  upload: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
  file: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>'
};

const user = getUser();
let advisorsList = [];
let currentPage = 1;
let currentReassignLeadId = null;
let timelineChart = null;
let statusChart = null;
// Por defecto, los leads más recientes primero (Z-A por fecha del lead)
let sortCol = 'lead_date';
let sortDir = 'DESC';

let lastTotalLeads = null;
let _refreshTimer = null;

// ---- FILTER STATE ----
const filterState = { from: null, to: null, cuenta: '', campaign: '', asesor: '', leadRep: '' };

function getFilterParams() {
  const p = new URLSearchParams();
  if (filterState.from) p.set('from', filterState.from);
  if (filterState.to) p.set('to', filterState.to);
  if (filterState.cuenta) p.set('cuenta', filterState.cuenta);
  if (filterState.campaign) p.set('campaign', filterState.campaign);
  if (filterState.asesor) p.set('asesor', filterState.asesor);
  if (filterState.leadRep) p.set('lead_rep', filterState.leadRep);
  const s = p.toString();
  return s ? '?' + s : '';
}

function getFilterDescription() {
  const lbl = document.getElementById('periodBtnLabel');
  if (lbl?.textContent) return lbl.textContent.trim();
  if (filterState.from && filterState.to) return `${filterState.from} → ${filterState.to}`;
  if (filterState.from) return `Desde ${filterState.from}`;
  return 'Todo el tiempo';
}

function updatePeriodBtn() {
  const lbl = document.getElementById('periodBtnLabel');
  if (!lbl) return;
  const LABELS = { today: 'Hoy', yesterday: 'Ayer', '7': '7 días', '30': '30 días', month: 'Este mes', '90': 'Trimestre', all: 'Origen' };
  const active = document.querySelector('.quick-date-btn.active[data-preset]');
  if (active) {
    lbl.textContent = LABELS[active.dataset.preset] || active.textContent.trim();
  } else if (filterState.from) {
    const fmt = d => d.split('-').reverse().join('/');
    lbl.textContent = filterState.to ? `${fmt(filterState.from)} → ${fmt(filterState.to)}` : `Desde ${fmt(filterState.from)}`;
  } else {
    lbl.textContent = 'Período';
  }
}

function setQuickDate(preset) {
  const today = new Date();
  const toDateStr = today.toISOString().split('T')[0];
  let fromDateStr = null;
  let toFinal = toDateStr;

  if (preset === 'today') {
    fromDateStr = toDateStr;
    toFinal = toDateStr;
  } else if (preset === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    fromDateStr = y.toISOString().split('T')[0];
    toFinal = fromDateStr;
  } else if (preset === 'month') {
    fromDateStr = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
  } else if (preset === 'all') {
    fromDateStr = null;
    toFinal = null;
  } else {
    const d = new Date(today);
    d.setDate(d.getDate() - parseInt(preset));
    fromDateStr = d.toISOString().split('T')[0];
  }

  filterState.from = fromDateStr;
  filterState.to = preset === 'all' ? null : toFinal;

  const fromEl = document.getElementById('filterFrom');
  const toEl = document.getElementById('filterTo');
  if (fromEl) fromEl.value = fromDateStr || '';
  if (toEl) toEl.value = (preset === 'all' ? '' : toFinal) || '';

  document.querySelectorAll('.quick-date-btn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.quick-date-btn[data-preset="${preset}"]`);
  if (btn) btn.classList.add('active');

  updatePeriodBtn();
  const drop = document.getElementById('periodPickerDropdown');
  if (drop) drop.style.display = 'none';
  debouncedRefresh();
}

function onFilterChange() {
  filterState.from = document.getElementById('filterFrom')?.value || null;
  filterState.to = document.getElementById('filterTo')?.value || null;
  filterState.cuenta = document.getElementById('filterCuenta')?.value || '';
  filterState.campaign = document.getElementById('filterCampaign')?.value || '';
  filterState.asesor = document.getElementById('filterAsesor')?.value || '';
  filterState.leadRep = document.getElementById('filterLeadRep')?.value || '';
  document.querySelectorAll('.quick-date-btn').forEach(b => b.classList.remove('active'));
  updatePeriodBtn();
  resetAnalisisTabLoaded();
  debouncedRefresh();
}

function togglePeriodPicker(e) {
  e?.stopPropagation();
  const drop = document.getElementById('periodPickerDropdown');
  if (!drop) return;
  drop.style.display = drop.style.display === 'none' ? 'block' : 'none';
}

// Close period picker when clicking outside
document.addEventListener('click', (e) => {
  const drop = document.getElementById('periodPickerDropdown');
  const btn = document.getElementById('periodPickerBtn');
  if (drop && drop.style.display !== 'none' && !drop.contains(e.target) && !btn?.contains(e.target)) {
    drop.style.display = 'none';
  }
});

async function loadFilterOptions() {
  try {
    const data = await apiCall('GET', '/api/metrics/filter-options');
    if (!data) return;

    const populate = (elId, items, labelKey) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const cur = el.value;
      const firstOpt = el.options[0]?.outerHTML || '';
      el.innerHTML = firstOpt;
      items.forEach(item => {
        const opt = document.createElement('option');
        opt.value = typeof item === 'object' ? item[labelKey] : item;
        opt.textContent = typeof item === 'object' ? item.nombre : item;
        el.appendChild(opt);
      });
      el.value = cur;
    };

    populate('filterCuenta', data.cuentas || [], null);
    populate('filterCampaign', data.campaigns || [], null);
    populate('filterAsesor', data.advisors || [], 'id');

    // LEAD REP only for admin
    const leadRepEl = document.getElementById('filterLeadRep');
    if (leadRepEl && user.rol_global === 'admin') {
      leadRepEl.style.display = '';
      populate('filterLeadRep', data.leadReps || [], null);
    }
  } catch (err) {
    console.warn('Could not load filter options:', err.message);
  }
}

function debouncedRefresh() {
  clearTimeout(_refreshTimer);
  _refreshTimer = setTimeout(refreshAll, 400);
}

document.addEventListener('DOMContentLoaded', () => {
  // Por defecto: hoy. El equipo trabaja sobre lo que entra en el día.
  //
  // Antes esto se hacia DESPUES de showSection('analisis'), que ya disparaba la
  // carga de datos con filterState vacio, y el label del boton (hard-coded en
  // "30 dias" en el HTML) nunca se sincronizaba con el filtro real. Resultado:
  // la UI anunciaba "30 dias" pero mostraba datos de ayer+hoy sin filtrar, y en
  // "Por Asesor" / "Por Cuenta" aparecia una sola fila -el unico asesor con
  // actividad en el dia- hasta que el usuario volvia a clicar "30 dias" a mano.
  // Ahora se setea PRIMERO para que la primera carga y la UI coincidan.
  const hoyStr = new Date().toISOString().split('T')[0];
  filterState.from = hoyStr;
  filterState.to = hoyStr;
  const fromEl = document.getElementById('filterFrom');
  const toEl = document.getElementById('filterTo');
  if (fromEl) fromEl.value = hoyStr;
  if (toEl) toEl.value = hoyStr;
  document.querySelectorAll('.quick-date-btn').forEach(b => b.classList.remove('active'));
  const btnHoy = document.querySelector('.quick-date-btn[data-preset="today"]');
  if (btnHoy) btnHoy.classList.add('active');
  updatePeriodBtn();

  initUserInfo();
  if (typeof applyHubRouteFromHash === 'function') applyHubRouteFromHash();
  else showSection('analisis');
  // probarAccesoMarketing(); // Ocultado para unificar usuarios

  loadFilterOptions();
  populateAdvisorsDropdown();
  populateCampaignsDropdown();
  populateLeadsAdvisorFilter();
});

window._userEffectivePerms = null;

function _setNavPermVisible(elId, visible) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.dataset.permHidden = visible ? '0' : '1';
  el.style.display = visible ? '' : 'none';
}

window.applyEffectiveMenuPermissions = function(perms) {
  // Menús retirados permanentemente del sidebar
  _setNavPermVisible('navTeamSales', false);
  _setNavPermVisible('navDocs', false);
  _setNavPermVisible('navSolicitudes', false);

  if (!perms || typeof perms !== 'object') return;
  window._userEffectivePerms = perms;

  const isAllowed = (slug, fallback = false) => {
    if (Object.prototype.hasOwnProperty.call(perms, slug)) return !!perms[slug]?.allowed;
    return fallback;
  };

  // Respetar siempre la matriz/overrides del usuario (en admin o preview/team_leader)
  _setNavPermVisible('navAnalisis', isAllowed('dash_leads', true));
  const hasAnyDashTab = ['dash_marketing', 'dash_team_sales', 'dash_metas', 'dash_fastgem', 'dash_fastgem_leads', 'dash_meta_leads', 'dash_ring_central', 'dash_email']
    .some(s => isAllowed(s, false));
  _setNavPermVisible('navMarketing', isAllowed('dash_main', hasAnyDashTab) && hasAnyDashTab);
  _setNavPermVisible('navCruceDatos', isAllowed('cruce', false));
  _setNavPermVisible('navAllLeads', isAllowed('crm_leads_meta', false));
  _setNavPermVisible('navTeam', isAllowed('crm_usuarios', false));
  _setNavPermVisible('navEtl', isAllowed('crm_etl', false));
  _setNavPermVisible('navMediaLibrary', isAllowed('crm_media', esAdministrador(user)));
  _setNavPermVisible('navTickets', isAllowed('crm_tickets', false));
  _setNavPermVisible('navPreviewUser', isAllowed('tools_preview_user', esAdministrador(user)));
  _setNavPermVisible('navAsesorPanel', isAllowed('asesor_panel', true));

  // Sub-items de Cruce de Datos
  const cruceMap = {
    elegible: 'cruce_elegible',
    usuarios: 'cruce_usuarios',
    cuentas: 'cruce_cuentas',
    proveedores: 'cruce_proveedores',
    metas: 'cruce_metas'
  };
  document.querySelectorAll('#navCruceSubList .nav-sub-item').forEach(btn => {
    const sub = btn.getAttribute('data-crucesub');
    const slug = cruceMap[sub];
    if (slug) btn.style.display = isAllowed(slug, esAdministrador(user)) ? 'flex' : 'none';
  });

  if (typeof applyUserDashboardPermissions === 'function') applyUserDashboardPermissions();
  if (typeof onSidebarSearchInput === 'function') {
    const inp = document.getElementById('sidebarSearchInput');
    onSidebarSearchInput(inp ? inp.value : '');
  }
};

window.__USER_PHOTOS = window.__USER_PHOTOS || {};
window.__LEADER_PHOTOS = window.__LEADER_PHOTOS || {};

window.getUserThumbPhoto = function(key) {
  if (!key) return null;
  const k = String(key).trim();
  if (!k) return null;
  const uMap = window.__USER_PHOTOS || {};
  const lMap = window.__LEADER_PHOTOS || {};
  return uMap[k] || uMap[k.toLowerCase()] || lMap[k] || lMap[k.toLowerCase()] || null;
};

window.loadGlobalUserPhotos = async function() {
  try {
    const res = await apiCall('GET', '/api/etl/user-photos');
    if (!res || !res.ok || !Array.isArray(res.users)) return;
    window.__USER_PHOTOS = window.__USER_PHOTOS || {};
    window.__LEADER_PHOTOS = window.__LEADER_PHOTOS || {};
    res.users.forEach(u => {
      const thumb = u.foto_thumb_url || u.foto_url;
      if (!thumb) return;
      const addKey = (map, val) => {
        if (!val) return;
        const s = String(val).trim();
        if (!s) return;
        map[s] = thumb;
        map[s.toLowerCase()] = thumb;
      };
      addKey(window.__USER_PHOTOS, u.nombre);
      if (Array.isArray(u.aliases)) u.aliases.forEach(a => addKey(window.__USER_PHOTOS, a));
      if (u.is_leader && u.lead_rep) {
        addKey(window.__LEADER_PHOTOS, u.lead_rep);
        addKey(window.__LEADER_PHOTOS, u.nombre);
        const m = /GRUPO\s*(\d+)/i.exec(u.lead_rep);
        if (m) addKey(window.__LEADER_PHOTOS, 'G' + m[1]);
      }
    });
  } catch (_) {}
};

window.loadAndApplyUserMenuPermissions = async function() {
  try {
    const res = await apiCall('GET', '/api/accesos/mis-permisos');
    if (res && res.ok && res.permisos) {
      applyEffectiveMenuPermissions(res.permisos);
    }
  } catch (_) { /* fallback a permisos base */ }
};

function initUserInfo() {
  const displayName = user.nombre || user.name || 'Usuario';
  document.getElementById('userName').textContent = displayName;
  _setNavPermVisible('navTeamSales', false);
  _setNavPermVisible('navDocs', false);
  _setNavPermVisible('navSolicitudes', false);
  _setNavPermVisible('navEtl', !!(esAdministrador(user) || user.permiso_carga_leads));
  _setNavPermVisible('navMediaLibrary', !!esAdministrador(user));

  document.getElementById('userAvatar').textContent = displayName.charAt(0).toUpperCase();
  if (typeof applyUserDashboardPermissions === 'function') applyUserDashboardPermissions();

  // Team Leader: comparte panel con admin pero ve solo lo que le toca según su matriz de accesos.
  if (user.rol === 'team_leader') {
    const subLabel = document.querySelector('.sidebar-brand .brand-sub');
    if (subLabel) subLabel.textContent = 'Team Leader';
    const roleEl = document.querySelector('.sidebar-user .user-role');
    if (roleEl) roleEl.textContent = 'Team Leader';
    const headerTitle = document.querySelector('title');
    if (headerTitle) headerTitle.textContent = 'Team Leader — HUB ALLITECH';

    ['navCruceDatos', 'navSolicitudes', 'navEtl', 'navMediaLibrary', 'navPreviewLabel', 'navPreviewUser'].forEach(id => {
      _setNavPermVisible(id, false);
    });

    const navAsesorLabel = document.getElementById('navAsesorLabel');
    if (navAsesorLabel) navAsesorLabel.style.display = 'block';
    _setNavPermVisible('navAsesorPanel', true);

    // Mapa de calor: por ahora solo administrador.
    const hmTitle = document.getElementById('heatmapTitle');
    const hmCard = hmTitle ? hmTitle.closest('.card') : null;
    if (hmCard) hmCard.style.display = 'none';

    const btnAdd = document.getElementById('btnAddAdvisor') || document.querySelector('button[onclick="showAddAdvisor()"]');
    if (btnAdd) btnAdd.style.display = 'none';

    if (!user.permiso_carga_leads) {
      const btnCargar = document.querySelector('button[onclick="abrirImportarHoja()"]');
      if (btnCargar) btnCargar.style.display = 'none';
    }
  } else if (esAdministrador(user)) {
    const navAsesorLabel = document.getElementById('navAsesorLabel');
    if (navAsesorLabel) navAsesorLabel.style.display = 'block';
    _setNavPermVisible('navAsesorPanel', true);
    const btnGroupRules = document.getElementById('btnGroupRules');
    if (btnGroupRules) btnGroupRules.style.display = 'inline-flex';
  }

  // Cargar permisos efectivos reales desde role_menu_perm + usuario_overrides
  loadAndApplyUserMenuPermissions();
  // Cargar mapa global de miniaturas de usuarios (líderes y asesores)
  loadGlobalUserPhotos();
  // Inicializar catálogo/páginas del Editor de Dashboard
  if (window.DashboardBuilder && typeof window.DashboardBuilder.init === 'function') {
    window.DashboardBuilder.init();
  }
}

// ---- SECTION SWITCHING ----
const sections = {
  analisis:   { el: 'sectionAnalisis',   nav: 'navAnalisis',   title: 'Dashboard Leads',      sub: 'Métricas globales del CRM' },
    marketing:  { el: 'sectionMarketing',  nav: 'navMarketing',  title: 'Dashboard',  sub: 'Métricas de Marketing ETL' },
    cruceDatos: { el: 'sectionCruceDatos', nav: 'navCruceDatos', title: 'Cruce de Datos', sub: 'Diccionarios, identificadores y mapeos del ETL' },
  allLeads:   { el: 'sectionAllLeads',   nav: 'navAllLeads',   title: 'Leads Meta',               sub: 'Pipeline comercial y listado de Leads Meta' },
  team:       { el: 'sectionTeam',       nav: 'navTeam',       title: 'Usuarios del Sistema',     sub: 'Gestión de asesores y accesos' },
    teamSales:  { el: 'sectionTeamSales',  nav: 'navTeamSales',  title: 'Team Sales',               sub: 'Métricas y estado en tiempo real' },
  solicitudes:{ el: 'sectionSolicitudes',nav: 'navSolicitudes',title: 'Solicitudes Marketing',  sub: 'Panel de requerimientos a Marketing' },

  etl:        { el: 'sectionEtl',        nav: 'navEtl',        title: 'Carga de Datos (ETL)',     sub: 'Importación a Marketing Analytics' },
  mediaLibrary:{ el: 'sectionMediaLibrary', nav: 'navMediaLibrary', title: 'Biblioteca medios', sub: 'Gestión y limpieza de fotos de usuarios, logos e imágenes' },
  docs:       { el: 'sectionDocs',       nav: 'navDocs',       title: 'Documentación HUB',        sub: 'Wiki y guías del sistema' },
  lip:        { el: 'sectionLip',        nav: 'navLip',        title: 'Lip',                      sub: 'Asistente de líderes con Gemini' },
  tickets:    { el: 'sectionTickets',    nav: 'navTickets',    title: 'Tickets',                  sub: 'Reportes de problemas y preguntas que Lip mandó a revisión' },
};

let _restoringHubRoute = false;
let _pendingRouteParts = null;

function setHubRouteHash(routePath) {
  if (_restoringHubRoute || !routePath) return;
  const target = '#' + String(routePath).replace(/^#/, '');
  if (window.location.hash !== target) {
    try { history.pushState(null, '', target); } catch (_) { window.location.hash = target; }
  }
}

function applyHubRouteFromHash() {
  const raw = (window.location.hash || '').replace(/^#/, '').trim();
  if (!raw) {
    showSection('analisis');
    return;
  }
  const parts = raw.split('/').filter(Boolean);
  const secName = parts[0];
  if (!sections[secName]) {
    showSection('analisis');
    return;
  }
  _restoringHubRoute = true;
  _pendingRouteParts = parts;
  try {
    showSection(secName);
    if (secName === 'analisis' && parts[1]) {
      showAnalisisTab(parts[1]);
    } else if (secName === 'marketing') {
      const wrap = document.getElementById('wrapNavMarketing');
      if (wrap) wrap.classList.add('open');
      if (parts[1]) switchMktViewTab(parts[1]);
    } else if (secName === 'cruceDatos') {
      const wrap = document.getElementById('wrapNavCruceDatos');
      if (wrap) wrap.classList.add('open');
      if (parts[1]) {
        switchConfigTab(parts[1]);
        if (parts[1] === 'tabCuentas' && parts[2] && typeof window.switchCuentasSubTab === 'function') {
          window.switchCuentasSubTab(parts[2]);
        }
      }
    }
  } finally {
    _restoringHubRoute = false;
    _pendingRouteParts = null;
  }
}
window.addEventListener('hashchange', applyHubRouteFromHash);

function showSection(name) {
  // "Configuración Lip" pasó a Usuarios y Accesos → Accesos (sección Lip de la matriz): los enlaces viejos van ahí.
  if (name === 'lipConfig') {
    showSection('team');
    if (typeof window.switchAccesosTab === 'function') window.switchAccesosTab('accesos');
    return;
  }
  if (window.innerWidth <= 900 && typeof window.closeMobileSidebar === 'function') {
    window.closeMobileSidebar();
  }
  if (name !== 'marketing' && window.Loader) {
    Loader.hide(0);
  }
  Object.keys(sections).forEach(k => {
    const s = sections[k];
    const el = document.getElementById(s.el);
    const nav = document.getElementById(s.nav);
    if (el) el.style.display = 'none';
    if (nav) nav.classList.remove('active');
  });
  const sec = sections[name];
  if (!sec) return;
  const el = document.getElementById(sec.el);
  const nav = document.getElementById(sec.nav);
  if (el) el.style.display = 'block';
  if (nav) nav.classList.add('active');
  const sTitle = document.getElementById('sectionTitle'); if (sTitle) sTitle.textContent = sec.title;
  const sSub = document.getElementById('sectionSubtitle'); if (sSub) sSub.textContent = sec.sub;
  
    // Toggle top buttons
    const leadsBtns = document.getElementById('leadsSyncButtons');
    const mktBtns = document.getElementById('marketingConfigButtons');
    if (leadsBtns) leadsBtns.style.display = (name === 'marketing' || name === 'etl') ? 'none' : 'flex';
    if (mktBtns) mktBtns.style.display = (name === 'marketing') ? 'flex' : 'none';
    if (name === 'marketing') {
      const targetTab = (_pendingRouteParts && _pendingRouteParts[0] === 'marketing' && _pendingRouteParts[1])
        ? _pendingRouteParts[1]
        : (document.querySelector('#mktNavHeader .mkt-nav-tabs .mkt-nav-tab.active')?.getAttribute('data-tab') || 'marketing');
      setTimeout(() => {
        if (typeof applyUserDashboardPermissions === 'function') applyUserDashboardPermissions();
        switchMktViewTab(targetTab);
        if (typeof loadMktMapping === 'function') loadMktMapping();
      }, 50);
    }

  // Analisis: show resumen tab by default and load its data
  if (name === 'analisis') {
    const aTab = (_pendingRouteParts && _pendingRouteParts[0] === 'analisis' && _pendingRouteParts[1]) ? _pendingRouteParts[1] : 'resumen';
    showAnalisisTab(aTab);
  }
  if (name === 'allLeads') {
    currentPage = 1;
    populateLeadsAdvisorFilter();
    populateCampaignsDropdown();
    if (typeof loadLeadsMetaActiveView === 'function') loadLeadsMetaActiveView();
    else loadAllLeads();
  }
  if (name === 'team') {
    loadTeam();
    // Al entrar a la sección, siempre arrancamos en la pestaña USUARIOS (y con
    // "Añadir Asesor" visible). Si antes estabas en ACCESOS, se queda guardada
    // la selección pero la UI reinicia al tab por defecto.
    if (typeof switchAccesosTab === 'function') switchAccesosTab('usuarios');
  }
  if (name === 'cruceDatos') {
    const wrap = document.getElementById('wrapNavCruceDatos');
    if (wrap) wrap.classList.add('open');
    const cTab = (_pendingRouteParts && _pendingRouteParts[0] === 'cruceDatos' && _pendingRouteParts[1]) ? _pendingRouteParts[1] : 'tabUsuarios';
    switchConfigTab(cTab);
  }
  if (name === 'solicitudes' || name === 'marketing') loadMarketing();
  if (name === 'etl') loadEtlHistory();
  if (name === 'mediaLibrary') loadMediaLibrary();
  if (name === 'docs') loadDocs();
  if (name === 'teamSales') loadTeamSales();
  if (name === 'lip' && window.Lip) window.Lip.abrir(); // public/secciones/lip/js/lip.js
  if (name === 'tickets' && window.Tickets) window.Tickets.abrir(); // public/secciones/tickets/js/tickets.js
  if (!['analisis', 'marketing', 'cruceDatos'].includes(name)) {
    setHubRouteHash(name);
  }
}

// ---- ANALYTICS TABS ----
let _analisisTabLoaded = { resumen: false, asesores: false, cuentas: false };
let currentAnalisisTab = 'resumen';

function showAnalisisTab(tab) {
  currentAnalisisTab = tab;
  setHubRouteHash(`analisis/${tab}`);
  const tabs = ['resumen', 'asesores', 'cuentas'];
  const tabMap = { resumen: 'tabResumen', asesores: 'tabAsesores', cuentas: 'analyticsTabCuentas' };
  const panelMap = { resumen: 'analisisTabResumen', asesores: 'analisisTabAsesores', cuentas: 'analisisTabCuentas' };

  // Switch tab styles
  tabs.forEach(t => {
    const btn = document.getElementById(tabMap[t]);
    if (!btn) return;
    if (t === tab) {
      btn.style.color = 'var(--accent)';
      btn.style.fontWeight = '600';
      btn.style.borderBottomColor = 'var(--accent)';
    } else {
      btn.style.color = 'var(--text-muted)';
      btn.style.fontWeight = 'normal';
      btn.style.borderBottomColor = 'transparent';
    }
    const panel = document.getElementById(panelMap[t]);
    if (panel) panel.style.display = t === tab ? 'block' : 'none';
  });

  // Load data on first visit to each tab. Team Leader no ve el mapa de calor,
  // asi que no se le pide al backend tampoco.
  const esTL = user.rol === 'team_leader';
  if (tab === 'resumen' && !_analisisTabLoaded.resumen) {
    _analisisTabLoaded.resumen = true;
    const tasks = [loadGlobalStats(), loadTimeline(), checkUnassigned()];
    if (!esTL) tasks.push(loadHeatmap());
    Promise.all(tasks);
  }
  if (tab === 'asesores' && !_analisisTabLoaded.asesores) {
    _analisisTabLoaded.asesores = true;
    loadAdvisorsMetrics();
  }
  if (tab === 'cuentas' && !_analisisTabLoaded.cuentas) {
    _analisisTabLoaded.cuentas = true;
    loadCampaigns();
  }
}

// Reset tab-loaded flags when filters change so data refreshes correctly
function resetAnalisisTabLoaded() {
  _analisisTabLoaded = { resumen: false, asesores: false, cuentas: false };
}


// ---- REFRESH ALL ----
async function refreshAll() {
  const infoEl = document.getElementById('lastUpdateInfo');
  const btn = document.getElementById('btnRefresh');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  try {
    if (currentAnalisisTab === 'resumen') {
      const tasks = [loadGlobalStats(), loadTimeline(), checkUnassigned()];
      if (user.rol !== 'team_leader') tasks.push(loadHeatmap());
      await Promise.all(tasks);
    } else if (currentAnalisisTab === 'asesores') {
      await loadAdvisorsMetrics();
    } else if (currentAnalisisTab === 'cuentas') {
      await loadCampaigns();
    }
    const now = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    if (infoEl) infoEl.textContent = `Actualizado ${now}`;
    showToast('Datos actualizados', 'success', 2000);
  } catch (err) {
    if (infoEl) infoEl.textContent = 'Error al actualizar';
    showToast('Error actualizando datos: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  }
}

// ---- GLOBAL STATS ----
// Alimenta el Embudo Comercial: 5 tarjetas cuyas reglas se definen en
// metrics.js /global para que TOTAL = CONTACTADOS + NO_CONTACTADOS +
// SIN_CONTACTAR. VENTAS se mide aparte sobre el mismo total.
async function loadGlobalStats() {
  try {
    const params = getFilterParams();
    const data = await apiCall('GET', `/api/metrics/global${params}`);
    if (!data || !data.global) return;
    const g = data.global;

    const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    const n = v => parseInt(v, 10) || 0;

    const total          = n(g.total_leads);
    const contactados    = n(g.contactados);
    const noContactados  = n(g.no_contactados);
    const sinContactar   = n(g.sin_contactar);
    const ventas         = n(g.ventas);

    setText('funnel_total', total);
    setText('funnel_contactados', contactados);
    setText('funnel_no_contactados', noContactados);
    setText('funnel_sin_contactar', sinContactar);
    setText('funnel_ventas', ventas);

    const pct = v => total > 0 ? `${(v / total * 100).toFixed(1)}%` : '0%';
    setText('funnel_contactados_pct', pct(contactados));
    setText('funnel_no_contactados_pct', pct(noContactados));
    setText('funnel_sin_contactar_pct', pct(sinContactar));
    setText('funnel_ventas_pct', pct(ventas));
  } catch (err) {
    showToast('Error cargando métricas: ' + err.message, 'error');
  }
}

// ---- TIMELINE CHART ----
async function loadTimeline() {
  try {
    const params = getFilterParams();
    const data = await apiCall('GET', `/api/metrics/timeline${params}`);
    if (!data || !data.timeline) return;

    const labels = data.timeline.map(d => d.date);
    const totals = data.timeline.map(d => d.total);
    // 'contactados' sustituye a 'ventas' en el chart. El backend sigue
    // devolviendo ambas por si otro consumidor lee 'ventas'.
    const contactados = data.timeline.map(d => parseInt(d.contactados, 10) || 0);

    const ctx = document.getElementById('timelineChart');
    if (!ctx) return;

    if (timelineChart) timelineChart.destroy();

    // Update chart title with current filter description
    const titleEl = document.getElementById('timelineChartTitle');
    if (titleEl) {
      const svgPart = titleEl.querySelector('svg')?.outerHTML || '';
      titleEl.innerHTML = `${svgPart} Leads por Día — ${getFilterDescription()}`;
    }

    timelineChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Leads',
            data: totals,
            borderColor: '#4f7cff',
            backgroundColor: 'rgba(79,124,255,0.1)',
            fill: true,
            tension: 0.4,
            pointRadius: 3,
          },
          {
            label: 'Leads Contactados',
            data: contactados,
            borderColor: '#22c55e',
            backgroundColor: 'rgba(34,197,94,0.1)',
            fill: true,
            tension: 0.4,
            pointRadius: 3,
          }
        ]
      },
      plugins: [typeof ChartDataLabels !== 'undefined' ? ChartDataLabels : null].filter(Boolean),
            options: {
        responsive: true,
        plugins: {
          legend: { labels: { color: '#94a3b8', font: { family: 'Inter', size: 12 } } }
        },
        scales: {
          x: { ticks: { color: '#64748b', font: { family: 'Inter', size: 11 } }, grid: { color: '#2a3350' } },
          y: { ticks: { color: '#64748b', font: { family: 'Inter', size: 11 } }, grid: { color: '#2a3350' }, beginAtZero: true }
        }
      }
    });

    // Status donut — use SAME filter params for consistency
    const g = await apiCall('GET', `/api/metrics/global${params}`);
    if (g && g.global) {
      const sCtx = document.getElementById('statusChart');
      if (!sCtx) return;
      if (statusChart) statusChart.destroy();

      // Tres porciones excluyentes que suman el total: cuantos leads estan sin
      // tocar, cuantos se estan gestionando y cuantos se cerraron.
      //
      // Antes eran Sin Asignar / En Gestion / Volver a Llamar / Completados, y
      // se solapaban: "Sin Asignar" miraba assigned_to mientras las otras tres
      // miraban estado, asi que un lead sin asignar y ya completado aparecia en
      // dos porciones. Ademas la porcion gris se comia el grafico -4357 de 4817-
      // y se leia como "4357 leads sin atender", que no es lo que significaba.
      const donutData = [
        parseInt(g.global.nuevos) || 0,
        parseInt(g.global.no_completados) || 0,
        parseInt(g.global.completados) || 0,
      ];

      statusChart = new Chart(sCtx, {
        type: 'doughnut',
        data: {
          labels: ['Nuevos (sin intento)', 'No completados', 'Completados'],
          datasets: [{
            data: donutData,
            backgroundColor: ['#3b82f6', '#f59e0b', '#22c55e'],
            borderColor: 'transparent',
            borderWidth: 2,
          }]
        },
        plugins: [typeof ChartDataLabels !== 'undefined' ? ChartDataLabels : null].filter(Boolean),
            options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '60%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: '#94a3b8', font: { family: 'Inter', size: 12 }, padding: 14 }
            }
          }
        }
      });
    }
    // N/A badge — leads without lead_date excluded from chart
    const naEl = document.getElementById('timelineNaInfo');
    if (naEl) {
      if (data.null_date_count > 0) {
        naEl.style.display = 'block';
        naEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted);display:inline-flex;align-items:center;gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><strong style="color:var(--warning);">${data.null_date_count.toLocaleString()} N/A</strong> — leads sin fecha de origen (excluidos del gráfico)</span>`;
      } else {
        naEl.style.display = 'none';
      }
    }
  } catch (err) {
    console.error('Timeline error:', err);
  }
}

// ---- HEATMAP ----
async function loadHeatmap() {
  const container = document.getElementById('heatmapContainer');
  if (!container) return;
  container.innerHTML = '<div class="spinner" style="margin: 20px auto;"></div>';

  try {
    const params = getFilterParams();

    const periodEl = document.getElementById('heatmapPeriod');
    if (periodEl) periodEl.textContent = getFilterDescription();

    const data = await apiCall('GET', `/api/metrics/heatmap${params}`);
    if (!data || !data.heatmap) { container.innerHTML = ''; return; }

    const daysOrder = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const hoursSet = new Set();
    const daysSet = new Set();
    data.heatmap.forEach(r => { hoursSet.add(r.hour); daysSet.add(r.day); });
    const hours = Array.from(hoursSet).sort();
    const days = daysOrder.filter(d => daysSet.has(d));

    if (!hours.length || !days.length) {
      container.innerHTML = '<div style="color:var(--text-muted);padding:20px;text-align:center;">Sin datos para el período seleccionado</div>';
      return;
    }

    const lookup = {};
    data.heatmap.forEach(r => { lookup[`${r.day}-${r.hour}`] = parseInt(r.value); });
    const maxVal = Math.max(...data.heatmap.map(r => parseInt(r.value)), 1);

    let html = `<div style="font-size:11px;color:var(--text-muted);text-align:right;padding:6px 4px;"></div>`;
    hours.forEach(h => { html += `<div style="font-size:10px;color:var(--text-muted);text-align:center;padding:4px 2px;">${h}</div>`; });

    days.forEach(d => {
      html += `<div style="font-size:12px;color:var(--text-secondary);padding:6px 8px 6px 0;display:flex;align-items:center;">${d}</div>`;
      hours.forEach(h => {
        const val = lookup[`${d}-${h}`] || 0;
        const intensity = val / maxVal;
        let bg = 'rgba(79,124,255,0.05)';
        let color = 'var(--text-muted)';
        if (val > 0) {
          if (intensity < 0.2) { bg = 'rgba(79,124,255,0.15)'; color = '#94a3b8'; }
          else if (intensity < 0.5) { bg = 'rgba(79,124,255,0.4)'; color = '#e2e8f0'; }
          else if (intensity < 0.75) { bg = 'rgba(79,124,255,0.7)'; color = '#fff'; }
          else { bg = 'rgba(79,124,255,1)'; color = '#fff'; }
          if (val >= 30) { bg = 'rgba(79,124,255,1)'; color = '#fff'; }
        }
        html += `<div style="background:${bg}; color:${color}; font-size:12px; font-weight:bold; text-align:center; padding:8px 0; border-radius:4px;" title="${d} a las ${h}: ${val} leads">${val > 0 ? val : ''}</div>`;
      });
    });

    container.style.gridTemplateColumns = `80px repeat(${hours.length}, 1fr)`;
    container.innerHTML = html;

    // N/A badge
    const naEl = document.getElementById('heatmapNaInfo');
    if (naEl) {
      if (data.null_date_count > 0) {
        naEl.style.display = 'block';
        naEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted);display:inline-flex;align-items:center;gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><strong style="color:var(--warning);">${data.null_date_count.toLocaleString()} N/A</strong> — leads sin fecha de origen (excluidos del mapa)</span>`;
      } else {
        naEl.style.display = 'none';
      }
    }
  } catch (err) {
    console.error('Heatmap error:', err);
    container.innerHTML = '<div style="color:var(--danger); padding:20px;">Error cargando heatmap</div>';
  }
}

// ---- CHECK UNASSIGNED ----
async function checkUnassigned() {
  try {
    const data = await apiCall('GET', '/api/leads/unassigned-count');
    if (!data) return;
    const badge = document.getElementById('unassignedBadge');
    if (badge) {
      badge.textContent = data.count || 0;
      badge.style.display = data.count > 0 ? 'inline-flex' : 'none';
    }
    if (data.count !== lastTotalLeads) {
      if (lastTotalLeads !== null && data.count > lastTotalLeads) {
        showToast(`📥 ${data.count - lastTotalLeads} nuevos leads sin asignar`, 'info', 4000);
      }
      lastTotalLeads = data.count;
    }
  } catch {}
}

// ---- ADVISORS METRICS ----
async function loadAdvisorsMetrics() {
  const tbody = document.getElementById('advisorsTableBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;"><div class="spinner"></div></td></tr>';

  try {
    const params = getFilterParams();
    const data = await apiCall('GET', `/api/metrics/by-advisor${params}`);
    if (!data) return;

    if (!data.byAdvisor.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);">No hay datos</td></tr>';
      return;
    }

    tbody.innerHTML = data.byAdvisor.map(a => `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="cruce-avatar" style="width:28px;height:28px;font-size:11px;">
              ${(a.foto_thumb_url || a.foto_url) ? `<img src="${escHtml(a.foto_thumb_url || a.foto_url)}" alt="" onerror="this.parentElement.textContent='${escHtml((a.name||'U').charAt(0).toUpperCase())}'">` : escHtml((a.name||'U').charAt(0).toUpperCase())}
            </div>
            <strong>${escHtml(a.name)}</strong>
          </div>
        </td>
        <td>${a.total}</td>
        <td>${a.contestaron}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="progress-bar" style="width:80px;">
              <div class="progress-fill" style="width:${a.contact_rate || 0}%;background:linear-gradient(90deg,#06b6d4,#4f7cff);"></div>
            </div>
            <span>${a.contact_rate || 0}%</span>
          </div>
        </td>
        <td><strong style="color:var(--success);">${a.ventas}</strong></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="progress-bar" style="width:80px;">
              <div class="progress-fill" style="width:${a.conversion_rate || 0}%;"></div>
            </div>
            <span style="color:var(--accent);">${a.conversion_rate || 0}%</span>
          </div>
        </td>
        <td><strong style="color:var(--info);">${a.agendados || 0}</strong></td>
        <td>${a.pendientes}</td>
      </tr>
    `).join('');
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="color:var(--danger);">${escHtml(err.message)}</td></tr>`;
  }
}

// ---- CAMPAIGNS ----
async function loadCampaigns() {
  const tbody = document.getElementById('campaignsTableBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;"><div class="spinner"></div></td></tr>';

  try {
    const params = getFilterParams();
    const data = await apiCall('GET', `/api/metrics/by-campaign${params}`);
    if (!data) return;

    if (!data.byCampaign.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No hay datos</td></tr>';
      return;
    }
    tbody.innerHTML = data.byCampaign.map(c => {
      const convPct = c.conversion_rate || 0;
      const convColor = convPct >= 5 ? 'var(--success)' : (convPct >= 2 ? 'var(--warning)' : 'var(--danger)');
      return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            ${c.logo_url ? `<div class="logo-preview-box" style="width:24px;height:24px;cursor:default;"><img src="${escHtml(c.logo_url)}" alt=""></div>` : ''}
            <strong>${escHtml(c.cuenta)}</strong>
          </div>
        </td>
        <td>${escHtml(c.campaign)}</td>
        <td>${c.total}</td>
        <td>${c.contestaron}</td>
        <td><strong style="color:var(--success);">${c.ventas}</strong></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="width:40px;text-align:right;">${Number(convPct).toFixed(1)}%</span>
            <div style="flex:1;background:var(--border);height:6px;border-radius:3px;overflow:hidden;min-width:50px;">
              <div style="width:${Math.min(convPct, 100)}%;background:${convColor};height:100%;"></div>
            </div>
          </div>
        </td>
      </tr>
      `;
    }).join('');
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="color:var(--danger);">${escHtml(err.message)}</td></tr>`;
  }
}

// ---- ALL LEADS ----
// Las cabeceras de la tabla llaman aquí. Las columnas de fecha arrancan en
// DESC (lo más reciente primero), que es lo que se espera al ordenar por fecha.
function toggleSort(col) {
  if (sortCol === col) {
    sortDir = sortDir === 'ASC' ? 'DESC' : 'ASC';
  } else {
    sortCol = col;
    sortDir = (col === 'lead_date' || col === 'created_at') ? 'DESC' : 'ASC';
  }
  currentPage = 1;
  loadAllLeads();
}

function renderSortIndicators() {
  ['full_name','phone','campaign','advisor_name','attempt_status','numero_intento','estado','resultado','lead_date','created_at']
    .forEach(c => {
      const el = document.getElementById(`sort_${c}`);
      if (el) el.textContent = (c === sortCol) ? (sortDir === 'ASC' ? '▲' : '▼') : '';
    });
}

// Filtros de "Todos los Leads", en un unico sitio.
//
// La tabla y la descarga tienen que pedir lo mismo. Si cada una arma su propia
// query, en cuanto se añada un filtro el CSV deja de coincidir con la pantalla,
// y ese es justo el unico compromiso del boton de descarga.
//
// paginado=false es para la descarga: baja el resultado completo del filtro, no
// la pagina que se este viendo.
function paramsDeLeads({ paginado = true } = {}) {
  const params = new URLSearchParams();

  if (paginado) {
    params.set('page', currentPage);
    params.set('limit', document.getElementById('allLeadsLimit')?.value || 50);
  }
  if (leadsDateState.from) params.set('from', leadsDateState.from);
  if (leadsDateState.to) params.set('to', leadsDateState.to);
  if (sortCol) { params.set('sortCol', sortCol); params.set('sortDir', sortDir); }

  const campos = {
    search: 'allLeadsSearch',
    cuenta: 'allLeadsCuenta',
    campaign: 'allLeadsCampaign',
    advisor: 'allLeadsAdvisor',
    estado: 'allLeadsEstado',
    attempt_status: 'allLeadsContacto',
    numero_intento: 'allLeadsIntento',
    resultado: 'allLeadsResultado',
  };
  for (const [clave, id] of Object.entries(campos)) {
    const el = document.getElementById(id);
    if (el?.value) params.set(clave, el.value);
  }
  if (leadsMetaHideCompleted && !params.get('estado')) {
    params.set('hide_completed', '1');
  }

  return params;
}

// Descarga en CSV lo que hay en pantalla, con los filtros puestos.
async function descargarLeads() {
  const btn = document.getElementById('btnDescargarLeads');
  const contenido = btn?.innerHTML;
  try {
    if (btn) { btn.disabled = true; btn.innerHTML = 'Preparando…'; }

    // Un <a href> normal no vale: la ruta exige el token en la cabecera
    // Authorization y un enlace no la lleva, asi que devolveria un 401. Se pide
    // con fetch y el resultado se entrega como blob.
    const res = await fetch(`/api/leads/export?${paramsDeLeads({ paginado: false })}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (res.status === 401) { logout(); return; }
    if (!res.ok) throw new Error('el servidor no pudo generar el archivo');

    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Sin revoke el blob se queda en memoria hasta que se recargue la pagina.
    URL.revokeObjectURL(url);

    showToast('Descarga lista', 'success');
  } catch (err) {
    showToast('No se pudo descargar: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = contenido; }
  }
}

async function loadAllLeads(sort = null) {
  if (sort) {
    if (sortCol === sort) { sortDir = sortDir === 'ASC' ? 'DESC' : 'ASC'; }
    else { sortCol = sort; sortDir = 'ASC'; }
  }
  renderSortIndicators();
  const tbody = document.getElementById('allLeadsBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;"><div class="spinner"></div></td></tr>';

  try {
    const params = paramsDeLeads();

    const data = await apiCall('GET', `/api/leads?${params.toString()}`);
    if (!data) return;

    if (!data.leads || !data.leads.length) {
      tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;color:var(--text-muted);">No hay leads</td></tr>';
      return;
    }

    tbody.innerHTML = data.leads.map(l => `
      <tr>
        <td style="text-align:center;">
          <input type="checkbox" class="lead-check" data-id="${l.id}" ${selectedLeads.has(l.id) ? 'checked' : ''}
                 onclick="toggleLeadSelection(${l.id}, this.checked)" style="cursor:pointer;">
        </td>
        <td><strong>${escHtml(l.full_name) || '—'}</strong></td>
        <td style="font-size:12px;">${escHtml(l.phone) || '—'}</td>
        <td style="font-size:12px;">
          <span>${escHtml(l.campaign) || '—'}</span>
          ${l.has_ad_details ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openLeadAdDetails('${escHtml(l.campaign || '').replace(/'/g, "\\'")}', '${escHtml(l.cuenta || '').replace(/'/g, "\\'")}', '${escHtml((l.lead_date || l.created_at || '').toString().slice(0, 10))}')" style="font-size:10.5px;padding:1px 6px;margin-left:6px;border:1px solid var(--border);border-radius:4px;">Ver detalles</button>` : ''}
        </td>
        <td style="font-size:12px;white-space:nowrap;">${escHtml(l.cuenta) || '<span style="color:var(--text-muted);">—</span>'}</td>
        <td style="font-size:12px;">${escHtml(l.advisor_name) || '<span style="color:var(--text-muted);">Sin asignar</span>'}</td>
        <td>${badgeAttempt(l.attempt_status)}</td>
        <td>${badgeIntento(l.numero_intento)}</td>
        <td>${badgeEstado(l.estado)}</td>
        <td>${badgeResultado(l.resultado)}</td>
        <td style="font-size:12px;color:var(--text-muted);white-space:nowrap;">${
          // Solo la fecha de captura. Antes caía en created_at cuando faltaba,
          // y eso mostraba el momento de inserción en Postgres como si fuera
          // la fecha del lead.
          l.lead_date
            ? formatDate(l.lead_date)
            : '<span title="El origen no traía fecha de captura">— sin fecha</span>'
        }</td>
        <td>
          <div style="display:flex;gap:4px;">
            <button class="btn btn-ghost btn-sm" onclick="openEditLeadModal(${l.id})" title="Editar lead">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-sm" onclick="openReassignModal(${l.id})" title="Reasignar lead">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `).join('');

    syncSelectAllBox();
    renderSelectionBar();

    const paginationEl = document.getElementById('allLeadsPagination');
    if (paginationEl) {
      const count = data.leads.length;
      const hasMore = count === parseInt(document.getElementById('allLeadsLimit')?.value || 50);
      // El selector de tamaño vive fuera, en el pie: aquí solo página y flechas
      paginationEl.innerHTML = `
        <span style="white-space:nowrap;">Pág. ${currentPage} · ${count} lead${count === 1 ? '' : 's'}</span>
        <button class="btn btn-ghost btn-sm" onclick="changePage(-1)" ${currentPage <= 1 ? 'disabled' : ''}>← Anterior</button>
        <button class="btn btn-ghost btn-sm" onclick="changePage(1)" ${!hasMore ? 'disabled' : ''}>Siguiente →</button>
      `;
    }
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" style="color:var(--danger);">${escHtml(err.message)}</td></tr>`;
  }
}

// Cierra en bloque los leads abiertos para arrancar un ciclo nuevo.
// Pide escribir la frase completa: un clic accidental no debe vaciar la cola.


function changePage(delta) {
  currentPage = Math.max(1, currentPage + delta);
  loadAllLeads();
}

// ---- REASSIGN ----
async function populateAdvisorsDropdown() {
  try {
    const sel = document.getElementById('reassignAdvisor');
    // Solo quien puede recibir trabajo: excluye inactivos y dados de baja
    const data = await apiCall('GET', '/api/advisors?assignable=1');
    if (!data || !data.advisors) return;
    advisorsList = data.advisors;
    if (!sel) return;
    const curVal = sel.value;
    sel.innerHTML = '<option value="">Selecciona un asesor</option>';
    data.advisors.forEach(a => {
      const opt = document.createElement('option');
      opt.value = a.id;
      const groupText = a.lead_rep ? ` — ${a.lead_rep}` : '';
      opt.textContent = `${a.nombre || a.name}${groupText} (${a.rol || a.role || 'asesor'})`;
      sel.appendChild(opt);
    });
    if (curVal) sel.value = curVal;
  } catch (err) {
    const sel = document.getElementById('reassignAdvisor');
    if (sel && sel.options.length <= 1) {
      sel.innerHTML = '<option value="">Error cargando asesores</option>';
    }
  }
}

// Rellena los filtros de Todos los Leads.
// Antes esto pedía /api/leads/campaigns, un endpoint que no existe, y escribía
// en 'leadsFilterCampaign', un id que tampoco: el 404 lo tragaba el catch y los
// desplegables se quedaban vacíos sin ningún aviso.
async function populateCampaignsDropdown() {
  try {
    const data = await apiCall('GET', '/api/metrics/filter-options');
    if (!data) return;

    // Se conserva lo seleccionado: esto vuelve a correr al entrar a la sección
    const selCamp = document.getElementById('allLeadsCampaign');
    if (selCamp) {
      const previo = selCamp.value;
      selCamp.innerHTML = '<option value="">Todas las campañas</option>' +
        (data.campaigns || []).map(c => `<option value="${c}">${c}</option>`).join('');
      if (previo) selCamp.value = previo;
    }

    const selCuenta = document.getElementById('allLeadsCuenta');
    if (selCuenta && (data.cuentas || []).length) {
      const previo = selCuenta.value;
      selCuenta.innerHTML = '<option value="">Todas las cuentas</option>' +
        data.cuentas.map(c => `<option value="${c}">${c}</option>`).join('');
      if (previo) selCuenta.value = previo;
    }
  } catch {}
}

// Para filtrar se listan todos los asesores, no solo los asignables: hay que
// poder consultar el histórico de alguien que ya está inactivo o dado de baja.
async function populateLeadsAdvisorFilter() {
  try {
    const data = await apiCall('GET', '/api/advisors');
    allAdvisors = data.advisors || [];
    const sel = document.getElementById('allLeadsAdvisor');
    if (!sel || !data?.advisors) return;
    const previo = sel.value;
    // Se marca quién no está operativo, para entender por qué aparece aquí
    // pero no en el desplegable de asignar.
    const etiqueta = a => a.archived ? ' (baja)' : (a.active === false ? ' (inactivo)' : '');
    sel.innerHTML = '<option value="">Todos los asesores</option>' +
      data.advisors.map(a => `<option value="${a.id}">${a.name}${etiqueta(a)}</option>`).join('');
    if (previo) sel.value = previo;   // no perder el filtro al repoblar
  } catch {}
}

// ---- DEVOLVER A LA COLA POR FECHA ----








// ---- ASIGNACIÓN EN BLOQUE ----










// ---- SELECCIÓN DE LEADS ----
// La selección sobrevive al cambio de página: se guardan los IDs marcados, no
// el estado de las casillas, que se recrean en cada render.
const selectedLeads = new Set();

function toggleLeadSelection(id, marcado) {
  marcado ? selectedLeads.add(id) : selectedLeads.delete(id);
  renderSelectionBar();
  syncSelectAllBox();
}

function toggleSelectAll(marcado) {
  document.querySelectorAll('.lead-check').forEach(cb => {
    cb.checked = marcado;
    const id = parseInt(cb.dataset.id);
    marcado ? selectedLeads.add(id) : selectedLeads.delete(id);
  });
  renderSelectionBar();
}

function clearSelection() {
  selectedLeads.clear();
  document.querySelectorAll('.lead-check').forEach(cb => { cb.checked = false; });
  renderSelectionBar();
  syncSelectAllBox();
}

// La casilla de cabecera refleja los visibles: marcada, vacía o indeterminada
function syncSelectAllBox() {
  const todas = document.querySelectorAll('.lead-check');
  const marcadas = document.querySelectorAll('.lead-check:checked');
  const box = document.getElementById('selectAllLeads');
  if (!box) return;
  box.checked = todas.length > 0 && marcadas.length === todas.length;
  box.indeterminate = marcadas.length > 0 && marcadas.length < todas.length;
}

function renderSelectionBar() {
  const bar = document.getElementById('selectionBar');
  const cnt = document.getElementById('selectionCount');
  if (!bar || !cnt) return;
  const n = selectedLeads.size;
  bar.style.display = n > 0 ? 'flex' : 'none';
  cnt.textContent = `${n} lead${n === 1 ? '' : 's'} seleccionado${n === 1 ? '' : 's'}`;
}

async function runBulkAction(payload, verbo) {
  try {
    const r = await apiCall('POST', '/api/leads/bulk-action', { ids: [...selectedLeads], ...payload });
    showToast(`${r.afectados} lead(s) ${verbo}. En cola ahora: ${r.leads_en_cola}.`, 'success', 6000);
    clearSelection();
    loadAllLeads();
    checkUnassigned();
    return true;
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
    return false;
  }
}

function bulkToQueue() {
  const n = selectedLeads.size;
  if (!confirm(`Devolver ${n} lead(s) a la cola\n\nQuedarán sin asignar y como pendientes, listos para que los tome el siguiente asesor. Se reinicia su número de intento.\n\n¿Continuar?`)) return;
  runBulkAction({ accion: 'cola' }, 'devueltos a la cola');
}

// Borrado real de leads. Pensado para limpiar datos de prueba; para sacar algo
// del flujo sin perderlo está "Cambiar estado → Completado".
async function bulkEliminar() {
  const n = selectedLeads.size;
  const FRASE = 'ELIMINAR';
  const escrito = prompt(
    `Eliminar ${n} lead(s)\n\n` +
    `Se borran de la base junto con sus comentarios e historial.\n` +
    `Esto NO se puede deshacer.\n\n` +
    `Si solo quieres sacarlos del flujo, cancela y usa "Cambiar estado → Completado".\n\n` +
    `Para confirmar, escribe: ${FRASE}`
  );
  if (escrito === null) return;
  if (escrito.trim().toUpperCase() !== FRASE) {
    showToast('Confirmación incorrecta. No se eliminó nada.', 'warning');
    return;
  }

  try {
    const r = await apiCall('POST', '/api/leads/bulk-action',
      { ids: [...selectedLeads], accion: 'eliminar', confirmar: FRASE });
    showToast(`${r.afectados} lead(s) eliminados`, 'success', 6000);
    clearSelection();
    loadAllLeads();
    checkUnassigned();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
  }
}

function openBulkEstado() {
  document.getElementById('bulkEstadoInfo').textContent =
    `Se aplicará a ${selectedLeads.size} lead(s) seleccionado(s).`;
  document.getElementById('bulkEstadoModal').style.display = 'flex';
}

async function applyBulkEstado() {
  const estado = document.getElementById('bulkEstadoValor').value;
  const btn = document.getElementById('btnBulkEstado');
  if (btn) { btn.disabled = true; btn.textContent = 'Aplicando...'; }
  const ok = await runBulkAction({ accion: 'estado', estado }, `cambiados a ${estado}`);
  if (btn) { btn.disabled = false; btn.textContent = 'Aplicar'; }
  if (ok) closeModal('bulkEstadoModal');
}

function onBulkAssignEstadoChange() {
  const esAgendado = document.getElementById('bulkAssignEstado').value === 'volver_llamar';
  document.getElementById('bulkRecallWrap').style.display = esAgendado ? 'block' : 'none';
  document.getElementById('bulkAssignWarn').style.display = esAgendado ? 'none' : 'block';
}

async function openBulkAssign() {
  document.getElementById('bulkAssignInfo').textContent =
    `Se asignarán ${selectedLeads.size} lead(s) seleccionado(s).`;
  document.getElementById('bulkAssignEstado').value = 'volver_llamar';
  onBulkAssignEstadoChange();

  const hoy = new Date();
  hoy.setHours(9, 0, 0, 0);
  document.getElementById('bulkAssignRecall').value =
    hoy.getFullYear() + '-' + String(hoy.getMonth()+1).padStart(2,'0') + '-' + String(hoy.getDate()).padStart(2,'0') + 'T' + String(hoy.getHours()).padStart(2,'0') + ':' + String(hoy.getMinutes()).padStart(2,'0');

  const sel = document.getElementById('bulkAssignAdvisor');
  sel.innerHTML = '<option value="">Cargando...</option>';
  document.getElementById('bulkAssignModal').style.display = 'flex';

  try {
    const adv = await apiCall('GET', '/api/advisors?assignable=1');
    sel.innerHTML = '<option value="">Selecciona un asesor</option>' +
      (adv?.advisors || []).map(a => `<option value="${a.id}">${a.name} — ${a.lead_rep || 'sin grupo'}</option>`).join('');
  } catch (err) {
    sel.innerHTML = '<option value="">Error cargando asesores</option>';
  }
}

async function applyBulkAssign() {
  const advisor_id = document.getElementById('bulkAssignAdvisor').value;
  const estado = document.getElementById('bulkAssignEstado').value;
  const recall = document.getElementById('bulkAssignRecall').value;

  if (!advisor_id) { showToast('Selecciona un asesor', 'warning'); return; }
  if (estado === 'volver_llamar' && !recall) { showToast('Indica la fecha y hora agendada', 'warning'); return; }

  const btn = document.getElementById('btnBulkAssign');
  if (btn) { btn.disabled = true; btn.textContent = 'Asignando...'; }
  const ok = await runBulkAction({
    accion: 'asignar',
    advisor_id: parseInt(advisor_id),
    estado,
    recall_date: estado === 'volver_llamar' ? recall.replace('T', ' ') : null
  }, 'asignados');
  if (btn) { btn.disabled = false; btn.textContent = 'Asignar'; }
  if (ok) closeModal('bulkAssignModal');
}

// ---- RANGO DE FECHAS Y TAMAÑO DE PÁGINA ----
const leadsDateState = { from: null, to: null };
let leadsMetaHideCompleted = false;

function toggleLeadsDate(e) {
  e?.stopPropagation();
  const dd = document.getElementById('leadsDateDD');
  if (!dd) return;
  dd.classList.toggle('open');
}

document.addEventListener('click', (e) => {
  const dd = document.getElementById('leadsDateDD');
  if (dd && dd.classList.contains('open') && !dd.contains(e.target)) {
    dd.classList.remove('open');
  }
});

window.setLeadsMetaQuickDate = function(preset) {
  const today = new Date();
  const toIso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const todayStr = toIso(today);
  let fromStr = '';
  let toStr = todayStr;

  if (preset === 'today') {
    fromStr = todayStr;
    toStr = todayStr;
  } else if (preset === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    fromStr = toIso(y);
    toStr = fromStr;
  } else if (preset === 'month_to_yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    toStr = toIso(y);
    fromStr = toStr.slice(0, 8) + '01';
  } else if (preset === 'month') {
    fromStr = toIso(new Date(today.getFullYear(), today.getMonth(), 1));
    toStr = todayStr;
  } else if (preset === 'prev_month') {
    const firstPrev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const lastPrev = new Date(today.getFullYear(), today.getMonth(), 0);
    fromStr = toIso(firstPrev);
    toStr = toIso(lastPrev);
  } else if (preset === 'year') {
    fromStr = `${today.getFullYear()}-01-01`;
    toStr = todayStr;
  } else if (preset === 'all') {
    fromStr = '';
    toStr = '';
  } else {
    const days = parseInt(preset, 10) || 7;
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    fromStr = toIso(d);
    toStr = todayStr;
  }

  const fromEl = document.getElementById('leadsFrom');
  const toEl = document.getElementById('leadsTo');
  if (fromEl) fromEl.value = fromStr;
  if (toEl) toEl.value = toStr;

  document.querySelectorAll('.lm-date-preset-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.lmpreset === preset);
  });

  applyLeadsDate(preset);
};

function applyLeadsDate(presetKey) {
  leadsDateState.from = document.getElementById('leadsFrom')?.value || null;
  leadsDateState.to = document.getElementById('leadsTo')?.value || null;
  const lbl = document.getElementById('leadsDateLabel');
  const dd = document.getElementById('leadsDateDD');
  const PRESET_NAMES = {
    today: 'Hoy',
    yesterday: 'Ayer',
    '7': 'Últimos 7 días',
    '14': 'Últimos 14 días',
    '30': 'Últimos 30 días',
    month_to_yesterday: 'Mes en curso (hasta ayer)',
    month: 'Este mes',
    prev_month: 'Mes anterior',
    '90': 'Trimestre',
    year: 'Anual',
    all: 'Todo'
  };
  if (!presetKey) {
    document.querySelectorAll('.lm-date-preset-btn').forEach(b => {
      b.classList.toggle('active', (!leadsDateState.from && !leadsDateState.to && b.dataset.lmpreset === 'all'));
    });
  }
  const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmtShort = (d) => {
    if (!d) return '';
    const [, m, day] = d.split('-').map(Number);
    return `${day} ${MONTHS_SHORT[(m || 1) - 1] || ''}`;
  };
  const rangeLabel = leadsDateState.from && leadsDateState.to
    ? (leadsDateState.from === leadsDateState.to ? fmtShort(leadsDateState.from) : `${fmtShort(leadsDateState.from)} – ${fmtShort(leadsDateState.to)}`)
    : leadsDateState.from ? `Desde ${fmtShort(leadsDateState.from)}`
    : leadsDateState.to ? `Hasta ${fmtShort(leadsDateState.to)}`
    : 'Cualquier fecha';
  if (lbl) {
    if (presetKey && PRESET_NAMES[presetKey] && presetKey !== 'all') {
      lbl.textContent = `${PRESET_NAMES[presetKey]} · ${rangeLabel}`;
    } else {
      lbl.textContent = presetKey === 'all' || (!leadsDateState.from && !leadsDateState.to) ? 'Todo · Cualquier fecha' : rangeLabel;
    }
  }
  if (dd) {
    dd.classList.remove('open');
    dd.classList.toggle('active', !!(leadsDateState.from || leadsDateState.to));
  }
  currentPage = 1;
  onLeadsMetaFilterChange();
}

function clearLeadsDate() {
  const fromEl = document.getElementById('leadsFrom');
  const toEl = document.getElementById('leadsTo');
  if (fromEl) fromEl.value = '';
  if (toEl) toEl.value = '';
  document.querySelectorAll('.lm-date-preset-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.lmpreset === 'all');
  });
  applyLeadsDate('all');
}

window.toggleLeadsMetaHideCompleted = function() {
  leadsMetaHideCompleted = !leadsMetaHideCompleted;
  const btn = document.getElementById('btnToggleCompletedLeads');
  const lbl = document.getElementById('lblToggleCompletedLeads');
  const icon = document.getElementById('iconToggleCompletedLeads');
  if (leadsMetaHideCompleted) {
    const selEst = document.getElementById('allLeadsEstado');
    if (selEst && selEst.value === 'completado') selEst.value = '';
    if (btn) {
      btn.style.background = 'rgba(37, 99, 235, 0.12)';
      btn.style.borderColor = '#2563eb';
      btn.style.color = '#2563eb';
    }
    if (lbl) lbl.textContent = 'Mostrar completados';
    if (icon) icon.innerHTML = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
  } else {
    if (btn) {
      btn.style.background = '';
      btn.style.borderColor = 'var(--border)';
      btn.style.color = '';
    }
    if (lbl) lbl.textContent = 'Ocultar completados';
    if (icon) icon.innerHTML = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
  }
  currentPage = 1;
  onLeadsMetaFilterChange();
};

function onLimitChange() {
  currentPage = 1;
  loadAllLeads();
}

// =========================================================================
// LEADS META: MODO PIPELINE (EMBUDO + KANBAN DRAG & DROP) Y MODO LISTA
// =========================================================================
let leadsMetaViewMode = 'pipeline';
let leadsMetaPipelineData = null;
let leadsMetaColLimits = {
  nuevos_leads: 30,
  volver_llamar: 30,
  buzon: 30,
  no_interesa: 30,
  no_califica: 30,
  venta: 30
};
let _draggedPipelineLeadId = null;

window.switchLeadsMetaViewMode = function(mode) {
  leadsMetaViewMode = mode === 'lista' ? 'lista' : 'pipeline';
  const pipeEl = document.getElementById('leadsMetaPipelineView');
  const listEl = document.getElementById('leadsMetaListaView');
  const btnPipe = document.getElementById('btnLeadsMetaTabPipeline');
  const btnList = document.getElementById('btnLeadsMetaTabLista');
  if (pipeEl) pipeEl.style.display = leadsMetaViewMode === 'pipeline' ? 'block' : 'none';
  if (listEl) listEl.style.display = leadsMetaViewMode === 'lista' ? 'block' : 'none';
  if (btnPipe) btnPipe.classList.toggle('active', leadsMetaViewMode === 'pipeline');
  if (btnList) btnList.classList.toggle('active', leadsMetaViewMode === 'lista');
  loadLeadsMetaActiveView();
};

window.onLeadsMetaFilterChange = function() {
  currentPage = 1;
  loadLeadsMetaActiveView();
};

window.loadLeadsMetaActiveView = function() {
  if (leadsMetaViewMode === 'pipeline') {
    loadLeadsMetaPipeline();
  } else {
    loadAllLeads();
  }
};

function formatTiempoDeLead(dateVal) {
  if (!dateVal) return 'Sin fecha';
  const dt = new Date(dateVal);
  if (isNaN(dt.getTime())) return 'Sin fecha';
  const diffMs = Math.max(0, Date.now() - dt.getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `hace ${Math.max(1, mins)}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d en etapa`;
  const months = Math.floor(days / 30);
  return `hace ${months} mes${months > 1 ? 'es' : ''}`;
}

function formatFechaCortaLead(dateVal) {
  if (!dateVal) return '—';
  const dt = new Date(dateVal);
  if (isNaN(dt.getTime())) return '—';
  try {
    return dt.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (_) {
    return String(dateVal).slice(0, 10);
  }
}

function getAttemptNumberProgress(numIntento, maxIntentos = 4) {
  const parsedMax = parseInt(maxIntentos, 10);
  const max = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 4;
  const raw = String(numIntento || '').trim();
  const s = raw.toLowerCase();
  let count = 0;
  let label = '0 intentos';
  if (s.includes('4to')) { count = 4; label = '4to intento'; }
  else if (s.includes('3er')) { count = 3; label = '3er intento'; }
  else if (s.includes('2do')) { count = 2; label = '2do intento'; }
  else if (s.includes('1er')) { count = 1; label = '1er intento'; }
  else {
    const match = s.match(/(\d+)/);
    if (match) {
      count = parseInt(match[1], 10);
      label = raw;
    }
  }

  const pct = count <= 0 ? 0 : Math.min(100, Number(((count / max) * 100).toFixed(2)));
  return { label, count, max, pct };
}

window.filterLeadsMetaByFunnelStage = function(stageKey) {
  const selCont = document.getElementById('allLeadsContacto');
  const selRes = document.getElementById('allLeadsResultado');
  if (!selCont || !selRes) return;

  if (stageKey === 'nuevos_leads') {
    selCont.value = selCont.value === 'sin_llamar' ? '' : 'sin_llamar';
    selRes.value = '';
  } else if (stageKey === 'no_contactados') {
    selCont.value = selCont.value === 'buzon' ? '' : 'buzon';
    selRes.value = '';
  } else if (stageKey === 'contactados') {
    selCont.value = selCont.value === 'contesta' ? '' : 'contesta';
    selRes.value = '';
  } else if (stageKey === 'ventas') {
    selCont.value = '';
    selRes.value = selRes.value === 'venta' ? '' : 'venta';
  }
  onLeadsMetaFilterChange();
};

function renderLeadsMetaFunnel(funnel, totalRaw, duplicatesCollapsed) {
  const box = document.getElementById('leadsMetaFunnelContainer');
  if (!box || !funnel) return;

  const badge = document.getElementById('leadsMetaDedupBadge');
  if (badge) {
    if (duplicatesCollapsed > 0) {
      badge.style.display = 'inline-block';
      badge.textContent = `✓ ${funnel.total.toLocaleString()} clientes únicos (${duplicatesCollapsed.toLocaleString()} duplicados unificados)`;
    } else {
      badge.style.display = 'inline-block';
      badge.textContent = `✓ ${funnel.total.toLocaleString()} clientes únicos`;
    }
  }

  const selContVal = document.getElementById('allLeadsContacto')?.value || '';
  const selResVal = document.getElementById('allLeadsResultado')?.value || '';

  const tot = Math.max(1, funnel.total || 0);
  const stages = [
    {
      key: 'nuevos_leads',
      label: 'NUEVOS LEADS',
      count: funnel.nuevos_leads?.count || 0,
      week: funnel.nuevos_leads?.weekDelta || 0,
      pct: funnel.total > 0 ? Math.round(((funnel.nuevos_leads?.count || 0) / tot) * 100) : 0,
      active: selContVal === 'sin_llamar' && !selResVal,
      bg: '#ddd6fe',
      dot: '#a78bfa',
      txt: '#2e1065',
      barH: 56
    },
    {
      key: 'no_contactados',
      label: 'LEADS NO CONTACTADOS',
      count: funnel.no_contactados?.count || 0,
      week: funnel.no_contactados?.weekDelta || 0,
      pct: funnel.total > 0 ? Math.round(((funnel.no_contactados?.count || 0) / tot) * 100) : 0,
      active: selContVal === 'buzon' && !selResVal,
      bg: '#a5b4fc',
      dot: '#818cf8',
      txt: '#1e1b4b',
      barH: 42
    },
    {
      key: 'contactados',
      label: 'LEADS CONTACTADOS',
      count: funnel.contactados?.count || 0,
      week: funnel.contactados?.weekDelta || 0,
      pct: funnel.total > 0 ? Math.round(((funnel.contactados?.count || 0) / tot) * 100) : 0,
      active: selContVal === 'contesta' && !selResVal,
      bg: '#6366f1',
      dot: '#4f46e5',
      txt: '#ffffff',
      barH: 26
    },
    {
      key: 'ventas',
      label: 'VENTAS',
      count: funnel.ventas?.count || 0,
      week: funnel.ventas?.weekDelta || 0,
      pct: funnel.total > 0 ? Number((((funnel.ventas?.count || 0) / tot) * 100).toFixed(1)) : 0,
      active: selResVal === 'venta',
      bg: '#1e1b4b',
      dot: '#1e1b4b',
      txt: '#ffffff',
      barH: 14
    }
  ];

  box.innerHTML = `
    <div class="lm-funnel-head">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">
        <h3 style="margin:0;font-size:16px;font-weight:800;color:var(--text-primary);letter-spacing:-0.01em;">Estado de Contacto · Pipeline</h3>
        <span style="font-size:11.5px;color:var(--text-muted);">Clic en cualquier etapa para filtrar</span>
      </div>
      <div style="font-size:13px;font-weight:600;color:var(--text-muted);">
        <strong style="color:var(--text-primary);">${(funnel.total || 0).toLocaleString()}</strong> prospectos únicos ·
        <strong style="color:#16a34a;">${(funnel.ventas?.count || 0).toLocaleString()}</strong> ventas cerradas
      </div>
    </div>

    <!-- Barras de progresión del embudo -->
    <div class="lm-funnel-bars">
      ${stages.map(st => `
        <div class="lm-funnel-stage ${st.active ? 'is-active' : ''}"
             role="button"
             tabindex="0"
             onclick="filterLeadsMetaByFunnelStage('${st.key}')"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();filterLeadsMetaByFunnelStage('${st.key}');}"
             title="${st.label}: ${st.count.toLocaleString()} (${st.pct}%)">
          ${st.barH < 34 ? `<div style="font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:5px;">${st.pct}%</div>` : ''}
          <div class="lm-funnel-bar" style="height:${st.barH}px;background:${st.bg};">
            ${st.barH >= 34 ? `<span style="font-size:13px;font-weight:800;color:${st.txt};">${st.pct}%</span>` : ''}
          </div>
        </div>
      `).join('')}
    </div>

    <!-- Totales inferiores de cada etapa del embudo -->
    <div class="lm-funnel-totals">
      ${stages.map(st => `
        <div class="lm-funnel-total-item ${st.active ? 'is-active' : ''}"
             role="button"
             tabindex="0"
             onclick="filterLeadsMetaByFunnelStage('${st.key}')"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();filterLeadsMetaByFunnelStage('${st.key}');}">
          <div class="lm-funnel-label">
            <span style="width:9px;height:9px;border-radius:50%;background:${st.dot};display:inline-block;flex-shrink:0;"></span>
            <span class="lm-funnel-label-text" title="${st.label}">${st.label}</span>
          </div>
          <div style="display:flex;align-items:baseline;gap:8px;margin-top:4px;flex-wrap:wrap;">
            <span style="font-size:26px;font-weight:800;color:var(--text-primary);letter-spacing:-0.02em;">${st.count.toLocaleString()}</span>
            ${st.week > 0 ? `<span style="font-size:11.5px;font-weight:700;color:#16a34a;">+${st.week.toLocaleString()} esta sem.</span>` : ''}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

const PIPELINE_COLS_META = [
  { key: 'nuevos_leads',  label: 'Nuevos leads',    tint: 'rgba(148, 163, 184, 0.08)', border: 'rgba(148, 163, 184, 0.25)', accent: '#64748b', barColor: '#94a3b8', pillBg: 'rgba(99, 102, 241, 0.14)', pillColor: '#6366f1' },
  { key: 'volver_llamar', label: 'Volver a llamar', tint: 'rgba(59, 130, 246, 0.07)',  border: 'rgba(59, 130, 246, 0.25)',  accent: '#3b82f6', barColor: '#3b82f6', pillBg: 'rgba(37, 99, 235, 0.14)',  pillColor: '#3b82f6' },
  { key: 'buzon',         label: 'Buzón',           tint: 'rgba(245, 158, 11, 0.08)',  border: 'rgba(245, 158, 11, 0.28)',  accent: '#d97706', barColor: '#f59e0b', pillBg: 'rgba(245, 158, 11, 0.16)', pillColor: '#d97706' },
  { key: 'no_interesa',   label: 'No interesa',     tint: 'rgba(239, 68, 68, 0.06)',   border: 'rgba(239, 68, 68, 0.22)',   accent: '#ef4444', barColor: '#ef4444', pillBg: 'rgba(239, 68, 68, 0.14)',  pillColor: '#ef4444' },
  { key: 'no_califica',   label: 'No califica',     tint: 'rgba(168, 85, 247, 0.07)',  border: 'rgba(168, 85, 247, 0.24)',  accent: '#a855f7', barColor: '#a855f7', pillBg: 'rgba(168, 85, 247, 0.15)', pillColor: '#a855f7' },
  { key: 'venta',         label: 'Venta',           tint: 'rgba(16, 185, 129, 0.08)',  border: 'rgba(16, 185, 129, 0.28)',  accent: '#10b981', barColor: '#10b981', pillBg: 'rgba(16, 185, 129, 0.16)', pillColor: '#10b981' }
];

window.showMorePipelineCards = function(colKey) {
  leadsMetaColLimits[colKey] = (leadsMetaColLimits[colKey] || 30) + 40;
  loadLeadsMetaPipeline();
};

window.onPipelineCardDragStart = function(ev, leadId) {
  _draggedPipelineLeadId = leadId;
  if (ev.dataTransfer) {
    ev.dataTransfer.setData('text/plain', String(leadId));
    ev.dataTransfer.effectAllowed = 'move';
  }
  if (ev.currentTarget) ev.currentTarget.classList.add('is-dragging');
};

window.onPipelineCardDragEnd = function(ev) {
  if (ev.currentTarget) ev.currentTarget.classList.remove('is-dragging');
  document.querySelectorAll('.lm-kanban-col').forEach(c => c.classList.remove('is-drag-over'));
};

window.onPipelineColDragOver = function(ev) {
  ev.preventDefault();
  if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
  const col = ev.currentTarget;
  if (col) col.classList.add('is-drag-over');
};

window.onPipelineColDragLeave = function(ev) {
  const col = ev.currentTarget;
  if (col && (!ev.relatedTarget || !col.contains(ev.relatedTarget))) {
    col.classList.remove('is-drag-over');
  }
};

window.onPipelineColDrop = async function(ev, targetStage) {
  ev.preventDefault();
  const col = ev.currentTarget;
  if (col) col.classList.remove('is-drag-over');
  const rawId = (ev.dataTransfer && ev.dataTransfer.getData('text/plain')) || _draggedPipelineLeadId;
  const leadId = parseInt(rawId, 10);
  _draggedPipelineLeadId = null;
  if (!leadId) return;
  await moveLeadToPipelineStage(leadId, targetStage);
};

window.moveLeadToPipelineStage = async function(leadId, targetStage) {
  try {
    const res = await apiCall('PUT', `/api/leads/${leadId}/pipeline-stage`, { stage: targetStage });
    if (res && res.ok) {
      showToast(`Lead #${leadId} movido a "${res.message.replace('Movido a ', '')}" · Guardado en historial`, 'success');
      loadLeadsMetaPipeline();
      checkUnassigned();
    }
  } catch (err) {
    showToast('No se pudo mover el lead: ' + err.message, 'error');
  }
};

function renderLeadsMetaKanbanBoard(columns, totalUnique) {
  const board = document.getElementById('leadsMetaKanbanBoard');
  if (!board || !columns) return;

  board.innerHTML = PIPELINE_COLS_META.map(meta => {
    const colData = columns[meta.key] || { total: 0, items: [] };
    const items = Array.isArray(colData.items) ? colData.items : [];
    const pctCol = totalUnique > 0 ? ((colData.total / totalUnique) * 100).toFixed(1) : '0.0';
    const visibleLim = leadsMetaColLimits[meta.key] || 30;
    const visibleItems = items.slice(0, visibleLim);
    const remaining = Math.max(0, colData.total - visibleItems.length);

    return `
      <div class="lm-kanban-col"
           ondragover="onPipelineColDragOver(event)"
           ondragleave="onPipelineColDragLeave(event)"
           ondrop="onPipelineColDrop(event, '${meta.key}')"
           style="background:${meta.tint};border:1px solid ${meta.border};">
        <!-- Cabecera de Columna Vertical -->
        <div class="lm-kanban-col-head" style="border-bottom:1px solid ${meta.border};">
          <div class="lm-kanban-col-title-wrap">
            <div class="lm-kanban-col-title" title="${escHtml(meta.label)}">${escHtml(meta.label)}</div>
            <div class="lm-kanban-col-count">${colData.total.toLocaleString()} lead${colData.total === 1 ? '' : 's'}</div>
          </div>
          <span class="lm-kanban-col-pct" style="color:${meta.accent};border:1px solid ${meta.border};">
            ${pctCol}%
          </span>
        </div>

        <!-- Lista de Tarjetas de Clientes -->
        <div class="lm-kanban-list">
          ${visibleItems.length === 0 ? `
            <div class="lm-kanban-empty" style="border:1px dashed ${meta.border};">
              Arrastra una tarjeta aquí para pasarla a <strong>${escHtml(meta.label)}</strong>
            </div>
          ` : visibleItems.map(lead => {
            const clientName = lead.full_name || lead.phone || `Lead #${lead.id}`;
            const campTag = lead.campaign || lead.cuenta || 'Sin campaña';
            const subLabel = lead.cuenta || lead.phone || 'Meta Ads';
            const attInfo = getAttemptNumberProgress(lead.numero_intento, lead.max_intentos || 4);
            const leadTime = formatTiempoDeLead(lead.effective_date || lead.lead_date || lead.created_at);
            const leadDateStr = formatFechaCortaLead(lead.effective_date || lead.lead_date || lead.created_at);
            const advInitials = (lead.advisor_name || 'SA').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

            return `
              <div class="lm-kanban-card"
                   draggable="true"
                   tabindex="0"
                   ondragstart="onPipelineCardDragStart(event, ${lead.id})"
                   ondragend="onPipelineCardDragEnd(event)"
                   onclick="openEditLeadModal(${lead.id})"
                   onkeydown="if(event.key==='Enter'){openEditLeadModal(${lead.id});}"
                   title="Clic para abrir ficha e historial · Arrastra a otra columna para cambiar estado">
                <!-- Fila 1: NOMBRE CLIENTE + Etiqueta de Campaña -->
                <div class="lm-card-row-top">
                  <div class="lm-card-name" title="${escHtml(clientName)}">
                    ${escHtml(clientName)}
                  </div>
                  <span class="lm-card-campaign" style="background:${meta.pillBg};color:${meta.pillColor};" title="Campaña: ${escHtml(campTag)}">
                    ${escHtml(campTag)}
                  </span>
                </div>

                <!-- Subtítulo: Cuenta / Teléfono -->
                <div class="lm-card-subrow">
                  <span class="lm-card-subtext" title="${escHtml(subLabel)}">${escHtml(subLabel)}</span>
                  ${lead.duplicate_count > 1 ? `<span class="lm-card-dup-badge" title="Este cliente tenía ${lead.duplicate_count} registros con el mismo teléfono; se unificaron en 1 sola tarjeta">${lead.duplicate_count}x unificado</span>` : ''}
                </div>

                <!-- Fila 2: Número de intentos + Fecha + Barra dinámica proporcional (sin porcentajes ni 1/3) -->
                <div class="lm-card-attempt-row">
                  <span class="lm-card-attempt-label" title="${escHtml(attInfo.label)}">
                    ${escHtml(attInfo.label)}
                  </span>
                  <span class="lm-card-date" title="Fecha del lead">
                    📅 ${escHtml(leadDateStr)}
                  </span>
                </div>
                <div class="lm-card-progress-track"
                     role="progressbar"
                     aria-valuenow="${attInfo.pct}"
                     aria-valuemin="0"
                     aria-valuemax="100"
                     aria-label="${escHtml(attInfo.label)}"
                     title="${attInfo.count} de ${attInfo.max} intentos">
                  <div class="lm-card-progress-fill" style="width:${attInfo.pct}%;background:${meta.barColor};"></div>
                </div>

                <!-- Fila 3: Avatar/Asesor + Selector rápido de columna + Tiempo de lead -->
                <div class="lm-card-footer">
                  <div class="lm-card-advisor-group">
                    <span class="lm-card-avatar" title="Asesor: ${escHtml(lead.advisor_name || 'Sin asignar')}" style="background:${meta.pillBg};color:${meta.pillColor};">
                      ${escHtml(advInitials)}
                    </span>
                    <select class="lm-card-stage-select" onclick="event.stopPropagation()" onchange="event.stopPropagation(); moveLeadToPipelineStage(${lead.id}, this.value)" title="Mover a otra lista">
                      ${PIPELINE_COLS_META.map(opt => `<option value="${opt.key}" ${opt.key === meta.key ? 'selected' : ''}>→ ${escHtml(opt.label)}</option>`).join('')}
                    </select>
                  </div>
                  <span class="lm-card-time" title="Tiempo del lead">
                    ⏱️ ${escHtml(leadTime)}
                  </span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${remaining > 0 ? `
          <button type="button" class="lm-kanban-more-btn" onclick="showMorePipelineCards('${meta.key}')" style="color:${meta.accent};border:1px dashed ${meta.border};">
            + Ver más (${remaining.toLocaleString()} restantes)
          </button>
        ` : ''}
      </div>
    `;
  }).join('');
}

async function loadLeadsMetaPipeline() {
  const board = document.getElementById('leadsMetaKanbanBoard');
  if (!board) return;
  try {
    const params = paramsDeLeads({ paginado: false });
    const maxLim = Math.max(...Object.values(leadsMetaColLimits), 80);
    params.set('colLimit', maxLim);
    const data = await apiCall('GET', `/api/leads/pipeline?${params.toString()}`);
    if (!data || !data.ok) return;
    leadsMetaPipelineData = data;
    renderLeadsMetaFunnel(data.funnel, data.totalRaw, data.duplicatesCollapsed);
    renderLeadsMetaKanbanBoard(data.columns, data.totalUnique);
  } catch (err) {
    console.error('[loadLeadsMetaPipeline]', err);
    board.innerHTML = `<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--danger);">${escHtml(err.message)}</div>`;
  }
}

document.addEventListener('click', (e) => {
  const d = document.getElementById('leadsDateDrop');
  const b = document.getElementById('leadsDateBtn');
  if (d && d.style.display !== 'none' && !d.contains(e.target) && !b?.contains(e.target)) {
    d.style.display = 'none';
  }
});

// ---- EDITAR LEAD (admin / team leader) ----
function onEditEstadoChange() {
  const esAgendado = document.getElementById('editLeadEstado').value === 'volver_llamar';
  document.getElementById('editRecallWrap').style.display = esAgendado ? 'block' : 'none';
  // Si aún no hay cita, proponer mañana a las 9:00 en vez de dejarlo vacío
  const inp = document.getElementById('editLeadRecall');
  if (esAgendado && inp && !inp.value) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    inp.value = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') + 'T' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  }
}

async function openEditLeadModal(leadId) {
  try {
    const data = await apiCall('GET', `/api/leads/${leadId}`);
    if (!data || !data.lead) return;
    const l = data.lead;

    document.getElementById('editLeadId').value = l.id;
    document.getElementById('editLeadName').value = l.full_name || '';
    document.getElementById('editLeadPhone').value = l.phone || '';
    document.getElementById('editLeadEmail').value = l.email || '';
    document.getElementById('editLeadCity').value = l.city || '';
    document.getElementById('editLeadCampaign').value = l.campaign || '';
    // v1.24.0 — el campo Cuenta pasa a ser <select> poblado desde el diccionario ETL.
    await populateEditLeadCuentas(l.cuenta || '');
    document.getElementById('editLeadEstado').value = l.estado || 'pendiente';
    // Mismo caso: recall_date llega como Date, no como texto
    const rd = l.recall_date ? new Date(l.recall_date) : null;
    document.getElementById('editLeadRecall').value =
      (rd && !Number.isNaN(rd.getTime()))
        ? String(l.recall_date).replace(' ', 'T').substring(0, 16)
        : '';
    onEditEstadoChange();

    // Solo asesores que pueden recibir trabajo
    const adv = await apiCall('GET', '/api/advisors?assignable=1');
    const sel = document.getElementById('editLeadAdvisor');
    sel.innerHTML = '<option value="">Sin asignar (vuelve a la cola)</option>' +
      (adv?.advisors || []).map(a => `<option value="${a.id}">${a.name} — ${a.lead_rep || 'sin grupo'}</option>`).join('');
    sel.value = l.assigned_to ? String(l.assigned_to) : '';

    // La ficha completa y el historial ya vienen en la misma respuesta: el
    // modal los estaba descartando y obligaba a adivinar por dónde había
    // pasado el lead antes de tocarlo.
    pintarFichaLead(l);
    pintarHistorialLead(data.activities || [], data.comments || [], l);

    document.getElementById('editLeadModal').style.display = 'flex';
  } catch (err) {
    showToast('Error cargando el lead: ' + err.message, 'error');
  }
}

// v1.24.0 — Puebla el <select> de "Cuenta" con el diccionario ETL (etl_mapeo_cuentas).
// Si el lead trae una cuenta que no esta en el diccionario (p. ej. valores viejos
// sueltos), se añade igual como opcion seleccionada y se muestra un hint discreto
// para que el admin la añada al diccionario desde la UI de ETL.
let _cuentasCache = null;
let _cuentasCacheTs = 0;
async function populateEditLeadCuentas(currentValue) {
  const sel = document.getElementById('editLeadCuenta');
  const hint = document.getElementById('editLeadCuentaHint');
  if (!sel) return;
  try {
    const stale = !_cuentasCache || (Date.now() - _cuentasCacheTs) > 60 * 1000;
    if (stale) {
      const res = await apiCall('GET', '/api/etl/cuentas');
      _cuentasCache = (res && Array.isArray(res.cuentas)) ? res.cuentas : [];
      _cuentasCacheTs = Date.now();
    }
    const opts = ['<option value="">— sin asignar —</option>']
      .concat(_cuentasCache.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`));
    const trimmed = (currentValue || '').trim();
    const fueraDelDiccionario = trimmed && !_cuentasCache.some(c => c.toLowerCase() === trimmed.toLowerCase());
    if (fueraDelDiccionario) {
      opts.push(`<option value="${escHtml(trimmed)}">${escHtml(trimmed)} (fuera del diccionario)</option>`);
    }
    sel.innerHTML = opts.join('');
    sel.value = trimmed;
    if (hint) hint.style.display = fueraDelDiccionario ? 'block' : 'none';
  } catch (err) {
    // Fallback: convertir temporalmente a input de texto si el endpoint falla.
    console.warn('[populateEditLeadCuentas] fallback a input de texto:', err?.message);
    sel.innerHTML = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'form-control';
    input.id = 'editLeadCuenta';
    input.value = currentValue || '';
    sel.replaceWith(input);
  }
}

// escHtml vive ahora en utils.js, que se carga antes que este archivo en las
// tres vistas. Estaba definido solo aqui, asi que dashboard.js pintaba los
// mismos datos sin escapar.

const RECUADRO = 'background:var(--bg-secondary);border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px 16px;margin-top:6px;';
const ETIQUETA = 'font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);display:block;margin-bottom:3px;';
const TITULO_BLOQUE = 'font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--text-secondary);margin-top:18px;';

function pintarFichaLead(l) {
  const cont = document.getElementById('editLeadFicha');
  if (!cont) return;

  const celda = (etiqueta, valor) =>
    `<div><span style="${ETIQUETA}">${etiqueta}</span><div style="font-size:13px;">${valor}</div></div>`;
  const texto = v => v ? escHtml(v) : '<span style="color:var(--text-muted);">—</span>';

  // Las respuestas del formulario de Meta llegan como JSON en un TEXT
  let extras = '';
  try {
    const fr = l.form_responses ? JSON.parse(l.form_responses) : null;
    if (fr && Object.keys(fr).length) {
      extras = `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">
          <span style="${ETIQUETA}">Respuestas del formulario</span>
          ${Object.entries(fr).map(([k, v]) =>
            `<div style="font-size:12.5px;"><span style="color:var(--text-muted);">${escHtml(k)}:</span> ${escHtml(v)}</div>`).join('')}
        </div>`;
    }
  } catch (e) { /* si no es JSON válido, no se muestra */ }

  cont.innerHTML = `
    <div style="${TITULO_BLOQUE}margin-top:0;">Ficha del lead</div>
    <div style="${RECUADRO}">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;">
        ${celda('Contacto', badgeAttempt(l.attempt_status))}
        ${celda('Intento', badgeIntento(l.numero_intento))}
        ${celda('Resultado', badgeResultado(l.resultado) || '<span style="color:var(--text-muted);">Sin cerrar</span>')}
        ${celda('Canal', texto(l.platform))}
        ${celda('ID FASTGEM', texto(l.id_fastgem))}
        ${celda('ID WO', texto(l.id_wo))}
        ${celda('Fecha del lead', l.lead_date ? formatDate(l.lead_date) : '<span style="color:var(--text-muted);">— sin fecha</span>')}
        ${celda('Entró al sistema', l.created_at ? formatDate(l.created_at) : '—')}
        ${celda('Asignado el', l.assigned_at ? formatDate(l.assigned_at) : '<span style="color:var(--text-muted);">—</span>')}
      </div>
      ${extras}
    </div>`;
}

function pintarHistorialLead(actividades, comentarios, lead) {
  const cont = document.getElementById('editLeadHistorial');
  if (!cont) return;

  // Una sola línea de tiempo: los cambios de estado y los comentarios cuentan
  // la misma historia y separarlos obliga a reconstruirla a mano.
  const eventos = [
    ...actividades.map(a => ({ fecha: a.created_at, autor: a.author, texto: a.action || a.detail, tipo: 'log' })),
    ...comentarios.map(c => ({ fecha: c.created_at, autor: c.author, texto: c.comentario || c.detail, tipo: 'comentario' }))
  ].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  // Quiénes lo tocaron, en orden de aparición y sin repetir
  const porAsesor = new Map();
  eventos.forEach(e => {
    if (!e.autor) return;
    porAsesor.set(e.autor, (porAsesor.get(e.autor) || 0) + 1);
  });

  const chips = porAsesor.size
    ? [...porAsesor.entries()].map(([nombre, n]) => {
        const actual = lead.advisor_name && nombre === lead.advisor_name;
        return `<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:3px 9px;border-radius:20px;
                 background:${actual ? 'var(--success-bg)' : 'var(--bg-card-hover)'};
                 border:1px solid ${actual ? 'var(--success)' : 'var(--border)'};
                 color:${actual ? 'var(--success)' : 'var(--text-secondary)'};">
                 ${escHtml(nombre)}${actual ? ' · actual' : ''}
                 <span style="color:var(--text-muted);">${n}</span></span>`;
      }).join(' ')
    : '<span style="font-size:12.5px;color:var(--text-muted);">Nadie lo ha trabajado todavía</span>';

  const linea = eventos.length
    ? eventos.map(e => `
        <div style="display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--border);">
          <span style="width:7px;height:7px;border-radius:50%;flex-shrink:0;margin-top:6px;
                background:${e.tipo === 'comentario' ? 'var(--info)' : 'var(--text-muted)'};"></span>
          <div style="flex:1;min-width:0;">
            <div style="font-size:12.5px;color:var(--text-primary);word-break:break-word;">${escHtml(e.texto)}</div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
              ${e.autor ? escHtml(e.autor) : 'Sistema'} · ${formatDate(e.fecha)}${e.tipo === 'comentario' ? ' · comentario' : ''}
            </div>
          </div>
        </div>`).join('')
    : '<div style="font-size:12.5px;color:var(--text-muted);padding:6px 0;">Sin movimientos registrados</div>';

  cont.innerHTML = `
    <div style="${TITULO_BLOQUE}">Pasaron por este lead</div>
    <div style="${RECUADRO}display:flex;flex-wrap:wrap;gap:6px;">${chips}</div>

    <div style="${TITULO_BLOQUE}">Historial · ${eventos.length} movimiento${eventos.length === 1 ? '' : 's'}</div>
    <div style="${RECUADRO}max-height:260px;overflow-y:auto;padding-top:2px;padding-bottom:2px;">${linea}</div>`;
}

async function saveLeadDatos() {
  const id = document.getElementById('editLeadId').value;
  const body = {
    full_name:   document.getElementById('editLeadName').value.trim(),
    phone:       document.getElementById('editLeadPhone').value.trim(),
    email:       document.getElementById('editLeadEmail').value.trim(),
    city:        document.getElementById('editLeadCity').value.trim(),
    campaign:    document.getElementById('editLeadCampaign').value.trim(),
    cuenta:      document.getElementById('editLeadCuenta').value.trim(),
    estado:      document.getElementById('editLeadEstado').value,
    assigned_to: document.getElementById('editLeadAdvisor').value,
    recall_date: document.getElementById('editLeadRecall').value.replace('T', ' ') || null
  };

  if (!body.full_name && !body.phone) {
    showToast('El lead necesita al menos un nombre o un teléfono', 'warning');
    return;
  }

  if (body.estado === 'volver_llamar' && !body.recall_date) {
    showToast('Indica la fecha y hora para volver a llamar', 'warning');
    document.getElementById('editLeadRecall')?.focus();
    return;
  }

  const btn = document.getElementById('btnSaveLead');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

  try {
    const r = await apiCall('PUT', `/api/leads/${id}/datos`, body);
    showToast(r.cambios > 0 ? `Lead actualizado (${r.cambios} cambio(s))` : 'Sin cambios que guardar', 'success');
    closeModal('editLeadModal');
    loadLeadsMetaActiveView();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Guardar cambios'; }
  }
}

async function openReassignModal(leadId) {
  currentReassignLeadId = leadId;
  const sel = document.getElementById('reassignAdvisor');
  if (sel && (!sel.children || sel.children.length <= 1)) {
    sel.innerHTML = '<option value="">Cargando asesores...</option>';
  }
  document.getElementById('reassignModal').style.display = 'flex';
  await populateAdvisorsDropdown();
}

async function confirmReassign() {
  const advisorId = document.getElementById('reassignAdvisor').value;
  if (!advisorId) { showToast('Selecciona un asesor', 'warning'); return; }
  try {
    await apiCall('POST', `/api/leads/${currentReassignLeadId}/reassign`, { advisor_id: parseInt(advisorId) });
    showToast('Lead reasignado correctamente', 'success');
    closeModal('reassignModal');
    loadLeadsMetaActiveView();
  } catch (err) { showToast('Error: ' + err.message, 'error'); }
}

// ---- TEAM / USERS ----
// Escapa comillas para incrustar texto dentro de un onclick="...('valor')"
function escQuote(v) {
  return String(v || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

let currentTeamSort = { col: 'name', dir: 1 };

function sortTeam(col) {
  if (currentTeamSort.col === col) {
    currentTeamSort.dir *= -1;
  } else {
    currentTeamSort.col = col;
    currentTeamSort.dir = 1;
  }
  renderTeam();
}

function filterTeam() {
  renderTeam();
}

function renderTeam() {
  const container = document.getElementById('manageAdvisorsBody');
  if (!container) return;
  
  const fName = (document.getElementById('filterTeamName')?.value || '').toLowerCase();
  const fArea = (document.getElementById('filterTeamArea')?.value || '').toLowerCase();
  const fUbicacion = (document.getElementById('filterTeamUbicacion')?.value || '').toLowerCase();
  const fRep = (document.getElementById('filterTeamRep')?.value || '').toLowerCase();

  let filtered = allAdvisors.filter(a => {
    if (fName && !(a.name || '').toLowerCase().includes(fName)) return false;
    if (fArea && !(a.area || '').toLowerCase().includes(fArea)) return false;
    if (fUbicacion && !(a.ubicacion || '').toLowerCase().includes(fUbicacion)) return false;
    if (fRep && !(a.lead_rep || a.role || '').toLowerCase().includes(fRep)) return false;
    return true;
  });

  filtered.sort((a, b) => {
    let valA = a[currentTeamSort.col] || '';
    let valB = b[currentTeamSort.col] || '';
    if (currentTeamSort.col === 'active') {
      valA = a.archived ? 0 : (a.active ? 2 : 1);
      valB = b.archived ? 0 : (b.active ? 2 : 1);
    } else {
      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
    }
    if (valA < valB) return -1 * currentTeamSort.dir;
    if (valA > valB) return 1 * currentTeamSort.dir;
    return 0;
  });

  const isAdmin = esAdministrador(user);
  const canManageUsers = isAdmin || (window._userEffectivePerms && window._userEffectivePerms.crm_usuarios?.allowed === true);

  container.innerHTML = filtered.map(a => {
    const roleBadge = a.role === 'asesor' ? `<span class="badge badge-contesta">Asesor</span>` :
                      a.role === 'team_leader' ? `<span class="badge badge-volver_llamar">Team Leader</span>` :
                      `<span class="badge badge-completado">${escHtml(a.role)}</span>`;
    return `
      <tr>
        <td><strong>${escHtml(a.name) || '—'}</strong></td>
        <td style="color:var(--text-secondary);">${escHtml(a.email)}</td>
        <td>${escHtml(a.area) || '—'}</td>
        <td>${escHtml(a.ubicacion) || '—'}</td>
        <td>
          ${roleBadge}
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">${escHtml(a.lead_rep) || 'Sin Rep'}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${escHtml(a.prioridad_cola) || 'Prioridad 1'}</div>
          ${formatMetaAssignmentBadge(a)}
        </td>
        <td>
          <span class="badge ${a.archived ? 'badge-no_contesta' : (a.active ? 'badge-completado' : 'badge-sin_asignar')}">
            ${a.archived ? 'Dado de baja' : (a.active ? 'Activo' : 'Inactivo')}
          </span>
        </td>
        <td>
          <div style="display:flex;gap:4px;">
            ${!canManageUsers ? `
              <button class="btn btn-ghost btn-icon" onclick="openAdvisorModal('${a.id}')" title="Ver métricas y detalles">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
              </button>
            ` : a.archived ? (isAdmin ? `
              <button class="btn btn-ghost btn-icon" onclick="restoreAdvisor('${a.id}', '${escQuote(a.name)}')" title="Restaurar usuario">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
              </button>
            ` : '') : `
              <button class="btn btn-ghost btn-icon" onclick="openSlimEditUser('${a.id}')" title="${isAdmin ? 'Editar usuario' : 'Editar foto y perfil'}">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              ${isAdmin ? `
              <button class="btn btn-ghost btn-icon" onclick="resetUserPassword('${a.email}')" title="Reenviar código de recuperación de contraseña">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              </button>
              <button class="btn btn-ghost btn-icon" onclick="toggleAdvisor('${a.id}', ${a.active})" title="${a.active ? 'Desactivar temporalmente' : 'Activar'}">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>
              </button>
              <button class="btn btn-ghost btn-icon" onclick="purgeAdvisor('${a.id}', '${escQuote(a.name)}')" title="Eliminar definitivamente (usuarios de prueba)" style="color:var(--danger);opacity:0.7;">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
              </button>
              <button class="btn btn-ghost btn-icon" onclick="deleteAdvisor('${a.id}', '${escQuote(a.name)}')" title="Dar de baja" style="color:var(--danger);">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
              ` : ''}
            `}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Cache de cuentas, campañas (desde leads Meta) y reglas de grupo
let metaLeadOptionsCache = { loaded: false, cuentas: [], campaigns: [], groupRules: [] };

async function loadMetaLeadOptions(force = false) {
  if (metaLeadOptionsCache.loaded && !force) return metaLeadOptionsCache;
  try {
    const data = await apiCall('GET', '/api/advisors/meta-options');
    metaLeadOptionsCache = {
      loaded: true,
      cuentas: data?.cuentas || [],
      campaigns: data?.campaigns || [],
      groupRules: data?.groupRules || []
    };
  } catch (err) {
    console.error('[META OPTIONS]', err);
  }
  return metaLeadOptionsCache;
}

function getGroupRuleForLeadRep(leadRep) {
  if (!leadRep) return null;
  const key = String(leadRep).trim().toUpperCase();
  return (metaLeadOptionsCache.groupRules || []).find(
    r => r.activo !== false && String(r.lead_rep || '').trim().toUpperCase() === key
  ) || null;
}

function formatMetaAssignmentBadge(adv) {
  const cuentas = Array.isArray(adv.cuentas_asignadas) ? adv.cuentas_asignadas : [];
  const campanas = Array.isArray(adv.campanas_asignadas) ? adv.campanas_asignadas : [];
  const grp = getGroupRuleForLeadRep(adv.lead_rep);
  const parts = [];
  if (cuentas.length) parts.push(cuentas.join(', '));
  else if (grp && Array.isArray(grp.cuentas_permitidas) && grp.cuentas_permitidas.length) {
    parts.push(`${grp.cuentas_permitidas.join(', ')} (grupo)`);
  }
  if (campanas.length) parts.push(`${campanas.length} camp.`);
  if (!parts.length) return '';
  return `<div style="font-size:10px;color:var(--accent);margin-top:2px;">Meta: ${escHtml(parts.join(' · '))}</div>`;
}

function updateGroupRuleNotice(prefix, leadRep) {
  const box = document.getElementById(`${prefix}GroupRuleNotice`);
  if (!box) return;
  const rule = getGroupRuleForLeadRep(leadRep);
  if (!rule || (!(rule.cuentas_permitidas || []).length && !(rule.campanas_permitidas || []).length)) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  const cTxt = (rule.cuentas_permitidas || []).length ? rule.cuentas_permitidas.join(', ') : 'Todas';
  const campTxt = (rule.campanas_permitidas || []).length ? ` · Campañas: ${rule.campanas_permitidas.join(', ')}` : '';
  box.innerHTML = `<strong>Regla activa del grupo (${escHtml(rule.lead_rep)}):</strong> Solo cuentas <strong>${escHtml(cTxt)}</strong>${escHtml(campTxt)}.`;
  box.style.display = 'block';
}

function renderMetaAssignmentControls(prefix, selectedCuentas = [], selectedCampanas = [], leadRep = '') {
  const cuentasBox = document.getElementById(`${prefix}CuentasList`);
  const campanasBox = document.getElementById(`${prefix}CampanasList`);
  const searchInput = document.getElementById(`${prefix}CampanasSearch`);
  if (searchInput) searchInput.value = '';
  updateGroupRuleNotice(prefix, leadRep);

  const selCuentasSet = new Set((selectedCuentas || []).map(c => String(c).trim()));
  const selCampanasSet = new Set((selectedCampanas || []).map(c => String(c).trim()));

  const allCuentas = Array.from(new Set([
    ...(metaLeadOptionsCache.cuentas || []),
    ...selCuentasSet
  ])).sort((a, b) => a.localeCompare(b, 'es'));

  if (cuentasBox) {
    cuentasBox.innerHTML = allCuentas.length === 0
      ? '<span style="font-size:12px;color:var(--text-muted);">No hay cuentas registradas en leads Meta.</span>'
      : allCuentas.map(c => `
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;">
            <input type="checkbox" class="meta-cuenta-chk" data-prefix="${prefix}" value="${escHtml(c)}" ${selCuentasSet.has(c) ? 'checked' : ''} onchange="filterMetaCampaignCheckboxes('${prefix}')">
            <span>${escHtml(c)}</span>
          </label>
        `).join('');
  }

  // Unir campañas de leads Meta con cualquier campaña previamente guardada
  const campMap = new Map();
  for (const row of (metaLeadOptionsCache.campaigns || [])) {
    if (row.campaign && !campMap.has(row.campaign)) {
      campMap.set(row.campaign, row.cuenta || '');
    }
  }
  for (const c of selCampanasSet) {
    if (!campMap.has(c)) campMap.set(c, '');
  }
  const allCampaigns = Array.from(campMap.entries())
    .map(([campaign, cuenta]) => ({ campaign, cuenta }))
    .sort((a, b) => a.cuenta.localeCompare(b.cuenta, 'es') || a.campaign.localeCompare(b.campaign, 'es'));

  if (campanasBox) {
    campanasBox.innerHTML = allCampaigns.length === 0
      ? '<span style="font-size:12px;color:var(--text-muted);">No hay campañas registradas en leads Meta.</span>'
      : allCampaigns.map(item => `
          <label class="meta-campana-item" data-prefix="${prefix}" data-cuenta="${escHtml(item.cuenta)}" data-campaign="${escHtml(item.campaign.toLowerCase())}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;cursor:pointer;">
            <span style="display:flex;align-items:center;gap:6px;">
              <input type="checkbox" class="meta-campana-chk" data-prefix="${prefix}" value="${escHtml(item.campaign)}" ${selCampanasSet.has(item.campaign) ? 'checked' : ''}>
              <span>${escHtml(item.campaign)}</span>
            </span>
            ${item.cuenta ? `<span style="font-size:10px;color:var(--text-muted);background:var(--bg-card-alt);padding:1px 6px;border-radius:4px;white-space:nowrap;">${escHtml(item.cuenta)}</span>` : ''}
          </label>
        `).join('');
  }

  filterMetaCampaignCheckboxes(prefix);
}

window.filterMetaCampaignCheckboxes = function(prefix) {
  const selectedCuentas = Array.from(document.querySelectorAll(`.meta-cuenta-chk[data-prefix="${prefix}"]:checked`)).map(el => el.value);
  const queryText = (document.getElementById(`${prefix}CampanasSearch`)?.value || '').trim().toLowerCase();
  document.querySelectorAll(`.meta-campana-item[data-prefix="${prefix}"]`).forEach(el => {
    const chk = el.querySelector('.meta-campana-chk');
    const cuenta = el.dataset.cuenta || '';
    const campLower = el.dataset.campaign || '';
    const matchText = !queryText || campLower.includes(queryText) || cuenta.toLowerCase().includes(queryText);
    const matchCuenta = selectedCuentas.length === 0 || selectedCuentas.includes(cuenta) || (chk && chk.checked);
    el.style.display = (matchText && matchCuenta) ? 'flex' : 'none';
  });
};

function getMetaAssignmentValues(prefix) {
  const cuentas = Array.from(document.querySelectorAll(`.meta-cuenta-chk[data-prefix="${prefix}"]:checked`)).map(el => el.value);
  const campanas = Array.from(document.querySelectorAll(`.meta-campana-chk[data-prefix="${prefix}"]:checked`)).map(el => el.value);
  return { cuentas, campanas };
}

async function loadTeam() {
  const isAdmin = esAdministrador(user);
  ['btnAcTabArea', 'btnAcTabGrupo', 'btnAcTabUbicacion', 'btnAcTabAccesos'].forEach(btnId => {
    const el = document.getElementById(btnId);
    if (el) el.style.display = isAdmin ? '' : 'none';
  });
  const addBtn = document.getElementById('btnAddAdvisor');
  if (addBtn) addBtn.style.display = isAdmin ? 'inline-flex' : 'none';
  if (!isAdmin && typeof switchAccesosTab === 'function') switchAccesosTab('usuarios');

  const container = document.getElementById('manageAdvisorsBody');
  if (!container) return;
  container.innerHTML = '<tr><td colspan="6" style="text-align:center;"><div class="spinner" style="margin:20px auto;"></div></td></tr>';
  try {
    const [data] = await Promise.all([
      apiCall('GET', '/api/advisors'),
      loadMetaLeadOptions()
    ]);
    allAdvisors = data.advisors || [];
    if (!data || !data.advisors) return;
    renderTeam();
    // Si el tab Accesos ya está montado, refrescar su lista con los usuarios recién cargados.
    if (typeof renderAcUserPicker === 'function') renderAcUserPicker();
  } catch (err) {
    container.innerHTML = `<tr><td colspan="6" style="color:var(--danger);padding:20px;">${escHtml(err.message)}</td></tr>`;
  }
}

// =========================================================
// USUARIOS Y ACCESOS — Tab switcher y selector de usuarios
// =========================================================
// Set de ids de usuarios seleccionados en la pestaña Accesos.
window._acSelected = window._acSelected || new Set();

window.switchAccesosTab = function(tab) {
  const tabs = ['area', 'grupo', 'usuarios', 'ubicacion', 'accesos'];
  const panelMap = {
    area: 'tabAcArea', grupo: 'tabAcGrupo', usuarios: 'tabAcUsuarios',
    ubicacion: 'tabAcUbicacion', accesos: 'tabAcAccesos'
  };
  const btnMap = {
    area: 'btnAcTabArea', grupo: 'btnAcTabGrupo', usuarios: 'btnAcTabUsuarios',
    ubicacion: 'btnAcTabUbicacion', accesos: 'btnAcTabAccesos'
  };
  tabs.forEach(t => {
    const panel = document.getElementById(panelMap[t]);
    const btn = document.getElementById(btnMap[t]);
    const active = t === tab;
    if (panel) panel.style.display = active ? 'block' : 'none';
    if (btn) { btn.classList.toggle('active', active); btn.setAttribute('aria-selected', String(active)); }
  });
  // "Añadir Asesor" solo tiene sentido en la pestaña USUARIOS y para administradores.
  const addBtn = document.getElementById('btnAddAdvisor');
  if (addBtn) addBtn.style.display = (tab === 'usuarios' && esAdministrador(user)) ? 'inline-flex' : 'none';
  // Dropdown colapsado del selector: solo visible en ACCESOS
  const pickerWrap = document.getElementById('acUserPickerDropdownWrap');
  if (pickerWrap) pickerWrap.style.display = tab === 'accesos' ? 'block' : 'none';
  // Lazy-load por pestaña
  if (tab === 'accesos') { renderAcUserPicker(); loadAcCatalogAndMatrix(); }
  else {
    const dd = document.getElementById('acUserPickerDropdown');
    if (dd) dd.style.display = 'none';
  }
  if (tab === 'area') loadAcAreas();
  if (tab === 'grupo') loadAcGrupos();
  if (tab === 'ubicacion') loadAcUbicaciones();
};

// ====== Pestañas Área / Grupo / Ubicación (v1.41.88) ======
async function loadAcAreas() {
  const wrap = document.getElementById('acAreaTableWrap');
  if (!wrap) return;
  try {
    const r = await apiCall('GET', '/api/accesos/areas');
    const rows = r.areas || [];
    if (!rows.length) { wrap.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);font-size:12px;">Sin áreas registradas.</div>'; return; }
    wrap.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead>
          <tr style="background:var(--bg-card-alt); border-bottom:1px solid var(--border);">
            <th style="text-align:left; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted);">Área</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:110px;">Usuarios</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:110px;">Grupos</th>
            <th style="text-align:left; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted);">Grupos vinculados</th>
            <th style="text-align:right; padding:10px 14px; width:90px;"></th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(a => `
            <tr style="border-bottom:1px solid var(--border);">
              <td style="padding:10px 14px; font-weight:600; color:var(--text-primary);">
                <span style="display:inline-flex; align-items:center; gap:8px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>${escHtml(a.valor)}</span>
              </td>
              <td style="padding:10px 14px; text-align:center;">${a.usuarios}</td>
              <td style="padding:10px 14px; text-align:center;">${a.grupos}</td>
              <td style="padding:10px 14px; color:var(--text-muted); font-size:11.5px;">${(a.grupos_lista || []).slice(0, 5).map(g => `<span style="display:inline-block; padding:1px 6px; background:var(--bg-secondary); border-radius:4px; margin-right:4px; margin-bottom:2px;">${escHtml(g)}</span>`).join('') + ((a.grupos_lista || []).length > 5 ? `<span style="color:var(--text-muted);">+${(a.grupos_lista||[]).length - 5}</span>` : '')}</td>
              <td style="padding:10px 14px; text-align:right;">
                <button type="button" class="btn-action-edit" onclick="deleteAcCatalogo('area', ${a.id}, '${escHtml(a.valor).replace(/'/g, "\\'")}')" title="Eliminar" style="color:var(--danger);">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  } catch (err) { wrap.innerHTML = `<div style="padding:20px; color:var(--danger); font-size:12px;">Error: ${escHtml(err.message)}</div>`; }
}

async function loadAcGrupos() {
  const wrap = document.getElementById('acGrupoTableWrap');
  if (!wrap) return;
  try {
    const r = await apiCall('GET', '/api/accesos/grupos');
    const rows = r.grupos || [];
    if (!rows.length) { wrap.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);font-size:12px;">Sin grupos registrados.</div>'; return; }
    wrap.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead>
          <tr style="background:var(--bg-card-alt); border-bottom:1px solid var(--border);">
            <th style="text-align:left; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted);">Grupo (Lead Rep)</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:120px;">Team Leaders</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:120px;">Asesores</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:120px;">Total usuarios</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(g => `
            <tr style="border-bottom:1px solid var(--border);">
              <td style="padding:10px 14px; font-weight:600; color:var(--text-primary);">
                <span style="display:inline-flex; align-items:center; gap:8px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>${escHtml(g.valor)}</span>
              </td>
              <td style="padding:10px 14px; text-align:center;">${g.team_leaders || 0}</td>
              <td style="padding:10px 14px; text-align:center;">${g.asesores || 0}</td>
              <td style="padding:10px 14px; text-align:center; font-weight:700; color:var(--accent);">${g.usuarios || 0}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  } catch (err) { wrap.innerHTML = `<div style="padding:20px; color:var(--danger); font-size:12px;">Error: ${escHtml(err.message)}</div>`; }
}

async function loadAcUbicaciones() {
  const wrap = document.getElementById('acUbicacionTableWrap');
  if (!wrap) return;
  try {
    const r = await apiCall('GET', '/api/accesos/ubicaciones');
    const rows = r.ubicaciones || [];
    if (!rows.length) { wrap.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);font-size:12px;">Sin ubicaciones registradas.</div>'; return; }
    wrap.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead>
          <tr style="background:var(--bg-card-alt); border-bottom:1px solid var(--border);">
            <th style="text-align:left; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted);">Ubicación</th>
            <th style="text-align:center; padding:10px 14px; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-muted); width:140px;">Usuarios</th>
            <th style="text-align:right; padding:10px 14px; width:90px;"></th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(u => `
            <tr style="border-bottom:1px solid var(--border);">
              <td style="padding:10px 14px; font-weight:600; color:var(--text-primary);">
                <span style="display:inline-flex; align-items:center; gap:8px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${escHtml(u.valor)}</span>
              </td>
              <td style="padding:10px 14px; text-align:center;">${u.usuarios}</td>
              <td style="padding:10px 14px; text-align:right;">
                <button type="button" class="btn-action-edit" onclick="deleteAcCatalogo('ubicacion', ${u.id}, '${escHtml(u.valor).replace(/'/g, "\\'")}')" title="Eliminar" style="color:var(--danger);">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  } catch (err) { wrap.innerHTML = `<div style="padding:20px; color:var(--danger); font-size:12px;">Error: ${escHtml(err.message)}</div>`; }
}

window.openAcCatalogoModal = function(tipo) {
  const modal = document.getElementById('modalAcCatalogo');
  const title = document.getElementById('acCatalogoModalTitle');
  const label = document.getElementById('acCatalogoLabel');
  const inp = document.getElementById('acCatalogoInput');
  if (!modal) return;
  modal.dataset.tipo = tipo;
  if (title) title.textContent = tipo === 'area' ? 'Crear nueva área' : 'Crear nueva ubicación';
  if (label) label.textContent = tipo === 'area' ? 'Nombre del área' : 'Nombre de la ubicación';
  if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
  modal.style.display = 'flex';
};

window.closeAcCatalogoModal = function() {
  const m = document.getElementById('modalAcCatalogo');
  if (m) m.style.display = 'none';
};

window.saveAcCatalogo = async function() {
  const modal = document.getElementById('modalAcCatalogo');
  const tipo = modal && modal.dataset.tipo;
  const valor = (document.getElementById('acCatalogoInput')?.value || '').trim();
  if (!valor) { showToast('El nombre no puede estar vacío', 'warning'); return; }
  const url = tipo === 'area' ? '/api/accesos/areas' : '/api/accesos/ubicaciones';
  try {
    await apiCall('POST', url, { valor });
    showToast(`${tipo === 'area' ? 'Área' : 'Ubicación'} creada`, 'success');
    closeAcCatalogoModal();
    if (tipo === 'area') loadAcAreas(); else loadAcUbicaciones();
  } catch (err) { showToast('Error: ' + err.message, 'error'); }
};

window.deleteAcCatalogo = async function(tipo, id, valor) {
  if (!confirm(`¿Eliminar "${valor}"?`)) return;
  const url = tipo === 'area' ? `/api/accesos/areas/${id}` : `/api/accesos/ubicaciones/${id}`;
  try {
    await apiCall('DELETE', url);
    showToast('Eliminado', 'success');
    if (tipo === 'area') loadAcAreas(); else loadAcUbicaciones();
  } catch (err) { showToast('Error: ' + err.message, 'error'); }
};

// Dropdown colapsable del picker de usuarios (v1.41.79)
window.toggleAcUserPickerDropdown = function() {
  const dd = document.getElementById('acUserPickerDropdown');
  if (!dd) return;
  dd.style.display = dd.style.display === 'none' || !dd.style.display ? 'block' : 'none';
  if (dd.style.display === 'block') renderAcUserPicker();
};

// Cerrar dropdown al clicar fuera
document.addEventListener('click', (e) => {
  const wrap = document.getElementById('acUserPickerDropdownWrap');
  if (!wrap) return;
  if (!wrap.contains(e.target)) {
    const dd = document.getElementById('acUserPickerDropdown');
    if (dd) dd.style.display = 'none';
  }
});

// Limpiar filtros de la tabla de Usuarios
window.clearTeamFilters = function() {
  ['filterTeamName', 'filterTeamArea', 'filterTeamUbicacion', 'filterTeamRep'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  if (typeof filterTeam === 'function') filterTeam();
};

// Mapa de iconos por slug de menú (lucide-style, mismo lenguaje visual que el sidebar)
window._acMenuIcons = {
  // Dashboard
  'dashboard': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
  'dash_leads': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  'dash_main': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
  'dash_marketing': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
  'dash_team_sales': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  'dash_metas': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  'dash_fastgem': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>',
  'dash_fastgem_leads': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
  'dash_meta_leads': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  'dash_ring_central': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  'dash_email': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
  // Cruce de Datos
  'cruce': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg>',
  'cruce_elegible': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/></svg>',
  'cruce_usuarios': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>',
  'cruce_cuentas': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  'cruce_proveedores': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
  'cruce_metas': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  // Gestión CRM
  'crm': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  'crm_leads_meta': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  'crm_usuarios': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/><path d="M22 11h-6"/></svg>',
  'crm_solicitudes': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  'crm_etl': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 12v6"/><path d="m9 15 3 3 3-3"/></svg>',
  // Herramientas
  'tools': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  'tools_preview_user': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  // Acceso asesor
  'acceso_asesor': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  'asesor_panel': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  // Lip (permisos de Lip: lip/permisos-hub.js)
  'lip': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>',
  'lip_entrar': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
  'lip_indicadores': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  'lip_alertas': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  'lip_comparaciones': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  'lip_chat': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  'lip_lideres': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  'lip_costos': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  'lip_rechazos': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
  'lip_construccion': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
};

function iconForMenu(slug) {
  return window._acMenuIcons[slug] || '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>';
}

// -----------------------------------------------
// Matriz de permisos (menú × rol) — solo lectura
// -----------------------------------------------
window._acCatalog = window._acCatalog || null; // { menus, roles }
window._acMatrix = window._acMatrix || null;   // { role_slug: { menu_slug: boolean } }
window._acUserPerms = window._acUserPerms || null; // { usuario_id, rol_base, personalizado, permisos }

async function loadAcCatalogAndMatrix(force = false) {
  const content = document.getElementById('acMatrixContent');
  if (!content) return;
  try {
    if (!window._acCatalog || force) {
      const [cat, mat] = await Promise.all([
        apiCall('GET', '/api/accesos/catalogo'),
        apiCall('GET', '/api/accesos/matriz')
      ]);
      window._acCatalog = { menus: cat.menus || [], roles: cat.roles || [] };
      window._acMatrix = mat.matriz || {};
    }
    renderAcMatrix();
  } catch (err) {
    content.innerHTML = `<div style="padding:30px; text-align:center; color:var(--danger); font-size:12px;">Error cargando la matriz: ${escHtml(err.message || err)}</div>`;
  }
}

async function renderAcMatrix() {
  const content = document.getElementById('acMatrixContent');
  const subtitle = document.getElementById('acMatrixSubtitle');
  if (!content || !window._acCatalog || !window._acMatrix) return;

  const { menus, roles } = window._acCatalog;
  const matrix = window._acMatrix;
  const toggleLbl = document.getElementById('acUserPickerToggleLabel');
  if (toggleLbl) {
    const n = (window._acSelected || new Set()).size;
    toggleLbl.textContent = n === 0 ? 'Seleccionar usuarios' : n === 1 ? '1 usuario' : `${n} usuarios`;
  }

  // Si hay EXACTAMENTE un usuario seleccionado, cargo sus permisos efectivos
  // y marco como "Personalizado" si tiene overrides.
  const sel = [...(window._acSelected || [])];
  let userPerms = null;
  let userBaseRole = null;
  if (sel.length === 1) {
    try {
      const r = await apiCall('GET', `/api/accesos/usuario/${sel[0]}`);
      userPerms = r.permisos || {};
      userBaseRole = r.rol_base;
      window._acUserPerms = r;
      if (subtitle) subtitle.textContent = r.personalizado
        ? `Usuario único · rol base: ${baseLabel(userBaseRole)} · tiene overrides (Personalizado)`
        : `Usuario único · rol base: ${baseLabel(userBaseRole)}`;
    } catch (e) {
      console.warn('[matriz] usuario sin permisos legibles', e);
      userPerms = null;
    }
  } else if (sel.length > 1) {
    if (subtitle) subtitle.textContent = `${sel.length} usuarios seleccionados · mostrando plantillas por rol`;
  } else {
    if (subtitle) subtitle.textContent = 'Lectura · plantillas por rol';
  }
  if (window._acEditMode && subtitle) {
    subtitle.innerHTML = (subtitle.textContent || '') + ' · <span style="color:var(--warning,#d97706); font-weight:700;">Modo edición activo</span>';
  }

  const editing = !!window._acEditMode;

  const userCol = userPerms
    ? `<th style="min-width:110px; text-align:center; padding:10px 8px; font-size:12px; font-weight:700; color:var(--accent); background:var(--bg-card); border-bottom:1px solid var(--border); border-left:2px solid var(--accent);">Efectivo (usuario)</th>`
    : '';

  // Construir árbol de menús por parent_slug
  const byParent = new Map();
  menus.forEach(m => {
    const p = m.parent_slug || '__root__';
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(m);
  });

  // Cabecera de columnas (se repite por cada grupo) con estilo de la referencia:
  // etiquetas chicas en mayúsculas, Sí/No bajo cada checkbox.
  const renderGroupHeader = () => {
    const roleHeads = roles.map(r => {
      const delBtn = (!r.is_system && editing)
        ? `<button type="button" onclick="deleteAcRole('${escHtml(r.slug)}','${escHtml(r.label).replace(/'/g, "\\'")}')" title="Eliminar rol" style="margin-left:4px; background:transparent; border:none; cursor:pointer; color:var(--danger); font-size:14px; line-height:1; vertical-align:middle;">×</button>`
        : '';
      return `<th style="min-width:110px; text-align:center; padding:8px 6px; font-size:10.5px; font-weight:700; color:var(--text-muted); letter-spacing:0.08em; text-transform:uppercase; border-bottom:1px solid var(--border);">${escHtml(r.label)}${r.is_system ? '' : ' <small>(custom)</small>'}${delBtn}</th>`;
    }).join('');
    const userHead = userPerms
      ? `<th style="min-width:110px; text-align:center; padding:8px 6px; font-size:10.5px; font-weight:700; color:var(--accent); letter-spacing:0.08em; text-transform:uppercase; border-bottom:1px solid var(--border);">Personalizar</th>`
      : '';
    return `<tr><th style="text-align:left; padding:8px 12px; font-size:10.5px; font-weight:700; color:var(--text-muted); letter-spacing:0.08em; text-transform:uppercase; border-bottom:1px solid var(--border); min-width:240px;"></th>${roleHeads}${userHead}</tr>`;
  };

  // La columna PERSONALIZAR (scope='user') SIEMPRE es editable sin modo Editar.
  // Las columnas de ROLES solo editables en modo Editar (afectan la plantilla global).
  const cellYN = (allowed, scope, roleSlug, menuSlug, srcOverride = false) => {
    const alwaysEditable = scope === 'user';
    const canEdit = alwaysEditable || editing;
    const disabled = canEdit ? '' : 'disabled';
    const cursor = canEdit ? 'pointer' : 'not-allowed';
    const handler = canEdit
      ? (scope === 'user'
          ? `onchange="onAcMatrixCellToggle('user',null,'${escHtml(menuSlug)}', this.checked)"`
          : `onchange="onAcMatrixCellToggle('role','${escHtml(roleSlug)}','${escHtml(menuSlug)}', this.checked)"`)
      : '';
    const color = allowed ? 'var(--accent)' : 'var(--text-muted)';
    const label = allowed ? 'Sí' : 'No';
    const badge = srcOverride ? `<span title="Override personal" style="position:absolute; top:-6px; right:-10px; font-size:9px; color:var(--warning,#d97706); background:var(--bg-card); padding:0 4px; border-radius:3px; border:1px solid var(--warning,#d97706);">O</span>` : '';
    return `
      <td style="text-align:center; padding:8px 6px;">
        <label style="display:inline-flex; align-items:center; gap:6px; cursor:${cursor}; position:relative;">
          <input type="checkbox" ${disabled} ${allowed ? 'checked' : ''} ${handler} style="accent-color:${color}; width:14px; height:14px; cursor:${cursor}; opacity:${canEdit ? '1' : '0.85'};">
          <span style="font-size:11.5px; color:${color}; font-weight:500;">${label}</span>
          ${badge}
        </label>
      </td>`;
  };

  const renderMenuRow = (m) => {
    const subcfgBtn = m.has_subconfig
      ? `<button type="button" onclick="openAcSubconfig('${escHtml(m.slug)}', '${escHtml(m.has_subconfig)}', '${escHtml(m.label).replace(/'/g, "\\'")}')" title="Configurar ${escHtml(m.has_subconfig)}" style="margin-left:6px; background:transparent; border:1px solid var(--border); border-radius:4px; cursor:pointer; padding:0 6px; font-size:12px; color:var(--text-muted);">⚙</button>`
      : '';
    const roleCells = roles.map(r => cellYN(!!(matrix[r.slug] && matrix[r.slug][m.slug]), 'role', r.slug, m.slug)).join('');
    const userCell = userPerms
      ? (() => {
          const p = userPerms[m.slug];
          const allowed = p ? !!p.allowed : false;
          const src = p ? p.source : null;
          return cellYN(allowed, 'user', null, m.slug, src === 'override');
        })()
      : '';
    return `
      <tr data-menu="${escHtml(m.slug)}" style="border-top:1px solid var(--border);">
        <td style="padding:10px 12px; font-size:13px; color:var(--text-primary);">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="display:inline-flex; width:24px; height:24px; align-items:center; justify-content:center; color:var(--text-muted);">${iconForMenu(m.slug)}</span>
            <span>${escHtml(m.label)}</span>${subcfgBtn}
          </div>
        </td>
        ${roleCells}
        ${userCell}
      </tr>`;
  };

  // Grupos = raíces del árbol. Cada grupo es una sección con header en mayúsculas.
  const roots = (byParent.get('__root__') || []).sort((a, b) => a.orden - b.orden);
  const totalCols = 1 + roles.length + (userPerms ? 1 : 0);
  // Mismo ancho de columnas en todas las secciones: cada sección es una tabla aparte y, con el ancho
  // automático, las de nombres largos (por ejemplo Lip) quedaban corridas respecto a las demás.
  const colsHtml = `<colgroup><col style="width:36%">${'<col>'.repeat(totalCols - 1)}</colgroup>`;

  const groupsHtml = roots.map(root => {
    const flat = [];
    const walk = (parent) => {
      const kids = (byParent.get(parent) || []).sort((a, b) => a.orden - b.orden);
      kids.forEach(k => { flat.push(k); walk(k.slug); });
    };
    walk(root.slug);
    const rows = flat.map(renderMenuRow).join('') || `<tr><td colspan="${totalCols}" style="padding:20px; text-align:center; color:var(--text-muted); font-size:12px;">Sin ítems en este grupo</td></tr>`;
    return `
      <div class="ac-group" style="padding:16px 20px 6px;">
        <table style="width:100%; border-collapse:separate; border-spacing:0; table-layout:fixed;">
          ${colsHtml}
          <thead>
            <tr>
              <th colspan="${totalCols}" style="text-align:left; padding:4px 12px 8px; font-size:11.5px; font-weight:800; color:var(--text-primary); letter-spacing:0.08em; text-transform:uppercase; border-bottom:0;">${escHtml(root.label)}</th>
            </tr>
            ${renderGroupHeader()}
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }).join('');

  content.innerHTML = groupsHtml || `<div style="padding:40px; text-align:center; color:var(--text-muted); font-size:12px;">Sin menús cargados</div>`;
}

function baseLabel(slug) {
  return { administrador: 'Administrador', supervisor: 'Supervisor', team_leader: 'Team Leader', asesor: 'Asesor' }[slug] || slug || '—';
}

// =========================================================
// Commit 5 — Edición de la matriz + añadir/eliminar roles
// =========================================================
window._acEditMode = false;
// Cambios pendientes antes de guardar.
// Si hay 1 usuario seleccionado: { user: { menu_slug: boolean } }
// Si no: { roles: { role_slug: { menu_slug: boolean } } }
window._acPending = { roles: {}, user: {} };

window.toggleAcEditMode = function() {
  if (window._acEditMode) {
    // Volver a modo lectura sin guardar — pedir confirmación si hay cambios
    const pending = pendingAcCount();
    if (pending > 0 && !confirm(`Hay ${pending} cambio(s) sin guardar. ¿Volver a lectura y descartarlos?`)) return;
    window._acEditMode = false;
    window._acPending = { roles: {}, user: {} };
    syncAcEditButtons();
    renderAcMatrix();
    return;
  }
  window._acEditMode = true;
  window._acPending = { roles: {}, user: {} };
  syncAcEditButtons();
  renderAcMatrix();
};

window.cancelAcEdits = function() {
  const pending = pendingAcCount();
  if (pending > 0 && !confirm(`Descartar ${pending} cambio(s) sin guardar?`)) return;
  window._acEditMode = false;
  window._acPending = { roles: {}, user: {} };
  syncAcEditButtons();
  renderAcMatrix();
};

function pendingAcCount() {
  let n = 0;
  for (const r of Object.values(window._acPending.roles || {})) n += Object.keys(r).length;
  n += Object.keys(window._acPending.user || {}).length;
  return n;
}

function syncAcEditButtons() {
  const btnEdit = document.getElementById('btnAcEdit');
  const btnSave = document.getElementById('btnAcSave');
  const btnCancel = document.getElementById('btnAcCancel');
  const btnAdd = document.getElementById('btnAcAddRole');
  const editing = window._acEditMode;
  if (btnEdit) { btnEdit.textContent = editing ? 'Volver a lectura' : 'Editar'; btnEdit.className = 'btn btn-ghost btn-sm'; }
  if (btnSave) btnSave.style.display = editing ? 'inline-flex' : 'none';
  if (btnCancel) btnCancel.style.display = editing ? 'inline-flex' : 'none';
  // Añadir rol siempre visible, pero deshabilitado mientras editamos para no mezclar operaciones.
  if (btnAdd) { btnAdd.disabled = editing; btnAdd.style.opacity = editing ? '0.5' : '1'; }
}

window.onAcMatrixCellToggle = function(scope, roleOrUser, menuSlug, checked) {
  if (scope === 'role') {
    if (!window._acEditMode) return;  // los roles requieren modo Editar
    if (!window._acPending.roles[roleOrUser]) window._acPending.roles[roleOrUser] = {};
    window._acPending.roles[roleOrUser][menuSlug] = !!checked;
    if (!window._acMatrix[roleOrUser]) window._acMatrix[roleOrUser] = {};
    window._acMatrix[roleOrUser][menuSlug] = !!checked;
  } else if (scope === 'user') {
    // La columna PERSONALIZAR es siempre editable — no requiere modo Editar global.
    window._acPending.user[menuSlug] = !!checked;
    if (window._acUserPerms && window._acUserPerms.permisos) {
      window._acUserPerms.permisos[menuSlug] = { allowed: !!checked, source: 'override' };
    }
    // Mostrar el botón Guardar en cuanto hay un cambio personalizado.
    const btnSave = document.getElementById('btnAcSave');
    const btnCancel = document.getElementById('btnAcCancel');
    if (btnSave) btnSave.style.display = 'inline-flex';
    if (btnCancel) btnCancel.style.display = 'inline-flex';
  }
  const row = document.querySelector(`#acMatrixContent tr[data-menu="${menuSlug}"]`);
  if (row) row.style.background = 'rgba(234,179,8,0.08)';
};

window.saveAcEdits = async function() {
  const btn = document.getElementById('btnAcSave');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  try {
    // 1) Guardar cambios por rol (plantillas)
    for (const [role, perms] of Object.entries(window._acPending.roles)) {
      if (Object.keys(perms).length === 0) continue;
      await apiCall('PUT', '/api/accesos/matriz', { role_slug: role, perms });
    }
    // 2) Guardar overrides del usuario único (si hay)
    const sel = [...(window._acSelected || [])];
    if (sel.length === 1 && Object.keys(window._acPending.user).length > 0) {
      await apiCall('PUT', `/api/accesos/usuario/${sel[0]}`, { perms: window._acPending.user });
    }
    showToast(`Cambios guardados.`, 'success');
    // Si cambió algo de Lip, el menú de Lip y Costo de Gemini se vuelven a revisar.
    if (window.Lip && typeof window.Lip.revisarAcceso === 'function') window.Lip.revisarAcceso();
    window._acEditMode = false;
    window._acPending = { roles: {}, user: {} };
    syncAcEditButtons();
    await loadAcCatalogAndMatrix(true);
  } catch (err) {
    showToast('Error al guardar: ' + (err.message || err), 'error', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Guardar cambios'; }
  }
};

// Añadir rol
window.openAcAddRoleModal = function() {
  const m = document.getElementById('modalAddRole');
  if (!m) return;
  const lb = document.getElementById('acNewRoleLabel'); if (lb) lb.value = '';
  const sl = document.getElementById('acNewRoleSlug'); if (sl) sl.value = '';
  const ds = document.getElementById('acNewRoleDesc'); if (ds) ds.value = '';
  m.style.display = 'flex';
};
window.closeAcAddRoleModal = function() {
  const m = document.getElementById('modalAddRole');
  if (m) m.style.display = 'none';
};
window.syncAcNewRoleSlug = function() {
  const lb = document.getElementById('acNewRoleLabel');
  const sl = document.getElementById('acNewRoleSlug');
  if (!lb || !sl) return;
  // Autocomplete slug mientras el usuario no haya tocado el input de slug.
  if (!sl.dataset.touched) {
    sl.value = String(lb.value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  }
};
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'acNewRoleSlug') e.target.dataset.touched = '1';
}, true);

window.confirmAcAddRole = async function() {
  const btn = document.getElementById('btnConfirmAcAddRole');
  const label = (document.getElementById('acNewRoleLabel')?.value || '').trim();
  const slug = (document.getElementById('acNewRoleSlug')?.value || '').trim().toLowerCase();
  const desc = (document.getElementById('acNewRoleDesc')?.value || '').trim();
  if (!label || !slug) { showToast('Nombre y slug son obligatorios', 'warning'); return; }
  if (!/^[a-z][a-z0-9_]*$/.test(slug)) { showToast('Slug debe empezar con letra y usar solo [a-z0-9_]', 'warning'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Creando…'; }
  try {
    await apiCall('POST', '/api/accesos/rol', { slug, label, descripcion: desc || null });
    showToast(`Rol "${label}" creado`, 'success');
    closeAcAddRoleModal();
    await loadAcCatalogAndMatrix(true);
  } catch (err) {
    showToast('Error creando rol: ' + (err.message || err), 'error', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Crear rol'; }
  }
};

// =========================================================
// Commit 6 — Modal slim de editar usuario con bloqueo de lead_rep
// =========================================================
let _slimPendingFoto = null; // dataURL | '__CLEAR__' | null
let _slimPendingFotoThumb = null; // dataURL | '__CLEAR__' | null

// Compresor genérico a WebP (para anuncios, logos e imágenes de cualquier peso)
window.compressImageToWebp = function(fileOrDataUrl, opts = {}) {
  const maxWidth = opts.maxWidth || 1200;
  const maxHeight = opts.maxHeight || 1200;
  const quality = typeof opts.quality === 'number' ? opts.quality : 0.82;
  return new Promise((resolve, reject) => {
    const loadImg = (src) => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        const ratio = Math.min(1, maxWidth / w, maxHeight / h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', quality));
      };
      img.onerror = () => reject(new Error('No se pudo procesar la imagen'));
      img.src = src;
    };
    if (typeof fileOrDataUrl === 'string') {
      loadImg(fileOrDataUrl);
    } else {
      const reader = new FileReader();
      reader.onload = (e) => loadImg(e.target.result);
      reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
};

// Editor interactivo de foto de usuario: recorta y exporta 2 WebP:
// 1) Bienvenida (420x520)  2) Miniatura Dashboard (128x128)
let _upeState = null;
window.openUserPhotoEditor = function(file, onApply) {
  const modal = document.getElementById('modalUserPhotoEditor');
  const canvas = document.getElementById('upeCanvas');
  if (!modal || !canvas) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const cw = canvas.width, ch = canvas.height;
      // Caja guía bienvenida (420:520 -> ~242x300 dentro del canvas 320x360)
      const welcomeBox = { w: 242, h: 300, x: (cw - 242) / 2, y: (ch - 300) / 2 };
      // Caja guía miniatura (1:1 -> 240x240)
      const thumbBox = { w: 240, h: 240, x: (cw - 240) / 2, y: (ch - 240) / 2 };
      const minScaleW = Math.max(welcomeBox.w / iw, welcomeBox.h / ih);
      const minScaleT = Math.max(thumbBox.w / iw, thumbBox.h / ih);
      // Para la miniatura, enfocamos ligeramente arriba (rostro/pecho en foto medio cuerpo)
      const initThumbZoom = 1.25;
      _upeState = {
        img, iw, ih, mode: 'welcome', onApply,
        origBytes: file.size || 0,
        welcome: { box: welcomeBox, minScale: minScaleW, zoom: 1, dx: 0, dy: 0, outW: 420, outH: 520, q: 0.84 },
        thumb: { box: thumbBox, minScale: minScaleT, zoom: initThumbZoom, dx: 0, dy: Math.round(ih * minScaleT * initThumbZoom * 0.12), outW: 128, outH: 128, q: 0.80 },
        dragging: false, lastX: 0, lastY: 0
      };
      const origMb = file.size ? (file.size >= 1048576 ? (file.size / 1048576).toFixed(2) + ' MB' : Math.round(file.size / 1024) + ' KB') : '';
      const infoEl = document.getElementById('upeOrigInfo');
      if (infoEl) infoEl.textContent = origMb ? `Original: ${origMb} (${iw}×${ih})` : `${iw}×${ih}`;
      modal.style.display = 'flex';
      switchUpeMode('welcome');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
};

function _upeRenderCrop(cfg) {
  const out = document.createElement('canvas');
  out.width = cfg.outW;
  out.height = cfg.outH;
  const ctx = out.getContext('2d');
  const scale = cfg.minScale * cfg.zoom;
  const drawW = _upeState.iw * scale;
  const drawH = _upeState.ih * scale;
  const ratioX = cfg.outW / cfg.box.w;
  const ratioY = cfg.outH / cfg.box.h;
  const ox = (cfg.outW - drawW * ratioX) / 2 + cfg.dx * ratioX;
  const oy = (cfg.outH - drawH * ratioY) / 2 + cfg.dy * ratioY;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, cfg.outW, cfg.outH);
  ctx.drawImage(_upeState.img, ox, oy, drawW * ratioX, drawH * ratioY);
  return out.toDataURL('image/webp', cfg.q);
}

function _upeDataUrlKb(dataUrl) {
  const b64 = (dataUrl.split(',')[1] || '');
  return Math.max(1, Math.round((b64.length * 0.75) / 1024));
}

function _upeDrawCanvas() {
  if (!_upeState) return;
  const canvas = document.getElementById('upeCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const cw = canvas.width, ch = canvas.height;
  const cfg = _upeState[_upeState.mode];
  const scale = cfg.minScale * cfg.zoom;
  const drawW = _upeState.iw * scale;
  const drawH = _upeState.ih * scale;
  const maxDx = Math.max(0, (drawW - cfg.box.w) / 2);
  const maxDy = Math.max(0, (drawH - cfg.box.h) / 2);
  cfg.dx = Math.max(-maxDx, Math.min(maxDx, cfg.dx));
  cfg.dy = Math.max(-maxDy, Math.min(maxDy, cfg.dy));

  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, cw, ch);
  const imgX = (cw - drawW) / 2 + cfg.dx;
  const imgY = (ch - drawH) / 2 + cfg.dy;
  ctx.drawImage(_upeState.img, imgX, imgY, drawW, drawH);

  // Oscurecer fuera del área de recorte
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
  ctx.beginPath();
  ctx.rect(0, 0, cw, ch);
  if (_upeState.mode === 'thumb') {
    ctx.arc(cw / 2, ch / 2, cfg.box.w / 2, 0, Math.PI * 2, true);
  } else {
    ctx.rect(cfg.box.x, cfg.box.y, cfg.box.w, cfg.box.h);
  }
  ctx.fill('evenodd');
  ctx.restore();

  // Borde de guía
  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  if (_upeState.mode === 'thumb') {
    ctx.beginPath();
    ctx.arc(cw / 2, ch / 2, cfg.box.w / 2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeRect(cfg.box.x, cfg.box.y, cfg.box.w, cfg.box.h);
  }
  ctx.restore();

  // Actualizar previews WebP en vivo
  const wUrl = _upeRenderCrop(_upeState.welcome);
  const tUrl = _upeRenderCrop(_upeState.thumb);
  const pw = document.getElementById('upePreviewWelcome');
  const pt = document.getElementById('upePreviewThumb');
  if (pw) pw.src = wUrl;
  if (pt) pt.src = tUrl;
  const ws = document.getElementById('upeWelcomeSize');
  const ts = document.getElementById('upeThumbSize');
  if (ws) ws.textContent = `420×520 · ${_upeDataUrlKb(wUrl)} KB`;
  if (ts) ts.textContent = `128×128 · ${_upeDataUrlKb(tUrl)} KB`;
}

window.switchUpeMode = function(mode) {
  if (!_upeState) return;
  _upeState.mode = mode === 'thumb' ? 'thumb' : 'welcome';
  const bW = document.getElementById('upeTabWelcome');
  const bT = document.getElementById('upeTabThumb');
  if (bW) bW.className = _upeState.mode === 'welcome' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm';
  if (bT) bT.className = _upeState.mode === 'thumb' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm';
  const zr = document.getElementById('upeZoomRange');
  if (zr) zr.value = _upeState[_upeState.mode].zoom;
  _upeDrawCanvas();
};

window.setUpeZoom = function(val) {
  if (!_upeState) return;
  _upeState[_upeState.mode].zoom = Math.max(1, Math.min(3.5, parseFloat(val) || 1));
  _upeDrawCanvas();
};

window.resetUpeCurrentCrop = function() {
  if (!_upeState) return;
  const cfg = _upeState[_upeState.mode];
  cfg.zoom = 1;
  cfg.dx = 0;
  cfg.dy = 0;
  const zr = document.getElementById('upeZoomRange');
  if (zr) zr.value = 1;
  _upeDrawCanvas();
};

window.closeUserPhotoEditor = function() {
  const modal = document.getElementById('modalUserPhotoEditor');
  if (modal) modal.style.display = 'none';
  _upeState = null;
};

window.applyUserPhotoEditor = function() {
  if (!_upeState) return;
  const welcomeDataUrl = _upeRenderCrop(_upeState.welcome);
  const thumbDataUrl = _upeRenderCrop(_upeState.thumb);
  const cb = _upeState.onApply;
  closeUserPhotoEditor();
  if (typeof cb === 'function') cb({ welcomeDataUrl, thumbDataUrl });
};

(function initUpeCanvasEvents() {
  document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('upeCanvas');
    if (!canvas) return;
    const start = (x, y) => { if (!_upeState) return; _upeState.dragging = true; _upeState.lastX = x; _upeState.lastY = y; canvas.style.cursor = 'grabbing'; };
    const move = (x, y) => {
      if (!_upeState || !_upeState.dragging) return;
      const cfg = _upeState[_upeState.mode];
      cfg.dx += (x - _upeState.lastX);
      cfg.dy += (y - _upeState.lastY);
      _upeState.lastX = x;
      _upeState.lastY = y;
      _upeDrawCanvas();
    };
    const end = () => { if (_upeState) _upeState.dragging = false; canvas.style.cursor = 'grab'; };
    canvas.addEventListener('mousedown', (e) => start(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => move(e.clientX, e.clientY));
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', (e) => { if (e.touches[0]) start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    window.addEventListener('touchmove', (e) => { if (_upeState && _upeState.dragging && e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    window.addEventListener('touchend', end);
    canvas.addEventListener('wheel', (e) => {
      if (!_upeState) return;
      e.preventDefault();
      const cfg = _upeState[_upeState.mode];
      const next = Math.max(1, Math.min(3.5, cfg.zoom + (e.deltaY < 0 ? 0.1 : -0.1)));
      cfg.zoom = next;
      const zr = document.getElementById('upeZoomRange');
      if (zr) zr.value = next;
      _upeDrawCanvas();
    }, { passive: false });
  });
})();

window.openSlimEditUser = async function(id) {
  const user = (allAdvisors || []).find(a => String(a.id) === String(id));
  if (!user) { showToast('Usuario no encontrado', 'error'); return; }
  _slimPendingFoto = null;
  _slimPendingFotoThumb = null;
  const hint = document.getElementById('slimUserDuplicateHint');
  if (hint) hint.style.display = 'none';
  // Título + modo edición
  const titleEl = document.querySelector('#modalEditUserSlim .modal-header h3');
  if (titleEl) titleEl.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Editar usuario`;
  document.getElementById('slimUserId').value = user.id;
  document.getElementById('slimUserFotoUrl').value = user.foto_url || '';
  document.getElementById('slimUserName').value = user.name || user.nombre || '';
  const isAdminCaller = esAdministrador(getUser());
  const slimEmailEl = document.getElementById('slimUserEmail');
  if (slimEmailEl) {
    slimEmailEl.value = user.email || '';
    slimEmailEl.disabled = !isAdminCaller;
  }
  await populateSlimAreaOptions(user.area || '');
  document.getElementById('slimUserCargo').value = user.cargo || '';
  await populateSlimUbicacionOptions(user.ubicacion || '');
  const slimRoleEl = document.getElementById('slimUserRole');
  slimRoleEl.value = user.role === 'administrador' ? 'administrador'
    : user.role === 'team_leader' ? 'team_leader'
    : user.role === 'asesor' ? 'asesor'
    : 'asesor';
  slimRoleEl.disabled = !isAdminCaller;
  // Avatar inicial
  const av = document.getElementById('slimUserAvatar');
  const remBtn = document.getElementById('slimUserFotoRemoveBtn');
  if (user.foto_url) {
    av.innerHTML = `<img src="${escHtml(user.foto_url)}" alt="" style="width:100%; height:100%; object-fit:cover;">`;
    if (remBtn) remBtn.style.display = 'inline-flex';
  } else {
    av.innerHTML = '👤';
    if (remBtn) remBtn.style.display = 'none';
  }
  // Lead rep: cargar opciones y evaluar bloqueo según historial
  await Promise.all([
    populateSlimLeadRepOptions(user),
    evaluateSlimLeadRepLock(user)
  ]);
  onSlimRoleChange();
  document.getElementById('modalEditUserSlim').style.display = 'flex';
};

window.closeSlimEditUser = function() {
  document.getElementById('modalEditUserSlim').style.display = 'none';
  _slimPendingFoto = null;
  _slimPendingFotoThumb = null;
};

// v1.41.83: creación de usuario con el mismo modal slim (reemplaza showAddAdvisor).
window.openSlimCreateUser = async function() {
  _slimPendingFoto = null;
  _slimPendingFotoThumb = null;
  const hint = document.getElementById('slimUserDuplicateHint');
  if (hint) hint.style.display = 'none';
  const titleEl = document.querySelector('#modalEditUserSlim .modal-header h3');
  if (titleEl) titleEl.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg> Crear usuario`;
  document.getElementById('slimUserId').value = '__NEW__';
  document.getElementById('slimUserFotoUrl').value = '';
  document.getElementById('slimUserName').value = '';
  document.getElementById('slimUserEmail').value = '';
  await populateSlimAreaOptions('');
  document.getElementById('slimUserCargo').value = '';
  await populateSlimUbicacionOptions('');
  document.getElementById('slimUserRole').value = 'asesor';
  // Avatar vacío
  const av = document.getElementById('slimUserAvatar');
  if (av) av.innerHTML = '👤';
  const rm = document.getElementById('slimUserFotoRemoveBtn');
  if (rm) rm.style.display = 'none';
  // Lead rep: todas las opciones disponibles, sin bloqueo (es usuario nuevo)
  await populateSlimLeadRepOptions({ lead_rep: '' });
  const leadSel = document.getElementById('slimUserLeadRep');
  const lockMsg = document.getElementById('slimUserLeadRepLockMsg');
  if (leadSel) { leadSel.disabled = false; leadSel.style.opacity = '1'; leadSel.style.cursor = ''; }
  if (lockMsg) lockMsg.style.display = 'none';
  onSlimRoleChange();
  document.getElementById('modalEditUserSlim').style.display = 'flex';
};

window.onSlimRoleChange = function() {
  const role = document.getElementById('slimUserRole').value;
  const grp = document.getElementById('slimUserLeadRepGroup');
  if (grp) grp.style.display = (role === 'administrador' || role === 'supervisor') ? 'none' : 'block';
};

// v1.41.86: hint de usuario duplicado dentro del modal slim (igual que antes,
// pero ahora atado a slimUserName/slimUserEmail). Solo corre en modo Crear;
// en Editar no tiene sentido (siempre matchea contra el propio usuario).
window.checkSlimDuplicateHint = function() {
  const hint = document.getElementById('slimUserDuplicateHint');
  if (!hint) return;
  const idField = document.getElementById('slimUserId');
  const isCreating = idField && idField.value === '__NEW__';
  if (!isCreating) { hint.style.display = 'none'; return; }
  const nameRaw = document.getElementById('slimUserName')?.value || '';
  const emailRaw = (document.getElementById('slimUserEmail')?.value || '').trim().toLowerCase();
  const name = _normName(nameRaw);
  const users = (allAdvisors || []);
  if (!users.length || (name.length < 3 && !emailRaw)) {
    hint.style.display = 'none';
    return;
  }
  // Email exacto es el match más duro
  if (emailRaw) {
    const same = users.find(u => (u.email || '').toLowerCase() === emailRaw);
    if (same) {
      hint.innerHTML = `
        <strong style="color:var(--danger);">⚠ Ya existe un usuario con este correo</strong><br>
        <span style="color:var(--text-muted);">${escHtml(same.name || same.nombre)} — ${escHtml(same.lead_rep || 'Sin grupo')}</span><br>
        <button type="button" class="btn btn-ghost btn-xs" style="margin-top:6px; font-size:11px;" onclick="_openExistingFromSlimHint(${same.id})">Abrir al existente para editar</button>`;
      hint.style.display = 'block';
      return;
    }
  }
  // Similaridad por nombre normalizado (ignora GRUPO N, tildes)
  let best = null, bestSim = 0;
  for (const u of users) {
    const otherName = _normName(u.name || u.nombre || '');
    const sim = _similarity(name, otherName);
    if (sim > bestSim) { bestSim = sim; best = u; }
  }
  if (best && bestSim >= 0.72) {
    hint.innerHTML = `
      <strong style="color:var(--warning,#d97706);">¿Es la misma persona?</strong>
      <span style="font-size:11px; color:var(--text-muted);">(${Math.round(bestSim * 100)}% de similitud)</span><br>
      <span style="color:var(--text-muted);">Ya existe <strong>${escHtml(best.name || best.nombre)}</strong> — ${escHtml(best.email || '')} — ${escHtml(best.lead_rep || 'Sin grupo')}.</span><br>
      <span style="font-size:11px; color:var(--text-muted);">Si cambió de grupo o de rol, mejor edítalo en vez de crear uno nuevo.</span><br>
      <button type="button" class="btn btn-ghost btn-xs" style="margin-top:6px; font-size:11px;" onclick="_openExistingFromSlimHint(${best.id})">Abrir al existente para editar</button>`;
    hint.style.display = 'block';
  } else {
    hint.style.display = 'none';
  }
};

window._openExistingFromSlimHint = function(id) {
  closeSlimEditUser();
  if (typeof openSlimEditUser === 'function') openSlimEditUser(id);
};

// v1.41.85: select de Ubicación con ubicaciones existentes + "Crear nueva".
// Se alimenta de loadCruceOptions (/api/etl/options/cruce) más las ubicaciones
// que se vean en usuarios ya cargados, más una lista base de respaldo.
async function populateSlimUbicacionOptions(currentValue) {
  const sel = document.getElementById('slimUserUbicacion');
  const inp = document.getElementById('slimUserUbicacionNueva');
  if (!sel) return;
  const baseUbis = ['Cali', 'Peru', 'Venezuela', 'Salvador', 'Remoto', 'No asignada'];
  let fromApi = [];
  try {
    if (typeof loadCruceOptions === 'function') {
      const opts = await loadCruceOptions();
      if (opts && Array.isArray(opts.ubicaciones)) fromApi = opts.ubicaciones;
    }
  } catch (e) {}
  // Incluir las que estén en memoria de usuarios y la actual del usuario que se edita
  const fromUsers = (allAdvisors || []).map(u => (u.ubicacion || '').trim()).filter(Boolean);
  const all = Array.from(new Set([...baseUbis, ...fromApi, ...fromUsers, currentValue].filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'es'));
  const cur = (currentValue || '').trim();
  const opts = ['<option value="">— Seleccionar ubicación —</option>'];
  all.forEach(u => {
    opts.push(`<option value="${escHtml(u)}" ${u === cur ? 'selected' : ''}>${escHtml(u)}</option>`);
  });
  opts.push('<option value="__NEW__">➕ Crear nueva ubicación…</option>');
  sel.innerHTML = opts.join('');
  if (inp) { inp.style.display = 'none'; inp.value = ''; }
}

window.onSlimUbicacionChange = function() {
  const sel = document.getElementById('slimUserUbicacion');
  const inp = document.getElementById('slimUserUbicacionNueva');
  if (!sel || !inp) return;
  const isNew = sel.value === '__NEW__';
  inp.style.display = isNew ? 'block' : 'none';
  if (isNew) { inp.value = ''; inp.focus(); } else inp.value = '';
};

// v1.41.87: select de Área con las áreas usadas + "Crear nueva". Mismo patrón
// que populateSlimUbicacionOptions. La fuente es allAdvisors (áreas vistas en
// usuarios reales) más una lista base por si todavía hay pocas.
async function populateSlimAreaOptions(currentValue) {
  const sel = document.getElementById('slimUserArea');
  const inp = document.getElementById('slimUserAreaNueva');
  if (!sel) return;
  const baseAreas = ['Ventas', 'Marketing', 'IT', 'Soporte', 'Procesamiento (CS)', 'Administración'];
  const fromUsers = (allAdvisors || []).map(u => (u.area || '').trim()).filter(Boolean);
  const all = Array.from(new Set([...baseAreas, ...fromUsers, currentValue].filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'es'));
  const cur = (currentValue || '').trim();
  const opts = ['<option value="">— Seleccionar área —</option>'];
  all.forEach(a => {
    opts.push(`<option value="${escHtml(a)}" ${a === cur ? 'selected' : ''}>${escHtml(a)}</option>`);
  });
  opts.push('<option value="__NEW__">➕ Añadir nueva área…</option>');
  sel.innerHTML = opts.join('');
  if (inp) { inp.style.display = 'none'; inp.value = ''; }
}

window.onSlimAreaChange = function() {
  const sel = document.getElementById('slimUserArea');
  const inp = document.getElementById('slimUserAreaNueva');
  if (!sel || !inp) return;
  const isNew = sel.value === '__NEW__';
  inp.style.display = isNew ? 'block' : 'none';
  if (isNew) { inp.value = ''; inp.focus(); } else inp.value = '';
};

async function populateSlimLeadRepOptions(user) {
  const sel = document.getElementById('slimUserLeadRep');
  if (!sel) return;
  try {
    const res = await apiCall('GET', '/api/advisors/groups').catch(() => ({ groups: [] }));
    const groups = Array.isArray(res.groups) ? res.groups : [];
    const current = (user.lead_rep || '').trim();
    const opts = ['<option value="">Sin grupo</option>'];
    const seen = new Set();
    groups.forEach(g => { if (g && !seen.has(g)) { seen.add(g); opts.push(`<option value="${escHtml(g)}" ${g === current ? 'selected' : ''}>${escHtml(g)}</option>`); } });
    if (current && !seen.has(current)) opts.push(`<option value="${escHtml(current)}" selected>${escHtml(current)}</option>`);
    sel.innerHTML = opts.join('');
  } catch (e) {
    sel.innerHTML = '<option value="">Sin grupo</option>';
  }
}

async function evaluateSlimLeadRepLock(user) {
  const sel = document.getElementById('slimUserLeadRep');
  const msg = document.getElementById('slimUserLeadRepLockMsg');
  if (!sel || !msg) return;
  // Un usuario nuevo (sin lead_rep y sin historia) puede recibir lead_rep aquí.
  try {
    const r = await apiCall('GET', `/api/advisors/${user.id}/historia`).catch(() => ({ historia: [] }));
    const historia = Array.isArray(r.historia) ? r.historia : [];
    // Hay historial si hay más de 1 fila o si la fila única tiene lead_rep no vacío
    // y la lleva arrastrada más allá del seed inicial.
    const conLeadRep = historia.filter(h => h.lead_rep && String(h.lead_rep).trim() !== '').length;
    const bloqueado = conLeadRep >= 1 && !!(user.lead_rep && user.lead_rep.trim());
    if (bloqueado) {
      sel.disabled = true;
      sel.style.opacity = '0.6';
      sel.style.cursor = 'not-allowed';
      msg.innerHTML = `
        <strong>Lead Rep bloqueado desde este modal.</strong><br>
        Este usuario ya tiene un historial de Lead Rep por fechas. Si se retiró el Lead Rep o cambió de grupo, esto debe registrarse como un cambio con fecha para no perder la atribución histórica de leads/ventas.<br>
        <a href="javascript:void(0)" onclick="closeSlimEditUser(); showSection('cruceDatos'); setTimeout(()=>openEditUserCruceModal(${user.id}),300);" style="color:var(--accent); font-weight:600;">Ir a Cruce de Datos → Usuarios → Historial de Lead Rep por Fechas</a>`;
      msg.style.display = 'block';
    } else {
      sel.disabled = false;
      sel.style.opacity = '1';
      sel.style.cursor = '';
      msg.style.display = 'none';
    }
  } catch (e) {
    // En caso de fallo, dejar habilitado (fallback seguro).
    sel.disabled = false;
    msg.style.display = 'none';
  }
}

window.handleSlimUserFotoSelect = function(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  openUserPhotoEditor(f, ({ welcomeDataUrl, thumbDataUrl }) => {
    _slimPendingFoto = welcomeDataUrl;
    _slimPendingFotoThumb = thumbDataUrl;
    const av = document.getElementById('slimUserAvatar');
    if (av) av.innerHTML = `<img src="${escHtml(thumbDataUrl || welcomeDataUrl)}" alt="" style="width:100%; height:100%; object-fit:cover;">`;
    const rm = document.getElementById('slimUserFotoRemoveBtn');
    if (rm) rm.style.display = 'inline-flex';
  });
  ev.target.value = '';
};

window.removeSlimUserFoto = function() {
  _slimPendingFoto = '__CLEAR__';
  _slimPendingFotoThumb = '__CLEAR__';
  const av = document.getElementById('slimUserAvatar');
  if (av) av.innerHTML = '👤';
  const rm = document.getElementById('slimUserFotoRemoveBtn');
  if (rm) rm.style.display = 'none';
  const inp = document.getElementById('slimUserFotoInput');
  if (inp) inp.value = '';
};

window.saveSlimEditUser = async function() {
  const btn = document.getElementById('btnSaveSlimEdit');
  const id = document.getElementById('slimUserId').value;
  const isCreating = id === '__NEW__';
  const name = document.getElementById('slimUserName').value.trim();
  const email = document.getElementById('slimUserEmail').value.trim();
  if (!name || !email) { showToast('Nombre y email son obligatorios', 'warning'); return; }
  const areaSel = document.getElementById('slimUserArea');
  let area = areaSel ? areaSel.value.trim() : '';
  if (area === '__NEW__') {
    area = (document.getElementById('slimUserAreaNueva')?.value || '').trim();
  }
  const cargo = document.getElementById('slimUserCargo').value.trim();
  const ubicSel = document.getElementById('slimUserUbicacion');
  let ubicacion = ubicSel ? ubicSel.value.trim() : '';
  if (ubicacion === '__NEW__') {
    ubicacion = (document.getElementById('slimUserUbicacionNueva')?.value || '').trim();
  }
  const role = document.getElementById('slimUserRole').value;
  const leadRepSel = document.getElementById('slimUserLeadRep');
  const leadRepLocked = leadRepSel && leadRepSel.disabled;
  const lead_rep = (role === 'administrador' || role === 'supervisor') ? null
    : (leadRepLocked ? undefined : leadRepSel.value);

  const payload = {
    name, email,
    area: area || null,
    ubicacion: ubicacion || null,
    role,
    crm_access: role === 'supervisor' ? false : true
  };
  if (isCreating) {
    // POST valida crm_access vs rol; PUT acepta '__CLEAR__' para cargo.
    if (cargo) payload.cargo = cargo;
    if (lead_rep) payload.lead_rep = lead_rep;
  } else {
    payload.cargo = cargo ? cargo : '__CLEAR__';
    if (lead_rep !== undefined) payload.lead_rep = lead_rep;
  }

  // Foto — mismo flujo: subir si hay dataURL, enviar la URL. En creación con foto
  // esperamos a tener el id del nuevo usuario para subirla y luego hacer un PUT.
  let pendingFotoForNewUser = null;
  let pendingThumbForNewUser = null;
  if (_slimPendingFoto) {
    if (_slimPendingFoto === '__CLEAR__') {
      payload.foto_url = '__CLEAR__';
      payload.foto_thumb_url = '__CLEAR__';
    } else if (isCreating) {
      pendingFotoForNewUser = _slimPendingFoto;
      pendingThumbForNewUser = _slimPendingFotoThumb;
    } else {
      try {
        const up = await apiCall('POST', '/api/upload-image', {
          image: _slimPendingFoto,
          thumbImage: _slimPendingFotoThumb,
          folder: 'avatars',
          name: `user_${id}_${Date.now()}`
        });
        if (up && up.url) payload.foto_url = up.url;
        if (up && up.thumbUrl) payload.foto_thumb_url = up.thumbUrl;
      } catch (err) { showToast('Error subiendo foto: ' + err.message, 'error'); return; }
    }
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  try {
    if (isCreating) {
      const resp = await apiCall('POST', '/api/advisors', payload);
      const newId = resp && resp.user && resp.user.id;
      if (pendingFotoForNewUser && newId) {
        try {
          const up = await apiCall('POST', '/api/upload-image', {
            image: pendingFotoForNewUser,
            thumbImage: pendingThumbForNewUser,
            folder: 'avatars',
            name: `user_${newId}_${Date.now()}`
          });
          if (up && up.url) await apiCall('PUT', `/api/advisors/${newId}`, { foto_url: up.url, foto_thumb_url: up.thumbUrl || null });
        } catch (e) { /* no fatal */ }
      }
      const tempPwd = resp && resp.tempPassword;
      showToast(tempPwd ? `Usuario creado. Contraseña temporal: ${tempPwd}` : 'Usuario creado', 'success', 7000);
      if (tempPwd) alert(`Contraseña temporal para ${name}:\n\n${tempPwd}\n\nCópiala y envíala al usuario (el correo de bienvenida automático está desactivado).`);
    } else {
      await apiCall('PUT', `/api/advisors/${id}`, payload);
      showToast('Usuario actualizado', 'success');
    }
    closeSlimEditUser();
    await loadTeam();
    if (typeof loadConfigUsuarios === 'function') loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Guardar'; }
  }
};

// =========================================================
// Commit 7 — Sub-config por permiso (Leads Meta: cuentas/campañas)
// =========================================================
window._acSubctx = null; // { menuSlug, subKind, menuLabel, scope: 'rol'|'usuario', target, tab, data: { cuentas, campanas }, selected: { cuentas, campanas } }

window.openAcSubconfig = async function(menuSlug, subKind, menuLabel, forcedScope = null, forcedTarget = null) {
  // Preferencia: si hay usuario seleccionado → scope usuario (override personal).
  // Si no → scope rol, con selector arriba para elegir cuál. forcedScope/Target
  // lo usa la UI al cambiar de rol dentro del modal.
  const sel = [...(window._acSelected || [])];
  const userScope = sel.length === 1 ? sel[0] : null;
  let scope = forcedScope || (userScope ? 'usuario' : 'rol');
  let target = forcedTarget || (userScope || 'administrador');

  window._acSubctx = {
    menuSlug, subKind, menuLabel,
    scope, target,
    tab: 'cuentas',
    data: { cuentas: [], campanas: [] },
    selected: { cuentas: null, campanas: null }
  };

  const titleEl = document.getElementById('acSubconfigTitle');
  if (titleEl) titleEl.textContent = `${menuLabel} · cuentas y campañas permitidas`;
  const scopeEl = document.getElementById('acSubconfigScope');
  if (scopeEl) {
    if (scope === 'usuario') {
      const uName = (allAdvisors.find(a => a.id === target) || {}).name || 'usuario';
      // Consultar si el usuario es team_leader → avisar que la regla se hereda.
      let tlInfo = null;
      try { tlInfo = await apiCall('GET', `/api/accesos/team-leader-info/${target}`); } catch (e) {}
      const inheritance = (tlInfo && tlInfo.is_team_leader && tlInfo.asesores > 0)
        ? `<div style="margin-top:8px; padding:8px 10px; background:var(--bg-card-alt); border:1px solid var(--warning,#d97706); border-radius:6px; font-size:11.5px; color:var(--text-primary); line-height:1.4;">
            <strong>Herencia activa:</strong> esta configuración se aplicará también a los <strong>${tlInfo.asesores} asesores</strong> del grupo <strong>«${escHtml(tlInfo.lead_rep)}»</strong> (a menos que cada asesor tenga su propio override).
           </div>`
        : '';
      scopeEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <span style="font-size:11px; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.06em; font-weight:700;">Aplicando a:</span>
          <span style="padding:3px 10px; background:var(--accent); color:white; border-radius:999px; font-size:12px; font-weight:600;">👤 ${escHtml(uName)}</span>
          <span style="font-size:11px; color:var(--text-muted);">(override personal — no afecta la plantilla del rol)</span>
        </div>${inheritance}`;
    } else {
      const roles = (window._acCatalog && window._acCatalog.roles) || [];
      const opts = roles.map(r => `<option value="${escHtml(r.slug)}" ${r.slug === target ? 'selected' : ''}>${escHtml(r.label)}</option>`).join('');
      scopeEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <span style="font-size:11px; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.06em; font-weight:700;">Aplicando a la plantilla del rol:</span>
          <select onchange="switchAcSubconfigRole(this.value)" style="padding:4px 10px; font-size:12px; border:1px solid var(--accent); border-radius:6px; background:var(--bg-card); color:var(--text-primary); font-weight:600;">
            ${opts}
          </select>
          <span style="font-size:11px; color:var(--text-muted);">(afecta a TODOS los usuarios con ese rol)</span>
        </div>`;
    }
  }

  // Cargar opciones y selección actual
  try {
    const [accRes, campRes, subRes] = await Promise.all([
      apiCall('GET', '/api/etl/accounts').catch(() => ({ accounts: [] })),
      apiCall('GET', '/api/etl/campaigns').catch(() => ({ campaigns: [] })),
      apiCall('GET', userScope
        ? `/api/accesos/subconfig/usuario/${userScope}/${menuSlug}`
        : `/api/accesos/subconfig/rol/${scopeRol}/${menuSlug}`)
    ]);
    const cuentas = (accRes.accounts || []).map(a => a.nombre || a.name || a).filter(Boolean);
    const campanas = (campRes.campaigns || []).map(c => c.campana || c.nombre || c.name || c).filter(Boolean);
    window._acSubctx.data = { cuentas: [...new Set(cuentas)].sort(), campanas: [...new Set(campanas)].sort() };
    const cfg = subRes && subRes.subconfig;
    window._acSubctx.selected = {
      cuentas: cfg && Array.isArray(cfg.cuentas) ? new Set(cfg.cuentas) : null, // null = todas
      campanas: cfg && Array.isArray(cfg.campanas) ? new Set(cfg.campanas) : null
    };
    const cCount = document.getElementById('acSubCuentasCount');
    const kCount = document.getElementById('acSubCampanasCount');
    if (cCount) cCount.textContent = window._acSubctx.data.cuentas.length;
    if (kCount) kCount.textContent = window._acSubctx.data.campanas.length;
  } catch (err) {
    showToast('Error cargando sub-config: ' + (err.message || err), 'error');
    return;
  }
  renderAcSubList();
  document.getElementById('modalAcSubconfig').style.display = 'flex';
};

window.closeAcSubconfig = function() {
  const m = document.getElementById('modalAcSubconfig');
  if (m) m.style.display = 'none';
  window._acSubctx = null;
};

// Permitir cambiar el rol al que se está aplicando la sub-config sin cerrar el modal.
window.switchAcSubconfigRole = function(newRoleSlug) {
  if (!window._acSubctx) return;
  const { menuSlug, subKind, menuLabel } = window._acSubctx;
  // Re-abrir con el rol nuevo (reaprovecha toda la lógica de carga)
  openAcSubconfig(menuSlug, subKind, menuLabel, 'rol', newRoleSlug);
};

window.switchAcSubconfigTab = function(tab) {
  if (!window._acSubctx) return;
  window._acSubctx.tab = tab;
  document.getElementById('btnAcSubTabCuentas').classList.toggle('active', tab === 'cuentas');
  document.getElementById('btnAcSubTabCampanas').classList.toggle('active', tab === 'campanas');
  const s = document.getElementById('acSubSearch');
  if (s) s.value = '';
  renderAcSubList();
};

window.renderAcSubList = function() {
  const ctx = window._acSubctx;
  const container = document.getElementById('acSubconfigList');
  if (!ctx || !container) return;
  const items = ctx.data[ctx.tab] || [];
  const selectedSet = ctx.selected[ctx.tab]; // null = todas permitidas
  const q = (document.getElementById('acSubSearch')?.value || '').trim();
  const qNorm = _normName(q);
  // Filtro fuzzy: substring normalizado + similitud Dice ≥ 0.6
  const filtered = q
    ? items.filter(it => {
        const n = _normName(it);
        return it.toLowerCase().includes(q.toLowerCase())
          || n.includes(qNorm)
          || _similarity(n, qNorm) >= 0.6;
      })
    : items;
  const isAll = selectedSet === null;
  const headerBanner = isAll
    ? `<div style="padding:10px 12px; background:var(--bg-card-alt); border:1px solid var(--accent); border-radius:6px; margin:4px; font-size:11.5px; color:var(--accent); font-weight:600;">⚡ Modo "todas permitidas" — las nuevas ${ctx.tab} también se añaden automáticamente. Desmarca algo para pasar a lista explícita.</div>`
    : '';
  container.innerHTML = headerBanner + filtered.slice(0, 200).map(it => {
    const checked = isAll || (selectedSet && selectedSet.has(it));
    return `
      <label style="display:flex; align-items:center; gap:8px; padding:5px 10px; border-bottom:1px solid var(--border); font-size:12px; cursor:pointer;">
        <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleAcSubItem('${escHtml(it).replace(/'/g, "\\'")}', this.checked)">
        <span>${escHtml(it)}</span>
      </label>`;
  }).join('') + (filtered.length > 200 ? `<div style="padding:8px; text-align:center; font-size:11px; color:var(--text-muted);">Mostrando 200 de ${filtered.length} · refina la búsqueda para ver más</div>` : '');
};

window.toggleAcSubItem = function(item, checked) {
  const ctx = window._acSubctx;
  if (!ctx) return;
  // Pasar de "todas" a lista explícita: materializar el set actual menos el clic
  if (ctx.selected[ctx.tab] === null) {
    ctx.selected[ctx.tab] = new Set(ctx.data[ctx.tab]);
  }
  if (checked) ctx.selected[ctx.tab].add(item);
  else ctx.selected[ctx.tab].delete(item);
  renderAcSubList();
};

window.acSubSelectAll = function() {
  const ctx = window._acSubctx;
  if (!ctx) return;
  ctx.selected[ctx.tab] = new Set(ctx.data[ctx.tab]);
  renderAcSubList();
};

window.acSubDeselectAll = function() {
  const ctx = window._acSubctx;
  if (!ctx) return;
  ctx.selected[ctx.tab] = new Set();
  renderAcSubList();
};

window.acSubClear = function() {
  // Volver a "todas permitidas (incl. nuevas)"
  const ctx = window._acSubctx;
  if (!ctx) return;
  ctx.selected[ctx.tab] = null;
  renderAcSubList();
};

window.acSubApply = function() {
  // "Aplicar" = guardar sin cerrar, y permitir seguir editando
  saveAcSubconfig(true);
};

window.saveAcSubconfig = async function(keepOpen = false) {
  const ctx = window._acSubctx;
  if (!ctx) return;
  const btn = document.getElementById('btnAcSubconfigSave');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  try {
    // Convertir Sets → arrays; null si "todas"
    const payload = {
      subconfig: (ctx.selected.cuentas === null && ctx.selected.campanas === null)
        ? null
        : {
            cuentas: ctx.selected.cuentas ? [...ctx.selected.cuentas] : null,
            campanas: ctx.selected.campanas ? [...ctx.selected.campanas] : null
          }
    };
    const url = ctx.scope === 'usuario'
      ? `/api/accesos/subconfig/usuario/${ctx.target}/${ctx.menuSlug}`
      : `/api/accesos/subconfig/rol/${ctx.target}/${ctx.menuSlug}`;
    await apiCall('PUT', url, payload);
    showToast('Sub-config guardada', 'success');
    if (!keepOpen) closeAcSubconfig();
  } catch (err) {
    showToast('Error: ' + (err.message || err), 'error', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Guardar'; }
  }
};

window.deleteAcRole = async function(slug, label) {
  if (!confirm(`¿Eliminar el rol "${label}"?\n\nLos usuarios que lo tenían quedarán sin plantilla hasta que les asignes otro. Los overrides individuales se conservan.`)) return;
  try {
    await apiCall('DELETE', `/api/accesos/rol/${slug}`);
    showToast(`Rol "${label}" eliminado`, 'success');
    await loadAcCatalogAndMatrix(true);
  } catch (err) {
    showToast('Error: ' + (err.message || err), 'error', 6000);
  }
};

function renderAcUserPicker() {
  const list = document.getElementById('acUserPickerList');
  if (!list) return;
  const q = (document.getElementById('acUserSearch')?.value || '').trim().toLowerCase();
  const qNorm = _normName(q);
  const source = (typeof allAdvisors !== 'undefined' && Array.isArray(allAdvisors)) ? allAdvisors : [];
  if (!source.length) {
    list.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:12px;">Cargando usuarios…</div>';
    return;
  }
  // Scoring: 100 exacto > 80 starts with > 60 contains > 40 contains normalizado
  // > 20 similitud Dice ≥ 0.6 > 0 descarte. Al final orden por score desc + nombre.
  const scoreOf = (u) => {
    if (!q) return 10;
    const name = (u.name || u.nombre || '').toLowerCase();
    const email = (u.email || '').toLowerCase();
    const lrep = (u.lead_rep || '').toLowerCase();
    const nameNorm = _normName(name);
    if (name === q || email === q) return 100;
    if (name.startsWith(q) || email.startsWith(q)) return 80;
    if (name.includes(q) || email.includes(q) || lrep.includes(q)) return 60;
    if (nameNorm.includes(qNorm)) return 40;
    const sim = _similarity(nameNorm, qNorm);
    if (sim >= 0.6) return 20 + Math.round(sim * 10);
    return 0;
  };
  const scored = source
    .filter(u => !u.archived)
    .map(u => ({ u, score: scoreOf(u) }))
    .filter(x => q ? x.score > 0 : true)
    .sort((a, b) => b.score - a.score || (a.u.name || a.u.nombre || '').localeCompare(b.u.name || b.u.nombre || '', 'es'));
  const filtered = scored.map(x => x.u);

  if (!filtered.length) {
    list.innerHTML = `<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:12px;">${q ? 'Sin coincidencias para «' + escHtml(q) + '».' : 'No hay usuarios cargados.'}</div>`;
    updateAcUserSelectionUI();
    return;
  }

  list.innerHTML = filtered.slice(0, 50).map(u => {
    const checked = window._acSelected.has(u.id) ? 'checked' : '';
    const role = u.role === 'administrador' ? 'Administrador'
      : u.role === 'team_leader' ? 'Team Leader'
      : u.role === 'asesor' ? 'Asesor' : (u.role || '—');
    return `
      <label style="display:flex; align-items:center; gap:8px; padding:4px 6px; border-radius:4px; cursor:pointer; font-size:12px; border-bottom:1px solid var(--border);">
        <input type="radio" name="acUserPick" class="ac-user-chk" data-id="${u.id}" ${checked} onchange="selectAcUser(${u.id})">
        <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          <strong style="color:var(--text-primary);">${escHtml(u.name || u.nombre || `Usuario #${u.id}`)}</strong>
          <span style="color:var(--text-muted); margin-left:6px;">${escHtml(u.email || '')}</span>
        </span>
        <span style="font-size:10.5px; color:var(--accent); background:var(--bg-secondary); border:1px solid var(--border); border-radius:4px; padding:1px 6px; white-space:nowrap;">${escHtml(role)}</span>
      </label>`;
  }).join('') + (filtered.length > 50 ? `<div style="text-align:center; padding:6px; font-size:11px; color:var(--text-muted);">Mostrando 50 de ${filtered.length} · refina la búsqueda para ver más</div>` : '');
  updateAcUserSelectionUI();
}

window.filterAcUserPicker = function() { renderAcUserPicker(); };

// v1.41.82: selección ÚNICA (antes era multi). Un radio reemplaza al conjunto.
window.selectAcUser = function(id) {
  if (!window._acSelected) window._acSelected = new Set();
  window._acSelected.clear();
  window._acSelected.add(id);
  updateAcUserSelectionUI();
  // Cerrar el dropdown tras seleccionar
  const dd = document.getElementById('acUserPickerDropdown');
  if (dd) dd.style.display = 'none';
};

// Mantenemos toggleAcUser como compat por si queda algún onchange viejo en caché.
window.toggleAcUser = function(id, checked) {
  if (checked) selectAcUser(id);
  else {
    window._acSelected.delete(id);
    updateAcUserSelectionUI();
  }
};

function updateAcUserSelectionUI() {
  const card = document.getElementById('acUserCard');
  const summary = document.getElementById('acUserSummary');
  const count = document.getElementById('acUserSummaryCount');
  const n = window._acSelected.size;
  if (count) count.textContent = n;
  const only = n === 1 ? [...window._acSelected][0] : null;
  if (only != null && card) {
    const u = (allAdvisors || []).find(x => x.id === only);
    if (u) {
      const name = u.name || u.nombre || `Usuario #${u.id}`;
      const initial = (name.charAt(0) || '?').toUpperCase();
      const avatar = document.getElementById('acUserCardAvatar');
      if (avatar) avatar.innerHTML = (u.foto_thumb_url || u.foto_url)
        ? `<img src="${escHtml(u.foto_thumb_url || u.foto_url)}" alt="" style="width:100%; height:100%; object-fit:cover;" onerror="this.parentElement.textContent='${escHtml(initial)}'">`
        : escHtml(initial);
      const nameEl = document.getElementById('acUserCardName');
      if (nameEl) nameEl.textContent = name;
      const cargoEl = document.getElementById('acUserCardCargo');
      if (cargoEl) cargoEl.textContent = u.area || u.lead_rep || 'Sin cargo';
      const rolEl = document.getElementById('acUserCardRolChip');
      if (rolEl) {
        const baseLabel = u.role === 'administrador' ? 'Administrador'
          : u.role === 'team_leader' ? 'Team Leader'
          : u.role === 'asesor' ? 'Asesor' : (u.role || 'Sin rol');
        // Si el usuario tiene overrides, mostrar "Personalizado" en vez de la plantilla.
        const isCustom = !!(window._acUserPerms && window._acUserPerms.personalizado);
        rolEl.textContent = isCustom ? `${baseLabel} · Personalizado` : baseLabel;
        rolEl.style.borderColor = isCustom ? 'var(--warning, #d97706)' : 'var(--accent)';
        rolEl.style.color = isCustom ? 'var(--warning, #d97706)' : 'var(--accent)';
      }
      // Chip ACTIVO / INACTIVO
      const statusEl = document.getElementById('acUserCardStatusChip');
      if (statusEl) {
        const isActive = !!(u.active || u.activo);
        statusEl.textContent = isActive ? 'ACTIVO' : 'INACTIVO';
        statusEl.style.border = `1.5px solid ${isActive ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)'}`;
        statusEl.style.color = isActive ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)';
        statusEl.style.background = 'transparent';
      }
      card.style.display = 'flex';
    }
  } else if (card) {
    card.style.display = 'none';
  }
  if (summary) summary.style.display = n > 1 ? 'block' : 'none';
  // Si la matriz ya está cargada, re-render para reflejar la nueva selección
  // (muestra/oculta columna "Efectivo (usuario)" según haya o no 1 seleccionado).
  if (window._acCatalog && typeof renderAcMatrix === 'function') renderAcMatrix();
}

// Cache de grupos (lead_rep) traídos del servidor
let leadRepGroups = [];

async function loadLeadRepGroups() {
  try {
    const data = await apiCall('GET', '/api/advisors/groups');
    leadRepGroups = (data && data.groups) ? data.groups : [];
  } catch (err) {
    leadRepGroups = [];
  }
  renderLeadRepOptions();
}

function renderLeadRepOptions() {
  const role = document.getElementById('advRole')?.value || 'asesor';
  const addSel = document.getElementById('newAdvisorLeadRep');
  if (addSel) {
    const prev = addSel.value;
    const placeholder = role === 'team_leader'
      ? 'Selecciona el grupo que liderará'
      : 'Selecciona el grupo al que pertenece';
    let html = `<option value="">${placeholder}</option>`;
    html += leadRepGroups.map(g => `<option value="${g}">${g}</option>`).join('');
    // Solo un Team Leader puede inaugurar un grupo nuevo
    if (role === 'team_leader') {
      html += '<option value="__NEW__">+ Crear grupo nuevo…</option>';
    }
    addSel.innerHTML = html;
    if (prev && (leadRepGroups.includes(prev) || prev === '__NEW__')) addSel.value = prev;
  }

  const editSel = document.getElementById('editAdvisorLeadRep');
  if (editSel) {
    const prev = editSel.value;
    editSel.innerHTML = '<option value="">Sin asignar</option>' +
      leadRepGroups.map(g => `<option value="${g}">${g}</option>`).join('');
    if (prev) editSel.value = prev;
  }
}

window.populateMktPermissionsModal = async function(prefix, userObj) {
  const defaultSecs = ['marketing', 'teamSales', 'metas', 'fastgem', 'fastgemLeads', 'leadsMeta', 'ringCentral', 'email'];
  const userSecs = (userObj && Array.isArray(userObj.mkt_dashboard_secciones) && userObj.mkt_dashboard_secciones.length > 0)
    ? userObj.mkt_dashboard_secciones
    : defaultSecs;

  document.querySelectorAll(`.${prefix}-mkt-sec-chk`).forEach(chk => {
    chk.checked = userSecs.includes(chk.value);
  });

  const userFiltros = (userObj && userObj.mkt_dashboard_filtros) || {};
  const selectedCuentas = Array.isArray(userFiltros.cuentas) ? userFiltros.cuentas : [];
  const selectedLeadReps = Array.isArray(userFiltros.lead_reps) ? userFiltros.lead_reps : [];

  const cuentasContainer = document.getElementById(`${prefix}MktFiltroCuentasList`);
  const leadRepsContainer = document.getElementById(`${prefix}MktFiltroLeadRepsList`);

  let cuentasList = [];
  try {
    const opts = await loadCruceOptions();
    cuentasList = (opts.cuentas || []).slice();
    if (!cuentasList.length && window._cruceAccountsCache && window._cruceAccountsCache.length) {
      cuentasList = window._cruceAccountsCache.map(a => a.nombre).filter(Boolean);
    }
  } catch (_) {}
  if (!cuentasList.length) cuentasList = ['Allitech', 'Dish'];

  if (cuentasContainer) {
    cuentasContainer.innerHTML = cuentasList.map(c => `
      <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
        <input type="checkbox" class="${prefix}-mkt-filtro-cuenta-chk" value="${escHtml(c)}" ${selectedCuentas.includes(c) ? 'checked' : ''}>
        ${escHtml(c)}
      </label>
    `).join('') || '<span style="font-size:11px;color:var(--text-muted);">No hay cuentas registradas</span>';
  }

  let leadRepsList = [];
  try {
    const groupsRes = await apiCall('GET', '/api/advisors/groups/all').catch(() => []);
    leadRepsList = Array.isArray(groupsRes) ? groupsRes.map(g => g.name || g.lead_rep || g).filter(Boolean) : [];
    if (!leadRepsList.length && window.allAdvisors) {
      leadRepsList = [...new Set(window.allAdvisors.map(a => (a.lead_rep || '').trim()).filter(Boolean))].sort();
    }
  } catch (_) {}

  if (leadRepsContainer) {
    leadRepsContainer.innerHTML = leadRepsList.map(lr => `
      <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
        <input type="checkbox" class="${prefix}-mkt-filtro-leadrep-chk" value="${escHtml(lr)}" ${selectedLeadReps.includes(lr) ? 'checked' : ''}>
        ${escHtml(lr)}
      </label>
    `).join('') || '<span style="font-size:11px;color:var(--text-muted);">No hay grupos registrados</span>';
  }
};

window.toggleAllDashboardSections = function(prefix, selectAll) {
  document.querySelectorAll(`.${prefix}-mkt-sec-chk`).forEach(chk => {
    chk.checked = !!selectAll;
  });
};

async function showAddAdvisor() {
  // v1.41.84: Redirigir al modal slim nuevo. Si algún código viejo o atajo del
  // navegador (cache/bookmark) invoca showAddAdvisor, termina mostrando el modal
  // minimalista correcto y evita volver al editor con "Módulos y Permisos".
  if (typeof openSlimCreateUser === 'function') return openSlimCreateUser();
  // Fallback al modal viejo si openSlimCreateUser aún no está cargado (edge case).
  document.getElementById('newAdvisorName').value = '';
  document.getElementById('newAdvisorEmail').value = '';
  document.getElementById('advRole').value = 'asesor';
  const newGroupInput = document.getElementById('newGroupName');
  if (newGroupInput) newGroupInput.value = '';
  const hint = document.getElementById('newAdvisorDuplicateHint');
  if (hint) hint.style.display = 'none';
  toggleLeadRepField();
  document.getElementById('addAdvisorModal').style.display = 'flex';
  await Promise.all([loadLeadRepGroups(), loadMetaLeadOptions()]);
  const selVal = document.getElementById('newAdvisorLeadRep')?.value || '';
  renderMetaAssignmentControls('add', [], [], selVal === '__NEW__' ? '' : selVal);
  populateMktPermissionsModal('add', null);
  // Si aún no se ha cargado la caché de usuarios, cargarla silenciosamente
  // para poder comparar nombres similares al crear uno nuevo.
  if (!window._cruceUsersCache || !window._cruceUsersCache.length) {
    try {
      const res = await apiCall('GET', '/api/advisors');
      window._cruceUsersCache = res.advisors || res || [];
    } catch (e) {}
  }
}

// Detector de usuarios duplicados: compara el nombre y email del modal "crear"
// contra la caché existente usando Dice coefficient (bigramas) sobre el nombre
// normalizado, y match exacto sobre el email. Si hay candidato fuerte muestra
// un aviso con un botón "Editar al existente" para evitar crear duplicados.
function _normName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s*\([^)]*\)\s*$/g, '') // quita "(GRUPO N)" u otros paréntesis finales
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Para matchear aliases de CSV ("3436 Maria Gonzalez", "MARIA GONZALEZ (S3)"),
// quita el prefijo numérico de extensión y cualquier paréntesis final, además
// de la normalización base. Así "3436 Maria Gonzalez" y "maria gonzales" quedan
// comparables por similitud.
function _normAliasName(s) {
  return _normName(String(s || '').replace(/^\s*\d{2,6}\s+/, ''));
}

function _bigrams(s) {
  const out = new Set();
  const t = ' ' + s + ' ';
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

function _similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = _bigrams(a), B = _bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach(bg => { if (B.has(bg)) inter++; });
  return (2 * inter) / (A.size + B.size);
}

window.checkDuplicateUserHint = function() {
  const hint = document.getElementById('newAdvisorDuplicateHint');
  if (!hint) return;
  const nameRaw = document.getElementById('newAdvisorName')?.value || '';
  const emailRaw = (document.getElementById('newAdvisorEmail')?.value || '').trim().toLowerCase();
  const name = _normName(nameRaw);
  const users = window._cruceUsersCache || [];
  if (!users.length || (name.length < 3 && !emailRaw)) {
    hint.style.display = 'none';
    return;
  }

  // Email exacto es el match más duro
  if (emailRaw) {
    const same = users.find(u => (u.email || '').toLowerCase() === emailRaw);
    if (same) {
      hint.innerHTML = `
        <strong style="color:var(--danger);">⚠ Ya existe un usuario con este correo</strong><br>
        <span style="color:var(--text-muted);">${escHtml(same.name || same.nombre)} — ${escHtml(same.lead_rep || 'Sin grupo')}</span><br>
        <button type="button" class="btn btn-ghost btn-xs" style="margin-top:6px; font-size:11px;" onclick="_openExistingFromHint(${same.id})">Abrir al existente para editar</button>`;
      hint.style.display = 'block';
      return;
    }
  }

  // Similaridad por nombre normalizado (ignora GRUPO N)
  let best = null;
  let bestSim = 0;
  for (const u of users) {
    const otherName = _normName(u.name || u.nombre || '');
    const sim = _similarity(name, otherName);
    if (sim > bestSim) { bestSim = sim; best = u; }
  }
  if (best && bestSim >= 0.72) {
    hint.innerHTML = `
      <strong style="color:var(--warning,#d97706);">¿Es la misma persona?</strong>
      <span style="font-size:11px; color:var(--text-muted);">(${Math.round(bestSim * 100)}% de similitud)</span><br>
      <span style="color:var(--text-muted);">Ya existe <strong>${escHtml(best.name || best.nombre)}</strong> — ${escHtml(best.email || '')} — ${escHtml(best.lead_rep || 'Sin grupo')}.</span><br>
      <span style="font-size:11px; color:var(--text-muted);">Si cambió de grupo o de rol, mejor edítalo en vez de crear uno nuevo.</span><br>
      <button type="button" class="btn btn-ghost btn-xs" style="margin-top:6px; font-size:11px;" onclick="_openExistingFromHint(${best.id})">Abrir al existente para editar</button>`;
    hint.style.display = 'block';
  } else {
    hint.style.display = 'none';
  }
};

window._openExistingFromHint = function(id) {
  // Cierra el modal de crear y abre el modal de editar de Cruce de Datos.
  try { closeModal('addAdvisorModal'); } catch (e) {}
  if (typeof openEditUserCruceModal === 'function') openEditUserCruceModal(id);
};

function toggleLeadRepField() {
  const role = document.getElementById('advRole').value;
  const group = document.getElementById('leadRepGroup');
  const label = document.getElementById('leadRepLabel');
  const hint = document.getElementById('leadRepHint');

  // El administrador no pertenece a ningún grupo; asesor y team leader sí.
  if (group) group.style.display = role === 'administrador' ? 'none' : 'block';

  if (label && hint) {
    if (role === 'team_leader') {
      label.textContent = 'Grupo que liderará';
      hint.textContent = 'El Team Leader verá únicamente los asesores de este grupo.';
    } else {
      label.textContent = 'Grupo al que pertenece';
      hint.textContent = 'Determina la cola de leads que recibirá el asesor.';
    }
  }

  renderLeadRepOptions();
  onLeadRepChange();
}

function onLeadRepChange() {
  const sel = document.getElementById('newAdvisorLeadRep');
  const wrap = document.getElementById('newGroupWrap');
  if (!sel || !wrap) return;
  wrap.style.display = sel.value === '__NEW__' ? 'block' : 'none';
  const groupName = sel.value === '__NEW__'
    ? (document.getElementById('newGroupName')?.value || '').trim()
    : sel.value;
  updateGroupRuleNotice('add', groupName);
}

async function createAdvisor() {
  const name = document.getElementById('newAdvisorName').value.trim();
  const email = document.getElementById('newAdvisorEmail').value.trim();
  
  const crm_access = document.getElementById('addAdvisorCrmAccess').checked;
  const role = crm_access ? document.getElementById('advRole').value : null;

  let lead_rep = '';
  if (crm_access && role !== 'administrador') {
    const selected = document.getElementById('newAdvisorLeadRep').value;
    lead_rep = selected === '__NEW__'
      ? document.getElementById('newGroupName').value.trim()
      : selected;
  }
  
  const marketing_access = document.getElementById('addAdvisorMarketingAccess').checked;
  const marketing_role = marketing_access ? 'usuario' : null;

  if (!name || !email) { showToast('Completa Nombre y Email', 'warning'); return; }
  
  if (!crm_access && !marketing_access) {
    showToast('Debes seleccionar al menos un módulo (CRM o Marketing)', 'warning');
    return;
  }

  if (crm_access && role !== 'administrador' && !lead_rep) {
    showToast(role === 'team_leader'
      ? 'Indica el grupo que liderará este Team Leader'
      : 'Selecciona el grupo al que pertenece el asesor', 'warning');
    return;
  }

  
  const permisos = {
    analisis: document.getElementById('addPermisoAnalisis').checked,
    todos: document.getElementById('addPermisoTodos').checked,
    usuarios: document.getElementById('addPermisoUsuarios').checked,
    vistaAsesor: document.getElementById('addPermisoVistaAsesor').checked,
    formEnviar: document.getElementById('addPermisoEnviarForm').checked,
    formEditar: document.getElementById('addPermisoEditarForm').checked,
    cargaLeads: document.getElementById('addPermisoCargaLeads').checked
  };
  const integraciones = {
    hasFastgem: document.getElementById('addHasFastgem').checked,
    fastgemUser: document.getElementById('addFastgemUser').value.trim(),
    hasRingcentral: document.getElementById('addHasRingcentral').checked,
    ringcentralUser: document.getElementById('addRingcentralUser').value.trim()
  };

  try {
    const prioridad_cola = (document.getElementById('newAdvisorPrioridadCola')?.value) || 'Prioridad 1';
    const metaSel = getMetaAssignmentValues('add');

    const mktSec = Array.from(document.querySelectorAll('.add-mkt-sec-chk:checked')).map(el => el.value);
    const mktFiltroCuentas = Array.from(document.querySelectorAll('.add-mkt-filtro-cuenta-chk:checked')).map(el => el.value);
    const mktFiltroLeadReps = Array.from(document.querySelectorAll('.add-mkt-filtro-leadrep-chk:checked')).map(el => el.value);
    const mkt_dashboard_secciones = mktSec.length ? mktSec : ['marketing', 'teamSales', 'metas', 'fastgem', 'fastgemLeads', 'leadsMeta', 'ringCentral', 'email'];
    const mkt_dashboard_filtros = {
      cuentas: mktFiltroCuentas,
      lead_reps: mktFiltroLeadReps
    };

    const resp = await apiCall('POST', '/api/advisors', {
      name, email, role, lead_rep, crm_access, marketing_role, permisos, integraciones, prioridad_cola,
      cuentas_asignadas: metaSel.cuentas,
      campanas_asignadas: metaSel.campanas,
      mkt_dashboard_secciones,
      mkt_dashboard_filtros
    });

    showToast(`Usuario agregado. Contraseña temporal: ${resp.tempPassword || 'Enviada por email'}`, 'success');
    if (resp.tempPassword) {
      alert(`La contraseña temporal para ${name} es:\n\n${resp.tempPassword}\n\nPor favor cópiala y envíasela al usuario. (También fue enviada por webhook si está configurado).`);
    }
    closeModal('addAdvisorModal');
    loadTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

async function editAdvisor(id) {
  const adv = allAdvisors.find(a => String(a.id) === String(id));
  if (!adv) return;
  
  document.getElementById('editAdvisorId').value = adv.id;
  document.getElementById('editAdvisorName').value = adv.name || '';
  document.getElementById('editAdvisorEmail').value = adv.email || '';
  document.getElementById('editAdvisorArea').value = adv.area || '';
  document.getElementById('editAdvisorUbicacion').value = adv.ubicacion || '';
  
  if (adv.role) {
    document.getElementById('editAdvisorCrmAccess').checked = true;
    document.getElementById('editAdvisorCrmFields').style.display = 'block';
    document.getElementById('editAdvisorRole').value = adv.role;
  } else {
    document.getElementById('editAdvisorCrmAccess').checked = false;
    document.getElementById('editAdvisorCrmFields').style.display = 'none';
    document.getElementById('editAdvisorRole').value = 'asesor';
  }

  if (adv.marketing_role) {
    document.getElementById('editAdvisorMarketingAccess').checked = true;
  } else {
    document.getElementById('editAdvisorMarketingAccess').checked = false;
  }
  
  document.getElementById('editAdvisorModal').style.display = 'flex';

  await Promise.all([loadLeadRepGroups(), loadMetaLeadOptions()]);
  const sel = document.getElementById('editAdvisorLeadRep');
  if (adv.lead_rep && !leadRepGroups.includes(adv.lead_rep)) {
    sel.insertAdjacentHTML('beforeend', `<option value="${escHtml(adv.lead_rep)}">${escHtml(adv.lead_rep)}</option>`);
  }
  sel.value = adv.lead_rep || '';
  sel.onchange = () => updateGroupRuleNotice('edit', sel.value);

  const prioridadSel = document.getElementById('editAdvisorPrioridadCola');
  if (prioridadSel) prioridadSel.value = adv.prioridad_cola === 'Prioridad 2' ? 'Prioridad 2' : 'Prioridad 1';

  if (document.getElementById('editPermisoAnalisis')) {
    document.getElementById('editPermisoAnalisis').checked = !!adv.permiso_analisis_leads;
    document.getElementById('editPermisoTodos').checked = !!adv.permiso_todos_los_leads;
    document.getElementById('editPermisoUsuarios').checked = !!adv.permiso_usuarios;
    document.getElementById('editPermisoVistaAsesor').checked = !!adv.permiso_vista_asesor;
    document.getElementById('editPermisoEnviarForm').checked = !!adv.permiso_form_enviar;
    document.getElementById('editPermisoEditarForm').checked = !!adv.permiso_form_editar;
    document.getElementById('editPermisoCargaLeads').checked = !!adv.permiso_carga_leads;
  }
  if (document.getElementById('editHasFastgem')) {
    document.getElementById('editHasFastgem').checked = !!adv.has_fastgem;
    document.getElementById('editFastgemUser').value = adv.fastgem_user || '';
    document.getElementById('editHasRingcentral').checked = !!adv.has_ringcentral;
    document.getElementById('editRingcentralUser').value = adv.ringcentral_user || '';
  }

  renderMetaAssignmentControls(
    'edit',
    adv.cuentas_asignadas || [],
    adv.campanas_asignadas || [],
    adv.lead_rep || ''
  );
  populateMktPermissionsModal('edit', adv);

  // Fase D v1.23.0 — cargar aliases del usuario.
  loadAdvisorAliases(adv.id);
  hideAddAliasForm();
}

async function saveEditAdvisor() {
  const id = document.getElementById('editAdvisorId').value;
  const name = document.getElementById('editAdvisorName').value.trim();
  const email = document.getElementById('editAdvisorEmail').value.trim();
  const area = document.getElementById('editAdvisorArea').value.trim();
  const ubicacion = document.getElementById('editAdvisorUbicacion').value.trim();
  
  const crm_access = document.getElementById('editAdvisorCrmAccess').checked;
  const role = crm_access ? document.getElementById('editAdvisorRole').value : null;
  const lead_rep = crm_access ? document.getElementById('editAdvisorLeadRep').value : null;
  

  const marketing_access = document.getElementById('editAdvisorMarketingAccess').checked;
  const marketing_role = marketing_access ? 'usuario' : null;
  const permisos = {
    analisis: document.getElementById('editPermisoAnalisis').checked,
    todos: document.getElementById('editPermisoTodos').checked,
    usuarios: document.getElementById('editPermisoUsuarios').checked,
    vistaAsesor: document.getElementById('editPermisoVistaAsesor').checked,
    formEnviar: document.getElementById('editPermisoEnviarForm').checked,
    formEditar: document.getElementById('editPermisoEditarForm').checked,
    cargaLeads: document.getElementById('editPermisoCargaLeads').checked
  };
  const integraciones = {
    hasFastgem: document.getElementById('editHasFastgem').checked,
    fastgemUser: document.getElementById('editFastgemUser').value.trim(),
    hasRingcentral: document.getElementById('editHasRingcentral').checked,
    ringcentralUser: document.getElementById('editRingcentralUser').value.trim()
  };

  if (!name) { showToast('El nombre es obligatorio', 'warning'); return; }

  if (!crm_access && !marketing_access) {
    showToast('Debes seleccionar al menos un módulo (CRM o Marketing)', 'warning');
    return;
  }

  try {
    const prioridad_cola = (document.getElementById('editAdvisorPrioridadCola')?.value) || 'Prioridad 1';
    const metaSel = getMetaAssignmentValues('edit');

    const mktSec = Array.from(document.querySelectorAll('.edit-mkt-sec-chk:checked')).map(el => el.value);
    const mktFiltroCuentas = Array.from(document.querySelectorAll('.edit-mkt-filtro-cuenta-chk:checked')).map(el => el.value);
    const mktFiltroLeadReps = Array.from(document.querySelectorAll('.edit-mkt-filtro-leadrep-chk:checked')).map(el => el.value);
    const mkt_dashboard_secciones = mktSec.length ? mktSec : ['marketing', 'teamSales', 'metas', 'fastgem', 'fastgemLeads', 'leadsMeta', 'ringCentral', 'email'];
    const mkt_dashboard_filtros = {
      cuentas: mktFiltroCuentas,
      lead_reps: mktFiltroLeadReps
    };

    const payload = {
      name, email, area, role, lead_rep, ubicacion, permisos, integraciones,
      crm_access, marketing_role, prioridad_cola,
      cuentas_asignadas: metaSel.cuentas,
      campanas_asignadas: metaSel.campanas,
      mkt_dashboard_secciones,
      mkt_dashboard_filtros
    };

    // Fase C v1.22.0 — si cambia el grupo (lead_rep) y el asesor tiene leads
    // pendientes, abrir el dialogo para decidir que hacer con ellos antes de
    // ejecutar el PUT. Si no cambia o no hay pendientes, PUT directo.
    const previo = (window.allAdvisors || []).find(a => String(a.id) === String(id));
    const previoLeadRep = previo?.lead_rep || null;
    const cambiaLeadRep = crm_access && lead_rep !== previoLeadRep;

    if (cambiaLeadRep) {
      let pending = { count: 0, lead_rep: previoLeadRep, nombre: name };
      try { pending = await apiCall('GET', `/api/advisors/${id}/pending-count`); } catch (_) {}

      if (pending.count > 0) {
        openChangeGroupLeadsModal({
          nombre: pending.nombre || name,
          grupoViejo: pending.lead_rep || previoLeadRep || 'sin grupo',
          grupoNuevo: lead_rep || 'sin grupo',
          count: pending.count,
          onConfirm: async (releaseLeads) => {
            try {
              await apiCall('PUT', `/api/advisors/${id}`, { ...payload, release_leads: releaseLeads });
              showToast(releaseLeads
                ? `Usuario actualizado. ${pending.count} lead(s) devueltos a la cola.`
                : 'Usuario actualizado. Los leads se quedan con el asesor.', 'success');
              closeModal('editAdvisorModal');
              loadTeam();
            } catch (err) {
              showToast('Error: ' + err.message, 'error');
            }
          }
        });
        return;
      }
    }

    await apiCall('PUT', `/api/advisors/${id}`, payload);
    showToast('Usuario actualizado correctamente', 'success');
    closeModal('editAdvisorModal');
    loadTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

window.sendWelcomeFromModal = async function() {
  const id = document.getElementById('editAdvisorId')?.value;
  const email = document.getElementById('editAdvisorEmail')?.value || '';
  if (!id) return;
  if (!confirm(`¿Generar una nueva contraseña temporal para ${email} y enviar el correo de bienvenida?`)) return;
  try {
    const resp = await apiCall('POST', `/api/advisors/${id}/send-welcome`, {});
    if (resp.webhookSent) {
      showToast(`Correo de bienvenida enviado a ${resp.email}`, 'success');
    } else {
      showToast('Contraseña actualizada (webhook n8n no configurado)', 'info');
    }
    if (resp.tempPassword) {
      alert(`Nueva contraseña temporal para ${resp.email}:\n\n${resp.tempPassword}\n\n${resp.webhookSent ? 'También fue enviada por webhook de bienvenida.' : 'Webhook de correo no activo en este entorno; compártela manualmente.'}`);
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// --- Reglas de Leads Meta por Grupo (lead_rep) ---
window.openGroupRulesModal = async function() {
  const modal = document.getElementById('groupRulesModal');
  if (!modal) return;
  modal.style.display = 'flex';
  await Promise.all([loadLeadRepGroups(), loadMetaLeadOptions(true)]);
  const sel = document.getElementById('groupRuleLeadRep');
  const allGroups = Array.from(new Set([
    ...leadRepGroups,
    ...(metaLeadOptionsCache.groupRules || []).map(r => r.lead_rep)
  ])).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

  if (sel) {
    const prev = sel.value;
    sel.innerHTML = '<option value="">Selecciona un grupo...</option>' +
      allGroups.map(g => `<option value="${escHtml(g)}">${escHtml(g)}</option>`).join('');
    if (prev && allGroups.includes(prev)) sel.value = prev;
    else if (allGroups.includes('ADRIANA FLOREZ (GRUPO A-B)')) sel.value = 'ADRIANA FLOREZ (GRUPO A-B)';
    else if ((metaLeadOptionsCache.groupRules || []).length > 0) sel.value = metaLeadOptionsCache.groupRules[0].lead_rep;
  }
  onGroupRuleGroupChange();
  renderGroupRulesSummary();
};

window.onGroupRuleGroupChange = function() {
  const group = document.getElementById('groupRuleLeadRep')?.value || '';
  const rule = (metaLeadOptionsCache.groupRules || []).find(r => r.lead_rep === group);
  const activoChk = document.getElementById('groupRuleActivo');
  if (activoChk) activoChk.checked = rule ? (rule.activo !== false) : true;
  const maxIntSel = document.getElementById('groupRuleMaxIntentos');
  if (maxIntSel) {
    const defMax = rule ? (Number(rule.max_intentos) === 3 ? '3' : '4') : (group === 'ADRIANA FLOREZ (GRUPO A-B)' ? '3' : '4');
    maxIntSel.value = defMax;
  }
  renderMetaAssignmentControls(
    'groupRule',
    rule ? (rule.cuentas_permitidas || []) : [],
    rule ? (rule.campanas_permitidas || []) : [],
    ''
  );
};

function renderGroupRulesSummary() {
  const box = document.getElementById('groupRulesSummaryList');
  if (!box) return;
  const rules = metaLeadOptionsCache.groupRules || [];
  if (!rules.length) {
    box.innerHTML = '<span style="color:var(--text-muted);">No hay reglas de grupo registradas todavía.</span>';
    return;
  }
  box.innerHTML = rules.map(r => {
    const cuentasTxt = (r.cuentas_permitidas || []).length ? r.cuentas_permitidas.join(', ') : 'Todas';
    const campTxt = (r.campanas_permitidas || []).length ? ` · Campañas: ${r.campanas_permitidas.join(', ')}` : '';
    const maxTxt = ` · Máx: ${Number(r.max_intentos) === 3 ? '3 intentos' : '4 intentos'}`;
    const statusBadge = r.activo !== false
      ? '<span class="badge badge-completado">Activa</span>'
      : '<span class="badge badge-sin_asignar">Inactiva</span>';
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--border);border-radius:6px;cursor:pointer;" onclick="selectGroupRule('${escQuote(r.lead_rep)}')">
        <div>
          <strong>${escHtml(r.lead_rep)}</strong>
          <div style="color:var(--text-muted);">Cuentas: ${escHtml(cuentasTxt)}${escHtml(campTxt)}${escHtml(maxTxt)}</div>
        </div>
        ${statusBadge}
      </div>
    `;
  }).join('');
}

window.selectGroupRule = function(leadRep) {
  const sel = document.getElementById('groupRuleLeadRep');
  if (sel) {
    sel.value = leadRep;
    onGroupRuleGroupChange();
  }
};

window.saveGroupRule = async function() {
  const lead_rep = document.getElementById('groupRuleLeadRep')?.value || '';
  if (!lead_rep) { showToast('Selecciona un grupo primero', 'warning'); return; }
  const activo = !!document.getElementById('groupRuleActivo')?.checked;
  const max_intentos = Number(document.getElementById('groupRuleMaxIntentos')?.value) === 3 ? 3 : 4;
  const vals = getMetaAssignmentValues('groupRule');
  try {
    await apiCall('PUT', '/api/advisors/group-rules', {
      lead_rep,
      cuentas_permitidas: vals.cuentas,
      campanas_permitidas: vals.campanas,
      activo,
      max_intentos
    });
    showToast(`Regla guardada para ${lead_rep} (hasta ${max_intentos} intentos)`, 'success');
    await loadMetaLeadOptions(true);
    renderGroupRulesSummary();
    renderTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// --- Dialogo de cambio de grupo con leads pendientes (Fase C v1.22.0) ---
let _pendingGroupChangeConfirm = null;

function openChangeGroupLeadsModal({ nombre, grupoViejo, grupoNuevo, count, onConfirm }) {
  const modal = document.getElementById('changeGroupLeadsModal');
  const body = document.getElementById('changeGroupLeadsBody');
  if (!modal || !body) {
    // Fallback por si el modal no existe (p.ej. HTML cacheado): se usa confirm.
    const ok = confirm(`${nombre} tiene ${count} leads pendientes. ¿Devolverlos a la cola de ${grupoViejo}? Cancelar = se quedan con el asesor.`);
    onConfirm(ok);
    return;
  }
  body.innerHTML = `Vas a cambiar a <strong>${nombre}</strong> de <strong>${grupoViejo}</strong> a <strong>${grupoNuevo}</strong>. ` +
                   `Tiene <strong>${count} lead(s) pendientes</strong> asignados. ¿Qué quieres hacer con ellos?`;
  const radios = modal.querySelectorAll('input[name="releaseLeadsOpt"]');
  radios.forEach(r => { r.checked = (r.value === 'true'); });
  _pendingGroupChangeConfirm = onConfirm;
  modal.style.display = 'flex';
}

window.cancelGroupChange = function() {
  const modal = document.getElementById('changeGroupLeadsModal');
  if (modal) modal.style.display = 'none';
  _pendingGroupChangeConfirm = null;
};

window.confirmGroupChange = function() {
  const modal = document.getElementById('changeGroupLeadsModal');
  const checked = modal?.querySelector('input[name="releaseLeadsOpt"]:checked');
  const releaseLeads = checked ? (checked.value === 'true') : true;
  const fn = _pendingGroupChangeConfirm;
  _pendingGroupChangeConfirm = null;
  if (modal) modal.style.display = 'none';
  if (fn) fn(releaseLeads);
};

// =================== Fase D v1.23.0: Aliases de asesor ===================

// Aliases del usuario en edición: lista + añadir manual + borrar.
async function loadAdvisorAliases(id) {
  const container = document.getElementById('editAdvisorAliasesList');
  if (!container) return;
  container.innerHTML = '<div style="padding:10px;color:var(--text-muted);font-size:12px;">Cargando aliases…</div>';
  try {
    const data = await apiCall('GET', `/api/advisors/${id}/aliases`);
    const list = data?.aliases || [];
    if (!list.length) {
      container.innerHTML = '<div style="padding:10px;color:var(--text-muted);font-size:12px;">Sin aliases registrados todavía. Los que estén en FASTGEM user / RingCentral user se añaden solos al guardar.</div>';
      return;
    }
    container.innerHTML = list.map(a => `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:4px;background:var(--bg-card-alt);">
        <span style="font-size:13px;">
          <span style="display:inline-block;min-width:92px;font-size:11px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.03em;">${escHtml(a.fuente)}</span>
          <strong>${escHtml(a.alias)}</strong>
        </span>
        <button type="button" class="btn btn-ghost btn-icon" title="Borrar este alias" onclick="deleteAdvisorAlias(${id}, ${a.id})" style="color:var(--danger);">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div style="padding:10px;color:var(--danger);font-size:12px;">Error cargando aliases: ${escHtml(err.message)}</div>`;
  }
}

window.showAddAliasForm = function() {
  const f = document.getElementById('addAliasForm');
  if (f) { f.style.display = 'block'; document.getElementById('addAliasValue').focus(); }
};
window.hideAddAliasForm = function() {
  const f = document.getElementById('addAliasForm');
  if (f) { f.style.display = 'none'; document.getElementById('addAliasValue').value = ''; }
};
window.submitAddAlias = async function() {
  const id = document.getElementById('editAdvisorId').value;
  const alias = document.getElementById('addAliasValue').value.trim();
  const fuente = document.getElementById('addAliasFuente').value;
  if (!alias) { showToast('Escribe el alias tal como aparece en el CSV', 'warning'); return; }
  try {
    await apiCall('POST', `/api/advisors/${id}/aliases`, { alias, fuente });
    showToast('Alias añadido', 'success');
    hideAddAliasForm();
    loadAdvisorAliases(id);
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};
window.deleteAdvisorAlias = async function(userId, aliasId) {
  if (!confirm('¿Borrar este alias? Las filas del CSV que lo usan dejarán de cruzar con este usuario.')) return;
  try {
    await apiCall('DELETE', `/api/advisors/${userId}/aliases/${aliasId}`);
    showToast('Alias borrado', 'success');
    loadAdvisorAliases(userId);
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// Pestaña «Aliases sin asignar»: lista los nombres del CSV sin match + selector
// de usuario por fila para mapearlos.
window.openOrphanAliasesModal = async function() {
  const modal = document.getElementById('orphanAliasesModal');
  if (!modal) return;
  modal.style.display = 'flex';
  await renderOrphanAliases();
};

async function renderOrphanAliases() {
  const container = document.getElementById('orphanAliasesList');
  if (!container) return;
  container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">Cargando…</div>';
  try {
    const [orphans, advisors] = await Promise.all([
      apiCall('GET', '/api/advisors/aliases/orphans'),
      allAdvisors && allAdvisors.length ? Promise.resolve({ advisors: allAdvisors }) : apiCall('GET', '/api/advisors')
    ]);
    const list = orphans?.orphans || [];
    const asesores = (advisors?.advisors || []).filter(a => !a.archived);
    if (!list.length) {
      container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">Todos los nombres del CSV están asignados. Nada que mapear.</div>';
      return;
    }
    const optsAsesores = asesores.map(a => `<option value="${a.id}">${escHtml(a.name)}${a.lead_rep ? ' — ' + escHtml(a.lead_rep) : ''}</option>`).join('');
    container.innerHTML = `
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:var(--bg-card-alt);">
            <th style="text-align:left;padding:8px 10px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Alias en CSV</th>
            <th style="text-align:left;padding:8px 10px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Fuente</th>
            <th style="text-align:right;padding:8px 10px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Filas</th>
            <th style="text-align:left;padding:8px 10px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Asignar a</th>
            <th style="padding:8px 10px;"></th>
          </tr>
        </thead>
        <tbody>
          ${list.map((o, i) => `
            <tr style="border-top:1px solid var(--border);">
              <td style="padding:8px 10px;font-weight:600;">${escHtml(o.alias)}</td>
              <td style="padding:8px 10px;font-size:12px;color:var(--text-muted);">${escHtml(o.fuente)}</td>
              <td style="padding:8px 10px;text-align:right;font-variant-numeric:tabular-nums;">${o.cuantos}</td>
              <td style="padding:8px 10px;"><select id="orphanSel_${i}" class="form-control" style="padding:4px 24px 4px 8px;font-size:12px;"><option value="">Elegir usuario…</option>${optsAsesores}</select></td>
              <td style="padding:8px 10px;text-align:right;"><button class="btn btn-primary btn-sm" onclick="mapOrphanAlias('${o.alias.replace(/'/g, "\\'")}', '${o.fuente}', ${i})">Asignar</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    container.innerHTML = `<div style="padding:20px;color:var(--danger);">Error: ${escHtml(err.message)}</div>`;
  }
}

window.mapOrphanAlias = async function(alias, fuente, rowIdx) {
  const sel = document.getElementById(`orphanSel_${rowIdx}`);
  const usuario_id = sel?.value;
  if (!usuario_id) { showToast('Elige un usuario antes de asignar', 'warning'); return; }
  try {
    await apiCall('POST', '/api/advisors/aliases/map', { alias, fuente, usuario_id });
    showToast('Alias asignado', 'success');
    renderOrphanAliases();
    renderOrphanAliasesInline();
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// v1.25.0 — Bandeja de huerfanos dentro del tab Usuarios de Cruce de Datos.
// RETIRADA en v1.26.0: la gestion de huerfanos vive ahora dentro del picker
// que se abre con "+ Añadir alias" en cada celda. La funcion se queda como
// no-op defensivo por si algun handler residual la invoca.
window.renderOrphanAliasesInline = function() { /* retirada en v1.26.0 */ };
window.renderOrphanAliasesInline_OBSOLETA = async function() {
  const container = document.getElementById('orphanAliasesInlineBody');
  const counter = document.getElementById('orphanAliasesCount');
  if (!container) return;
  container.innerHTML = '<div style="padding:12px;text-align:center;color:var(--text-muted);">Cargando…</div>';
  try {
    const [orphans, advisors] = await Promise.all([
      apiCall('GET', '/api/advisors/aliases/orphans'),
      allAdvisors && allAdvisors.length ? Promise.resolve({ advisors: allAdvisors }) : apiCall('GET', '/api/advisors')
    ]);
    const list = orphans?.orphans || [];
    const asesores = (advisors?.advisors || []).filter(a => !a.archived);
    if (counter) counter.textContent = String(list.length);
    if (!list.length) {
      container.innerHTML = '<div style="padding:12px;color:var(--text-muted);font-size:12px;">Todos los nombres del CSV están asignados. Nada que mapear.</div>';
      return;
    }
    const optsAsesores = asesores.map(a => `<option value="${a.id}">${escHtml(a.name)}${a.lead_rep ? ' — ' + escHtml(a.lead_rep) : ''}</option>`).join('');
    container.innerHTML = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:var(--bg-card);">
            <th style="text-align:left;padding:6px 8px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Alias en CSV</th>
            <th style="text-align:left;padding:6px 8px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Fuente</th>
            <th style="text-align:right;padding:6px 8px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Filas</th>
            <th style="text-align:left;padding:6px 8px;font-size:11px;text-transform:uppercase;color:var(--text-muted);">Asignar a</th>
            <th style="padding:6px 8px;"></th>
          </tr>
        </thead>
        <tbody>
          ${list.map((o, i) => `
            <tr style="border-top:1px solid var(--border);">
              <td style="padding:6px 8px;font-weight:600;">${escHtml(o.alias)}</td>
              <td style="padding:6px 8px;color:var(--text-muted);">${escHtml(o.fuente)}</td>
              <td style="padding:6px 8px;text-align:right;font-variant-numeric:tabular-nums;">${o.cuantos}</td>
              <td style="padding:6px 8px;"><select id="orphanSel_${i}" class="form-control" style="padding:4px 24px 4px 8px;font-size:12px;"><option value="">Elegir usuario…</option>${optsAsesores}</select></td>
              <td style="padding:6px 8px;text-align:right;"><button class="btn btn-primary btn-sm" style="padding:3px 10px;font-size:11px;" onclick="mapOrphanAlias('${o.alias.replace(/'/g, "\\'")}', '${o.fuente}', ${i})">Asignar</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    container.innerHTML = `<div style="padding:12px;color:var(--danger);font-size:12px;">Error: ${escHtml(err.message)}</div>`;
  }
};

async function toggleAdvisor(id, currentActive) {
  const action = currentActive ? 'desactivar' : 'activar';
  if (!confirm(`¿Seguro que deseas ${action} este usuario?`)) return;
  try {
    await apiCall('PUT', `/api/advisors/${id}`, { active: !currentActive });
    showToast(`Usuario ${currentActive ? 'desactivado' : 'activado'}`, 'success');
    loadTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

window.resetUserPassword = async function(email) {
  if (!confirm(`¿Estás seguro de que quieres enviar un código de recuperación de contraseña a ${email}?`)) return;
  
  try {
    const res = await fetch('/api/auth/request-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Código de recuperación enviado al correo (o webhook)', 'success');
    } else {
      showToast('Error: ' + (data.error || 'No se pudo enviar'), 'error');
    }
  } catch (err) {
    showToast('Error de conexión', 'error');
  }
};

async function deleteAdvisor(id, name) {
  const ok = confirm(
    `Dar de baja a ${name}\n\n` +
    `• Perderá el acceso al sistema de inmediato.\n` +
    `• Sus leads pendientes y de "volver a llamar" regresan a la cola.\n` +
    `• Se CONSERVA todo su historial: leads completados, ventas, comentarios y actividad.\n` +
    `  Las métricas no se ven afectadas.\n\n` +
    `Podrás restaurarlo más adelante. ¿Continuar?`
  );
  if (!ok) return;

  try {
    const resp = await apiCall('DELETE', `/api/advisors/${id}`);
    const freed = resp && resp.released_leads ? resp.released_leads : 0;
    showToast(
      freed > 0
        ? `${name} dado de baja. ${freed} lead(s) devueltos a la cola.`
        : `${name} dado de baja. Su historial se conserva.`,
      'success', 5000
    );
    loadTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// Borrado definitivo. Reservado a usuarios de prueba: para alguien que trabajó
// de verdad se usa "Dar de baja", que archiva y conserva sus métricas.
async function purgeAdvisor(id, name) {
  const FRASE = 'ELIMINAR';
  const escrito = prompt(
    `Eliminar definitivamente a ${name}\n\n` +
    `• La cuenta se borra de la base. Esto NO se puede deshacer.\n` +
    `• Sus leads NO se borran: vuelven a la cola sin asignar.\n` +
    `• Sus métricas históricas desaparecen (para eso está "Dar de baja").\n\n` +
    `Usa esto solo con usuarios de prueba.\n\n` +
    `Para confirmar, escribe: ${FRASE}`
  );
  if (escrito === null) return;
  if (escrito.trim().toUpperCase() !== FRASE) {
    showToast('Confirmación incorrecta. No se eliminó nada.', 'warning');
    return;
  }

  try {
    const r = await apiCall('DELETE', `/api/advisors/${id}/purge`, { confirmar: FRASE });
    showToast(
      `${r.eliminado} eliminado. ${r.leads_devueltos_a_cola} lead(s) devueltos a la cola.`,
      'success', 7000
    );
    loadTeam();
    checkUnassigned();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
  }
}

async function restoreAdvisor(id, name) {
  if (!confirm(`¿Restaurar a ${name}? Recuperará el acceso al sistema.`)) return;
  try {
    await apiCall('POST', `/api/advisors/${id}/restore`, {});
    showToast(`${name} fue restaurado`, 'success');
    loadTeam();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// ---- SINCRONIZAR CON GOOGLE SHEETS ----
// El botón "Actualizar" solo recarga la interfaz; esto va a buscar filas
// nuevas a la hoja, y reporta por qué se descartó cada una si no trae nada.
async function sincronizarSheets() {
  const btn = document.getElementById('btnSyncSheets');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  showToast('Consultando Google Sheets...', 'info', 2500);

  try {
    const r = await apiCall('POST', '/api/sync-now', {});
    const d = r.diagnostico;

    if (r.synced > 0) {
      showToast(`${r.synced} lead(s) nuevos importados`, 'success', 5000);
      refreshAll();
      if (typeof loadAllLeads === 'function') loadAllLeads();
    } else if (d) {
      // Sin novedades: explicar qué vio en la hoja, en vez de un "0" a secas
      const partes = [`Leídas ${d.leidas} fila(s)`, `${d.ya_existian} ya estaban`];
      if (d.sin_telefono) partes.push(`${d.sin_telefono} sin teléfono (columna N)`);
      if (d.errores) partes.push(`${d.errores} con error`);
      if (d.sin_id_columna_a) partes.push(`${d.sin_id_columna_a} sin ID en columna A`);
      showToast('Sin leads nuevos. ' + partes.join(' · '), 'warning', 9000);
    } else {
      showToast('Sin leads nuevos que importar', 'info', 4000);
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 7000);
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
  }
}

// ---- IMPORTAR HOJA DE GESTIÓN DE UN ASESOR ----




// ---- CARGA MANUAL DE LEADS ----
// Respaldo para cuando la alimentación desde Google Sheets falla.

// Los tres orígenes traen lo mismo, así que se muestra uno a la vez: con los
// tres abiertos era fácil rellenar dos y no saber cuál mandaba.
let origenImport = 'pegar';

function cambiarOrigenImport(cual) {
  origenImport = cual;
  const Cap = cual.charAt(0).toUpperCase() + cual.slice(1);

  ['Pegar', 'Archivo', 'Url'].forEach(nombre => {
    const activo = nombre === Cap;
    document.getElementById('panelImport' + nombre).style.display = activo ? 'block' : 'none';
    document.getElementById('tabImport' + nombre).classList.toggle('active', activo);
  });

  // «Asignar a» vive dentro del panel activo: el destino se decide junto al
  // origen. appendChild mueve el nodo, así que sigue siendo un único select y
  // conserva lo que ya estuviera elegido.
  const panel = document.getElementById('panelImport' + Cap);
  const asignar = document.getElementById('importAsignarWrap');
  if (panel && asignar) panel.appendChild(asignar);

  // Cambiar de origen invalida lo cargado antes, para no mandar dos cosas
  if (cual !== 'pegar') document.getElementById('importTexto').value = '';
  if (cual !== 'url') document.getElementById('importSheetUrl').value = '';
  if (cual !== 'archivo') {
    document.getElementById('importArchivo').value = '';
    document.getElementById('importArchivoResumen').style.display = 'none';
  }
  onImportTextoChange();
}

// Un CSV se lee tal cual; un Excel se vuelca a texto separado por tabuladores,
// que es exactamente lo que llega al pegar desde una hoja de cálculo. Así el
// backend no distingue de dónde salieron las filas y no hay que tocarlo.
async function onImportArchivo(input) {
  const file = input.files && input.files[0];
  if (!file) return;

  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const area = document.getElementById('importTexto');

  try {
    if (ext === 'xlsx' || ext === 'xls') {
      await cargarLectorExcel();
      const libro = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const hoja = libro.Sheets[libro.SheetNames[0]];
      if (!hoja) throw new Error('el archivo no tiene ninguna hoja con datos');
      area.value = XLSX.utils.sheet_to_csv(hoja, { FS: '\t', blankrows: false });
    } else {
      area.value = await file.text();
    }

    const filas = Math.max(area.value.split(/\r?\n/).filter(l => l.trim()).length - 1, 0);
    onImportTextoChange();

    // El cuadro de pegar está en otra pestaña, así que el archivo confirma
    // aquí lo que trae; si no, parecería que no pasó nada.
    const resumen = document.getElementById('importArchivoResumen');
    resumen.style.display = 'block';
    resumen.innerHTML = `<strong>${escHtml(file.name)}</strong> — ${filas} fila(s) leídas. ` +
      `Pulsa <strong>Revisar</strong> para ver qué se cargaría.`;
    showToast(`${file.name}: ${filas} fila(s). Pulsa Revisar antes de cargar`, 'info', 6000);
  } catch (err) {
    showToast('No se pudo leer el archivo: ' + err.message, 'error', 8000);
    input.value = '';
    document.getElementById('importArchivoResumen').style.display = 'none';
  }
}

// El lector de Excel solo se descarga si de verdad hay un Excel que abrir:
// son 900 KB que no tiene sentido cargar en cada visita al panel.
let _lectorExcel = null;
function cargarLectorExcel() {
  if (window.XLSX) return Promise.resolve();
  if (_lectorExcel) return _lectorExcel;
  _lectorExcel = new Promise((ok, fallo) => {
    const tag = document.createElement('script');
    tag.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    tag.onload = () => ok();
    tag.onerror = () => { _lectorExcel = null; fallo(new Error('no se pudo cargar el lector de Excel')); };
    document.head.appendChild(tag);
  });
  return _lectorExcel;
}

function onImportTextoChange() {
  // Cualquier cambio invalida la revisión anterior: hay que volver a revisar
  document.getElementById('btnImportReal').disabled = true;
  document.getElementById('importResultado').style.display = 'none';
}

async function abrirImportarHoja() {
  document.getElementById('importResultado').style.display = 'none';
  document.getElementById('btnImportReal').disabled = true;
  cambiarOrigenImport('pegar');   // vacía los tres campos y deja la primera pestaña

  const sel = document.getElementById('importAdvisor');
  sel.innerHTML = '<option value="">Cargando...</option>';
  document.getElementById('importSheetModal').style.display = 'flex';

  try {
    const d = await apiCall('GET', '/api/advisors?assignable=1');
    sel.innerHTML = '<option value="">A la cola — que los tome quien corresponda</option>' +
      (d?.advisors || []).map(a => `<option value="${a.id}">${a.name}</option>`).join('');
  } catch (e) {
    sel.innerHTML = '<option value="">A la cola</option>';
  }
}

async function cargarLeads(revisar) {
  // Solo viaja lo del origen elegido. El archivo deja sus filas en el mismo
  // cuadro de texto, así que para el servidor pegar y subir son lo mismo.
  const texto = origenImport === 'url' ? '' : document.getElementById('importTexto').value.trim();
  const sheet_url = origenImport === 'url' ? document.getElementById('importSheetUrl').value.trim() : '';
  const advisor_id = document.getElementById('importAdvisor').value;

  if (!texto && !sheet_url) {
    const falta = {
      pegar: 'Pega las filas, con los encabezados en la primera línea',
      archivo: 'Elige un archivo CSV o Excel',
      url: 'Indica la URL de la hoja de Google'
    };
    showToast(falta[origenImport] || falta.pegar, 'warning');
    return;
  }

  const btn = document.getElementById(revisar ? 'btnImportSim' : 'btnImportReal');
  const etiqueta = btn.textContent;
  btn.disabled = true; btn.textContent = revisar ? 'Revisando...' : 'Cargando...';

  try {
    const r = await apiCall('POST', '/api/leads/import-manual', {
      texto: texto || null,
      sheet_url: sheet_url || null,
      advisor_id: advisor_id ? parseInt(advisor_id) : null,
      dry_run: revisar
    });

    const box = document.getElementById('importResultado');
    const hayAlgo = r.nuevos > 0;
    box.style.display = 'block';
    box.style.background = hayAlgo ? (revisar ? 'rgba(59,130,246,0.08)' : 'rgba(34,197,94,0.10)') : 'rgba(245,158,11,0.10)';
    box.style.border = `1px solid ${hayAlgo ? (revisar ? 'var(--info)' : 'var(--success)') : 'var(--warning)'}`;

    const muestra = (r.ejemplos || []).map(e => `${escHtml(e.nombre) || '(sin nombre)'} · ${escHtml(e.telefono)}`).join('<br>');
    box.innerHTML =
      `<strong>${revisar ? 'Revisión' : 'Cargados'}</strong> — ${r.filas_leidas} fila(s) leídas<br><br>` +
      `<strong>${r.nuevos}</strong> ${revisar ? 'se cargarían' : 'cargados'} → ${r.destino}<br>` +
      `<strong>${r.duplicados}</strong> ya estaban registrados` +
      (r.sin_telefono ? `<br><strong>${r.sin_telefono}</strong> sin teléfono válido (se omiten)` : '') +
      `<br><br><span style="color:var(--text-muted);">Columnas reconocidas: ${escHtml(r.columnas.join(', '))}</span>` +
      (muestra ? `<br><br><strong>Primeros:</strong><br>${muestra}` : '');

    if (revisar) {
      document.getElementById('btnImportReal').disabled = !hayAlgo;
      showToast(hayAlgo ? 'Revisa el resumen y confirma con «Cargar»' : 'No hay leads nuevos que cargar',
        hayAlgo ? 'info' : 'warning', 6000);
    } else {
      showToast(`${r.nuevos} lead(s) cargados`, 'success', 6000);
      refreshAll();
      if (typeof loadAllLeads === 'function') loadAllLeads();
      if (typeof checkUnassigned === 'function') checkUnassigned();
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 8000);
  } finally {
    btn.disabled = false; btn.textContent = etiqueta;
  }
}

// ============================================================
// EQUIPO DE MARKETING (tabla equipo_usuarios)
//
// Sustituye al panel que vivia en forms.allitechgroup.com/admin-users.
// La lista la lee n8n para repartir las solicitudes del formulario, asi que
// aqui no se borra a nadie: desactivar saca del reparto sin perder las
// solicitudes ya asignadas.
// ============================================================

// Areas y datos de la ultima carga. Las areas las manda el servidor junto con
// la lista, para no repetir la lista cerrada en dos sitios que puedan divergir.
let mkAreas = [];
let mkPersonas = [];

// El acceso no depende del rol de administrador del hub sino del permiso
// 'solicitudes'. Como el token no lo lleva, se pregunta al servidor una vez al
// cargar: si responde, se muestra la entrada del menu; si no, se queda oculta.
async function probarAccesoMarketing() {
  try {
    const data = await apiCall('GET', '/api/equipo');
    if (!data) return;
    mkAreas = data.areas || [];
    mkPersonas = data.equipo || [];
    const nav = document.getElementById('navMarketing');
    if (nav) nav.style.display = '';
    poblarFiltroAreasMarketing();
  } catch (err) {
    // 403 esperado para quien no administra solicitudes: no es un error que
    // haya que mostrar, simplemente no ve la seccion.
  }
}

function poblarFiltroAreasMarketing() {
  const filtro = document.getElementById('mkFilterArea');
  if (!filtro || !mkAreas.length) return;
  const actual = filtro.value;
  filtro.innerHTML = '<option value="">Todas</option>' +
    mkAreas.map(a => `<option value="${escHtml(a)}">${escHtml(a)}</option>`).join('');
  filtro.value = actual;
}

async function loadMarketing() {
  const cuerpo = document.getElementById('marketingBody');
  if (!cuerpo) return;
  cuerpo.innerHTML = '<tr><td colspan="5" style="text-align:center;"><div class="spinner" style="margin:20px auto;"></div></td></tr>';

  const area = document.getElementById('mkFilterArea') ? document.getElementById('mkFilterArea').value : '';
  const estado = document.getElementById('mkFilterEstado') ? document.getElementById('mkFilterEstado').value : '';
  const params = new URLSearchParams();
  if (area) params.set('area', area);
  if (estado) params.set('estado', estado);
  const qs = params.toString() ? `?${params.toString()}` : '';

  try {
    const data = await apiCall('GET', `/api/equipo${qs}`);
    if (!data) return;
    mkAreas = data.areas || mkAreas;
    mkPersonas = data.equipo || [];
    poblarFiltroAreasMarketing();

    if (!mkPersonas.length) {
      cuerpo.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">No hay nadie con esos filtros</td></tr>';
      return;
    }

    // Todo lo que se pinta pasa por escHtml: el nombre y el correo los escribe
    // una persona en un formulario, no son datos de confianza.
    cuerpo.innerHTML = mkPersonas.map(p => `
      <tr>
        <td><strong>${escHtml(p.nombre)}</strong></td>
        <td style="color:var(--text-secondary);">${escHtml(p.email)}</td>
        <td>${escHtml(p.area)}</td>
        <td><span class="badge ${p.activo ? 'badge-completado' : 'badge-sin_asignar'}">${p.activo ? 'Activo' : 'Inactivo'}</span></td>
        <td>
          <div style="display:flex;gap:4px;">
            <button class="btn btn-ghost btn-icon" onclick="editMarketing(${p.id})" title="Editar">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon" onclick="toggleMarketing(${p.id}, ${p.activo ? 'false' : 'true'})" title="${p.activo ? 'Desactivar' : 'Activar'}">
              ${p.activo
                ? '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>'
                : '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'}
            </button>
          </div>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    cuerpo.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(err.message)}</td></tr>`;
  }
}

function poblarAreasModal(seleccionada) {
  const sel = document.getElementById('mkArea');
  if (!sel) return;
  sel.innerHTML = mkAreas.map(a => `<option value="${escHtml(a)}">${escHtml(a)}</option>`).join('');
  if (seleccionada) sel.value = seleccionada;
}

function showAddMarketing() {
  document.getElementById('mkId').value = '';
  document.getElementById('mkNombre').value = '';
  document.getElementById('mkEmail').value = '';
  poblarAreasModal();
  document.getElementById('marketingModalTitle').textContent = 'Añadir Persona';
  document.getElementById('marketingModal').style.display = 'flex';
}

function editMarketing(id) {
  const p = mkPersonas.find(x => x.id === id);
  if (!p) return;
  document.getElementById('mkId').value = p.id;
  document.getElementById('mkNombre').value = p.nombre || '';
  document.getElementById('mkEmail').value = p.email || '';
  poblarAreasModal(p.area);
  document.getElementById('marketingModalTitle').textContent = 'Editar Persona';
  document.getElementById('marketingModal').style.display = 'flex';
}

async function saveMarketing() {
  const id = document.getElementById('mkId').value;
  const cuerpo = {
    nombre: document.getElementById('mkNombre').value.trim(),
    email: document.getElementById('mkEmail').value.trim(),
    area: document.getElementById('mkArea').value,
  };

  if (!cuerpo.nombre || !cuerpo.email || !cuerpo.area) {
    showToast('Nombre, correo y área son obligatorios', 'error');
    return;
  }

  const btn = document.getElementById('mkSaveBtn');
  btn.disabled = true;
  const etiqueta = btn.textContent;
  btn.textContent = 'Guardando...';

  try {
    if (id) {
      await apiCall('PUT', `/api/equipo/${id}`, cuerpo);
      showToast('Persona actualizada', 'success');
    } else {
      await apiCall('POST', '/api/equipo', cuerpo);
      showToast('Persona añadida', 'success');
    }
    closeModal('marketingModal');
    loadMarketing();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 8000);
  } finally {
    btn.disabled = false;
    btn.textContent = etiqueta;
  }
}

async function toggleMarketing(id, activo) {
  const p = mkPersonas.find(x => x.id === id);
  const nombre = p ? p.nombre : 'esta persona';
  const accion = activo ? 'activar' : 'desactivar';

  // Desactivar saca a alguien del reparto de solicitudes: conviene confirmarlo.
  if (!confirm(`¿Seguro que quieres ${accion} a ${nombre}?`)) return;

  try {
    await apiCall('PATCH', `/api/equipo/${id}/activo`, { activo });
    showToast(activo ? 'Persona activada' : 'Persona desactivada', 'success');
    loadMarketing();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 8000);
  }
}


// ============================================================
// ETL / CARGA DE DATOS
// ============================================================
let etlParsedData = [];

function handleEtlFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target.result;
    parseEtlCsv(text);
  };
  reader.readAsText(file);
}

function parseEtlCsv(text) {
  const lineas = text.split(/\r?\n/).filter(l => l.trim());
  if (!lineas.length) {
    showToast('El archivo está vacío', 'warning');
    return;
  }
  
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

  const rows = lineas.map(partir);
  const headers = rows[0];
  etlParsedData = rows.slice(1).map(row => {
    let obj = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] || '';
    });
    return obj;
  });
  
  renderEtlPreview(headers, etlParsedData);
}

function renderEtlPreview(headers, data) {
  document.getElementById('etlPreviewArea').style.display = 'block';
  document.getElementById('etlRowsCount').textContent = `${data.length} filas`;
  
  const thead = document.getElementById('etlPreviewHead');
  thead.innerHTML = headers.map(h => `<th>${escHtml(h)}</th>`).join('');
  
  const tbody = document.getElementById('etlPreviewBody');
  // Only show first 50 rows in preview for performance
  const preview = data.slice(0, 50);
  tbody.innerHTML = preview.map(row => {
    return `<tr>${headers.map(h => `<td>${escHtml(row[h] || '')}</td>`).join('')}</tr>`;
  }).join('');
  
  if (data.length > 50) {
    tbody.insertAdjacentHTML('beforeend', `<tr><td colspan="${headers.length}" style="text-align:center;color:var(--text-muted);font-style:italic;">Mostrando 50 de ${data.length} filas...</td></tr>`);
  }
}

async function procesarEtl() {
  if (!etlParsedData.length) return;
  
  const btn = document.getElementById('btnProcesarEtl');
  btn.disabled = true;
  btn.textContent = 'Procesando...';
  
  try {
    const tipoReporte = document.getElementById('etlTipoReporte').value;
    const resp = await apiCall('POST', '/api/leads/etl', { tipo: tipoReporte, leads: etlParsedData });
    showToast(`ETL Completado: ${resp.nuevos} nuevos, ${resp.actualizados} actualizados, ${resp.errores} errores.`, resp.errores > 0 ? 'warning' : 'success', 8000);
    
    // Clear preview
    document.getElementById('etlPreviewArea').style.display = 'none';
    document.getElementById('etlFileInput').value = '';
    etlParsedData = [];
    
    // Reload logs (TODO)
  } catch (err) {
    showToast('Error procesando ETL: ' + err.message, 'error', 8000);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Iniciar Procesamiento ETL';
  }
}

// DOCUMENTACIÓN HUB
//
// Ojo con los dos formatos: /api/docs devuelve JSON (la lista de archivos),
// pero /api/docs/<archivo> devuelve el markdown en texto plano. Por eso solo
// la lista pasa por apiCall(); el contenido se pide con fetch y se lee con
// .text(), que si va por apiCall revienta al intentar parsearlo como JSON.
async function loadDocs() {
  const contentDiv = document.getElementById('docsContent');
  const docsList = document.getElementById('docsList');
  if (!contentDiv || !docsList) return;

  contentDiv.innerHTML = '<div style="display:flex; justify-content:center; padding:50px;"><div class="spinner"></div></div>';
  docsList.innerHTML = '<div style="color:var(--text-muted); font-size:12px; padding: 10px;">Cargando índice...</div>';

  try {
    const filename = 'PROYECTO_HUB_ALLITECH.md';
    const ruta = String(filename).split('/').map(encodeURIComponent).join('/');
    const resp = await fetch('/api/docs/' + ruta, {
      headers: { 'Authorization': 'Bearer ' + getToken() }
    });

    if (resp.status === 401) { logout(); return; }
    if (!resp.ok) throw new Error(`Error HTTP ${resp.status}`);

    const mdText = await resp.text();
    let htmlContent = '';
    if (typeof marked !== 'undefined') {
      htmlContent = '<div class="markdown-body" style="padding: 10px;">' + marked.parse(mdText) + '</div>';
    } else {
      htmlContent = '<pre style="white-space: pre-wrap;">' + escHtml(mdText) + '</pre>';
    }
    contentDiv.innerHTML = htmlContent;

    // Generate TOC
    const headings = contentDiv.querySelectorAll('h1, h2, h3');
    if (headings.length === 0) {
      docsList.innerHTML = '<div style="color:var(--text-muted); font-size:12px; padding:10px;">Sin índice</div>';
    } else {
      let tocHtml = '';
      headings.forEach((h, index) => {
        if (!h.id) h.id = 'heading-' + index;
        const level = parseInt(h.tagName.substring(1));
        const padding = (level - 1) * 12 + 'px';
        const fontSize = level === 1 ? '14px' : (level === 2 ? '13px' : '12px');
        const fontWeight = level === 1 ? '600' : 'normal';
        tocHtml += `
          <button class="doc-menu-btn" onclick="document.getElementById('${h.id}').scrollIntoView({behavior:'smooth'})"
            style="display:flex; align-items:center; width:100%; padding:8px 15px 8px calc(15px + ${padding}); border:none; background:transparent; text-align:left; border-radius:4px; cursor:pointer; color:var(--text-primary); transition:all 0.2s ease; font-size:${fontSize}; font-weight:${fontWeight}; margin-bottom:2px;"
            onmouseover="this.style.background='var(--bg-secondary)'"
            onmouseout="this.style.background='transparent'">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escHtml(h.textContent)}</span>
          </button>
        `;
      });
      docsList.innerHTML = tocHtml;
    }
  } catch (err) {
    contentDiv.innerHTML = '<div style="color: var(--danger); padding: 30px;">Error al cargar documentación.</div>';
    docsList.innerHTML = '';
  }
}

// ============================================================
// BUSCADOR DE DOCUMENTACIÓN
// Resalta coincidencias en el contenido visible del visor Markdown.
// ============================================================

let _docsSearchTimer = null;

function searchInDocs(query) {
  const clearBtn = document.getElementById('docsClearBtn');
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  clearTimeout(_docsSearchTimer);
  _docsSearchTimer = setTimeout(() => {
    const contentDiv = document.getElementById('docsContent');
    if (!contentDiv) return;

    // Remove previous highlights
    contentDiv.querySelectorAll('mark.docs-hl').forEach(m => {
      m.replaceWith(document.createTextNode(m.textContent));
    });
    contentDiv.normalize(); // merge adjacent text nodes

    if (!query || query.length < 2) return;

    const term = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // escape regex
    const re = new RegExp(term, 'gi');
    let matchCount = 0;

    function walkAndMark(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        if (!re.test(text)) { re.lastIndex = 0; return; }
        re.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0, m;
        while ((m = re.exec(text)) !== null) {
          frag.appendChild(document.createTextNode(text.slice(last, m.index)));
          const mark = document.createElement('mark');
          mark.className = 'docs-hl';
          mark.style.cssText = 'background:rgba(255,210,50,0.45);color:inherit;border-radius:2px;padding:0 1px;';
          mark.textContent = m[0];
          frag.appendChild(mark);
          last = m.index + m[0].length;
          matchCount++;
        }
        frag.appendChild(document.createTextNode(text.slice(last)));
        node.replaceWith(frag);
      } else if (node.nodeType === Node.ELEMENT_NODE &&
                 !['SCRIPT', 'STYLE', 'MARK'].includes(node.tagName)) {
        Array.from(node.childNodes).forEach(walkAndMark);
      }
    }

    walkAndMark(contentDiv);

    // Scroll to first match
    const first = contentDiv.querySelector('mark.docs-hl');
    if (first) {
        first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Show count in placeholder
    const input = document.getElementById('docsSearch');
    if (input) {
      input.title = matchCount > 0 ? `${matchCount} coincidencia${matchCount > 1 ? 's' : ''}` : 'Sin coincidencias';
    }
  }, 250);
}

function clearDocsSearch() {
  const input = document.getElementById('docsSearch');
  if (input) { input.value = ''; input.title = ''; }
  const clearBtn = document.getElementById('docsClearBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  // Remove highlights
  const contentDiv = document.getElementById('docsContent');
  if (contentDiv) {
    contentDiv.querySelectorAll('mark.docs-hl').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
    contentDiv.normalize();
  }
}

// Generic table filter function for client-side search
window.filterTable = function(tbodyId, query, cols) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  const q = query.toLowerCase();
  const columns = Array.isArray(cols) ? cols : [cols];
  
  Array.from(tbody.getElementsByTagName('tr')).forEach(tr => {
    if (tr.cells.length === 1 && tr.cells[0].colSpan > 1) return;
    
    let match = false;
    for (let i of columns) {
      if (tr.cells[i] && tr.cells[i].textContent.toLowerCase().includes(q)) {
        match = true;
        break;
      }
    }
    tr.style.display = match || q === '' ? '' : 'none';
  });
};


function showMarketingTab(tab) {
  const tForm = document.getElementById('tabMktForm');
  const tTeam = document.getElementById('tabMktTeam');
  const pForm = document.getElementById('mktTabForm');
  const pTeam = document.getElementById('mktTabTeam');
  
  if (tForm && tTeam && pForm && pTeam) {
    if (tab === 'form') {
      tForm.classList.add('active');
      tTeam.classList.remove('active');
      pForm.style.display = 'block';
      pTeam.style.display = 'none';
    } else {
      tTeam.classList.add('active');
      tForm.classList.remove('active');
      pTeam.style.display = 'block';
      pForm.style.display = 'none';
      loadMarketing(); // refresh table if they go to it
    }
  }
}

let tsAllAdvisors = [];
let tsFilters = { asesor: new Set(), leadRep: new Set(), estado: new Set(), ubicacion: new Set() };

// Compute which options are valid given filters on OTHER keys
function tsDynamicOptions(filterKey) {
  const others = Object.keys(tsFilters).filter(k => k !== filterKey);
  const filtered = tsAllAdvisors.filter(a => {
    for (const k of others) {
      if (tsFilters[k].size === 0) continue;
      let val;
      if (k === 'asesor')    val = a.name;
      if (k === 'leadRep')   val = a.lead_rep || 'Sin Grupo';
      if (k === 'estado')    val = a.disponible ? 'Disponible' : 'Ausente';
      if (k === 'ubicacion') val = a.ubicacion || 'No asignada';
      if (!tsFilters[k].has(val)) return false;
    }
    return true;
  });
  let vals;
  if (filterKey === 'asesor')    vals = filtered.map(a => a.name);
  if (filterKey === 'leadRep')   vals = filtered.map(a => a.lead_rep || 'Sin Grupo');
  if (filterKey === 'estado')    vals = filtered.map(a => a.disponible ? 'Disponible' : 'Ausente');
  if (filterKey === 'ubicacion') vals = filtered.map(a => a.ubicacion || 'No asignada');
  return [...new Set(vals)].sort();
}

// Returns the label showing selected count
function tsFilterLabel(label, filterKey) {
  const n = tsFilters[filterKey].size;
  return n === 0 ? label : `${label} (${n})`;
}

function initTsMultiSelect(id, label, filterKey) {
  const wrapper = document.createElement('div');
  wrapper.className = 'multi-select-dropdown';
  wrapper.dataset.key = filterKey;

  const btn = document.createElement('div');
  btn.className = 'multi-select-btn';
  btn.id = id + '-btn';
  btn.textContent = tsFilterLabel(label, filterKey);

  const menu = document.createElement('div');
  menu.className = 'multi-select-menu hidden';

  const searchWrap = document.createElement('div');
  searchWrap.className = 'multi-select-search';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Buscar...';
  searchWrap.appendChild(searchInput);

  const list = document.createElement('div');
  list.className = 'multi-select-list';

  const actions = document.createElement('div');
  actions.className = 'multi-select-actions';
  const btnAll  = document.createElement('button');
  btnAll.textContent  = 'Sel. Todo';
  const btnNone = document.createElement('button');
  btnNone.textContent = 'Limpiar';
  actions.appendChild(btnAll);
  actions.appendChild(btnNone);

  menu.appendChild(searchWrap);
  menu.appendChild(list);
  menu.appendChild(actions);
  wrapper.appendChild(btn);
  wrapper.appendChild(menu);

  function getOptions() { return tsDynamicOptions(filterKey); }

  function renderList(search = '') {
    list.innerHTML = '';
    const opts = getOptions();
    opts.forEach(opt => {
      if (search && !opt.toLowerCase().includes(search.toLowerCase())) return;
      const lbl = document.createElement('label');
      lbl.className = 'multi-select-option';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = opt;
      cb.checked = tsFilters[filterKey].has(opt);
      cb.addEventListener('change', () => {
        if (cb.checked) tsFilters[filterKey].add(opt);
        else tsFilters[filterKey].delete(opt);
        btn.textContent = tsFilterLabel(label, filterKey);
        tsRefreshAllDropdowns(filterKey);
        renderTeamSales();
      });
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(' ' + (opt || '(Vacío)')));
      list.appendChild(lbl);
    });
  }

  wrapper._refresh = function(search = '') { renderList(search); };

  renderList();

  btn.addEventListener('click', e => {
    e.stopPropagation();
    document.querySelectorAll('.multi-select-menu').forEach(m => { if (m !== menu) m.classList.add('hidden'); });
    menu.classList.toggle('hidden');
    if (!menu.classList.contains('hidden')) { renderList(searchInput.value); searchInput.focus(); }
  });

  searchInput.addEventListener('input', () => renderList(searchInput.value));

  btnAll.addEventListener('click', () => {
    getOptions().forEach(o => tsFilters[filterKey].add(o));
    btn.textContent = tsFilterLabel(label, filterKey);
    renderList(searchInput.value);
    tsRefreshAllDropdowns(filterKey);
    renderTeamSales();
  });

  btnNone.addEventListener('click', () => {
    tsFilters[filterKey].clear();
    btn.textContent = label;
    renderList(searchInput.value);
    tsRefreshAllDropdowns(filterKey);
    renderTeamSales();
  });

  return wrapper;
}

// After one filter changes, refresh options of other dropdowns
function tsRefreshAllDropdowns(changedKey) {
  const bar = document.getElementById('tsFilterBar');
  if (!bar) return;
  bar.querySelectorAll('.multi-select-dropdown').forEach(d => {
    if (d.dataset.key !== changedKey && d._refresh) d._refresh();
  });
}

// Clear ALL filters
function tsClearAllFilters() {
  Object.keys(tsFilters).forEach(k => tsFilters[k].clear());
  const bar = document.getElementById('tsFilterBar');
  if (bar) bar.querySelectorAll('.multi-select-dropdown').forEach(d => {
    const btn = d.querySelector('.multi-select-btn');
    if (btn && d.dataset.label) btn.textContent = d.dataset.label;
    if (d._refresh) d._refresh();
  });
  // Reset button labels manually
  ['tsf-asesor-btn','tsf-rep-btn','tsf-estado-btn','tsf-ubic-btn'].forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) el.textContent = ['Asesor','Lead Rep','Estado','Ubicación'][i];
  });
  renderTeamSales();
}

document.addEventListener('click', e => {
  if (!e.target.closest('.multi-select-dropdown')) {
    document.querySelectorAll('.multi-select-menu').forEach(m => m.classList.add('hidden'));
  }
});

function renderTeamSales() {
  const container = document.getElementById('teamSalesContainer');
  if (!container) return;
  
  let filtered = tsAllAdvisors.filter(a => {
    if (tsFilters.asesor.size > 0 && !tsFilters.asesor.has(a.name)) return false;
    if (tsFilters.leadRep.size > 0 && !tsFilters.leadRep.has(a.lead_rep || 'Sin Grupo')) return false;
    
    const stateStr = a.disponible ? 'Disponible' : 'Ausente';
    if (tsFilters.estado.size > 0 && !tsFilters.estado.has(stateStr)) return false;
    
    if (tsFilters.ubicacion.size > 0 && !tsFilters.ubicacion.has(a.ubicacion || 'No asignada')) return false;
    return true;
  });
  
  const groups = {};
  filtered.forEach(a => {
    const rep = a.lead_rep || 'Sin Grupo';
    if (!groups[rep]) groups[rep] = [];
    groups[rep].push(a);
  });
  
  let html = '';
  const isManager = (user.rol_global === 'admin' || user.rol === 'administrador');
  const sortedGroups = Object.keys(groups).sort();
  
  if (sortedGroups.length === 0) {
    container.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">No hay resultados con estos filtros.</div>';
    return;
  }
  
  sortedGroups.forEach(gName => {
    if (isManager || Object.keys(groups).length > 1) {
      html += `<h4 style="margin:20px 0 10px; padding-bottom:8px; border-bottom:1px solid var(--border); color:var(--text-primary); font-size:16px;">${escHtml(gName)}</h4>`;
    }
    
    html += '<div style="display:flex; flex-wrap:wrap; gap:16px;">';
    
    const members = groups[gName].sort((a,b) => (a.name||'').localeCompare(b.name||''));
    
    members.forEach(m => {
      // Estado igual al de la plataforma: solo Disponible o Ausente
      const disponible = m.disponible;
      const statusColor = disponible ? 'var(--success)' : '#9ca3af';
      const statusLabel = disponible ? 'Disponible' : 'Ausente';
      const statusBg    = disponible ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)';
      const glowStyle   = disponible ? 'box-shadow:0 0 5px var(--success);' : '';

      // Última conexión
      let lastSeen = '—';
      if (m.last_seen_at) {
        const raw = String(m.last_seen_at).replace(' ', 'T');
        const d = new Date(raw);
        if (!isNaN(d)) {
          const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
          if (diffMin < 1)         lastSeen = 'Ahora';
          else if (diffMin < 60)   lastSeen = `hace ${diffMin}m`;
          else if (diffMin < 1440) lastSeen = `hace ${Math.floor(diffMin/60)}h`;
          else                     lastSeen = `hace ${Math.floor(diffMin/1440)}d`;
        }
      }

      const convRate    = m.total_leads > 0 ? Math.round((m.ventas / m.total_leads) * 100) : 0;
      const contactRate = m.total_leads > 0 ? Math.round((m.contestados / m.total_leads) * 100) : 0;

      html += `
        <div class="team-sales-card" onclick="openAdvisorModal('${m.id}')">
          <div style="width:48px;height:48px;border-radius:50%;background:var(--accent);display:flex;align-items:center;justify-content:center;color:white;font-size:20px;font-weight:bold;margin-bottom:10px;flex-shrink:0;">
            ${(m.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div style="font-weight:600;font-size:13px;margin-bottom:2px;text-align:center;line-height:1.3;">${escHtml(m.name)}</div>
          <div style="font-size:11px;color:var(--text-muted);text-align:center;margin-bottom:8px;">
            ${m.role === 'team_leader' ? 'Team Leader' : 'Asesor'}${m.ext_rc ? ` &bull; Ext ${m.ext_rc}` : ''}
          </div>
          <div style="display:inline-flex;align-items:center;gap:5px;background:${statusBg};border:1px solid ${statusColor};border-radius:20px;padding:3px 10px;font-size:11px;font-weight:600;color:${statusColor};margin-bottom:5px;">
            <span style="width:7px;height:7px;border-radius:50%;background:${statusColor};display:inline-block;${glowStyle}"></span>
            ${statusLabel}
          </div>
          <div style="font-size:10px;color:var(--text-muted);margin-bottom:10px;">&#9201; ${lastSeen}</div>
          <div style="width:100%;border-top:1px solid var(--border);padding-top:10px;display:flex;justify-content:space-between;font-size:11px;">
            <div style="text-align:center;">
              <div style="color:var(--text-muted);margin-bottom:2px;">Leads</div>
              <strong style="color:var(--text-primary);font-size:13px;">${m.total_leads}</strong>
            </div>
            <div style="text-align:center;">
              <div style="color:var(--text-muted);margin-bottom:2px;">Contesta</div>
              <strong style="color:var(--info);font-size:13px;">${contactRate}%</strong>
            </div>
            <div style="text-align:center;">
              <div style="color:var(--text-muted);margin-bottom:2px;">Ventas</div>
              <strong style="color:var(--success);font-size:13px;">${convRate}%</strong>
            </div>
          </div>
        </div>
      `;
    });
    
    html += '</div>';
  });
  
  container.innerHTML = html;
}

async function loadTeamSales() {
  const container = document.getElementById('teamSalesContainer');
  if (!container) return;
  container.innerHTML = '<div style="display:flex;justify-content:center;padding:40px;"><div class="spinner"></div></div>';

  try {
    const data = await apiCall('GET', '/api/advisors?assignable=0');
    if (!data || !data.advisors) return;

    // Filter and exclude specific groups (exact DB values)
    const excludedGroups = [
      'ALEJANDRO CERON',
      'BEATRIZ CUELLAR (CS)',
      'CAMILO OSORIO (CS)',
      'LEONARDO PAYAN (CS)',
      'OTRO'
    ];

    tsAllAdvisors = data.advisors.filter(u => !u.archived && (u.role === 'asesor' || u.role === 'team_leader'));
    tsAllAdvisors = tsAllAdvisors.filter(u => {
      const rep = u.lead_rep || '';
      if (!rep.trim()) return false; // exclude null/empty
      return !excludedGroups.includes(rep.trim());
    });

    // Reset filters on fresh load
    tsFilters = { asesor: new Set(), leadRep: new Set(), estado: new Set(), ubicacion: new Set() };

    // Build filter bar
    const filterBar = document.getElementById('tsFilterBar');
    if (filterBar) {
      filterBar.innerHTML = '';
      filterBar.appendChild(initTsMultiSelect('tsf-asesor',  'Asesor',     'asesor'));
      filterBar.appendChild(initTsMultiSelect('tsf-rep',     'Lead Rep',   'leadRep'));
      filterBar.appendChild(initTsMultiSelect('tsf-estado',  'Estado',     'estado'));
      filterBar.appendChild(initTsMultiSelect('tsf-ubic',    'Ubicación',  'ubicacion'));

      // Botón Limpiar todo
      const clearBtn = document.createElement('button');
      clearBtn.className = 'btn btn-ghost btn-sm';
      clearBtn.style.cssText = 'align-self:center; margin-left:4px;';
      clearBtn.innerHTML = '&#10005; Limpiar filtros';
      clearBtn.onclick = tsClearAllFilters;
      filterBar.appendChild(clearBtn);
    }

    renderTeamSales();
  } catch (err) {
    if (container) container.innerHTML = `<div style="color:var(--danger);padding:20px;">${escHtml(err.message)}</div>`;
  }
}

// Alias used by Team Sales cards
function openAdvisorModal(id) { showAdvisorDetails(parseInt(id)); }

async function showAdvisorDetails(id) {
  // Try to find the advisor in the current loaded data
  let adv = null;
  if (typeof allAdvisors !== 'undefined') adv = allAdvisors.find(a => a.id === id);
  
  if (!adv) {
    try {
      const data = await apiCall('GET', '/api/advisors?assignable=0');
      if (data && data.advisors) adv = data.advisors.find(a => a.id === id);
    } catch(e) {}
  }
  
  if (!adv) {
    showToast('No se pudo cargar la información del asesor', 'error');
    return;
  }

  // Create or update modal for details
  let modal = document.getElementById('advisorDetailsModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'advisorDetailsModal';
    modal.className = 'modal-overlay';
    modal.style.cssText = 'display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); z-index: 1000; align-items: center; justify-content: center;';
    modal.innerHTML = `
      <div class="modal-content" style="max-width:800px; width:90%; background:var(--bg-card, #ffffff); box-shadow: 0 10px 25px rgba(0,0,0,0.2); border: 1px solid var(--border); border-radius: 12px; position:relative; z-index:1001;">
        <div class="modal-header" style="background:var(--bg-card, #ffffff); border-bottom: 1px solid var(--border); border-radius: 12px 12px 0 0; padding: 16px 20px;">
          <h2 id="advDetailTitle" style="margin:0;">Detalles del Asesor</h2>
          <button class="btn btn-secondary btn-sm" onclick="document.getElementById('advisorDetailsModal').style.display='none'">✕</button>
        </div>
        <div class="modal-body" style="max-height: 70vh; overflow-y: auto; padding: 20px; background:var(--bg-card, #ffffff); border-radius: 0 0 12px 12px;">
          <div style="display:flex; gap:20px; flex-wrap:wrap; margin-bottom:20px; padding-bottom: 20px; border-bottom:1px solid var(--border);">
            <div style="flex:1; min-width:250px;">
              <h4 style="margin-top:0;">Información General</h4>
              <p><strong>Email:</strong> <span id="advDetailEmail"></span></p>
              <p><strong>Cargo:</strong> <span id="advDetailRole"></span></p>
              <p><strong>Líder/Grupo:</strong> <span id="advDetailGroup"></span></p>
              <p><strong>Ext. RingCentral:</strong> <span id="advDetailRC"></span></p>
              <p><strong>Usuario FastGem:</strong> <span id="advDetailFG"></span></p>
            </div>
            <div style="flex:1; min-width:250px;">
              <h4 style="margin-top:0;">Métricas</h4>
              <p><strong>Leads Asignados:</strong> <span id="advDetailAsignados"></span></p>
              <p><strong>Leads Contestados:</strong> <span id="advDetailContestados"></span></p>
              <p><strong>Ventas Cerradas:</strong> <span id="advDetailVentas"></span></p>
              <p><strong>En gestión (Pendientes):</strong> <span id="advDetailPendientes"></span></p>
            </div>
          </div>
          
          <h4>Historial de Actividad (Últimos 100 registros)</h4>
          <div id="advDetailLogs" style="background:var(--bg-secondary); border-radius:6px; padding:12px; max-height:300px; overflow-y:auto;">
            <div class="spinner" style="margin: 20px auto;"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  document.getElementById('advDetailTitle').textContent = adv.name || adv.nombre;
  document.getElementById('advDetailEmail').textContent = adv.email || 'N/A';
  document.getElementById('advDetailRole').textContent = (adv.role === 'team_leader' ? 'Team Leader' : 'Asesor de Ventas');
  document.getElementById('advDetailGroup').textContent = adv.lead_rep || 'Sin Grupo';
  document.getElementById('advDetailRC').textContent = adv.ringcentral_user || 'N/A';
  document.getElementById('advDetailFG').textContent = adv.fastgem_user || 'N/A';
  
  document.getElementById('advDetailAsignados').textContent = adv.total_leads || 0;
  document.getElementById('advDetailContestados').textContent = adv.contestados || 0;
  document.getElementById('advDetailVentas').textContent = adv.ventas || 0;
  document.getElementById('advDetailPendientes').textContent = adv.pending_leads || 0;

  modal.style.display = 'flex';
  document.getElementById('advDetailLogs').innerHTML = '<div class="spinner" style="margin: 20px auto;"></div>';

  // Fetch logs
  try {
    const logData = await apiCall('GET', `/api/advisors/${id}/logs`);
    const logs = logData.logs || [];
    
    if (logs.length === 0) {
      document.getElementById('advDetailLogs').innerHTML = '<p style="color:var(--text-muted); text-align:center;">No hay actividad reciente.</p>';
    } else {
      let logHtml = '<ul style="list-style:none; padding:0; margin:0;">';
      logs.forEach(l => {
        const d = new Date(l.created_at);
        const time = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        const leadLink = l.lead_id ? `<a href="#" onclick="showAdvisorDetailsCloseAndOpenLead(${l.lead_id}); return false;" style="color:var(--accent);text-decoration:none;">${escHtml(l.lead_name)}</a>` : 'N/A';
        logHtml += `
          <li style="padding:8px 0; border-bottom:1px solid var(--border); font-size:13px;">
            <span style="color:var(--text-muted); display:inline-block; width:130px;">${time}</span>
            <span style="font-weight:500;">${escHtml(l.action)}</span>
            <span style="color:var(--text-muted); margin-left:8px;">(Lead: ${leadLink})</span>
          </li>
        `;
      });
      logHtml += '</ul>';
      document.getElementById('advDetailLogs').innerHTML = logHtml;
    }
  } catch(e) {
    document.getElementById('advDetailLogs').innerHTML = '<p style="color:var(--danger); text-align:center;">Error cargando historial.</p>';
  }
}

// Helper to navigate from advisor details to lead directly
window.showAdvisorDetailsCloseAndOpenLead = function(leadId) {
  const modal = document.getElementById('advisorDetailsModal');
  if (modal) modal.style.display = 'none';
  showSection('allLeads');
  const searchInput = document.getElementById('allLeadsSearch');
  if (searchInput) {
    searchInput.value = String(leadId);
    loadAllLeads();
  }
};


// ==========================================
// ETL & DASHBOARD MARKETING LOGIC
// ==========================================

let etlFileObj = null;
let etlLoadedCsvText = null;
let etlLoadedXlsxBase64 = null;
let etlCustomColumnMap = {};
let etlInputMode = 'file';
let etlPendingPayload = null;
let etlFilesQueue = []; // Hasta 10 archivos simultáneos: { id, file, name, sizeText, isXlsx, csvText, xlsxBase64, lineCount, ready, platform, customColumnMap, analysis, pendingPayload, uploaded, uploadResult }
let etlActiveFileIdx = 0;
let etlAnalyzingInFlight = false;
let etlUploadingInFlight = false;
window.etlFileLoadedReady = false;

(function ensureEtlSpinAnimation() {
  if (typeof document !== 'undefined' && !document.getElementById('etlSpinKeyframes')) {
    const st = document.createElement('style');
    st.id = 'etlSpinKeyframes';
    st.textContent = `@keyframes etlSpin360 { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`;
    document.head.appendChild(st);
  }
})();

function inferEtlPlatformFromFilename(filename, fallback = 'google_ads') {
  const fnLow = String(filename || '').toLowerCase();
  if (fnLow.includes('meta')) return 'meta';
  if (fnLow.includes('ringcentral') || fnLow.includes('ring_central')) return 'ringcentral';
  if (fnLow.includes('lead') || fnLow.includes('leand')) return 'leads_fastgem';
  if (fnLow.includes('fastgem') || fnLow.includes('_nov') || fnLow.includes('_oct') || fnLow.includes('_sep') || fnLow.includes('_ago') || fnLow.includes('_jul') || fnLow.includes('_jun')) return 'fastgem';
  if (fnLow.includes('google')) return 'google_ads';
  return fallback;
}

function updateEtlAnalyzeButtonState(state = 'idle') {
  const btn = document.getElementById('btnEtlAnalyze');
  if (!btn) return;
  const nFiles = etlInputMode === 'file' ? etlFilesQueue.length : 1;
  const plural = nFiles > 1 ? `los ${nFiles} archivos` : 'archivo';
  if (state === 'reading') {
    btn.disabled = true;
    btn.style.opacity = '0.65';
    btn.style.cursor = 'wait';
    btn.innerHTML = `<span style="display:inline-block;animation:etlSpin360 1s linear infinite;">⏳</span> Cargando ${plural} en memoria...`;
  } else if (state === 'analyzing') {
    btn.disabled = true;
    btn.style.opacity = '0.65';
    btn.style.cursor = 'wait';
    btn.innerHTML = `<span style="display:inline-block;animation:etlSpin360 1s linear infinite;">🔄</span> Analizando ${plural} en paralelo (por favor espera)...`;
  } else if (state === 'analyzed') {
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.style.cursor = 'pointer';
    btn.innerHTML = nFiles > 1
      ? `<span>✅</span> ${nFiles} archivos analizados al 100% · Revisa las pestañas agrupadas abajo`
      : `<span>✅</span> Archivo ya analizado al 100% · Revisa el resumen agrupado abajo`;
  } else {
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.style.cursor = 'pointer';
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg> ${nFiles > 1 ? `Analizar y Previsualizar los ${nFiles} Archivos` : 'Analizar y Previsualizar Datos'}`;
  }
}

function updateEtlBatchCountBadge() {
  const badge = document.getElementById('etlBatchCountBadge');
  if (!badge) return;
  badge.textContent = etlFilesQueue.length > 0 ? `${etlFilesQueue.length} / 10 archivos seleccionados` : '';
}

function clearEtlSelectedFile(ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  etlFileObj = null;
  etlLoadedCsvText = null;
  etlLoadedXlsxBase64 = null;
  etlCustomColumnMap = {};
  etlFilesQueue = [];
  etlActiveFileIdx = 0;
  window.etlFileLoadedReady = false;
  updateEtlBatchCountBadge();
  const fileInput = document.getElementById('etlFile');
  if (fileInput) fileInput.value = '';
  const dz = document.getElementById('etlDropzone');
  if (dz) {
    dz.style.borderColor = 'var(--border)';
    dz.style.borderStyle = 'dashed';
    dz.style.backgroundColor = 'transparent';
    dz.style.cursor = 'pointer';
  }
  const content = document.getElementById('etlDropzoneContent');
  if (content) {
    content.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2" style="margin-bottom:10px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      <div style="color:var(--text-muted);font-size:14px;" id="etlFilename">Haz clic aquí o arrastra de 1 a 10 archivos CSV, TSV o Excel (.xlsx)</div>
    `;
  }
  resetEtlAnalysis();
}

window.removeEtlFileFromQueue = function(idx, ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  if (idx < 0 || idx >= etlFilesQueue.length) return;
  etlFilesQueue.splice(idx, 1);
  if (etlFilesQueue.length === 0) {
    clearEtlSelectedFile(ev);
    return;
  }
  if (etlActiveFileIdx >= etlFilesQueue.length) {
    etlActiveFileIdx = etlFilesQueue.length - 1;
  }
  etlFileObj = etlFilesQueue[0].file;
  etlLoadedCsvText = etlFilesQueue[0].csvText;
  etlLoadedXlsxBase64 = etlFilesQueue[0].xlsxBase64;
  updateEtlBatchCountBadge();
  renderEtlDropzoneQueue();
  const allAnalyzed = etlFilesQueue.every(it => !!it.analysis);
  if (allAnalyzed) {
    updateEtlAnalyzeButtonState('analyzed');
    renderEtlMultiAnalysisView();
  } else {
    resetEtlAnalysis();
  }
};

function triggerChangeEtlFile(ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  const fileInput = document.getElementById('etlFile');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function switchEtlInputMode(mode) {
  etlInputMode = mode === 'paste' ? 'paste' : 'file';
  const fileDiv = document.getElementById('etlModeFile');
  const pasteDiv = document.getElementById('etlModePaste');
  const btnFile = document.getElementById('btnEtlModeFile');
  const btnPaste = document.getElementById('btnEtlModePaste');
  if (fileDiv) fileDiv.style.display = etlInputMode === 'file' ? 'block' : 'none';
  if (pasteDiv) pasteDiv.style.display = etlInputMode === 'paste' ? 'block' : 'none';
  if (btnFile) {
    btnFile.className = etlInputMode === 'file' ? 'btn btn-primary' : 'btn btn-ghost';
    btnFile.style.border = etlInputMode === 'file' ? '' : '1px solid var(--border)';
  }
  if (btnPaste) {
    btnPaste.className = etlInputMode === 'paste' ? 'btn btn-primary' : 'btn btn-ghost';
    btnPaste.style.border = etlInputMode === 'paste' ? '' : '1px solid var(--border)';
  }
  resetEtlAnalysis();
}

function resetEtlAnalysis() {
  etlPendingPayload = null;
  etlFilesQueue.forEach(it => {
    it.analysis = null;
    it.pendingPayload = null;
    it.uploaded = false;
    it.uploadResult = null;
  });
  updateEtlAnalyzeButtonState('idle');
  const ac = document.getElementById('etlAnalysisCard');
  if (ac) { ac.style.display = 'none'; ac.innerHTML = ''; }
}

function renderEtlDropzoneQueue() {
  const dz = document.getElementById('etlDropzone');
  const content = document.getElementById('etlDropzoneContent');
  if (!content) return;
  const esc = (s) => typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? '').replace(/[&<>"]/g, '');
  const total = etlFilesQueue.length;
  const readyCount = etlFilesQueue.filter(f => f.ready).length;
  const allReady = total > 0 && readyCount === total;

  if (dz) {
    dz.style.borderColor = allReady ? '#16a34a' : '#2563eb';
    dz.style.borderStyle = 'solid';
    dz.style.backgroundColor = allReady ? 'rgba(22, 163, 74, 0.06)' : 'rgba(37, 99, 235, 0.05)';
    dz.style.cursor = 'default';
  }

  content.innerHTML = `
    <div style="max-width:680px;margin:0 auto;text-align:left;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:${allReady ? 'rgba(22,163,74,0.16)' : 'rgba(37,99,235,0.15)'};color:${allReady ? '#16a34a' : '#2563eb'};font-size:15px;font-weight:700;">${allReady ? '✓' : '⏳'}</span>
          <div>
            <div style="font-size:13.5px;font-weight:700;color:var(--text);">
              ${allReady ? `✅ ${total} ${total === 1 ? 'archivo cargado' : 'archivos cargados'} en memoria (máx. 10)` : `Cargando archivos (${readyCount}/${total})...`}
            </div>
            <div style="font-size:11.5px;color:var(--text-muted);">Cada archivo se analizará y agrupará de forma independiente sin mezclar sus datos.</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          ${total < 10 ? `<button type="button" class="btn btn-ghost" onclick="triggerChangeEtlFile(event)" style="padding:5px 10px;font-size:12px;border:1px solid var(--primary, #2563eb);color:var(--primary, #2563eb);background:var(--bg-card);font-weight:600;">➕ Añadir más archivos (${10 - total} disp.)</button>` : ''}
          <button type="button" class="btn btn-ghost" onclick="clearEtlSelectedFile(event)" style="padding:5px 10px;font-size:12px;border:1px solid var(--border);color:#ef4444;background:var(--bg-card);">Vaciar lista</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;padding-right:2px;">
        ${etlFilesQueue.map((item, idx) => {
          const lineTxt = item.isXlsx ? 'Libro Excel (.xlsx)' : `${(item.lineCount || 0).toLocaleString()} filas`;
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:7px;background:var(--bg-card);border:1px solid var(--border);font-size:12.5px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                <span style="font-weight:700;color:var(--text-muted);font-size:11.5px;">#${idx + 1}</span>
                <span style="font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(item.name)}">📄 ${esc(item.name)}</span>
                <span style="font-size:11px;color:${item.ready ? '#16a34a' : '#2563eb'};font-weight:600;white-space:nowrap;">
                  ${item.ready ? `(${item.sizeText} · ${lineTxt})` : 'Leyendo...'}
                </span>
              </div>
              <button type="button" class="btn btn-ghost" onclick="removeEtlFileFromQueue(${idx}, event)" title="Quitar este archivo" style="padding:2px 8px;font-size:11.5px;color:#ef4444;border:1px solid rgba(239,68,68,0.25);flex-shrink:0;">✕ Quitar</button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function readSingleFileToQueueItem(file, defaultPlatform) {
  return new Promise((resolve) => {
    const isXlsx = /\.xlsx$/i.test(file.name || '');
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    const sizeText = file.size > 1048576 ? `${sizeMb} MB` : `${sizeKb} KB`;
    const item = {
      id: 'etl_f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      file,
      name: file.name,
      size: file.size,
      sizeText,
      isXlsx,
      csvText: null,
      xlsxBase64: null,
      lineCount: 0,
      ready: false,
      platform: inferEtlPlatformFromFilename(file.name, defaultPlatform),
      customColumnMap: {},
      analysis: null,
      pendingPayload: null,
      uploaded: false,
      uploadResult: null
    };
    const reader = new FileReader();
    reader.onload = () => {
      if (isXlsx) {
        item.xlsxBase64 = String(reader.result || '');
      } else {
        item.csvText = String(reader.result || '');
        item.lineCount = Math.max(0, item.csvText.split(/\r?\n/).filter(l => l.trim().length > 0).length - 1);
      }
      item.ready = true;
      renderEtlDropzoneQueue();
      resolve(item);
    };
    reader.onerror = () => {
      item.ready = true;
      renderEtlDropzoneQueue();
      resolve(item);
    };
    if (isXlsx) reader.readAsDataURL(file);
    else reader.readAsText(file, 'UTF-8');
  });
}

async function addEtlFilesToQueue(fileList) {
  const incoming = Array.from(fileList || []).filter(Boolean);
  if (!incoming.length) return;
  const currentKeys = new Set(etlFilesQueue.map(it => `${it.name}__${it.size}`));
  const uniqueIncoming = incoming.filter(f => !currentKeys.has(`${f.name}__${f.size}`));
  const availableSlots = 10 - etlFilesQueue.length;
  if (availableSlots <= 0) {
    showToast('Máximo 10 archivos simultáneos permitidos por lote. Quita alguno o vacía la lista.', 'warning');
    return;
  }
  if (uniqueIncoming.length > availableSlots) {
    showToast(`Se agregaron ${availableSlots} archivos (límite máximo de 10 archivos simultáneos alcanzado).`, 'warning');
  }
  const toAdd = uniqueIncoming.slice(0, availableSlots);
  if (!toAdd.length) return;

  const platSelect = document.getElementById('etlPlatform');
  const defaultPlat = platSelect ? platSelect.value : 'google_ads';
  const firstInferred = inferEtlPlatformFromFilename(toAdd[0].name, defaultPlat);
  if (platSelect && etlFilesQueue.length === 0) {
    platSelect.value = firstInferred;
  }

  resetEtlAnalysis();
  updateEtlAnalyzeButtonState('reading');

  const placeholders = toAdd.map(f => {
    const isXlsx = /\.xlsx$/i.test(f.name || '');
    const sizeMb = (f.size / (1024 * 1024)).toFixed(2);
    const sizeKb = Math.max(1, Math.round(f.size / 1024));
    const sizeText = f.size > 1048576 ? `${sizeMb} MB` : `${sizeKb} KB`;
    return {
      id: 'etl_f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      file: f,
      name: f.name,
      size: f.size,
      sizeText,
      isXlsx,
      csvText: null,
      xlsxBase64: null,
      lineCount: 0,
      ready: false,
      platform: inferEtlPlatformFromFilename(f.name, defaultPlat),
      customColumnMap: {},
      analysis: null,
      pendingPayload: null,
      uploaded: false,
      uploadResult: null
    };
  });

  etlFilesQueue.push(...placeholders);
  updateEtlBatchCountBadge();
  renderEtlDropzoneQueue();

  await Promise.all(placeholders.map((item) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (item.isXlsx) {
        item.xlsxBase64 = String(reader.result || '');
      } else {
        item.csvText = String(reader.result || '');
        item.lineCount = Math.max(0, item.csvText.split(/\r?\n/).filter(l => l.trim().length > 0).length - 1);
      }
      item.ready = true;
      renderEtlDropzoneQueue();
      resolve();
    };
    reader.onerror = () => {
      item.ready = true;
      showToast(`Error al leer el archivo ${item.name}`, 'error');
      renderEtlDropzoneQueue();
      resolve();
    };
    if (item.isXlsx) reader.readAsDataURL(item.file);
    else reader.readAsText(item.file, 'UTF-8');
  })));

  if (etlFilesQueue.length > 0) {
    etlFileObj = etlFilesQueue[0].file;
    etlLoadedCsvText = etlFilesQueue[0].csvText;
    etlLoadedXlsxBase64 = etlFilesQueue[0].xlsxBase64;
    window.etlFileLoadedReady = true;
  }
  updateEtlAnalyzeButtonState('idle');
}

function setEtlFile(file) {
  if (!file) return;
  addEtlFilesToQueue([file]);
}

function handleEtlFileChange(e) {
  if (e.target.files && e.target.files.length > 0) {
    addEtlFilesToQueue(e.target.files);
  }
}

function handleEtlDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  const dz = document.getElementById('etlDropzone');
  if (dz) {
    dz.style.borderColor = 'var(--primary, #2563eb)';
    dz.style.backgroundColor = 'rgba(37, 99, 235, 0.05)';
  }
}

function handleEtlDragLeave(e) {
  e.preventDefault();
  e.stopPropagation();
  const dz = document.getElementById('etlDropzone');
  if (dz && etlFilesQueue.length === 0) {
    dz.style.borderColor = 'var(--border)';
    dz.style.backgroundColor = 'transparent';
  }
}

function handleEtlDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    addEtlFilesToQueue(e.dataTransfer.files);
  }
}

function readEtlTextFromInput() {
  return new Promise((resolve, reject) => {
    if (etlInputMode === 'paste') {
      const txt = (document.getElementById('etlPasteText')?.value || '').trim();
      if (!txt) return reject(new Error('Pega primero los datos en el cuadro de texto'));
      return resolve({ csvText: txt, xlsxBase64: null, filename: 'texto_pegado.csv' });
    }
    if (!etlFileObj) return reject(new Error('Debes seleccionar un archivo CSV, TSV o Excel (.xlsx) primero'));
    const isXlsx = /\.xlsx$/i.test(etlFileObj.name || '');
    if (isXlsx && etlLoadedXlsxBase64 !== null) {
      return resolve({ csvText: null, xlsxBase64: etlLoadedXlsxBase64, filename: etlFileObj.name });
    }
    if (!isXlsx && etlLoadedCsvText !== null) {
      return resolve({ csvText: etlLoadedCsvText, xlsxBase64: null, filename: etlFileObj.name });
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Error al leer el archivo en el navegador'));
    reader.onload = () => {
      if (isXlsx) {
        etlLoadedXlsxBase64 = String(reader.result || '');
        resolve({ csvText: null, xlsxBase64: etlLoadedXlsxBase64, filename: etlFileObj.name });
      } else {
        etlLoadedCsvText = String(reader.result || '');
        resolve({ csvText: etlLoadedCsvText, xlsxBase64: null, filename: etlFileObj.name });
      }
    };
    if (isXlsx) reader.readAsDataURL(etlFileObj);
    else reader.readAsText(etlFileObj, 'UTF-8');
  });
}

window.switchEtlSummaryTab = function(tabId) {
  ['camp', 'date', 'status', 'sample'].forEach(k => {
    const p = document.getElementById(`etlSumPanel_${k}`);
    const b = document.getElementById(`etlSumBtn_${k}`);
    if (p) p.style.display = (k === tabId) ? 'block' : 'none';
    if (b) {
      b.style.background = (k === tabId) ? 'var(--primary, #2563eb)' : 'var(--bg-card)';
      b.style.color = (k === tabId) ? '#fff' : 'var(--text)';
      b.style.borderColor = (k === tabId) ? 'var(--primary, #2563eb)' : 'var(--border)';
    }
  });
};

window.filterEtlSummaryTable = function(inputEl, tbodyId) {
  const q = String(inputEl.value || '').trim().toLowerCase();
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  const moreWrap = document.getElementById(`etlMoreWrap_${tbodyId}`);
  if (q && moreWrap) moreWrap.style.display = 'none';
  Array.from(tbody.querySelectorAll('tr')).forEach((tr, idx) => {
    const txt = (tr.textContent || '').toLowerCase();
    if (q) {
      tr.style.display = txt.includes(q) ? '' : 'none';
    } else {
      const expanded = tbody.getAttribute('data-expanded') === '1';
      tr.style.display = (expanded || idx < 5) ? '' : 'none';
      if (moreWrap && tbody.querySelectorAll('tr').length > 5) moreWrap.style.display = 'block';
    }
  });
};

window.toggleEtlTableMoreRows = function(tbodyId, totalCount) {
  const tbody = document.getElementById(tbodyId);
  const btn = document.getElementById(`etlMoreBtn_${tbodyId}`);
  if (!tbody) return;
  const isExpanded = tbody.getAttribute('data-expanded') === '1';
  const nextExpanded = !isExpanded;
  tbody.setAttribute('data-expanded', nextExpanded ? '1' : '0');
  Array.from(tbody.querySelectorAll('tr')).forEach((tr, idx) => {
    tr.style.display = (nextExpanded || idx < 5) ? '' : 'none';
  });
  if (btn) {
    btn.innerHTML = nextExpanded
      ? `🔼 Mostrar solo las primeras 5 filas`
      : `🔽 Ver más filas (+${Math.max(0, totalCount - 5)} restantes de ${totalCount})`;
  }
};

window.toggleEtlMapperRows = function(totalCols) {
  const tbody = document.getElementById('etlColMapperTbody');
  const btn = document.getElementById('etlColMapperMoreBtn');
  if (!tbody) return;
  const isExpanded = tbody.getAttribute('data-expanded') === '1';
  const nextExpanded = !isExpanded;
  tbody.setAttribute('data-expanded', nextExpanded ? '1' : '0');
  Array.from(tbody.querySelectorAll('tr')).forEach((tr, idx) => {
    tr.style.display = (nextExpanded || idx < 5) ? '' : 'none';
  });
  if (btn) {
    btn.innerHTML = nextExpanded
      ? `🔼 Mostrar solo las primeras 5 columnas`
      : `🔽 Ver más columnas (+${Math.max(0, totalCols - 5)} columnas restantes de ${totalCols})`;
  }
};

window.onEtlColMapperSelectChange = function(selEl, idx) {
  const customInput = document.getElementById(`etlColCustomName_${idx}`);
  if (customInput) {
    if (selEl.value === '__create_new__') {
      customInput.style.display = 'inline-block';
      customInput.focus();
    } else {
      customInput.style.display = 'none';
    }
  }
};

window.applyEtlCustomColumnMapping = async function() {
  const selects = document.querySelectorAll('.etl-col-mapper-select');
  const newMap = {};
  selects.forEach(sel => {
    const header = sel.getAttribute('data-header');
    const idx = sel.getAttribute('data-idx');
    const val = sel.value;
    if (!header) return;
    if (val === '__create_new__') {
      const customInp = document.getElementById(`etlColCustomName_${idx}`);
      const customName = (customInp?.value || '').trim() || header;
      newMap[header] = `extra:${customName}`;
    } else if (val) {
      newMap[header] = val;
    }
  });
  etlCustomColumnMap = newMap;
  if (etlInputMode === 'file' && etlFilesQueue.length > 0 && etlFilesQueue[etlActiveFileIdx]) {
    const activeItem = etlFilesQueue[etlActiveFileIdx];
    activeItem.customColumnMap = newMap;
    await reanalyzeSingleEtlQueueItem(etlActiveFileIdx);
    return;
  }
  await analyzeEtlInput(true);
};

async function reanalyzeSingleEtlQueueItem(fileIdx) {
  const item = etlFilesQueue[fileIdx];
  if (!item) return;
  try {
    const res = await fetch('/api/etl/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '')
      },
      body: JSON.stringify({
        platform: item.platform || document.getElementById('etlPlatform')?.value || 'google_ads',
        filename: item.name,
        csvText: item.csvText,
        xlsxBase64: item.xlsxBase64,
        customColumnMap: item.customColumnMap || {}
      })
    });
    const data = await res.json();
    if (!data.success) {
      return showToast(data.error || `Error re-analizando ${item.name}`, 'error');
    }
    item.platform = data.platform || item.platform;
    item.analysis = data;
    item.pendingPayload = {
      platform: item.platform,
      filename: item.name,
      csvText: item.csvText,
      xlsxBase64: item.xlsxBase64,
      customColumnMap: item.customColumnMap || {}
    };
    renderEtlMultiAnalysisView();
    showToast(`Mapeo aplicado y re-analizado para ${item.name}`, 'success');
  } catch (e) {
    showToast('Error de conexión al re-analizar archivo', 'error');
  }
}

window.switchEtlActiveFileTab = function(idx) {
  if (idx < 0 || idx >= etlFilesQueue.length) return;
  etlActiveFileIdx = idx;
  renderEtlMultiAnalysisView();
};

function renderEtlMultiAnalysisView() {
  const card = document.getElementById('etlAnalysisCard');
  if (!card) return;
  const analyzedItems = etlFilesQueue.filter(it => !!it.analysis);
  if (!analyzedItems.length) {
    card.style.display = 'none';
    card.innerHTML = '';
    return;
  }
  if (etlActiveFileIdx >= etlFilesQueue.length) etlActiveFileIdx = 0;
  const activeItem = etlFilesQueue[etlActiveFileIdx];
  if (!activeItem || !activeItem.analysis) return;

  // Render the active file's detailed grouped analysis card first
  etlPendingPayload = activeItem.pendingPayload;
  renderEtlAnalysisCard(activeItem.analysis);

  // If there are multiple files (2..10), prepend the Batch Overview & Per-File Tabs header
  if (etlFilesQueue.length > 1) {
    const esc = (s) => typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? '').replace(/[&<>"]/g, '');
    const uploadableItems = etlFilesQueue.filter(it => it.analysis && it.analysis.canUpload && !it.uploaded);
    const totalNewBatch = etlFilesQueue.reduce((s, it) => s + (it.analysis?.newRecords || 0), 0);
    const totalUpdBatch = etlFilesQueue.reduce((s, it) => s + (it.analysis?.updatedRecords !== undefined ? it.analysis.updatedRecords : (it.analysis?.existingInDb || 0)), 0);
    const totalValidBatch = etlFilesQueue.reduce((s, it) => s + (it.analysis?.validCount || 0), 0);

    const batchHeaderHtml = `
      <div style="background:var(--bg-secondary);border:2px solid var(--primary, #2563eb);border-radius:10px;padding:16px;margin-top:20px;text-align:left;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div>
            <strong style="font-size:15px;color:var(--text);">📦 Lote de ${etlFilesQueue.length} Archivos Analizados Simultáneamente (Agrupados por Archivo)</strong>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
              Total lote: <strong>${totalValidBatch.toLocaleString()} filas válidas</strong> ·
              <strong style="color:#2563eb;">${totalNewBatch.toLocaleString()} nuevos</strong> ·
              <strong style="color:#d97706;">${totalUpdBatch.toLocaleString()} actualizados</strong>.
              Haz clic en cada pestaña abajo para inspeccionar el resumen agrupado propio de cada archivo.
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" onclick="confirmAllEtlUploads()" ${uploadableItems.length ? '' : 'disabled'} style="padding:8px 16px;font-size:13px;font-weight:700;background:#16a34a;border-color:#16a34a;">
              ${HUB_ICONS.upload} Confirmar y Subir Todos los Archivos (${uploadableItems.length})
            </button>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:12px;">
          ${etlFilesQueue.map((it, idx) => {
            const isAct = idx === etlActiveFileIdx;
            const a = it.analysis || {};
            const upd = a.updatedRecords !== undefined ? a.updatedRecords : (a.existingInDb || 0);
            const stIcon = it.uploaded ? HUB_ICONS.check : (!a.canUpload ? HUB_ICONS.x : HUB_ICONS.file);
            return `
              <button type="button" onclick="switchEtlActiveFileTab(${idx})" style="padding:7px 12px;border-radius:8px;font-size:12px;font-weight:${isAct ? '700' : '600'};cursor:pointer;border:2px solid ${isAct ? 'var(--primary, #2563eb)' : 'var(--border)'};background:${isAct ? 'rgba(37,99,235,0.12)' : 'var(--bg-card)'};color:var(--text);display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:160px;max-width:240px;text-align:left;">
                <div style="width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(it.name)}">${stIcon} #${idx + 1} ${esc(it.name)}</div>
                <div style="font-size:10.5px;color:var(--text-muted);">
                  ${esc(a.platformLabel || it.platform)} · <span style="color:#2563eb;">+${(a.newRecords || 0).toLocaleString()}</span> / <span style="color:#d97706;">~${upd.toLocaleString()}</span>
                  ${it.uploaded ? ' · <strong style="color:#16a34a;">Subido</strong>' : ''}
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
    card.innerHTML = batchHeaderHtml + card.innerHTML;

    // Also update the single file confirm button text so the user knows whether they are uploading just the active tab or all
    const singleConfirmBtn = document.getElementById('btnEtlConfirmUpload');
    if (singleConfirmBtn && activeItem.uploaded) {
      singleConfirmBtn.disabled = true;
      singleConfirmBtn.style.opacity = '0.6';
      singleConfirmBtn.innerHTML = `${HUB_ICONS.check} Este archivo (${esc(activeItem.name)}) ya fue subido`;
    }
  }
}

function renderEtlAnalysisCard(a) {
  const card = document.getElementById('etlAnalysisCard');
  if (!card) return;

  // Si el backend auto-detectó otra plataforma según las columnas del archivo, sincronizamos el selector
  const platSelect = document.getElementById('etlPlatform');
  if (platSelect && a.platform && platSelect.value !== a.platform) {
    platSelect.value = a.platform;
  }

  const esc = (s) => typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const c = a.cleaning || {};
  const minD = a.dateRange?.min || '-';
  const maxD = a.dateRange?.max || '-';

  const updatedCount = a.updatedRecords !== undefined ? a.updatedRecords : (a.existingInDb || 0);
  const unchangedCount = a.unchangedRecords || 0;
  const actionableCount = (a.newRecords || 0) + updatedCount;
  const allUnchanged = (a.validCount > 0 && actionableCount === 0 && unchangedCount > 0);
  const hasRealWarnings = (a.issues && a.issues.length > 0);
  const allExisting = (a.validCount > 0 && a.newRecords === 0 && a.existingInDb > 0);

  const statusBadge = !a.canUpload
    ? '<span style="background:rgba(239,68,68,0.15);color:#ef4444;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;">Bloqueado · Faltan columnas o filas válidas</span>'
    : allUnchanged
      ? '<span style="background:rgba(100,116,139,0.15);color:#475569;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;">Sin cambios · 100% idéntico en BD</span>'
      : allExisting
        ? `<span style="background:rgba(59,130,246,0.15);color:#2563eb;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;">Actualización · ${updatedCount.toLocaleString()} con cambios</span>`
        : hasRealWarnings
          ? '<span style="background:rgba(245,158,11,0.15);color:#d97706;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;">Listo con advertencias · Revisar resumen</span>'
          : '<span style="background:rgba(34,197,94,0.15);color:#16a34a;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px;">Listo para subir</span>';

  const autoDetectBadge = a.autoDetectedPlatform
    ? `<span style="margin-left:8px;background:rgba(16,185,129,0.14);color:#059669;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;">✨ Plataforma detectada automáticamente: ${esc(a.platformLabel)}</span>`
    : '';

  const metricsBadges = [];
  if (a.metricsSummary) {
    if (a.metricsSummary.totalCosto !== undefined) metricsBadges.push(`Costo Total: <strong>$${Number(a.metricsSummary.totalCosto).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>`);
    if (a.metricsSummary.totalClics !== undefined) metricsBadges.push(`Clics: <strong>${Number(a.metricsSummary.totalClics).toLocaleString()}</strong>`);
    if (a.metricsSummary.totalLlamadas !== undefined) metricsBadges.push(`Llamadas: <strong>${Number(a.metricsSummary.totalLlamadas).toLocaleString()}</strong>`);
    if (a.metricsSummary.totalResultados !== undefined) metricsBadges.push(`Resultados (Leads): <strong>${Number(a.metricsSummary.totalResultados).toLocaleString()}</strong>`);
    if (a.metricsSummary.totalProductos !== undefined) metricsBadges.push(`Cant. Productos: <strong>${Number(a.metricsSummary.totalProductos).toLocaleString()}</strong>`);
    if (a.metricsSummary.totalInstaladas !== undefined) metricsBadges.push(`Con Install Date: <strong>${Number(a.metricsSummary.totalInstaladas).toLocaleString()}</strong>`);
    if (a.metricsSummary.totalRevenue !== undefined) metricsBadges.push(`Revenue: <strong>$${Number(a.metricsSummary.totalRevenue).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>`);
    if (a.metricsSummary.answeredCount !== undefined) metricsBadges.push(`Contestadas: <strong>${Number(a.metricsSummary.answeredCount).toLocaleString()}</strong>`);
  }

  // Banner informativo de deduplicación inteligente
  const alreadyUploadedBanner = (a.existingInDb > 0)
    ? `<div style="margin-top:12px;padding:12px 14px;border-radius:8px;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.35);font-size:13px;color:var(--text);">
         <strong style="color:#2563eb;">🛡️ Deduplicación Inteligente Activa:</strong>
         De las <strong>${(a.validCount || 0).toLocaleString()}</strong> filas válidas del archivo:
         <strong style="color:#2563eb;">${(a.newRecords || 0).toLocaleString()} son registros nuevos</strong>,
         <strong style="color:#d97706;">${updatedCount.toLocaleString()} tienen cambios reales</strong> (ej. cambio de WO Status o nueva Install Date) y
         <strong style="color:#64748b;">${unchangedCount.toLocaleString()} ya existen idénticos en PostgreSQL y se omitirán automáticamente</strong> para evitar duplicados y acelerar la carga.
       </div>`
    : '';

  const missingHtml = a.missingRequired.length > 0
    ? `<div style="margin-top:12px;padding:10px 12px;border-radius:6px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);color:#ef4444;font-size:13px;">
         <strong>❌ Columnas obligatorias faltantes:</strong> ${a.missingRequired.map(esc).join(', ')}. Usa el <strong>Mapeador de Columnas</strong> de abajo para asignar qué encabezado del archivo corresponde a cada campo obligatorio.
       </div>`
    : '';

  // Mapeador interactivo de columnas estilo Brevo (Sendinblue) con primeras 5 visibles y botón "Ver más"
  const colMappings = Array.isArray(a.columnMappings) ? a.columnMappings : [];
  const schemaFields = Array.isArray(a.schemaFields) ? a.schemaFields : [];
  const autoOpenMapper = a.missingRequired && a.missingRequired.length > 0;
  let mapperHtml = '';
  if (colMappings.length > 0) {
    mapperHtml = `
      <details ${autoOpenMapper ? 'open' : ''} style="margin-top:12px;padding:10px 14px;border-radius:8px;background:var(--bg-card);border:1px solid ${autoOpenMapper ? '#ef4444' : 'var(--border)'};font-size:12.5px;">
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-weight:600;color:var(--text);">
          <span>🧭 Mapeador de Columnas estilo Brevo (${a.recognizedColumns.length} mapeadas al esquema · ${a.unidentifiedColumns.length} en <code>extra_data</code>)</span>
          <span style="font-size:11.5px;color:var(--primary, #2563eb);font-weight:600;">Clic para revisar o reasignar encabezados</span>
        </summary>
        <div style="margin-top:10px;">
          <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">
            Asigna a qué columna de la base de datos va dirigido cada encabezado del archivo, o elige <strong>"➕ Crear nueva columna"</strong> para guardarlo con un nombre personalizado. Se muestran las primeras 5 columnas para carga rápida.
          </div>
          <div style="overflow-x:auto;border:1px solid var(--border);border-radius:6px;">
            <table style="width:100%;border-collapse:collapse;font-size:12px;background:var(--bg-card);">
              <thead>
                <tr style="background:var(--bg-secondary);border-bottom:1px solid var(--border);text-align:left;">
                  <th style="padding:7px 10px;width:45px;">#</th>
                  <th style="padding:7px 10px;">Encabezado en Archivo</th>
                  <th style="padding:7px 10px;">Ejemplo de Dato (Fila 1)</th>
                  <th style="padding:7px 10px;">Estado</th>
                  <th style="padding:7px 10px;">Columna Destino en BD</th>
                </tr>
              </thead>
              <tbody id="etlColMapperTbody" data-expanded="0">
                ${colMappings.map((cm, idx) => {
                  const isMappedSchema = schemaFields.some(sf => sf.key === cm.mappedKey);
                  const isCustomExtra = String(cm.mappedKey || '').startsWith('extra:');
                  const customExtraName = isCustomExtra ? String(cm.mappedKey).slice(6) : cm.header;
                  const badge = isMappedSchema
                    ? `<span style="background:rgba(22,163,74,0.14);color:#16a34a;padding:2px 7px;border-radius:4px;font-weight:600;font-size:11px;">✓ Mapeado</span>`
                    : (cm.mappedKey === '__ignore__'
                      ? `<span style="background:rgba(239,68,68,0.12);color:#ef4444;padding:2px 7px;border-radius:4px;font-weight:600;font-size:11px;">Ignorado</span>`
                      : `<span style="background:rgba(100,116,139,0.14);color:#64748b;padding:2px 7px;border-radius:4px;font-weight:600;font-size:11px;">extra_data</span>`);
                  return `
                    <tr style="border-bottom:1px solid var(--border-light);${idx >= 5 ? 'display:none;' : ''}">
                      <td style="padding:6px 10px;color:var(--text-muted);font-weight:600;">#${cm.colIndex}</td>
                      <td style="padding:6px 10px;font-family:monospace;font-weight:700;color:var(--text);">${esc(cm.header)}</td>
                      <td style="padding:6px 10px;color:var(--text-muted);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(cm.sample)}">${esc(cm.sample || '—')}</td>
                      <td style="padding:6px 10px;">${badge}</td>
                      <td style="padding:6px 10px;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <select class="etl-col-mapper-select" data-header="${esc(cm.header)}" data-idx="${idx}" onchange="onEtlColMapperSelectChange(this, ${idx})" style="padding:4px 8px;font-size:12px;border:1px solid var(--border);border-radius:5px;background:var(--bg-secondary);color:var(--text);">
                            <optgroup label="Campos principales (${esc(a.platformLabel)})">
                              ${schemaFields.map(sf => `<option value="${esc(sf.key)}" ${cm.mappedKey === sf.key ? 'selected' : ''}>${esc(sf.label)}${sf.required ? ' * (Obligatorio)' : ''}</option>`).join('')}
                            </optgroup>
                            <optgroup label="Campos adicionales / Personalizados">
                              <option value="__extra__" ${(!isMappedSchema && !isCustomExtra && cm.mappedKey !== '__ignore__') ? 'selected' : ''}>📦 Conservar en extra_data ("${esc(cm.header)}")</option>
                              <option value="__create_new__" ${isCustomExtra ? 'selected' : ''}>➕ Crear nueva columna en extra_data...</option>
                              <option value="__ignore__" ${cm.mappedKey === '__ignore__' ? 'selected' : ''}>🚫 Ignorar esta columna</option>
                            </optgroup>
                          </select>
                          <input type="text" id="etlColCustomName_${idx}" value="${esc(customExtraName)}" placeholder="Nombre de la nueva columna..." style="display:${isCustomExtra ? 'inline-block' : 'none'};padding:4px 8px;font-size:12px;border:1px solid var(--primary, #2563eb);border-radius:5px;background:var(--bg-card);color:var(--text);width:170px;">
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:8px;">
            <div>
              ${colMappings.length > 5 ? `<button type="button" id="etlColMapperMoreBtn" class="btn btn-ghost" onclick="toggleEtlMapperRows(${colMappings.length})" style="padding:5px 12px;font-size:12px;border:1px solid var(--border);">🔽 Ver más columnas (+${colMappings.length - 5} columnas restantes de ${colMappings.length})</button>` : ''}
            </div>
            <button type="button" class="btn btn-primary" onclick="applyEtlCustomColumnMapping()" style="padding:5px 14px;font-size:12px;font-weight:600;">🔄 Aplicar Mapeo y Re-analizar</button>
          </div>
        </div>
      </details>
    `;
  }

  const issuesHtml = (a.issues && a.issues.length > 0)
    ? `<details style="margin-top:12px;font-size:12.5px;border:1px solid var(--border);border-radius:6px;padding:8px 12px;background:var(--bg-card);">
         <summary style="cursor:pointer;font-weight:600;color:var(--text);">Ver detalle de errores y duplicados limpiados (${a.issues.length}${a.issues.length >= 20 ? '+' : ''})</summary>
         <div style="max-height:180px;overflow-y:auto;margin-top:8px;">
           <table style="width:100%;border-collapse:collapse;font-size:12px;">
             <thead><tr style="border-bottom:1px solid var(--border);text-align:left;"><th style="padding:4px;">Fila</th><th style="padding:4px;">Tipo</th><th style="padding:4px;">Detalle</th></tr></thead>
             <tbody>
               ${a.issues.map(it => `<tr style="border-bottom:1px solid var(--border-light);"><td style="padding:4px;">#${it.row}</td><td style="padding:4px;color:#d97706;">${esc(it.type)}</td><td style="padding:4px;color:var(--text-muted);">${esc(it.detail)}</td></tr>`).join('')}
             </tbody>
           </table>
         </div>
       </details>`
    : '';

  const formatSummaryCell = (val, colName) => {
    if (val === null || val === undefined) return '-';
    const cLow = String(colName || '').toLowerCase();
    if (typeof val === 'number') {
      if (cLow.includes('costo') || cLow.includes('revenue') || cLow.includes('usd')) {
        return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      return val.toLocaleString('en-US');
    }
    return esc(val);
  };

  const buildGroupedTableHtml = (tbl, keyId) => {
    if (!tbl || !Array.isArray(tbl.cols) || !tbl.cols.length) return '';
    const cols = tbl.cols;
    const rows = tbl.rows || [];
    const totals = tbl.totals || null;
    const tbodyId = `etlSumTbody_${keyId}`;
    const isNumCol = (cIdx) => rows.some(r => typeof r[cIdx] === 'number') || (totals && typeof totals[cIdx] === 'number');
    return `
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
          <div style="font-size:12.5px;font-weight:700;color:var(--text);">${esc(tbl.title || 'Resumen agrupado')} <span style="font-weight:400;color:var(--text-muted);font-size:11.5px;">(mostrando primeras ${Math.min(5, rows.length)} de ${rows.length})</span></div>
          ${rows.length > 5 ? `<input type="search" placeholder="Filtrar en esta tabla..." oninput="filterEtlSummaryTable(this, '${tbodyId}')" style="padding:4px 10px;font-size:12px;border:1px solid var(--border);border-radius:6px;background:var(--bg-card);color:var(--text);min-width:200px;">` : ''}
        </div>
        <div style="max-height:360px;overflow:auto;border:1px solid var(--border);border-radius:8px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:var(--bg-card);">
            <thead style="position:sticky;top:0;z-index:2;background:var(--bg-secondary);">
              <tr style="border-bottom:2px solid var(--border);">
                ${cols.map((c, idx) => `<th style="padding:8px 10px;text-align:${isNumCol(idx) && idx > 0 ? 'right' : 'left'};white-space:nowrap;color:var(--text);font-weight:700;">${esc(c)}</th>`).join('')}
              </tr>
            </thead>
            <tbody id="${tbodyId}" data-expanded="0">
              ${rows.map((r, rIdx) => `
                <tr style="border-bottom:1px solid var(--border-light);${rIdx >= 5 ? 'display:none;' : ''}">
                  ${cols.map((c, idx) => `<td style="padding:6px 10px;text-align:${isNumCol(idx) && idx > 0 ? 'right' : 'left'};white-space:nowrap;${idx === 0 ? 'font-weight:600;' : ''}">${formatSummaryCell(r[idx], c)}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
            ${totals ? `
              <tfoot style="position:sticky;bottom:0;z-index:2;background:var(--bg-secondary);">
                <tr style="border-top:2px solid var(--border);font-weight:800;color:var(--text);">
                  ${cols.map((c, idx) => `<td style="padding:8px 10px;text-align:${isNumCol(idx) && idx > 0 ? 'right' : 'left'};white-space:nowrap;background:var(--bg-secondary);">${formatSummaryCell(totals[idx], c)}</td>`).join('')}
                </tr>
              </tfoot>
            ` : ''}
          </table>
        </div>
        ${rows.length > 5 ? `
          <div id="etlMoreWrap_${tbodyId}" style="margin-top:8px;text-align:center;">
            <button type="button" id="etlMoreBtn_${tbodyId}" class="btn btn-ghost" onclick="toggleEtlTableMoreRows('${tbodyId}', ${rows.length})" style="padding:5px 14px;font-size:12px;border:1px solid var(--border);font-weight:600;">
              🔽 Ver más filas (+${rows.length - 5} restantes de ${rows.length})
            </button>
          </div>
        ` : ''}
      </div>
    `;
  };

  const gs = a.groupedSummary || {};
  const hasCamp = !!(gs.byCampaign && gs.byCampaign.rows && gs.byCampaign.rows.length);
  const hasDate = !!(gs.byDate && gs.byDate.rows && gs.byDate.rows.length);
  const hasStatus = !!(gs.byStatus && gs.byStatus.rows && gs.byStatus.rows.length);
  const hasSample = !!(a.previewRows && a.previewRows.length > 0);

  let sampleTableHtml = '';
  if (hasSample) {
    const pKeys = Object.keys(a.previewRows[0]);
    const sampleTbodyId = 'etlSumTbody_sample';
    sampleTableHtml = `
      <div style="font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:6px;">
        Vista previa de registros limpios (mostrando primeras 5 filas; despliega para ver hasta ${a.previewRows.length}):
      </div>
      <div style="max-height:360px;overflow:auto;border:1px solid var(--border);border-radius:6px;">
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;background:var(--bg-card);">
          <thead style="position:sticky;top:0;background:var(--bg-secondary);border-bottom:1px solid var(--border);"><tr>${pKeys.map(k => `<th style="padding:6px 8px;text-align:left;">${esc(k)}</th>`).join('')}</tr></thead>
          <tbody id="${sampleTbodyId}" data-expanded="0">
            ${a.previewRows.map((row, rIdx) => `<tr style="border-bottom:1px solid var(--border-light);${rIdx >= 5 ? 'display:none;' : ''}">${pKeys.map(k => `<td style="padding:5px 8px;white-space:nowrap;">${esc(row[k])}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
      ${a.previewRows.length > 5 ? `
        <div style="margin-top:8px;text-align:center;">
          <button type="button" id="etlMoreBtn_${sampleTbodyId}" class="btn btn-ghost" onclick="toggleEtlTableMoreRows('${sampleTbodyId}', ${a.previewRows.length})" style="padding:5px 14px;font-size:12px;border:1px solid var(--border);font-weight:600;">
            🔽 Ver más filas (+${a.previewRows.length - 5} restantes de ${a.previewRows.length})
          </button>
        </div>
      ` : ''}`;
  }

  const defaultTab = hasCamp ? 'camp' : hasDate ? 'date' : 'sample';
  const btnStyle = (active) => `padding:6px 12px;font-size:12px;font-weight:600;border-radius:6px;cursor:pointer;border:1px solid ${active ? 'var(--primary, #2563eb)' : 'var(--border)'};background:${active ? 'var(--primary, #2563eb)' : 'var(--bg-card)'};color:${active ? '#fff' : 'var(--text)'};transition:all 0.15s;`;

  const previewHtml = `
    <div style="margin-top:16px;padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-card);">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <div>
          <strong style="font-size:13.5px;color:var(--text);">📋 Validación Total de Datos a Subir (Resumen Agrupado con Totales)</strong>
          <div style="font-size:11.5px;color:var(--text-muted);">Se muestran inicialmente las primeras 5 filas más el TOTAL GENERAL para carga rápida. Pulsa "Ver más filas" para desplegar el resto.</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${hasCamp ? `<button type="button" id="etlSumBtn_camp" onclick="switchEtlSummaryTab('camp')" style="${btnStyle(defaultTab === 'camp')}">📊 Por Cuenta / Campaña (${gs.byCampaign.rows.length})</button>` : ''}
          ${hasDate ? `<button type="button" id="etlSumBtn_date" onclick="switchEtlSummaryTab('date')" style="${btnStyle(defaultTab === 'date')}">📅 Por Fecha (${gs.byDate.rows.length} días)</button>` : ''}
          ${hasStatus ? `<button type="button" id="etlSumBtn_status" onclick="switchEtlSummaryTab('status')" style="${btnStyle(false)}">🏷️ Por Estado WO Status (${gs.byStatus.rows.length})</button>` : ''}
          ${hasSample ? `<button type="button" id="etlSumBtn_sample" onclick="switchEtlSummaryTab('sample')" style="${btnStyle(defaultTab === 'sample')}">🔍 Previsualización (${a.previewRows.length} filas)</button>` : ''}
        </div>
      </div>
      ${hasCamp ? `<div id="etlSumPanel_camp" style="display:${defaultTab === 'camp' ? 'block' : 'none'};">${buildGroupedTableHtml(gs.byCampaign, 'camp')}</div>` : ''}
      ${hasDate ? `<div id="etlSumPanel_date" style="display:${defaultTab === 'date' ? 'block' : 'none'};">${buildGroupedTableHtml(gs.byDate, 'date')}</div>` : ''}
      ${hasStatus ? `<div id="etlSumPanel_status" style="display:none;">${buildGroupedTableHtml(gs.byStatus, 'status')}</div>` : ''}
      ${hasSample ? `<div id="etlSumPanel_sample" style="display:${defaultTab === 'sample' ? 'block' : 'none'};">${sampleTableHtml}</div>` : ''}
    </div>
  `;

  let confirmBtnLabel = `✅ Confirmar y Subir ${(a.newRecords || a.validCount || 0).toLocaleString()} nuevos registros`;
  if (allUnchanged) {
    confirmBtnLabel = `✓ Todo está al día (0 cambios nuevos por subir)`;
  } else if (a.newRecords === 0 && updatedCount > 0) {
    confirmBtnLabel = `🔄 Confirmar y Actualizar ${updatedCount.toLocaleString()} registros con cambios`;
  } else if (a.newRecords > 0 && updatedCount > 0) {
    confirmBtnLabel = `✅ Confirmar: ${(a.newRecords || 0).toLocaleString()} nuevos · ${updatedCount.toLocaleString()} actualizados`;
  }

  card.style.display = 'block';
  card.innerHTML = `
    <div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:10px;padding:18px;margin-top:20px;text-align:left;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
        <div>
          <strong style="color:var(--text);font-size:15px;">Análisis Pre-Subida · ${esc(a.platformLabel)}</strong>
          ${autoDetectBadge}
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">Archivo/Origen: ${esc(a.filename)} · Rango: <strong>${minD} al ${maxD}</strong></div>
        </div>
        ${statusBadge}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(115px, 1fr));gap:10px;font-size:12.5px;background:var(--bg-card);padding:12px;border-radius:8px;border:1px solid var(--border);">
        <div><span style="color:var(--text-muted);">Filas leídas:</span><br><strong>${(a.totalRawRows || 0).toLocaleString()}</strong></div>
        <div><span style="color:var(--text-muted);">Válidas limpias:</span><br><strong style="color:#16a34a;">${(a.validCount || 0).toLocaleString()}</strong></div>
        <div><span style="color:var(--text-muted);">Nuevas (Insert):</span><br><strong style="color:#2563eb;">${(a.newRecords || 0).toLocaleString()}</strong></div>
        <div><span style="color:var(--text-muted);">Actualizadas (Cambios):</span><br><strong style="color:#d97706;">${updatedCount.toLocaleString()}</strong></div>
        <div><span style="color:var(--text-muted);">Sin cambios (Omitidas):</span><br><strong style="color:#64748b;">${unchangedCount.toLocaleString()}</strong></div>
        <div><span style="color:var(--text-muted);">Duplicados archivo:</span><br><strong style="color:#d97706;">${(c.internalDuplicates || 0).toLocaleString()}</strong></div>
${c.transferredCalls ? `<div title="Misma llamada (Session ID) repartida entre varios agentes: se conservan todos los tramos"><span style="color:var(--text-muted);">Tramos transferidos:</span><br><strong style="color:#2563eb;">${c.transferredCalls.toLocaleString()}</strong> <small style="color:var(--text-muted);">(${(c.transferredSessions || 0).toLocaleString()} llamadas)</small></div>` : ''}
        <div><span style="color:var(--text-muted);">Errores/Vacías desc.:</span><br><strong style="color:#ef4444;">${((c.emptyRows || 0) + (c.invalidDateRows || 0) + (c.missingKeyRows || 0)).toLocaleString()}</strong></div>
      </div>

      ${metricsBadges.length > 0 ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:var(--text);padding:8px 12px;background:var(--bg-card);border-radius:6px;border:1px solid var(--border);">${metricsBadges.join(' <span style="color:var(--border);">|</span> ')}</div>` : ''}

      ${alreadyUploadedBanner}
      ${missingHtml}
      ${mapperHtml}
      ${issuesHtml}
      ${previewHtml}

      <div id="etlUploadStatusOverlay" style="display:none;margin-top:16px;padding:16px;border-radius:10px;background:rgba(37,99,235,0.08);border:2px solid #2563eb;text-align:center;">
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;font-size:14.5px;font-weight:700;color:#2563eb;">
          <span style="display:inline-block;font-size:20px;animation:etlSpin360 1s linear infinite;">⏳</span>
          <span id="etlUploadStatusTitle">Subiendo y procesando datos en PostgreSQL... (0s)</span>
        </div>
        <div style="height:8px;width:100%;max-width:460px;margin:10px auto 6px;background:rgba(37,99,235,0.2);border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:100%;background:linear-gradient(90deg, #2563eb, #3b82f6, #2563eb);"></div>
        </div>
        <div style="font-size:12px;color:var(--text-muted);font-weight:600;">
          ⚠️ Por favor NO cierres esta ventana ni hagas clic de nuevo mientras finaliza la subida y el respaldo (Ctrl+Z).
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
        <button type="button" id="btnEtlCancelUpload" class="btn btn-ghost" onclick="resetEtlAnalysis()" style="padding:9px 16px;border:1px solid var(--border);">Cancelar</button>
        <button type="button" id="btnEtlConfirmUpload" class="btn btn-primary" onclick="confirmEtlUpload()" ${a.canUpload ? '' : 'disabled'} style="padding:9px 20px;font-weight:600;display:inline-flex;align-items:center;gap:8px;${a.canUpload ? '' : 'opacity:0.5;cursor:not-allowed;'}">
          ${confirmBtnLabel}
        </button>
      </div>
    </div>
  `;
}

async function analyzeEtlInput(keepCustomMap = false) {
  if (etlAnalyzingInFlight) return;
  if (!keepCustomMap) etlCustomColumnMap = {};
  const platform = document.getElementById('etlPlatform').value;
  const progressEl = document.getElementById('etlProgress');
  const resultCard = document.getElementById('etlResultCard');
  if (resultCard) resultCard.style.display = 'none';
  resetEtlAnalysis();

  if (etlInputMode === 'file') {
    if (!etlFilesQueue.length) {
      return showToast('Debes seleccionar al menos un archivo CSV, TSV o Excel (.xlsx) primero', 'error');
    }
    if (etlFilesQueue.some(it => !it.ready)) {
      return showToast('Espera un instante a que terminen de cargarse los archivos en memoria', 'warning');
    }
    etlAnalyzingInFlight = true;
    updateEtlAnalyzeButtonState('analyzing');
    if (progressEl) {
      progressEl.style.display = 'block';
      progressEl.innerHTML = `<span style="display:inline-block;margin-right:8px;animation:etlSpin360 1s linear infinite;">🔄</span> Analizando ${etlFilesQueue.length} ${etlFilesQueue.length === 1 ? 'archivo' : 'archivos en paralelo'}, verificando duplicados en PostgreSQL y agrupando totales por archivo...`;
    }
    try {
      const token = localStorage.getItem('crm_token') || '';
      const results = await Promise.all(etlFilesQueue.map(async (item) => {
        const itemPlat = etlFilesQueue.length === 1 ? platform : (item.platform || platform);
        const res = await fetch('/api/etl/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify({
            platform: itemPlat,
            filename: item.name,
            csvText: item.csvText,
            xlsxBase64: item.xlsxBase64,
            customColumnMap: item.customColumnMap || {}
          })
        });
        const data = await res.json();
        return { item, data };
      }));

      let anyOk = false;
      for (const { item, data } of results) {
        if (data && data.success) {
          anyOk = true;
          item.platform = data.platform || item.platform || platform;
          item.analysis = data;
          item.pendingPayload = {
            platform: item.platform,
            filename: item.name,
            csvText: item.csvText,
            xlsxBase64: item.xlsxBase64,
            customColumnMap: item.customColumnMap || {}
          };
        } else {
          showToast(`Error en ${item.name}: ${(data && data.error) || 'No se pudo analizar'}`, 'error');
        }
      }
      if (!anyOk) {
        updateEtlAnalyzeButtonState('idle');
        return;
      }
      etlActiveFileIdx = 0;
      updateEtlAnalyzeButtonState('analyzed');
      renderEtlMultiAnalysisView();
    } catch (err) {
      console.error('Error analyzing ETL batch:', err);
      updateEtlAnalyzeButtonState('idle');
      showToast('Error de conexión al analizar los archivos', 'error');
    } finally {
      etlAnalyzingInFlight = false;
      if (progressEl) progressEl.style.display = 'none';
    }
    return;
  }

  let inputData;
  try {
    inputData = await readEtlTextFromInput();
  } catch (err) {
    return showToast(err.message, 'error');
  }

  etlAnalyzingInFlight = true;
  updateEtlAnalyzeButtonState('analyzing');
  if (progressEl) {
    progressEl.style.display = 'block';
    progressEl.innerHTML = `<span style="display:inline-block;margin-right:8px;animation:etlSpin360 1s linear infinite;">🔄</span> Analizando columnas, verificando duplicados en PostgreSQL y agrupando totales...`;
  }

  try {
    const res = await fetch('/api/etl/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '')
      },
      body: JSON.stringify({
        platform,
        filename: inputData.filename,
        csvText: inputData.csvText,
        xlsxBase64: inputData.xlsxBase64,
        customColumnMap: etlCustomColumnMap
      })
    });
    const data = await res.json();
    if (!data.success) {
      updateEtlAnalyzeButtonState('idle');
      return showToast(data.error || 'Error analizando datos ETL', 'error');
    }
    etlPendingPayload = {
      platform: data.platform || platform,
      filename: inputData.filename,
      csvText: inputData.csvText,
      xlsxBase64: inputData.xlsxBase64,
      customColumnMap: etlCustomColumnMap
    };
    updateEtlAnalyzeButtonState('analyzed');
    renderEtlAnalysisCard(data);
  } catch (err) {
    console.error('Error analyzing ETL:', err);
    updateEtlAnalyzeButtonState('idle');
    showToast('Error de conexión al analizar datos', 'error');
  } finally {
    etlAnalyzingInFlight = false;
    if (progressEl) progressEl.style.display = 'none';
  }
}

window.confirmAllEtlUploads = async function() {
  if (etlUploadingInFlight) return;
  const uploadable = etlFilesQueue.filter(it => it.analysis && it.analysis.canUpload && !it.uploaded && it.pendingPayload);
  if (!uploadable.length) return showToast('No hay archivos pendientes listos para subir', 'warning');

  const progressEl = document.getElementById('etlProgress');
  const resultCard = document.getElementById('etlResultCard');
  const overlayEl = document.getElementById('etlUploadStatusOverlay');
  const overlayTitle = document.getElementById('etlUploadStatusTitle');
  if (resultCard) resultCard.style.display = 'none';
  if (overlayEl) overlayEl.style.display = 'block';

  etlUploadingInFlight = true;
  const currentActor = (typeof user === 'object' && user && (user.nombre || user.name || user.email)) || 'Administrador';
  const token = localStorage.getItem('crm_token') || '';
  const uploadedResults = [];

  try {
    for (let i = 0; i < uploadable.length; i++) {
      const item = uploadable[i];
      if (overlayTitle) {
        overlayTitle.textContent = `Subiendo archivo ${i + 1} de ${uploadable.length}: ${item.name}...`;
      }
      if (progressEl) {
        progressEl.style.display = 'block';
        progressEl.innerHTML = `<span style="display:inline-block;margin-right:8px;animation:etlSpin360 1s linear infinite;">🚀</span> Subiendo archivo ${i + 1}/${uploadable.length}: <strong>${item.name}</strong> a PostgreSQL...`;
      }
      const res = await fetch('/api/etl/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({ ...item.pendingPayload, uploadedBy: currentActor })
      });
      const data = await res.json();
      if (data && data.success) {
        item.uploaded = true;
        item.uploadResult = data;
        uploadedResults.push({ item, data });
      } else {
        showToast(`Error subiendo ${item.name}: ${(data && data.error) || 'Fallo'}`, 'error');
      }
    }

    if (uploadedResults.length > 0) {
      const totalInserted = uploadedResults.reduce((s, x) => s + (x.data.inserted || 0), 0);
      showToast(`Lote completado: ${uploadedResults.length} archivos subidos (${totalInserted.toLocaleString()} registros escritos en BD)`, 'success');
      const allDone = etlFilesQueue.every(it => it.uploaded || !(it.analysis && it.analysis.canUpload));
      if (allDone) {
        clearEtlSelectedFile();
      } else {
        renderEtlMultiAnalysisView();
      }
      if (resultCard) {
        const esc = (s) => typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? '').replace(/[&<>"]/g, '');
        resultCard.style.display = 'block';
        resultCard.innerHTML = `
          <div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:8px;padding:16px;margin-top:20px;text-align:left;">
            <strong style="color:var(--text);font-size:15px;">✅ Resultado de Subida por Lote (${uploadedResults.length} archivos procesados)</strong>
            <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
              ${uploadedResults.map(({ item, data }) => {
                const minD = data.dateRange?.min || '-';
                const maxD = data.dateRange?.max || '-';
                return `
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 12px;background:var(--bg-card);border:1px solid var(--border);border-radius:6px;font-size:12.5px;">
                    <div>
                      <strong>📄 ${esc(item.name)}</strong> <span style="color:var(--text-muted);">(${esc(data.platform)})</span> ·
                      Rango: <strong>${esc(minD)} al ${esc(maxD)}</strong> ·
                      Escritos en BD: <strong style="color:#16a34a;">${(data.inserted || 0).toLocaleString()}</strong>
                    </div>
                    ${data.historyId ? `<button type="button" class="btn btn-ghost" onclick="undoEtlUploadById(${data.historyId})" style="padding:3px 10px;font-size:11.5px;border:1px solid #ef4444;color:#ef4444;font-weight:600;">↩️ Deshacer #${data.historyId}</button>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }
      loadEtlHistory();
    }
  } catch (err) {
    console.error('Error uploading ETL batch:', err);
    showToast('Error de conexión durante la subida por lote', 'error');
  } finally {
    etlUploadingInFlight = false;
    if (progressEl) progressEl.style.display = 'none';
    if (overlayEl) overlayEl.style.display = 'none';
  }
};

async function confirmEtlUpload() {
  if (etlUploadingInFlight) return;
  if (!etlPendingPayload) return showToast('Primero debes analizar los datos', 'error');
  const progressEl = document.getElementById('etlProgress');
  const resultCard = document.getElementById('etlResultCard');
  const confirmBtn = document.getElementById('btnEtlConfirmUpload');
  const cancelBtn = document.getElementById('btnEtlCancelUpload');
  const overlayEl = document.getElementById('etlUploadStatusOverlay');
  const overlayTitle = document.getElementById('etlUploadStatusTitle');
  if (resultCard) resultCard.style.display = 'none';

  etlUploadingInFlight = true;
  const origBtnHtml = confirmBtn ? confirmBtn.innerHTML : '';
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.style.opacity = '0.7';
    confirmBtn.style.cursor = 'wait';
    confirmBtn.innerHTML = `<span style="display:inline-block;animation:etlSpin360 1s linear infinite;">⏳</span> Subiendo datos a PostgreSQL... Por favor espera`;
  }
  if (cancelBtn) cancelBtn.disabled = true;
  if (overlayEl) overlayEl.style.display = 'block';

  const tStart = Date.now();
  const timerId = setInterval(() => {
    const sec = Math.floor((Date.now() - tStart) / 1000);
    if (overlayTitle) {
      overlayTitle.textContent = `Subiendo y procesando datos en PostgreSQL... (${sec}s transcurridos)`;
    }
  }, 1000);

  const beforeUnloadHandler = (e) => {
    e.preventDefault();
    e.returnValue = 'Hay una subida ETL en progreso. Si sales ahora podrías interrumpir la carga.';
    return e.returnValue;
  };
  window.addEventListener('beforeunload', beforeUnloadHandler);

  if (progressEl) {
    progressEl.style.display = 'block';
    progressEl.innerHTML = `<span style="display:inline-block;margin-right:8px;animation:etlSpin360 1s linear infinite;">🚀</span> Insertando, actualizando y guardando punto de restauración (Ctrl+Z) en PostgreSQL...`;
  }

  try {
    const currentActor = (typeof user === 'object' && user && (user.nombre || user.name || user.email)) || 'Administrador';
    const res = await fetch('/api/etl/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '')
      },
      body: JSON.stringify({ ...etlPendingPayload, uploadedBy: currentActor })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`ETL completado: ${(data.processed || 0).toLocaleString()} registros válidos (${(data.inserted || 0).toLocaleString()} escritos en BD)`, 'success');
      if (etlInputMode === 'file' && etlFilesQueue.length > 1) {
        const activeItem = etlFilesQueue[etlActiveFileIdx];
        if (activeItem) {
          activeItem.uploaded = true;
          activeItem.uploadResult = data;
        }
        const allDone = etlFilesQueue.every(it => it.uploaded || !(it.analysis && it.analysis.canUpload));
        if (allDone) {
          clearEtlSelectedFile();
        } else {
          const nextIdx = etlFilesQueue.findIndex(it => !it.uploaded && it.analysis && it.analysis.canUpload);
          if (nextIdx >= 0) etlActiveFileIdx = nextIdx;
          renderEtlMultiAnalysisView();
        }
      } else {
        clearEtlSelectedFile();
      }
      if (resultCard) {
        resultCard.style.display = 'block';
        const minD = data.dateRange && data.dateRange.min ? data.dateRange.min : '-';
        const maxD = data.dateRange && data.dateRange.max ? data.dateRange.max : '-';
        const durSec = ((data.durationMs || 0) / 1000).toFixed(1);
        resultCard.innerHTML = `
          <div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:8px;padding:16px;margin-top:20px;text-align:left;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
              <div>
                <strong style="color:var(--text);font-size:15px;">Resultado de Ingesta ETL</strong>
                <span style="margin-left:8px;background:rgba(34,197,94,0.15);color:#16a34a;font-size:12px;font-weight:600;padding:2px 8px;border-radius:4px;">Éxito · Guardado en Historial (30 días)</span>
              </div>
              ${data.historyId ? `<button type="button" class="btn btn-ghost" onclick="undoEtlUploadById(${data.historyId})" style="padding:5px 12px;font-size:12px;border:1px solid #ef4444;color:#ef4444;font-weight:600;">↩️ Deshacer esta carga (Ctrl + Z)</button>` : ''}
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:12px;font-size:13px;">
              <div><span style="color:var(--text-muted);">Plataforma:</span><br><strong>${data.platform}</strong></div>
              <div><span style="color:var(--text-muted);">Filas leídas:</span><br><strong>${(data.totalRows || 0).toLocaleString()}</strong></div>
              <div><span style="color:var(--text-muted);">Válidas en archivo:</span><br><strong>${(data.processed || 0).toLocaleString()}</strong></div>
              <div><span style="color:var(--text-muted);">Nuevas + Actualizadas:</span><br><strong style="color:#16a34a;">${(data.inserted || 0).toLocaleString()}</strong></div>
              <div><span style="color:var(--text-muted);">Rango Fechas:</span><br><strong>${minD} al ${maxD}</strong></div>
              <div><span style="color:var(--text-muted);">Tiempo:</span><br><strong>${durSec}s</strong></div>
            </div>
          </div>
        `;
      }
      const pasteInput = document.getElementById('etlPasteText');
      if (pasteInput) pasteInput.value = '';
      loadEtlHistory();
    } else {
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.style.opacity = '1';
        confirmBtn.style.cursor = 'pointer';
        confirmBtn.innerHTML = origBtnHtml;
      }
      if (cancelBtn) cancelBtn.disabled = false;
      if (overlayEl) overlayEl.style.display = 'none';
      showToast(data.error || 'Error procesando archivo ETL', 'error');
    }
  } catch (err) {
    console.error('Error uploading ETL:', err);
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.style.opacity = '1';
      confirmBtn.style.cursor = 'pointer';
      confirmBtn.innerHTML = origBtnHtml;
    }
    if (cancelBtn) cancelBtn.disabled = false;
    if (overlayEl) overlayEl.style.display = 'none';
    showToast('Error de conexión al subir datos', 'error');
  } finally {
    clearInterval(timerId);
    window.removeEventListener('beforeunload', beforeUnloadHandler);
    etlUploadingInFlight = false;
    if (progressEl) progressEl.style.display = 'none';
  }
}

async function loadEtlHistory() {
  const box = document.getElementById('etlHistoryCard');
  if (!box) return;
  try {
    const res = await fetch('/api/etl/history?limit=30', {
      headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '') }
    });
    if (!res.ok) return;
    const data = await res.json();
    const list = (data && Array.isArray(data.history)) ? data.history : [];
    const esc = (s) => typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? '').replace(/[&<>"]/g, '');
    const platNames = { google_ads: 'Google Ads', fastgem: 'Fastgem Ventas', ringcentral: 'RingCentral', leads_fastgem: 'Fastgem Leads', meta: 'Meta Ads' };

    if (!list.length) {
      box.innerHTML = `
        <div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:10px;padding:14px 16px;text-align:left;">
          <div style="font-weight:700;font-size:14px;color:var(--text);display:flex;align-items:center;justify-content:space-between;">
            <span>🕒 Historial de Cargas y Cambios ETL — Últimos 30 días / 30 versiones · Restauración (Ctrl + Z)</span>
            <span style="font-size:12px;font-weight:500;color:var(--text-muted);">0 cargas registradas aún</span>
          </div>
          <div style="margin-top:8px;font-size:12.5px;color:var(--text-muted);">
            Cada vez que confirmes y subas un archivo ETL, aparecerá aquí quién realizó la carga, cuántos registros nuevos o actualizados se guardaron y el botón <strong>↩️ Deshacer (Ctrl + Z)</strong> para revertir los cambios en PostgreSQL.
          </div>
        </div>
      `;
      return;
    }

    box.innerHTML = `
      <details open style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:10px;padding:14px 16px;text-align:left;">
        <summary style="cursor:pointer;font-weight:700;font-size:14px;color:var(--text);display:flex;align-items:center;justify-content:space-between;">
          <span>🕒 Historial de Cargas y Cambios ETL — Últimos 30 días / 30 versiones (${list.length}) · Restauración (Ctrl + Z)</span>
          <span style="font-size:12px;font-weight:500;color:var(--text-muted);">Clic para plegar/desplegar</span>
        </summary>
        <div style="margin-top:12px;max-height:300px;overflow:auto;border:1px solid var(--border);border-radius:8px;background:var(--bg-card);">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="position:sticky;top:0;background:var(--bg-secondary);border-bottom:1px solid var(--border);">
              <tr>
                <th style="padding:8px 10px;text-align:left;">#</th>
                <th style="padding:8px 10px;text-align:left;">Fecha / Hora</th>
                <th style="padding:8px 10px;text-align:left;">Realizado por</th>
                <th style="padding:8px 10px;text-align:left;">Plataforma</th>
                <th style="padding:8px 10px;text-align:left;">Archivo</th>
                <th style="padding:8px 10px;text-align:left;">Rango</th>
                <th style="padding:8px 10px;text-align:right;">Nuevos</th>
                <th style="padding:8px 10px;text-align:right;">Actualizados</th>
                <th style="padding:8px 10px;text-align:center;">Acción (Ctrl+Z)</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(h => {
                const dt = h.created_at ? new Date(h.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '-';
                const rng = (h.date_min && h.date_max) ? `${h.date_min} → ${h.date_max}` : '-';
                const author = h.uploaded_by || 'Administrador';
                const undoneLabel = h.undone_by ? `Revertida por ${esc(h.undone_by)}` : 'Revertida';
                return `
                  <tr style="border-bottom:1px solid var(--border-light);${h.undone ? 'opacity:0.55;' : ''}">
                    <td style="padding:6px 10px;font-weight:600;">#${h.id}</td>
                    <td style="padding:6px 10px;white-space:nowrap;">${esc(dt)}</td>
                    <td style="padding:6px 10px;white-space:nowrap;font-weight:600;color:var(--text);">👤 ${esc(author)}</td>
                    <td style="padding:6px 10px;font-weight:600;">${esc(platNames[h.platform] || h.platform)}</td>
                    <td style="padding:6px 10px;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(h.filename)}">${esc(h.filename)}</td>
                    <td style="padding:6px 10px;white-space:nowrap;">${esc(rng)}</td>
                    <td style="padding:6px 10px;text-align:right;color:#2563eb;font-weight:600;">${Number(h.new_rows || 0).toLocaleString()}</td>
                    <td style="padding:6px 10px;text-align:right;color:#d97706;font-weight:600;">${Number(h.updated_rows || 0).toLocaleString()}</td>
                    <td style="padding:6px 10px;text-align:center;">
                      ${h.undone
                        ? `<span style="font-size:11px;color:var(--text-muted);font-weight:600;">${undoneLabel}</span>`
                        : `<button type="button" class="btn btn-ghost" onclick="undoEtlUploadById(${h.id})" style="padding:3px 9px;font-size:11.5px;border:1px solid #ef4444;color:#ef4444;font-weight:600;">↩️ Deshacer</button>`}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </details>
    `;
  } catch (e) {
    console.warn('No se pudo cargar historial ETL:', e);
  }
}

window.undoEtlUploadById = async function(historyId) {
  if (!confirm(`¿Seguro que deseas deshacer (Ctrl + Z) la carga ETL #${historyId}? Se eliminarán los registros nuevos de esa carga y se restaurarán los registros modificados a su versión anterior en PostgreSQL.`)) return;
  try {
    const res = await fetch(`/api/etl/undo/${historyId}`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '') }
    });
    const data = await res.json();
    if (!data.success) {
      return showToast(data.error || 'No se pudo revertir la carga ETL', 'error');
    }
    showToast(`Carga #${historyId} revertida: ${(data.restoredRows || 0).toLocaleString()} filas restauradas al estado anterior`, 'success');
    loadEtlHistory();
  } catch (err) {
    showToast('Error de conexión al revertir carga ETL', 'error');
  }
};
setTimeout(loadEtlHistory, 800);

function uploadEtlData() {
  return analyzeEtlInput();
}

// ==========================================
// MKT DASHBOARD LOGIC (V5 - PIXEL-PERFECT HUB REDESIGN)
// ==========================================

// Chart instances
let mktLineChartInstance = null;
window.mktCardDonutInstances = window.mktCardDonutInstances || {};
let mktSec6HourChartInst = null;

// State management
window.mktActiveSectionCards = window.mktActiveSectionCards || { 2: [], 3: [], 4: [], 5: [] };
window.mktSec1SelectedKpis = ['ventas', 'llamadas'];
window.mktDesgloseActive = false;
window.mktGranularity = 'day';
window.mktGroupIsCampana = true;
window.mktSec6Kpi = 'ventas';
window.mktSec6View = 'day';
window.mktSec6Sort = 'chrono';
window.mktSec6IsAvg = false;
window.mktSec6Data = null;

// Complete 13-KPI Dictionary (Sections 1 through 6)
const MKT_METRICS = {
    ventas:            { label: 'Ventas',               key: 'ventas',            unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    llamadas:          { label: 'Llamadas',             key: 'llamadas',          unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    costo:             { label: 'Costo',                key: 'costo',             unit: 'curr', isCurrency: true,  isPercent: false, isInverseGood: true },
    cpc:               { label: 'CPC',                  key: 'cpc',               unit: 'curr', isCurrency: true,  isPercent: false, isInverseGood: true },
    costo_llamada:     { label: 'Costo / llamada',      key: 'costo_llamada',     unit: 'curr', isCurrency: true,  isPercent: false, isInverseGood: true },
    costo_venta:       { label: 'Costo / venta',        key: 'costo_venta',       unit: 'curr', isCurrency: true,  isPercent: false, isInverseGood: true },
    contestadas:       { label: 'Llamadas contestadas', key: 'contestadas',       unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    perdidas:          { label: 'Llamadas perdidas',    key: 'perdidas',          unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: true },
    porc_contestacion: { label: '% Contestación',       key: 'porc_contestacion', unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    impresiones:       { label: 'Impresiones',          key: 'impresiones',       unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    clics:             { label: 'Clics',                key: 'clics',             unit: 'num',  isCurrency: false, isPercent: false, isInverseGood: false },
    ctr:               { label: '% CTR',                key: 'ctr',               unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false },
    conv:              { label: '% Conversión',         key: 'conv',              unit: 'pct',  isCurrency: false, isPercent: true,  isInverseGood: false }
};

const MKT_BLUE_PALETTE = [
    '#1e3a8a', '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#0284c7', '#0ea5e9', '#38bdf8'
];

// Formatting Utilities
function formatMktMoney(val) {
    const n = Number(val) || 0;
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMktNumber(val) {
    const n = Number(val) || 0;
    return n.toLocaleString('en-US');
}

function formatMktPercent(val) {
    const n = Number(val) || 0;
    return n.toFixed(1) + '%';
}

function getMktDeltaBadge(curr, prev, isInverseGood) {
    const c = Number(curr) || 0;
    const p = Number(prev) || 0;
    if (p === 0) {
        if (c === 0) return '<span class="mkt-delta-badge neutral">-</span>';
        return '<span class="mkt-delta-badge neutral" style="font-size:10px;">sin datos anteriores</span>';
    }
    const diff = c - p;
    const pct = Math.abs((diff / p) * 100).toFixed(1);
    const isUp = diff > 0;
    const isGood = isInverseGood ? !isUp : isUp;
    const cls = isGood ? 'positive' : 'negative';
    const arrow = isUp ? '↑' : '↓';
    return `<span class="mkt-delta-badge ${cls}">${arrow} ${pct}%</span>`;
}

function setElementText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

function setElementHTML(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
}

function getWeekNumber(d) {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    return Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
}

// --------------------------------------------------------------------------
// Navigation & Tab Switching
// --------------------------------------------------------------------------
function switchMktViewTab(tabKey) {
    setHubRouteHash(`marketing/${tabKey}`);
    document.querySelectorAll('#mktNavHeader .mkt-nav-tab').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabKey);
    });

    // Sincronizar sub-items en el panel lateral izquierdo
    document.querySelectorAll('#navMktSubList .nav-sub-item').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-subtab') === tabKey);
    });
    if (typeof window.updateMktNavResponsive === 'function') window.updateMktNavResponsive();

    const mktContainer = document.getElementById('mktMarketingContainer');
    const emailContainer = document.getElementById('mktEmailContainer');
    const pendingView = document.getElementById('mktPendingTabView');
    const dynamicContainer = document.getElementById('mktHubDynamicContainer');
    const builderContainer = document.getElementById('mktBuilderContainer');
    const pendingTitle = document.getElementById('mktPendingTabTitle');
    const pendingDesc = document.getElementById('mktPendingTabDesc');

    if (builderContainer) builderContainer.style.display = 'none';
    // Lip: "Costo de Gemini" (public/secciones/lip/js/lip.js). Su acceso lo decide Lip, no los permisos de dashboards.
    const lipCostos = document.getElementById('mktLipCostosContainer');
    if (lipCostos) lipCostos.style.display = tabKey === 'lipCostos' ? 'block' : 'none';
    if (tabKey === 'lipCostos') {
        [mktContainer, emailContainer, pendingView, dynamicContainer].forEach(c => { if (c) c.style.display = 'none'; });
        if (window.Lip) window.Lip.abrirCostos();
        return;
    }
    if (window.DashboardBuilder && window.DashboardBuilder.isCustomTab(tabKey)) {
        if (mktContainer) mktContainer.style.display = 'none';
        if (emailContainer) emailContainer.style.display = 'none';
        if (pendingView) pendingView.style.display = 'none';
        if (dynamicContainer) dynamicContainer.style.display = 'none';
        window.DashboardBuilder.openPageByTabKey(tabKey);
        return;
    }

    if (window.HubDashboardManager && window.HubDashboardManager.isDynamicTab(tabKey)) {
        if (mktContainer) mktContainer.style.display = 'none';
        if (emailContainer) emailContainer.style.display = 'none';
        if (pendingView) pendingView.style.display = 'none';
        if (dynamicContainer) dynamicContainer.style.display = 'block';
        window.HubDashboardManager.loadSection(tabKey);
    } else if (tabKey === 'marketing') {
        if (mktContainer) mktContainer.style.display = 'block';
        if (emailContainer) emailContainer.style.display = 'none';
        if (pendingView) pendingView.style.display = 'none';
        if (dynamicContainer) dynamicContainer.style.display = 'none';
        renderMktDashboard();
    } else if (tabKey === 'email') {
        if (mktContainer) mktContainer.style.display = 'none';
        if (pendingView) pendingView.style.display = 'none';
        if (dynamicContainer) dynamicContainer.style.display = 'none';
        if (emailContainer) emailContainer.style.display = 'block';
        if (typeof window.renderEmailDashboard === 'function') {
            window.renderEmailDashboard();
        }
    } else {
        if (mktContainer) mktContainer.style.display = 'none';
        if (emailContainer) emailContainer.style.display = 'none';
        if (dynamicContainer) dynamicContainer.style.display = 'none';
        if (pendingView) pendingView.style.display = 'block';
        const tabTitles = {
            metas: 'Metas'
        };
        if (pendingTitle) pendingTitle.textContent = 'Vista: ' + (tabTitles[tabKey] || tabKey);
        if (pendingDesc) pendingDesc.textContent = 'Esta sección (Metas) está en desarrollo para el Tablero HUB. Puedes volver a Marketing en cualquier momento.';
    }
    if (window.DashboardBuilder && typeof window.DashboardBuilder.applyInPlaceForTab === 'function') {
        window.DashboardBuilder.applyInPlaceForTab(tabKey);
    }
}
window.switchMktViewTab = switchMktViewTab;

window.navigateToMktSubTab = function(tabKey) {
    // showSection('marketing') abre, 50 ms después, la pestaña que esté activa en ese momento.
    // Por eso se marca primero la pestaña pedida: si no, se abría la anterior (casi siempre Marketing).
    document.querySelectorAll('#mktNavHeader .mkt-nav-tab').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabKey);
    });
    showSection('marketing');
    const wrap = document.getElementById('wrapNavMarketing');
    if (wrap) wrap.classList.add('open');
    switchMktViewTab(tabKey);
    if (window.innerWidth <= 900 && typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
};

window.toggleNavMarketingAccordion = function(event) {
    const wrap = document.getElementById('wrapNavMarketing');
    const mktSec = document.getElementById('sectionMarketing');
    const isMktVisible = mktSec && mktSec.style.display !== 'none';
    if (!isMktVisible) {
        showSection('marketing');
        if (wrap) wrap.classList.add('open');
    } else {
        if (wrap) wrap.classList.toggle('open');
    }
};

window.navigateToCruceSubTab = function(tabId) {
    showSection('cruceDatos');
    const wrap = document.getElementById('wrapNavCruceDatos');
    if (wrap) wrap.classList.add('open');
    switchConfigTab(tabId);
    if (window.innerWidth <= 900 && typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
};

window.toggleNavCruceDatosAccordion = function(event) {
    const wrap = document.getElementById('wrapNavCruceDatos');
    const cruceSec = document.getElementById('sectionCruceDatos');
    const isVisible = cruceSec && cruceSec.style.display !== 'none';
    if (!isVisible) {
        showSection('cruceDatos');
        if (wrap) wrap.classList.add('open');
    } else {
        if (wrap) wrap.classList.toggle('open');
    }
};

window.applyUserDashboardPermissions = function() {
    const cur = (typeof getUser === 'function' ? getUser() : null) || {};
    const defaultSecs = ['marketing', 'teamSales', 'metas', 'fastgem', 'fastgemLeads', 'leadsMeta', 'ringCentral', 'email'];
    const dashMenuMap = {
        marketing: 'dash_marketing',
        teamSales: 'dash_team_sales',
        metas: 'dash_metas',
        fastgem: 'dash_fastgem',
        fastgemLeads: 'dash_fastgem_leads',
        leadsMeta: 'dash_meta_leads',
        ringCentral: 'dash_ring_central',
        email: 'dash_email'
    };
    let allowed;
    if (window._userEffectivePerms) {
        allowed = Object.keys(dashMenuMap).filter(tabKey => !!window._userEffectivePerms[dashMenuMap[tabKey]]?.allowed);
    } else {
        allowed = Array.isArray(cur.mkt_dashboard_secciones) && cur.mkt_dashboard_secciones.length > 0
            ? cur.mkt_dashboard_secciones
            : defaultSecs;
    }

    // "Costo de Gemini" (lipCostos) no entra aquí: lo muestra u oculta lip.js según su propio acceso.
    const deLip = (tab) => tab === 'lipCostos';

    // 1. Mostrar/ocultar pestañas en el dashboard
    document.querySelectorAll('#mktNavHeader .mkt-nav-tabs .mkt-nav-tab').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        if (tab && !deLip(tab)) {
            btn.style.display = allowed.includes(tab) ? '' : 'none';
        }
    });

    // 2. Mostrar/ocultar opciones en el panel lateral izquierdo
    document.querySelectorAll('#navMktSubList .nav-sub-item').forEach(btn => {
        const tab = btn.getAttribute('data-subtab');
        if (tab && !deLip(tab)) {
            btn.style.display = allowed.includes(tab) ? 'flex' : 'none';
        }
    });

    // 3. Si la pestaña activa actual quedó oculta, cambiar a la primera permitida
    const activeTab = document.querySelector('#mktNavHeader .mkt-nav-tabs .mkt-nav-tab.active')?.getAttribute('data-tab');
    if (activeTab && !deLip(activeTab) && !allowed.includes(activeTab) && allowed.length > 0) {
        switchMktViewTab(allowed[0]);
    }
    if (typeof window.updateMktNavResponsive === 'function') window.updateMktNavResponsive();
};

window.scrollMktNavTabs = function(delta) {
    const tabs = document.getElementById('mktNavTabs');
    if (tabs) tabs.scrollBy({ left: delta, behavior: 'smooth' });
};

window.toggleMktNavDropdown = function(ev) {
    if (ev) ev.stopPropagation();
    const menu = document.getElementById('mktNavDropdownMenu');
    if (!menu) return;
    const isOpen = menu.style.display === 'flex';
    if (isOpen) {
        menu.style.display = 'none';
        return;
    }
    const buttons = Array.from(document.querySelectorAll('#mktNavTabs .mkt-nav-tab')).filter(b => b.style.display !== 'none');
    menu.innerHTML = buttons.map(b => {
        const tab = b.getAttribute('data-tab');
        const active = b.classList.contains('active');
        return `<button type="button" class="mkt-nav-dropdown-item ${active ? 'active' : ''}" onclick="switchMktViewTab('${escHtml(tab)}'); document.getElementById('mktNavDropdownMenu').style.display='none';">${escHtml(b.textContent.trim())}</button>`;
    }).join('');
    menu.style.display = 'flex';
};

window.updateMktNavResponsive = function() {
    const wrap = document.getElementById('mktNavTabsWrap');
    const tabs = document.getElementById('mktNavTabs');
    const label = document.getElementById('mktNavDropdownLabel');
    if (!wrap || !tabs) return;
    const activeBtn = tabs.querySelector('.mkt-nav-tab.active');
    if (label && activeBtn) label.textContent = activeBtn.textContent.trim();

    wrap.classList.remove('is-compact', 'is-overflow');
    const avail = wrap.parentElement ? wrap.parentElement.clientWidth : window.innerWidth;
    if (window.innerWidth <= 540 || avail < 360) {
        wrap.classList.add('is-compact');
        return;
    }
    if (tabs.scrollWidth > tabs.clientWidth + 2) {
        wrap.classList.add('is-overflow');
    }
};

(function initMktNavHeaderEnhancements() {
    const syncSourceToHeader = () => {
        const src = document.querySelector('#sectionMarketing #sourceBadge');
        const hdr = document.getElementById('mktLastUpdatedBadge');
        if (!src || !hdr) return;
        const txt = (src.textContent || '').trim();
        if (txt && !src.classList.contains('sample')) {
            if (hdr.innerHTML !== src.innerHTML) hdr.innerHTML = src.innerHTML;
            if (hdr.title !== (src.title || '')) hdr.title = src.title || '';
            if (hdr.style.display !== 'inline-flex') hdr.style.display = 'inline-flex';
        } else if (hdr.style.display !== 'none') {
            hdr.style.display = 'none';
        }
    };
    if (typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver(() => syncSourceToHeader());
        ['mktMarketingContainer', 'mktHubDynamicContainer'].forEach(cid => {
            const el = document.getElementById(cid);
            if (el) obs.observe(el, { childList: true, subtree: true, characterData: true });
        });
    }
    const hdrEl = document.getElementById('mktNavHeader');
    if (hdrEl && typeof ResizeObserver !== 'undefined') {
        const rObs = new ResizeObserver(() => window.updateMktNavResponsive());
        rObs.observe(hdrEl);
    }
    window.addEventListener('resize', () => window.updateMktNavResponsive());
    document.addEventListener('click', (e) => {
        const menu = document.getElementById('mktNavDropdownMenu');
        const dd = e.target && e.target.closest && e.target.closest('.mkt-nav-dropdown');
        if (menu && menu.style.display === 'flex' && !dd) menu.style.display = 'none';
    });
    setTimeout(window.updateMktNavResponsive, 150);
})();

function refreshMktData(btn) {
    const icon = document.getElementById('mktRefreshIcon');
    if (icon) {
        icon.style.transform = 'rotate(360deg)';
        setTimeout(() => icon.style.transform = 'rotate(0deg)', 600);
    }
    const activeTab = document.querySelector('#mktNavHeader .mkt-nav-tab.active')?.getAttribute('data-tab');
    if (activeTab === 'email' && typeof window.syncAndRenderEmailDashboard === 'function') {
        window.syncAndRenderEmailDashboard();
        return;
    }
    if (activeTab === 'lipCostos' && window.Lip) {
        window.Lip.abrirCostos();
        return;
    }
    if (window.HubDashboardManager && window.HubDashboardManager.isDynamicTab(activeTab)) {
        window.HubDashboardManager.refreshCurrentSection();
        return;
    }
    renderMktDashboard();
}

// --------------------------------------------------------------------------
// Filter Bar Logic
// --------------------------------------------------------------------------
function toggleMktPeriodPicker(e) {
    if (e) e.stopPropagation();
    const dp = document.getElementById('mktPeriodPickerDropdown');
    const btn = document.getElementById('mktPeriodPickerBtn');
    if (!dp) return;
    const isOpening = dp.style.display !== 'block';

    document.querySelectorAll('.mkt-multi-panel').forEach(p => p.style.display = 'none');
    document.querySelectorAll('.mkt-multi-btn').forEach(b => b.classList.remove('open'));

    if (isOpening) {
        dp.style.display = 'block';
        if (btn) btn.classList.add('open');
    } else {
        dp.style.display = 'none';
        if (btn) btn.classList.remove('open');
    }
}

function mktSetQuickDate(preset) {
    const now = new Date();
    let from, to;
    let label = 'Personalizado';

    if (preset === 'today') {
        from = to = now.toISOString().split('T')[0];
        label = 'Hoy';
    } else if (preset === 'yesterday') {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        from = to = y.toISOString().split('T')[0];
        label = 'Ayer';
    } else if (preset === '7') {
        const d = new Date(now);
        d.setDate(d.getDate() - 7);
        from = d.toISOString().split('T')[0];
        to = now.toISOString().split('T')[0];
        label = 'Últimos 7 días';
    } else if (preset === '14') {
        const d = new Date(now);
        d.setDate(d.getDate() - 14);
        from = d.toISOString().split('T')[0];
        to = now.toISOString().split('T')[0];
        label = 'Últimos 14 días';
    } else if (preset === '30') {
        const d = new Date(now);
        d.setDate(d.getDate() - 30);
        from = d.toISOString().split('T')[0];
        to = now.toISOString().split('T')[0];
        label = 'Últimos 30 días';
    } else if (preset === 'month_to_yesterday') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        from = start.toISOString().split('T')[0];
        to = y.toISOString().split('T')[0];
        label = 'Mes en curso (hasta ayer)';
    } else if (preset === '90') {
        const d = new Date(now);
        d.setDate(d.getDate() - 90);
        from = d.toISOString().split('T')[0];
        to = now.toISOString().split('T')[0];
        label = 'Trimestre';
    } else if (preset === 'year') {
        const start = new Date(now.getFullYear(), 0, 1);
        from = start.toISOString().split('T')[0];
        to = now.toISOString().split('T')[0];
        label = 'Anual';
    } else if (preset === 'all') {
        from = '2024-01-01';
        to = now.toISOString().split('T')[0];
        label = 'Origen';
    }

    const fromEl = document.getElementById('mktFilterFrom');
    const toEl = document.getElementById('mktFilterTo');
    const btnLabel = document.getElementById('mktPeriodBtnLabel');
    if (fromEl) fromEl.value = from;
    if (toEl) toEl.value = to;
    if (btnLabel) btnLabel.textContent = label;

    document.querySelectorAll('.mkt-date-opt').forEach(b => b.classList.remove('active'));
    const optBtn = document.querySelector(`.mkt-date-opt[data-preset="${preset}"]`);
    if (optBtn) optBtn.classList.add('active');

    // Update Section 1 quick pills
    document.querySelectorAll('.mkt-quick-range-pill').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-range') === preset);
    });

    const dp = document.getElementById('mktPeriodPickerDropdown');
    const btn = document.getElementById('mktPeriodPickerBtn');
    if (dp) dp.style.display = 'none';
    if (btn) btn.classList.remove('open');

    renderMktDashboard();
}

function mktApplyCustomDate() {
    const fromEl = document.getElementById('mktFilterFrom');
    const toEl = document.getElementById('mktFilterTo');
    const btnLabel = document.getElementById('mktPeriodBtnLabel');
    if (fromEl && toEl && fromEl.value && toEl.value) {
        if (btnLabel) btnLabel.textContent = `${fromEl.value} ~ ${toEl.value}`;
        const dp = document.getElementById('mktPeriodPickerDropdown');
        const btn = document.getElementById('mktPeriodPickerBtn');
        if (dp) dp.style.display = 'none';
        if (btn) btn.classList.remove('open');
        renderMktDashboard();
    }
}

function mktSetGroupMode(isCampana) {
    window.mktGroupIsCampana = isCampana;
    const bCta = document.getElementById('mktBtnOptCuenta') || document.getElementById('mktGroupOptCuenta');
    const bCmp = document.getElementById('mktBtnOptCampana') || document.getElementById('mktGroupOptCampana');
    if (bCta) {
        bCta.classList.toggle('active', !isCampana);
        bCta.style.background = !isCampana ? '#111827' : 'transparent';
        bCta.style.color = !isCampana ? '#ffffff' : '#64748b';
    }
    if (bCmp) {
        bCmp.classList.toggle('active', isCampana);
        bCmp.style.background = isCampana ? '#111827' : 'transparent';
        bCmp.style.color = isCampana ? '#ffffff' : '#64748b';
    }

    const s1Title = document.getElementById('mktSec1Title');
    const dBtn = document.getElementById('mktDesgloseBtnText');
    if (s1Title) s1Title.textContent = isCampana ? 'Métricas por campaña' : 'Métricas por cuenta';
    if (dBtn) dBtn.textContent = isCampana ? 'Desglose por campaña' : 'Desglose por cuenta';

    renderMktDashboard();
}

function mktResetAllFilters() {
    document.querySelectorAll('.mkt-multi-dd .options-list input[type="checkbox"]').forEach(cb => cb.checked = false);
    ['mktFilterCuentaDD', 'mktFilterCampanaDD', 'mktFilterMedioDD', 'mktFilterTipoCampanaDD'].forEach(id => {
        updateMktMultiBadge(id);
        sortAndPinMktOptions(id);
    });
    mktSetQuickDate('month_to_yesterday');
}

// --------------------------------------------------------------------------
// Section 1: Timeline & Desglose
// --------------------------------------------------------------------------
function toggleMktDesglose() {
    window.mktDesgloseActive = !window.mktDesgloseActive;
    const btn = document.getElementById('mktDesgloseBtn');
    if (btn) {
        btn.classList.toggle('active', window.mktDesgloseActive);
        btn.style.color = window.mktDesgloseActive ? '#16a34a' : '#64748b';
    }
    if (window.mktDesgloseActive && window.mktSec1SelectedKpis.length > 1) {
        window.mktSec1SelectedKpis = [window.mktSec1SelectedKpis[0]];
    }
    updateMktSec1KpiIndicators();
    renderTimelineChartOnly();
}

function toggleMktSec1Kpi(kpi) {
    const list = window.mktSec1SelectedKpis;
    if (window.mktDesgloseActive) {
        window.mktSec1SelectedKpis = [kpi];
    } else {
        const idx = list.indexOf(kpi);
        if (idx !== -1) {
            if (list.length > 1) list.splice(idx, 1);
        } else {
            if (list.length >= 2) list.shift();
            list.push(kpi);
        }
    }
    updateMktSec1KpiIndicators();
    renderTimelineChartOnly();
}

function updateMktSec1KpiIndicators() {
    const selected = window.mktSec1SelectedKpis;
    document.querySelectorAll('#mktSec1KpiList .mkt-kpi-item').forEach(el => {
        const kpi = el.getAttribute('data-kpi');
        const idx = selected.indexOf(kpi);
        el.classList.remove('primary', 'secondary', 'blocked', 'dimmed', 'selected');
        if (window.mktDesgloseActive) {
            if (idx === 0) {
                el.classList.add('primary', 'selected');
            } else {
                el.classList.add('dimmed');
            }
        } else {
            if (idx === 0) el.classList.add('primary');
            else if (idx === 1) el.classList.add('secondary');
            else if (selected.length >= 2) el.classList.add('blocked');
        }
    });
}

function changeMktGranularity(granularity) {
    window.mktGranularity = granularity;
    renderTimelineChartOnly();
}

function formatMktDayLabel(ds, allDates) {
    const parts = ds.split('-');
    if (parts.length !== 3) return ds;
    const year = parseInt(parts[0], 10);
    const monthIdx = parseInt(parts[1], 10) - 1;
    const day = parts[2];
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const monthName = months[monthIdx] || parts[1];

    const currentYear = new Date().getFullYear();
    const years = (allDates || []).map(d => parseInt(d.split('-')[0], 10));
    const uniqueYears = [...new Set(years)];
    const hasDifferentYear = uniqueYears.some(y => y !== currentYear) || uniqueYears.length > 1;

    return hasDifferentYear ? `${year}-${monthName}-${day}` : `${monthName}-${day}`;
}

function exportMktTimelineCSV() {
    const timelineMap = window.mktTimelineMap || {};
    const dates = Object.keys(timelineMap).sort();
    const headers = ['Fecha', 'Ventas', 'Llamadas', 'Costo', 'CPC', 'Costo_Llamada', 'Costo_Venta', 'Contestadas', 'Perdidas', 'Porc_Contestacion', 'Impresiones', 'Clics', 'CTR', 'Conv'];
    let csv = headers.join(',') + '\n';
    dates.forEach(d => {
        const m = timelineMap[d];
        csv += `${d},${m.ventas || 0},${m.llamadas || 0},${m.costo || 0},${m.cpc ? m.cpc.toFixed(2) : 0},${m.costo_llamada ? m.costo_llamada.toFixed(2) : 0},${m.costo_venta ? m.costo_venta.toFixed(2) : 0},${m.contestadas || 0},${m.perdidas || 0},${m.porc_contestacion ? m.porc_contestacion.toFixed(1) : 0},${m.impresiones || 0},${m.clics || 0},${m.ctr ? m.ctr.toFixed(1) : 0},${m.conv ? m.conv.toFixed(1) : 0}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `timeline_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
}

// --------------------------------------------------------------------------
// Sections 2 to 5: Multi-Card Drawer Management
// --------------------------------------------------------------------------
function toggleMktCardDrawer(secNum, kpiKey) {
    if (!window.mktActiveSectionCards[secNum]) {
        window.mktActiveSectionCards[secNum] = [];
    }
    const active = window.mktActiveSectionCards[secNum];
    const idx = active.indexOf(kpiKey);
    const btn = document.getElementById(`mktExpandBtn_${secNum}_${kpiKey}`);

    if (idx !== -1) {
        active.splice(idx, 1);
        if (btn) {
            btn.classList.remove('open');
            btn.classList.remove('active');
        }
    } else {
        active.push(kpiKey);
        if (btn) {
            btn.classList.add('open');
            btn.classList.add('active');
        }
    }

    const drawer = document.getElementById(`mktDrawerSec${secNum}`);
    if (active.length === 0) {
        if (drawer) drawer.style.display = 'none';
        return;
    }
    if (drawer) drawer.style.display = 'block';

    renderMktSectionMultiDrawer(secNum);
}

function renderMktSectionMultiDrawer(secNum) {
    const active = window.mktActiveSectionCards[secNum] || [];
    const drawer = document.getElementById(`mktDrawerSec${secNum}`);
    const container = document.getElementById(`mktDrawerSec${secNum}Content`);
    if (!drawer || !container) return;

    if (active.length === 0) {
        drawer.style.display = 'none';
        return;
    }
    drawer.style.display = 'block';

    const rows = window.mktCurrentRows || [];
    const prevRows = window.mktPrevRows || [];
    const isCampanas = window.mktGroupIsCampana !== false;
    const groupKey = isCampanas ? 'campana' : 'cuenta';

    const colCount = active.length;
    let gridStyle = '';
    if (colCount === 1) {
        gridStyle = 'display:block;';
    } else if (colCount === 2) {
        gridStyle = 'display:grid; grid-template-columns:repeat(auto-fit, minmax(360px, 1fr)); gap:16px;';
    } else {
        gridStyle = 'display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px;';
    }

    let html = `<div style="${gridStyle}">`;

    active.forEach(kpiKey => {
        const meta = MKT_METRICS[kpiKey] || { label: kpiKey, unit: 'num', isCurrency: false, isPercent: false };
        const canvasId = `mktCardDonut_${secNum}_${kpiKey}`;
        const tableId = `mktCardTable_${secNum}_${kpiKey}`;

        html += `
            <div class="mkt-multi-card-box">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid #f1f5f9;">
                    <div style="font-size:13px; font-weight:700; color:#111827;">
                        Desglose de participación de ${meta.label}
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <button onclick="exportMktCardCSV(${secNum}, '${kpiKey}')" class="mkt-export-pill-btn" title="Descargar CSV">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                            <span>CSV</span>
                        </button>
                        <button onclick="toggleMktCardDrawer(${secNum}, '${kpiKey}')" style="background:transparent; border:none; cursor:pointer; color:#9ca3af; padding:2px 6px; border-radius:4px; font-size:14px; line-height:1;" onmouseover="this.style.color='#111827'" onmouseout="this.style.color='#9ca3af'" title="Cerrar desglose">✕</button>
                    </div>
                </div>

                ${colCount === 1 ? `
                    <div style="display:grid; grid-template-columns:300px 1fr; gap:18px; align-items:flex-start;">
                        <div style="height:190px; position:relative;">
                            <canvas id="${canvasId}"></canvas>
                        </div>
                        <div style="max-height:220px; overflow-y:auto;" id="${tableId}"></div>
                    </div>
                ` : `
                    <div style="height:160px; position:relative; margin-bottom:12px;">
                        <canvas id="${canvasId}"></canvas>
                    </div>
                    <div style="max-height:${colCount === 2 ? '200px' : '180px'}; overflow-y:auto;" id="${tableId}"></div>
                `}
            </div>
        `;
    });

    html += `</div>`;
    container.innerHTML = html;

    // Populate charts and tables
    active.forEach(kpiKey => {
        const meta = MKT_METRICS[kpiKey] || { label: kpiKey, unit: 'num', isCurrency: false, isPercent: false, isInverseGood: false };
        const canvasId = `mktCardDonut_${secNum}_${kpiKey}`;
        const tableId = `mktCardTable_${secNum}_${kpiKey}`;

        const currentGroupMap = {};
        const prevGroupMap = {};

        rows.forEach(r => {
            const name = r[groupKey] || 'Sin ' + (isCampanas ? 'Campaña' : 'Cuenta');
            if (!currentGroupMap[name]) {
                currentGroupMap[name] = { val: 0, costo: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0, clics: 0, imp: 0 };
            }
            currentGroupMap[name].costo += parseFloat(r.costo_google) || 0;
            currentGroupMap[name].ventas += parseInt(r.ventas_fastgem) || 0;
            currentGroupMap[name].llamadas += parseInt(r.llamadas_google) || 0;
            currentGroupMap[name].ans += parseInt(r.llamadas_contestadas_rc) || 0;
            currentGroupMap[name].mis += parseInt(r.llamadas_perdidas_rc) || 0;
            currentGroupMap[name].clics += parseInt(r.clics_google) || 0;
            currentGroupMap[name].imp += parseInt(r.impresiones_google) || 0;
        });

        Object.keys(currentGroupMap).forEach(name => {
            const g = currentGroupMap[name];
            switch(kpiKey) {
                case 'ventas': g.val = g.ventas; break;
                case 'llamadas': g.val = g.llamadas; break;
                case 'costo': g.val = g.costo; break;
                case 'cpc': g.val = g.clics > 0 ? (g.costo / g.clics) : 0; break;
                case 'costo_llamada': g.val = g.llamadas > 0 ? (g.costo / g.llamadas) : 0; break;
                case 'costo_venta': g.val = g.ventas > 0 ? (g.costo / g.ventas) : 0; break;
                case 'contestadas': g.val = g.ans; break;
                case 'perdidas': g.val = Math.max(0, g.llamadas - g.ans); break;
                case 'porc_contestacion': g.val = g.llamadas > 0 ? ((g.ans / g.llamadas) * 100) : 0; break;
                case 'impresiones': g.val = g.imp; break;
                case 'clics': g.val = g.clics; break;
                case 'ctr': g.val = g.imp > 0 ? ((g.clics / g.imp) * 100) : 0; break;
                case 'conv': g.val = g.llamadas > 0 ? ((g.ventas / g.llamadas) * 100) : 0; break;
            }
        });

        prevRows.forEach(r => {
            const name = r[groupKey] || 'Sin ' + (isCampanas ? 'Campaña' : 'Cuenta');
            if (!prevGroupMap[name]) {
                prevGroupMap[name] = { val: 0, costo: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0, clics: 0, imp: 0 };
            }
            prevGroupMap[name].costo += parseFloat(r.costo_google) || 0;
            prevGroupMap[name].ventas += parseInt(r.ventas_fastgem) || 0;
            prevGroupMap[name].llamadas += parseInt(r.llamadas_google) || 0;
            prevGroupMap[name].ans += parseInt(r.llamadas_contestadas_rc) || 0;
            prevGroupMap[name].mis += parseInt(r.llamadas_perdidas_rc) || 0;
            prevGroupMap[name].clics += parseInt(r.clics_google) || 0;
            prevGroupMap[name].imp += parseInt(r.impresiones_google) || 0;
        });

        Object.keys(prevGroupMap).forEach(name => {
            const g = prevGroupMap[name];
            switch(kpiKey) {
                case 'ventas': g.val = g.ventas; break;
                case 'llamadas': g.val = g.llamadas; break;
                case 'costo': g.val = g.costo; break;
                case 'cpc': g.val = g.clics > 0 ? (g.costo / g.clics) : 0; break;
                case 'costo_llamada': g.val = g.llamadas > 0 ? (g.costo / g.llamadas) : 0; break;
                case 'costo_venta': g.val = g.ventas > 0 ? (g.costo / g.ventas) : 0; break;
                case 'contestadas': g.val = g.ans; break;
                case 'perdidas': g.val = Math.max(0, g.llamadas - g.ans); break;
                case 'porc_contestacion': g.val = g.llamadas > 0 ? ((g.ans / g.llamadas) * 100) : 0; break;
                case 'impresiones': g.val = g.imp; break;
                case 'clics': g.val = g.clics; break;
                case 'ctr': g.val = g.imp > 0 ? ((g.clics / g.imp) * 100) : 0; break;
                case 'conv': g.val = g.llamadas > 0 ? ((g.ventas / g.llamadas) * 100) : 0; break;
            }
        });

        const groupList = Object.keys(currentGroupMap).map(name => ({
            name,
            val: currentGroupMap[name].val || 0,
            prevVal: (prevGroupMap[name] && prevGroupMap[name].val) || 0
        })).filter(g => g.val > 0 || g.prevVal > 0);

        groupList.sort((a, b) => b.val - a.val);

        const totalVal = groupList.reduce((s, g) => s + (meta.isPercent ? 0 : g.val), 0);

        // Render Table
        const tableEl = document.getElementById(tableId);
        if (tableEl) {
            if (groupList.length === 0) {
                tableEl.innerHTML = '<div style="color:#9ca3af; text-align:center; padding:20px; font-size:12px;">Sin datos registrados para este KPI</div>';
            } else {
                let tableHtml = `
                    <table class="mkt-drawer-table" style="width:100%; border-collapse:collapse;">
                        <thead>
                            <tr>
                                <th style="text-align:left;">${isCampanas ? 'CAMPAÑA' : 'CUENTA'}</th>
                                <th style="text-align:right;">CANTIDAD / VALOR</th>
                                <th style="text-align:right;">% PART.</th>
                                <th style="text-align:right;">% Δ POP</th>
                            </tr>
                        </thead>
                        <tbody>
                `;

                const palette = ['#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#cbd5e1'];
                groupList.forEach((item, idx) => {
                    const displayVal = meta.isCurrency ? formatMktMoney(item.val) : (meta.isPercent ? formatMktPercent(item.val) : formatMktNumber(item.val));
                    const valText = item.val > 0 ? displayVal : '-';
                    const pctPart = (!meta.isPercent && totalVal > 0 && item.val > 0) ? ((item.val / totalVal) * 100) : null;
                    const pctPartText = pctPart !== null ? pctPart.toFixed(1) + '%' : '-';
                    const deltaBadge = (item.prevVal > 0 && item.val > 0) ? getMktDeltaBadge(item.val, item.prevVal, meta.isInverseGood) : '<span style="color:#9ca3af;">-</span>';
                    const dotColor = palette[idx % palette.length];

                    tableHtml += `
                        <tr>
                            <td style="font-weight:600; color:#111827;"><span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${dotColor}; margin-right:7px; vertical-align:middle;"></span>${item.name}</td>
                            <td style="text-align:right; font-weight:700;">${valText}</td>
                            <td style="text-align:right;">
                                <div style="display:inline-flex; align-items:center; gap:6px;">
                                    <span>${pctPartText}</span>
                                    ${pctPart !== null ? `<div style="width:36px; height:4px; background:#e2e8f0; border-radius:2px; overflow:hidden;"><div style="width:${Math.min(pctPart, 100)}%; height:100%; background:#2563eb;"></div></div>` : ''}
                                </div>
                            </td>
                            <td style="text-align:right;">${deltaBadge}</td>
                        </tr>
                    `;
                });

                tableHtml += `</tbody></table>`;
                tableEl.innerHTML = tableHtml;
            }
        }

        // Render Donut Chart (with white borders, no dark outlines)
        const canvas = document.getElementById(canvasId);
        if (canvas) {
            if (window.mktCardDonutInstances[canvasId]) {
                window.mktCardDonutInstances[canvasId].destroy();
            }

            const chartData = groupList.slice(0, 7).map(g => g.val);
            const chartLabels = groupList.slice(0, 7).map(g => g.name);

            if (chartData.length === 0 || chartData.every(v => v === 0)) {
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.font = '11px sans-serif';
                ctx.fillStyle = '#9ca3af';
                ctx.textAlign = 'center';
                ctx.fillText('Sin datos para graficar', canvas.width / 2, canvas.height / 2);
            } else {
                const palette = ['#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#cbd5e1'];
                window.mktCardDonutInstances[canvasId] = new Chart(canvas, {
                    type: 'doughnut',
                    data: {
                        labels: chartLabels,
                        datasets: [{
                            data: chartData,
                            backgroundColor: palette.slice(0, chartData.length),
                            borderColor: '#ffffff', // Clean white border in light mode
                            borderWidth: 2,
                            hoverOffset: 4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '68%',
                        plugins: {
                            legend: {
                                position: colCount === 1 ? 'left' : 'top',
                                labels: {
                                    boxWidth: 10,
                                    color: '#64748b',
                                    font: { size: 10, weight: '500' }
                                }
                            },
                            tooltip: {
                                callbacks: {
                                    label: function(ctx) {
                                        const v = ctx.parsed || 0;
                                        const f = meta.isCurrency ? formatMktMoney(v) : (meta.isPercent ? formatMktPercent(v) : formatMktNumber(v));
                                        return ` ${ctx.label}: ${f}`;
                                    }
                                }
                            }
                        }
                    }
                });
            }
        }
    });
}

function exportMktCardCSV(secNum, kpiKey) {
    const rows = window.mktCurrentRows || [];
    const prevRows = window.mktPrevRows || [];
    const isCampanas = window.mktGroupIsCampana !== false;
    const groupKey = isCampanas ? 'campana' : 'cuenta';
    const meta = MKT_METRICS[kpiKey] || { label: kpiKey };

    const currentGroupMap = {};
    const prevGroupMap = {};

    rows.forEach(r => {
        const name = r[groupKey] || 'Sin ' + (isCampanas ? 'Campaña' : 'Cuenta');
        let val = 0;
        if (kpiKey === 'costo') val = parseFloat(r.costo_google) || 0;
        else if (kpiKey === 'ventas') val = parseInt(r.ventas_fastgem) || 0;
        else if (kpiKey === 'llamadas') val = parseInt(r.llamadas_google) || 0;
        else val = parseFloat(r.costo_google) || parseInt(r.ventas_fastgem) || parseInt(r.llamadas_google) || 0;
        currentGroupMap[name] = (currentGroupMap[name] || 0) + val;
    });

    const headers = [isCampanas ? 'Campaña' : 'Cuenta', 'Valor_Actual', 'Valor_Anterior'];
    let csv = headers.join(',') + '\n';
    Object.keys(currentGroupMap).forEach(name => {
        csv += `"${name.replace(/"/g, '""')}",${currentGroupMap[name] || 0},${prevGroupMap[name] || 0}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `desglose_${kpiKey}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
}

// --------------------------------------------------------------------------
// Section 6: Resumen Día / Hora
// --------------------------------------------------------------------------
function switchMktSec6Tab(tab) {
    window.mktSec6View = tab;
    ['day', 'dayhour', 'hour'].forEach(t => {
        const b = document.getElementById('mktSec6Tab-' + t);
        if (b) {
            const isActive = (t === tab);
            b.classList.toggle('active', isActive);
            b.style.background = isActive ? '#2563eb' : '#ffffff';
            b.style.color = isActive ? '#ffffff' : '#374151';
            b.style.borderColor = isActive ? '#2563eb' : '#e2e8f0';
        }
    });

    const dayView = document.getElementById('mktSec6DayContainer');
    const dhView = document.getElementById('mktSec6DayHourContainer');
    const hView = document.getElementById('mktSec6HourContainer');

    if (dayView) dayView.style.display = tab === 'day' ? 'block' : 'none';
    if (dhView) dhView.style.display = tab === 'dayhour' ? 'block' : 'none';
    if (hView) hView.style.display = tab === 'hour' ? 'flex' : 'none';

    const sortBtn = document.getElementById('mktSec6SortBtn');
    if (sortBtn) sortBtn.style.display = (tab === 'day' || tab === 'hour') ? 'inline-flex' : 'none';

    renderMktSec6View();
}

function selectMktSec6Kpi(kpi) {
    window.mktSec6Kpi = kpi;

    // Dim all unselected KPIs to make it crystal clear only 1 is active
    document.querySelectorAll('#mktSec6KpiList .mkt-kpi-item').forEach(el => {
        const itemKpi = el.getAttribute('data-kpi');
        const isMatch = itemKpi === kpi;
        el.classList.toggle('selected', isMatch);
        el.classList.toggle('primary', isMatch);
        el.classList.toggle('dimmed', !isMatch);
    });

    renderMktSec6View();
}

function setMktSec6Agg(isAvg) {
    window.mktSec6IsAvg = !!isAvg;
    const bSuma = document.getElementById('mktSec6AggSuma');
    const bProm = document.getElementById('mktSec6AggProm');
    if (bSuma) {
        bSuma.classList.toggle('active', !isAvg);
        bSuma.style.background = !isAvg ? '#111827' : 'transparent';
        bSuma.style.color = !isAvg ? '#ffffff' : '#64748b';
    }
    if (bProm) {
        bProm.classList.toggle('active', isAvg);
        bProm.style.background = isAvg ? '#111827' : 'transparent';
        bProm.style.color = isAvg ? '#ffffff' : '#64748b';
    }
    renderMktSec6View();
}

function toggleMktSec6Sort() {
    window.mktSec6Sort = window.mktSec6Sort === 'chrono' ? 'value' : 'chrono';
    const lbl = document.getElementById('mktSec6SortLabel');
    if (lbl) lbl.textContent = window.mktSec6Sort === 'chrono' ? 'Orden: Cronológico' : 'Orden: Por Cantidad';
    renderMktSec6View();
}

function renderMktSec6View() {
    if (!window.mktSec6Data) return;
    const currentRows = window.mktSec6Data.current || [];
    const prevRows = window.mktSec6Data.previous || [];

    const selCuentas = getMktMultiSelected('mktFilterCuentaDD');
    const selCampanas = getMktMultiSelected('mktFilterCampanaDD');
    const selLeadReps = getMktMultiSelected('mktFilterLeadRepDD');
    const selReps = getMktMultiSelected('mktFilterRepDD');

    const repAliases = selReps.length > 0 ? [...new Set(selReps.flatMap(getMktRepAliases))] : [];
    const leadRepAdvisors = (selLeadReps.length > 0 && window.mktAdvisorsCruce) 
        ? [...new Set(window.mktAdvisorsCruce.filter(a => selLeadReps.includes((a.lead_rep || '').trim())).flatMap(a => getMktRepAliases(a.name || a.nombre)))]
        : [];

    function filterSec6(rows) {
        return rows.filter(r => {
            if (selCuentas.length > 0 && !selCuentas.includes(r.cuenta)) return false;
            if (selCampanas.length > 0 && !selCampanas.includes(r.campana)) return false;
            if (selLeadReps.length > 0) {
                const hasDirectLR = r.lead_reps && r.lead_reps.some(lr => selLeadReps.includes(lr));
                const hasAdvisorInLR = leadRepAdvisors.length > 0 && (
                    (r.reps && r.reps.some(rep => leadRepAdvisors.includes(rep) || leadRepAdvisors.includes(rep.toLowerCase()))) ||
                    (r.lead_reps && r.lead_reps.some(lr => leadRepAdvisors.includes(lr)))
                );
                if (!hasDirectLR && !hasAdvisorInLR) return false;
            }
            if (selReps.length > 0) {
                const matchRep = r.reps && r.reps.some(rep => repAliases.includes(rep) || repAliases.includes(rep.toLowerCase()));
                const matchLead = r.lead_reps && r.lead_reps.some(rep => repAliases.includes(rep) || repAliases.includes(rep.toLowerCase()));
                if (!matchRep && !matchLead) return false;
            }
            return true;
        });
    }

    const filteredCurrent = filterSec6(currentRows);
    const filteredPrev = filterSec6(prevRows);

    const kpi = window.mktSec6Kpi || 'ventas';
    const meta = MKT_METRICS[kpi] || MKT_METRICS['ventas'];
    const isCost = meta.isCurrency;
    const isPercent = meta.isPercent;
    const isRatio = ['cpc', 'costo_llamada', 'costo_venta', 'porc_contestacion', 'ctr', 'conv'].includes(kpi);
    const isAvg = !!window.mktSec6IsAvg;

    // Calculate exact number of days and occurrences of each day of week (DOW) in selected range
    const fromEl = document.getElementById('mktFilterFrom');
    const toEl = document.getElementById('mktFilterTo');
    const curStart = fromEl && fromEl.value ? new Date(fromEl.value + 'T00:00:00Z') : new Date('2026-01-01T00:00:00Z');
    const curEnd = toEl && toEl.value ? new Date(toEl.value + 'T00:00:00Z') : new Date('2026-09-30T00:00:00Z');

    const dowCountCurrent = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    let totalDaysCurrent = 0;
    for (let d = new Date(curStart); d <= curEnd; d.setUTCDate(d.getUTCDate() + 1)) {
        dowCountCurrent[d.getUTCDay()]++;
        totalDaysCurrent++;
    }
    if (totalDaysCurrent === 0) totalDaysCurrent = 1;

    const diffDays = Math.ceil(Math.abs(curEnd - curStart) / 86400000) + 1;
    const prevEnd = new Date(curStart);
    prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setUTCDate(prevStart.getUTCDate() - diffDays + 1);

    const dowCountPrev = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    let totalDaysPrev = 0;
    for (let d = new Date(prevStart); d <= prevEnd; d.setUTCDate(d.getUTCDate() + 1)) {
        dowCountPrev[d.getUTCDay()]++;
        totalDaysPrev++;
    }
    if (totalDaysPrev === 0) totalDaysPrev = 1;

    // Fundamental accumulator helper to compute mathematically correct rates/metrics
    function computeSec6BucketVal(tot, occCount) {
        let v = 0;
        switch(kpi) {
            case 'ventas': v = tot.ventas; break;
            case 'llamadas': v = tot.llamadas; break;
            case 'costo': v = tot.costo; break;
            case 'cpc': v = tot.clics > 0 ? (tot.costo / tot.clics) : 0; break;
            case 'costo_llamada': v = tot.llamadas > 0 ? (tot.costo / tot.llamadas) : 0; break;
            case 'costo_venta': v = tot.ventas > 0 ? (tot.costo / tot.ventas) : 0; break;
            case 'contestadas': v = tot.ans; break;
            case 'perdidas': v = Math.max(0, tot.llamadas - tot.ans); break;
            case 'porc_contestacion': v = tot.llamadas > 0 ? ((tot.ans / tot.llamadas) * 100) : 0; break;
            case 'impresiones': v = tot.imp; break;
            case 'clics': v = tot.clics; break;
            case 'ctr': v = tot.imp > 0 ? ((tot.clics / tot.imp) * 100) : 0; break;
            case 'conv': v = tot.llamadas > 0 ? ((tot.ventas / tot.llamadas) * 100) : 0; break;
            default: v = tot.ventas; break;
        }
        if (isAvg && !isRatio && occCount > 0) {
            v = v / occCount;
        }
        return v;
    }

    // 1. VISTA DÍA
    if (window.mktSec6View === 'day') {
        const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
        const dayOrder = [1, 2, 3, 4, 5, 6, 0];

        const curTotals = {};
        const prevTotals = {};
        for (let d = 0; d < 7; d++) {
            curTotals[d] = { costo: 0, clics: 0, imp: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0 };
            prevTotals[d] = { costo: 0, clics: 0, imp: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0 };
        }

        filteredCurrent.forEach(r => {
            const d = r.dow;
            if (curTotals[d]) {
                curTotals[d].costo += parseFloat(r.costo) || 0;
                curTotals[d].clics += parseInt(r.clics) || 0;
                curTotals[d].imp += parseInt(r.impresiones) || 0;
                curTotals[d].ventas += parseInt(r.ventas) || 0;
                curTotals[d].llamadas += parseInt(r.llamadas) || 0;
                curTotals[d].ans += parseInt(r.contestadas) || 0;
                curTotals[d].mis += parseInt(r.perdidas) || 0;
            }
        });

        filteredPrev.forEach(r => {
            const d = r.dow;
            if (prevTotals[d]) {
                prevTotals[d].costo += parseFloat(r.costo) || 0;
                prevTotals[d].clics += parseInt(r.clics) || 0;
                prevTotals[d].imp += parseInt(r.impresiones) || 0;
                prevTotals[d].ventas += parseInt(r.ventas) || 0;
                prevTotals[d].llamadas += parseInt(r.llamadas) || 0;
                prevTotals[d].ans += parseInt(r.contestadas) || 0;
                prevTotals[d].mis += parseInt(r.perdidas) || 0;
            }
        });

        let dayList = dayOrder.map(d => {
            const val = computeSec6BucketVal(curTotals[d], dowCountCurrent[d]);
            const prevVal = computeSec6BucketVal(prevTotals[d], dowCountPrev[d]);
            return { dow: d, name: dayNames[d], val, prevVal };
        });

        if (window.mktSec6Sort === 'value') {
            dayList.sort((a, b) => b.val - a.val);
        }

        const maxVal = Math.max(...dayList.map(d => d.val), 0.001);

        const container = document.getElementById('mktSec6DayList');
        if (container) {
            let html = '';
            dayList.forEach(item => {
                const barWidth = item.val > 0 ? Math.max(((item.val / maxVal) * 100), 2).toFixed(1) : 0;
                const displayVal = item.val > 0 ? (isCost ? formatMktMoney(item.val) : (isPercent ? formatMktPercent(item.val) : (isAvg ? Number(item.val).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : formatMktNumber(item.val)))) : '-';
                const deltaBadge = getMktDeltaBadge(item.val, item.prevVal, meta.isInverseGood);

                html += `
                    <div class="mkt-dimmable mkt-day-row" data-dow="${item.dow}"
                         style="display:flex; align-items:center; gap:16px; padding:10px 14px; border-radius:8px; transition:background 0.15s, opacity 0.2s;"
                         onmouseenter="mktDimSec6Elements('.mkt-day-row', this, '${item.name}', '${displayVal}', '', event)"
                         onmouseleave="mktUndimSec6Elements('.mkt-day-row')">
                        <div style="width:85px; font-size:12px; font-weight:600; color:#374151;">${item.name}</div>
                        <div style="flex:1; height:8px; background:#f1f5f9; border-radius:9999px; overflow:hidden;">
                            <div style="width:${barWidth}%; height:100%; background:#2563eb; border-radius:9999px; transition:width 0.3s ease;"></div>
                        </div>
                        <div style="min-width:75px; text-align:right; font-size:12px; font-weight:700; color:#111827;">${displayVal}</div>
                        <div style="min-width:85px; text-align:right;">${deltaBadge}</div>
                    </div>
                `;
            });
            container.innerHTML = html;
        }
    }

    // 2. VISTA DÍA / HORA (HEATMAP MATRIX 7x24 - Empty tiles without color)
    else if (window.mktSec6View === 'dayhour') {
        const matrixTotals = {};
        for (let d = 0; d < 7; d++) {
            matrixTotals[d] = {};
            for (let h = 0; h < 24; h++) {
                matrixTotals[d][h] = { costo: 0, clics: 0, imp: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0 };
            }
        }

        filteredCurrent.forEach(r => {
            const d = r.dow;
            const h = r.hora;
            if (matrixTotals[d] && matrixTotals[d][h]) {
                matrixTotals[d][h].costo += parseFloat(r.costo) || 0;
                matrixTotals[d][h].clics += parseInt(r.clics) || 0;
                matrixTotals[d][h].imp += parseInt(r.impresiones) || 0;
                matrixTotals[d][h].ventas += parseInt(r.ventas) || 0;
                matrixTotals[d][h].llamadas += parseInt(r.llamadas) || 0;
                matrixTotals[d][h].ans += parseInt(r.contestadas) || 0;
                matrixTotals[d][h].mis += parseInt(r.perdidas) || 0;
            }
        });

        // Compute metrics and find max
        const matrixVals = {};
        let maxVal = 0;
        for (let d = 0; d < 7; d++) {
            matrixVals[d] = {};
            for (let h = 0; h < 24; h++) {
                const v = computeSec6BucketVal(matrixTotals[d][h], dowCountCurrent[d]);
                matrixVals[d][h] = v;
                if (v > maxVal) maxVal = v;
            }
        }
        if (maxVal === 0) maxVal = 1;

        const dayLabels = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
        const dayOrder = [1, 2, 3, 4, 5, 6, 0];

        let html = '<div style="display:flex; flex-direction:column; gap:4px; min-width:720px; overflow-x:auto;">';
        
        // Hours Header: 00h to 23h (All 24 hours)
        html += '<div style="display:flex; align-items:center; margin-bottom:4px;"><div style="width:40px;"></div>';
        for (let h = 0; h < 24; h++) {
            const hStr = h < 10 ? '0' + h + 'h' : h + 'h';
            html += `<div style="flex:1; text-align:center; font-size:10px; color:#9ca3af; font-weight:600;">${hStr}</div>`;
        }
        html += '</div>';

        dayOrder.forEach(d => {
            html += `<div style="display:flex; align-items:center; gap:4px;"><div style="width:40px; font-size:11px; font-weight:600; color:#64748b;">${dayLabels[d]}</div>`;
            for (let h = 0; h < 24; h++) {
                const val = matrixVals[d][h];
                const intensity = val > 0 ? Math.max(0.18, val / maxVal) : 0;
                // Empty data without color: #f8fafc with subtle border (Requirement 3)
                const bg = val > 0 ? `rgba(37, 99, 235, ${intensity.toFixed(2)})` : '#f8fafc';
                const border = val > 0 ? 'none' : '1px solid #f1f5f9';
                const displayVal = val > 0 ? (isCost ? formatMktMoney(val) : (isPercent ? formatMktPercent(val) : (isAvg ? Number(val).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : formatMktNumber(val)))) : '-';

                html += `
                    <div class="mkt-dimmable mkt-heatmap-tile" data-dow="${d}" data-hora="${h}"
                         style="flex:1; height:24px; border-radius:4px; background:${bg}; border:${border}; cursor:pointer; transition:transform 0.15s, opacity 0.2s;"
                         onmouseenter="mktDimSec6Elements('.mkt-heatmap-tile', this, '${dayLabels[d]} ${h}:00', '${displayVal}', '', event)"
                         onmouseleave="mktUndimSec6Elements('.mkt-heatmap-tile')">
                    </div>
                `;
            }
            html += '</div>';
        });

        html += '</div>';
        const container = document.getElementById('mktSec6HeatmapMatrix');
        if (container) container.innerHTML = html;
    }

    // 3. VISTA HORA (24 VERTICAL BARS)
    else if (window.mktSec6View === 'hour') {
        const hourlyTotals = [];
        const hourlyPrevTotals = [];
        for (let h = 0; h < 24; h++) {
            hourlyTotals[h] = { costo: 0, clics: 0, imp: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0 };
            hourlyPrevTotals[h] = { costo: 0, clics: 0, imp: 0, ventas: 0, llamadas: 0, ans: 0, mis: 0 };
        }

        filteredCurrent.forEach(r => {
            const h = r.hora;
            if (h >= 0 && h < 24) {
                hourlyTotals[h].costo += parseFloat(r.costo) || 0;
                hourlyTotals[h].clics += parseInt(r.clics) || 0;
                hourlyTotals[h].imp += parseInt(r.impresiones) || 0;
                hourlyTotals[h].ventas += parseInt(r.ventas) || 0;
                hourlyTotals[h].llamadas += parseInt(r.llamadas) || 0;
                hourlyTotals[h].ans += parseInt(r.contestadas) || 0;
                hourlyTotals[h].mis += parseInt(r.perdidas) || 0;
            }
        });

        filteredPrev.forEach(r => {
            const h = r.hora;
            if (h >= 0 && h < 24) {
                hourlyPrevTotals[h].costo += parseFloat(r.costo) || 0;
                hourlyPrevTotals[h].clics += parseInt(r.clics) || 0;
                hourlyPrevTotals[h].imp += parseInt(r.impresiones) || 0;
                hourlyPrevTotals[h].ventas += parseInt(r.ventas) || 0;
                hourlyPrevTotals[h].llamadas += parseInt(r.llamadas) || 0;
                hourlyPrevTotals[h].ans += parseInt(r.contestadas) || 0;
                hourlyPrevTotals[h].mis += parseInt(r.perdidas) || 0;
            }
        });

        let hourList = [];
        for (let h = 0; h < 24; h++) {
            const v = computeSec6BucketVal(hourlyTotals[h], totalDaysCurrent);
            const pv = computeSec6BucketVal(hourlyPrevTotals[h], totalDaysPrev);
            hourList.push({ hora: h, val: v, prevVal: pv });
        }

        if (window.mktSec6Sort === 'value') {
            hourList.sort((a, b) => b.val - a.val);
        }

        const maxVal = Math.max(...hourList.map(item => item.val), 0.001);

        const container = document.getElementById('mktSec6HourBars');
        if (container) {
            let html = '';
            hourList.forEach(item => {
                const h = item.hora;
                const val = item.val;
                const heightPct = val > 0 ? ((val / maxVal) * 100).toFixed(1) : 0;
                const displayVal = val > 0 ? (isCost ? formatMktMoney(val) : (isPercent ? formatMktPercent(val) : (isAvg ? Number(val).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : formatMktNumber(val)))) : '-';
                const bg = val > 0 ? 'linear-gradient(180deg, #3b82f6, #2563eb)' : '#f8fafc';
                const border = val > 0 ? 'none' : '1px solid #f1f5f9';
                const hourLabel = (h < 10 ? '0' + h : '' + h);

                html += `
                    <div class="mkt-dimmable mkt-hour-col" data-hora="${h}"
                         style="flex:1; display:flex; flex-direction:column; align-items:center; height:100%; justify-content:flex-end; cursor:pointer;"
                         onmouseenter="mktDimSec6Elements('.mkt-hour-col', this, '${hourLabel}:00 h', '${displayVal}', '', event)"
                         onmouseleave="mktUndimSec6Elements('.mkt-hour-col')">
                        <div style="width:100%; height:${Math.max(heightPct, 4)}%; background:${bg}; border:${border}; border-radius:4px 4px 0 0; transition:height 0.3s ease;"></div>
                        <div style="font-size:10px; color:#9ca3af; font-weight:600; margin-top:8px; white-space:nowrap;">${hourLabel}</div>
                    </div>
                `;
            });
            container.innerHTML = html;
        }
    }
}

function mktDimSec6Elements(selector, activeEl, title, val, pct, event) {
    document.querySelectorAll(selector).forEach(el => {
        if (el !== activeEl) el.style.opacity = '0.35';
        else el.style.opacity = '1';
    });

    if (selector === '.mkt-day-row') return;

    const tip = document.getElementById('mktSec6TooltipCard') || document.getElementById('mktSec6Tooltip');
    if (!tip) return;
    tip.innerHTML = `
        <div style="font-weight:700; color:#111827; margin-bottom:2px;">${title}</div>
        <div style="color:#2563eb; font-weight:700; font-size:13px;">${val} ${pct ? `<span style="color:#64748b; font-weight:500; font-size:11px;">(${pct})</span>` : ''}</div>
    `;
    tip.style.display = 'block';

    const rect = activeEl.getBoundingClientRect();
    tip.style.position = 'fixed';
    tip.style.left = Math.max(10, (rect.left + (rect.width / 2) - 70)) + 'px';
    tip.style.top = Math.max(10, (rect.top - 55)) + 'px';
}

function mktUndimSec6Elements(selector) {
    document.querySelectorAll(selector).forEach(el => el.style.opacity = '1');
    const tip = document.getElementById('mktSec6TooltipCard') || document.getElementById('mktSec6Tooltip');
    if (tip) tip.style.display = 'none';
}

function exportMktSec6CSV() {
    if (!window.mktSec6Data) return;
    const currentRows = window.mktSec6Data.current || [];
    const kpi = window.mktSec6Kpi || 'ventas';
    const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

    function getMetricVal(r) {
        const costo = parseFloat(r.costo) || 0;
        const clics = parseInt(r.clics) || 0;
        const imp = parseInt(r.impresiones) || 0;
        const ventas = parseInt(r.ventas) || 0;
        const llamadas = parseInt(r.llamadas) || 0;
        const contestadas = parseInt(r.contestadas) || 0;
        const perdidas = parseInt(r.perdidas) || 0;

        switch(kpi) {
            case 'ventas': return ventas;
            case 'llamadas': return llamadas;
            case 'costo': return costo.toFixed(2);
            case 'cpc': return clics > 0 ? (costo / clics).toFixed(2) : '0.00';
            case 'costo_llamada': return llamadas > 0 ? (costo / llamadas).toFixed(2) : '0.00';
            case 'costo_venta': return ventas > 0 ? (costo / ventas).toFixed(2) : '0.00';
            case 'contestadas': return contestadas;
            case 'perdidas': return perdidas;
            case 'porc_contestacion': return llamadas > 0 ? ((contestadas / llamadas) * 100).toFixed(1) + '%' : '0.0%';
            case 'impresiones': return imp;
            case 'clics': return clics;
            case 'ctr': return imp > 0 ? ((clics / imp) * 100).toFixed(2) + '%' : '0.00%';
            case 'conv': return llamadas > 0 ? ((ventas / llamadas) * 100).toFixed(2) + '%' : '0.00%';
            default: return ventas;
        }
    }

    const headers = ['Día_Semana', 'Hora', 'Cuenta', 'Campaña', 'KPI', 'Valor'];
    let csv = headers.join(',') + '\n';
    currentRows.forEach(r => {
        csv += `"${dayNames[r.dow] || r.dow}",${r.hora},"${(r.cuenta || '').replace(/"/g, '""')}","${(r.campana || '').replace(/"/g, '""')}",${kpi},${getMetricVal(r)}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `resumen_dia_hora_${kpi}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
}

// --------------------------------------------------------------------------
// Core Dashboard Rendering & Fetch
// --------------------------------------------------------------------------
async function renderMktDashboard() {
    if (window.Loader) Loader.show('Consultando datos de marketing...');
    if (!window._mktFiltersLoaded) {
        loadMktFilterOptions();
        window._mktFiltersLoaded = true;
    }
    if (!document.getElementById('mktSubtabGeneral')) {
        if (window.Loader) Loader.hide(0);
        return;
    }

    const fromEl = document.getElementById('mktFilterFrom');
    const toEl = document.getElementById('mktFilterTo');
    if (!fromEl || !toEl || !fromEl.value || !toEl.value) {
        mktSetQuickDate('month_to_yesterday');
        return;
    }

    const from = fromEl.value;
    const to = toEl.value;
    const group = window.mktGranularity || 'day';
    const isCampanas = window.mktGroupIsCampana !== false;

    const currentStart = new Date(from);
    const currentEnd = new Date(to);
    const diffTime = Math.abs(currentEnd - currentStart);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    const prevEnd = new Date(currentStart);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - diffDays + 1);

    const prevFrom = prevStart.toISOString().split('T')[0];
    const prevTo = prevEnd.toISOString().split('T')[0];

    try {
        const [response, prevResponse, dayHourResponse] = await Promise.all([
            fetch(`/api/etl/analytics?from=${from}&to=${to}&group=day`),
            fetch(`/api/etl/analytics?from=${prevFrom}&to=${prevTo}&group=day`),
            fetch(`/api/etl/day-hour?from=${from}&to=${to}&prevFrom=${prevFrom}&prevTo=${prevTo}`)
        ]);

        const result = await response.json();
        const prevResult = await prevResponse.json();
        const dayHourResult = await dayHourResponse.json();

        if (dayHourResult.success) {
            window.mktSec6Data = dayHourResult.data;
        }

        if (!result.success) throw new Error(result.error);

        let rows = result.data || [];
        let prevRows = prevResult.success ? (prevResult.data || []) : [];

        const selCuentas = getMktMultiSelected('mktFilterCuentaDD');
        const selCampanas = getMktMultiSelected('mktFilterCampanaDD');
        const selLeadReps = getMktMultiSelected('mktFilterLeadRepDD');
        const selReps = getMktMultiSelected('mktFilterRepDD');

        const repAliases = selReps.length > 0 ? [...new Set(selReps.flatMap(getMktRepAliases))] : [];
        const leadRepAdvisors = (selLeadReps.length > 0 && window.mktAdvisorsCruce) 
            ? [...new Set(window.mktAdvisorsCruce.filter(a => selLeadReps.includes((a.lead_rep || '').trim())).flatMap(a => getMktRepAliases(a.name || a.nombre)))]
            : [];

        function applyFilters(dataRows) {
            return dataRows.filter(r => {
                if (selCuentas.length > 0 && !selCuentas.includes(r.cuenta)) return false;
                if (selCampanas.length > 0 && !selCampanas.includes(r.campana)) return false;
                if (selLeadReps.length > 0) {
                    const hasDirectLR = r.lead_reps && r.lead_reps.some(lr => selLeadReps.includes(lr));
                    const hasAdvisorInLR = leadRepAdvisors.length > 0 && (
                        (r.fg_reps && r.fg_reps.some(rep => leadRepAdvisors.includes(rep) || leadRepAdvisors.includes(rep.toLowerCase()))) ||
                        (r.lead_reps && r.lead_reps.some(lr => leadRepAdvisors.includes(lr)))
                    );
                    if (!hasDirectLR && !hasAdvisorInLR) return false;
                }
                if (selReps.length > 0) {
                    const matchFg = r.fg_reps && r.fg_reps.some(rep => repAliases.includes(rep) || repAliases.includes(rep.toLowerCase()));
                    const matchLead = r.lead_reps && r.lead_reps.some(rep => repAliases.includes(rep) || repAliases.includes(rep.toLowerCase()));
                    if (!matchFg && !matchLead) return false;
                }
                return true;
            });
        }

        rows = applyFilters(rows);
        prevRows = applyFilters(prevRows);

        window.mktCurrentRows = rows;
        window.mktPrevRows = prevRows;

        // EMPTY STATE: If no rows exist for this date range
        if (rows.length === 0) {
            window.mktTimelineMap = {};
            window.mktPrevTimelineMap = {};
            window.mktAccountMap = {};
            window.mktPrevAccountMap = {};
            window.mktSec6Data = { current: [], previous: [] };

            if (window.mktLineChartInstance) {
                window.mktLineChartInstance.data.labels = [];
                window.mktLineChartInstance.data.datasets = [];
                window.mktLineChartInstance.update();
            }

            // Reset Section 2 cards to "-"
            setElementText('mktKpiCalls', '-');
            setElementHTML('mktDeltaCalls', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCalls', 'vs. - periodo anterior');

            setElementText('mktKpiSales', '-');
            setElementHTML('mktDeltaSales', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevSales', 'vs. - periodo anterior');

            setElementText('mktKpiCost', '-');
            setElementHTML('mktDeltaCost', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCost', 'vs. - periodo anterior');

            // Reset Section 3 cards to "-"
            setElementText('mktKpiCpc', '-');
            setElementHTML('mktDeltaCpc', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCpc', 'vs. - periodo anterior');

            setElementText('mktKpiCpcCall', '-');
            setElementHTML('mktDeltaCpcCall', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCpcCall', 'vs. - periodo anterior');

            setElementText('mktKpiCps', '-');
            setElementHTML('mktDeltaCps', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCps', 'vs. - periodo anterior');

            // Reset Section 4 cards to "-"
            setElementText('mktKpiCallAns', '-');
            setElementHTML('mktDeltaCallAns', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCallAns', 'vs. - periodo anterior');

            setElementText('mktKpiCallMis', '-');
            setElementHTML('mktDeltaCallMis', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCallMis', 'vs. - periodo anterior');

            setElementText('mktKpiCallAnsRate', '-');
            setElementHTML('mktDeltaCallAnsRate', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCallAnsRate', 'vs. - periodo anterior');

            // Reset Section 5 cards to "-"
            setElementText('mktKpiImp', '-');
            setElementHTML('mktDeltaImp', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevImp', 'vs. - periodo anterior');

            setElementText('mktKpiClics', '-');
            setElementHTML('mktDeltaClics', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevClics', 'vs. - periodo anterior');

            setElementText('mktKpiCtr', '-');
            setElementHTML('mktDeltaCtr', '<span class="mkt-delta-badge neutral">-</span>');
            setElementText('mktPrevCtr', 'vs. - periodo anterior');

            // Re-render multi drawers
            [2, 3, 4, 5].forEach(s => renderMktSectionMultiDrawer(s));

            renderMktSec6View();
            return;
        }

        // Aggregate Previous Period
        let prevCosto = 0, prevVentas = 0, prevLlamadas = 0, prevClics = 0, prevImp = 0;
        let prevContestadas = 0, prevPerdidas = 0;
        const prevTimelineMap = {};

        prevRows.forEach(r => {
            const dateStr = (r.periodo || '').split('T')[0];
            const c = parseFloat(r.costo_google) || 0;
            const v = parseInt(r.ventas_fastgem) || 0;
            const ll = parseInt(r.llamadas_google) || 0;
            const cl = parseInt(r.clics_google) || 0;
            const imp = parseInt(r.impresiones_google) || 0;
            const ans = parseInt(r.llamadas_contestadas_rc) || 0;
            const mis = parseInt(r.llamadas_perdidas_rc) || 0;

            prevCosto += c;
            prevVentas += v;
            prevLlamadas += ll;
            prevClics += cl;
            prevImp += imp;
            prevContestadas += ans;
            prevPerdidas += mis;

            if (dateStr) {
                if (!prevTimelineMap[dateStr]) {
                    prevTimelineMap[dateStr] = {
                        ventas: 0, llamadas: 0, costo: 0, contestadas: 0, perdidas: 0, clics: 0, impresiones: 0,
                        byEntity: {}
                    };
                }
                prevTimelineMap[dateStr].ventas += v;
                prevTimelineMap[dateStr].llamadas += ll;
                prevTimelineMap[dateStr].costo += c;
                prevTimelineMap[dateStr].contestadas += ans;
                prevTimelineMap[dateStr].perdidas += mis;
                prevTimelineMap[dateStr].clics += cl;
                prevTimelineMap[dateStr].impresiones += imp;
            }
        });

        Object.keys(prevTimelineMap).forEach(d => {
            const m = prevTimelineMap[d];
            m.perdidas = Math.max(0, m.llamadas - m.contestadas);
            m.cpc = m.clics > 0 ? (m.costo / m.clics) : 0;
            m.costo_llamada = m.llamadas > 0 ? (m.costo / m.llamadas) : 0;
            m.costo_venta = m.ventas > 0 ? (m.costo / m.ventas) : 0;
            m.porc_contestacion = m.llamadas > 0 ? ((m.contestadas / m.llamadas) * 100) : 0;
            m.ctr = m.impresiones > 0 ? ((m.clics / m.impresiones) * 100) : 0;
            m.conv = m.llamadas > 0 ? ((m.ventas / m.llamadas) * 100) : 0;
        });
        prevPerdidas = Math.max(0, prevLlamadas - prevContestadas);
        window.mktPrevTimelineMap = prevTimelineMap;

        const prevCpc = prevClics > 0 ? (prevCosto / prevClics) : 0;
        const prevCpl = prevLlamadas > 0 ? (prevCosto / prevLlamadas) : 0;
        const prevCps = prevVentas > 0 ? (prevCosto / prevVentas) : 0;
        const prevAnsRate = prevLlamadas > 0 ? ((prevContestadas / prevLlamadas) * 100) : 0;
        const prevCtr = prevImp > 0 ? ((prevClics / prevImp) * 100) : 0;

        // Aggregate Current Period
        let totalCosto = 0, totalVentas = 0, totalLlamadas = 0, totalClics = 0, totalImp = 0;
        let totalContestadas = 0, totalPerdidas = 0;
        const timelineMap = {};

        rows.forEach(r => {
            const dateStr = (r.periodo || '').split('T')[0];
            const c = parseFloat(r.costo_google) || 0;
            const v = parseInt(r.ventas_fastgem) || 0;
            const ll = parseInt(r.llamadas_google) || 0;
            const cl = parseInt(r.clics_google) || 0;
            const imp = parseInt(r.impresiones_google) || 0;
            const ans = parseInt(r.llamadas_contestadas_rc) || 0;
            const mis = parseInt(r.llamadas_perdidas_rc) || 0;

            totalCosto += c;
            totalVentas += v;
            totalLlamadas += ll;
            totalClics += cl;
            totalImp += imp;
            totalContestadas += ans;
            totalPerdidas += mis;

            if (dateStr) {
                if (!timelineMap[dateStr]) {
                    timelineMap[dateStr] = {
                        ventas: 0, llamadas: 0, costo: 0, contestadas: 0, perdidas: 0, clics: 0, impresiones: 0,
                        byEntity: {}
                    };
                }
                timelineMap[dateStr].ventas += v;
                timelineMap[dateStr].llamadas += ll;
                timelineMap[dateStr].costo += c;
                timelineMap[dateStr].contestadas += ans;
                timelineMap[dateStr].perdidas += mis;
                timelineMap[dateStr].clics += cl;
                timelineMap[dateStr].impresiones += imp;

                const entityName = isCampanas ? (r.campana || 'Sin Campaña') : (r.cuenta || 'Sin Cuenta');
                if (!timelineMap[dateStr].byEntity[entityName]) {
                    timelineMap[dateStr].byEntity[entityName] = { ventas: 0, llamadas: 0, costo: 0, contestadas: 0, perdidas: 0, clics: 0, impresiones: 0 };
                }
                timelineMap[dateStr].byEntity[entityName].ventas += v;
                timelineMap[dateStr].byEntity[entityName].llamadas += ll;
                timelineMap[dateStr].byEntity[entityName].costo += c;
                timelineMap[dateStr].byEntity[entityName].contestadas += ans;
                timelineMap[dateStr].byEntity[entityName].perdidas += mis;
                timelineMap[dateStr].byEntity[entityName].clics += cl;
                timelineMap[dateStr].byEntity[entityName].impresiones += imp;
            }
        });

        totalPerdidas = Math.max(0, totalLlamadas - totalContestadas);

        // Compute derived timeline metrics
        Object.keys(timelineMap).forEach(d => {
            const m = timelineMap[d];
            m.perdidas = Math.max(0, m.llamadas - m.contestadas);
            m.cpc = m.clics > 0 ? (m.costo / m.clics) : 0;
            m.costo_llamada = m.llamadas > 0 ? (m.costo / m.llamadas) : 0;
            m.costo_venta = m.ventas > 0 ? (m.costo / m.ventas) : 0;
            m.porc_contestacion = m.llamadas > 0 ? ((m.contestadas / m.llamadas) * 100) : 0;
            m.ctr = m.impresiones > 0 ? ((m.clics / m.impresiones) * 100) : 0;
            m.conv = m.llamadas > 0 ? ((m.ventas / m.llamadas) * 100) : 0;

            Object.keys(m.byEntity).forEach(e => {
                const em = m.byEntity[e];
                em.perdidas = Math.max(0, em.llamadas - em.contestadas);
                em.cpc = em.clics > 0 ? (em.costo / em.clics) : 0;
                em.costo_llamada = em.llamadas > 0 ? (em.costo / em.llamadas) : 0;
                em.costo_venta = em.ventas > 0 ? (em.costo / em.ventas) : 0;
                em.porc_contestacion = em.llamadas > 0 ? ((em.contestadas / em.llamadas) * 100) : 0;
                em.ctr = em.impresiones > 0 ? ((em.clics / em.impresiones) * 100) : 0;
                em.conv = em.llamadas > 0 ? ((em.ventas / em.llamadas) * 100) : 0;
            });
        });

        window.mktTimelineMap = timelineMap;

        const currCpc = totalClics > 0 ? (totalCosto / totalClics) : 0;
        const currCpl = totalLlamadas > 0 ? (totalCosto / totalLlamadas) : 0;
        const currCps = totalVentas > 0 ? (totalCosto / totalVentas) : 0;
        const currAnsRate = totalLlamadas > 0 ? ((totalContestadas / totalLlamadas) * 100) : 0;
        const currCtr = totalImp > 0 ? ((totalClics / totalImp) * 100) : 0;

        // Update Section 2 Cards: "vs. (VALOR) periodo anterior"
        setElementText('mktKpiCalls', totalLlamadas > 0 ? formatMktNumber(totalLlamadas) : '-');
        setElementHTML('mktDeltaCalls', getMktDeltaBadge(totalLlamadas, prevLlamadas, false));
        setElementText('mktPrevCalls', prevLlamadas > 0 ? `vs. ${formatMktNumber(prevLlamadas)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiSales', totalVentas > 0 ? formatMktNumber(totalVentas) : '-');
        setElementHTML('mktDeltaSales', getMktDeltaBadge(totalVentas, prevVentas, false));
        setElementText('mktPrevSales', prevVentas > 0 ? `vs. ${formatMktNumber(prevVentas)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCost', totalCosto > 0 ? formatMktMoney(totalCosto) : '-');
        setElementHTML('mktDeltaCost', getMktDeltaBadge(totalCosto, prevCosto, true));
        setElementText('mktPrevCost', prevCosto > 0 ? `vs. ${formatMktMoney(prevCosto)} periodo anterior` : 'vs. - periodo anterior');

        // Update Section 3 Cards: CPC, Costo/Llamada, Costo/Venta
        setElementText('mktKpiCpc', currCpc > 0 ? formatMktMoney(currCpc) : '-');
        setElementHTML('mktDeltaCpc', getMktDeltaBadge(currCpc, prevCpc, true));
        setElementText('mktPrevCpc', prevCpc > 0 ? `vs. ${formatMktMoney(prevCpc)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCpcCall', currCpl > 0 ? formatMktMoney(currCpl) : '-');
        setElementHTML('mktDeltaCpcCall', getMktDeltaBadge(currCpl, prevCpl, true));
        setElementText('mktPrevCpcCall', prevCpl > 0 ? `vs. ${formatMktMoney(prevCpl)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCps', currCps > 0 ? formatMktMoney(currCps) : '-');
        setElementHTML('mktDeltaCps', getMktDeltaBadge(currCps, prevCps, true));
        setElementText('mktPrevCps', prevCps > 0 ? `vs. ${formatMktMoney(prevCps)} periodo anterior` : 'vs. - periodo anterior');

        // Update Section 4 Cards: Contestadas, Perdidas, % Contestación
        setElementText('mktKpiCallAns', totalContestadas > 0 ? formatMktNumber(totalContestadas) : '-');
        setElementHTML('mktDeltaCallAns', getMktDeltaBadge(totalContestadas, prevContestadas, false));
        setElementText('mktPrevCallAns', prevContestadas > 0 ? `vs. ${formatMktNumber(prevContestadas)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCallMis', totalPerdidas > 0 ? formatMktNumber(totalPerdidas) : '-');
        setElementHTML('mktDeltaCallMis', getMktDeltaBadge(totalPerdidas, prevPerdidas, true));
        setElementText('mktPrevCallMis', prevPerdidas > 0 ? `vs. ${formatMktNumber(prevPerdidas)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCallAnsRate', currAnsRate > 0 ? formatMktPercent(currAnsRate) : '-');
        setElementHTML('mktDeltaCallAnsRate', getMktDeltaBadge(currAnsRate, prevAnsRate, false));
        setElementText('mktPrevCallAnsRate', prevAnsRate > 0 ? `vs. ${formatMktPercent(prevAnsRate)} periodo anterior` : 'vs. - periodo anterior');

        // Update Section 5 Cards: Impresiones, Clics, % CTR
        setElementText('mktKpiImp', totalImp > 0 ? formatMktNumber(totalImp) : '-');
        setElementHTML('mktDeltaImp', getMktDeltaBadge(totalImp, prevImp, false));
        setElementText('mktPrevImp', prevImp > 0 ? `vs. ${formatMktNumber(prevImp)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiClics', totalClics > 0 ? formatMktNumber(totalClics) : '-');
        setElementHTML('mktDeltaClics', getMktDeltaBadge(totalClics, prevClics, false));
        setElementText('mktPrevClics', prevClics > 0 ? `vs. ${formatMktNumber(prevClics)} periodo anterior` : 'vs. - periodo anterior');

        setElementText('mktKpiCtr', currCtr > 0 ? formatMktPercent(currCtr) : '-');
        setElementHTML('mktDeltaCtr', getMktDeltaBadge(currCtr, prevCtr, false));
        setElementText('mktPrevCtr', prevCtr > 0 ? `vs. ${formatMktPercent(prevCtr)} periodo anterior` : 'vs. - periodo anterior');

        // Render Section 1 Timeline
        renderTimelineChartOnly();

        // Re-render multi-drawers
        [2, 3, 4, 5].forEach(s => renderMktSectionMultiDrawer(s));

        // Render Section 6
        renderMktSec6View();

        initMktKpiHoverSlide();

    } catch (err) {
        console.error('Error loading marketing dashboard:', err);
    } finally {
        if (window.Loader) Loader.hide(400);
    }
}

function hexToRgba(hex, alpha = 0.22) {
    if (!hex) return 'rgba(37, 99, 235, ' + alpha + ')';
    hex = hex.replace('#', '').trim();
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    if (hex.length !== 6) return 'rgba(37, 99, 235, ' + alpha + ')';
    const r = parseInt(hex.substring(0, 2), 16) || 0;
    const g = parseInt(hex.substring(2, 4), 16) || 0;
    const b = parseInt(hex.substring(4, 6), 16) || 0;
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

const MKT_PALETTE_HEX = [
    '#2563eb', // Royal Blue
    '#0ea5e9', // Sky Blue
    '#6366f1', // Indigo
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#8b5cf6', // Violet
    '#ec4899', // Pink
    '#14b8a6', // Teal
    '#64748b'  // Slate
];

function formatMktDayTitle(d) {
    if (!d) return '';
    const parts = d.split('-');
    if (parts.length < 3) return d;
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const m = months[parseInt(parts[1], 10) - 1] || parts[1];
    return `${m} ${parts[2]}, ${parts[0]}`;
}

function formatMktMonthTitle(d, label) {
    if (!d) return label || '';
    const parts = d.split('-');
    const monthsFull = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const m = monthsFull[parseInt(parts[1], 10) - 1] || label;
    return `${m} ${parts[0]}`;
}

function formatMktRangeSpan(startStr, endStr) {
    if (!startStr || !endStr) return '';
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const p1 = startStr.split('-');
    const p2 = endStr.split('-');
    if (p1.length < 3 || p2.length < 3) return `${startStr} - ${endStr}`;
    const m1 = months[parseInt(p1[1], 10) - 1];
    const m2 = months[parseInt(p2[1], 10) - 1];
    if (p1[0] === p2[0]) {
        if (p1[1] === p2[1]) {
            return `${p1[2]} - ${p2[2]} ${m1} ${p1[0]}`;
        }
        return `${p1[2]} ${m1} - ${p2[2]} ${m2} ${p1[0]}`;
    }
    return `${p1[2]} ${m1} ${p1[0]} - ${p2[2]} ${m2} ${p2[0]}`;
}

const mktCrosshairPlugin = {
    id: 'mktCrosshair',
    afterDraw: (chart) => {
        if (chart.tooltip?._active?.length) {
            const activePoint = chart.tooltip._active[0];
            const ctx = chart.ctx;
            const x = activePoint.element.x;
            const topY = chart.scales.y ? chart.scales.y.top : chart.chartArea.top;
            const bottomY = chart.scales.y ? chart.scales.y.bottom : chart.chartArea.bottom;
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([4, 4]);
            ctx.moveTo(x, topY);
            ctx.lineTo(x, bottomY);
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = '#94a3b8';
            ctx.stroke();
            ctx.restore();
        }
    }
};

function aggregateTimelineData(timelineMap, granularity) {
    if (!timelineMap || Object.keys(timelineMap).length === 0) {
        return { dates: [], labels: [], map: {} };
    }
    const rawDates = Object.keys(timelineMap).sort();
    if (granularity === 'day') {
        const labels = rawDates.map(d => formatMktDayLabel(d, rawDates));
        return { dates: rawDates, labels, map: timelineMap };
    }

    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const currentYear = new Date().getFullYear();

    const groups = {};
    const groupKeys = [];

    rawDates.forEach(d => {
        let key = d;
        let label = d;
        const parts = d.split('-');
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);

        if (granularity === 'week') {
            const dt = new Date(d + 'T12:00:00Z');
            const wn = getWeekNumber(dt);
            key = y + '-W' + (wn < 10 ? '0' + wn : wn);
            label = (y !== currentYear) ? (y + '-S' + wn) : ('S' + wn);
        } else if (granularity === 'month') {
            key = y + '-' + (m < 10 ? '0' + m : m);
            label = (y !== currentYear) ? (y + '-' + months[m - 1]) : months[m - 1];
        } else if (granularity === 'quarter') {
            const q = Math.ceil(m / 3);
            key = y + '-Q' + q;
            label = (y !== currentYear) ? (y + '-Q' + q) : ('Q' + q);
        } else if (granularity === 'year') {
            key = '' + y;
            label = '' + y;
        }

        if (!groups[key]) {
            groups[key] = {
                label,
                startDate: d,
                endDate: d,
                ventas: 0, llamadas: 0, costo: 0, clics: 0, impresiones: 0, contestadas: 0, perdidas: 0,
                byEntity: {}
            };
            groupKeys.push(key);
        } else {
            if (d < groups[key].startDate) groups[key].startDate = d;
            if (d > groups[key].endDate) groups[key].endDate = d;
        }

        const g = groups[key];
        const src = timelineMap[d];
        g.ventas += src.ventas || 0;
        g.llamadas += src.llamadas || 0;
        g.costo += src.costo || 0;
        g.clics += src.clics || 0;
        g.impresiones += src.impresiones || 0;
        g.contestadas += src.contestadas || 0;
        g.perdidas += src.perdidas || 0;

        if (src.byEntity) {
            Object.keys(src.byEntity).forEach(ent => {
                if (!g.byEntity[ent]) {
                    g.byEntity[ent] = { ventas: 0, llamadas: 0, costo: 0, clics: 0, impresiones: 0, contestadas: 0, perdidas: 0 };
                }
                const eg = g.byEntity[ent];
                const esrc = src.byEntity[ent];
                eg.ventas += esrc.ventas || 0;
                eg.llamadas += esrc.llamadas || 0;
                eg.costo += esrc.costo || 0;
                eg.clics += esrc.clics || 0;
                eg.impresiones += esrc.impresiones || 0;
                eg.contestadas += esrc.contestadas || 0;
                eg.perdidas += esrc.perdidas || 0;
            });
        }
    });

    groupKeys.forEach(k => {
        const g = groups[k];
        g.perdidas = Math.max(0, g.llamadas - g.contestadas);
        g.cpc = g.clics > 0 ? (g.costo / g.clics) : 0;
        g.costo_llamada = g.llamadas > 0 ? (g.costo / g.llamadas) : 0;
        g.costo_venta = g.ventas > 0 ? (g.costo / g.ventas) : 0;
        g.porc_contestacion = g.llamadas > 0 ? ((g.contestadas / g.llamadas) * 100) : 0;
        g.ctr = g.impresiones > 0 ? ((g.clics / g.impresiones) * 100) : 0;
        g.conv = g.llamadas > 0 ? ((g.ventas / g.llamadas) * 100) : 0;

        Object.keys(g.byEntity).forEach(ent => {
            const eg = g.byEntity[ent];
            eg.perdidas = Math.max(0, eg.llamadas - eg.contestadas);
            eg.cpc = eg.clics > 0 ? (eg.costo / eg.clics) : 0;
            eg.costo_llamada = eg.llamadas > 0 ? (eg.costo / eg.llamadas) : 0;
            eg.costo_venta = eg.ventas > 0 ? (eg.costo / eg.ventas) : 0;
            eg.porc_contestacion = eg.llamadas > 0 ? ((eg.contestadas / eg.llamadas) * 100) : 0;
            eg.ctr = eg.impresiones > 0 ? ((eg.clics / eg.impresiones) * 100) : 0;
            eg.conv = eg.llamadas > 0 ? ((eg.ventas / eg.llamadas) * 100) : 0;
        });
    });

    const labels = groupKeys.map(k => groups[k].label);
    return { dates: groupKeys, labels, map: groups };
}

function renderTimelineChartOnly() {
    const ctxLine = document.getElementById('mktLineChart');
    if (!ctxLine) return;

    const timelineMap = window.mktTimelineMap || {};
    const granularity = window.mktGranularity || 'day';
    const agg = aggregateTimelineData(timelineMap, granularity);
    const { dates, labels, map } = agg;

    if (dates.length === 0) {
        if (window.mktLineChartInstance) {
            window.mktLineChartInstance.data.labels = [];
            window.mktLineChartInstance.data.datasets = [];
            window.mktLineChartInstance.update();
        }
        return;
    }

    if (window.mktLineChartInstance && typeof window.mktLineChartInstance.destroy === 'function') {
        window.mktLineChartInstance.destroy();
        window.mktLineChartInstance = null;
    }

    if (window.mktDesgloseActive) {
        const kpi = window.mktSec1SelectedKpis[0] || 'ventas';
        const metricMeta = MKT_METRICS[kpi] || MKT_METRICS['ventas'];

        const entitiesSet = new Set();
        dates.forEach(d => {
            Object.keys((map[d] && map[d].byEntity) || {}).forEach(e => entitiesSet.add(e));
        });
        const entityList = Array.from(entitiesSet).slice(0, 8);

        const datasets = entityList.map((ent, idx) => {
            const color = MKT_PALETTE_HEX[idx % MKT_PALETTE_HEX.length];
            return {
                label: ent,
                data: dates.map(d => (map[d].byEntity && map[d].byEntity[ent] && map[d].byEntity[ent][metricMeta.key]) || 0),
                borderColor: color,
                backgroundColor: hexToRgba(color, 0.12),
                fill: false,
                tension: 0.35,
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 5
            };
        });

        window.mktLineChartInstance = new Chart(ctxLine, {
            type: 'line',
            data: { labels: labels, datasets: datasets },
            plugins: [mktCrosshairPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'top', labels: { color: '#64748b', font: { size: 11, weight: '500' }, boxWidth: 10 } },
                    tooltip: {
                        backgroundColor: '#ffffff',
                        titleColor: '#111827',
                        titleFont: { size: 12, weight: '700' },
                        bodyColor: '#111827',
                        bodyFont: { size: 12, weight: '600' },
                        footerColor: '#64748b',
                        footerFont: { size: 11, weight: '500' },
                        borderColor: '#e2e8f0',
                        borderWidth: 1,
                        padding: 12,
                        boxPadding: 6,
                        usePointStyle: true,
                        cornerRadius: 8,
                        callbacks: {
                            title: function(items) {
                                if (!items.length) return '';
                                const idx = items[0].dataIndex;
                                const d = dates[idx];
                                const g = window.mktGranularity || 'day';
                                if (g === 'day') return formatMktDayTitle(d);
                                if (g === 'week') return 'Semana ' + (labels[idx] || d);
                                if (g === 'month') return formatMktMonthTitle(d, labels[idx]);
                                if (g === 'quarter') return 'Trimestre ' + (labels[idx] || d);
                                return labels[idx] || d;
                            },
                            label: function(ctx) {
                                const v = ctx.parsed.y || 0;
                                const formatted = metricMeta.isCurrency ? formatMktMoney(v) : (metricMeta.isPercent ? formatMktPercent(v) : formatMktNumber(v));
                                return ' ' + ctx.dataset.label + ': ' + formatted;
                            },
                            footer: function(items) {
                                if (!items.length) return '';
                                const g = window.mktGranularity || 'day';
                                const idx = items[0].dataIndex;
                                const itemKey = dates[idx];
                                const grp = map[itemKey];
                                if ((g === 'week' || g === 'quarter' || g === 'month') && grp && grp.startDate && grp.endDate) {
                                    return formatMktRangeSpan(grp.startDate, grp.endDate);
                                }
                                return '';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        title: { display: true, text: 'Fecha', color: '#64748b', font: { size: 11, weight: '600' } },
                        ticks: { color: '#64748b', font: { size: 11 } },
                        grid: { color: 'rgba(0,0,0,0.04)' }
                    },
                    y: {
                        stacked: false,
                        ticks: { color: '#64748b', font: { size: 11 } },
                        grid: { color: 'rgba(0,0,0,0.04)' }
                    }
                }
            }
        });

    } else {
        const selected = window.mktSec1SelectedKpis;
        const m1 = MKT_METRICS[selected[0]] || MKT_METRICS['ventas'];

        const datasets = [];
        const scales = {
            x: {
                title: { display: true, text: 'Fecha', color: '#64748b', font: { size: 11, weight: '600' } },
                ticks: { color: '#64748b', font: { size: 11 } },
                grid: { color: 'rgba(0,0,0,0.04)' }
            }
        };

        datasets.push({
            label: m1.label,
            data: dates.map(d => (map[d] && map[d][m1.key]) || 0),
            borderColor: '#2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.08)',
            fill: true,
            tension: 0.35,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 5,
            yAxisID: 'y'
        });

        scales.y = {
            type: 'linear',
            display: true,
            position: 'left',
            title: { display: true, text: m1.label, color: '#64748b', font: { size: 11, weight: '600' } },
            ticks: {
                color: '#64748b',
                font: { size: 11 },
                callback: function(v) {
                    return m1.isCurrency ? '$' + v.toLocaleString() : (m1.isPercent ? v + '%' : v.toLocaleString());
                }
            },
            grid: { color: 'rgba(0,0,0,0.04)' }
        };

        if (selected.length === 1) {
            // Previous Period Comparison Dotted Line
            const prevAgg = aggregateTimelineData(window.mktPrevTimelineMap || {}, granularity);
            const prevDates = prevAgg.dates;
            datasets.push({
                label: 'Periodo anterior',
                data: dates.map((_, i) => (prevDates[i] && prevAgg.map[prevDates[i]] && prevAgg.map[prevDates[i]][m1.key]) || 0),
                borderColor: '#94a3b8',
                borderDash: [5, 4],
                backgroundColor: 'transparent',
                tension: 0.35,
                borderWidth: 1.8,
                pointRadius: 0,
                pointHoverRadius: 5,
                yAxisID: 'y'
            });
        } else if (selected.length > 1) {
            const m2 = MKT_METRICS[selected[1]] || MKT_METRICS['llamadas'];
            datasets.push({
                label: m2.label,
                data: dates.map(d => (map[d] && map[d][m2.key]) || 0),
                borderColor: '#eab308',
                backgroundColor: 'transparent',
                borderDash: [5, 4],
                tension: 0.35,
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 5,
                yAxisID: 'y1'
            });

            scales.y1 = {
                type: 'linear',
                display: true,
                position: 'right',
                title: { display: true, text: m2.label, color: '#64748b', font: { size: 11, weight: '600' } },
                ticks: {
                    color: '#64748b',
                    font: { size: 11 },
                    callback: function(v) {
                        return m2.isCurrency ? '$' + v.toLocaleString() : (m2.isPercent ? v + '%' : v.toLocaleString());
                    }
                },
                grid: { drawOnChartArea: false }
            };
        }

        window.mktLineChartInstance = new Chart(ctxLine, {
            type: 'line',
            data: { labels: labels, datasets: datasets },
            plugins: [mktCrosshairPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'top', labels: { color: '#64748b', font: { size: 11, weight: '500' }, boxWidth: 10 } },
                    tooltip: {
                        backgroundColor: '#ffffff',
                        titleColor: '#111827',
                        titleFont: { size: 12, weight: '700' },
                        bodyColor: '#111827',
                        bodyFont: { size: 12, weight: '600' },
                        footerColor: '#64748b',
                        footerFont: { size: 11, weight: '500' },
                        borderColor: '#e2e8f0',
                        borderWidth: 1,
                        padding: 12,
                        boxPadding: 6,
                        usePointStyle: true,
                        cornerRadius: 8,
                        callbacks: {
                            title: function(items) {
                                if (!items.length) return '';
                                const idx = items[0].dataIndex;
                                const d = dates[idx];
                                const g = window.mktGranularity || 'day';
                                if (g === 'day') return formatMktDayTitle(d);
                                if (g === 'week') return 'Semana ' + (labels[idx] || d);
                                if (g === 'month') return formatMktMonthTitle(d, labels[idx]);
                                if (g === 'quarter') return 'Trimestre ' + (labels[idx] || d);
                                return labels[idx] || d;
                            },
                            label: function(ctx) {
                                const v = ctx.parsed.y || 0;
                                const isM1 = ctx.datasetIndex === 0;
                                const isPrev = ctx.dataset.label === 'Periodo anterior';
                                const m = isPrev ? m1 : (isM1 ? m1 : (MKT_METRICS[selected[1]] || MKT_METRICS['llamadas']));
                                const f = m.isCurrency ? formatMktMoney(v) : (m.isPercent ? formatMktPercent(v) : formatMktNumber(v));
                                if (selected.length === 1) {
                                    const tag = isPrev ? 'periodo anterior' : 'este periodo';
                                    return ` ${f}  ${tag}`;
                                }
                                return ` ${f}  ${ctx.dataset.label}`;
                            },
                            footer: function(items) {
                                if (!items.length) return '';
                                const g = window.mktGranularity || 'day';
                                const idx = items[0].dataIndex;
                                const itemKey = dates[idx];
                                const grp = map[itemKey];
                                if ((g === 'week' || g === 'quarter' || g === 'month') && grp && grp.startDate && grp.endDate) {
                                    return formatMktRangeSpan(grp.startDate, grp.endDate);
                                }
                                return '';
                            }
                        }
                    }
                },
                scales: scales
            }
        });
    }
}

// --------------------------------------------------------------------------
// Multi-Select Filter Panels Logic (Dropdowns)
// --------------------------------------------------------------------------
function toggleMktMultiPanel(ddId, e) {
    if (e) e.stopPropagation();
    const dd = document.getElementById(ddId);
    if (!dd) return;
    const panel = dd.querySelector('.mkt-multi-panel');
    const btn = dd.querySelector('.mkt-multi-btn');
    if (!panel) return;
    const isOpening = panel.style.display !== 'block';

    document.querySelectorAll('.mkt-multi-panel').forEach(p => p.style.display = 'none');
    document.querySelectorAll('.mkt-multi-btn').forEach(b => b.classList.remove('open'));

    const dp = document.getElementById('mktPeriodPickerDropdown');
    const dateBtn = document.getElementById('mktPeriodPickerBtn');
    if (dp) dp.style.display = 'none';
    if (dateBtn) dateBtn.classList.remove('open');

    if (isOpening) {
        panel.style.display = 'block';
        if (btn) btn.classList.add('open');
        sortAndPinMktOptions(ddId);
    }
}

function filterMktMultiOptions(input, ddId) {
    const q = input.value.toLowerCase().trim();
    const dd = document.getElementById(ddId);
    if (!dd) return;
    dd.querySelectorAll('.options-list label').forEach(lbl => {
        const text = lbl.textContent.toLowerCase();
        lbl.style.display = text.includes(q) ? 'flex' : 'none';
    });
}

function mktMultiSelectAll(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        if (cb.closest('label').style.display !== 'none') cb.checked = true;
    });
    onMktMultiOptionChange(ddId);
}

function mktMultiClearAll(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => cb.checked = false);
    onMktMultiOptionChange(ddId);
}

function updateMktMultiBadge(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    const checked = dd.querySelectorAll('.options-list input[type="checkbox"]:checked').length;
    const badge = dd.querySelector('.badge');
    const btn = dd.querySelector('.mkt-multi-btn');
    if (badge) {
        if (checked === 0) {
            badge.style.display = 'none';
            badge.textContent = '';
            if (btn) btn.classList.remove('has-selected');
        } else {
            badge.style.display = 'inline-block';
            badge.textContent = checked.toString();
            if (btn) btn.classList.add('has-selected');
        }
    }
}

function getMktMultiSelected(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd) return [];
    const checked = dd.querySelectorAll('.options-list input[type="checkbox"]:checked');
    if (checked.length === 0) return [];
    return Array.from(checked).map(cb => cb.value);
}

function populateMktMultiOptions(ddId, optionsListId, values, preserveSelection = true) {
    const container = document.getElementById(optionsListId);
    if (!container) return;
    
    const previouslyChecked = preserveSelection ? getMktMultiSelected(ddId) : [];
    container.innerHTML = '';

    const sorted = [...new Set(values)].sort((a, b) => {
        const aChecked = previouslyChecked.includes(a);
        const bChecked = previouslyChecked.includes(b);
        if (aChecked && !bChecked) return -1;
        if (!aChecked && bChecked) return 1;
        return a.localeCompare(b);
    });

    sorted.forEach(val => {
        const isChecked = previouslyChecked.includes(val);
        const lbl = document.createElement('label');
        lbl.className = 'mkt-option-item' + (isChecked ? ' pinned' : '');
        lbl.innerHTML = `
            <input type="checkbox" value="${val.replace(/"/g, '&quot;')}" ${isChecked ? 'checked' : ''} onchange="onMktMultiOptionChange('${ddId}')">
            <span class="mkt-custom-cb"><svg width="10" height="8" viewBox="0 0 12 10" fill="none"><path d="M1 5L4.5 8.5L11 1.5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            <span>${val}</span>
        `;
        container.appendChild(lbl);
    });

    updateMktMultiBadge(ddId);
}

function sortAndPinMktOptions(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    const list = dd.querySelector('.options-list');
    if (!list) return;
    const labels = Array.from(list.querySelectorAll('label'));
    labels.sort((a, b) => {
        const aCb = a.querySelector('input[type="checkbox"]');
        const bCb = b.querySelector('input[type="checkbox"]');
        const aChecked = aCb && aCb.checked;
        const bChecked = bCb && bCb.checked;
        if (aChecked && !bChecked) return -1;
        if (!aChecked && bChecked) return 1;
        const aText = a.textContent.trim();
        const bText = b.textContent.trim();
        return aText.localeCompare(bText);
    });
    labels.forEach(lbl => {
        const cb = lbl.querySelector('input[type="checkbox"]');
        lbl.classList.toggle('pinned', !!(cb && cb.checked));
        list.appendChild(lbl);
    });
}

function onMktMultiOptionChange(ddId) {
    updateMktMultiBadge(ddId);
    sortAndPinMktOptions(ddId);

    if (ddId === 'mktFilterCuentaDD' && window.mktMappingData) {
        cascadeMktFilters();
    }

    renderMktDashboard();
}

function cascadeMktFilters() {
    const selCuentas = getMktMultiSelected('mktFilterCuentaDD');
    if (!window.mktMappingData) return;

    let availableCampanas = [];
    if (selCuentas.length === 0) {
        availableCampanas = [...new Set(window.mktMappingData.map(m => m.campana).filter(Boolean))];
    } else {
        availableCampanas = [...new Set(window.mktMappingData.filter(m => selCuentas.includes(m.cuenta)).map(m => m.campana).filter(Boolean))];
    }
    populateMktMultiOptions('mktFilterCampanaDD', 'mktCampanaOptions', availableCampanas, true);
}

function mktQuickFilterByList(ddId, allowedUpper) {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    const allowedSet = new Set(allowedUpper || []);
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = allowedSet.has(cb.value.trim().toUpperCase());
    });
    onMktMultiOptionChange(ddId);
}

function renderMktQuickPills(containerId, ddId, groups) {
    const container = document.getElementById(containerId);
    if (!container || !Array.isArray(groups) || !groups.length) return;
    container.innerHTML = '';
    groups.forEach(g => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mkt-quick-pill';
        btn.textContent = g.label;
        btn.addEventListener('click', () => mktQuickFilterByList(ddId, g.values));
        container.appendChild(btn);
    });
}

function mktQuickFilterCali(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktMappingData) return;
    const caliCuentas = window.mktMappingData
        .filter(m => m.marketing_cali === true)
        .map(m => m.cuenta.toUpperCase());
    
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = caliCuentas.includes(cb.value.toUpperCase());
    });
    onMktMultiOptionChange(ddId);
}

function mktQuickFilterOtros(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktMappingData) return;
    const caliCuentas = window.mktMappingData
        .filter(m => m.marketing_cali === true)
        .map(m => m.cuenta.toUpperCase());
    
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = !caliCuentas.includes(cb.value.toUpperCase());
    });
    onMktMultiOptionChange(ddId);
}

function mktQuickFilterCampanaCali(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktMappingData) return;
    const caliCampanas = window.mktMappingData
        .filter(m => m.marketing_cali === true)
        .map(m => m.campana.toUpperCase());
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = caliCampanas.includes(cb.value.toUpperCase());
    });
    onMktMultiOptionChange(ddId);
}

function mktQuickFilterCampanaOtros(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktMappingData) return;
    const caliCampanas = window.mktMappingData
        .filter(m => m.marketing_cali === true)
        .map(m => m.campana.toUpperCase());
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = !caliCampanas.includes(cb.value.toUpperCase());
    });
    onMktMultiOptionChange(ddId);
}

function mktQuickFilterLeadRepCali(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktCaliLeadReps) return;
    const caliSet = window.mktCaliLeadReps.map(r => r.toUpperCase());
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = caliSet.some(c => cb.value.toUpperCase().includes(c));
    });
    onMktMultiOptionChange(ddId);
}

function mktQuickFilterLeadRepOtros(ddId) {
    const dd = document.getElementById(ddId);
    if (!dd || !window.mktCaliLeadReps) return;
    const caliSet = window.mktCaliLeadReps.map(r => r.toUpperCase());
    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        cb.checked = !caliSet.some(c => cb.value.toUpperCase().includes(c));
    });
    onMktMultiOptionChange(ddId);
}

function getMktRepAliases(repName) {
    if (!repName) return [];
    const res = [repName, repName.toLowerCase()];
    if (window.mktAdvisorsCruce && Array.isArray(window.mktAdvisorsCruce)) {
        const adv = window.mktAdvisorsCruce.find(a => (a.name || a.nombre || '').toLowerCase() === repName.toLowerCase());
        if (adv) {
            if (adv.fastgem_user) {
                res.push(adv.fastgem_user);
                res.push(adv.fastgem_user.toLowerCase());
            }
            if (adv.ringcentral_user) {
                res.push(adv.ringcentral_user);
                res.push(adv.ringcentral_user.toLowerCase());
            }
            if (window.mktAdvisorAliases && window.mktAdvisorAliases[adv.id]) {
                window.mktAdvisorAliases[adv.id].forEach(al => {
                    if (al.alias) {
                        res.push(al.alias);
                        res.push(al.alias.toLowerCase());
                    }
                });
            }
        }
    }
    return [...new Set(res)];
}

function initMktKpiHoverSlide() {
    document.querySelectorAll('.mkt-kpi-item').forEach(el => {
        if (el._hasHoverSlide) return;
        el._hasHoverSlide = true;
        const sp = el.querySelector('span');
        if (sp) {
            el.addEventListener('mouseenter', () => {
                const diff = sp.scrollWidth - sp.clientWidth;
                if (diff > 2) {
                    sp.style.transform = `translateX(-${diff + 4}px)`;
                    sp.style.transition = `transform ${Math.max(diff * 35, 400)}ms linear`;
                }
            });
            el.addEventListener('mouseleave', () => {
                sp.style.transform = 'translateX(0)';
                sp.style.transition = 'transform 0.2s ease';
            });
        }
    });
}

function mktQuickFilterRepGroup(patternOrDdId, optPattern) {
    const ddId = optPattern ? patternOrDdId : 'mktFilterRepDD';
    const pattern = optPattern || patternOrDdId;
    const dd = document.getElementById(ddId);
    if (!dd) return;

    const clean = (pattern || '').toLowerCase();
    const gNumMatch = clean.match(/g(\d)/i) || clean.match(/grupo\s*(\d)/i);
    const gNum = gNumMatch ? gNumMatch[1] : null;

    let targetNames = [];
    if (window.mktAdvisorsCruce && Array.isArray(window.mktAdvisorsCruce)) {
        targetNames = window.mktAdvisorsCruce.filter(a => {
            const lr = (a.lead_rep || '').toLowerCase();
            if (gNum && (lr.includes(`g${gNum}`) || lr.includes(`grupo ${gNum}`))) return true;
            return clean.split(' ').some(w => w.length > 2 && lr.includes(w));
        }).map(a => a.name || a.nombre);
    }

    dd.querySelectorAll('.options-list input[type="checkbox"]').forEach(cb => {
        const val = cb.value;
        const isMatch = targetNames.length > 0 ? targetNames.includes(val) : val.toLowerCase().includes(pattern.toLowerCase());
        cb.checked = isMatch;
    });
    onMktMultiOptionChange(ddId);
}

async function loadMktFilterOptions() {
    try {
        const curUser = (typeof getUser === 'function' ? getUser() : null) || {};
        const uFiltros = curUser.mkt_dashboard_filtros || {};
        const allowedCuentas = Array.isArray(uFiltros.cuentas) && uFiltros.cuentas.length ? uFiltros.cuentas : null;
        const allowedLeadReps = Array.isArray(uFiltros.lead_reps) && uFiltros.lead_reps.length ? uFiltros.lead_reps : null;

        const [res, accRes, campRes] = await Promise.all([
            fetch('/api/etl/mapping'),
            fetch('/api/etl/accounts').then(r => r.ok ? r.json() : null).catch(() => null),
            fetch('/api/etl/campaigns').then(r => r.ok ? r.json() : null).catch(() => null)
        ]);
        const json = await res.json();
        if (json.success && json.data) {
            window.mktMappingData = json.data;
            let cuentas = [...new Set(json.data.map(m => m.cuenta).filter(Boolean))];
            let campanas = [...new Set(json.data.map(m => m.campana).filter(Boolean))];
            const medios = [...new Set(json.data.map(m => m.medio).filter(Boolean))];
            const tipos = [...new Set(json.data.map(m => m.tipo_campana).filter(Boolean))];

            if (allowedCuentas) {
                cuentas = cuentas.filter(c => allowedCuentas.includes(c));
                campanas = json.data.filter(m => allowedCuentas.includes(m.cuenta)).map(m => m.campana).filter(Boolean);
                campanas = [...new Set(campanas)];
            }

            populateMktMultiOptions('mktFilterCuentaDD', 'mktCuentaOptions', cuentas);
            populateMktMultiOptions('mktFilterCampanaDD', 'mktCampanaOptions', campanas);
            populateMktMultiOptions('mktFilterMedioDD', 'mktMedioOptions', medios);
            populateMktMultiOptions('mktFilterTipoCampanaDD', 'mktTipoCampanaOptions', tipos);

            const addGrp = (map, k, v) => {
                if (!v) return;
                const up = String(v).trim().toUpperCase();
                if (!map.has(k)) map.set(k, new Set());
                map.get(k).add(up);
            };
            const toArr = (map) => Array.from(map.entries())
                .sort((a, b) => a[0].localeCompare(b[0], 'es'))
                .map(([label, set]) => ({ label, values: Array.from(set) }));
            const teamByCuenta = new Map();
            const cuentasByTeam = new Map();
            if (accRes && Array.isArray(accRes.accounts)) {
                accRes.accounts.forEach(a => {
                    const t = (a.team_a_cargo || 'Otro').trim() || 'Otro';
                    if (a.nombre) teamByCuenta.set(String(a.nombre).trim().toUpperCase(), t);
                    addGrp(cuentasByTeam, t, a.nombre);
                });
            }
            const cuentasByPlat = new Map();
            const campanasByTeam = new Map();
            const campanasByPlat = new Map();
            if (campRes && Array.isArray(campRes.campaigns)) {
                campRes.campaigns.forEach(c => {
                    const p = (c.plataforma || 'Sin plataforma').trim() || 'Sin plataforma';
                    const t = (c.team_a_cargo || (c.cuenta && teamByCuenta.get(String(c.cuenta).trim().toUpperCase())) || 'Otro').trim() || 'Otro';
                    addGrp(cuentasByPlat, p, c.cuenta);
                    addGrp(campanasByTeam, t, c.campana);
                    addGrp(campanasByPlat, p, c.campana);
                });
            }
            renderMktQuickPills('mktCuentaQuickPills', 'mktFilterCuentaDD', [...toArr(cuentasByTeam), ...toArr(cuentasByPlat)]);
            renderMktQuickPills('mktCampanaQuickPills', 'mktFilterCampanaDD', [...toArr(campanasByTeam), ...toArr(campanasByPlat)]);
        }

        // Cargar usuarios directamente de CRUCE DE DATOS (advisors y aliases)
        const [advRes, aliasesRes] = await Promise.all([
            apiCall('GET', '/api/advisors').catch(() => ({ advisors: [] })),
            apiCall('GET', '/api/advisors/aliases/all').catch(() => ({ aliases: {} }))
        ]);

        const advisors = advRes.advisors || (Array.isArray(advRes) ? advRes : []);
        const aliasesMap = (aliasesRes && aliasesRes.aliases) || {};
        window.mktAdvisorsCruce = advisors;
        window.mktAdvisorAliases = aliasesMap;

        // Distinct Lead Reps desde Cruce de Datos
        const leadRepSet = new Set();
        advisors.forEach(a => {
            const lr = (a.lead_rep || '').trim();
            if (lr) leadRepSet.add(lr);
        });
        let leadReps = Array.from(leadRepSet).sort();

        // Distinct Reps (Asesores) desde Cruce de Datos
        const repList = advisors
            .map(a => (a.name || a.nombre || '').trim())
            .filter(Boolean);
        let uniqueReps = [...new Set(repList)].sort();

        if (allowedLeadReps) {
            leadReps = leadReps.filter(lr => allowedLeadReps.includes(lr));
            uniqueReps = advisors
                .filter(a => allowedLeadReps.includes((a.lead_rep || '').trim()))
                .map(a => (a.name || a.nombre || '').trim())
                .filter(Boolean);
            uniqueReps = [...new Set(uniqueReps)].sort();
        }

        populateMktMultiOptions('mktFilterLeadRepDD', 'mktLeadRepOptions', leadReps);
        populateMktMultiOptions('mktFilterRepDD', 'mktRepOptions', uniqueReps);

        window.mktAllUsers = advisors;
        window.mktCaliLeadReps = advisors
            .filter(u => u.ubicacion && u.ubicacion.toLowerCase().includes('cali'))
            .map(u => (u.lead_rep || '').trim())
            .filter(Boolean);

        initMktKpiHoverSlide();

    } catch(e) {
        console.error('Error loading filter options:', e);
    }
}


function abrirConfiguracionMkt() { showSection('cruceDatos'); }
function cerrarConfigMktInline() { /* no-op: la seccion no se cierra, se navega fuera */ }
function _abrirConfiguracionMkt_OBSOLETO() {
  const overlay = document.getElementById('modalConfigMkt');
  if (!overlay) return;
  // Show inline: remove fixed-overlay styling so it renders in the page flow
  overlay.style.position = 'relative';
  overlay.style.background = 'none';
  overlay.style.zIndex = '';
  overlay.style.display = 'block';
  overlay.style.padding = '0';
  const inner = overlay.querySelector('.modal');
  if (inner) {
    inner.style.width = '100%';
    inner.style.maxWidth = '100%';
    inner.style.height = 'auto';
    inner.style.minHeight = '500px';
    inner.style.boxShadow = 'none';
    inner.style.border = '1px solid var(--border)';
    inner.style.borderRadius = 'var(--radius)';
    inner.style.margin = '0';
  }
  // Hide other sectionMarketing children to give config full space
  const gen = document.getElementById('mktSubtabGeneral'); if (gen) gen.style.display = 'none';
  switchConfigTab('tabUsuarios');
}

function _cerrarConfigMktInline_OBSOLETO() {
  const overlay = document.getElementById('modalConfigMkt');
  if (!overlay) return;
  overlay.style.display = 'none';
}

function switchConfigTab(tabId, btn) {
  // v1.27.1: usa class .active + ARIA en vez de styles inline, para que el estado
  // activo del tab sobreviva a renders sin pasar `btn` (p.ej. al entrar desde el
  // sidebar) y para dar semántica role=tab accesible.
  document.querySelectorAll('#sectionCruceDatos .config-tab').forEach(el => el.style.display = 'none');
  const tabEl = document.getElementById(tabId);
  if (tabEl) tabEl.style.display = 'block';

  // Limpia cualquier style inline heredado + resetea ARIA.
  document.querySelectorAll('#sectionCruceDatos .config-tab-btn').forEach(el => {
    el.style.color = '';
    el.style.background = '';
    el.classList.remove('active');
    el.setAttribute('aria-selected', 'false');
    el.setAttribute('tabindex', '-1');
  });
  const activeBtn = btn || document.querySelector('#sectionCruceDatos .config-tab-btn[data-tab="' + tabId + '"]');
  if (activeBtn) {
    activeBtn.classList.add('active');
    activeBtn.setAttribute('aria-selected', 'true');
    activeBtn.setAttribute('tabindex', '0');
  }

  // Sincronizar sub-items del sidebar izquierdo
  document.querySelectorAll('#navCruceSubList .nav-sub-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('data-crucetab') === tabId);
  });

  if (tabId === 'tabUsuarios') loadConfigUsuarios();
  if (tabId === 'tabCuentas') loadConfigCuentas();
  if (tabId === 'tabProveedores') loadConfigProveedores();
  if (tabId === 'tabMetas') loadConfigGlobal();
  if (tabId === 'tabCuentas') {
    const sub = document.getElementById('btnSubTabAnuncios')?.classList.contains('active')
      ? 'anuncios'
      : document.getElementById('btnSubTabCampanas')?.classList.contains('active') ? 'campanas' : 'cuentas';
    setHubRouteHash(`cruceDatos/tabCuentas/${sub}`);
  } else {
    setHubRouteHash(`cruceDatos/${tabId}`);
  }
}

// =========================================================
// SIDEBAR COLLAPSE / EXPAND & SEARCH CONTROLLER
// Inspirado en la referencia moderna (Linear / Raycast)
// =========================================================
window.closeMobileSidebar = function() {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebarMobileBackdrop');
  if (sb) sb.classList.remove('open');
  if (bd) bd.classList.remove('open');
  document.body.classList.remove('nav-open');
};

window.toggleSidebar = function() {
  if (window.innerWidth <= 900) {
    const sb = document.getElementById('sidebar');
    const bd = document.getElementById('sidebarMobileBackdrop');
    const willOpen = sb ? !sb.classList.contains('open') : false;
    if (sb) sb.classList.toggle('open', willOpen);
    if (bd) bd.classList.toggle('open', willOpen);
    document.body.classList.toggle('nav-open', willOpen);
    return;
  }
  document.body.classList.toggle('sidebar-collapsed');
  const isCollapsed = document.body.classList.contains('sidebar-collapsed');
  localStorage.setItem('hub_sidebar_collapsed', isCollapsed ? 'true' : 'false');
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  setTimeout(() => window.dispatchEvent(new Event('resize')), 280);
};

// Auto-restore sidebar state (desktop only)
if (window.innerWidth > 900 && localStorage.getItem('hub_sidebar_collapsed') === 'true') {
  document.body.classList.add('sidebar-collapsed');
}

window._activeSidebarSeg = 'all';

window.onSidebarSearchInput = function(query) {
  const q = (query || '').toLowerCase().trim();
  const navItems = document.querySelectorAll('#sidebar .nav-item[data-search]');
  const clearBtn = document.getElementById('sidebarSearchClear');
  if (clearBtn) clearBtn.style.display = q ? 'block' : 'none';

  let visibleCount = 0;
  navItems.forEach(item => {
    // Nunca mostrar ítems ocultos por permisos o retirados del menú (navTeamSales, navDocs, navSolicitudes)
    if (item.dataset.permHidden === '1' || item.id === 'navTeamSales' || item.id === 'navDocs' || item.id === 'navSolicitudes') {
      item.style.display = 'none';
      return;
    }
    const itemGroup = item.getAttribute('data-group') || '';
    const currentSeg = window._activeSidebarSeg || 'all';
    const matchesSeg = (currentSeg === 'all') || (itemGroup === currentSeg);

    const searchStr = (item.getAttribute('data-search') || item.textContent || '').toLowerCase();
    const matchesQuery = !q || searchStr.includes(q);

    if (matchesSeg && matchesQuery) {
      item.style.display = 'flex';
      visibleCount++;
    } else {
      item.style.display = 'none';
    }
  });

  // Toggle group labels if empty
  document.querySelectorAll('#sidebar .nav-section-label').forEach(label => {
    const group = label.getAttribute('data-group');
    if (!group) return;
    const hasVisible = Array.from(document.querySelectorAll(`#sidebar .nav-item[data-group="${group}"]`))
      .some(i => i.style.display !== 'none');
    label.style.display = hasVisible ? 'flex' : 'none';
  });

  const emptyMsg = document.getElementById('sidebarEmptySearch');
  if (emptyMsg) {
    emptyMsg.style.display = (visibleCount === 0 && q) ? 'block' : 'none';
  }
};

window.clearSidebarSearch = function() {
  const inp = document.getElementById('sidebarSearchInput');
  if (inp) {
    inp.value = '';
    onSidebarSearchInput('');
    inp.focus();
  }
};

window.filterSidebarSeg = function(seg) {
  window._activeSidebarSeg = seg;
  document.querySelectorAll('#sidebar .seg-pill').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-seg') === seg);
  });
  const inp = document.getElementById('sidebarSearchInput');
  const q = inp ? inp.value : '';
  onSidebarSearchInput(q);
};

// Global cache for Cruce de Datos
window._cruceUsersCache = [];
window._cruceAliasesCache = {};
window._cruceAvailableGroups = [];
window._mktMappingCache = [];
window._activeLogoRowIdx = null;

// =========================================================
// CRUCE DE DATOS: TAB USUARIOS (TEAMMATES DESIGN)
// =========================================================
async function loadConfigUsuarios() {
  const tbody = document.getElementById('tbodyConfigUsuarios');
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">Cargando asesores…</td></tr>';
  try {
    const [res, aliasesRes, groupsRes] = await Promise.all([
      apiCall('GET', '/api/advisors'),
      apiCall('GET', '/api/advisors/aliases/all').catch(() => ({ aliases: {} })),
      apiCall('GET', '/api/advisors/groups').catch(() => ({ groups: [] }))
    ]);
    const users = res.advisors || res || [];
    const aliasesPorUsuario = (aliasesRes && aliasesRes.aliases) || {};
    window._cruceUsersCache = users;
    window._cruceAliasesCache = aliasesPorUsuario;
    window._cruceLeadRepVigenciasCache = (aliasesRes && aliasesRes.lead_rep_vigencias) || {};
    window._usuariosSelection = window._usuariosSelection || new Set();

    const groupNames = new Set(['ADRIANA FLOREZ (GRUPO A-B)', 'NELSON FLOYD (GRUPO 1)', 'RAMIRO GODOY (GRUPO 3)']);
    users.forEach(u => { if (u.lead_rep && u.lead_rep.trim()) groupNames.add(u.lead_rep.trim()); });
    window._cruceAvailableGroups = Array.from(groupNames).sort();

    // Populate grupo filter dropdown
    const grupoSel = document.getElementById('filterUsuariosGrupo');
    if (grupoSel) {
      const prev = grupoSel.value;
      grupoSel.innerHTML = '<option value="">Todos los grupos</option>' +
        window._cruceAvailableGroups.map(g => `<option value="${escHtml(g)}">${escHtml(g)}</option>`).join('');
      grupoSel.value = prev;
    }

    // Populate bulk grupo dropdown (same list)
    const bulkSel = document.getElementById('usuariosBulkGrupo');
    if (bulkSel) {
      bulkSel.innerHTML = '<option value="">Cambiar grupo…</option>' +
        window._cruceAvailableGroups.map(g => `<option value="${escHtml(g)}">${escHtml(g)}</option>`).join('') +
        '<option value="__NONE__">— Sin grupo —</option>';
    }

    if (!users.length) {
      if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px 16px;color:var(--text-muted);font-size:13px;line-height:1.5;"><strong style="display:block;color:var(--text-secondary);font-size:14px;margin-bottom:6px;">No hay asesores para configurar</strong>Crea un usuario en la sección Usuarios y vuelve aquí para vincular sus alias.</td></tr>';
      const badge = document.getElementById('badgeCountUsuarios');
      if (badge) badge.textContent = '0 usuarios';
      updateUsuariosBulkBar();
      return;
    }

    filterUsuariosTable();
  } catch(e) {
    console.error(e);
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger);font-size:12px;">No se pudieron cargar los asesores. Reintenta en unos segundos.</td></tr>';
  }
}

function _renderUsuariosRow(u) {
  const aliasesPorUsuario = window._cruceAliasesCache || {};
  const isActivo = !!(u.active || u.activo);
  const name = escHtml(u.name || u.nombre || 'Sin Nombre');
  const email = escHtml(u.email || '');
  const ubicacion = escHtml(u.ubicacion || '—');
  const leadRep = escHtml(u.lead_rep || 'Sin grupo');

  const initial = (u.name || u.nombre || 'U').charAt(0).toUpperCase();
  const avatarHtml = (u.foto_thumb_url || u.foto_url)
    ? `<div class="cruce-avatar"><img src="${escHtml(u.foto_thumb_url || u.foto_url)}" alt="${name}" onerror="this.parentElement.textContent='${escHtml(initial)}'"></div>`
    : `<div class="cruce-avatar">${initial}</div>`;

  const userAliases = aliasesPorUsuario[u.id] || [];
  const fgList = userAliases.filter(a => a.fuente === 'fastgem');
  const rcList = userAliases.filter(a => a.fuente === 'ringcentral');

  let aliasesHtml = '';
  if (!userAliases.length) {
    aliasesHtml = '<span style="font-size:11px;color:var(--text-muted);font-style:italic;">Sin aliases vinculados</span>';
  } else {
    aliasesHtml = '<div class="cruce-aliases-preview">';
    if (fgList.length) aliasesHtml += `<span class="alias-tag fg" title="${fgList.map(a=>a.alias).join(', ')}">${fgList.length} Fastgem</span>`;
    if (rcList.length) aliasesHtml += `<span class="alias-tag rc" title="${rcList.map(a=>a.alias).join(', ')}">${rcList.length} RC</span>`;
    aliasesHtml += '</div>';
  }

  const nameForBtn = escHtml((u.name || u.nombre || 'usuario')).replace(/'/g, "\\'");
  const selected = (window._usuariosSelection && window._usuariosSelection.has(u.id)) ? 'checked' : '';

  return `
    <tr data-id="${u.id}">
      <td style="text-align:center;">
        <input type="checkbox" class="usuarioRowCheckbox" data-id="${u.id}" ${selected} onchange="onUsuarioRowCheckboxChange(${u.id}, this.checked)">
      </td>
      <td>
        <div class="cruce-user-cell">
          ${avatarHtml}
          <div class="cruce-user-info">
            <span class="cruce-user-name">${name}</span>
            <span class="cruce-user-email">${email}</span>
          </div>
        </div>
      </td>
      <td>
        <span class="badge-loc">
          <span class="badge-loc-dot"></span>
          ${ubicacion}
        </span>
      </td>
      <td>
        <span class="badge-group" title="${leadRep}">${leadRep}</span>
      </td>
      <td>${aliasesHtml}</td>
      <td style="text-align:center;">
        <button type="button" class="btn-toggle-onoff ${isActivo ? 'is-on' : 'is-off'}" onclick="toggleUserStatusQuick(${u.id}, this)" title="${isActivo ? 'Desactivar asesor' : 'Activar asesor'}">
          <span class="power-icon">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>
          </span>
          <span class="onoff-text">${isActivo ? 'ON' : 'OFF'}</span>
        </button>
      </td>
      <td style="text-align:right;">
        <div style="display:inline-flex; gap:4px; align-items:center;">
          <button type="button" class="btn-action-edit" onclick="openEditUserCruceModal(${u.id})" title="Editar datos y aliases de ${name}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button type="button" class="btn-action-edit" onclick="openMergeUsuarioModal(${u.id}, '${nameForBtn}')" title="Fusionar con otro usuario (absorber este en otro)" style="color:var(--accent);">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"></path><path d="M21 8V5a2 2 0 0 0-2-2h-3"></path><path d="M3 16v3a2 2 0 0 0 2 2h3"></path><path d="M16 21h3a2 2 0 0 0 2-2v-3"></path><path d="M12 8v8"></path><path d="M8 12h8"></path></svg>
          </button>
          <button type="button" class="btn-action-edit" onclick="archiveUsuarioCruce(${u.id}, '${nameForBtn}')" title="Dar de baja (archivar, conserva historial)" style="color:var(--warning, #d97706);">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8v13H3V8"></path><path d="M1 3h22v5H1z"></path><path d="M10 12h4"></path></svg>
          </button>
          <button type="button" class="btn-action-edit" onclick="deleteUsuarioCruce(${u.id}, '${nameForBtn}')" title="Eliminar definitivamente (usuarios de prueba)" style="color:var(--danger);">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"></path></svg>
          </button>
        </div>
      </td>
    </tr>`;
}

window._usuariosPageSize = 20;
window._usuariosRenderLimit = 20;

window.filterUsuariosTable = function(resetLimit = true) {
  const tbody = document.getElementById('tbodyConfigUsuarios');
  if (!tbody) return;

  const q = (document.getElementById('filterUsuariosInput')?.value || '').trim().toLowerCase();
  const fGrupo = (document.getElementById('filterUsuariosGrupo')?.value || '').trim().toLowerCase();
  const fEstado = (document.getElementById('filterUsuariosEstado')?.value || '').trim().toLowerCase();

  let list = (window._cruceUsersCache || []).slice();
  const aliasesPorUsuario = window._cruceAliasesCache || {};

  if (fGrupo) {
    list = list.filter(u => (u.lead_rep || '').toLowerCase() === fGrupo);
  }
  if (fEstado === 'on') {
    list = list.filter(u => !!(u.active || u.activo));
  } else if (fEstado === 'off') {
    list = list.filter(u => !(u.active || u.activo));
  }
  let exactUsers = null;
  let matchUsers = null;
  if (q) {
    const qNorm = typeof _normAliasName === 'function' ? _normAliasName(q) : q;
    const exactBucket = [];
    const matchBucket = [];
    list.forEach(u => {
      const rawName = (u.name || u.nombre || '').trim();
      const nameLow = rawName.toLowerCase();
      const emailLow = (u.email || '').trim().toLowerCase();
      const ubicLow = (u.ubicacion || '').trim().toLowerCase();
      const grupoLow = (u.lead_rep || '').trim().toLowerCase();
      const aliases = aliasesPorUsuario[u.id] || [];
      const aliasLows = aliases.map(a => (a.alias || '').trim().toLowerCase());

      if (nameLow === q || emailLow === q || aliasLows.includes(q)) {
        exactBucket.push({ u, rank: 0 });
      } else if (nameLow.startsWith(q) || emailLow.startsWith(q)) {
        exactBucket.push({ u, rank: 1 });
      } else if (nameLow.includes(q) || emailLow.includes(q) || aliasLows.some(a => a.includes(q))) {
        exactBucket.push({ u, rank: 2 });
      } else {
        const nameNorm = typeof _normAliasName === 'function' ? _normAliasName(rawName) : nameLow;
        const sim = (typeof _similarity === 'function' && qNorm) ? _similarity(nameNorm, qNorm) : 0;
        const matchNorm = qNorm && nameNorm.includes(qNorm);
        const matchGrupo = grupoLow.includes(q);
        const matchUbic = ubicLow.includes(q);
        if (matchGrupo || matchUbic || matchNorm || sim >= 0.55) {
          const score = matchNorm ? (2 + sim) : matchGrupo ? (1 + sim) : matchUbic ? (0.8 + sim) : sim;
          matchBucket.push({ u, score });
        }
      }
    });
    exactBucket.sort((a, b) => (a.rank - b.rank) || ((a.u.name || a.u.nombre || '').localeCompare(b.u.name || b.u.nombre || '', 'es', { sensitivity: 'base' })));
    matchBucket.sort((a, b) => (b.score - a.score) || ((a.u.name || a.u.nombre || '').localeCompare(b.u.name || b.u.nombre || '', 'es', { sensitivity: 'base' })));
    exactUsers = exactBucket.map(x => x.u);
    matchUsers = matchBucket.map(x => x.u);
    list = [...exactUsers, ...matchUsers];
  }

  if (resetLimit) window._usuariosRenderLimit = window._usuariosPageSize;
  const limit = Math.min(window._usuariosRenderLimit || window._usuariosPageSize, list.length);
  const sliced = list.slice(0, limit);

  const badge = document.getElementById('badgeCountUsuarios');
  if (badge) {
    const total = (window._cruceUsersCache || []).length;
    const filtered = list.length;
    if (filtered === total) {
      badge.textContent = `${sliced.length}/${total} usuarios`;
    } else {
      badge.textContent = `${sliced.length}/${filtered} (filtrados de ${total})`;
    }
  }

  if (!list.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:13px;">
          ${q || fGrupo || fEstado ? 'No se encontraron usuarios con los filtros aplicados.' : 'No hay usuarios para configurar.'}
        </td>
      </tr>`;
    window._usuariosVisibleIds = [];
    updateUsuariosBulkBar();
    return;
  }

  let html = '';
  if (q && exactUsers && matchUsers) {
    const exactSlice = sliced.filter(u => exactUsers.includes(u));
    const matchSlice = sliced.filter(u => matchUsers.includes(u));
    if (exactSlice.length) {
      html += `<tr><td colspan="7" style="padding:6px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--accent);background:var(--bg-secondary);">🎯 Búsqueda exacta (${exactUsers.length})</td></tr>`;
      html += exactSlice.map(_renderUsuariosRow).join('');
    }
    if (matchSlice.length) {
      html += `<tr><td colspan="7" style="padding:6px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted);background:var(--bg-secondary);">🔍 Coincidencias por grupo / similitud (${matchUsers.length})</td></tr>`;
      html += matchSlice.map(_renderUsuariosRow).join('');
    }
  } else {
    html = sliced.map(_renderUsuariosRow).join('');
  }
  const remaining = list.length - sliced.length;
  if (remaining > 0) {
    const next = Math.min(window._usuariosPageSize, remaining);
    html += `
      <tr class="usuarios-load-more-row">
        <td colspan="7" style="text-align:center;padding:16px;background:var(--bg-card-alt);">
          <button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreUsuarios()" style="font-size:12px;padding:6px 16px;">
            Cargar ${next} más (${remaining} restantes)
          </button>
        </td>
      </tr>`;
  }
  tbody.innerHTML = html;
  window._usuariosVisibleIds = sliced.map(u => u.id);
  updateUsuariosBulkBar();
};

window.loadMoreUsuarios = function() {
  window._usuariosRenderLimit = (window._usuariosRenderLimit || window._usuariosPageSize) + window._usuariosPageSize;
  window.filterUsuariosTable(false);
};

// Selección múltiple de la tabla de usuarios
window._usuariosSelection = new Set();
window._usuariosVisibleIds = [];

window.onUsuarioRowCheckboxChange = function(id, checked) {
  if (!window._usuariosSelection) window._usuariosSelection = new Set();
  if (checked) window._usuariosSelection.add(id);
  else window._usuariosSelection.delete(id);
  updateUsuariosBulkBar();
};

window.toggleSelectAllUsuarios = function(checked) {
  if (!window._usuariosSelection) window._usuariosSelection = new Set();
  const ids = window._usuariosVisibleIds || [];
  if (checked) ids.forEach(id => window._usuariosSelection.add(id));
  else ids.forEach(id => window._usuariosSelection.delete(id));
  document.querySelectorAll('.usuarioRowCheckbox').forEach(cb => { cb.checked = checked; });
  updateUsuariosBulkBar();
};

window.clearUsuariosSelection = function() {
  if (window._usuariosSelection) window._usuariosSelection.clear();
  document.querySelectorAll('.usuarioRowCheckbox').forEach(cb => { cb.checked = false; });
  const all = document.getElementById('usuariosSelectAll');
  if (all) all.checked = false;
  updateUsuariosBulkBar();
};

function updateUsuariosBulkBar() {
  const bar = document.getElementById('usuariosBulkBar');
  const count = document.getElementById('usuariosBulkCount');
  const all = document.getElementById('usuariosSelectAll');
  const sel = window._usuariosSelection || new Set();
  const n = sel.size;
  if (count) count.textContent = n;
  if (bar) bar.style.display = n > 0 ? 'flex' : 'none';
  if (all) {
    const visible = window._usuariosVisibleIds || [];
    all.checked = visible.length > 0 && visible.every(id => sel.has(id));
  }
}

function _getSelectedUsuariosForAction() {
  const sel = window._usuariosSelection || new Set();
  const ids = Array.from(sel);
  const byId = new Map((window._cruceUsersCache || []).map(u => [u.id, u]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

function _ensureBulkProgressOverlay() {
  let el = document.getElementById('usuariosBulkProgressOverlay');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'usuariosBulkProgressOverlay';
  el.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:10050;align-items:center;justify-content:center;';
  el.innerHTML = `
    <div style="background:var(--bg-card);border:1px solid var(--accent);border-radius:12px;padding:22px 28px;min-width:340px;max-width:92vw;box-shadow:0 10px 30px rgba(0,0,0,0.3);">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
        <div class="spinner"></div>
        <div>
          <div id="usuariosBulkProgressTitle" style="font-size:14px;font-weight:700;color:var(--text-primary);">Procesando…</div>
          <div id="usuariosBulkProgressText" style="font-size:12px;color:var(--text-muted);margin-top:2px;">0 de 0</div>
        </div>
      </div>
      <div style="height:8px;background:var(--bg-secondary);border-radius:4px;overflow:hidden;">
        <div id="usuariosBulkProgressBar" style="height:100%;width:0%;background:var(--accent);transition:width 0.2s ease;"></div>
      </div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:10px;text-align:center;">No cierres esta ventana ni refresques.</div>
    </div>`;
  document.body.appendChild(el);
  return el;
}

function _showBulkProgress(label, total) {
  const el = _ensureBulkProgressOverlay();
  const t = document.getElementById('usuariosBulkProgressTitle');
  const txt = document.getElementById('usuariosBulkProgressText');
  const bar = document.getElementById('usuariosBulkProgressBar');
  if (t) t.textContent = label;
  if (txt) txt.textContent = `0 de ${total}`;
  if (bar) bar.style.width = '0%';
  el.style.display = 'flex';
}

function _updateBulkProgress(current, total) {
  const txt = document.getElementById('usuariosBulkProgressText');
  const bar = document.getElementById('usuariosBulkProgressBar');
  if (txt) txt.textContent = `${current} de ${total}`;
  if (bar) bar.style.width = `${Math.round((current / Math.max(total, 1)) * 100)}%`;
}

function _hideBulkProgress() {
  const el = document.getElementById('usuariosBulkProgressOverlay');
  if (el) el.style.display = 'none';
}

async function _runBulkUsuariosOp(users, label, runOne) {
  _showBulkProgress(`${label}…`, users.length);
  // Deshabilitar la barra para evitar doble clic
  const barEl = document.getElementById('usuariosBulkBar');
  if (barEl) barEl.querySelectorAll('button, select').forEach(x => x.disabled = true);

  let ok = 0, fail = 0;
  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    try {
      await runOne(u);
      ok++;
    } catch (err) {
      fail++;
      console.warn(`[bulk ${label}]`, u.id, err && err.message);
    }
    _updateBulkProgress(i + 1, users.length);
  }

  _hideBulkProgress();
  if (barEl) barEl.querySelectorAll('button, select').forEach(x => x.disabled = false);

  showToast(
    fail === 0
      ? `${label}: ${ok} usuario(s) procesados.`
      : `${label}: ${ok} OK, ${fail} con error.`,
    fail === 0 ? 'success' : 'warning',
    6000
  );
  clearUsuariosSelection();
  await loadConfigUsuarios();
}

window.bulkArchiveUsuarios = async function() {
  const users = _getSelectedUsuariosForAction();
  if (!users.length) return;
  const names = users.slice(0, 5).map(u => u.name || u.nombre).join(', ') + (users.length > 5 ? `, …` : '');
  const ok = confirm(
    `Dar de baja a ${users.length} usuario(s):\n\n${names}\n\n` +
    `• Perderán el acceso al sistema de inmediato.\n` +
    `• Sus leads pendientes vuelven a la cola.\n` +
    `• Se conserva su historial.\n\n¿Continuar?`
  );
  if (!ok) return;
  await _runBulkUsuariosOp(users, 'Dados de baja', (u) => apiCall('DELETE', `/api/advisors/${u.id}`));
};

window.bulkDeleteUsuarios = async function() {
  const users = _getSelectedUsuariosForAction();
  if (!users.length) return;
  const names = users.slice(0, 5).map(u => u.name || u.nombre).join(', ') + (users.length > 5 ? `, …` : '');
  const FRASE = 'ELIMINAR';
  const escrito = prompt(
    `Eliminar definitivamente a ${users.length} usuario(s):\n\n${names}\n\n` +
    `• Sus cuentas se borran de la base. Esto NO se puede deshacer.\n` +
    `• Sus leads vuelven a la cola sin asignar.\n` +
    `• Sus métricas históricas desaparecen.\n\n` +
    `Para confirmar, escribe: ${FRASE}`
  );
  if (escrito === null) return;
  if (escrito.trim().toUpperCase() !== FRASE) {
    showToast('Confirmación incorrecta. No se eliminó nada.', 'warning');
    return;
  }
  await _runBulkUsuariosOp(users, 'Eliminados', (u) => apiCall('DELETE', `/api/advisors/${u.id}/purge`, { confirmar: FRASE }));
};

window.bulkToggleEstadoUsuarios = async function(activate) {
  const users = _getSelectedUsuariosForAction();
  if (!users.length) return;
  const label = activate ? 'Activar' : 'Desactivar';
  if (!confirm(`${label} a ${users.length} usuario(s)?`)) return;
  await _runBulkUsuariosOp(users, activate ? 'Activados' : 'Desactivados',
    (u) => apiCall('PUT', `/api/advisors/${u.id}`, { active: !!activate })
  );
};

window.bulkChangeGroupUsuarios = async function() {
  const users = _getSelectedUsuariosForAction();
  if (!users.length) return;
  const sel = document.getElementById('usuariosBulkGrupo');
  const raw = sel ? sel.value.trim() : '';
  if (!raw) { showToast('Elige un grupo primero.', 'warning'); return; }
  const grupo = raw === '__NONE__' ? '' : raw;
  const label = grupo ? `al grupo "${grupo}"` : 'a sin grupo';
  if (!confirm(`Mover ${users.length} usuario(s) ${label}?`)) return;
  await _runBulkUsuariosOp(users, 'Cambio de grupo',
    (u) => apiCall('PUT', `/api/advisors/${u.id}`, { lead_rep: grupo })
  );
};

// Dar de baja (archivar) desde el panel de Cruce de Datos
window.archiveUsuarioCruce = async function(id, name) {
  const ok = confirm(
    `Dar de baja a ${name}\n\n` +
    `• Perderá el acceso al sistema de inmediato.\n` +
    `• Sus leads pendientes y de "volver a llamar" regresan a la cola.\n` +
    `• Se CONSERVA todo su historial: leads completados, ventas, comentarios y actividad.\n` +
    `  Las métricas no se ven afectadas.\n\n` +
    `Podrás restaurarlo más adelante. ¿Continuar?`
  );
  if (!ok) return;

  try {
    const resp = await apiCall('DELETE', `/api/advisors/${id}`);
    const freed = resp && resp.released_leads ? resp.released_leads : 0;
    showToast(
      freed > 0
        ? `${name} dado de baja. ${freed} lead(s) devueltos a la cola.`
        : `${name} dado de baja. Su historial se conserva.`,
      'success', 5000
    );
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// Eliminar definitivamente (purge) desde el panel de Cruce de Datos
// Fusionar: el usuario clicado es el PERDEDOR; se selecciona un GANADOR al que
// mueven todos los aliases, bitácora, leads, comentarios y actividad.
window._mergeLoserId = null;
window._mergeLoserName = '';

window.openMergeUsuarioModal = function(id, name) {
  window._mergeLoserId = id;
  window._mergeLoserName = name;
  const modal = document.getElementById('modalMergeUsuario');
  const loserEl = document.getElementById('mergeLoserName');
  const search = document.getElementById('mergeWinnerSearch');
  const confirmInput = document.getElementById('mergeConfirmInput');
  if (loserEl) loserEl.textContent = name;
  if (search) search.value = '';
  if (confirmInput) confirmInput.value = '';
  filterMergeWinnerList();
  if (modal) modal.style.display = 'flex';
};

window.closeMergeUsuarioModal = function() {
  const modal = document.getElementById('modalMergeUsuario');
  if (modal) modal.style.display = 'none';
  window._mergeLoserId = null;
  window._mergeLoserName = '';
};

window.filterMergeWinnerList = function() {
  const sel = document.getElementById('mergeWinnerSelect');
  if (!sel) return;
  const q = (document.getElementById('mergeWinnerSearch')?.value || '').trim().toLowerCase();
  const users = (window._cruceUsersCache || []).filter(u => u.id !== window._mergeLoserId);
  const list = users.filter(u => {
    if (!q) return true;
    return (u.name || u.nombre || '').toLowerCase().includes(q) ||
           (u.email || '').toLowerCase().includes(q) ||
           (u.lead_rep || '').toLowerCase().includes(q);
  });
  sel.innerHTML = list.map(u => {
    const name = escHtml(u.name || u.nombre || `Usuario #${u.id}`);
    const email = escHtml(u.email || '');
    const grp = escHtml(u.lead_rep || 'Sin grupo');
    return `<option value="${u.id}">${name} — ${email} — ${grp}</option>`;
  }).join('') || '<option disabled>Sin resultados</option>';
};

window.onMergeWinnerChange = function() {
  const sel = document.getElementById('mergeWinnerSelect');
  const hint = document.getElementById('mergeWinnerHint');
  if (!sel || !hint) return;
  const winnerId = parseInt(sel.value, 10);
  const winner = (window._cruceUsersCache || []).find(u => u.id === winnerId);
  if (winner) {
    hint.innerHTML = `Ganador: <strong>${escHtml(winner.name || winner.nombre)}</strong> (${escHtml(winner.email)}). ` +
      `Los datos de "${escHtml(window._mergeLoserName)}" se moverán aquí y luego ese usuario será eliminado.`;
  }
};

window.confirmMergeUsuario = async function() {
  const sel = document.getElementById('mergeWinnerSelect');
  const confirmInput = document.getElementById('mergeConfirmInput');
  const btn = document.getElementById('btnConfirmMerge');
  const winnerId = parseInt(sel?.value || '0', 10);
  const frase = (confirmInput?.value || '').trim().toUpperCase();
  if (!winnerId) { showToast('Selecciona el usuario ganador', 'warning'); return; }
  if (!window._mergeLoserId) { showToast('Falta el usuario perdedor', 'error'); return; }
  if (frase !== 'FUSIONAR') { showToast('Escribe FUSIONAR para confirmar', 'warning'); return; }

  if (btn) { btn.disabled = true; btn.textContent = 'Fusionando…'; }
  try {
    const r = await apiCall('POST', `/api/advisors/${winnerId}/merge`, {
      loser_id: window._mergeLoserId,
      confirmar: 'FUSIONAR'
    });
    const s = r && r.summary || {};
    showToast(
      `Fusionado. ${s.aliases || 0} aliases, ${s.historia || 0} filas de historia, ${s.leads || 0} leads, ${s.comentarios || 0} comentarios movidos.`,
      'success', 8000
    );
    closeMergeUsuarioModal();
    await loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Fusionar y eliminar perdedor'; }
  }
};

window.deleteUsuarioCruce = async function(id, name) {
  const FRASE = 'ELIMINAR';
  const escrito = prompt(
    `Eliminar definitivamente a ${name}\n\n` +
    `• La cuenta se borra de la base. Esto NO se puede deshacer.\n` +
    `• Sus leads NO se borran: vuelven a la cola sin asignar.\n` +
    `• Sus métricas históricas desaparecen (para eso está "Dar de baja").\n\n` +
    `Usa esto solo con usuarios de prueba o limpieza de cuentas inactivas.\n\n` +
    `Para confirmar, escribe: ${FRASE}`
  );
  if (escrito === null) return;
  if (escrito.trim().toUpperCase() !== FRASE) {
    showToast('Confirmación incorrecta. No se eliminó nada.', 'warning');
    return;
  }

  try {
    const r = await apiCall('DELETE', `/api/advisors/${id}/purge`, { confirmar: FRASE });
    const freed = r && r.leads_devueltos_a_cola ? r.leads_devueltos_a_cola : 0;
    showToast(
      freed > 0
        ? `${name} eliminado. ${freed} lead(s) devueltos a la cola.`
        : `${name} eliminado definitivamente.`,
      'success', 6000
    );
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error', 6000);
  }
};

// Quick toggle ON/OFF directly from the table
window.toggleUserStatusQuick = async function(userId, btn) {
  const isCurrentlyOn = btn.classList.contains('is-on');
  const newActive = !isCurrentlyOn;

  btn.classList.toggle('is-on', newActive);
  btn.classList.toggle('is-off', !newActive);
  const textEl = btn.querySelector('.onoff-text');
  if (textEl) textEl.textContent = newActive ? 'ON' : 'OFF';
  btn.disabled = true;

  try {
    const res = await apiCall('PUT', `/api/advisors/${userId}`, { active: newActive });
    if (res && res.user) {
      showToast(newActive ? 'Asesor activado' : 'Asesor desactivado', 'success');
      const u = (window._cruceUsersCache || []).find(x => x.id === userId);
      if (u) u.active = newActive;
    }
  } catch (err) {
    btn.classList.toggle('is-on', isCurrentlyOn);
    btn.classList.toggle('is-off', !isCurrentlyOn);
    if (textEl) textEl.textContent = isCurrentlyOn ? 'ON' : 'OFF';
    showToast('Error al actualizar estado: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
  }
};

// =========================================================
// CRUCE DE DATOS: EDIT USER MODAL
// =========================================================
let _cruceModalActiveStatus = true;

window.onCruceUbicacionChange = function() {
  const sel = document.getElementById('cruceEditUbicacion');
  const otro = document.getElementById('cruceEditUbicacionOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.openEditUserCruceModal = async function(userId) {
  const user = (window._cruceUsersCache || []).find(u => u.id === userId);
  if (!user) return;

  document.getElementById('cruceEditUserId').value = user.id;
  document.getElementById('cruceEditNombre').value = user.name || user.nombre || '';
  document.getElementById('cruceEditEmail').value = user.email || '';
  document.getElementById('cruceEditPrioridad').value = user.prioridad_cola || 'Prioridad 1';
  document.getElementById('cruceEditFotoUrl').value = user.foto_url || '';
  const thumbHidden = document.getElementById('cruceEditFotoThumbUrl');
  if (thumbHidden) thumbHidden.value = user.foto_thumb_url || '';

  // Prioridad de Cola y Rol sólo aplican si el usuario tiene acceso a Leads CRM
  const hasCrm = !!user.has_crm_access;
  const prioridadSel = document.getElementById('cruceEditPrioridad');
  const prioridadHint = document.getElementById('cruceEditPrioridadHint');
  if (prioridadSel) {
    prioridadSel.disabled = !hasCrm;
    prioridadSel.style.opacity = hasCrm ? '1' : '0.5';
  }
  if (prioridadHint) prioridadHint.style.display = hasCrm ? 'none' : 'block';

  const isAdminCaller = esAdministrador(getUser());
  const rolSel = document.getElementById('cruceEditRol');
  const rolGroup = document.getElementById('cruceEditRolGroup');
  if (rolSel) {
    rolSel.value = (user.role === 'team_leader' || user.role === 'administrador') ? user.role : 'asesor';
    rolSel.disabled = !hasCrm || !isAdminCaller;
    rolSel.style.opacity = (hasCrm && isAdminCaller) ? '1' : '0.5';
    rolSel.dataset.initial = rolSel.value;
  }
  if (rolGroup) rolGroup.style.display = (hasCrm && isAdminCaller) ? 'block' : 'none';

  // Title and header
  document.getElementById('cruceModalUserName').textContent = user.name || user.nombre || 'Editar Asesor';
  document.getElementById('cruceModalUserEmail').textContent = user.email || '';

  // Avatar & Photo Thumbnail
  updateCruceModalAvatarUI(user.foto_url, user.name || user.nombre);

  // Lead Rep dropdown
  const lrSelect = document.getElementById('cruceEditLeadRep');
  if (lrSelect) {
    const currentLR = (user.lead_rep || '').trim();
    lrSelect.innerHTML = window._cruceAvailableGroups.map(g =>
      `<option value="${escHtml(g)}" ${g === currentLR ? 'selected' : ''}>${escHtml(g)}</option>`
    ).join('') + `<option value="" ${!currentLR ? 'selected' : ''}>— Sin Grupo —</option>`;
  }

  // Historial de Lead Rep por fechas
  const cachedLrVigs = (window._cruceLeadRepVigenciasCache && window._cruceLeadRepVigenciasCache[userId]) || [];
  window._cruceModalLeadRepVigs = cachedLrVigs.length
    ? cachedLrVigs.map(v => ({ ...v }))
    : (user.lead_rep ? [{ lead_rep: user.lead_rep.trim(), desde: null, hasta: null }] : []);
  renderCruceLeadRepVigencias();

  // Active state
  _cruceModalActiveStatus = !!(user.active || user.activo);
  updateModalStatusButtonUI();

  // Reset inline alias pickers
  ['fastgem', 'ringcentral'].forEach(f => {
    const box = document.getElementById(`inlineAliasBox_${f}`);
    const btnTxt = document.getElementById(`btnTogglePickerText_${f}`);
    if (box) box.style.display = 'none';
    if (btnTxt) btnTxt.textContent = f === 'fastgem' ? '+ Añadir Alias Fastgem' : '+ Añadir Alias RingCentral';
    const s = document.getElementById(`inlineSearch_${f}`);
    if (s) s.value = '';
    const m = document.getElementById(`inlineManualInput_${f}`);
    if (m) m.value = '';
  });

  // Render aliases
  renderCruceModalAliases(userId);

  // Dynamic Options for Ubicación (Requirement 13a) and Ext RingCentral (Requirement 13b)
  const opts = await loadCruceOptions();

  // Ubicación select
  const ubiSelect = document.getElementById('cruceEditUbicacion');
  const ubiOtro = document.getElementById('cruceEditUbicacionOtro');
  if (ubiSelect) {
    const curUbi = (user.ubicacion || '').trim();
    const baseUbis = ['Cali', 'Salvador', 'Peru', 'Venezuela', 'Remoto', 'No asignada'];
    const ubiList = Array.from(new Set([...baseUbis, ...(opts.ubicaciones || []), curUbi].filter(Boolean))).sort();
    let ubiHtml = '<option value="">— Seleccionar Ubicación —</option>';
    ubiList.forEach(u => {
      ubiHtml += `<option value="${escHtml(u)}" ${u === curUbi ? 'selected' : ''}>${escHtml(u)}</option>`;
    });
    ubiHtml += '<option value="__OTRO__">Otro (crear nueva ubicación)…</option>';
    ubiSelect.innerHTML = ubiHtml;
    if (ubiOtro) { ubiOtro.style.display = 'none'; ubiOtro.value = ''; }
  }

  const modal = document.getElementById('modalEditUserCruce');
  if (modal) modal.style.display = 'flex';
};

function updateCruceModalAvatarUI(photoUrl, name) {
  const preview = document.getElementById('cruceModalAvatarPreview');
  const thumb = document.getElementById('cruceModalPhotoThumbnail');
  const btnRemove = document.getElementById('btnRemoveCrucePhoto');

  const initial = (name || 'U').charAt(0).toUpperCase();

  if (photoUrl && photoUrl !== '__CLEAR__') {
    if (preview) preview.innerHTML = `<img src="${escHtml(photoUrl)}" style="width:100%;height:100%;object-fit:cover;">`;
    if (thumb) thumb.innerHTML = `<img src="${escHtml(photoUrl)}" style="width:100%;height:100%;object-fit:cover;">`;
    if (btnRemove) btnRemove.style.display = 'inline-block';
  } else {
    if (preview) preview.innerHTML = initial;
    if (thumb) thumb.innerHTML = `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.user.replace('width="15" height="15"', 'width="26" height="26"')}</span>`;
    if (btnRemove) btnRemove.style.display = 'none';
  }
}

window.toggleModalUserStatus = function() {
  _cruceModalActiveStatus = !_cruceModalActiveStatus;
  updateModalStatusButtonUI();
};

function updateModalStatusButtonUI() {
  const btn = document.getElementById('cruceModalToggleStatus');
  const txt = document.getElementById('cruceModalStatusText');
  const lbl = document.getElementById('cruceModalStatusLabel');
  if (!btn) return;
  btn.classList.toggle('is-on', _cruceModalActiveStatus);
  btn.classList.toggle('is-off', !_cruceModalActiveStatus);
  if (txt) txt.textContent = _cruceModalActiveStatus ? 'ON' : 'OFF';
  if (lbl) lbl.textContent = _cruceModalActiveStatus ? 'Asesor Activo' : 'Asesor Inactivo';
}

// Cache local de huérfanos para el selector integrado
let _inlineOrphansCache = { fastgem: [], ringcentral: [] };

function renderCruceModalAliases(userId) {
  const aliases = (window._cruceAliasesCache && window._cruceAliasesCache[userId]) || [];
  const fgChips = document.getElementById('cruceModalFastgemChips');
  const rcChips = document.getElementById('cruceModalRingChips');

  const fgList = aliases.filter(a => a.fuente === 'fastgem');
  const rcList = aliases.filter(a => a.fuente === 'ringcentral');

  // Actualizar badges de conteo
  const fgBadge = document.getElementById('cruceFastgemCountBadge');
  const rcBadge = document.getElementById('cruceRingCountBadge');
  if (fgBadge) fgBadge.textContent = `${fgList.length} vinculado${fgList.length === 1 ? '' : 's'}`;
  if (rcBadge) rcBadge.textContent = `${rcList.length} vinculado${rcList.length === 1 ? '' : 's'}`;

  const renderChipList = (list, emptyMsg, fuente) => {
    if (!list.length) {
      return `<span style="font-size:11px;color:var(--text-muted);font-style:italic;padding:4px;">${emptyMsg}</span>`;
    }
    return list.map(a => {
      const hasRange = !!(a.desde || a.hasta);
      const isActual = !a.hasta;
      const rangeTxt = hasRange ? `${escHtml(a.desde || 'Origen')} → ${escHtml(a.hasta || 'Actual')}` : 'Todo';
      const chipBg = isActual ? 'rgba(22,163,74,0.08)' : 'var(--bg-card)';
      const chipBorder = isActual ? '#16a34a' : 'var(--border)';
      const btnBg = isActual ? 'rgba(22,163,74,0.16)' : 'rgba(100,116,139,0.12)';
      const btnColor = isActual ? '#15803d' : 'var(--text-muted)';
      return `
        <span class="alias-chip" style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px 3px 10px;background:${chipBg};border:1.5px solid ${chipBorder};border-radius:999px;font-size:12px;">
          <span style="font-weight:${isActual ? '600' : '500'};">${escHtml(a.alias)}</span>
          <button type="button" onclick="openAdvisorAliasVigenciaEditor(${userId}, ${a.id}, '${fuente}')" title="Editar fechas de vigencia" style="border:0;background:${btnBg};color:${btnColor};border-radius:999px;padding:1px 7px;font-size:10.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">${HUB_ICONS.cal} ${rangeTxt}</button>
          <button type="button" onclick="removeAliasFromModal(${userId}, ${a.id}, this)" style="border:0;background:transparent;color:var(--danger);cursor:pointer;font-size:14px;line-height:1;padding:0 2px;">×</button>
        </span>`;
    }).join('');
  };

  if (fgChips) fgChips.innerHTML = renderChipList(fgList, 'Sin aliases de Fastgem', 'fastgem');
  if (rcChips) rcChips.innerHTML = renderChipList(rcList, 'Sin aliases de RingCentral', 'ringcentral');
}

function getOtherAdvisorAliasUsages(userId, aliasId, fuente, aliasName) {
  const usages = [];
  const target = String(aliasName || '').trim().toLowerCase();
  Object.entries(window._cruceAliasesCache || {}).forEach(([uid, list]) => {
    const uObj = (window._cruceUsersCache || []).find(x => Number(x.id) === Number(uid));
    const owner = (uObj && (uObj.name || uObj.nombre)) || `Usuario #${uid}`;
    (list || []).forEach(a => {
      if (Number(a.id) === Number(aliasId)) return;
      if (a.fuente === fuente && String(a.alias || '').trim().toLowerCase() === target) {
        usages.push({ id: a.id, usuario_id: Number(uid), owner, desde: a.desde || null, hasta: a.hasta || null });
      }
    });
  });
  return usages;
}

window.syncAdvisorAliasVigenciaUI = function(fuente) {
  const dEl = document.getElementById(`cruceAlEdDesde_${fuente}`);
  const hEl = document.getElementById(`cruceAlEdHasta_${fuente}`);
  const bOrig = document.getElementById(`cruceAlEdBtnOrigen_${fuente}`);
  const bAct = document.getElementById(`cruceAlEdBtnActual_${fuente}`);
  const errEl = document.getElementById(`cruceAlEdErr_${fuente}`);
  const saveBtn = document.getElementById(`cruceAlEdSave_${fuente}`);
  if (!dEl || !hEl) return true;

  const desde = (dEl.value || '').trim() || null;
  const hasta = (hEl.value || '').trim() || null;

  // Encender Origen/Actual cuando está vacío y bajar opacidad al input de fecha
  const applyBtnState = (btn, inp, isOn) => {
    if (btn) {
      btn.style.background = isOn ? 'var(--accent)' : 'transparent';
      btn.style.color = isOn ? '#ffffff' : 'var(--text-secondary)';
      btn.style.borderColor = isOn ? 'var(--accent)' : 'var(--border)';
      btn.style.fontWeight = isOn ? '600' : '500';
    }
    if (inp) {
      inp.style.opacity = isOn ? '0.45' : '1';
      inp.style.background = isOn ? 'var(--bg-secondary)' : 'var(--bg-card)';
      inp.style.color = isOn ? 'var(--text-muted)' : 'var(--text-primary)';
    }
  };
  applyBtnState(bOrig, dEl, !desde);
  applyBtnState(bAct, hEl, !hasta);

  let errMsg = '';
  if (desde && hasta && desde > hasta) {
    errMsg = `Desde (${desde}) no puede ser mayor que Hasta (${hasta}).`;
  } else {
    const ctx = window._advisorAliasEdCtx && window._advisorAliasEdCtx[fuente];
    const usages = (ctx && ctx.otherUsages) || [];
    const curD = desde || '1900-01-01';
    const curH = hasta || '2999-12-31';
    for (const u of usages) {
      const uD = u.desde || '1900-01-01';
      const uH = u.hasta || '2999-12-31';
      if (curD <= uH && uD <= curH) {
        errMsg = `Las fechas se traslapan con "${u.owner}" (${u.desde || 'Origen'} → ${u.hasta || 'Actual'}).`;
        break;
      }
    }
  }
  if (errEl) {
    errEl.textContent = errMsg;
    errEl.style.display = errMsg ? 'block' : 'none';
  }
  if (saveBtn) saveBtn.disabled = !!errMsg;
  return !errMsg;
};

window.openAdvisorAliasVigenciaEditor = function(userId, aliasId, fuente) {
  const aliases = (window._cruceAliasesCache && window._cruceAliasesCache[userId]) || [];
  const item = aliases.find(a => Number(a.id) === Number(aliasId));
  const chipsEl = document.getElementById(fuente === 'fastgem' ? 'cruceModalFastgemChips' : 'cruceModalRingChips');
  if (!item || !chipsEl) return;

  const otherUsages = getOtherAdvisorAliasUsages(userId, aliasId, fuente, item.alias);
  if (!window._advisorAliasEdCtx) window._advisorAliasEdCtx = {};
  window._advisorAliasEdCtx[fuente] = { userId, aliasId, otherUsages };

  let minAttr = '';
  let maxAttr = '';
  const blockedLabels = otherUsages.map(u => `${u.owner}: ${u.desde || 'Origen'} → ${u.hasta || 'Actual'}`);
  otherUsages.forEach(u => {
    if (!u.desde && u.hasta) {
      const nd = addDaysIso(u.hasta, 1);
      if (!minAttr || nd > minAttr) minAttr = nd;
    }
    if (u.desde && !u.hasta) {
      const pd = addDaysIso(u.desde, -1);
      if (!maxAttr || pd < maxAttr) maxAttr = pd;
    }
  });

  let ed = document.getElementById(`cruceAliasVigEd_${fuente}`);
  if (!ed) {
    ed = document.createElement('div');
    ed.id = `cruceAliasVigEd_${fuente}`;
    ed.style.cssText = 'width:100%; margin-top:6px; padding:10px 12px; background:var(--bg-card); border:1px solid var(--accent); border-radius:8px; display:flex; flex-direction:column; gap:8px; font-size:11.5px;';
    chipsEl.parentNode.insertBefore(ed, chipsEl.nextSibling);
  }
  ed.innerHTML = `
    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
      <strong style="color:var(--text-primary); display:inline-flex; align-items:center; gap:5px;">${HUB_ICONS.cal} ${escHtml(item.alias)}</strong>
      <label style="color:var(--text-muted); margin-left:4px;">Desde:</label>
      <input type="date" id="cruceAlEdDesde_${fuente}" value="${escHtml(item.desde || '')}" ${minAttr ? `min="${minAttr}"` : ''} ${maxAttr ? `max="${maxAttr}"` : ''} class="form-control" style="width:130px; padding:3px 6px; font-size:11.5px;" onchange="syncAdvisorAliasVigenciaUI('${fuente}')">
      <button type="button" id="cruceAlEdBtnOrigen_${fuente}" class="btn btn-ghost btn-sm" onclick="document.getElementById('cruceAlEdDesde_${fuente}').value=''; syncAdvisorAliasVigenciaUI('${fuente}');" style="font-size:10.5px; padding:2px 8px; border:1px solid var(--border);">Origen</button>
      <label style="color:var(--text-muted); margin-left:4px;">Hasta:</label>
      <input type="date" id="cruceAlEdHasta_${fuente}" value="${escHtml(item.hasta || '')}" ${minAttr ? `min="${minAttr}"` : ''} ${maxAttr ? `max="${maxAttr}"` : ''} class="form-control" style="width:130px; padding:3px 6px; font-size:11.5px;" onchange="syncAdvisorAliasVigenciaUI('${fuente}')">
      <button type="button" id="cruceAlEdBtnActual_${fuente}" class="btn btn-ghost btn-sm" onclick="document.getElementById('cruceAlEdHasta_${fuente}').value=''; syncAdvisorAliasVigenciaUI('${fuente}');" style="font-size:10.5px; padding:2px 8px; border:1px solid var(--border);">Actual</button>
      <button type="button" id="cruceAlEdSave_${fuente}" class="btn btn-primary btn-sm" onclick="saveAdvisorAliasVigencia(${userId}, ${aliasId}, '${fuente}')" style="font-size:11px; padding:3px 10px; margin-left:auto;">Guardar</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('cruceAliasVigEd_${fuente}')?.remove()" style="font-size:11px; padding:3px 8px;">Cancelar</button>
    </div>
    ${blockedLabels.length ? `<div style="font-size:11px; color:var(--warning); display:flex; align-items:center; gap:5px;">${HUB_ICONS.lock} <span>Fechas bloqueadas: ${escHtml(blockedLabels.join(' · '))}</span></div>` : ''}
    <div id="cruceAlEdErr_${fuente}" style="display:none; font-size:11px; color:var(--danger); font-weight:600;"></div>
  `;
  syncAdvisorAliasVigenciaUI(fuente);
};

window.saveAdvisorAliasVigencia = async function(userId, aliasId, fuente) {
  if (!syncAdvisorAliasVigenciaUI(fuente)) return;
  const desde = (document.getElementById(`cruceAlEdDesde_${fuente}`)?.value || '').trim() || null;
  const hasta = (document.getElementById(`cruceAlEdHasta_${fuente}`)?.value || '').trim() || null;
  try {
    await apiCall('PUT', `/api/advisors/${userId}/aliases/${aliasId}/vigencia`, { desde, hasta });
    const aliases = (window._cruceAliasesCache && window._cruceAliasesCache[userId]) || [];
    const item = aliases.find(a => Number(a.id) === Number(aliasId));
    if (item) { item.desde = desde; item.hasta = hasta; }
    document.getElementById(`cruceAliasVigEd_${fuente}`)?.remove();
    renderCruceModalAliases(userId);
    showToast('Vigencia del alias actualizada', 'success');
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

window.removeAliasFromModal = async function(userId, aliasId, btn) {
  if (!confirm('¿Quitar este alias? Volverá a quedar libre para reasignar.')) return;
  const removedItem = (window._cruceAliasesCache[userId] || []).find(a => Number(a.id) === Number(aliasId));
  try {
    await apiCall('DELETE', `/api/advisors/${userId}/aliases/${aliasId}`);
    if (window._cruceAliasesCache[userId]) {
      window._cruceAliasesCache[userId] = window._cruceAliasesCache[userId].filter(a => a.id !== aliasId);
    }
    if (removedItem && removedItem.alias && removedItem.fuente) {
      if (!window._recentlyUnlinkedAliases) window._recentlyUnlinkedAliases = { fastgem: [], ringcentral: [] };
      const fKey = removedItem.fuente.toLowerCase();
      if (window._recentlyUnlinkedAliases[fKey] && !window._recentlyUnlinkedAliases[fKey].some(x => x.toLowerCase() === removedItem.alias.trim().toLowerCase())) {
        window._recentlyUnlinkedAliases[fKey].push(removedItem.alias.trim());
      }
    }
    renderCruceModalAliases(userId);
    showToast('Alias quitado', 'success');

    // Si los selectores integrados están abiertos, refrescar huérfanos
    ['fastgem', 'ringcentral'].forEach(f => {
      const box = document.getElementById(`inlineAliasBox_${f}`);
      if (box && box.style.display !== 'none') {
        loadInlineOrphans(f);
      }
    });

    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

window.toggleInlineAliasPicker = async function(fuente) {
  const box = document.getElementById(`inlineAliasBox_${fuente}`);
  const btnTxt = document.getElementById(`btnTogglePickerText_${fuente}`);
  if (!box) return;
  const isHidden = box.style.display === 'none' || !box.style.display;
  if (isHidden) {
    box.style.display = 'block';
    if (btnTxt) btnTxt.textContent = '✕ Cerrar';
    await loadInlineOrphans(fuente);
    const searchInput = document.getElementById(`inlineSearch_${fuente}`);
    if (searchInput) searchInput.focus();
  } else {
    box.style.display = 'none';
    if (btnTxt) btnTxt.textContent = fuente === 'fastgem' ? '+ Añadir Alias Fastgem' : '+ Añadir Alias RingCentral';
  }
};

async function loadInlineOrphans(fuente) {
  const container = document.getElementById(`inlineOrphansList_${fuente}`);
  if (!container) return;
  container.innerHTML = '<div style="padding:12px;text-align:center;color:var(--text-muted);font-size:12px;">Cargando datos…</div>';
  try {
    const res = await apiCall('GET', `/api/advisors/aliases/orphans?fuente=${encodeURIComponent(fuente)}`);
    const list = (res && res.orphans) || [];
    const extra = (window._recentlyUnlinkedAliases && window._recentlyUnlinkedAliases[fuente]) || [];
    const seen = new Set(list.map(o => (o.alias || '').trim().toLowerCase()));
    extra.forEach(al => {
      if (!seen.has(al.toLowerCase())) {
        list.unshift({ alias: al, fuente, cuantos: 0 });
        seen.add(al.toLowerCase());
      }
    });
    _inlineOrphansCache[fuente] = list;
    filterInlineOrphans(fuente);
  } catch (err) {
    container.innerHTML = `<div style="padding:12px;text-align:center;color:var(--danger);font-size:12px;">Error cargando datos: ${escHtml(err.message)}</div>`;
  }
}

function getUserAssignedAliasesMap(fuente, excludeUserId) {
  const used = new Map();
  const usersById = new Map((window._cruceUsersCache || []).map(u => [Number(u.id), u.name || u.nombre || `Usuario #${u.id}`]));
  Object.entries(window._cruceAliasesCache || {}).forEach(([uidStr, arr]) => {
    const uid = Number(uidStr);
    if (uid === Number(excludeUserId)) return;
    const ownerName = usersById.get(uid) || `Usuario #${uid}`;
    (arr || []).forEach(a => {
      if ((a.fuente || '').toLowerCase() === fuente.toLowerCase() && a.alias) {
        used.set(a.alias.trim().toLowerCase(), { userId: uid, userName: ownerName, alias: a.alias });
      }
    });
  });
  return used;
}

window._inlineListLimits = window._inlineListLimits || { fastgem: 5, ringcentral: 5 };

window.loadMoreInlineOrphans = function(fuente) {
  window._inlineListLimits[fuente] = (window._inlineListLimits[fuente] || 5) + 15;
  filterInlineOrphans(fuente, true);
};

// Particiona resultados de búsqueda en Cruce de Datos en:
// 1) exact: coincidencia exacta / subcadena literal (priorizando === y startsWith)
// 2) match: coincidencia aproximada (normalizada sin tildes/prefijos o similitud Dice >= 0.55)
function _cruceSplitExactAndMatch(items, rawQ, getText, getDigits) {
  const q = String(rawQ || '').trim().toLowerCase();
  const qNorm = typeof _normAliasName === 'function' ? _normAliasName(q) : q;
  const qDigits = typeof normPhoneDigits === 'function' ? normPhoneDigits(q) : q.replace(/\D/g, '');
  if (!q) return { exact: items, match: [], all: items };

  const exact = [];
  const match = [];
  items.forEach(it => {
    const txt = String(getText(it) || '').trim();
    const low = txt.toLowerCase();
    const digits = getDigits ? String(getDigits(it) || '') : '';
    const isExactEq = low === q || (qDigits.length >= 4 && digits === qDigits);
    const isExactSub = low.includes(q) || (qDigits.length >= 2 && digits.includes(qDigits));
    if (isExactEq || isExactSub) {
      it._exactRank = isExactEq ? 0 : (low.startsWith(q) ? 1 : 2);
      exact.push(it);
      return;
    }
    const norm = typeof _normAliasName === 'function' ? _normAliasName(txt) : low;
    const sim = (typeof _similarity === 'function' && qNorm) ? _similarity(norm, qNorm) : 0;
    const hasNormSub = qNorm && norm.includes(qNorm);
    const tokens = qNorm.split(/\s+/).filter(Boolean);
    const allTokens = tokens.length > 1 && tokens.every(t => norm.includes(t));
    if (hasNormSub || allTokens || sim >= 0.55) {
      it._matchScore = hasNormSub ? (1 + sim) : (allTokens ? (0.9 + sim) : sim);
      match.push(it);
    }
  });

  exact.sort((a, b) => (a._exactRank - b._exactRank));
  match.sort((a, b) => (b._matchScore - a._matchScore));
  return { exact, match, all: [...exact, ...match] };
}

function _cruceSectionHeaderHtml(title, count, accent) {
  return `<div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${accent ? 'var(--accent)' : 'var(--text-muted)'};padding:4px 6px;margin:4px 0 3px;background:var(--bg-secondary);border-radius:4px;display:flex;justify-content:space-between;align-items:center;"><span>${title}</span><span>${count}</span></div>`;
}

window.filterInlineOrphans = function(fuente, keepLimit = false) {
  const container = document.getElementById(`inlineOrphansList_${fuente}`);
  if (!container) return;
  if (!keepLimit) window._inlineListLimits[fuente] = 5;
  const limit = window._inlineListLimits[fuente] || 5;
  const userId = parseInt(document.getElementById('cruceEditUserId')?.value, 10);
  const q = (document.getElementById(`inlineSearch_${fuente}`)?.value || '').trim().toLowerCase();
  const qNorm = _normAliasName(q);
  const sort = document.getElementById(`inlineSort_${fuente}`)?.value || 'count';

  // Nombre del usuario que se está editando — base para los "candidatos probables".
  const userName = (document.getElementById('cruceEditNombre')?.value || '').trim();
  const userNorm = _normAliasName(userName);

  const isCrossPlatformFormat = (alias) => {
    const s = String(alias || '').trim();
    if (fuente === 'ringcentral') return /\(\s*[SG]\d+\s*\)$/i.test(s);
    if (fuente === 'fastgem') return /^\d{3,5}\s+/.test(s);
    return false;
  };
  const usedMap = getUserAssignedAliasesMap(fuente, userId);
  const baseOrphans = (_inlineOrphansCache[fuente] || [])
    .filter(o => !isCrossPlatformFormat(o.alias))
    .map(o => ({ ...o, lockedBy: usedMap.get((o.alias || '').trim().toLowerCase())?.userName || null }));
  const seen = new Set(baseOrphans.map(o => (o.alias || '').trim().toLowerCase()));
  usedMap.forEach((info, key) => {
    if (!seen.has(key)) {
      baseOrphans.push({ alias: info.alias, cuantos: 0, lockedBy: info.userName });
    }
  });

  // Enriquecemos cada huérfano con su nombre normalizado y la similitud con el
  // usuario que se está editando (para "candidatos probables") y con el query.
  baseOrphans.forEach(o => {
    const n = _normAliasName(o.alias);
    o._norm = n;
    o._simUser = userNorm ? _similarity(n, userNorm) : 0;
    o._simQuery = qNorm ? _similarity(n, qNorm) : 0;
  });

  let list = baseOrphans;
  let exactList = null;
  let matchList = null;
  const sortFn = sort === 'alpha'
    ? (a, b) => (a.lockedBy ? 1 : 0) - (b.lockedBy ? 1 : 0) || (a.alias || '').localeCompare(b.alias || '', 'es', { sensitivity: 'base' })
    : (a, b) => (a.lockedBy ? 1 : 0) - (b.lockedBy ? 1 : 0) || (b.cuantos || 0) - (a.cuantos || 0) || (a.alias || '').localeCompare(b.alias || '', 'es');

  if (q) {
    const split = _cruceSplitExactAndMatch(
      baseOrphans,
      q,
      o => `${o.alias || ''} ${o.lockedBy || ''}`,
      o => String(o.alias || '').replace(/\D/g, '')
    );
    exactList = split.exact.sort((a, b) => (a._exactRank - b._exactRank) || sortFn(a, b));
    matchList = split.match;
    list = [...exactList, ...matchList];
  } else {
    list.sort(sortFn);
  }

  // Candidatos probables: top 3 huérfanos (no bloqueados) con similitud ≥ 0.55
  // frente al nombre del usuario. Solo se muestran cuando NO hay query activo,
  // para no competir con lo que el admin está escribiendo.
  let candidatesHtml = '';
  if (!q && userNorm) {
    const candidates = baseOrphans
      .filter(o => !o.lockedBy && o._simUser >= 0.55)
      .sort((a, b) => b._simUser - a._simUser)
      .slice(0, 3);
    if (candidates.length) {
      candidatesHtml = `
        <div style="padding:6px 8px 4px; background:var(--bg-card-alt); border:1px dashed var(--accent); border-radius:6px; margin-bottom:8px;">
          <div style="font-size:11px; font-weight:700; color:var(--accent); margin-bottom:4px; display:flex; align-items:center; gap:4px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>
            <span>Candidato${candidates.length === 1 ? '' : 's'} probable${candidates.length === 1 ? '' : 's'} para «${escHtml(userName)}»</span>
          </div>
          ${candidates.map(o => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 6px;border-radius:4px;margin-bottom:2px;background:var(--bg-card);border:1px solid var(--border);">
              <div style="display:flex;align-items:center;gap:6px;overflow:hidden;flex:1;margin-right:6px;">
                <span style="font-size:11.5px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(o.alias)}">${escHtml(o.alias)}</span>
                <span style="font-size:10px;color:var(--accent);background:var(--bg-secondary);padding:1px 5px;border-radius:4px;white-space:nowrap;border:1px solid var(--accent);">${Math.round(o._simUser * 100)}%</span>
                <span style="font-size:10px;color:var(--text-muted);background:var(--bg-secondary);padding:1px 5px;border-radius:4px;white-space:nowrap;">${o.cuantos || 0} filas</span>
              </div>
              <button type="button" class="btn btn-primary btn-sm" onclick="linkSingleOrphanAlias('${fuente}', '${escHtml(o.alias).replace(/'/g, "\\'")}', this)" style="padding:2px 8px;font-size:11px;font-weight:600;white-space:nowrap;">
                + Vincular
              </button>
            </div>`).join('')}
        </div>`;
    }
  }

  const actionBtn = document.getElementById(`inlineBtnAction_${fuente}`);
  const rawQ = (document.getElementById(`inlineSearch_${fuente}`)?.value || '').trim();
  const isManualMode = !list.length && !!rawQ;
  if (actionBtn) {
    actionBtn.textContent = isManualMode ? '+ Manual' : '+ Añadir';
    actionBtn.title = isManualMode ? `Añadir «${rawQ}» manualmente` : 'Vincular aliases seleccionados';
    actionBtn.dataset.mode = isManualMode ? 'manual' : 'add';
  }

  if (!list.length) {
    container.innerHTML = candidatesHtml + `<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:12px;">${q ? 'Ningún nombre coincide con «' + escHtml(rawQ) + '». Pulsa <strong>+ Manual</strong> (o Enter) para añadirlo.' : 'No hay nombres disponibles en el CSV de ' + (fuente === 'fastgem' ? 'Fastgem' : 'RingCentral') + '.'}</div>`;
    return;
  }

  const renderOrphanRow = (o) => {
    if (o.lockedBy) {
      return `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-radius:4px;margin-bottom:3px;background:var(--bg-secondary);border:1px solid var(--border);opacity:0.65;">
        <div style="display:flex;align-items:center;gap:8px;overflow:hidden;flex:1;margin-right:8px;">
          <span style="font-size:12px;font-weight:600;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(o.alias)}">${escHtml(o.alias)}</span>
          <span style="font-size:10px;color:var(--warning);background:var(--bg-card);padding:1px 6px;border-radius:4px;white-space:nowrap;border:1px solid var(--border);">Asignado a: ${escHtml(o.lockedBy)}</span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" disabled style="padding:3px 10px;font-size:11px;font-weight:600;white-space:nowrap;height:auto;line-height:1.4;cursor:not-allowed;opacity:0.7;display:inline-flex;align-items:center;gap:4px;">
          ${HUB_ICONS.lock} Bloqueado
        </button>
      </div>`;
    }
    return `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-radius:4px;margin-bottom:3px;background:var(--bg-card);border:1px solid var(--border);transition:background 0.15s;">
      <label style="display:flex;align-items:center;gap:8px;overflow:hidden;flex:1;margin-right:8px;cursor:pointer;">
        <input type="checkbox" class="inline-orphan-chk-${fuente}" value="${escHtml(o.alias)}" style="margin:0;flex-shrink:0;">
        <span style="font-size:12px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(o.alias)}">${escHtml(o.alias)}</span>
        <span style="font-size:10px;color:var(--text-muted);background:var(--bg-secondary);padding:1px 6px;border-radius:4px;white-space:nowrap;border:1px solid var(--border);">${o.cuantos} filas</span>
      </label>
      <button type="button" class="btn btn-primary btn-sm" onclick="linkSingleOrphanAlias('${fuente}', '${escHtml(o.alias).replace(/'/g, "\\'")}', this)" style="padding:3px 10px;font-size:11px;font-weight:600;white-space:nowrap;height:auto;line-height:1.4;">
        + Vincular
      </button>
    </div>`;
  };

  let bodyHtml = '';
  let remaining = 0;
  if (q && exactList && matchList) {
    const visibleExact = exactList.slice(0, limit);
    const remSlot = Math.max(0, limit - visibleExact.length);
    const visibleMatch = matchList.slice(0, remSlot);
    remaining = Math.max(0, list.length - visibleExact.length - visibleMatch.length);
    if (visibleExact.length) {
      bodyHtml += _cruceSectionHeaderHtml('🎯 Búsqueda exacta', exactList.length, true) + visibleExact.map(renderOrphanRow).join('');
    }
    if (visibleMatch.length) {
      bodyHtml += _cruceSectionHeaderHtml('🔍 Coincidencias', matchList.length, false) + visibleMatch.map(renderOrphanRow).join('');
    }
  } else {
    const visible = list.slice(0, limit);
    remaining = list.length - visible.length;
    bodyHtml = visible.map(renderOrphanRow).join('');
  }

  container.innerHTML = candidatesHtml + bodyHtml + (remaining > 0 ? `<div style="text-align:center;padding:6px 4px 2px;"><button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreInlineOrphans('${fuente}')" style="font-size:11.5px;width:100%;border:1px dashed var(--border);">Cargar más (${remaining} restantes)</button></div>` : '');
};

window.linkSelectedOrphanAliases = async function(fuente) {
  const userId = parseInt(document.getElementById('cruceEditUserId')?.value, 10);
  if (!userId) return;
  const chks = Array.from(document.querySelectorAll(`.inline-orphan-chk-${fuente}:checked`));
  if (!chks.length) {
    showToast('Marca al menos un alias con las casillas', 'warning');
    return;
  }
  const usedMap = getUserAssignedAliasesMap(fuente, userId);
  let linked = 0;
  for (const chk of chks) {
    const alias = chk.value;
    if (usedMap.has(alias.trim().toLowerCase())) continue;
    try {
      const res = await apiCall('POST', '/api/advisors/aliases/map', { alias, fuente, usuario_id: userId });
      if (!window._cruceAliasesCache[userId]) window._cruceAliasesCache[userId] = [];
      window._cruceAliasesCache[userId].push({ id: (res && res.id) || Date.now(), alias, fuente, usuario_id: userId });
      _inlineOrphansCache[fuente] = (_inlineOrphansCache[fuente] || []).filter(o => o.alias !== alias);
      linked++;
    } catch (err) {
      showToast(`Error con «${alias}»: ${err.message}`, 'error');
    }
  }
  if (linked > 0) {
    renderCruceModalAliases(userId);
    filterInlineOrphans(fuente);
    showToast(`${linked} alias vinculado(s) con éxito`, 'success');
    loadConfigUsuarios();
  }
};

window.linkSingleOrphanAlias = async function(fuente, alias, btn) {
  const userId = parseInt(document.getElementById('cruceEditUserId').value, 10);
  if (!userId) {
    showToast('Error: no se detectó el ID del usuario', 'error');
    return;
  }
  const used = getUserAssignedAliasesMap(fuente, userId).get(alias.trim().toLowerCase());
  if (used) {
    showToast(`Este alias ya está asignado a: ${used.userName}`, 'warning');
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Vinculando…';
  }
  try {
    const res = await apiCall('POST', '/api/advisors/aliases/map', { alias, fuente, usuario_id: userId });
    if (!window._cruceAliasesCache[userId]) {
      window._cruceAliasesCache[userId] = [];
    }
    window._cruceAliasesCache[userId].push({
      id: (res && res.id) || Date.now(),
      alias,
      fuente,
      usuario_id: userId
    });
    renderCruceModalAliases(userId);

    // Quitar de la cache de huérfanos y re-filtrar
    _inlineOrphansCache[fuente] = (_inlineOrphansCache[fuente] || []).filter(o => o.alias !== alias);
    filterInlineOrphans(fuente);

    showToast(`Alias «${alias}» vinculado con éxito`, 'success');
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error al vincular alias: ' + err.message, 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = '+ Vincular';
    }
  }
};

window.handleInlineAliasAction = function(fuente) {
  const chks = Array.from(document.querySelectorAll(`.inline-orphan-chk-${fuente}:checked`));
  if (chks.length > 0) {
    return linkSelectedOrphanAliases(fuente);
  }
  const rawQ = (document.getElementById(`inlineSearch_${fuente}`)?.value || '').trim();
  if (rawQ) {
    return addInlineManualAlias(fuente);
  }
  return linkSelectedOrphanAliases(fuente);
};

window.addInlineManualAlias = async function(fuente) {
  const userId = parseInt(document.getElementById('cruceEditUserId').value, 10);
  const input = document.getElementById(`inlineSearch_${fuente}`) || document.getElementById(`inlineManualInput_${fuente}`);
  const manual = (input?.value || '').trim();
  if (!manual) {
    showToast('Escribe el nombre del alias que deseas agregar', 'warning');
    if (input) input.focus();
    return;
  }
  const used = getUserAssignedAliasesMap(fuente, userId).get(manual.toLowerCase());
  if (used) {
    const usages = [];
    Object.entries(window._cruceAliasesCache || {}).forEach(([uid, list]) => {
      if (Number(uid) === Number(userId)) return;
      const uObj = (window._cruceUsersCache || []).find(x => Number(x.id) === Number(uid));
      (list || []).forEach(a => {
        if (a.fuente === fuente && a.alias.trim().toLowerCase() === manual.toLowerCase()) {
          usages.push({ id: a.id, usuario_id: Number(uid), owner: (uObj && (uObj.name || uObj.nombre)) || `Usuario #${uid}`, desde: a.desde || null, hasta: a.hasta || null });
        }
      });
    });
    if (usages.length) {
      openAdvisorAliasVigenciaSplitModal(userId, fuente, manual, usages);
      return;
    }
    showToast(`El alias «${manual}» ya está asignado a: ${used.userName}`, 'warning');
    return;
  }
  try {
    const res = await apiCall('POST', `/api/advisors/${userId}/aliases`, { alias: manual, fuente });
    if (!window._cruceAliasesCache[userId]) {
      window._cruceAliasesCache[userId] = [];
    }
    window._cruceAliasesCache[userId].push({
      id: (res && res.id) || Date.now(),
      alias: manual,
      fuente,
      usuario_id: userId
    });
    renderCruceModalAliases(userId);
    if (input) input.value = '';

    // Si estaba en huérfanos, quitarlo
    _inlineOrphansCache[fuente] = (_inlineOrphansCache[fuente] || []).filter(o => o.alias.toLowerCase() !== manual.toLowerCase());
    filterInlineOrphans(fuente);

    showToast(`Alias manual «${manual}» añadido`, 'success');
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

window.openPickerFromModal = function(fuente) {
  toggleInlineAliasPicker(fuente);
};

window.handleCrucePhotoSelect = function(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  openUserPhotoEditor(file, async ({ welcomeDataUrl, thumbDataUrl }) => {
    const name = document.getElementById('cruceEditNombre').value || 'user';
    try {
      showToast('Subiendo foto WebP…', 'info');
      const res = await apiCall('POST', '/api/upload-image', {
        image: welcomeDataUrl,
        thumbImage: thumbDataUrl,
        folder: 'avatars',
        name
      });
      if (res && res.url) {
        document.getElementById('cruceEditFotoUrl').value = res.url;
        const thumbEl = document.getElementById('cruceEditFotoThumbUrl');
        if (thumbEl) thumbEl.value = res.thumbUrl || res.url;
        updateCruceModalAvatarUI(res.thumbUrl || res.url, name);
        showToast('Foto WebP subida con éxito', 'success');
      }
    } catch (err) {
      showToast('Error al subir foto: ' + err.message, 'error');
    }
  });
  event.target.value = '';
};

window.removeCrucePhoto = function() {
  document.getElementById('cruceEditFotoUrl').value = '__CLEAR__';
  const thumbEl = document.getElementById('cruceEditFotoThumbUrl');
  if (thumbEl) thumbEl.value = '__CLEAR__';
  const name = document.getElementById('cruceEditNombre').value;
  updateCruceModalAvatarUI(null, name);
  showToast('Foto eliminada (se aplicará al guardar)', 'info');
};

window.closeEditUserCruceModal = function() {
  const modal = document.getElementById('modalEditUserCruce');
  if (modal) modal.style.display = 'none';
};

window.saveUserFromCruceModal = async function() {
  const userId = document.getElementById('cruceEditUserId').value;
  const name = document.getElementById('cruceEditNombre').value.trim();
  const email = document.getElementById('cruceEditEmail').value.trim();
  let lead_rep = document.getElementById('cruceEditLeadRep').value.trim();
  const prioridad_cola = document.getElementById('cruceEditPrioridad').value;
  const foto_url = document.getElementById('cruceEditFotoUrl').value;
  const foto_thumb_url = document.getElementById('cruceEditFotoThumbUrl')?.value || '';

  // Sincronizar y validar Lead Rep vigente desde el historial por fechas
  const lrVigs = collectCruceLeadRepVigenciasFromDOM();
  if (lrVigs.length > 0) {
    if (!validateCruceLeadRepVigenciasLive()) {
      showToast('Revisa las fechas del historial de Lead Rep (hay traslapes o rango inválido)', 'error');
      return;
    }
    const activeLr = lrVigs.find(v => !v.hasta) || [...lrVigs].sort((a, b) => (b.hasta || '9999-12-31').localeCompare(a.hasta || '9999-12-31'))[0];
    if (activeLr && activeLr.lead_rep) lead_rep = activeLr.lead_rep;
  }

  // Resolve Ubicación (Requirement 13a)
  const ubiSel = document.getElementById('cruceEditUbicacion');
  let ubicacion = ubiSel ? ubiSel.value.trim() : '';
  if (ubicacion === '__OTRO__') {
    ubicacion = (document.getElementById('cruceEditUbicacionOtro')?.value || '').trim();
  }

  const btn = document.getElementById('btnSaveCruceModal');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  const rolSel = document.getElementById('cruceEditRol');
  const rolVal = (rolSel && !rolSel.disabled) ? rolSel.value : undefined;
  const rolCambio = rolSel && !rolSel.disabled && rolSel.dataset.initial && rolSel.dataset.initial !== rolSel.value;

  const payload = {
    name,
    email,
    ubicacion,
    lead_rep,
    prioridad_cola,
    active: _cruceModalActiveStatus
  };
  if (rolCambio) {
    payload.role = rolVal;
    payload.crm_access = true;
  }

  if (foto_url) {
    payload.foto_url = foto_url;
  }
  if (foto_thumb_url) {
    payload.foto_thumb_url = foto_thumb_url;
  }

  try {
    if (lrVigs.length > 0 && esAdministrador(user)) {
      await apiCall('PUT', `/api/advisors/${userId}/leadrep-vigencias`, { vigencias: lrVigs });
    }
    const res = await apiCall('PUT', `/api/advisors/${userId}`, payload);
    if (res && res.user) {
      showToast('Asesor actualizado correctamente', 'success');
      closeEditUserCruceModal();
      loadConfigUsuarios();
      loadCruceOptions(true);
    } else {
      showToast('Error al guardar datos', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

function collectCruceLeadRepVigenciasFromDOM() {
  const listEl = document.getElementById('cruceLeadRepVigenciaList');
  if (!listEl) return [];
  const rows = listEl.querySelectorAll('[data-lr-row]');
  const out = [];
  rows.forEach((row) => {
    const lr = (row.querySelector('.lr-vig-select')?.value || '').trim();
    const desde = (row.querySelector('.lr-vig-desde')?.value || '').trim() || null;
    const hasta = (row.querySelector('.lr-vig-hasta')?.value || '').trim() || null;
    if (lr) out.push({ lead_rep: lr, desde, hasta });
  });
  return out;
}

function syncCruceLeadRepLockAndActual(rows) {
  const lrSel = document.getElementById('cruceEditLeadRep');
  const lrHint = document.getElementById('cruceEditLeadRepHint');
  if (!lrSel) return;
  const hasMultiple = Array.isArray(rows) && rows.length > 1;
  lrSel.disabled = hasMultiple;
  lrSel.style.opacity = hasMultiple ? '0.65' : '1';
  lrSel.style.cursor = hasMultiple ? 'not-allowed' : '';
  if (lrHint) lrHint.style.display = hasMultiple ? 'block' : 'none';
  if (hasMultiple) {
    const actualRow = rows.find(v => !v.hasta) || [...rows].sort((a, b) => (b.hasta || '9999-12-31').localeCompare(a.hasta || '9999-12-31'))[0];
    if (actualRow && actualRow.lead_rep) {
      lrSel.value = actualRow.lead_rep;
    }
  }
}

window.validateCruceLeadRepVigenciasLive = function() {
  const rows = collectCruceLeadRepVigenciasFromDOM();
  window._cruceModalLeadRepVigs = rows;
  syncCruceLeadRepLockAndActual(rows);

  const listEl = document.getElementById('cruceLeadRepVigenciaList');
  const errEl = document.getElementById('cruceLeadRepVigError');
  const saveBtn = document.getElementById('btnSaveCruceModal');

  // Actualizar estado visual de botones Origen / Actual, inputs y resaltado de fila Actual
  if (listEl) {
    const domRows = listEl.querySelectorAll('[data-lr-row]');
    domRows.forEach((rowEl, idx) => {
      const v = rows[idx] || {};
      const dInp = rowEl.querySelector('.lr-vig-desde');
      const hInp = rowEl.querySelector('.lr-vig-hasta');
      const bOrig = rowEl.querySelector('.lr-btn-origen');
      const bAct = rowEl.querySelector('.lr-btn-actual');
      const actBadge = rowEl.querySelector('.lr-actual-badge');
      const isOrig = !v.desde;
      const isAct = !v.hasta;
      if (bOrig) {
        bOrig.style.background = isOrig ? 'var(--accent)' : 'transparent';
        bOrig.style.color = isOrig ? '#ffffff' : 'var(--text-secondary)';
        bOrig.style.borderColor = isOrig ? 'var(--accent)' : 'var(--border)';
        bOrig.style.fontWeight = isOrig ? '600' : '500';
      }
      if (dInp) {
        dInp.style.opacity = isOrig ? '0.45' : '1';
        dInp.style.background = isOrig ? 'var(--bg-secondary)' : 'var(--bg-card)';
        dInp.style.color = isOrig ? 'var(--text-muted)' : 'var(--text-primary)';
      }
      if (bAct) {
        bAct.style.background = isAct ? '#16a34a' : 'transparent';
        bAct.style.color = isAct ? '#ffffff' : 'var(--text-secondary)';
        bAct.style.borderColor = isAct ? '#16a34a' : 'var(--border)';
        bAct.style.fontWeight = isAct ? '600' : '500';
      }
      if (hInp) {
        hInp.style.opacity = isAct ? '0.45' : '1';
        hInp.style.background = isAct ? 'var(--bg-secondary)' : 'var(--bg-card)';
        hInp.style.color = isAct ? 'var(--text-muted)' : 'var(--text-primary)';
      }
      rowEl.style.borderColor = isAct ? '#16a34a' : 'var(--border)';
      rowEl.style.borderWidth = isAct ? '1.5px' : '1px';
      rowEl.style.background = isAct ? 'rgba(22,163,74,0.08)' : 'var(--bg-secondary)';
      if (actBadge) actBadge.style.display = isAct ? 'inline-flex' : 'none';
    });
  }

  let errMsg = '';
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    if (a.desde && a.hasta && a.desde > a.hasta) {
      errMsg = `En "${a.lead_rep}", Desde (${a.desde}) no puede ser mayor que Hasta (${a.hasta}).`;
      break;
    }
    const aD = a.desde || '1900-01-01';
    const aH = a.hasta || '2999-12-31';
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j];
      const bD = b.desde || '1900-01-01';
      const bH = b.hasta || '2999-12-31';
      if (aD <= bH && bD <= aH) {
        errMsg = `Las fechas de "${a.lead_rep}" (${a.desde || 'Origen'} → ${a.hasta || 'Actual'}) y "${b.lead_rep}" (${b.desde || 'Origen'} → ${b.hasta || 'Actual'}) se traslapan.`;
        break;
      }
    }
    if (errMsg) break;
  }

  if (errEl) {
    errEl.textContent = errMsg;
    errEl.style.display = errMsg ? 'block' : 'none';
  }
  if (saveBtn) saveBtn.disabled = !!errMsg;
  return !errMsg;
};

window.renderCruceLeadRepVigencias = function() {
  const listEl = document.getElementById('cruceLeadRepVigenciaList');
  if (!listEl) return;
  const rows = window._cruceModalLeadRepVigs || [];
  syncCruceLeadRepLockAndActual(rows);
  if (!rows.length) {
    listEl.innerHTML = '<div style="font-size:11px; color:var(--text-muted); font-style:italic; padding:6px 8px; background:var(--bg-secondary); border:1px dashed var(--border); border-radius:6px;">Sin periodos históricos configurados (usará el Lead Rep actual para todo el historial).</div>';
    return;
  }
  const groups = window._cruceAvailableGroups || [];
  const rowsHtml = rows.map((v, idx) => {
    const opts = Array.from(new Set([...groups, v.lead_rep].filter(Boolean)));
    const isAct = !v.hasta;
    const isOrig = !v.desde;
    // Bloquear fechas ya ocupadas por otras filas mediante min/max
    let minAttr = '';
    let maxAttr = '';
    rows.forEach((other, oIdx) => {
      if (oIdx === idx) return;
      if (!other.desde && other.hasta) {
        const nd = addDaysIso(other.hasta, 1);
        if (!minAttr || nd > minAttr) minAttr = nd;
      }
      if (other.desde && !other.hasta) {
        const pd = addDaysIso(other.desde, -1);
        if (!maxAttr || pd < maxAttr) maxAttr = pd;
      }
    });
    return `
      <div data-lr-row="${idx}" style="display:grid; grid-template-columns:1.35fr 1fr 1fr auto; gap:6px; align-items:center; background:${isAct ? 'rgba(22,163,74,0.08)' : 'var(--bg-secondary)'}; border:${isAct ? '1.5px solid #16a34a' : '1px solid var(--border)'}; border-radius:8px; padding:7px 9px;">
        <div style="display:flex; flex-direction:column; gap:3px; min-width:0;">
          <select class="form-control lr-vig-select" onchange="validateCruceLeadRepVigenciasLive()" style="font-size:12px; padding:4px 6px;">
            ${opts.map(g => `<option value="${escHtml(g)}" ${g === v.lead_rep ? 'selected' : ''}>${escHtml(g)}</option>`).join('')}
          </select>
          <span class="lr-actual-badge" style="display:${isAct ? 'inline-flex' : 'none'}; align-self:flex-start; font-size:9.5px; font-weight:700; color:#15803d; background:rgba(22,163,74,0.16); padding:1px 6px; border-radius:999px; letter-spacing:0.03em;">ACTUAL</span>
        </div>
        <div style="display:flex; gap:3px; align-items:center;">
          <input type="date" class="form-control lr-vig-desde" value="${escHtml(v.desde || '')}" ${minAttr ? `min="${minAttr}"` : ''} ${maxAttr ? `max="${maxAttr}"` : ''} onchange="validateCruceLeadRepVigenciasLive()" title="Desde (vacío = Origen)" style="font-size:11.5px; padding:4px 5px; flex:1; opacity:${isOrig ? '0.45' : '1'};">
          <button type="button" class="btn btn-ghost btn-sm lr-btn-origen" onclick="const inp=this.previousElementSibling; inp.value=''; validateCruceLeadRepVigenciasLive();" title="Desde el Origen" style="font-size:10px; padding:3px 6px; border:1px solid var(--border);">Origen</button>
        </div>
        <div style="display:flex; gap:3px; align-items:center;">
          <input type="date" class="form-control lr-vig-hasta" value="${escHtml(v.hasta || '')}" ${minAttr ? `min="${minAttr}"` : ''} ${maxAttr ? `max="${maxAttr}"` : ''} onchange="validateCruceLeadRepVigenciasLive()" title="Hasta (vacío = Actual)" style="font-size:11.5px; padding:4px 5px; flex:1; opacity:${isAct ? '0.45' : '1'};">
          <button type="button" class="btn btn-ghost btn-sm lr-btn-actual" onclick="const inp=this.previousElementSibling; inp.value=''; validateCruceLeadRepVigenciasLive();" title="Hasta la Actualidad" style="font-size:10px; padding:3px 6px; border:1px solid var(--border);">Actual</button>
        </div>
        <button type="button" onclick="removeCruceLeadRepVigenciaRow(${idx})" title="Quitar periodo" style="border:0; background:transparent; color:var(--danger); cursor:pointer; font-size:15px; line-height:1; padding:2px 4px;">×</button>
      </div>`;
  }).join('');
  listEl.innerHTML = rowsHtml + '<div id="cruceLeadRepVigError" style="display:none; font-size:11.5px; color:var(--danger); font-weight:600; padding:4px 6px; background:rgba(239,68,68,0.08); border-radius:6px;"></div>';
  validateCruceLeadRepVigenciasLive();
};

window.addCruceLeadRepVigenciaRow = function() {
  window._cruceModalLeadRepVigs = collectCruceLeadRepVigenciasFromDOM();
  const prev = window._cruceModalLeadRepVigs[window._cruceModalLeadRepVigs.length - 1];
  let nextDesde = null;
  if (prev && prev.hasta) {
    const d = new Date(prev.hasta + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    nextDesde = d.toISOString().slice(0, 10);
  }
  const selLr = (document.getElementById('cruceEditLeadRep')?.value || '').trim() || (window._cruceAvailableGroups || [])[0] || '';
  window._cruceModalLeadRepVigs.push({ lead_rep: selLr, desde: nextDesde, hasta: null });
  renderCruceLeadRepVigencias();
};

window.removeCruceLeadRepVigenciaRow = function(idx) {
  window._cruceModalLeadRepVigs = collectCruceLeadRepVigenciasFromDOM();
  window._cruceModalLeadRepVigs.splice(idx, 1);
  renderCruceLeadRepVigencias();
};

// =========================================================
// CRUCE DE DATOS: OPTIONS CACHE & LOADER
// =========================================================
window._cruceOptionsCache = null;
async function loadCruceOptions(force = false) {
  if (!force && window._cruceOptionsCache) return window._cruceOptionsCache;
  try {
    const res = await apiCall('GET', '/api/etl/options/cruce');
    window._cruceOptionsCache = (res && res.options) ? res.options : (res || {});
    return window._cruceOptionsCache;
  } catch (err) {
    console.warn('[loadCruceOptions] Error cargando opciones:', err);
    return window._cruceOptionsCache || {};
  }
}

// =========================================================
// CRUCE DE DATOS: TAB CUENTAS Y CAMPAÑAS (SUBTABS & CRUD)
// =========================================================
window._cruceAccountsCache = [];
window._cruceCampaignsCache = [];
window._campModalAliases = { fastgem: [], ringcentral: [], google: [] };

window.switchCuentasSubTab = function(subtab) {
  const mode = (subtab === 'campanas' || subtab === 'anuncios') ? subtab : 'cuentas';
  const btnCuentas = document.getElementById('btnSubTabCuentas');
  const btnCampanas = document.getElementById('btnSubTabCampanas');
  const btnAnuncios = document.getElementById('btnSubTabAnuncios');
  const panelCuentas = document.getElementById('panelSubTabCuentas');
  const panelCampanas = document.getElementById('panelSubTabCampanas');
  const panelAnuncios = document.getElementById('panelSubTabAnuncios');
  const btnNuevaCuenta = document.getElementById('btnActionNuevaCuenta');
  const btnNuevaCampana = document.getElementById('btnActionNuevaCampana');
  const btnNuevoAnuncio = document.getElementById('btnActionNuevoAnuncio');

  if (btnCuentas) btnCuentas.classList.toggle('active', mode === 'cuentas');
  if (btnCampanas) btnCampanas.classList.toggle('active', mode === 'campanas');
  if (btnAnuncios) btnAnuncios.classList.toggle('active', mode === 'anuncios');
  if (panelCuentas) panelCuentas.style.display = mode === 'cuentas' ? 'block' : 'none';
  if (panelCampanas) panelCampanas.style.display = mode === 'campanas' ? 'block' : 'none';
  if (panelAnuncios) panelAnuncios.style.display = mode === 'anuncios' ? 'block' : 'none';
  if (btnNuevaCuenta) btnNuevaCuenta.style.display = mode === 'cuentas' ? 'inline-flex' : 'none';
  if (btnNuevaCampana) btnNuevaCampana.style.display = mode === 'campanas' ? 'inline-flex' : 'none';
  if (btnNuevoAnuncio) btnNuevoAnuncio.style.display = mode === 'anuncios' ? 'inline-flex' : 'none';
  setHubRouteHash(`cruceDatos/tabCuentas/${mode}`);
};

async function loadConfigCuentas() {
  const tbodyC = document.getElementById('tbodyCuentas');
  const tbodyM = document.getElementById('tbodyCampanas');
  const tbodyA = document.getElementById('tbodyAnuncios');
  if (tbodyC) tbodyC.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">Cargando cuentas…</td></tr>';
  if (tbodyM) tbodyM.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">Cargando campañas…</td></tr>';
  if (tbodyA) tbodyA.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">Cargando anuncios…</td></tr>';

  // Ensure default subtab is active
  if (!document.getElementById('btnSubTabCampanas')?.classList.contains('active') && !document.getElementById('btnSubTabAnuncios')?.classList.contains('active')) {
    switchCuentasSubTab('cuentas');
  }

  try {
    const [accRes, campRes, adsRes] = await Promise.all([
      apiCall('GET', '/api/etl/accounts').catch(() => ({ accounts: [] })),
      apiCall('GET', '/api/etl/campaigns').catch(() => ({ campaigns: [] })),
      apiCall('GET', '/api/etl/ads').catch(() => ({ ads: [] })),
      loadCruceOptions()
    ]);

    window._cruceAccountsCache = (accRes && accRes.accounts) || [];
    window._cruceCampaignsCache = (campRes && campRes.campaigns) || [];
    window._cruceAdsCache = (adsRes && adsRes.ads) || [];

    // Badge counts
    const bC = document.getElementById('badgeCountCuentas');
    const bM = document.getElementById('badgeCountCampanas');
    const bA = document.getElementById('badgeCountAnuncios');
    if (bC) bC.textContent = window._cruceAccountsCache.length;
    if (bM) bM.textContent = window._cruceCampaignsCache.length;
    if (bA) bA.textContent = window._cruceAdsCache.length;

    // Filter dropdowns in campaigns subtab (Cuenta, Plataforma, Team a Cargo)
    const filterAccount = document.getElementById('filterCampanasCuenta');
    if (filterAccount) {
      const currentVal = filterAccount.value;
      const accountNames = Array.from(new Set(window._cruceAccountsCache.map(a => a.nombre).filter(Boolean))).sort();
      let filterHtml = '<option value="">Todas las cuentas</option>';
      accountNames.forEach(a => {
        filterHtml += `<option value="${escHtml(a)}" ${a === currentVal ? 'selected' : ''}>${escHtml(a)}</option>`;
      });
      filterAccount.innerHTML = filterHtml;
    }
    const filterPlat = document.getElementById('filterCampanasPlataforma');
    if (filterPlat) {
      const curP = filterPlat.value;
      const plats = Array.from(new Set(['Google Ads', 'Meta Ads', 'Clic Send', ...window._cruceCampaignsCache.map(c => c.plataforma).filter(Boolean)])).sort();
      let pHtml = '<option value="">Todas las plataformas</option>';
      plats.forEach(p => { pHtml += `<option value="${escHtml(p)}" ${p === curP ? 'selected' : ''}>${escHtml(p)}</option>`; });
      filterPlat.innerHTML = pHtml;
    }
    const filterTeam = document.getElementById('filterCampanasTeam');
    if (filterTeam) {
      const curT = filterTeam.value;
      const teams = Array.from(new Set(['Marketing Cali', ...window._cruceCampaignsCache.map(c => c.team_a_cargo).filter(t => t && t !== 'Otro')])).sort();
      let tHtml = '<option value="">Todos los teams</option>';
      teams.forEach(t => { tHtml += `<option value="${escHtml(t)}" ${t === curT ? 'selected' : ''}>${escHtml(t)}</option>`; });
      tHtml += '<option value="Otro">Otro</option>';
      filterTeam.innerHTML = tHtml;
    }

    renderCuentasTable();
    renderCampanasTable();
    populateAnunciosFilterDropdowns();
    renderAnunciosTable();
  } catch (err) {
    console.error('[loadConfigCuentas] Error:', err);
    if (tbodyC) tbodyC.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--danger);font-size:12px;">Error al cargar cuentas: ${escHtml(err.message)}</td></tr>`;
    if (tbodyM) tbodyM.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--danger);font-size:12px;">Error al cargar campañas: ${escHtml(err.message)}</td></tr>`;
    if (tbodyA) tbodyA.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--danger);font-size:12px;">Error al cargar anuncios: ${escHtml(err.message)}</td></tr>`;
  }
}

// Render Panel Cuentas Table (Teammates Design)
function renderCuentasTable() {
  const tbody = document.getElementById('tbodyCuentas');
  if (!tbody) return;
  const accounts = window._cruceAccountsCache || [];

  if (!accounts.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:13px;">
          <strong style="display:block;color:var(--text-secondary);font-size:14px;margin-bottom:6px;">No hay cuentas registradas</strong>
          Haz clic en <em>+ Nueva Cuenta</em> para registrar la primera cuenta y subir su logo.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = accounts.map(a => {
    const teamVal = a.team_a_cargo || 'Otro';
    const campCount = Number(a.total_campanas ?? a.campanas_count ?? 0);
    return `
    <tr data-account-id="${a.id}">
      <td style="text-align:center;">
        <div class="account-logo-avatar" style="margin:0 auto;">
          ${a.logo_url
            ? `<img src="${escHtml(a.logo_url)}" alt="${escHtml(a.nombre)}">`
            : `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.building}</span>`
          }
        </div>
      </td>
      <td>
        <div style="font-weight:700;font-size:13px;color:var(--text-primary);">${escHtml(a.nombre)}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">ID #${a.id}</div>
      </td>
      <td style="text-align:center;">
        <span class="badge-team ${teamVal === 'Marketing Cali' ? 'is-cali' : 'is-otro'}">
          ${escHtml(teamVal)}
        </span>
      </td>
      <td style="text-align:center;">
        <span class="badge" style="background:var(--bg-secondary);border:1px solid var(--border);color:var(--text-primary);padding:4px 10px;border-radius:12px;font-size:12px;font-weight:600;">
          ${campCount} ${campCount === 1 ? 'campaña' : 'campañas'}
        </span>
      </td>
      <td style="text-align:right;">
        <div style="display:inline-flex;gap:6px;">
          <button type="button" class="btn-action-circle" onclick="openEditAccountModal(${a.id})" title="Editar cuenta ${escHtml(a.nombre)}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button type="button" class="btn-action-circle is-danger" onclick="deleteAccount(${a.id}, '${escHtml(a.nombre).replace(/'/g, "\\'")}')" title="Eliminar cuenta">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

// Render Panel Campañas Table (Teammates Design)
function renderCampanasTable() {
  filterCampanasTable();
}

window.filterCampanasTable = function() {
  const tbody = document.getElementById('tbodyCampanas');
  if (!tbody) return;

  const q = (document.getElementById('filterCampanasInput')?.value || '').trim().toLowerCase();
  const fCuenta = (document.getElementById('filterCampanasCuenta')?.value || '').trim().toLowerCase();
  const fPlat = (document.getElementById('filterCampanasPlataforma')?.value || '').trim().toLowerCase();
  const fTeam = (document.getElementById('filterCampanasTeam')?.value || '').trim().toLowerCase();

  let list = (window._cruceCampaignsCache || []).slice();

  if (fCuenta) {
    list = list.filter(c => (c.cuenta || '').toLowerCase() === fCuenta);
  }
  if (fPlat) {
    list = list.filter(c => (c.plataforma || '').toLowerCase() === fPlat);
  }
  if (fTeam) {
    list = list.filter(c => (c.team_a_cargo || 'Otro').toLowerCase() === fTeam);
  }

  if (q) {
    list = list.filter(c => {
      const matchName = (c.campana || '').toLowerCase().includes(q);
      const matchCuenta = (c.cuenta || '').toLowerCase().includes(q);
      const matchPlat = (c.plataforma || '').toLowerCase().includes(q);
      const matchDirigido = (c.dirigido_a || '').toLowerCase().includes(q);
      const matchTeam = (c.team_a_cargo || '').toLowerCase().includes(q);
      const matchNumero = (c.numero_campana || '').toLowerCase().includes(q);
      const matchFg = (c.alias_fastgem || []).some(a => a.toLowerCase().includes(q));
      const matchRc = (c.alias_ring_central || []).some(a => a.toLowerCase().includes(q));
      const matchGa = (c.alias_google_ads || []).some(a => a.toLowerCase().includes(q));
      return matchName || matchCuenta || matchPlat || matchDirigido || matchTeam || matchNumero || matchFg || matchRc || matchGa;
    });
  }

  if (!list.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:13px;">
          ${q || fCuenta || fPlat || fTeam ? 'No se encontraron campañas con los filtros aplicados.' : 'No hay campañas registradas. Haz clic en <em>+ Nueva Campaña</em> para crear la primera.'}
        </td>
      </tr>`;
    return;
  }

  const logoMap = {};
  (window._cruceAccountsCache || []).forEach(a => {
    if (a.nombre && a.logo_url) logoMap[a.nombre.toLowerCase()] = a.logo_url;
  });

  tbody.innerHTML = list.map(c => {
    const accLogo = c.logo_url || logoMap[(c.cuenta || '').toLowerCase()] || null;
    return `
      <tr data-campaign-id="${c.id}">
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="account-logo-avatar" style="width:26px;height:26px;font-size:11px;">
              ${accLogo ? `<img src="${escHtml(accLogo)}" alt="">` : `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.building}</span>`}
            </div>
            <span style="font-weight:600;font-size:12px;color:var(--text-primary);">${escHtml(c.cuenta || 'Sin cuenta')}</span>
          </div>
        </td>
        <td>
          <div style="font-weight:700;font-size:13px;color:var(--text-primary);">${escHtml(c.campana || '')}</div>
        </td>
        <td style="text-align:center;">
          <span class="badge" style="background:var(--bg-secondary);border:1px solid var(--border);color:var(--text-primary);padding:3px 8px;border-radius:10px;font-size:11px;font-weight:600;">
            ${escHtml(c.plataforma || '—')}
          </span>
        </td>
        <td style="text-align:center;">
          <span class="badge-dirigido ${c.dirigido_a ? 'is-' + escHtml(c.dirigido_a.toLowerCase()) : ''}">
            ${escHtml(c.dirigido_a || '—')}
          </span>
        </td>
        <td>${renderCampAliasChipsPreview(c.alias_fastgem, 'fg')}</td>
        <td>${renderCampAliasChipsPreview(c.alias_ring_central, 'rc')}</td>
        <td>${renderCampAliasChipsPreview(c.alias_google_ads, 'ga')}</td>
        <td style="text-align:right;">
          <div style="display:inline-flex;gap:6px;">
            <button type="button" class="btn-action-circle" onclick="openEditCampaignModal(${c.id})" title="Editar campaña">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button type="button" class="btn-action-circle is-danger" onclick="deleteCampaign(${c.id}, '${escHtml(c.campana).replace(/'/g, "\\'")}')" title="Eliminar campaña">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
};

function renderCampAliasChipsPreview(arr, type) {
  const list = Array.isArray(arr) ? arr.filter(Boolean) : [];
  if (!list.length) {
    return '<span style="font-size:11px;color:var(--text-muted);font-style:italic;">—</span>';
  }
  if (list.length <= 2) {
    return `<div style="display:flex;flex-wrap:wrap;gap:4px;">` +
      list.map(a => `<span class="alias-tag ${type}" style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(a)}">${escHtml(a)}</span>`).join('') +
      `</div>`;
  }
  return `<div style="display:flex;align-items:center;gap:4px;">
    <span class="alias-tag ${type}" style="max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(list[0])}">${escHtml(list[0])}</span>
    <span class="alias-tag" style="background:var(--bg-secondary);color:var(--text-muted);border:1px solid var(--border);font-size:10px;" title="${escHtml(list.join(', '))}">+${list.length - 1}</span>
  </div>`;
}

// =========================================================
// ACCOUNT MODAL (NEW / EDIT / LOGO / DELETE)
// =========================================================
async function populateAccountTeamDropdown(curTeam) {
  const teamSel = document.getElementById('accountEditTeam');
  const teamOtro = document.getElementById('accountEditTeamOtro');
  if (!teamSel) return;
  const opts = await loadCruceOptions();
  const baseTeams = ['Marketing Cali', 'Otro'];
  const customTeams = Array.from(new Set([...(opts.teams_a_cargo || []), curTeam].filter(Boolean)));
  const allTeams = Array.from(new Set([...baseTeams, ...customTeams]));
  const selected = (curTeam && curTeam.trim()) ? curTeam.trim() : 'Marketing Cali';

  let tHtml = '';
  allTeams.forEach(t => {
    tHtml += `<option value="${escHtml(t)}" ${t === selected ? 'selected' : ''}>${escHtml(t)}</option>`;
  });
  tHtml += '<option value="__OTRO__">Otro (escribir nuevo)…</option>';
  teamSel.innerHTML = tHtml;
  if (teamOtro) { teamOtro.style.display = 'none'; teamOtro.value = ''; }
}

window.onAccountEditTeamChange = function() {
  const sel = document.getElementById('accountEditTeam');
  const otro = document.getElementById('accountEditTeamOtro');
  if (!sel || !otro) return;
  if (sel.value === '__OTRO__') {
    otro.style.display = 'block';
    otro.focus();
  } else {
    otro.style.display = 'none';
    otro.value = '';
  }
};

window.openNewAccountModal = function() {
  document.getElementById('modalAccountTitle').textContent = 'Nueva Cuenta';
  document.getElementById('accountEditId').value = '';
  document.getElementById('accountEditNombre').value = '';
  document.getElementById('accountEditLogoUrl').value = '';

  const preview = document.getElementById('accountModalLogoPreview');
  if (preview) preview.innerHTML = `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.building.replace('width="16" height="16"', 'width="24" height="24"')}</span>`;
  const btnRemove = document.getElementById('btnRemoveAccountLogo');
  if (btnRemove) btnRemove.style.display = 'none';

  populateAccountTeamDropdown('Marketing Cali');
  const campSec = document.getElementById('accountEditCampaignsSection');
  if (campSec) campSec.style.display = 'none';
  const modal = document.getElementById('modalAccountEdit');
  if (modal) modal.style.display = 'flex';
};

function renderAccountModalLinkedCampaigns(accountName) {
  const sec = document.getElementById('accountEditCampaignsSection');
  const listEl = document.getElementById('accountEditCampaignsList');
  const countEl = document.getElementById('accountEditCampaignsCount');
  if (!sec || !listEl) return;

  const target = (accountName || '').trim().toLowerCase();
  const linked = (window._cruceCampaignsCache || []).filter(c => (c.cuenta || '').trim().toLowerCase() === target);
  if (countEl) countEl.textContent = String(linked.length);

  if (!linked.length) {
    listEl.innerHTML = '<div style="font-size:12px; color:var(--text-muted); text-align:center; padding:10px;">No hay campañas vinculadas a esta cuenta.</div>';
  } else {
    listEl.innerHTML = linked.map(c => {
      const meta = [c.plataforma, c.dirigido_a, c.numero_campana].filter(Boolean).map(v => escHtml(v)).join(' · ');
      return `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; background:var(--bg-card); border:1px solid var(--border); border-radius:6px;">
          <div style="min-width:0;">
            <div style="font-size:12px; font-weight:600; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(c.campana || 'Sin nombre')}</div>
            ${meta ? `<div style="font-size:11px; color:var(--text-muted); margin-top:1px;">${meta}</div>` : ''}
          </div>
          <button type="button" class="btn-action-circle" onclick="closeAccountModal(); openEditCampaignModal(${c.id});" title="Editar campaña" style="flex-shrink:0;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
        </div>`;
    }).join('');
  }
  sec.style.display = 'block';
}

window.openEditAccountModal = function(id) {
  const acc = (window._cruceAccountsCache || []).find(a => a.id === id);
  if (!acc) return;

  document.getElementById('modalAccountTitle').textContent = 'Editar Cuenta';
  document.getElementById('accountEditId').value = acc.id;
  document.getElementById('accountEditNombre').value = acc.nombre || '';
  document.getElementById('accountEditLogoUrl').value = acc.logo_url || '';

  const preview = document.getElementById('accountModalLogoPreview');
  const btnRemove = document.getElementById('btnRemoveAccountLogo');
  if (acc.logo_url) {
    if (preview) preview.innerHTML = `<img src="${escHtml(acc.logo_url)}" style="width:100%;height:100%;object-fit:cover;">`;
    if (btnRemove) btnRemove.style.display = 'inline-block';
  } else {
    if (preview) preview.innerHTML = `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.building.replace('width="16" height="16"', 'width="24" height="24"')}</span>`;
    if (btnRemove) btnRemove.style.display = 'none';
  }

  populateAccountTeamDropdown(acc.team_a_cargo || 'Otro');
  renderAccountModalLinkedCampaigns(acc.nombre);
  const modal = document.getElementById('modalAccountEdit');
  if (modal) modal.style.display = 'flex';
};

window.closeAccountModal = function() {
  const modal = document.getElementById('modalAccountEdit');
  if (modal) modal.style.display = 'none';
};

window.handleAccountModalLogoFile = async function(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const accName = document.getElementById('accountEditNombre')?.value.trim() || 'cuenta';
  try {
    showToast('Comprimiendo a WebP y subiendo logo…', 'info');
    const base64 = await compressImageToWebp(file, { maxWidth: 512, maxHeight: 512, quality: 0.85 });
    const res = await apiCall('POST', '/api/upload-image', {
      image: base64,
      folder: 'logos',
      name: accName
    });
    if (res && res.url) {
      document.getElementById('accountEditLogoUrl').value = res.url;
      const preview = document.getElementById('accountModalLogoPreview');
      if (preview) preview.innerHTML = `<img src="${escHtml(res.url)}" style="width:100%;height:100%;object-fit:cover;">`;
      const btnRemove = document.getElementById('btnRemoveAccountLogo');
      if (btnRemove) btnRemove.style.display = 'inline-block';
      showToast('Logo WebP cargado correctamente', 'success');
    }
  } catch (err) {
    showToast('Error subiendo logo: ' + err.message, 'error');
  }
};

window.removeAccountModalLogo = function() {
  document.getElementById('accountEditLogoUrl').value = '__CLEAR__';
  const preview = document.getElementById('accountModalLogoPreview');
  if (preview) preview.innerHTML = `<span style="color:var(--text-muted);display:inline-flex;">${HUB_ICONS.building.replace('width="16" height="16"', 'width="24" height="24"')}</span>`;
  const btnRemove = document.getElementById('btnRemoveAccountLogo');
  if (btnRemove) btnRemove.style.display = 'none';
  showToast('Logo removido (se aplicará al guardar)', 'info');
};

window.saveAccountFromModal = async function() {
  const id = document.getElementById('accountEditId')?.value;
  const nombre = (document.getElementById('accountEditNombre')?.value || '').trim();
  const logo_url = document.getElementById('accountEditLogoUrl')?.value || '';
  const tSel = document.getElementById('accountEditTeam');
  let team_a_cargo = tSel ? tSel.value.trim() : 'Otro';
  if (team_a_cargo === '__OTRO__') {
    team_a_cargo = (document.getElementById('accountEditTeamOtro')?.value || '').trim();
  }
  if (!team_a_cargo) team_a_cargo = 'Otro';

  if (!nombre) {
    showToast('El nombre de la cuenta es requerido', 'warning');
    document.getElementById('accountEditNombre')?.focus();
    return;
  }

  const btn = document.getElementById('btnSaveAccountModal');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  try {
    const payload = {
      nombre,
      logo_url: logo_url === '__CLEAR__' ? null : (logo_url || null),
      team_a_cargo
    };

    if (id) {
      await apiCall('PUT', `/api/etl/accounts/${id}`, payload);
      showToast('Cuenta actualizada exitosamente', 'success');
    } else {
      await apiCall('POST', '/api/etl/accounts', payload);
      showToast('Cuenta creada exitosamente', 'success');
    }

    closeAccountModal();
    loadConfigCuentas();
    loadCruceOptions(true);
  } catch (err) {
    showToast('Error al guardar cuenta: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

window.deleteAccount = async function(id, name) {
  if (!confirm(`¿Eliminar la cuenta «${name}»? Esta acción desvinculará sus campañas asociadas.`)) return;
  try {
    await apiCall('DELETE', `/api/etl/accounts/${id}`);
    showToast(`Cuenta «${name}» eliminada`, 'success');
    loadConfigCuentas();
    loadCruceOptions(true);
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// =========================================================
// CAMPAIGN MODAL (NEW / EDIT / ALIASES / DELETE)
// =========================================================
window.onCampEditCuentaChange = function() {
  const sel = document.getElementById('campEditCuenta');
  const otro = document.getElementById('campEditCuentaOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.onCampEditDirigidoChange = function() {
  const sel = document.getElementById('campEditDirigido');
  const otro = document.getElementById('campEditDirigidoOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.renderCampanasTableFiltered = window.filterCampanasTable;

window.onCampEditPlataformaChange = function() {
  const sel = document.getElementById('campEditPlataforma');
  const otro = document.getElementById('campEditPlataformaOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.onCampEditTeamChange = function() {
  const sel = document.getElementById('campEditTeam');
  const otro = document.getElementById('campEditTeamOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.onCampEditNumeroChange = function() {
  const sel = document.getElementById('campEditNumero');
  const otro = document.getElementById('campEditNumeroOtro');
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

window.onCampAliasSelectChange = function(fuente) {
  let selectId = 'campAddFastgemSelect';
  let otroId = 'campAddFastgemOtro';
  if (fuente === 'ringcentral') { selectId = 'campAddRingSelect'; otroId = 'campAddRingOtro'; }
  if (fuente === 'google' || fuente === 'google_ads') { selectId = 'campAddGoogleSelect'; otroId = 'campAddGoogleOtro'; }

  const sel = document.getElementById(selectId);
  const otro = document.getElementById(otroId);
  if (!sel || !otro) return;
  const isOtro = sel.value === '__OTRO__';
  otro.style.display = isOtro ? 'block' : 'none';
  if (isOtro) otro.focus(); else otro.value = '';
};

function getCampaignUsedMap(excludeCampId) {
  const maps = { fastgem: new Map(), ringcentral: new Map(), google: new Map(), numero: new Map() };
  const addUsage = (map, alias, mapeoId, owner, vig) => {
    const low = String(alias || '').trim().toLowerCase();
    if (!low) return;
    if (!map.has(low)) map.set(low, []);
    map.get(low).push({
      mapeo_id: mapeoId,
      owner,
      desde: (vig && vig.desde) ? vig.desde : null,
      hasta: (vig && vig.hasta) ? vig.hasta : null
    });
  };
  const findVig = (vMap, alias) => {
    if (!vMap) return null;
    if (vMap[alias]) return vMap[alias];
    const low = String(alias || '').trim().toLowerCase();
    for (const [k, v] of Object.entries(vMap)) {
      if (k.trim().toLowerCase() === low) return v;
    }
    return null;
  };
  (window._cruceCampaignsCache || []).forEach(c => {
    if (excludeCampId && Number(c.id) === Number(excludeCampId)) return;
    const owner = `${c.cuenta || 'Sin cuenta'} · ${c.campana || 'Sin campaña'}`;
    const vigs = c.alias_vigencias || {};
    if (c.numero_campana) maps.numero.set(String(c.numero_campana).trim().toLowerCase(), owner);
    (c.alias_fastgem || []).forEach(a => a && addUsage(maps.fastgem, a, c.id, owner, findVig(vigs.fastgem, a)));
    (c.alias_ring_central || []).forEach(a => a && addUsage(maps.ringcentral, a, c.id, owner, findVig(vigs.ringcentral, a)));
    (c.alias_google_ads || []).forEach(a => a && addUsage(maps.google, a, c.id, owner, findVig(vigs.google, a)));
  });
  return maps;
}

function summarizeAliasUsage(usedMap, aliasLower) {
  const list = usedMap.get(aliasLower) || [];
  if (!list.length) return { inUse: false, locked: false, owner: null, boundedText: '', usages: [] };
  const unbounded = list.find(u => !u.desde && !u.hasta);
  if (unbounded) return { inUse: true, locked: true, owner: unbounded.owner, boundedText: `${unbounded.owner} (Origen → Actual)`, usages: list };
  const boundedText = list.map(u => `${u.owner} (${u.desde || 'Origen'} → ${u.hasta || 'Actual'})`).join(' | ');
  return { inUse: true, locked: false, owner: null, boundedText, usages: list };
}

window._campListLimits = { fastgem: 5, ringcentral: 5, google: 5, numero: 5 };

window.loadMoreCampList = function(fuente) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  window._campListLimits[key] = (window._campListLimits[key] || 5) + 15;
  if (key === 'numero') renderCampNumeroPickerList(true);
  else renderCampAliasPickerList(key, true);
};

window.selectCampNumero = function(val) {
  const hidden = document.getElementById('campEditNumero');
  const disp = document.getElementById('campNumeroSelectedDisplay');
  const clr = document.getElementById('btnClearCampNumero');
  const clean = (val || '').trim();
  if (hidden) hidden.value = clean;
  if (disp) disp.textContent = clean || '— Sin número asignado —';
  if (clr) clr.style.display = clean ? 'inline-block' : 'none';
  if (window._campModalOpts) renderCampNumeroPickerList(true);
};

window.useManualCampNumero = function() {
  const inp = document.getElementById('campEditNumeroOtro');
  const val = (inp?.value || '').trim();
  if (!val) { showToast('Escribe un número manual', 'warning'); if (inp) inp.focus(); return; }
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const owner = getCampaignUsedMap(curCampId).numero.get(val.toLowerCase());
  if (owner) { showToast(`Este número ya está asignado a: ${owner}`, 'warning'); return; }
  selectCampNumero(val);
  if (inp) inp.value = '';
};

function normPhoneDigits(str) {
  let d = String(str || '').replace(/\D/g, '');
  if (d.length >= 11 && d.startsWith('1')) d = d.slice(1);
  return d;
}

window.renderCampNumeroPickerList = function(keepLimit = false) {
  const container = document.getElementById('campListNumero');
  if (!container) return;
  if (!keepLimit) window._campListLimits.numero = 5;
  const limit = window._campListLimits.numero || 5;
  const q = (document.getElementById('campSearchNumero')?.value || '').trim();
  const qLow = q.toLowerCase();
  const qDigits = normPhoneDigits(q);
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const curNum = (document.getElementById('campEditNumero')?.value || '').trim();
  const usedMap = getCampaignUsedMap(curCampId).numero;

  const opts = window._campModalOpts || {};
  const rawNums = Array.isArray(opts.ringcentral_to_numbers) ? opts.ringcentral_to_numbers : (Array.isArray(opts.ringcentral_from_numbers) ? opts.ringcentral_from_numbers : []);

  let items = rawNums.map(n => {
    const clean = String(n || '').trim();
    const owner = usedMap.get(clean.toLowerCase()) || null;
    const selected = clean === curNum;
    return { val: clean, digits: normPhoneDigits(clean), owner, selected };
  }).filter(it => it.val);

  if (q) {
    items = items.filter(it =>
      it.val.toLowerCase().includes(qLow) ||
      (qDigits.length >= 2 && it.digits.includes(qDigits)) ||
      (it.owner && it.owner.toLowerCase().includes(qLow))
    );
  }
  items.sort((a, b) => (a.selected ? 1 : 0) - (b.selected ? 1 : 0) || (a.owner ? 1 : 0) - (b.owner ? 1 : 0));

  if (!items.length) {
    container.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:11.5px;">${q ? 'Sin coincidencias para «' + escHtml(q) + '».' : 'No hay números disponibles.'}</div>`;
    return;
  }

  const visible = items.slice(0, limit);
  const remaining = Math.max(0, items.length - visible.length);
  container.innerHTML = visible.map(it => {
    if (it.owner && !it.selected) {
      return `<div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;opacity:0.6;cursor:not-allowed;background:var(--bg-card);margin-bottom:2px;">
        <span style="font-size:12px;color:var(--text-muted);">${escHtml(it.val)}</span>
        <span style="font-size:10px;color:var(--warning);display:inline-flex;align-items:center;gap:4px;">${HUB_ICONS.lock} ${escHtml(it.owner)}</span>
      </div>`;
    }
    return `<div onclick="selectCampNumero('${escHtml(it.val).replace(/'/g, "\\'")}')" style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;cursor:pointer;background:var(--bg-card);margin-bottom:2px;border:1px solid ${it.selected ? 'var(--accent)' : 'transparent'};">
      <span style="font-size:12px;color:var(--text-primary);font-weight:${it.selected ? '700' : '500'};">${escHtml(it.val)}</span>
      <span style="font-size:11px;color:${it.selected ? 'var(--success)' : 'var(--accent)'};">${it.selected ? '✓ Seleccionado' : 'Elegir'}</span>
    </div>`;
  }).join('') + (remaining > 0 ? `<div style="text-align:center;padding:6px 4px 2px;"><button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreCampList('numero')" style="font-size:11.5px;width:100%;border:1px dashed var(--border);">Cargar más (${remaining} restantes)</button></div>` : '');
};

function formatPhoneHint(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let d = s.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return s;
}

window.renderCampAliasPickerList = function(fuente, keepLimit = false) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  if (!keepLimit) window._campListLimits[key] = 5;
  const limit = window._campListLimits[key] || 5;
  const cfg = {
    fastgem: { listId: 'campListFastgem', searchId: 'campSearchFastgem', btnId: 'campBtnAction_fastgem', optsKey: 'fastgem_campaigns', chkCls: 'camp-chk-fastgem' },
    ringcentral: { listId: 'campListRing', searchId: 'campSearchRing', btnId: 'campBtnAction_ringcentral', optsKey: 'ringcentral_queues', chkCls: 'camp-chk-ringcentral' },
    google: { listId: 'campListGoogle', searchId: 'campSearchGoogle', btnId: 'campBtnAction_google', optsKey: 'google_ads_campaigns', chkCls: 'camp-chk-google' }
  }[key];
  const container = cfg && document.getElementById(cfg.listId);
  if (!container) return;

  const opts = window._campModalOpts || {};
  const rawOptions = Array.isArray(opts[cfg.optsKey]) ? opts[cfg.optsKey] : [];
  const rcQueueNumbers = (key === 'ringcentral' && opts.ringcentral_queue_numbers) ? opts.ringcentral_queue_numbers : {};
  const q = (document.getElementById(cfg.searchId)?.value || '').trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const usedMap = getCampaignUsedMap(curCampId)[key] || new Map();
  const alreadyInCamp = new Set(((window._campModalAliases && window._campModalAliases[key]) || []).map(x => String(x).trim().toLowerCase()));

  let items = rawOptions.map(val => {
    const clean = String(val || '').trim();
    const low = clean.toLowerCase();
    const linkedNum = key === 'ringcentral' ? (rcQueueNumbers[clean] || '') : '';
    const numFmt = linkedNum ? formatPhoneHint(linkedNum) : '';
    const label = numFmt ? `${clean} (${numFmt})` : clean;
    const digits = linkedNum ? linkedNum.replace(/\D/g, '') : '';
    const usage = summarizeAliasUsage(usedMap, low);
    return { val: clean, label, digits, inUse: usage.inUse, locked: usage.locked, owner: usage.owner, boundedText: usage.boundedText, usages: usage.usages, added: alreadyInCamp.has(low) };
  }).filter(it => it.val);

  let exactList = null;
  let matchList = null;
  const sortCampFn = (a, b) => ((a.added || a.inUse) ? 1 : 0) - ((b.added || b.inUse) ? 1 : 0);
  if (q) {
    const split = _cruceSplitExactAndMatch(
      items,
      q,
      it => `${it.label || ''} ${it.owner || ''} ${it.boundedText || ''}`,
      it => it.digits || ''
    );
    exactList = split.exact.sort((a, b) => (a._exactRank - b._exactRank) || sortCampFn(a, b));
    matchList = split.match;
    items = [...exactList, ...matchList];
  } else {
    items.sort(sortCampFn);
  }

  const actionBtn = cfg.btnId ? document.getElementById(cfg.btnId) : null;
  const rawQ = (document.getElementById(cfg.searchId)?.value || '').trim();
  const isManualMode = !items.length && !!rawQ;
  if (actionBtn) {
    actionBtn.textContent = isManualMode ? '+ Manual' : '+ Añadir';
    actionBtn.title = isManualMode ? `Añadir «${rawQ}» manualmente` : 'Añadir aliases seleccionados';
    actionBtn.dataset.mode = isManualMode ? 'manual' : 'add';
  }

  if (!items.length) {
    container.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:11.5px;">${q ? 'Sin coincidencias para «' + escHtml(rawQ) + '». Pulsa <strong>+ Manual</strong> (o Enter) para añadirlo.' : 'No hay opciones disponibles.'}</div>`;
    return;
  }

  const renderCampItem = (it) => {
    if (it.added) {
      return `<label style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:4px;opacity:0.75;cursor:default;background:var(--bg-card);margin-bottom:2px;">
        <input type="checkbox" checked disabled style="margin:0;">
        <span style="flex:1;font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.label)}">${escHtml(it.label)}</span>
        <span style="font-size:10px;color:var(--success);white-space:nowrap;">✓ Agregado</span>
      </label>`;
    }
    if (it.inUse) {
      const safeVal = escHtml(it.val).replace(/'/g, "\\'");
      const badgeIcon = it.locked ? HUB_ICONS.lock : HUB_ICONS.cal;
      const badgeText = it.locked ? it.owner : it.boundedText;
      return `<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:4px;background:var(--bg-card);margin-bottom:2px;">
        <span style="flex:1;font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.label)}">${escHtml(it.label)}</span>
        <span style="font-size:10px;color:${it.locked ? 'var(--warning)' : 'var(--info,#38bdf8)'};max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;" title="${escHtml(it.boundedText)}">${badgeIcon} ${escHtml(badgeText)}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openAliasVigenciaSplitModal('${key}', '${safeVal}')" style="font-size:10.5px;padding:2px 7px;white-space:nowrap;border:1px solid var(--border);display:inline-flex;align-items:center;gap:4px;">${HUB_ICONS.cal} Por fechas</button>
      </div>`;
    }
    return `<label style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:4px;cursor:pointer;background:var(--bg-card);margin-bottom:2px;" onmouseover="this.style.background='var(--bg-card-alt)'" onmouseout="this.style.background='var(--bg-card)'">
      <input type="checkbox" class="${cfg.chkCls}" value="${escHtml(it.val)}" style="margin:0;">
      <span style="flex:1;font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.label)}">${escHtml(it.label)}</span>
    </label>`;
  };

  let bodyHtml = '';
  let remaining = 0;
  if (q && exactList && matchList) {
    const visibleExact = exactList.slice(0, limit);
    const visibleMatch = matchList.slice(0, Math.max(0, limit - visibleExact.length));
    remaining = Math.max(0, items.length - visibleExact.length - visibleMatch.length);
    if (visibleExact.length) bodyHtml += _cruceSectionHeaderHtml('🎯 Búsqueda exacta', exactList.length, true) + visibleExact.map(renderCampItem).join('');
    if (visibleMatch.length) bodyHtml += _cruceSectionHeaderHtml('🔍 Coincidencias', matchList.length, false) + visibleMatch.map(renderCampItem).join('');
  } else {
    const visible = items.slice(0, limit);
    remaining = items.length - visible.length;
    bodyHtml = visible.map(renderCampItem).join('');
  }

  container.innerHTML = bodyHtml + (remaining > 0 ? `<div style="text-align:center;padding:6px 4px 2px;"><button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreCampList('${key}')" style="font-size:11.5px;width:100%;border:1px dashed var(--border);">Cargar más (${remaining} restantes)</button></div>` : '');
};

window.addSelectedCampaignAliases = function(fuente) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  const chkCls = key === 'fastgem' ? 'camp-chk-fastgem' : key === 'ringcentral' ? 'camp-chk-ringcentral' : 'camp-chk-google';
  const chks = Array.from(document.querySelectorAll(`.${chkCls}:checked`));
  if (!chks.length) {
    showToast('Marca al menos un alias con las casillas', 'warning');
    return;
  }
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const usedMap = getCampaignUsedMap(curCampId)[key] || new Map();
  if (!window._campModalAliases[key]) window._campModalAliases[key] = [];
  let added = 0;
  chks.forEach(chk => {
    const val = chk.value.trim();
    if (!val || summarizeAliasUsage(usedMap, val.toLowerCase()).locked) return;
    if (!window._campModalAliases[key].some(x => x.toLowerCase() === val.toLowerCase())) {
      window._campModalAliases[key].push(val);
      added++;
    }
  });
  if (added > 0) {
    renderCampModalChips(key);
    renderCampAliasPickerList(key);
    showToast(`${added} alias agregado(s)`, 'success');
  }
};

window.handleCampAliasAction = function(fuente) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  const chkCls = key === 'fastgem' ? 'camp-chk-fastgem' : key === 'ringcentral' ? 'camp-chk-ringcentral' : 'camp-chk-google';
  const chks = Array.from(document.querySelectorAll(`.${chkCls}:checked`));
  if (chks.length > 0) {
    return addSelectedCampaignAliases(key);
  }
  const searchId = key === 'fastgem' ? 'campSearchFastgem' : key === 'ringcentral' ? 'campSearchRing' : 'campSearchGoogle';
  const rawQ = (document.getElementById(searchId)?.value || '').trim();
  if (rawQ) {
    return addManualCampaignAlias(key);
  }
  return addSelectedCampaignAliases(key);
};

window.addManualCampaignAlias = function(fuente) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  const searchId = key === 'fastgem' ? 'campSearchFastgem' : key === 'ringcentral' ? 'campSearchRing' : 'campSearchGoogle';
  const input = document.getElementById(searchId);
  const val = (input?.value || '').trim();
  if (!val) {
    showToast('Escribe el alias manual', 'warning');
    if (input) input.focus();
    return;
  }
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const usedMap = getCampaignUsedMap(curCampId)[key] || new Map();
  const usage = summarizeAliasUsage(usedMap, val.toLowerCase());
  if (usage.inUse) {
    if (input) input.value = '';
    openAliasVigenciaSplitModal(key, val);
    return;
  }
  if (!window._campModalAliases[key]) window._campModalAliases[key] = [];
  if (window._campModalAliases[key].some(x => x.toLowerCase() === val.toLowerCase())) {
    showToast('Este alias ya está en la lista', 'warning');
    return;
  }
  window._campModalAliases[key].push(val);
  if (input) input.value = '';
  renderCampModalChips(key);
  renderCampAliasPickerList(key);
};

window.removeCampaignAliasChip = function(fuente, idx) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  if (!window._campModalAliases[key]) return;
  const [removed] = window._campModalAliases[key].splice(idx, 1);
  if (removed && window._campModalVigencias && window._campModalVigencias[key]) {
    delete window._campModalVigencias[key][removed];
  }
  renderCampModalChips(key);
  renderCampAliasPickerList(key);
};

window.toggleAliasVigenciaEditor = function(key, idx) {
  const alias = (window._campModalAliases[key] || [])[idx];
  if (!alias) return;
  if (!window._campVigenciaOpen) window._campVigenciaOpen = new Set();
  const token = `${key}:${alias}`;
  if (window._campVigenciaOpen.has(token)) window._campVigenciaOpen.delete(token);
  else window._campVigenciaOpen.add(token);
  renderCampModalChips(key);
};

window.setAliasVigenciaField = function(key, idx, field, value) {
  const alias = (window._campModalAliases[key] || [])[idx];
  if (!alias) return;
  if (!window._campModalVigencias) window._campModalVigencias = { fastgem: {}, ringcentral: {}, google: {} };
  if (!window._campModalVigencias[key]) window._campModalVigencias[key] = {};
  if (!window._campModalVigencias[key][alias]) window._campModalVigencias[key][alias] = { desde: null, hasta: null };
  window._campModalVigencias[key][alias][field] = value || null;
};

window.clearAliasVigencia = function(key, idx) {
  const alias = (window._campModalAliases[key] || [])[idx];
  if (!alias) return;
  if (window._campModalVigencias && window._campModalVigencias[key]) {
    delete window._campModalVigencias[key][alias];
  }
  if (window._campVigenciaOpen) window._campVigenciaOpen.delete(`${key}:${alias}`);
  renderCampModalChips(key);
};

function renderCampModalChips(fuente) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  let containerId = 'campEditFastgemChips';
  if (key === 'ringcentral') containerId = 'campEditRingChips';
  if (key === 'google') containerId = 'campEditGoogleChips';

  const container = document.getElementById(containerId);
  if (!container) return;

  const list = window._campModalAliases[key] || [];
  if (!list.length) {
    container.innerHTML = '<span style="font-size:11px;color:var(--text-muted);font-style:italic;padding:4px;">Sin aliases añadidos</span>';
    return;
  }

  const vigMap = (window._campModalVigencias && window._campModalVigencias[key]) || {};
  const openSet = window._campVigenciaOpen || new Set();

  container.innerHTML = list.map((a, i) => {
    const v = vigMap[a] || {};
    const hasDates = !!(v.desde || v.hasta);
    const isActual = !v.hasta;
    const isOpen = hasDates || openSet.has(`${key}:${a}`);
    const dateBadge = hasDates ? `${v.desde || 'Origen'} → ${v.hasta || 'Actual'}` : '';
    const chipBg = (hasDates && isActual) ? 'rgba(22,163,74,0.08)' : 'var(--bg-card)';
    const chipBorder = (hasDates && isActual) ? '#16a34a' : 'var(--border)';
    return `
    <div style="display:inline-flex;flex-direction:column;gap:4px;max-width:100%;">
      <span class="alias-chip" style="display:inline-flex;align-items:center;gap:6px;padding:3px 8px 3px 10px;background:${chipBg};border:${(hasDates && isActual) ? '1.5px' : '1px'} solid ${chipBorder};border-radius:999px;font-size:12px;">
        <span>${escHtml(a)}</span>
        <button type="button" onclick="toggleAliasVigenciaEditor('${key}', ${i})" title="Configurar vigencia por fechas (evita duplicidad al compartir alias)" style="border:0;background:transparent;color:${hasDates ? (isActual ? '#15803d' : 'var(--accent,#3b82f6)') : 'var(--text-muted)'};cursor:pointer;font-size:11px;padding:0 2px;font-weight:${hasDates ? '600' : '400'};display:inline-flex;align-items:center;gap:4px;">${HUB_ICONS.cal}${dateBadge ? ' ' + escHtml(dateBadge) : ''}</button>
        <button type="button" onclick="removeCampaignAliasChip('${key}', ${i})" style="border:0;background:transparent;color:var(--danger);cursor:pointer;font-size:14px;line-height:1;padding:0 2px;">×</button>
      </span>
      ${isOpen ? `
      <div style="display:flex;align-items:center;gap:4px;padding:3px 6px;background:var(--bg-secondary);border:1px solid var(--border);border-radius:6px;font-size:11px;flex-wrap:wrap;">
        <button type="button" onclick="setAliasVigenciaField('${key}', ${i}, 'desde', ''); renderCampModalChips('${key}');" title="Fijar inicio desde Origen" style="border:1px solid ${!v.desde ? 'var(--accent)' : 'var(--border)'};background:${!v.desde ? 'var(--accent)' : 'var(--bg-card)'};color:${!v.desde ? '#fff' : 'var(--text-primary)'};cursor:pointer;font-size:10px;padding:2px 6px;border-radius:4px;font-weight:${!v.desde ? '600' : '400'};">Origen</button>
        <input type="date" value="${escHtml(v.desde || '')}" onchange="setAliasVigenciaField('${key}', ${i}, 'desde', this.value)" style="font-size:11px;padding:1px 4px;border:1px solid var(--border);border-radius:4px;background:var(--bg-card);color:var(--text-primary);opacity:${!v.desde ? '0.45' : '1'};">
        <span style="color:var(--text-muted);">→</span>
        <input type="date" value="${escHtml(v.hasta || '')}" onchange="setAliasVigenciaField('${key}', ${i}, 'hasta', this.value)" style="font-size:11px;padding:1px 4px;border:1px solid var(--border);border-radius:4px;background:var(--bg-card);color:var(--text-primary);opacity:${!v.hasta ? '0.45' : '1'};">
        <button type="button" onclick="setAliasVigenciaField('${key}', ${i}, 'hasta', ''); renderCampModalChips('${key}');" title="Fijar fin hasta Actual" style="border:1px solid ${!v.hasta ? '#16a34a' : 'var(--border)'};background:${!v.hasta ? '#16a34a' : 'var(--bg-card)'};color:${!v.hasta ? '#fff' : 'var(--text-primary)'};cursor:pointer;font-size:10px;padding:2px 6px;border-radius:4px;font-weight:${!v.hasta ? '600' : '400'};">Actual</button>
        ${hasDates ? `<button type="button" onclick="clearAliasVigencia('${key}', ${i})" title="Quitar fechas" style="border:0;background:transparent;color:var(--danger);cursor:pointer;font-size:11px;padding:0 3px;">✕</button>` : ''}
      </div>` : ''}
    </div>`;
  }).join('');
}

function populateCampaignModalDropdowns(camp, opts) {
  // Cuenta dropdown
  const cuentaSel = document.getElementById('campEditCuenta');
  const cuentaOtro = document.getElementById('campEditCuentaOtro');
  if (cuentaSel) {
    const curCuenta = (camp && camp.cuenta) ? camp.cuenta.trim() : '';
    const accList = Array.from(new Set([
      ...(window._cruceAccountsCache || []).map(a => a.nombre),
      curCuenta
    ].filter(Boolean))).sort((a,b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

    let cHtml = '<option value="">— Seleccionar Cuenta —</option>';
    accList.forEach(a => {
      const isSel = curCuenta && a.toLowerCase() === curCuenta.toLowerCase();
      cHtml += `<option value="${escHtml(a)}" ${isSel ? 'selected' : ''}>${escHtml(a)}</option>`;
    });
    cHtml += '<option value="__OTRO__">Otro (crear nueva cuenta)…</option>';
    cuentaSel.innerHTML = cHtml;
    if (cuentaOtro) { cuentaOtro.style.display = 'none'; cuentaOtro.value = ''; }
  }

  // Dirigido A dropdown (Requirement 6: Cali, Salvador, Peru, Venezuela, Otro)
  const dirSel = document.getElementById('campEditDirigido');
  const dirOtro = document.getElementById('campEditDirigidoOtro');
  if (dirSel) {
    const curDir = (camp && camp.dirigido_a) ? camp.dirigido_a.trim() : 'Cali';
    const baseOptions = ['Cali', 'Salvador', 'Peru', 'Venezuela'];
    const customDirs = Array.from(new Set([...(opts.dirigido_a_options || []), curDir].filter(Boolean)));
    const allDirs = Array.from(new Set([...baseOptions, ...customDirs]));

    let dHtml = '';
    allDirs.forEach(d => {
      dHtml += `<option value="${escHtml(d)}" ${d === curDir ? 'selected' : ''}>${escHtml(d)}</option>`;
    });
    dHtml += '<option value="__OTRO__">Otro (manual)…</option>';
    dirSel.innerHTML = dHtml;
    if (dirOtro) { dirOtro.style.display = 'none'; dirOtro.value = ''; }
  }

  // Plataforma dropdown (Google Ads, Meta Ads, Clic Send, Otro)
  const platSel = document.getElementById('campEditPlataforma');
  const platOtro = document.getElementById('campEditPlataformaOtro');
  if (platSel) {
    const curPlat = (camp && camp.plataforma) ? camp.plataforma.trim() : 'Google Ads';
    const basePlats = ['Google Ads', 'Meta Ads', 'Clic Send'];
    const customPlats = Array.from(new Set([...(opts.plataformas || []), curPlat].filter(Boolean)));
    const allPlats = Array.from(new Set([...basePlats, ...customPlats]));
    let pHtml = '';
    allPlats.forEach(p => {
      pHtml += `<option value="${escHtml(p)}" ${p === curPlat ? 'selected' : ''}>${escHtml(p)}</option>`;
    });
    pHtml += '<option value="__OTRO__">Otro (crear nueva)…</option>';
    platSel.innerHTML = pHtml;
    if (platOtro) { platOtro.style.display = 'none'; platOtro.value = ''; }
  }

  window._campModalOpts = opts;
  ['campSearchFastgem', 'campSearchRing', 'campSearchGoogle'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
}

function setCampListsLoadingState() {
  ['campListFastgem', 'campListRing', 'campListGoogle'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:12px;">Cargando datos…</div>';
  });
}

window.sortCruceTable = function(thEl, colIdx) {
  const table = thEl && thEl.closest('table');
  const tbody = table && table.querySelector('tbody');
  if (!tbody) return;
  const rows = Array.from(tbody.querySelectorAll('tr')).filter(r => r.children.length > 1);
  if (!rows.length) return;
  const asc = thEl.dataset.sortDir !== 'asc';
  table.querySelectorAll('thead th').forEach(th => {
    delete th.dataset.sortDir;
    th.textContent = th.textContent.replace(/\s*[↑↓↕]$/, '') + (th.hasAttribute('onclick') ? ' ↕' : '');
  });
  thEl.dataset.sortDir = asc ? 'asc' : 'desc';
  thEl.textContent = thEl.textContent.replace(/\s*[↑↓↕]$/, '') + (asc ? ' ↑' : ' ↓');

  rows.sort((a, b) => {
    const va = (a.children[colIdx]?.textContent || '').trim();
    const vb = (b.children[colIdx]?.textContent || '').trim();
    const cmp = va.localeCompare(vb, 'es', { numeric: true, sensitivity: 'base' });
    return asc ? cmp : -cmp;
  });
  rows.forEach(r => tbody.appendChild(r));
};

function updateCampImagenPreview(url) {
  const prev = document.getElementById('campImagenPreview');
  const btn = document.getElementById('btnRemoveCampImagen');
  const hidden = document.getElementById('campEditImagenUrl');
  if (hidden) hidden.value = url || '';
  if (prev) {
    prev.innerHTML = url ? `<img src="${escHtml(url)}" style="width:100%;height:100%;object-fit:cover;">` : '<span style="font-size:18px;color:var(--text-muted);">🖼️</span>';
  }
  if (btn) btn.style.display = url ? 'inline-block' : 'none';
}

window.removeCampImagen = function() {
  const f = document.getElementById('campEditImagenFile');
  if (f) f.value = '';
  updateCampImagenPreview('');
};

window.handleCampImagenFile = function(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const validExt = /\.(jpe?g|png|webp)$/i.test(file.name || '');
  if (!validTypes.includes(file.type) && !validExt) {
    showToast('Formato no permitido. Solo JPG, PNG o WebP.', 'warning');
    event.target.value = '';
    return;
  }
  if (file.size >= 1048576) {
    showToast('La imagen debe pesar menos de 1 MB.', 'warning');
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = function(e) { updateCampImagenPreview(e.target.result); };
  reader.readAsDataURL(file);
};

window.openNewCampaignModal = async function() {
  document.getElementById('modalCampaignTitle').textContent = 'Nueva Campaña';
  document.getElementById('campaignEditId').value = '';
  document.getElementById('campEditNombre').value = '';
  window._campModalAliases = { fastgem: [], ringcentral: [], google: [] };
  window._campModalVigencias = { fastgem: {}, ringcentral: {}, google: {} };
  window._campVigenciaOpen = new Set();
  renderCampModalChips('fastgem');
  renderCampModalChips('ringcentral');
  renderCampModalChips('google');
  setCampListsLoadingState();

  const modal = document.getElementById('modalCampaignEdit');
  if (modal) modal.style.display = 'flex';

  const opts = await loadCruceOptions();
  populateCampaignModalDropdowns(null, opts);
  renderCampAliasPickerList('fastgem');
  renderCampAliasPickerList('ringcentral');
  renderCampAliasPickerList('google');
};

window.openEditCampaignModal = async function(id) {
  const camp = (window._cruceCampaignsCache || []).find(c => c.id === id);
  if (!camp) return;

  document.getElementById('modalCampaignTitle').textContent = 'Editar Campaña';
  document.getElementById('campaignEditId').value = camp.id;
  document.getElementById('campEditNombre').value = camp.campana || '';
  window._campModalAliases = {
    fastgem: Array.isArray(camp.alias_fastgem) ? camp.alias_fastgem.slice() : [],
    ringcentral: Array.isArray(camp.alias_ring_central) ? camp.alias_ring_central.slice() : [],
    google: Array.isArray(camp.alias_google_ads) ? camp.alias_google_ads.slice() : []
  };
  const srcVig = camp.alias_vigencias || {};
  window._campModalVigencias = {
    fastgem: JSON.parse(JSON.stringify(srcVig.fastgem || {})),
    ringcentral: JSON.parse(JSON.stringify(srcVig.ringcentral || {})),
    google: JSON.parse(JSON.stringify(srcVig.google || {}))
  };
  window._campVigenciaOpen = new Set();
  renderCampModalChips('fastgem');
  renderCampModalChips('ringcentral');
  renderCampModalChips('google');
  setCampListsLoadingState();

  const modal = document.getElementById('modalCampaignEdit');
  if (modal) modal.style.display = 'flex';

  const opts = await loadCruceOptions();
  populateCampaignModalDropdowns(camp, opts);
  renderCampAliasPickerList('fastgem');
  renderCampAliasPickerList('ringcentral');
  renderCampAliasPickerList('google');
};

window.closeCampaignModal = function() {
  const modal = document.getElementById('modalCampaignEdit');
  if (modal) modal.style.display = 'none';
};

// ==================== SUB-TAB ANUNCIOS ====================

function populateAnunciosFilterDropdowns() {
  const ads = window._cruceAdsCache || [];
  const fAcc = document.getElementById('filterAnunciosCuenta');
  const fCamp = document.getElementById('filterAnunciosCampana');
  if (fAcc) {
    const cur = fAcc.value;
    const cuentas = Array.from(new Set(ads.map(a => a.cuenta).filter(c => c && c !== 'OTRO(S)'))).sort((a, b) => a.localeCompare(b, 'es'));
    let html = '<option value="">Todas las cuentas</option>';
    cuentas.forEach(c => { html += `<option value="${escHtml(c)}" ${c === cur ? 'selected' : ''}>${escHtml(c)}</option>`; });
    html += `<option value="OTRO(S)" ${cur === 'OTRO(S)' ? 'selected' : ''}>OTRO(S) (Sin vincular)</option>`;
    fAcc.innerHTML = html;
  }
  if (fCamp) {
    const cur = fCamp.value;
    const camps = Array.from(new Set(ads.map(a => a.campana).filter(c => c && c !== 'Sin vincular'))).sort((a, b) => a.localeCompare(b, 'es'));
    let html = '<option value="">Todas las campañas</option>';
    camps.forEach(c => { html += `<option value="${escHtml(c)}" ${c === cur ? 'selected' : ''}>${escHtml(c)}</option>`; });
    html += `<option value="Sin vincular" ${cur === 'Sin vincular' ? 'selected' : ''}>Sin vincular</option>`;
    fCamp.innerHTML = html;
  }
}

function renderAnunciosTable() {
  filterAnunciosTable();
}

window.filterAnunciosTable = function() {
  const tbody = document.getElementById('tbodyAnuncios');
  if (!tbody) return;
  const q = (document.getElementById('filterAnunciosInput')?.value || '').trim().toLowerCase();
  const fCuenta = (document.getElementById('filterAnunciosCuenta')?.value || '').trim().toLowerCase();
  const fCamp = (document.getElementById('filterAnunciosCampana')?.value || '').trim().toLowerCase();

  let list = (window._cruceAdsCache || []).slice();
  if (fCuenta) list = list.filter(a => (a.cuenta || 'OTRO(S)').toLowerCase() === fCuenta);
  if (fCamp) list = list.filter(a => (a.campana || 'Sin vincular').toLowerCase() === fCamp);
  if (q) {
    const qDigits = q.replace(/\D/g, '');
    list = list.filter(a => {
      const n = (a.numero_anuncio || '').toLowerCase();
      const nDigits = n.replace(/\D/g, '');
      return (
        n.includes(q) ||
        (qDigits.length >= 2 && nDigits.includes(qDigits)) ||
        (a.nombre_anuncio || '').toLowerCase().includes(q) ||
        (a.nombre_cola || '').toLowerCase().includes(q) ||
        (a.cuenta || '').toLowerCase().includes(q) ||
        (a.campana || '').toLowerCase().includes(q) ||
        (a.descripcion || '').toLowerCase().includes(q)
      );
    });
  }

  // Asegurar que los sin vincular (OTRO(S)) siempre queden al final
  list.sort((a, b) => ((a.sin_vincular || !a.mapeo_id) ? 1 : 0) - ((b.sin_vincular || !b.mapeo_id) ? 1 : 0));

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:13px;">${q || fCuenta || fCamp ? 'No se encontraron anuncios con los filtros aplicados.' : 'No hay anuncios registrados.'}</td></tr>`;
    return;
  }

  const allAds = window._cruceAdsCache || [];
  let unlinkedHeaderShown = false;

  tbody.innerHTML = list.map(a => {
    const globalIdx = allAds.indexOf(a);
    const isOtro = !!(a.sin_vincular || !a.mapeo_id);
    let separatorRow = '';
    if (isOtro && !unlinkedHeaderShown) {
      unlinkedHeaderShown = true;
      separatorRow = `
        <tr style="background:var(--bg-secondary);">
          <td colspan="9" style="font-size:11px;font-weight:700;letter-spacing:0.05em;color:var(--text-muted);padding:8px 12px;text-transform:uppercase;">
            OTRO(S) — Anuncios / Colas RingCentral sin vincular a una campaña
          </td>
        </tr>`;
    }
    const vigText = (a.desde || a.hasta) ? `${a.desde || 'Origen'} → ${a.hasta || 'Actual'}` : 'Origen → Actual';
    return `${separatorRow}
      <tr data-ad-id="${a.id || ''}" style="${isOtro ? 'opacity:0.85;' : ''}">
        <td style="text-align:center;">
          <div class="account-logo-avatar" style="width:36px;height:36px;margin:0 auto;">
            ${a.imagen_anuncio ? `<img src="${escHtml(a.imagen_anuncio)}" alt="">` : `<span style="font-size:16px;">🖼️</span>`}
          </div>
        </td>
        <td>
          <span style="font-weight:600;font-size:12px;color:${isOtro ? 'var(--warning)' : 'var(--text-primary)'};">${escHtml(a.cuenta || 'OTRO(S)')}</span>
        </td>
        <td>
          <span style="font-weight:700;font-size:12.5px;color:${isOtro ? 'var(--text-muted)' : 'var(--text-primary)'};">${escHtml(a.campana || 'Sin vincular')}</span>
        </td>
        <td style="text-align:center;">
          <span class="badge" style="background:var(--bg-secondary);border:1px solid var(--border);color:var(--text-primary);padding:3px 8px;border-radius:10px;font-size:11px;font-weight:600;">${escHtml(a.plataforma || '—')}</span>
        </td>
        <td>
          <span style="font-size:12px;font-weight:600;color:var(--text-primary);">${a.nombre_anuncio ? escHtml(a.nombre_anuncio) : '<span style="color:var(--text-muted);">—</span>'}</span>
        </td>
        <td style="text-align:center;">
          <span class="badge-numero">${a.numero_anuncio ? escHtml(a.numero_anuncio) : '—'}</span>
        </td>
        <td>
          <span style="font-size:12px;color:var(--text-primary);">${a.nombre_cola ? escHtml(a.nombre_cola) : '—'}</span>
        </td>
        <td>
          <div style="font-size:12px;color:var(--text-secondary);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(a.descripcion || '')}">${a.descripcion ? escHtml(a.descripcion) : '<span style="color:var(--text-muted);font-style:italic;">Sin descripción</span>'}</div>
        </td>
        <td style="text-align:center;">
          <span style="font-size:11px;padding:2px 8px;border-radius:10px;background:var(--bg-secondary);border:1px solid var(--border);color:${(a.desde || a.hasta) ? 'var(--accent,#3b82f6)' : 'var(--text-muted)'};">${escHtml(vigText)}</span>
        </td>
        <td style="text-align:right;">
          <div style="display:inline-flex;gap:6px;">
            <button type="button" class="btn-action-circle" onclick="openEditAnuncioModal(${globalIdx})" title="${isOtro ? 'Vincular / Editar anuncio' : 'Editar anuncio'}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            ${a.id ? `
            <button type="button" class="btn-action-circle" onclick="duplicateAnuncio(${globalIdx})" title="Duplicar anuncio">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
            <button type="button" class="btn-action-circle is-danger" onclick="deleteAnuncio(${a.id})" title="Eliminar anuncio">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>` : ''}
          </div>
        </td>
      </tr>`;
  }).join('');
};

window._anuncioPickerLimits = { nombre: 5, rc: 5 };

function getAnuncioUsedMap(excludeAdId) {
  const nombreMap = new Map();
  const rcMap = new Map();
  const add = (map, key, ad, owner) => {
    const low = String(key || '').trim().toLowerCase();
    if (!low) return;
    if (!map.has(low)) map.set(low, []);
    map.get(low).push({ id: ad.id, mapeo_id: ad.id, owner, desde: ad.desde || null, hasta: ad.hasta || null });
  };
  (window._cruceAdsCache || []).forEach(ad => {
    if (!ad.id) return;
    if (excludeAdId && Number(ad.id) === Number(excludeAdId)) return;
    const owner = `${ad.cuenta || 'OTRO(S)'} · ${ad.campana || 'Sin vincular'}`;
    if (ad.nombre_anuncio) add(nombreMap, ad.nombre_anuncio, ad, owner);
    if (ad.nombre_cola) add(rcMap, ad.nombre_cola, ad, owner);
    const d = normPhoneDigits(ad.numero_anuncio);
    if (d.length >= 4) add(rcMap, d, ad, owner);
  });
  return { nombreMap, rcMap };
}

window.loadMoreAnuncioPicker = function(kind) {
  window._anuncioPickerLimits[kind] = (window._anuncioPickerLimits[kind] || 5) + 15;
  if (kind === 'nombre') renderAnuncioNombrePicker(true);
  else renderAnuncioRcPicker(true);
};

window.selectAnuncioNombre = function(val) {
  const clean = String(val || '').trim();
  const hidden = document.getElementById('anuncioEditNombre');
  const disp = document.getElementById('anuncioNombreSelectedDisplay');
  const clr = document.getElementById('btnClearAnuncioNombre');
  if (hidden) hidden.value = clean;
  if (disp) disp.textContent = clean || '— Sin seleccionar —';
  if (clr) clr.style.display = clean ? 'inline-block' : 'none';
  renderAnuncioNombrePicker(true);
};

window.selectAnuncioRcPair = function(cola, numero) {
  const cleanCola = String(cola || '').trim();
  const cleanNum = String(numero || '').trim();
  const cEl = document.getElementById('anuncioEditCola');
  const nEl = document.getElementById('anuncioEditNumero');
  const colaDisp = document.getElementById('anuncioColaDisplay');
  const numDisp = document.getElementById('anuncioNumeroDisplay');
  const clr = document.getElementById('btnClearAnuncioRc');
  if (cEl) cEl.value = cleanCola;
  if (nEl) nEl.value = cleanNum;
  const fmt = cleanNum ? formatPhoneHint(cleanNum) : '';
  if (colaDisp) colaDisp.value = cleanCola || '— Sin cola —';
  if (numDisp) numDisp.value = fmt || cleanNum || '— Sin número —';
  if (clr) clr.style.display = (!cEl?.dataset.locked && (cleanCola || cleanNum)) ? 'inline-block' : 'none';
  renderAnuncioRcPicker(true);
};

async function loadAnuncioFilteredOptions(mapeoId, plataforma) {
  const container = document.getElementById('anuncioListNombre');
  if (container) container.innerHTML = '<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:12px;">Cargando opciones…</div>';
  try {
    const qs = new URLSearchParams({ mapeo_id: mapeoId || '', plataforma: plataforma || '' });
    const res = await apiCall('GET', `/api/etl/ads/options?${qs.toString()}`);
    window._anuncioFilteredNames = Array.isArray(res && res.ad_names) ? res.ad_names : null;
    window._anuncioFilteredByCamp = !!(res && res.filtered_by_campaign);
  } catch (_) {
    window._anuncioFilteredNames = null;
    window._anuncioFilteredByCamp = false;
  }
  renderAnuncioNombrePicker();
}

window.renderAnuncioNombrePicker = function(keepLimit = false) {
  const container = document.getElementById('anuncioListNombre');
  const hint = document.getElementById('anuncioNombreFuenteHint');
  if (!container) return;
  if (!keepLimit) window._anuncioPickerLimits.nombre = 5;
  const limit = window._anuncioPickerLimits.nombre || 5;

  const opts = window._campModalOpts || window._cruceOptionsCache || {};
  const gGroups = opts.google_ads_adgroups || [];
  const mAds = opts.meta_ads_ad_names || [];
  const plat = (document.getElementById('anuncioEditPlataforma')?.value || '').toLowerCase();
  let raw = [];
  if (Array.isArray(window._anuncioFilteredNames)) {
    raw = window._anuncioFilteredNames;
    if (hint) {
      if (window._anuncioFilteredByCamp) hint.textContent = '(filtrado por la campaña elegida)';
      else if (plat.includes('meta')) hint.textContent = '(Meta: Nombre de Anuncio)';
      else if (plat.includes('google')) hint.textContent = '(Google: Grupo de Anuncios)';
      else hint.textContent = '(Google: Grupo de Anuncios · Meta: Nombre de Anuncio)';
    }
  } else if (plat.includes('meta')) {
    raw = mAds;
    if (hint) hint.textContent = '(Meta: Nombre de Anuncio)';
  } else if (plat.includes('google')) {
    raw = gGroups;
    if (hint) hint.textContent = '(Google: Grupo de Anuncios)';
  } else {
    raw = Array.from(new Set([...gGroups, ...mAds])).sort((a, b) => a.localeCompare(b, 'es'));
    if (hint) hint.textContent = '(Google: Grupo de Anuncios · Meta: Nombre de Anuncio)';
  }

  const curAdId = document.getElementById('anuncioEditId')?.value || null;
  const curVal = (document.getElementById('anuncioEditNombre')?.value || '').trim();
  const q = (document.getElementById('anuncioSearchNombre')?.value || '').trim().toLowerCase();
  const { nombreMap } = getAnuncioUsedMap(curAdId);

  let items = raw.map(v => {
    const clean = String(v || '').trim();
    const low = clean.toLowerCase();
    const usage = summarizeAliasUsage(nombreMap, low);
    return { val: clean, selected: clean === curVal, usage };
  }).filter(it => it.val);

  let exactList = null;
  let matchList = null;
  const sortAdFn = (a, b) => (a.selected ? -1 : b.selected ? 1 : 0) || ((a.usage.inUse ? 1 : 0) - (b.usage.inUse ? 1 : 0));
  if (q) {
    const split = _cruceSplitExactAndMatch(
      items,
      q,
      it => `${it.val || ''} ${it.usage?.boundedText || ''}`,
      null
    );
    exactList = split.exact.sort((a, b) => (a._exactRank - b._exactRank) || sortAdFn(a, b));
    matchList = split.match;
    items = [...exactList, ...matchList];
  } else {
    items.sort(sortAdFn);
  }

  if (!items.length) {
    container.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:11.5px;">${q ? 'Sin coincidencias.' : 'No hay opciones para esta plataforma.'}</div>`;
    return;
  }

  const renderAdNombreItem = (it) => {
    const safeVal = escHtml(it.val).replace(/'/g, "\\'");
    if (it.selected) {
      return `<div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;background:var(--bg-card);border:1px solid var(--accent);margin-bottom:2px;">
        <span style="font-size:12px;font-weight:700;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(it.val)}</span>
        <span style="font-size:11px;color:var(--success);white-space:nowrap;">✓ Seleccionado</span>
      </div>`;
    }
    if (it.usage.inUse) {
      const badge = it.usage.locked ? `${HUB_ICONS.lock} ${escHtml(it.usage.owner)}` : `${HUB_ICONS.cal} ${escHtml(it.usage.boundedText)}`;
      return `<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:4px;background:var(--bg-card);margin-bottom:2px;">
        <span style="flex:1;font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.val)}">${escHtml(it.val)}</span>
        <span style="font-size:10px;color:${it.usage.locked ? 'var(--warning)' : 'var(--info,#38bdf8)'};max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.usage.boundedText)}">${escHtml(badge)}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openAnuncioSplitModal('nombre', '${safeVal}')" style="font-size:10.5px;padding:2px 7px;white-space:nowrap;border:1px solid var(--border);">📅 Por fechas</button>
      </div>`;
    }
    return `<div onclick="selectAnuncioNombre('${safeVal}')" style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;cursor:pointer;background:var(--bg-card);margin-bottom:2px;">
      <span style="font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(it.val)}</span>
      <span style="font-size:11px;color:var(--accent);white-space:nowrap;">Elegir</span>
    </div>`;
  };

  let bodyHtml = '';
  let remaining = 0;
  if (q && exactList && matchList) {
    const visibleExact = exactList.slice(0, limit);
    const visibleMatch = matchList.slice(0, Math.max(0, limit - visibleExact.length));
    remaining = Math.max(0, items.length - visibleExact.length - visibleMatch.length);
    if (visibleExact.length) bodyHtml += _cruceSectionHeaderHtml('🎯 Búsqueda exacta', exactList.length, true) + visibleExact.map(renderAdNombreItem).join('');
    if (visibleMatch.length) bodyHtml += _cruceSectionHeaderHtml('🔍 Coincidencias', matchList.length, false) + visibleMatch.map(renderAdNombreItem).join('');
  } else {
    const visible = items.slice(0, limit);
    remaining = items.length - visible.length;
    bodyHtml = visible.map(renderAdNombreItem).join('');
  }

  container.innerHTML = bodyHtml + (remaining > 0 ? `<div style="text-align:center;padding:6px 4px 2px;"><button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreAnuncioPicker('nombre')" style="font-size:11.5px;width:100%;border:1px dashed var(--border);">Cargar más (${remaining} restantes)</button></div>` : '');
};

window.renderAnuncioRcPicker = function(keepLimit = false) {
  const container = document.getElementById('anuncioListRc');
  if (!container) return;
  if (!keepLimit) window._anuncioPickerLimits.rc = 5;
  const limit = window._anuncioPickerLimits.rc || 5;

  const opts = window._campModalOpts || window._cruceOptionsCache || {};
  const mid = document.getElementById('anuncioEditMapeoId')?.value;
  const camp = mid ? (window._cruceCampaignsCache || []).find(c => Number(c.id) === Number(mid)) : null;
  const campQueues = camp && Array.isArray(camp.alias_ring_central) && camp.alias_ring_central.length ? camp.alias_ring_central : null;
  const queues = campQueues || opts.ringcentral_queues || [];
  const qMap = opts.ringcentral_queue_numbers || {};
  const curAdId = document.getElementById('anuncioEditId')?.value || null;
  const curCola = (document.getElementById('anuncioEditCola')?.value || '').trim();
  const q = (document.getElementById('anuncioSearchRc')?.value || '').trim().toLowerCase();
  const qDigits = normPhoneDigits(q);
  const { rcMap } = getAnuncioUsedMap(curAdId);

  let items = queues.map(cola => {
    const clean = String(cola || '').trim();
    const num = qMap[clean] || '';
    const numFmt = num ? formatPhoneHint(num) : '';
    const label = numFmt ? `${clean} (${numFmt})` : clean;
    const digits = normPhoneDigits(num);
    const usage = summarizeAliasUsage(rcMap, clean.toLowerCase());
    return { cola: clean, num, label, digits, selected: clean === curCola, usage };
  }).filter(it => it.cola);

  let exactList = null;
  let matchList = null;
  const sortRcFn = (a, b) => (a.selected ? -1 : b.selected ? 1 : 0) || ((a.usage.inUse ? 1 : 0) - (b.usage.inUse ? 1 : 0));
  if (q) {
    const split = _cruceSplitExactAndMatch(
      items,
      q,
      it => `${it.label || ''} ${it.usage?.boundedText || ''}`,
      it => it.digits || ''
    );
    exactList = split.exact.sort((a, b) => (a._exactRank - b._exactRank) || sortRcFn(a, b));
    matchList = split.match;
    items = [...exactList, ...matchList];
  } else {
    items.sort(sortRcFn);
  }

  if (!items.length) {
    container.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:11.5px;">${q ? 'Sin coincidencias.' : 'No hay colas disponibles.'}</div>`;
    return;
  }

  const renderRcItem = (it) => {
    const sCola = escHtml(it.cola).replace(/'/g, "\\'");
    const sNum = escHtml(it.num).replace(/'/g, "\\'");
    if (it.selected) {
      return `<div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;background:var(--bg-card);border:1px solid var(--accent);margin-bottom:2px;">
        <span style="font-size:12px;font-weight:700;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(it.label)}</span>
        <span style="font-size:11px;color:var(--success);white-space:nowrap;">✓ Seleccionado</span>
      </div>`;
    }
    if (it.usage.inUse) {
      const badge = it.usage.locked ? `${HUB_ICONS.lock} ${escHtml(it.usage.owner)}` : `${HUB_ICONS.cal} ${escHtml(it.usage.boundedText)}`;
      return `<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:4px;background:var(--bg-card);margin-bottom:2px;">
        <span style="flex:1;font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.label)}">${escHtml(it.label)}</span>
        <span style="font-size:10px;color:${it.usage.locked ? 'var(--warning)' : 'var(--info,#38bdf8)'};max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.usage.boundedText)}">${escHtml(badge)}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openAnuncioSplitModal('rc', '${sCola}', '${sNum}')" style="font-size:10.5px;padding:2px 7px;white-space:nowrap;border:1px solid var(--border);">📅 Por fechas</button>
      </div>`;
    }
    return `<div onclick="selectAnuncioRcPair('${sCola}', '${sNum}')" style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:4px;cursor:pointer;background:var(--bg-card);margin-bottom:2px;">
      <span style="font-size:12px;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.label)}">${escHtml(it.label)}</span>
      <span style="font-size:11px;color:var(--accent);white-space:nowrap;">Elegir</span>
    </div>`;
  };

  let bodyHtml = '';
  let remaining = 0;
  if (q && exactList && matchList) {
    const visibleExact = exactList.slice(0, limit);
    const visibleMatch = matchList.slice(0, Math.max(0, limit - visibleExact.length));
    remaining = Math.max(0, items.length - visibleExact.length - visibleMatch.length);
    if (visibleExact.length) bodyHtml += _cruceSectionHeaderHtml('🎯 Búsqueda exacta', exactList.length, true) + visibleExact.map(renderRcItem).join('');
    if (visibleMatch.length) bodyHtml += _cruceSectionHeaderHtml('🔍 Coincidencias', matchList.length, false) + visibleMatch.map(renderRcItem).join('');
  } else {
    const visible = items.slice(0, limit);
    remaining = items.length - visible.length;
    bodyHtml = visible.map(renderRcItem).join('');
  }

  container.innerHTML = bodyHtml + (remaining > 0 ? `<div style="text-align:center;padding:6px 4px 2px;"><button type="button" class="btn btn-ghost btn-sm" onclick="loadMoreAnuncioPicker('rc')" style="font-size:11.5px;width:100%;border:1px dashed var(--border);">Cargar más (${remaining} restantes)</button></div>` : '');
};

window.openAnuncioSplitModal = function(kind, value, extraNum = '') {
  const curAdId = document.getElementById('anuncioEditId')?.value || null;
  const { nombreMap, rcMap } = getAnuncioUsedMap(curAdId);
  const map = kind === 'nombre' ? nombreMap : rcMap;
  const usages = (map.get(String(value || '').trim().toLowerCase()) || []).map(u => ({ ...u }));

  window._splitVigenciaCtx = { mode: 'ad', kind, alias: value, extraNum, usages };
  const titleEl = document.getElementById('splitAliasTitle');
  if (titleEl) titleEl.textContent = `${kind === 'nombre' ? 'Anuncio / Grupo' : 'Cola RingCentral'}: "${value}"`;

  const prevList = document.getElementById('splitVigenciaPrevList');
  if (prevList) {
    prevList.innerHTML = usages.map((u, idx) => {
      const alreadyBounded = !!(u.desde || u.hasta);
      const dis = alreadyBounded ? 'disabled' : '';
      return `
      <div style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:8px; padding:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <div style="font-size:12px; font-weight:700; color:var(--text-primary);">${escHtml(u.owner)}</div>
          ${alreadyBounded
            ? `<div style="display:flex; align-items:center; gap:6px;"><span style="font-size:10.5px; color:var(--warning); font-weight:600;">🔒 Bloqueado (${escHtml(u.desde || 'Origen')} → ${escHtml(u.hasta || 'Actual')})</span><button type="button" class="btn btn-ghost btn-sm" onclick="unlockSplitPrevRow(${idx})" style="font-size:10px; padding:1px 6px;">✏️ Ajustar</button></div>`
            : `<span style="font-size:10.5px; color:var(--text-muted);">Define su fecha fin para liberar</span>`}
        </div>
        <div id="splitPrevPresets_${idx}" style="display:${alreadyBounded ? 'none' : 'flex'}; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'origen_fecha')" style="font-size:11px; padding:2px 8px;">Origen → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_fecha')" style="font-size:11px; padding:2px 8px;">Fecha → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_actual')" style="font-size:11px; padding:2px 8px;">Fecha → Actual</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
              <label style="font-size:11px; color:var(--text-muted);">Desde</label>
              <button type="button" id="splitPrevBtnOrigen_${idx}" ${dis} class="btn btn-ghost btn-sm" onclick="document.getElementById('splitPrevDesde_${idx}').value=''; validateSplitVigenciaLive(true);" style="font-size:10px; padding:1px 6px;">Origen</button>
            </div>
            <input type="date" id="splitPrevDesde_${idx}" ${dis} value="${escHtml(u.desde || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
              <label style="font-size:11px; color:var(--text-muted);">Hasta</label>
              <button type="button" id="splitPrevBtnActual_${idx}" ${dis} class="btn btn-ghost btn-sm" onclick="document.getElementById('splitPrevHasta_${idx}').value=''; validateSplitVigenciaLive(true);" style="font-size:10px; padding:1px 6px;">Actual</button>
            </div>
            <input type="date" id="splitPrevHasta_${idx}" ${dis} value="${escHtml(u.hasta || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
        </div>
      </div>`;
    }).join('');
  }
  const nDesde = document.getElementById('splitNewDesde');
  const nHasta = document.getElementById('splitNewHasta');
  if (nDesde) { nDesde.value = ''; nDesde.removeAttribute('min'); }
  if (nHasta) nHasta.value = '';
  validateSplitVigenciaLive(true);
  const modal = document.getElementById('modalAliasVigenciaSplit');
  if (modal) modal.style.display = 'flex';
};

function syncAnuncioParentLockState(camp) {
  const platEl = document.getElementById('anuncioEditPlataforma');
  const platLock = document.getElementById('anuncioPlatLockIcon');
  const rcLock = document.getElementById('anuncioRcLockIcon');
  const rcWrap = document.getElementById('anuncioRcPickerWrap');
  const clrRc = document.getElementById('btnClearAnuncioRc');
  const colaEl = document.getElementById('anuncioEditCola');
  const banner = document.getElementById('anuncioParentLockBanner');
  const choices = document.getElementById('anuncioParentEditChoices');

  const hasParentPlat = !!(camp && camp.plataforma);
  const parentRcList = camp && Array.isArray(camp.alias_ring_central) ? camp.alias_ring_central.filter(Boolean) : [];
  const hasParentRc = parentRcList.length === 1;
  const hasAnyParentRc = parentRcList.length > 0;

  if (platEl) platEl.disabled = hasParentPlat;
  if (platLock) platLock.style.display = hasParentPlat ? 'inline' : 'none';
  if (rcLock) rcLock.style.display = hasAnyParentRc ? 'inline' : 'none';
  if (rcWrap) rcWrap.style.display = hasParentRc ? 'none' : 'block';
  if (colaEl) colaEl.dataset.locked = hasAnyParentRc ? '1' : '';
  if (clrRc && hasAnyParentRc) clrRc.style.display = 'none';
  if (banner) banner.style.display = (hasParentPlat || hasAnyParentRc) ? 'block' : 'none';
  if (choices) choices.style.display = 'none';
}

window.toggleAnuncioParentEditPrompt = function() {
  const choices = document.getElementById('anuncioParentEditChoices');
  if (!choices) return;
  choices.style.display = choices.style.display === 'flex' ? 'none' : 'flex';
};

window.goToEditParentCampaignFromAnuncio = function() {
  const mid = Number(document.getElementById('anuncioEditMapeoId')?.value);
  if (!mid) return;
  closeAnuncioModal();
  switchCuentasSubTab('campanas');
  openEditCampaignModal(mid);
};

window.detachAndUnlockAnuncioFromParent = function() {
  document.getElementById('anuncioEditId').value = '';
  document.getElementById('modalAnuncioTitle').textContent = 'Nuevo Anuncio Independiente (OTRO(S))';
  const sel = document.getElementById('anuncioEditMapeoId');
  if (sel) sel.value = '';
  syncAnuncioParentLockState(null);
  selectAnuncioRcPair('', '');
  renderAnuncioNombrePicker();
  showToast('Anuncio desvinculado: ahora puedes configurarlo desde cero en OTRO(S)', 'info');
};

function populateAnuncioModalSelects(selectedMapeoId) {
  const sel = document.getElementById('anuncioEditMapeoId');
  if (sel) {
    const camps = (window._cruceCampaignsCache || []).slice().sort((a, b) =>
      `${a.cuenta} ${a.campana}`.localeCompare(`${b.cuenta} ${b.campana}`, 'es')
    );
    let html = '<option value="">OTRO(S) — Sin vincular</option>';
    camps.forEach(c => {
      html += `<option value="${c.id}" ${Number(c.id) === Number(selectedMapeoId) ? 'selected' : ''}>${escHtml(c.cuenta)} · ${escHtml(c.campana)}</option>`;
    });
    sel.innerHTML = html;
  }
  const opts = window._campModalOpts || {};
  const platEl = document.getElementById('anuncioEditPlataforma');
  if (platEl) {
    const curP = platEl.value;
    const plats = Array.from(new Set(['Google Ads', 'Meta Ads', 'Clic Send', ...(opts.plataformas || []), curP].filter(Boolean)));
    platEl.innerHTML = '<option value="">— Todas / Sin definir —</option>' + plats.map(p => `<option value="${escHtml(p)}" ${p === curP ? 'selected' : ''}>${escHtml(p)}</option>`).join('');
  }
}

function updateAnuncioImagenPreview(url) {
  const prev = document.getElementById('anuncioImagenPreview');
  const btn = document.getElementById('btnRemoveAnuncioImagen');
  const hidden = document.getElementById('anuncioEditImagenUrl');
  if (hidden) hidden.value = url || '';
  if (prev) prev.innerHTML = url ? `<img src="${escHtml(url)}" style="width:100%;height:100%;object-fit:cover;">` : '<span style="font-size:20px;color:var(--text-muted);">🖼️</span>';
  if (btn) btn.style.display = url ? 'inline-block' : 'none';
}

window.removeAnuncioImagen = function() {
  const f = document.getElementById('anuncioEditImagenFile');
  if (f) f.value = '';
  updateAnuncioImagenPreview('');
};

window.handleAnuncioImagenFile = async function(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const validExt = /\.(jpe?g|png|webp)$/i.test(file.name || '');
  if (!validTypes.includes(file.type) && !validExt) {
    showToast('Formato no permitido. Solo JPG, PNG o WebP.', 'warning');
    event.target.value = '';
    return;
  }
  try {
    const dataUrl = await compressImageToWebp(file, { maxWidth: 1080, maxHeight: 1080, quality: 0.82 });
    updateAnuncioImagenPreview(dataUrl);
    const cleanName = (file.name || '').replace(/\.[^.]+$/, '') || 'Imagen anuncio';
    apiCall('POST', '/api/etl/image-library', { nombre: cleanName, imagen_data: dataUrl }).catch(() => {});
  } catch (err) {
    showToast('Error comprimiendo imagen: ' + err.message, 'error');
  }
};

window.onAnuncioPlataformaChange = function() {
  const mid = document.getElementById('anuncioEditMapeoId')?.value || '';
  const plat = document.getElementById('anuncioEditPlataforma')?.value || '';
  loadAnuncioFilteredOptions(mid, plat);
};

window.onAnuncioCampanaChange = function() {
  const mid = document.getElementById('anuncioEditMapeoId')?.value;
  const camp = mid ? (window._cruceCampaignsCache || []).find(c => Number(c.id) === Number(mid)) : null;
  const platEl = document.getElementById('anuncioEditPlataforma');
  if (camp && camp.plataforma && platEl) platEl.value = camp.plataforma;
  syncAnuncioParentLockState(camp);

  if (camp) {
    const rcAlias = Array.isArray(camp.alias_ring_central) && camp.alias_ring_central[0] ? camp.alias_ring_central[0] : '';
    const qMap = ((window._campModalOpts || window._cruceOptionsCache || {}).ringcentral_queue_numbers) || {};
    if (rcAlias) selectAnuncioRcPair(rcAlias, qMap[rcAlias] || '');
    else selectAnuncioRcPair('', '');
    const swEl = document.getElementById('anuncioEditSitioWeb');
    if (swEl && !swEl.value && camp.sitio_web) swEl.value = camp.sitio_web;
  } else {
    renderAnuncioRcPicker();
  }
  loadAnuncioFilteredOptions(mid || '', platEl ? platEl.value : '');
};

window.openNewAnuncioModal = async function() {
  window._campModalOpts = await loadCruceOptions();
  window._anuncioDuplicateSourceNombre = null;
  const dupBan = document.getElementById('anuncioDuplicateBanner');
  if (dupBan) dupBan.style.display = 'none';
  document.getElementById('modalAnuncioTitle').textContent = 'Nuevo Anuncio';
  document.getElementById('anuncioEditId').value = '';
  document.getElementById('anuncioEditDescripcion').value = '';
  const swEl = document.getElementById('anuncioEditSitioWeb'); if (swEl) swEl.value = '';
  document.getElementById('anuncioEditDesde').value = '';
  document.getElementById('anuncioEditHasta').value = '';
  document.getElementById('anuncioSearchNombre').value = '';
  document.getElementById('anuncioSearchRc').value = '';
  removeAnuncioImagen();
  populateAnuncioModalSelects('');
  document.getElementById('anuncioEditPlataforma').value = '';
  syncAnuncioParentLockState(null);
  selectAnuncioNombre('');
  selectAnuncioRcPair('', '');
  const modal = document.getElementById('modalAnuncioEdit');
  if (modal) modal.style.display = 'flex';
  loadAnuncioFilteredOptions('', '');
};

window.openEditAnuncioModal = async function(idx) {
  const ad = (window._cruceAdsCache || [])[idx];
  if (!ad) return;
  window._campModalOpts = await loadCruceOptions();
  window._anuncioDuplicateSourceNombre = null;
  const dupBan = document.getElementById('anuncioDuplicateBanner');
  if (dupBan) dupBan.style.display = 'none';
  document.getElementById('modalAnuncioTitle').textContent = ad.id ? 'Editar Anuncio' : 'Vincular / Editar Anuncio';
  document.getElementById('anuncioEditId').value = ad.id || '';
  document.getElementById('anuncioEditDescripcion').value = ad.descripcion || '';
  const swEl = document.getElementById('anuncioEditSitioWeb'); if (swEl) swEl.value = ad.sitio_web || '';
  document.getElementById('anuncioEditDesde').value = ad.desde || '';
  document.getElementById('anuncioEditHasta').value = ad.hasta || '';
  document.getElementById('anuncioSearchNombre').value = '';
  document.getElementById('anuncioSearchRc').value = '';
  const fInp = document.getElementById('anuncioEditImagenFile'); if (fInp) fInp.value = '';
  updateAnuncioImagenPreview(ad.imagen_anuncio || '');
  populateAnuncioModalSelects(ad.mapeo_id || '');

  const camp = ad.mapeo_id ? (window._cruceCampaignsCache || []).find(c => Number(c.id) === Number(ad.mapeo_id)) : null;
  const platEl = document.getElementById('anuncioEditPlataforma');
  if (platEl) platEl.value = (camp && camp.plataforma) ? camp.plataforma : (ad.plataforma || '');
  syncAnuncioParentLockState(camp);

  selectAnuncioNombre(ad.nombre_anuncio || '');
  selectAnuncioRcPair(ad.nombre_cola || '', ad.numero_anuncio || '');
  const modal = document.getElementById('modalAnuncioEdit');
  if (modal) modal.style.display = 'flex';
  loadAnuncioFilteredOptions(ad.mapeo_id || '', platEl ? platEl.value : '');
};

window.duplicateAnuncio = async function(idx) {
  const ad = (window._cruceAdsCache || [])[idx];
  if (!ad) return;
  await openEditAnuncioModal(idx);
  document.getElementById('anuncioEditId').value = '';
  document.getElementById('modalAnuncioTitle').textContent = 'Duplicar Anuncio';
  window._anuncioDuplicateSourceNombre = ad.nombre_anuncio || '';
  selectAnuncioNombre('');
  const dupBan = document.getElementById('anuncioDuplicateBanner');
  if (dupBan) {
    dupBan.innerHTML = `📋 Duplicando anuncio${ad.nombre_anuncio ? ` (original: <strong>${escHtml(ad.nombre_anuncio)}</strong>)` : ''}. Selecciona un <strong>Anuncio / Grupo de Anuncios</strong> diferente para poder guardar.`;
    dupBan.style.display = 'block';
  }
};

window.closeAnuncioModal = function() {
  const modal = document.getElementById('modalAnuncioEdit');
  if (modal) modal.style.display = 'none';
};

window.saveAnuncioFromModal = async function() {
  const id = document.getElementById('anuncioEditId')?.value;
  const mapeo_id = document.getElementById('anuncioEditMapeoId')?.value || null;
  const plataforma = (document.getElementById('anuncioEditPlataforma')?.value || '').trim() || null;
  const nombre_anuncio = (document.getElementById('anuncioEditNombre')?.value || '').trim() || null;
  const nombre_cola = (document.getElementById('anuncioEditCola')?.value || '').trim() || null;
  const numero_anuncio = (document.getElementById('anuncioEditNumero')?.value || '').trim() || null;
  const descripcion = (document.getElementById('anuncioEditDescripcion')?.value || '').trim() || null;
  const sitio_web = (document.getElementById('anuncioEditSitioWeb')?.value || '').trim() || null;
  const imagen_anuncio = (document.getElementById('anuncioEditImagenUrl')?.value || '').trim() || null;
  const desde = (document.getElementById('anuncioEditDesde')?.value || '').trim() || null;
  const hasta = (document.getElementById('anuncioEditHasta')?.value || '').trim() || null;

  if (window._anuncioDuplicateSourceNombre !== null && window._anuncioDuplicateSourceNombre !== undefined) {
    if (!nombre_anuncio || nombre_anuncio.toLowerCase() === window._anuncioDuplicateSourceNombre.toLowerCase()) {
      showToast('Para guardar el duplicado debes elegir un Anuncio / Grupo de Anuncios diferente al original.', 'warning');
      document.getElementById('anuncioSearchNombre')?.focus();
      return;
    }
  }

  if (!nombre_anuncio && !nombre_cola && !numero_anuncio) {
    showToast('Debes seleccionar el Anuncio/Grupo o la Cola RingCentral', 'warning');
    return;
  }

  const btn = document.getElementById('btnSaveAnuncioModal');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  try {
    const payload = { mapeo_id: mapeo_id ? Number(mapeo_id) : null, plataforma, nombre_anuncio, sitio_web, nombre_cola, numero_anuncio, descripcion, imagen_anuncio, desde, hasta };
    if (id) {
      await apiCall('PUT', `/api/etl/ads/${id}`, payload);
      showToast('Anuncio actualizado', 'success');
    } else {
      await apiCall('POST', '/api/etl/ads', payload);
      showToast('Anuncio guardado', 'success');
    }
    window._anuncioDuplicateSourceNombre = null;
    closeAnuncioModal();
    await loadConfigCuentas();
  } catch (err) {
    showToast('Error al guardar anuncio: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

// ==================== BIBLIOTECA DE IMÁGENES ====================
window._imageLibraryCache = [];
window._imageLibraryFolders = ['General'];
window._imageLibraryActiveFolder = '__ALL__';

window.openImageLibraryModal = async function() {
  const modal = document.getElementById('modalImageLibrary');
  const grid = document.getElementById('imgLibGrid');
  const search = document.getElementById('imgLibSearch');
  if (search) search.value = '';
  window._imageLibraryActiveFolder = '__ALL__';
  if (grid) grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-muted);font-size:12.5px;">Cargando biblioteca…</div>';
  if (modal) modal.style.display = 'flex';
  try {
    const res = await apiCall('GET', '/api/etl/image-library');
    window._imageLibraryCache = (res && res.images) || [];
    window._imageLibraryFolders = (res && Array.isArray(res.folders) && res.folders.length) ? res.folders : ['General'];
    renderImageLibraryFolders();
    renderImageLibraryGrid();
  } catch (err) {
    if (grid) grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--danger);font-size:12px;">Error: ${escHtml(err.message)}</div>`;
  }
};

window.closeImageLibraryModal = function() {
  const modal = document.getElementById('modalImageLibrary');
  if (modal) modal.style.display = 'none';
};

window.renderImageLibraryFolders = function() {
  const bar = document.getElementById('imgLibFoldersBar');
  const sel = document.getElementById('imgLibUploadFolder');
  const folders = window._imageLibraryFolders || ['General'];
  const active = window._imageLibraryActiveFolder || '__ALL__';
  const countIn = (f) => f === '__ALL__'
    ? (window._imageLibraryCache || []).length
    : (window._imageLibraryCache || []).filter(i => (i.carpeta || 'General') === f).length;

  if (bar) {
    const allPill = `<button type="button" onclick="selectImageLibraryFolder('__ALL__')" style="font-size:11.5px;padding:4px 10px;border-radius:999px;border:1px solid ${active === '__ALL__' ? 'var(--accent)' : 'var(--border)'};background:${active === '__ALL__' ? 'var(--accent)' : 'var(--bg-secondary)'};color:${active === '__ALL__' ? '#fff' : 'var(--text-primary)'};cursor:pointer;">Todas (${countIn('__ALL__')})</button>`;
    const folderPills = folders.map(f => {
      const isOn = active === f;
      const delBtn = f !== 'General'
        ? `<span onclick="event.stopPropagation(); deleteImageLibraryFolder('${escHtml(f).replace(/'/g, "\\'")}')" title="Eliminar carpeta" style="margin-left:5px;opacity:.75;font-weight:700;">×</span>`
        : '';
      return `<button type="button" onclick="selectImageLibraryFolder('${escHtml(f).replace(/'/g, "\\'")}')" style="font-size:11.5px;padding:4px 10px;border-radius:999px;border:1px solid ${isOn ? 'var(--accent)' : 'var(--border)'};background:${isOn ? 'var(--accent)' : 'var(--bg-secondary)'};color:${isOn ? '#fff' : 'var(--text-primary)'};cursor:pointer;display:inline-flex;align-items:center;">📁 ${escHtml(f)} (${countIn(f)})${delBtn}</button>`;
    }).join('');
    bar.innerHTML = allPill + folderPills;
  }

  if (sel) {
    const prev = sel.value;
    sel.innerHTML = folders.map(f => `<option value="${escHtml(f)}">${escHtml(f)}</option>`).join('');
    if (active !== '__ALL__' && folders.includes(active)) sel.value = active;
    else if (prev && folders.includes(prev)) sel.value = prev;
    else sel.value = 'General';
  }
};

window.selectImageLibraryFolder = function(folder) {
  window._imageLibraryActiveFolder = folder || '__ALL__';
  renderImageLibraryFolders();
  renderImageLibraryGrid();
};

window.createImageLibraryFolder = async function() {
  const inp = document.getElementById('imgLibNewFolderName');
  const nombre = (inp?.value || '').trim();
  if (!nombre) { showToast('Escribe un nombre para la carpeta', 'warning'); return; }
  try {
    const res = await apiCall('POST', '/api/etl/image-library/folders', { nombre });
    if (res && res.folders) window._imageLibraryFolders = res.folders;
    if (inp) inp.value = '';
    window._imageLibraryActiveFolder = nombre;
    renderImageLibraryFolders();
    renderImageLibraryGrid();
    showToast(`Carpeta "${nombre}" lista`, 'success');
  } catch (err) {
    showToast('Error creando carpeta: ' + err.message, 'error');
  }
};

window.deleteImageLibraryFolder = async function(nombre) {
  if (!confirm(`¿Eliminar la carpeta "${nombre}"? Sus imágenes se moverán a General.`)) return;
  try {
    await apiCall('DELETE', `/api/etl/image-library/folders/${encodeURIComponent(nombre)}`);
    window._imageLibraryFolders = (window._imageLibraryFolders || []).filter(f => f !== nombre);
    (window._imageLibraryCache || []).forEach(i => { if ((i.carpeta || 'General') === nombre) i.carpeta = 'General'; });
    if (window._imageLibraryActiveFolder === nombre) window._imageLibraryActiveFolder = '__ALL__';
    renderImageLibraryFolders();
    renderImageLibraryGrid();
    showToast(`Carpeta "${nombre}" eliminada`, 'success');
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

window.moveImageToFolder = async function(id, carpeta) {
  try {
    await apiCall('PUT', `/api/etl/image-library/${id}/folder`, { carpeta });
    const item = (window._imageLibraryCache || []).find(i => i.id === id);
    if (item) item.carpeta = carpeta;
    renderImageLibraryFolders();
    renderImageLibraryGrid();
    showToast(`Movida a "${carpeta}"`, 'success');
  } catch (err) {
    showToast('Error moviendo imagen: ' + err.message, 'error');
  }
};

window.renderImageLibraryGrid = function() {
  const grid = document.getElementById('imgLibGrid');
  if (!grid) return;
  const q = (document.getElementById('imgLibSearch')?.value || '').trim().toLowerCase();
  const activeFolder = window._imageLibraryActiveFolder || '__ALL__';
  const list = (window._imageLibraryCache || []).filter(img => {
    const matchesQ = !q || (img.nombre || '').toLowerCase().includes(q);
    const matchesF = activeFolder === '__ALL__' || (img.carpeta || 'General') === activeFolder;
    return matchesQ && matchesF;
  });
  if (!list.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-muted);font-size:12.5px;">${q ? 'No hay imágenes que coincidan con «' + escHtml(q) + '».' : 'No hay imágenes en esta carpeta.'}</div>`;
    return;
  }
  const folders = window._imageLibraryFolders || ['General'];
  grid.innerHTML = list.map((img) => {
    const origIdx = window._imageLibraryCache.indexOf(img);
    const curF = img.carpeta || 'General';
    const folderOpts = folders.map(f => `<option value="${escHtml(f)}" ${f === curF ? 'selected' : ''}>${escHtml(f)}</option>`).join('');
    return `
    <div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--bg-secondary);display:flex;flex-direction:column;">
      <div onclick="selectImageFromLibrary(${origIdx})" style="height:105px;background:var(--bg-card);display:flex;align-items:center;justify-content:center;cursor:pointer;overflow:hidden;" title="Clic para usar esta imagen">
        <img src="${escHtml(img.imagen_data)}" alt="${escHtml(img.nombre)}" style="width:100%;height:100%;object-fit:cover;">
      </div>
      <div style="padding:6px 8px 4px;display:flex;align-items:center;justify-content:space-between;gap:4px;">
        <span onclick="selectImageFromLibrary(${origIdx})" style="font-size:11.5px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;flex:1;" title="${escHtml(img.nombre)}">${escHtml(img.nombre)}</span>
        <button type="button" onclick="deleteImageFromLibrary(${img.id})" title="Eliminar de biblioteca" style="border:0;background:transparent;color:var(--danger);cursor:pointer;font-size:12px;padding:0 3px;">✕</button>
      </div>
      <div style="padding:0 8px 6px;">
        <select onchange="moveImageToFolder(${img.id}, this.value)" title="Carpeta" style="width:100%;font-size:10.5px;padding:2px 4px;border-radius:4px;border:1px solid var(--border);background:var(--bg-card);color:var(--text-muted);">${folderOpts}</select>
      </div>
    </div>`;
  }).join('');
};

window.selectImageFromLibrary = function(idx) {
  const img = (window._imageLibraryCache || [])[idx];
  if (!img) return;
  updateAnuncioImagenPreview(img.imagen_data);
  closeImageLibraryModal();
  showToast(`Imagen "${img.nombre}" seleccionada`, 'success');
};

window.uploadToImageLibrary = async function(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const validExt = /\.(jpe?g|png|webp)$/i.test(file.name || '');
  if (!validTypes.includes(file.type) && !validExt) {
    showToast('Formato no permitido. Solo JPG, PNG o WebP.', 'warning');
    event.target.value = '';
    return;
  }
  const customName = (document.getElementById('imgLibNewName')?.value || '').trim();
  const nombre = customName || (file.name || '').replace(/\.[^.]+$/, '') || 'Imagen';
  const carpeta = document.getElementById('imgLibUploadFolder')?.value || 'General';
  try {
    const webpData = await compressImageToWebp(file, { maxWidth: 1080, maxHeight: 1080, quality: 0.82 });
    const res = await apiCall('POST', '/api/etl/image-library', { nombre, carpeta, imagen_data: webpData });
    if (res && res.image) {
      if (!res.reused) window._imageLibraryCache.unshift(res.image);
      document.getElementById('imgLibNewName').value = '';
      event.target.value = '';
      renderImageLibraryFolders();
      renderImageLibraryGrid();
      showToast('Imagen WebP agregada a la biblioteca', 'success');
    }
  } catch (err) {
    showToast('Error subiendo imagen: ' + err.message, 'error');
  }
};

window.deleteImageFromLibrary = async function(id) {
  if (!confirm('¿Eliminar esta imagen de la biblioteca?')) return;
  try {
    await apiCall('DELETE', `/api/etl/image-library/${id}`);
    window._imageLibraryCache = (window._imageLibraryCache || []).filter(i => i.id !== id);
    renderImageLibraryFolders();
    renderImageLibraryGrid();
    showToast('Imagen eliminada de la biblioteca', 'success');
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// ==================== BIBLIOTECA DE MEDIOS (GESTIÓN CRM) ====================
window._mediaLibraryItems = [];
window._mediaLibraryFilter = 'all';
window._mediaLibrarySelected = new Set();

function _formatMediaBytes(bytes) {
  const b = Number(bytes || 0);
  if (b >= 1048576) return (b / 1048576).toFixed(2) + ' MB';
  if (b >= 1024) return Math.round(b / 1024) + ' KB';
  return b + ' B';
}

window.loadMediaLibrary = async function() {
  const grid = document.getElementById('mediaLibGrid');
  const stats = document.getElementById('mediaLibStats');
  if (grid) grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--text-muted);font-size:13px;">Cargando archivos multimedia…</div>';
  try {
    const res = await apiCall('GET', '/api/etl/media-library');
    window._mediaLibraryItems = (res && res.items) || [];
    window._mediaLibrarySelected.clear();
    if (stats) {
      const total = window._mediaLibraryItems.length;
      const totalBytes = window._mediaLibraryItems.reduce((s, it) => s + (it.size_bytes || 0), 0);
      const dupes = window._mediaLibraryItems.filter(it => it.is_duplicate).length;
      const unused = window._mediaLibraryItems.filter(it => !it.in_use_by || !it.in_use_by.length).length;
      stats.textContent = `${total} archivos · ${_formatMediaBytes(totalBytes)} total · ${dupes} en grupos duplicados · ${unused} sin uso`;
    }
    renderMediaLibrary();
  } catch (err) {
    if (grid) grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--danger);font-size:13px;">Error cargando biblioteca: ${escHtml(err.message)}</div>`;
  }
};

window.setMediaFilter = function(cat) {
  window._mediaLibraryFilter = cat || 'all';
  document.querySelectorAll('#mediaLibTabs button[data-mcat]').forEach(btn => {
    const active = btn.getAttribute('data-mcat') === window._mediaLibraryFilter;
    btn.className = active ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm';
  });
  renderMediaLibrary();
};

function _updateMediaBulkBtn() {
  const btn = document.getElementById('btnDeleteSelectedMedia');
  if (!btn) return;
  const n = window._mediaLibrarySelected.size;
  btn.disabled = n === 0;
  btn.textContent = `Eliminar seleccionadas (${n})`;
}

window.toggleMediaSelect = function(key, checked) {
  if (checked) window._mediaLibrarySelected.add(key);
  else window._mediaLibrarySelected.delete(key);
  _updateMediaBulkBtn();
};

window.selectDuplicateMedia = function() {
  // Selecciona copias sobrantes de cada hash duplicado (conservando primero la que está en uso)
  const byHash = new Map();
  (window._mediaLibraryItems || []).forEach(it => {
    if (!it.is_duplicate) return;
    if (!byHash.has(it.hash)) byHash.set(it.hash, []);
    byHash.get(it.hash).push(it);
  });
  window._mediaLibrarySelected.clear();
  byHash.forEach(group => {
    group.sort((a, b) => (b.in_use_by?.length || 0) - (a.in_use_by?.length || 0));
    group.slice(1).forEach(it => window._mediaLibrarySelected.add(it.key));
  });
  setMediaFilter('duplicates');
  showToast(`${window._mediaLibrarySelected.size} duplicadas sobrantes seleccionadas`, 'info');
};

window.selectUnusedMedia = function() {
  window._mediaLibrarySelected.clear();
  (window._mediaLibraryItems || []).forEach(it => {
    if (!it.in_use_by || !it.in_use_by.length) window._mediaLibrarySelected.add(it.key);
  });
  setMediaFilter('unused');
  showToast(`${window._mediaLibrarySelected.size} imágenes sin uso seleccionadas`, 'info');
};

window.renderMediaLibrary = function() {
  const grid = document.getElementById('mediaLibGrid');
  if (!grid) return;
  const f = window._mediaLibraryFilter || 'all';
  const q = (document.getElementById('mediaLibSearch')?.value || '').trim().toLowerCase();
  const list = (window._mediaLibraryItems || []).filter(it => {
    if (f === 'avatars' && it.category !== 'avatars') return false;
    if (f === 'logos' && it.category !== 'logos') return false;
    if (f === 'anuncios' && it.category !== 'anuncios') return false;
    if (f === 'duplicates' && !it.is_duplicate) return false;
    if (f === 'unused' && it.in_use_by && it.in_use_by.length > 0) return false;
    if (q) {
      const hay = `${it.name || ''} ${(it.in_use_by || []).join(' ')} ${it.carpeta || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  _updateMediaBulkBtn();
  if (!list.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:36px;color:var(--text-muted);font-size:13px;">No hay archivos en esta vista.</div>`;
    return;
  }

  const catLabel = { avatars: 'Usuario', logos: 'Logo', anuncios: 'Anuncio' };
  grid.innerHTML = list.map(it => {
    const safeKey = escHtml(it.key).replace(/'/g, "\\'");
    const checked = window._mediaLibrarySelected.has(it.key) ? 'checked' : '';
    const inUse = it.in_use_by && it.in_use_by.length;
    const useTxt = inUse ? it.in_use_by.slice(0, 2).join(', ') + (it.in_use_by.length > 2 ? ` (+${it.in_use_by.length - 2})` : '') : 'Sin uso';
    return `
    <div style="border:1px solid ${it.is_duplicate ? 'var(--warning, #d97706)' : 'var(--border)'}; border-radius:10px; overflow:hidden; background:var(--bg-secondary); display:flex; flex-direction:column;">
      <div style="position:relative; height:128px; background:var(--bg-card); display:flex; align-items:center; justify-content:center; overflow:hidden;">
        <img src="${escHtml(it.url)}" alt="${escHtml(it.name)}" style="width:100%; height:100%; object-fit:cover;" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
        <div style="display:none; align-items:center; justify-content:center; width:100%; height:100%; color:var(--text-muted); font-size:12px;">Sin vista previa</div>
        <label style="position:absolute; top:8px; left:8px; background:rgba(15,23,42,0.72); border-radius:6px; padding:3px 5px; display:flex; align-items:center; cursor:pointer;">
          <input type="checkbox" ${checked} onchange="toggleMediaSelect('${safeKey}', this.checked)" style="margin:0;">
        </label>
        <span style="position:absolute; top:8px; right:8px; font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; background:rgba(15,23,42,0.78); color:#fff;">${catLabel[it.category] || it.category}</span>
        ${it.is_duplicate ? `<span style="position:absolute; bottom:6px; left:8px; font-size:10px; font-weight:700; padding:2px 6px; border-radius:999px; background:#d97706; color:#fff;">Duplicada ×${it.duplicate_count}</span>` : ''}
      </div>
      <div style="padding:8px 10px; display:flex; flex-direction:column; gap:4px; flex:1;">
        <div style="font-size:12px; font-weight:600; color:var(--text-primary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escHtml(it.name)}">${escHtml(it.name)}</div>
        <div style="font-size:11px; color:${inUse ? 'var(--success, #16a34a)' : 'var(--text-muted)'}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escHtml(useTxt)}">${inUse ? '✓ ' + escHtml(useTxt) : '🧹 Sin uso'}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:auto; padding-top:4px; border-top:1px solid var(--border);">
          <span style="font-size:10.5px; color:var(--text-muted);">${_formatMediaBytes(it.size_bytes)}</span>
          <button type="button" class="btn btn-ghost btn-sm" onclick="deleteSingleMediaItem('${safeKey}')" style="color:var(--danger); font-size:11px; padding:2px 6px;">Eliminar</button>
        </div>
      </div>
    </div>`;
  }).join('');
};

window.deleteSingleMediaItem = async function(key) {
  const it = (window._mediaLibraryItems || []).find(x => x.key === key);
  if (!it) return;
  const warn = (it.in_use_by && it.in_use_by.length)
    ? `\n\n⚠️ Está en uso por: ${it.in_use_by.join(', ')}. Al eliminarla se limpiará esa referencia.`
    : '';
  if (!confirm(`¿Eliminar "${it.name}"?${warn}`)) return;
  try {
    await apiCall('DELETE', '/api/etl/media-library', { items: [{ category: it.category, key: it.key, db_id: it.db_id }] });
    showToast('Archivo eliminado', 'success');
    await loadMediaLibrary();
    if (typeof loadGlobalUserPhotos === 'function') loadGlobalUserPhotos();
  } catch (err) {
    showToast('Error eliminando archivo: ' + err.message, 'error');
  }
};

window.deleteSelectedMedia = async function() {
  const keys = Array.from(window._mediaLibrarySelected);
  if (!keys.length) return;
  const items = (window._mediaLibraryItems || []).filter(x => keys.includes(x.key));
  const inUseCount = items.filter(x => x.in_use_by && x.in_use_by.length).length;
  const warn = inUseCount ? `\n\n⚠️ ${inUseCount} archivo(s) están en uso y también se limpiará su referencia.` : '';
  if (!confirm(`¿Eliminar ${items.length} archivo(s) seleccionados?${warn}`)) return;
  try {
    await apiCall('DELETE', '/api/etl/media-library', {
      items: items.map(it => ({ category: it.category, key: it.key, db_id: it.db_id }))
    });
    showToast(`${items.length} archivo(s) eliminados`, 'success');
    await loadMediaLibrary();
    if (typeof loadGlobalUserPhotos === 'function') loadGlobalUserPhotos();
  } catch (err) {
    showToast('Error en eliminación masiva: ' + err.message, 'error');
  }
};

window.deleteAnuncio = async function(id) {
  if (!confirm('¿Eliminar este anuncio?')) return;
  try {
    await apiCall('DELETE', `/api/etl/ads/${id}`);
    showToast('Anuncio eliminado', 'success');
    await loadConfigCuentas();
  } catch (err) {
    showToast('Error eliminando anuncio: ' + err.message, 'error');
  }
};

window.openLeadAdDetails = async function(campaign, cuenta, fecha) {
  const modal = document.getElementById('modalLeadAdDetails');
  const body = document.getElementById('leadAdDetailsBody');
  const title = document.getElementById('leadAdDetailsTitle');
  if (!modal || !body) return;
  if (title) title.textContent = campaign ? `Anuncio · ${campaign}` : 'Detalles del Anuncio';
  body.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-muted);font-size:13px;">Cargando detalles…</div>';
  modal.style.display = 'flex';
  try {
    const qs = new URLSearchParams({ campaign: campaign || '', cuenta: cuenta || '', fecha: fecha || '' });
    const res = await apiCall('GET', `/api/etl/ads/by-lead?${qs.toString()}`);
    const ad = res && res.ad;
    if (!ad) {
      body.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No hay imagen ni descripción registrada para este anuncio.</div>';
      return;
    }
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:12px;color:var(--text-muted);">
          <strong>${escHtml(ad.cuenta || '')}</strong> · ${escHtml(ad.campana || '')}
          ${ad.numero_anuncio ? ` · <span class="badge-numero">${escHtml(ad.numero_anuncio)}</span>` : ''}
        </div>
        ${ad.imagen_anuncio ? `<div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--bg-secondary);text-align:center;"><img src="${escHtml(ad.imagen_anuncio)}" alt="Anuncio" style="max-width:100%;max-height:360px;object-fit:contain;display:block;margin:0 auto;"></div>` : ''}
        ${ad.descripcion ? `<div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:13px;color:var(--text-primary);white-space:pre-wrap;">${escHtml(ad.descripcion)}</div>` : ''}
      </div>`;
  } catch (err) {
    body.innerHTML = `<div style="text-align:center;padding:20px;color:var(--danger);font-size:12px;">Error al cargar detalles: ${escHtml(err.message)}</div>`;
  }
};

window.closeLeadAdDetailsModal = function() {
  const modal = document.getElementById('modalLeadAdDetails');
  if (modal) modal.style.display = 'none';
};

function addDaysIso(isoDate, days) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

window.unlockSplitPrevRow = function(idx) {
  const dEl = document.getElementById(`splitPrevDesde_${idx}`);
  const hEl = document.getElementById(`splitPrevHasta_${idx}`);
  const bO = document.getElementById(`splitPrevBtnOrigen_${idx}`);
  const bA = document.getElementById(`splitPrevBtnActual_${idx}`);
  const presets = document.getElementById(`splitPrevPresets_${idx}`);
  [dEl, hEl, bO, bA].forEach(el => { if (el) el.disabled = false; });
  if (presets) presets.style.display = 'flex';
};

window.applySplitNextDay = function() {
  const btn = document.getElementById('btnSplitQuickNextDay');
  const nextDay = btn && btn.dataset.nextDay;
  if (!nextDay) return;
  const nDesde = document.getElementById('splitNewDesde');
  const nHasta = document.getElementById('splitNewHasta');
  if (nDesde) nDesde.value = nextDay;
  if (nHasta) nHasta.value = '';
  validateSplitVigenciaLive();
};

window.openAliasVigenciaSplitModal = function(fuente, alias) {
  const key = (fuente === 'google_ads' || fuente === 'google') ? 'google' : fuente;
  const curCampId = document.getElementById('campaignEditId')?.value || null;
  const usedMap = getCampaignUsedMap(curCampId)[key] || new Map();
  const usages = (usedMap.get(String(alias || '').trim().toLowerCase()) || []).map(u => ({ ...u }));

  window._splitVigenciaCtx = { fuente: key, alias, usages };

  const titleEl = document.getElementById('splitAliasTitle');
  if (titleEl) titleEl.textContent = `Alias: "${alias}" (${key.toUpperCase()})`;

  const prevList = document.getElementById('splitVigenciaPrevList');
  if (prevList) {
    prevList.innerHTML = usages.map((u, idx) => {
      const alreadyBounded = !!(u.desde || u.hasta);
      const dis = alreadyBounded ? 'disabled' : '';
      return `
      <div style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:8px; padding:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <div style="font-size:12px; font-weight:700; color:var(--text-primary);">${escHtml(u.owner)}</div>
          ${alreadyBounded
            ? `<div style="display:flex; align-items:center; gap:6px;"><span style="font-size:10.5px; color:var(--warning); font-weight:600; display:inline-flex; align-items:center; gap:4px;">${HUB_ICONS.lock} Bloqueado (${escHtml(u.desde || 'Origen')} → ${escHtml(u.hasta || 'Actual')})</span><button type="button" class="btn btn-ghost btn-sm" onclick="unlockSplitPrevRow(${idx})" style="font-size:10px; padding:1px 6px; display:inline-flex; align-items:center; gap:3px;">${HUB_ICONS.edit} Ajustar</button></div>`
            : `<span style="font-size:10.5px; color:var(--text-muted);">Define su fecha fin para liberar el alias</span>`}
        </div>
        <div id="splitPrevPresets_${idx}" style="display:${alreadyBounded ? 'none' : 'flex'}; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'origen_fecha')" style="font-size:11px; padding:2px 8px;">Origen → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_fecha')" style="font-size:11px; padding:2px 8px;">Fecha → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_actual')" style="font-size:11px; padding:2px 8px;">Fecha → Actual</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
              <label style="font-size:11px; color:var(--text-muted);">Desde</label>
              <button type="button" id="splitPrevBtnOrigen_${idx}" ${dis} class="btn btn-ghost btn-sm" onclick="document.getElementById('splitPrevDesde_${idx}').value=''; validateSplitVigenciaLive(true);" style="font-size:10px; padding:1px 6px;">Origen</button>
            </div>
            <input type="date" id="splitPrevDesde_${idx}" ${dis} value="${escHtml(u.desde || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
              <label style="font-size:11px; color:var(--text-muted);">Hasta</label>
              <button type="button" id="splitPrevBtnActual_${idx}" ${dis} class="btn btn-ghost btn-sm" onclick="document.getElementById('splitPrevHasta_${idx}').value=''; validateSplitVigenciaLive(true);" style="font-size:10px; padding:1px 6px;">Actual</button>
            </div>
            <input type="date" id="splitPrevHasta_${idx}" ${dis} value="${escHtml(u.hasta || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
        </div>
      </div>`;
    }).join('');
  }

  const nDesde = document.getElementById('splitNewDesde');
  const nHasta = document.getElementById('splitNewHasta');
  if (nDesde) { nDesde.value = ''; nDesde.removeAttribute('min'); }
  if (nHasta) nHasta.value = '';
  validateSplitVigenciaLive(true);

  const modal = document.getElementById('modalAliasVigenciaSplit');
  if (modal) modal.style.display = 'flex';
};

window.closeAliasVigenciaSplitModal = function() {
  const modal = document.getElementById('modalAliasVigenciaSplit');
  if (modal) modal.style.display = 'none';
  window._splitVigenciaCtx = null;
};

window.setSplitPrevPreset = function(idx, preset) {
  const dEl = document.getElementById(`splitPrevDesde_${idx}`);
  const hEl = document.getElementById(`splitPrevHasta_${idx}`);
  if (!dEl || !hEl) return;
  if (preset === 'origen_fecha') { dEl.value = ''; hEl.focus(); }
  else if (preset === 'fecha_actual') { hEl.value = ''; dEl.focus(); }
  else { dEl.focus(); }
  validateSplitVigenciaLive();
};

window.setSplitNewPreset = function(preset) {
  const dEl = document.getElementById('splitNewDesde');
  const hEl = document.getElementById('splitNewHasta');
  if (!dEl || !hEl) return;
  if (preset === 'fecha_actual') { hEl.value = ''; dEl.focus(); }
  else if (preset === 'origen_fecha') { dEl.value = ''; hEl.focus(); }
  else { dEl.focus(); }
  validateSplitVigenciaLive();
};

window.validateSplitVigenciaLive = function(autoFillNext = false) {
  const ctx = window._splitVigenciaCtx;
  const errEl = document.getElementById('splitVigenciaError');
  const btn = document.getElementById('btnConfirmSplitVigencia');
  if (!ctx || !errEl || !btn) return true;

  const nDesdeEl = document.getElementById('splitNewDesde');
  const nHastaEl = document.getElementById('splitNewHasta');
  const quickNextBtn = document.getElementById('btnSplitQuickNextDay');
  const blockedEl = document.getElementById('splitBlockedSummary');

  let maxBoundedHasta = '';
  let hasOpenFromOrigin = false;
  const blockedLabels = [];
  const intervals = [];

  for (let i = 0; i < ctx.usages.length; i++) {
    const u = ctx.usages[i];
    const pD = (document.getElementById(`splitPrevDesde_${i}`)?.value || '').trim() || null;
    const pH = (document.getElementById(`splitPrevHasta_${i}`)?.value || '').trim() || null;
    if (pD || pH) {
      blockedLabels.push(`${u.owner}: ${pD || 'Origen'} → ${pH || 'Actual'}`);
    }
    if (pH && (!maxBoundedHasta || pH > maxBoundedHasta)) {
      maxBoundedHasta = pH;
      hasOpenFromOrigin = !pD;
    }
    if (!pD && !pH) {
      if (quickNextBtn) quickNextBtn.style.display = 'none';
      if (blockedEl) blockedEl.style.display = 'none';
      errEl.textContent = `Debes definir al menos Fecha Inicio o Fecha Fin para "${u.owner}" (no puede quedar Origen → Actual).`;
      errEl.style.display = 'block';
      btn.disabled = true;
      return false;
    }
    if (pD && pH && pD > pH) {
      errEl.textContent = `En "${u.owner}", Desde (${pD}) no puede ser mayor que Hasta (${pH}).`;
      errEl.style.display = 'block';
      btn.disabled = true;
      return false;
    }
    intervals.push({ label: u.owner, d: pD || '1900-01-01', h: pH || '2999-12-31' });
  }

  const nextDay = maxBoundedHasta ? addDaysIso(maxBoundedHasta, 1) : '';
  if (quickNextBtn) {
    if (nextDay) {
      quickNextBtn.dataset.nextDay = nextDay;
      quickNextBtn.innerHTML = `${HUB_ICONS.bolt} Desde día siguiente (${nextDay})`;
      quickNextBtn.style.display = 'inline-flex';
    } else {
      quickNextBtn.style.display = 'none';
    }
  }
  if (blockedEl) {
    if (blockedLabels.length) {
      blockedEl.textContent = `Fechas bloqueadas: ${blockedLabels.join(' · ')}`;
      blockedEl.style.display = 'block';
    } else {
      blockedEl.style.display = 'none';
    }
  }
  if (nDesdeEl) {
    if (hasOpenFromOrigin && nextDay) nDesdeEl.setAttribute('min', nextDay);
    else nDesdeEl.removeAttribute('min');
    if (autoFillNext && nextDay && !nDesdeEl.value) {
      nDesdeEl.value = nextDay;
    }
  }

  const nDesde = (nDesdeEl?.value || '').trim() || null;
  const nHasta = (nHastaEl?.value || '').trim() || null;

  if (!nDesde && !nHasta) {
    errEl.textContent = 'Debes indicar el rango de fechas obligatorio para esta nueva campaña (Fecha → Actual, Fecha → Fecha u Origen → Fecha).';
    errEl.style.display = 'block';
    btn.disabled = true;
    return false;
  }
  if (nDesde && nHasta && nDesde > nHasta) {
    errEl.textContent = `En la nueva campaña, Desde (${nDesde}) no puede ser mayor que Hasta (${nHasta}).`;
    errEl.style.display = 'block';
    btn.disabled = true;
    return false;
  }
  intervals.push({ label: 'Esta campaña', d: nDesde || '1900-01-01', h: nHasta || '2999-12-31' });

  for (let i = 0; i < intervals.length; i++) {
    for (let j = i + 1; j < intervals.length; j++) {
      if (intervals[i].d <= intervals[j].h && intervals[j].d <= intervals[i].h) {
        errEl.textContent = `Las fechas de "${intervals[i].label}" y "${intervals[j].label}" se traslapan. Ajusta los rangos para evitar duplicación.`;
        errEl.style.display = 'block';
        btn.disabled = true;
        return false;
      }
    }
  }

  errEl.style.display = 'none';
  btn.disabled = false;
  return true;
};

window.openAdvisorAliasVigenciaSplitModal = function(userId, fuente, alias, usages) {
  window._splitVigenciaCtx = { mode: 'advisor_alias', userId, fuente, alias, usages };
  const titleEl = document.getElementById('splitAliasTitle');
  if (titleEl) titleEl.textContent = `Alias de Asesor: "${alias}" (${fuente.toUpperCase()})`;
  const prevList = document.getElementById('splitVigenciaPrevList');
  if (prevList) {
    prevList.innerHTML = usages.map((u, idx) => {
      const alreadyBounded = !!(u.desde || u.hasta);
      const dis = alreadyBounded ? 'disabled' : '';
      return `
      <div style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:8px; padding:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <div style="font-size:12px; font-weight:700; color:var(--text-primary);">${escHtml(u.owner)}</div>
          ${alreadyBounded
            ? `<div style="display:flex; align-items:center; gap:6px;"><span style="font-size:10.5px; color:var(--warning); font-weight:600; display:inline-flex; align-items:center; gap:4px;">${HUB_ICONS.lock} Bloqueado (${escHtml(u.desde || 'Origen')} → ${escHtml(u.hasta || 'Actual')})</span><button type="button" class="btn btn-ghost btn-sm" onclick="unlockSplitPrevRow(${idx})" style="font-size:10px; padding:1px 6px; display:inline-flex; align-items:center; gap:3px;">${HUB_ICONS.edit} Ajustar</button></div>`
            : `<span style="font-size:10.5px; color:var(--text-muted);">Define su fecha fin para liberar el alias</span>`}
        </div>
        <div id="splitPrevPresets_${idx}" style="display:${alreadyBounded ? 'none' : 'flex'}; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'origen_fecha')" style="font-size:11px; padding:2px 8px;">Origen → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_fecha')" style="font-size:11px; padding:2px 8px;">Fecha → Fecha</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="setSplitPrevPreset(${idx}, 'fecha_actual')" style="font-size:11px; padding:2px 8px;">Fecha → Actual</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Desde</label>
            <input type="date" id="splitPrevDesde_${idx}" ${dis} value="${escHtml(u.desde || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Hasta</label>
            <input type="date" id="splitPrevHasta_${idx}" ${dis} value="${escHtml(u.hasta || '')}" class="form-control" style="font-size:12px; padding:5px 8px;" onchange="validateSplitVigenciaLive(true)">
          </div>
        </div>
      </div>`;
    }).join('');
  }
  const nDesde = document.getElementById('splitNewDesde');
  const nHasta = document.getElementById('splitNewHasta');
  if (nDesde) { nDesde.value = ''; nDesde.removeAttribute('min'); }
  if (nHasta) nHasta.value = '';
  validateSplitVigenciaLive(true);
  const modal = document.getElementById('modalAliasVigenciaSplit');
  if (modal) modal.style.display = 'flex';
};

window.confirmAliasVigenciaSplit = async function() {
  const ctx = window._splitVigenciaCtx;
  if (!ctx || !validateSplitVigenciaLive()) return;

  const btn = document.getElementById('btnConfirmSplitVigencia');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  try {
    const new_desde = (document.getElementById('splitNewDesde')?.value || '').trim() || null;
    const new_hasta = (document.getElementById('splitNewHasta')?.value || '').trim() || null;

    if (ctx.mode === 'advisor_alias') {
      const previous = ctx.usages.map((u, i) => ({
        id: u.id,
        usuario_id: u.usuario_id,
        desde: (document.getElementById(`splitPrevDesde_${i}`)?.value || '').trim() || null,
        hasta: (document.getElementById(`splitPrevHasta_${i}`)?.value || '').trim() || null
      }));
      const res = await apiCall('POST', '/api/advisors/aliases/vigencia-split', {
        alias: ctx.alias,
        fuente: ctx.fuente,
        usuario_id: ctx.userId,
        previous,
        new_desde,
        new_hasta
      });
      previous.forEach(p => {
        const list = (window._cruceAliasesCache && window._cruceAliasesCache[p.usuario_id]) || [];
        const item = list.find(a => Number(a.id) === Number(p.id));
        if (item) { item.desde = p.desde; item.hasta = p.hasta; }
      });
      if (!window._cruceAliasesCache[ctx.userId]) window._cruceAliasesCache[ctx.userId] = [];
      window._cruceAliasesCache[ctx.userId].push({
        id: (res && res.id) || Date.now(),
        alias: ctx.alias,
        fuente: ctx.fuente,
        usuario_id: ctx.userId,
        desde: new_desde,
        hasta: new_hasta
      });
      const uid = ctx.userId;
      closeAliasVigenciaSplitModal();
      renderCruceModalAliases(uid);
      loadConfigUsuarios();
      showToast('Alias compartido con vigencias sin traslape', 'success');
      return;
    }

    if (ctx.mode === 'ad') {
      const previous = ctx.usages.map((u, i) => ({
        id: u.id || u.mapeo_id,
        owner: u.owner,
        desde: (document.getElementById(`splitPrevDesde_${i}`)?.value || '').trim() || null,
        hasta: (document.getElementById(`splitPrevHasta_${i}`)?.value || '').trim() || null
      }));
      await apiCall('POST', '/api/etl/ads/vigencia-split', { previous, new_desde, new_hasta });
      previous.forEach(p => {
        const adRow = (window._cruceAdsCache || []).find(a => Number(a.id) === Number(p.id));
        if (adRow) { adRow.desde = p.desde; adRow.hasta = p.hasta; }
      });
      const dEl = document.getElementById('anuncioEditDesde');
      const hEl = document.getElementById('anuncioEditHasta');
      if (dEl) dEl.value = new_desde || '';
      if (hEl) hEl.value = new_hasta || '';
      const kind = ctx.kind;
      const val = ctx.alias;
      const extraNum = ctx.extraNum || '';
      closeAliasVigenciaSplitModal();
      if (kind === 'nombre') selectAnuncioNombre(val);
      else selectAnuncioRcPair(val, extraNum);
      showToast('Vigencias actualizadas y opción seleccionada', 'success');
      return;
    }

    const previous = ctx.usages.map((u, i) => ({
      mapeo_id: u.mapeo_id,
      owner: u.owner,
      desde: (document.getElementById(`splitPrevDesde_${i}`)?.value || '').trim() || null,
      hasta: (document.getElementById(`splitPrevHasta_${i}`)?.value || '').trim() || null
    }));

    await apiCall('POST', '/api/etl/aliases/vigencia-split', {
      fuente: ctx.fuente,
      alias: ctx.alias,
      previous,
      new_desde,
      new_hasta
    });

    // Update local cache for previous campaigns so UI stays in sync immediately
    previous.forEach(p => {
      const camp = (window._cruceCampaignsCache || []).find(c => Number(c.id) === Number(p.mapeo_id));
      if (camp) {
        if (!camp.alias_vigencias) camp.alias_vigencias = { fastgem: {}, ringcentral: {}, google: {} };
        if (!camp.alias_vigencias[ctx.fuente]) camp.alias_vigencias[ctx.fuente] = {};
        camp.alias_vigencias[ctx.fuente][ctx.alias] = { desde: p.desde, hasta: p.hasta };
      }
    });

    if (!window._campModalAliases[ctx.fuente]) window._campModalAliases[ctx.fuente] = [];
    if (!window._campModalAliases[ctx.fuente].some(x => x.toLowerCase() === ctx.alias.toLowerCase())) {
      window._campModalAliases[ctx.fuente].push(ctx.alias);
    }
    if (!window._campModalVigencias) window._campModalVigencias = { fastgem: {}, ringcentral: {}, google: {} };
    if (!window._campModalVigencias[ctx.fuente]) window._campModalVigencias[ctx.fuente] = {};
    window._campModalVigencias[ctx.fuente][ctx.alias] = { desde: new_desde, hasta: new_hasta };

    const fKey = ctx.fuente;
    closeAliasVigenciaSplitModal();
    renderCampModalChips(fKey);
    renderCampAliasPickerList(fKey);
    showToast('Vigencias actualizadas y alias agregado', 'success');
  } catch (err) {
    const errEl = document.getElementById('splitVigenciaError');
    if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
    showToast('Error: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

window.saveCampaignFromModal = async function() {
  const id = document.getElementById('campaignEditId')?.value;
  const campana = (document.getElementById('campEditNombre')?.value || '').trim();

  // Resolve Cuenta
  const cSel = document.getElementById('campEditCuenta');
  let cuenta = cSel ? cSel.value.trim() : '';
  if (cuenta === '__OTRO__') {
    cuenta = (document.getElementById('campEditCuentaOtro')?.value || '').trim();
  }

  // Resolve Dirigido A (Requirement 6)
  const dSel = document.getElementById('campEditDirigido');
  let dirigido_a = dSel ? dSel.value.trim() : '';
  if (dirigido_a === '__OTRO__') {
    dirigido_a = (document.getElementById('campEditDirigidoOtro')?.value || '').trim();
  }

  // Resolve Team a Cargo heredado de la cuenta
  const accMatch = (window._cruceAccountsCache || []).find(a => (a.nombre || '').toLowerCase() === cuenta.toLowerCase());
  const team_a_cargo = (accMatch && accMatch.team_a_cargo) ? accMatch.team_a_cargo.trim() : 'Otro';

  // Resolve Plataforma
  const pSel = document.getElementById('campEditPlataforma');
  let plataforma = pSel ? pSel.value.trim() : '';
  if (plataforma === '__OTRO__') {
    plataforma = (document.getElementById('campEditPlataformaOtro')?.value || '').trim();
  }

  if (!campana) {
    showToast('El nombre de la campaña es requerido', 'warning');
    document.getElementById('campEditNombre')?.focus();
    return;
  }
  if (!cuenta) {
    showToast('Debes seleccionar o escribir una cuenta', 'warning');
    cSel?.focus();
    return;
  }

  const btn = document.getElementById('btnSaveCampaignModal');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  try {
    const curAliases = window._campModalAliases || { fastgem: [], ringcentral: [], google: [] };
    const payload = {
      cuenta,
      campana,
      dirigido_a: dirigido_a || null,
      team_a_cargo: team_a_cargo || 'Otro',
      plataforma: plataforma || null,
      alias_fastgem: Array.isArray(curAliases.fastgem) ? curAliases.fastgem : [],
      alias_ring_central: Array.isArray(curAliases.ringcentral) ? curAliases.ringcentral : [],
      alias_google_ads: Array.isArray(curAliases.google) ? curAliases.google : [],
      alias_vigencias: window._campModalVigencias || { fastgem: {}, ringcentral: {}, google: {} }
    };

    if (id) {
      await apiCall('PUT', `/api/etl/campaigns/${id}`, payload);
      showToast('Campaña actualizada exitosamente', 'success');
    } else {
      await apiCall('POST', '/api/etl/campaigns', payload);
      showToast('Campaña creada exitosamente', 'success');
    }

    closeCampaignModal();
    await loadConfigCuentas();
    await loadCruceOptions(true);
  } catch (err) {
    console.error('[saveCampaignFromModal]', err);
    showToast('Error al guardar campaña: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

window.deleteCampaign = async function(id, name) {
  if (!confirm(`¿Eliminar la campaña «${name}»?`)) return;
  try {
    await apiCall('DELETE', `/api/etl/campaigns/${id}`);
    showToast(`Campaña «${name}» eliminada`, 'success');
    loadConfigCuentas();
    loadCruceOptions(true);
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// v1.26.0 — Selector de aliases para una celda del tab Usuarios.
// Reemplaza al prompt() libre: lista los huerfanos del CSV filtrados por
// fuente con checkboxes + input manual para alias nuevos. Vincula varios de
// una tacada contra el mismo usuario.
let _aliasPickerCtx = null; // { userId, fuente, userName }

window.promptAddAdvisorAlias = async function(userId, fuente, btn) {
  const row = btn && btn.closest('tr');
  const userName = row ? row.querySelector('td') : null;
  _aliasPickerCtx = {
    userId,
    fuente,
    userName: userName ? userName.textContent.trim() : ''
  };
  const modal = document.getElementById('aliasPickerModal');
  const title = document.getElementById('aliasPickerTitle');
  const subtitle = document.getElementById('aliasPickerSubtitle');
  const manualBtn = document.getElementById('aliasPickerBtnManual');
  if (!modal) return;
  const fuenteLabel = fuente === 'fastgem' ? 'FASTGEM' : 'RingCentral';
  if (title) title.textContent = `Vincular aliases de ${fuenteLabel}`;
  if (subtitle) subtitle.innerHTML = `Elige los nombres que aparecen en el CSV de <strong>${fuenteLabel}</strong> para <strong>${escHtml(_aliasPickerCtx.userName)}</strong>.`;
  if (manualBtn) manualBtn.style.display = 'none';
  modal.style.display = 'flex';
  renderAliasPickerOrphans();
};

// Lista bruta cargada del endpoint para la fuente actual; se filtra en memoria
// cuando el admin escribe en el buscador o cambia el orden.
let _aliasPickerOrphansCache = [];

async function renderAliasPickerOrphans() {
  const container = document.getElementById('aliasPickerOrphans');
  if (!container || !_aliasPickerCtx) return;
  container.innerHTML = '<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:12px;">Cargando…</div>';
  // Reset del buscador y del orden a los valores por defecto cuando se abre.
  const search = document.getElementById('aliasPickerSearch');
  const sort = document.getElementById('aliasPickerSort');
  if (search) search.value = '';
  if (sort) sort.value = 'count';
  try {
    // v1.26.1: el filtro por fuente va en el query string. El backend solo
    // devuelve huerfanos de esa fuente, inequivoco.
    const res = await apiCall('GET', `/api/advisors/aliases/orphans?fuente=${encodeURIComponent(_aliasPickerCtx.fuente)}`);
    _aliasPickerOrphansCache = (res && res.orphans) || [];
    renderAliasPickerOrphansFiltered();
  } catch (err) {
    container.innerHTML = `<div style="padding:14px;color:var(--danger);font-size:12px;">Error: ${escHtml(err.message)}</div>`;
  }
}

window.renderAliasPickerOrphansFiltered = function() {
  const container = document.getElementById('aliasPickerOrphans');
  if (!container) return;
  const rawQ = (document.getElementById('aliasPickerSearch')?.value || '').trim();
  const q = rawQ.toLowerCase();
  const sortBy = document.getElementById('aliasPickerSort')?.value || 'count';
  const usedMap = _aliasPickerCtx ? getUserAssignedAliasesMap(_aliasPickerCtx.fuente, _aliasPickerCtx.userId) : new Map();
  let list = _aliasPickerOrphansCache.map(o => ({ ...o, lockedBy: usedMap.get((o.alias || '').trim().toLowerCase())?.userName || null }));
  const seen = new Set(list.map(o => (o.alias || '').trim().toLowerCase()));
  usedMap.forEach((info, key) => {
    if (!seen.has(key)) list.push({ alias: info.alias, cuantos: 0, lockedBy: info.userName });
  });
  let exactList = null;
  let matchList = null;
  const sortByFn = sortBy === 'alpha'
    ? (a, b) => (a.alias || '').localeCompare(b.alias || '', 'es', { sensitivity: 'base' })
    : (a, b) => (a.lockedBy ? 1 : 0) - (b.lockedBy ? 1 : 0) || (b.cuantos || 0) - (a.cuantos || 0) || (a.alias || '').localeCompare(b.alias || '', 'es');
  if (q) {
    const split = _cruceSplitExactAndMatch(
      list,
      q,
      o => `${o.alias || ''} ${o.lockedBy || ''}`,
      o => String(o.alias || '').replace(/\D/g, '')
    );
    exactList = split.exact.sort((a, b) => (a._exactRank - b._exactRank) || sortByFn(a, b));
    matchList = split.match;
    list = [...exactList, ...matchList];
  } else {
    list.sort(sortByFn);
  }
  const manualBtn = document.getElementById('aliasPickerBtnManual');
  if (manualBtn) {
    const showManual = !list.length && !!rawQ;
    manualBtn.style.display = showManual ? 'inline-flex' : 'none';
    manualBtn.title = showManual ? `Añadir «${rawQ}» manualmente` : '';
  }
  if (!list.length) {
    container.innerHTML = `<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:12px;">${q ? 'Nada coincide con «' + escHtml(rawQ) + '». Pulsa <strong>+ Manual</strong> (o Enter) para añadirlo.' : 'No hay nombres disponibles en esta fuente. Escribe un nombre arriba y pulsa <strong>+ Manual</strong>.'}</div>`;
    return;
  }
  const renderPickerRow = o => o.lockedBy ? `
    <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:4px;opacity:0.6;cursor:not-allowed;background:var(--bg-secondary);">
      <input type="checkbox" disabled style="margin:0;cursor:not-allowed;">
      <span style="flex:1;font-size:13px;color:var(--text-muted);"><strong>${escHtml(o.alias)}</strong></span>
      <span style="font-size:10px;color:var(--warning);">🔒 Asignado a: ${escHtml(o.lockedBy)}</span>
    </label>` : `
    <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:4px;cursor:pointer;" onmouseover="this.style.background='var(--bg-card-alt)'" onmouseout="this.style.background=''">
      <input type="checkbox" class="alias-picker-chk" value="${escHtml(o.alias)}" data-cuantos="${o.cuantos}" style="margin:0;">
      <span style="flex:1;font-size:13px;"><strong>${escHtml(o.alias)}</strong></span>
      <span style="font-size:11px;color:var(--text-muted);">${o.cuantos} fila(s) en CSV</span>
    </label>`;
  if (q && exactList && matchList) {
    let html = '';
    if (exactList.length) html += _cruceSectionHeaderHtml('🎯 Búsqueda exacta', exactList.length, true) + exactList.map(renderPickerRow).join('');
    if (matchList.length) html += _cruceSectionHeaderHtml('🔍 Coincidencias', matchList.length, false) + matchList.map(renderPickerRow).join('');
    container.innerHTML = html;
  } else {
    container.innerHTML = list.map(renderPickerRow).join('');
  }
};

window.closeAliasPicker = function() {
  const modal = document.getElementById('aliasPickerModal');
  if (modal) modal.style.display = 'none';
  _aliasPickerCtx = null;
};

window.addManualFromAliasPicker = async function() {
  if (!_aliasPickerCtx) return;
  const manual = (document.getElementById('aliasPickerSearch')?.value || '').trim();
  if (!manual) return;
  const { userId, fuente } = _aliasPickerCtx;
  const usedManual = getUserAssignedAliasesMap(fuente, userId).get(manual.toLowerCase());
  if (usedManual) {
    showToast(`El alias «${manual}» ya está asignado a: ${usedManual.userName}`, 'warning');
    return;
  }
  try {
    await apiCall('POST', `/api/advisors/${userId}/aliases`, { alias: manual, fuente });
    showToast(`Alias manual «${manual}» añadido`, 'success');
    closeAliasPicker();
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

window.confirmAliasPicker = async function() {
  if (!_aliasPickerCtx) return closeAliasPicker();
  const { userId, fuente } = _aliasPickerCtx;
  const seleccionados = Array.from(document.querySelectorAll('.alias-picker-chk:checked')).map(el => el.value);
  const manualBtn = document.getElementById('aliasPickerBtnManual');
  const manual = (manualBtn && manualBtn.style.display !== 'none') ? (document.getElementById('aliasPickerSearch')?.value || '').trim() : '';
  if (!seleccionados.length && !manual) {
    showToast('Selecciona al menos un alias o escribe uno nuevo', 'warning');
    return;
  }
  try {
    // Huerfanos del CSV: usar /aliases/map para reasignarles usuario_id.
    for (const alias of seleccionados) {
      await apiCall('POST', '/api/advisors/aliases/map', { alias, fuente, usuario_id: userId });
    }
    // Alias manual: usar el endpoint de alta directa sobre el usuario.
    if (manual) {
      const usedManual = getUserAssignedAliasesMap(fuente, userId).get(manual.toLowerCase());
      if (usedManual) {
        showToast(`El alias «${manual}» ya está asignado a: ${usedManual.userName}`, 'warning');
        return;
      }
      await apiCall('POST', `/api/advisors/${userId}/aliases`, { alias: manual, fuente });
    }
    const n = seleccionados.length + (manual ? 1 : 0);
    showToast(`${n} alias${n === 1 ? '' : 'es'} añadido${n === 1 ? '' : 's'}`, 'success');
    closeAliasPicker();
    loadConfigUsuarios();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

// v1.26.2 — "quitar" un alias lo libera (vuelve a huerfanos). El backend
// ademas sincroniza usuarios.fastgem_user / ringcentral_user si corresponde.
window.removeAdvisorAlias = async function(userId, aliasId, btn) {
  if (!confirm('¿Quitar este alias? Vuelve a quedar disponible como huérfano para asignarlo a otro usuario.')) return;
  try {
    await apiCall('DELETE', `/api/advisors/${userId}/aliases/${aliasId}`);
    const chip = btn && btn.closest('.alias-chip');
    if (chip) chip.remove();
    showToast('Alias liberado', 'success');
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};

async function saveConfigUsuario(id, btn) {
    const tr = btn.closest('tr');
    const ubicacion = tr.querySelector('.cfg-ubicacion').value.trim();
    const lead_rep = tr.querySelector('.cfg-leadrep').value.trim();
    const activo = tr.querySelector('.cfg-activo').checked;

    // v1.26.2: fastgem_user y ringcentral_user ya no se leen desde inputs
    // de la fila. Se gestionan via chips (etl_asesor_alias) y el backend
    // sincroniza las columnas principales en cada add/remove de alias.
    const payload = {
        active: activo,
        ubicacion: ubicacion || '',
        lead_rep: lead_rep || ''
    };
    
    const prevText = btn.innerText;
    btn.innerText = '...';
    try {
        const res = await apiCall('PUT', '/api/advisors/' + id, payload);
        if (res && res.user) {
            showToast('Usuario actualizado correctamente', 'success');
        } else {
            showToast('Error al actualizar', 'error');
        }
    } catch (e) {
        console.error(e);
        showToast('Error de conexión', 'error');
    } finally {
        btn.innerText = prevText;
    }
}

async function loadConfigGlobal() {
  try {
    const res = await fetch(`${API_URL}/api/etl/config/global`, { headers: { 'Authorization': `Bearer ${jwtToken}` }});
    if(!res.ok) return;
    const cfg = await res.json();
    document.getElementById('cfgValorPunto').value = cfg.valor_punto || 7300;
    document.getElementById('cfgMetaWireless').value = cfg.meta_wireless || 0;
    document.getElementById('cfgMetaInternet').value = cfg.meta_internet || 0;
    document.getElementById('cfgMetaVideo').value = cfg.meta_video || 0;
    document.getElementById('cfgMetaOtro').value = cfg.meta_otro || 0;
    
    document.getElementById('cfgMetaBono1').value = cfg.meta_bono_1 || 200;
    document.getElementById('cfgValorBono1').value = cfg.valor_bono_1 || 200000;
    document.getElementById('cfgMetaBono2').value = cfg.meta_bono_2 || 300;
    document.getElementById('cfgValorBono2').value = cfg.valor_bono_2 || 300000;
  } catch(e) { console.error(e); }
}

async function guardarConfigGlobal() {
  const payload = {
    valor_punto: parseFloat(document.getElementById('cfgValorPunto').value) || 0,
    meta_wireless: parseInt(document.getElementById('cfgMetaWireless').value) || 0,
    meta_internet: parseInt(document.getElementById('cfgMetaInternet').value) || 0,
    meta_video: parseInt(document.getElementById('cfgMetaVideo').value) || 0,
    meta_otro: parseInt(document.getElementById('cfgMetaOtro').value) || 0,
    meta_bono_1: parseInt(document.getElementById('cfgMetaBono1').value) || 0,
    valor_bono_1: parseFloat(document.getElementById('cfgValorBono1').value) || 0,
    meta_bono_2: parseInt(document.getElementById('cfgMetaBono2').value) || 0,
    valor_bono_2: parseFloat(document.getElementById('cfgValorBono2').value) || 0
  };
  try {
    const res = await apiCall('POST', '/api/etl/config/global', payload);
    if(res && res.success) showToast('Configuración guardada exitosamente.', 'success'); else showToast('Error al guardar configuración.', 'error');
  } catch(e) { console.error(e); showToast('Error de conexión', 'error'); }
}






// ==========================================
// MÓDULO DASHBOARD SUBTABS
// ==========================================
function switchMktSubtab(tab) {
    // Reset buttons
    ['General', 'Ventas', 'LeadRep', 'Asesor'].forEach(t => {
        const btn = document.getElementById('subtabMkt' + t);
        if (btn) {
            btn.style.color = 'var(--text-muted)';
            btn.style.borderBottomColor = 'transparent';
            btn.classList.remove('active');
        }
    });
    
    // Set active button
    const activeId = tab === 'general' ? 'General' : tab === 'ventas' ? 'Ventas' : tab === 'leadrep' ? 'LeadRep' : 'Asesor';
    const activeBtn = document.getElementById('subtabMkt' + activeId);
    if (activeBtn) {
        activeBtn.style.color = 'var(--accent)';
        activeBtn.style.borderBottomColor = 'var(--accent)';
        activeBtn.classList.add('active');
    }
    
    // Hide all panels
    ['mktSubtabGeneral', 'mktSubtabVentas', 'mktSubtabLeadRep', 'mktSubtabAsesor'].forEach(id => {
        if(document.getElementById(id)) document.getElementById(id).style.display = 'none';
    });
    
    // Show active panel
    if(tab === 'general') {
        document.getElementById('mktSubtabGeneral').style.display = 'block';
        // Delay so canvas dimensions are computed before Chart.js renders
        setTimeout(() => renderMktDashboard(), 80);
    } else if (tab === 'ventas') {
        document.getElementById('mktSubtabVentas').style.display = 'block';
        renderMktVentas();
    } else if (tab === 'leadrep') {
        document.getElementById('mktSubtabLeadRep').style.display = 'block';
        renderMktLeadRep();
    } else if (tab === 'asesor') {
        document.getElementById('mktSubtabAsesor').style.display = 'block';
        populateAsesorSelect();
    }
}

function renderMktVentas() {
    const isIndividual = document.getElementById('mktVentasGroupToggle').checked;
    document.getElementById('mktVentasContent').innerHTML = '<p style="color:var(--text-muted)">Cargando vistas ' + (isIndividual ? 'Individuales' : 'Grupales') + '...</p>';
    // TODO: Fetch new API for sales group
}

function renderMktLeadRep() {
    document.getElementById('mktLeadRepContent').innerHTML = '<p style="color:var(--text-muted)">Cargando vistas de Lead Rep...</p>';
    // TODO: Fetch new API for lead rep
}

async function populateAsesorSelect() {
    const sel = document.getElementById('mktAsesorSelect');
    if(sel.options.length > 1) return; // already loaded
    try {
        const res = await fetch(`/api/advisors`, { headers: { 'Authorization': `Bearer ${jwtToken}` }});
        if(res.ok) {
            const data = await res.json();
            const users = data.users || data; // depending on structure
            if(Array.isArray(users)) {
                users.forEach(u => {
                    const opt = document.createElement('option');
                    opt.value = u.name || u.nombre;
                    opt.textContent = u.name || u.nombre;
                    sel.appendChild(opt);
                });
            }
        }
    } catch(e) { console.error("Error cargando asesores", e); }
}

async function loadAsesorComisiones() {
    const name = document.getElementById('mktAsesorSelect').value;
    const from = document.getElementById('mktFilterFrom').value;
    const to = document.getElementById('mktFilterTo').value;
    const container = document.getElementById('mktAsesorContent');
    
    if(!name || !from || !to) {
        container.innerHTML = '<p style="text-align:center; color:var(--text-muted); margin-top:40px;">Selecciona un asesor y asegúrate de tener un rango de fechas válido.</p>';
        return;
    }
    
    container.innerHTML = '<div class="spinner" style="margin: 40px auto;"></div>';
    
    try {
        const res = await fetch(`/api/etl/liquidaciones/proyeccion?asesor=${encodeURIComponent(name)}&from=${from}&to=${to}`, { headers: { 'Authorization': `Bearer ${jwtToken}` } });
        if(!res.ok) throw new Error('Error de red');
        const data = await res.json();
        
        // Render Liquidacion HTML
        let html = `
            <div style="display:flex; gap:20px; flex-wrap:wrap; margin-bottom:20px;">
                <div class="kpi-card" style="flex:1; min-width:200px;">
                    <div class="kpi-title">Ventas Completadas</div>
                    <div class="kpi-value">${data.ventas_completadas || 0}</div>
                </div>
                <div class="kpi-card" style="flex:1; min-width:200px;">
                    <div class="kpi-title">Total Puntos Acumulados</div>
                    <div class="kpi-value" style="color:var(--accent)">${data.total_puntos || 0}</div>
                    <div style="font-size:11px; color:var(--text-muted); margin-top:5px;">(${data.puntos_valor_usd ? '$'+data.puntos_valor_usd.toLocaleString() : '$0'})</div>
                </div>
                <div class="kpi-card" style="flex:1; min-width:200px;">
                    <div class="kpi-title">Bono Alcanzado</div>
                    <div class="kpi-value" style="color:#10b981">${data.bono_alcanzado ? '$'+data.valor_bono_usd.toLocaleString() : 'Ninguno'}</div>
                </div>
                <div class="kpi-card" style="flex:1; min-width:200px; border-left:4px solid #f59e0b;">
                    <div class="kpi-title">% Chargeback Total</div>
                    <div class="kpi-value" style="color:#f59e0b">${data.porcentaje_chargeback || 0}%</div>
                </div>
            </div>
            
            <h5 style="margin-bottom:10px;">Desglose W.I.V.O (Asesor Integral)</h5>
            <table class="table" style="width:100%; font-size:12px; margin-bottom:20px;">
                <thead><tr><th>Categoría</th><th>Ventas Completadas</th><th>Puntos Generados</th></tr></thead>
                <tbody>
                    <tr><td>Wireless</td><td>${data.total_wireless || 0}</td><td>-</td></tr>
                    <tr><td>Internet</td><td>${data.total_internet || 0}</td><td>-</td></tr>
                    <tr><td>Video</td><td>${data.total_video || 0}</td><td>-</td></tr>
                    <tr><td>Otro</td><td>${data.total_otro || 0}</td><td>-</td></tr>
                </tbody>
            </table>
            
            <h5 style="margin-bottom:10px;">Otras Ventas (No pagadas)</h5>
            <div style="display:flex; gap:20px;">
                <div style="flex:1; background:var(--bg-secondary); padding:10px; border-radius:var(--radius); text-align:center;">
                    <strong style="color:var(--warning);">Pendientes</strong><br>
                    <span style="font-size:18px;">${data.ventas_pendientes || 0}</span>
                </div>
                <div style="flex:1; background:var(--bg-secondary); padding:10px; border-radius:var(--radius); text-align:center;">
                    <strong style="color:var(--danger);">Canceladas</strong><br>
                    <span style="font-size:18px;">${data.ventas_canceladas || 0}</span>
                </div>
                <div style="flex:1; background:var(--bg-secondary); padding:10px; border-radius:var(--radius); text-align:center;">
                    <strong style="color:var(--danger);">Chargebacks</strong><br>
                    <span style="font-size:18px;">${data.ventas_chargebacks || 0}</span>
                </div>
            </div>
        `;
        container.innerHTML = html;
        
    } catch(e) {
        container.innerHTML = '<p style="color:var(--danger);">Error cargando liquidación: '+e.message+'</p>';
    }
}
function congelarMesAsesor() {
    alert("Función para congelar Snapshot pendiente de implementación en backend.");
}


// =========================================================
// CRUCE DE DATOS: TAB PROVEEDORES Y PAQUETES (TEAMMATES DESIGN)
// =========================================================
window._cruceProvidersCache = [];

async function loadConfigProveedores() {
  const tbody = document.getElementById('tbodyProveedores');
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">Cargando proveedores…</td></tr>';
  try {
    const provs = await apiCall('GET', '/api/etl/providers') || [];
    window._cruceProvidersCache = provs;
    if (!tbody) return;

    if (!provs.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:13px;">
            <strong style="display:block;color:var(--text-secondary);font-size:14px;margin-bottom:6px;">Todavía no hay proveedores</strong>
            Haz clic en <em>+ Nuevo Paquete</em> para registrar el primer paquete.
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = provs.map((p, idx) => {
      const cat = (p.categoria_servicio || 'OTRO').toUpperCase();
      let badgeStyle = 'background:rgba(100, 116, 139, 0.12); color:#64748b; border: 1px solid rgba(100, 116, 139, 0.25);';
      if (cat === 'INTERNET') badgeStyle = 'background:rgba(6, 182, 212, 0.12); color:#0891b2; border: 1px solid rgba(6, 182, 212, 0.25);';
      if (cat === 'WIRELESS') badgeStyle = 'background:rgba(16, 185, 129, 0.12); color:#059669; border: 1px solid rgba(16, 185, 129, 0.25);';
      if (cat === 'VIDEO') badgeStyle = 'background:rgba(245, 158, 11, 0.12); color:#d97706; border: 1px solid rgba(245, 158, 11, 0.25);';

      return `
        <tr data-prov-idx="${idx}">
          <td>
            <div style="font-weight:700;font-size:13px;color:var(--text-primary);">${escHtml(p.proveedor || '')}</div>
          </td>
          <td>
            <div style="font-weight:600;font-size:12px;color:var(--text-primary);">${escHtml(p.paquete || '')}</div>
          </td>
          <td>
            <span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:700;${badgeStyle}">
              ${escHtml(cat)}
            </span>
          </td>
          <td style="text-align:center;font-weight:600;color:var(--text-primary);">
            ${p.cant_productos || 1}
          </td>
          <td style="text-align:center;font-weight:600;color:var(--text-primary);">
            ${p.puntos_base || 1}
          </td>
          <td style="text-align:center;font-weight:600;color:var(--text-primary);">
            ${p.puntos_asesor_integral || 2}
          </td>
          <td style="text-align:right;">
            <div style="display:inline-flex;gap:6px;">
              <button type="button" class="btn-action-circle" onclick="openEditProveedorModal(${idx})" title="Editar paquete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button type="button" class="btn-action-circle is-danger" onclick="deleteProveedor(${idx})" title="Eliminar paquete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </div>
          </td>
        </tr>`;
    }).join('');
  } catch (err) {
    console.error('[loadConfigProveedores] Error:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger);font-size:12px;">Error al cargar proveedores: ${escHtml(err.message)}</td></tr>`;
  }
}

window.openNewProveedorModal = function() {
  document.getElementById('modalProveedorTitle').textContent = 'Nuevo Paquete';
  document.getElementById('provEditId').value = '';
  document.getElementById('provEditProveedor').value = '';
  document.getElementById('provEditPaquete').value = '';
  document.getElementById('provEditCategoria').value = 'INTERNET';
  document.getElementById('provEditCant').value = '1';
  document.getElementById('provEditPtsBase').value = '1';
  document.getElementById('provEditPtsIntegral').value = '2';

  const modal = document.getElementById('modalProveedorEdit');
  if (modal) modal.style.display = 'flex';
};

window.openEditProveedorModal = function(idx) {
  const p = (window._cruceProvidersCache || [])[idx];
  if (!p) return;

  document.getElementById('modalProveedorTitle').textContent = 'Editar Paquete';
  document.getElementById('provEditId').value = idx;
  document.getElementById('provEditProveedor').value = p.proveedor || '';
  document.getElementById('provEditPaquete').value = p.paquete || '';
  document.getElementById('provEditCategoria').value = (p.categoria_servicio || 'INTERNET').toUpperCase();
  document.getElementById('provEditCant').value = p.cant_productos || 1;
  document.getElementById('provEditPtsBase').value = p.puntos_base || 1;
  document.getElementById('provEditPtsIntegral').value = p.puntos_asesor_integral || 2;

  const modal = document.getElementById('modalProveedorEdit');
  if (modal) modal.style.display = 'flex';
};

window.closeProveedorModal = function() {
  const modal = document.getElementById('modalProveedorEdit');
  if (modal) modal.style.display = 'none';
};

window.saveProveedorFromModal = async function() {
  const idxStr = document.getElementById('provEditId')?.value;
  const proveedor = (document.getElementById('provEditProveedor')?.value || '').trim();
  const paquete = (document.getElementById('provEditPaquete')?.value || '').trim();
  const categoria_servicio = document.getElementById('provEditCategoria')?.value || 'INTERNET';
  const cant_productos = parseInt(document.getElementById('provEditCant')?.value, 10) || 1;
  const puntos_base = parseFloat(document.getElementById('provEditPtsBase')?.value) || 1;
  const puntos_asesor_integral = parseFloat(document.getElementById('provEditPtsIntegral')?.value) || 2;

  if (!proveedor) {
    showToast('El nombre del proveedor es requerido', 'warning');
    document.getElementById('provEditProveedor')?.focus();
    return;
  }
  if (!paquete) {
    showToast('El nombre del paquete es requerido', 'warning');
    document.getElementById('provEditPaquete')?.focus();
    return;
  }

  const btn = document.getElementById('btnSaveProveedorModal');
  const prevText = btn.textContent;
  btn.textContent = 'Guardando…';
  btn.disabled = true;

  try {
    const list = (window._cruceProvidersCache || []).slice();
    const item = {
      proveedor,
      paquete,
      categoria_servicio,
      cant_productos,
      puntos_base,
      puntos_asesor_integral
    };

    if (idxStr !== '') {
      const idx = parseInt(idxStr, 10);
      list[idx] = item;
    } else {
      list.push(item);
    }

    const res = await apiCall('POST', '/api/etl/providers', { proveedores: list });
    if (res && res.success) {
      showToast('Paquete guardado exitosamente', 'success');
      closeProveedorModal();
      loadConfigProveedores();
    } else {
      showToast('Error al guardar paquete', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
};

window.deleteProveedor = async function(idx) {
  const p = (window._cruceProvidersCache || [])[idx];
  if (!p) return;
  if (!confirm(`¿Eliminar el paquete «${p.paquete}» de ${p.proveedor}?`)) return;

  try {
    const list = (window._cruceProvidersCache || []).slice();
    list.splice(idx, 1);
    const res = await apiCall('POST', '/api/etl/providers', { proveedores: list });
    if (res && res.success) {
      showToast('Paquete eliminado', 'success');
      loadConfigProveedores();
    } else {
      showToast('Error al eliminar paquete', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
};


// =====================================
// NEW MKT DASHBOARD LOGIC
// =====================================

const timelineGroups = ['day', 'week', 'month', 'quarter', 'year'];
let currentTimelineIndex = 0;

window.timelineDrill = function(dir) {
    currentTimelineIndex += dir;
    if (currentTimelineIndex < 0) currentTimelineIndex = 0;
    if (currentTimelineIndex > 4) currentTimelineIndex = 4;
    
    const btnDown = document.getElementById('mktDrillDown');
    const btnUp = document.getElementById('mktDrillUp');
    if(btnDown) btnDown.disabled = (currentTimelineIndex === 0);
    if(btnUp) btnUp.disabled = (currentTimelineIndex === 4);
    
    const labels = ['DÍA', 'SEMANA', 'MES', 'TRIMESTRE', 'AÑO'];
    const lbl = document.getElementById('mktTimelineGroupLabel');
    if(lbl) lbl.innerText = labels[currentTimelineIndex];
    
    renderMktDashboard(); 
};


// DOW chart compatibility wrapper
window.updateMktDowChart = function() {
    if (window.renderMktSec6View) window.renderMktSec6View();
};
// Preview User (admin viendo como X)
// ===========================================================================
//
// El backend (/api/auth/preview-as) hace el trabajo pesado: valida que el
// solicitante sea admin, resuelve el rol real del usuario destino y firma un
// token nuevo con los claims preview_of / preview_admin. Aqui solo abrimos el
// modal, llenamos el combo de usuarios y, al confirmar, aplicamos el token.
// Salir del preview esta en utils.js para que todas las vistas lo compartan.

let _previewUsersCache = null;

async function openPreviewModal() {
  // Si el usuario actual no es admin, el boton no deberia estar visible, pero
  // doblamos la comprobacion por si alguien lo invoca desde consola.
  if (!esAdministrador(user)) {
    showToast('Preview reservado a administradores', 'error');
    return;
  }
  switchPreviewTab('rol');
  openModal('previewUserModal');
  // Cargar lista de usuarios en segundo plano (una sola vez por sesion).
  if (!_previewUsersCache) {
    try {
      const data = await apiCall('GET', '/api/advisors');
      _previewUsersCache = (data && (data.advisors || data)) || [];
    } catch (err) {
      _previewUsersCache = [];
      showToast('No se pudo cargar la lista de usuarios: ' + err.message, 'error');
    }
  }
  renderPreviewUserList(_previewUsersCache, '');
}

function switchPreviewTab(tab) {
  const tabRol = document.getElementById('prvTabRol');
  const tabUsr = document.getElementById('prvTabUsuario');
  const paneRol = document.getElementById('prvPaneRol');
  const paneUsr = document.getElementById('prvPaneUsuario');
  const btnStart = document.getElementById('btnStartPreviewUser');
  const activar = (btn, on) => {
    if (!btn) return;
    btn.style.color = on ? 'var(--accent)' : 'var(--text-muted)';
    btn.style.fontWeight = on ? '600' : 'normal';
    btn.style.borderBottomColor = on ? 'var(--accent)' : 'transparent';
  };
  activar(tabRol, tab === 'rol');
  activar(tabUsr, tab === 'usuario');
  if (paneRol) paneRol.style.display = tab === 'rol' ? 'block' : 'none';
  if (paneUsr) paneUsr.style.display = tab === 'usuario' ? 'block' : 'none';
  // El boton "Iniciar preview" solo tiene sentido en la pestaña por usuario;
  // en la pestaña por rol las tarjetas disparan la accion al clicarlas.
  if (btnStart) btnStart.style.display = tab === 'usuario' ? '' : 'none';
}

function renderPreviewUserList(users, q) {
  const sel = document.getElementById('prvUserSelect');
  if (!sel) return;
  const query = (q || '').toLowerCase().trim();
  // Admins fuera: previsualizarse como admin es la misma vista.
  const filtered = users
    .filter(u => (u.role || u.rol || '').toLowerCase() !== 'administrador' && (u.role || u.rol || '').toLowerCase() !== 'admin')
    .filter(u => {
      if (!query) return true;
      return (u.name || u.nombre || '').toLowerCase().includes(query)
          || (u.email || '').toLowerCase().includes(query);
    });
  sel.innerHTML = filtered.length
    ? filtered.map(u => {
        const nombre = u.name || u.nombre || '';
        const rol = u.role || u.rol || '';
        const lr = u.lead_rep ? ` · ${u.lead_rep}` : '';
        return `<option value="${u.id}">${escHtml(nombre)} — ${escHtml(rol)}${escHtml(lr)}</option>`;
      }).join('')
    : '<option value="" disabled>Sin usuarios para mostrar</option>';
}

function filterPreviewUsers(q) {
  if (_previewUsersCache) renderPreviewUserList(_previewUsersCache, q);
}

async function startPreviewAsRol(rol) {
  await _enviarPreview({ rol });
}

async function startPreviewAsUser() {
  const sel = document.getElementById('prvUserSelect');
  const id = sel && sel.value ? parseInt(sel.value, 10) : null;
  if (!id) {
    showToast('Selecciona un usuario', 'warning');
    return;
  }
  await _enviarPreview({ userId: id });
}

async function _enviarPreview(payload) {
  try {
    const data = await apiCall('POST', '/api/auth/preview-as', payload);
    if (!data || !data.token) {
      showToast('No se pudo iniciar el preview', 'error');
      return;
    }
    closeModal('previewUserModal');
    showToast(`Entrando como ${data.user.nombre}...`, 'info', 2000);
    // El banner naranja aparece solo en la nueva vista gracias al bootstrap
    // de utils.js, que lo pinta cuando detecta user.preview_of.
    applyAuth(data.token, data.user, data.redirect || '/leads-user');
  } catch (err) {
    showToast('Preview falló: ' + err.message, 'error');
  }
}

// El boton "Preview User" solo tiene sentido para administradores. Para TL se
// oculta junto al resto de items de admin global; esto es la barrera visible,
// el endpoint ya lo bloquea del lado del servidor.
(function escondePreviewSiNoEsAdmin() {
  document.addEventListener('DOMContentLoaded', () => {
    if (user && !esAdministrador(user)) {
      const btn = document.getElementById('navPreviewUser');
      const lbl = document.getElementById('navPreviewLabel');
      if (btn) btn.style.display = 'none';
      if (lbl) lbl.style.display = 'none';
    }
  });
})();
