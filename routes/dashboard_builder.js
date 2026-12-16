const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authMiddleware, adminOnly, tieneRolAdmin } = require('../middleware');

let _builderTablesReady = false;

const DEFAULT_CATALOG_WIDGETS = [
  // ---- KPIs ----
  {
    title: 'Llamadas Contestadas (Answered)',
    widget_kind: 'kpi',
    source_cat: 'ringcentral',
    kpi_type_cat: 'llamadas',
    config_json: { metric: 'answered', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Productos / Ventas',
    widget_kind: 'kpi',
    source_cat: 'fastgem',
    kpi_type_cat: 'ventas',
    config_json: { metric: 'ventas', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Clientes Únicos',
    widget_kind: 'kpi',
    source_cat: 'fastgem',
    kpi_type_cat: 'ventas',
    config_json: { metric: 'clientes', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: '% Conversión Sales',
    widget_kind: 'kpi',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { metric: 'conv', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: '% Conversión Custom',
    widget_kind: 'kpi',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { metric: 'convCustom', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Duración Promedio Llamada',
    widget_kind: 'kpi',
    source_cat: 'ringcentral',
    kpi_type_cat: 'llamadas',
    config_json: { metric: 'aveCall', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Calls / Sales',
    widget_kind: 'kpi',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { metric: 'callsSales', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Ventas por Agente (RC)',
    widget_kind: 'kpi',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { metric: 'salesAgent', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Llamadas por Agente (RC)',
    widget_kind: 'kpi',
    source_cat: 'ringcentral',
    kpi_type_cat: 'llamadas',
    config_json: { metric: 'callsAgent', source: 'teamSales', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Inversión Total Ads',
    widget_kind: 'kpi',
    source_cat: 'marketing_ads',
    kpi_type_cat: 'costos',
    config_json: { metric: 'costo', source: 'marketing', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'CPA (Costo por Venta)',
    widget_kind: 'kpi',
    source_cat: 'marketing_ads',
    kpi_type_cat: 'costos',
    config_json: { metric: 'cpa', source: 'marketing', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Costo por Llamada',
    widget_kind: 'kpi',
    source_cat: 'marketing_ads',
    kpi_type_cat: 'costos',
    config_json: { metric: 'cpl', source: 'marketing', defaultW: 3, defaultH: 2 }
  },
  {
    title: 'Leads Meta (Resultados)',
    widget_kind: 'kpi',
    source_cat: 'leads_meta',
    kpi_type_cat: 'leads',
    config_json: { metric: 'leadsMeta', source: 'marketing', defaultW: 3, defaultH: 2 }
  },
  // ---- Gráficos ----
  {
    title: 'Evolución Ventas por Día',
    widget_kind: 'chart',
    source_cat: 'fastgem',
    kpi_type_cat: 'ventas',
    config_json: { chartType: 'area', metric: 'ventas', dimension: 'day', source: 'teamSales', defaultW: 6, defaultH: 5 }
  },
  {
    title: 'Evolución Answered por Día',
    widget_kind: 'chart',
    source_cat: 'ringcentral',
    kpi_type_cat: 'llamadas',
    config_json: { chartType: 'area', metric: 'answered', dimension: 'day', source: 'teamSales', defaultW: 6, defaultH: 5 }
  },
  {
    title: 'Conversión Diaria (Answered vs Ventas)',
    widget_kind: 'chart',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { chartType: 'combo', metric: 'answered', metric2: 'ventas', dimension: 'day', source: 'teamSales', defaultW: 8, defaultH: 5 }
  },
  {
    title: 'Participación Answered por Líder',
    widget_kind: 'chart',
    source_cat: 'ringcentral',
    kpi_type_cat: 'llamadas',
    config_json: { chartType: 'donut', metric: 'answered', dimension: 'leader', source: 'teamSales', defaultW: 6, defaultH: 5 }
  },
  {
    title: 'Participación Ventas por Líder',
    widget_kind: 'chart',
    source_cat: 'fastgem',
    kpi_type_cat: 'ventas',
    config_json: { chartType: 'donut', metric: 'ventas', dimension: 'leader', source: 'teamSales', defaultW: 6, defaultH: 5 }
  },
  {
    title: 'Top Líderes (Ranking)',
    widget_kind: 'table',
    source_cat: 'fastgem_rc',
    kpi_type_cat: 'eficiencia',
    config_json: { chartType: 'topLeaders', source: 'teamSales', defaultW: 6, defaultH: 5 }
  },
  {
    title: 'Inversión vs Ventas por Día',
    widget_kind: 'chart',
    source_cat: 'marketing_ads',
    kpi_type_cat: 'costos',
    config_json: { chartType: 'combo', metric: 'costo', metric2: 'ventas', dimension: 'day', source: 'marketing', defaultW: 8, defaultH: 5 }
  }
];

async function ensureBuilderTables() {
  if (_builderTablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.dashboard_pages (
      id SERIAL PRIMARY KEY,
      slug VARCHAR(100) UNIQUE NOT NULL,
      title VARCHAR(150) NOT NULL,
      icon VARCHAR(30) NOT NULL DEFAULT '📊',
      owner_id INTEGER,
      visibility VARCHAR(20) NOT NULL DEFAULT 'private',
      allowed_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      allowed_users JSONB NOT NULL DEFAULT '[]'::jsonb,
      data_scope VARCHAR(20) NOT NULL DEFAULT 'user_group',
      base_section_key VARCHAR(60),
      layout_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.dashboard_saved_widgets (
      id SERIAL PRIMARY KEY,
      title VARCHAR(150) NOT NULL,
      widget_kind VARCHAR(20) NOT NULL DEFAULT 'chart',
      source_cat VARCHAR(60) NOT NULL DEFAULT 'fastgem_rc',
      kpi_type_cat VARCHAR(60) NOT NULL DEFAULT 'eficiencia',
      config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      created_by INTEGER,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  const { rowCount } = await pool.query('SELECT 1 FROM public.dashboard_saved_widgets LIMIT 1');
  if (rowCount === 0) {
    for (const w of DEFAULT_CATALOG_WIDGETS) {
      await pool.query(
        `INSERT INTO public.dashboard_saved_widgets (title, widget_kind, source_cat, kpi_type_cat, config_json, is_system)
         VALUES ($1, $2, $3, $4, $5::jsonb, TRUE)`,
        [w.title, w.widget_kind, w.source_cat, w.kpi_type_cat, JSON.stringify(w.config_json)]
      );
    }
  }
  _builderTablesReady = true;
}

// GET /api/dashboard-builder/pages — Páginas visibles para el usuario actual
router.get('/pages', authMiddleware, async (req, res) => {
  try {
    await ensureBuilderTables();
    const r = await pool.query(`SELECT * FROM public.dashboard_pages ORDER BY id ASC`);
    const isAdmin = tieneRolAdmin(req.user);
    const uid = Number(req.user.id);
    const rol = String(req.user.rol || '').toLowerCase();

    const pages = r.rows.filter(p => {
      if (isAdmin) return true;
      if (p.visibility === 'public') return true;
      if (p.visibility === 'private') return Number(p.owner_id) === uid;
      if (p.visibility === 'roles') {
        const roles = Array.isArray(p.allowed_roles) ? p.allowed_roles.map(x => String(x).toLowerCase()) : [];
        return roles.includes(rol);
      }
      if (p.visibility === 'users') {
        const users = Array.isArray(p.allowed_users) ? p.allowed_users.map(Number) : [];
        return users.includes(uid);
      }
      return false;
    });

    res.json({ ok: true, pages });
  } catch (err) {
    console.error('[GET /dashboard-builder/pages]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/dashboard-builder/pages — Crear o clonar/personalizar una página
router.post('/pages', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureBuilderTables();
    const {
      title, icon = '📊', visibility = 'private',
      allowed_roles = [], allowed_users = [],
      data_scope = 'user_group', base_section_key = null,
      layout_json = []
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return res.status(400).json({ ok: false, error: 'El título es obligatorio' });

    const baseSlug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'pagina';
    const slug = `${baseSlug}_${Date.now().toString(36)}`;

    const r = await pool.query(
      `INSERT INTO public.dashboard_pages
         (slug, title, icon, owner_id, visibility, allowed_roles, allowed_users, data_scope, base_section_key, layout_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10::jsonb)
       RETURNING *`,
      [
        slug, cleanTitle, icon, req.user.id,
        visibility,
        JSON.stringify(Array.isArray(allowed_roles) ? allowed_roles : []),
        JSON.stringify(Array.isArray(allowed_users) ? allowed_users.map(Number) : []),
        data_scope === 'global' ? 'global' : 'user_group',
        base_section_key || null,
        JSON.stringify(Array.isArray(layout_json) ? layout_json : [])
      ]
    );
    res.json({ ok: true, page: r.rows[0] });
  } catch (err) {
    console.error('[POST /dashboard-builder/pages]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// PUT /api/dashboard-builder/pages/:id — Guardar layout o configuración de página
router.put('/pages/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureBuilderTables();
    const id = parseInt(req.params.id, 10);
    const {
      title, icon, visibility, allowed_roles, allowed_users, data_scope, layout_json
    } = req.body || {};

    const r = await pool.query(
      `UPDATE public.dashboard_pages SET
         title = COALESCE($1, title),
         icon = COALESCE($2, icon),
         visibility = COALESCE($3, visibility),
         allowed_roles = COALESCE($4::jsonb, allowed_roles),
         allowed_users = COALESCE($5::jsonb, allowed_users),
         data_scope = COALESCE($6, data_scope),
         layout_json = COALESCE($7::jsonb, layout_json),
         updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        title !== undefined ? String(title).trim() : null,
        icon !== undefined ? icon : null,
        visibility !== undefined ? visibility : null,
        allowed_roles !== undefined ? JSON.stringify(allowed_roles) : null,
        allowed_users !== undefined ? JSON.stringify(allowed_users.map(Number)) : null,
        data_scope !== undefined ? (data_scope === 'global' ? 'global' : 'user_group') : null,
        layout_json !== undefined ? JSON.stringify(layout_json) : null,
        id
      ]
    );
    if (!r.rowCount) return res.status(404).json({ ok: false, error: 'Página no encontrada' });
    res.json({ ok: true, page: r.rows[0] });
  } catch (err) {
    console.error('[PUT /dashboard-builder/pages/:id]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// DELETE /api/dashboard-builder/pages/:id
router.delete('/pages/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureBuilderTables();
    const id = parseInt(req.params.id, 10);
    await pool.query('DELETE FROM public.dashboard_pages WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /dashboard-builder/pages/:id]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/dashboard-builder/catalog — Catálogo de KPIs y Gráficos (doble categorización)
router.get('/catalog', authMiddleware, async (req, res) => {
  try {
    await ensureBuilderTables();
    const r = await pool.query(`SELECT * FROM public.dashboard_saved_widgets ORDER BY is_system DESC, id DESC`);
    res.json({ ok: true, widgets: r.rows });
  } catch (err) {
    console.error('[GET /dashboard-builder/catalog]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/dashboard-builder/catalog — Guardar nuevo KPI o Gráfico reutilizable
router.post('/catalog', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureBuilderTables();
    const {
      title, widget_kind = 'chart', source_cat = 'fastgem_rc', kpi_type_cat = 'eficiencia', config_json = {}
    } = req.body || {};
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return res.status(400).json({ ok: false, error: 'Título obligatorio' });
    const r = await pool.query(
      `INSERT INTO public.dashboard_saved_widgets (title, widget_kind, source_cat, kpi_type_cat, config_json, is_system, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, FALSE, $6)
       RETURNING *`,
      [cleanTitle, widget_kind, source_cat, kpi_type_cat, JSON.stringify(config_json), req.user.id]
    );
    res.json({ ok: true, widget: r.rows[0] });
  } catch (err) {
    console.error('[POST /dashboard-builder/catalog]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// DELETE /api/dashboard-builder/catalog/:id
router.delete('/catalog/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await ensureBuilderTables();
    const id = parseInt(req.params.id, 10);
    await pool.query('DELETE FROM public.dashboard_saved_widgets WHERE id = $1 AND is_system = FALSE', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /dashboard-builder/catalog/:id]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
