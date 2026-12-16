/**
 * HUB Dashboard Manager
 * Orchestrates dynamic Looker Studio replica views:
 *  - Team Sales
 *  - Fastgem
 *  - Fastgem Leads
 *  - Ring Central
 */
(function() {
  const SECTIONS_CONFIG = {
    marketing: {
      id: 'marketing',
      label: 'Marketing',
      scripts: [
        '/secciones/marketing/js/data-real.js',
        '/secciones/marketing/js/data-model.js',
        '/secciones/marketing/js/app.js'
      ],
      getApp: () => window.MarketingApp,
      getModel: () => window.MarketingModel
    },
    teamSales: {
      id: 'team-sales',
      label: 'Team Sales',
      scripts: [
        '/secciones/team-sales/js/data-real.js',
        '/secciones/team-sales/js/data-model.js',
        '/secciones/team-sales/js/app.js'
      ],
      getApp: () => window.TeamSalesApp,
      getModel: () => window.TeamSalesModel
    },
    fastgem: {
      id: 'fastgem',
      label: 'Fastgem',
      scripts: [
        '/secciones/fastgem/js/usa-geo.js',
        '/secciones/fastgem/js/city-cluster.js',
        '/secciones/fastgem/js/data-real.js',
        '/secciones/fastgem/js/data-model.js',
        '/secciones/fastgem/js/app.js'
      ],
      getApp: () => window.FastgemApp,
      getModel: () => window.FastgemModel
    },
    fastgemLeads: {
      id: 'fastgem-leads',
      label: 'Fastgem Leads',
      scripts: [
        '/secciones/fastgem/js/usa-geo.js',
        '/secciones/fastgem-leads/js/data-real.js',
        '/secciones/fastgem-leads/js/data-model.js',
        '/secciones/fastgem-leads/js/app.js'
      ],
      getApp: () => window.FastgemLeadsApp,
      getModel: () => window.FastgemLeadsModel
    },
    ringCentral: {
      id: 'ring-central',
      label: 'Ring Central',
      scripts: [
        '/secciones/ring-central/js/data-real.js',
        '/secciones/ring-central/js/data-model.js',
        '/secciones/ring-central/js/app.js'
      ],
      getApp: () => window.RingCentralApp,
      getModel: () => window.RingCentralModel
    },
    leadsMeta: {
      id: 'leads-meta',
      label: 'Leads Meta',
      scripts: [
        '/secciones/leads-meta/js/data-model.js',
        '/secciones/leads-meta/js/app.js'
      ],
      getApp: () => window.LeadsMetaApp,
      getModel: () => window.LeadsMetaModel
    }
  };

  const loadedScripts = new Set();
  const HUB_SCRIPT_VERSION = '1.41.126';
  let currentActiveTab = null;
  let loadSeq = 0;

  function loadScript(src) {
    if (loadedScripts.has(src)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src + (src.includes('?') ? '&' : '?') + 'v=' + HUB_SCRIPT_VERSION;
      s.async = false;
      s.onload = () => {
        loadedScripts.add(src);
        resolve();
      };
      s.onerror = (err) => {
        console.error('Error cargando módulo:', src, err);
        reject(err);
      };
      document.body.appendChild(s);
    });
  }

  function resizeAllCharts() {
    const root = document.getElementById('tabContent');
    if (!root) return;
    root.querySelectorAll('.chart').forEach((el) => {
      if (typeof el._rebuild === 'function') {
        el._rebuild();
      } else if (window.echarts) {
        const inst = window.echarts.getInstanceByDom(el);
        if (inst && !inst.isDisposed()) inst.resize();
      }
    });
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeAllCharts, 120);
  });

  async function loadSection(tabKey) {
    const cfg = SECTIONS_CONFIG[tabKey];
    if (!cfg) return false;

    const mySeq = ++loadSeq;
    if (window.Loader) Loader.show('Abriendo ' + cfg.label);

    try {
      // 1. Dispose previous charts if switching from another dynamic section
      if (currentActiveTab && currentActiveTab !== tabKey && SECTIONS_CONFIG[currentActiveTab]) {
        const prevApp = SECTIONS_CONFIG[currentActiveTab].getApp();
        if (prevApp && typeof prevApp.dispose === 'function') {
          try { prevApp.dispose(); } catch (e) { console.warn(e); }
        }
        const filters = document.getElementById('globalFilters');
        const subtabs = document.getElementById('subtabs');
        const content = document.getElementById('tabContent');
        const csv = document.getElementById('csvSlot');
        if (filters) filters.innerHTML = '';
        if (subtabs) { subtabs.innerHTML = ''; subtabs.style.display = ''; }
        if (content) content.innerHTML = '';
        if (csv) csv.innerHTML = '';
      }

      // 2. Load all scripts sequentially
      for (const src of cfg.scripts) {
        if (mySeq !== loadSeq) return false;
        if (!loadedScripts.has(src)) {
          await loadScript(src);
        }
      }
      if (mySeq !== loadSeq) return false;

      currentActiveTab = tabKey;
      const app = cfg.getApp();

      // 3. Ensure global Model reference points to this section
      if (cfg.getModel) {
        window.Model = cfg.getModel();
      }

      // Render / re-render section view
      if (app && typeof app.render === 'function') {
        await app.render();
      }
      if (mySeq !== loadSeq) return false;

      if (window.DashboardBuilder && typeof window.DashboardBuilder.applyInPlaceForTab === 'function') {
        window.DashboardBuilder.applyInPlaceForTab(tabKey);
      }

      // Ensure charts fit nicely
      setTimeout(resizeAllCharts, 100);
      return true;
    } catch (err) {
      console.error('Error cargando sección ' + tabKey + ':', err);
      return false;
    } finally {
      if (mySeq === loadSeq && window.Loader) {
        Loader.hide(0);
      }
    }
  }

  function refreshCurrentSection() {
    if (currentActiveTab && SECTIONS_CONFIG[currentActiveTab]) {
      const app = SECTIONS_CONFIG[currentActiveTab].getApp();
      if (app) {
        if (typeof app.refresh === 'function') {
          app.refresh();
        } else if (typeof app.render === 'function') {
          app.render();
        }
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = 'Vista actualizada · datos reales Looker';
          toast.classList.add('show');
          setTimeout(() => toast.classList.remove('show'), 2500);
        }
      }
    }
  }

  window.HubDashboardManager = {
    isDynamicTab: (tabKey) => !!SECTIONS_CONFIG[tabKey],
    loadSection,
    refreshCurrentSection,
    resizeAllCharts,
    getCurrentTab: () => currentActiveTab
  };
})();
