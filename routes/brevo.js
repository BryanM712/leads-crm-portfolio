'use strict';

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authMiddleware, teamLeaderOrAdmin, adminOnly } = require('../middleware');
const brevoService = require('../services/brevo');

function constantTimeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Webhook receptor para eventos de Marketing/Transaccional de Brevo
 * (opened, click, hard_bounce, soft_bounce, unsubscribe, spam, delivered).
 * Si BREVO_WEBHOOK_SECRET está definido, exige ?secret=... o header x-brevo-secret.
 */
router.post('/webhook', async (req, res) => {
  try {
    const cfg = brevoService.getBrevoConfig();
    if (cfg.webhookSecret) {
      const incoming =
        req.headers['x-brevo-secret'] ||
        req.query.secret ||
        (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
      if (!constantTimeEquals(incoming, cfg.webhookSecret)) {
        return res.status(401).json({ success: false, error: 'Webhook secret inválido' });
      }
    }

    const recorded = await brevoService.recordWebhookEvent(pool, req.body);
    res.json({ success: true, recorded });
  } catch (err) {
    console.error('[BREVO WEBHOOK ERROR]', err.message);
    res.status(500).json({ success: false, error: 'Error procesando webhook de Brevo' });
  }
});

// GET /api/brevo/status — diagnóstico seguro (sin exponer secretos)
router.get('/status', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const cfg = brevoService.getBrevoConfig();
    const dbCfg = await brevoService.getDbConfig(pool);

    res.json({
      success: true,
      connection: {
        configured: cfg.configured,
        hasApiKey: cfg.hasApiKey,
        hasMcpToken: cfg.hasMcpToken,
        hasWebhookSecret: cfg.hasWebhookSecret,
        keyTypeHint: cfg.keyTypeHint,
        reason: cfg.reason,
        mcpEndpoint: cfg.mcpEndpoint
      },
      lastSyncAt: dbCfg.last_sync_at || null,
      lastSyncError: dbCfg.last_sync_error || null,
      accountSnapshot: dbCfg.account_snapshot || {}
    });
  } catch (err) {
    console.error('[BREVO /status ERROR]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/brevo/analytics — métricas unificadas de campañas, enlaces, costos y puente Postgres
router.get('/analytics', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const {
      from,
      to,
      prevFrom,
      prevTo,
      status = 'all',
      campaignIds = '',
      refresh = 'false'
    } = req.query;

    const cfg = brevoService.getBrevoConfig();
    let dbCfg = await brevoService.getDbConfig(pool);
    let liveError = null;
    let syncedNow = false;

    const lastSyncMs = dbCfg.last_sync_at ? new Date(dbCfg.last_sync_at).getTime() : 0;
    const isStale = !lastSyncMs || (Date.now() - lastSyncMs > 15 * 60 * 1000);

    if (cfg.configured && (refresh === 'true' || isStale)) {
      try {
        await brevoService.syncBrevoToDb(pool, { includeDetails: true, detailLimit: 8 });
        syncedNow = true;
        dbCfg = await brevoService.getDbConfig(pool);
      } catch (syncErr) {
        liveError = syncErr.message;
      }
    }

    const parsedIds = String(campaignIds || '')
      .split(',')
      .map(s => parseInt(s.trim(), 10))
      .filter(n => Number.isFinite(n) && n > 0);

    const analytics = await brevoService.buildEmailAnalytics(pool, {
      from: from || null,
      to: to || null,
      prevFrom: prevFrom || null,
      prevTo: prevTo || null,
      statusFilter: status,
      campaignIds: parsedIds
    });

    res.json({
      success: true,
      connection: {
        configured: cfg.configured,
        hasApiKey: cfg.hasApiKey,
        hasMcpToken: cfg.hasMcpToken,
        hasWebhookSecret: cfg.hasWebhookSecret,
        keyTypeHint: cfg.keyTypeHint,
        reason: cfg.reason,
        mcpEndpoint: cfg.mcpEndpoint
      },
      syncedNow,
      liveError,
      data: analytics
    });
  } catch (err) {
    console.error('[BREVO /analytics ERROR]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/brevo/campaigns/:id — detalle completo de enlaces/dispositivos/dominios
router.get('/campaigns/:id', authMiddleware, teamLeaderOrAdmin, async (req, res) => {
  try {
    const campaignId = parseInt(req.params.id, 10);
    if (!Number.isFinite(campaignId) || campaignId <= 0) {
      return res.status(400).json({ success: false, error: 'ID de campaña inválido' });
    }

    const cfg = brevoService.getBrevoConfig();
    if (cfg.configured) {
      try {
        const detail = await brevoService.syncCampaignDetails(pool, campaignId);
        return res.json({ success: true, source: 'live', campaign: detail });
      } catch (err) {
        // Fallback a caché si la petición en vivo falla o excede límite
        console.warn(`[BREVO /campaigns/${campaignId}] fallback caché:`, err.message);
      }
    }

    if (!pool) {
      const cached = brevoService.memoryStore.campaigns.get(campaignId);
      if (!cached) return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      return res.json({ success: true, source: 'cache', campaign: cached });
    }

    const dbRes = await pool.query('SELECT * FROM analisis_marketing.brevo_campaigns WHERE campaign_id = $1 LIMIT 1', [campaignId]);
    if (dbRes.rowCount === 0) return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
    res.json({ success: true, source: 'cache', campaign: dbRes.rows[0] });
  } catch (err) {
    console.error('[BREVO /campaigns/:id ERROR]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/brevo/sync — sincronización manual completa desde Brevo REST v3
router.post('/sync', authMiddleware, adminOnly, async (req, res) => {
  try {
    const detailLimit = Math.min(Math.max(0, parseInt(req.body && req.body.detailLimit, 10) || 12), 25);
    const result = await brevoService.syncBrevoToDb(pool, { includeDetails: true, detailLimit });
    res.json(result);
  } catch (err) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    res.status(status).json({
      success: false,
      code: err.code || err.brevoCode || 'brevo_sync_error',
      error: err.message
    });
  }
});

// POST /api/brevo/config — guarda costos del plan Brevo para calcular CPM, CPC y ROI
router.post('/config', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { monthly_plan_cost, extra_sms_cost, currency, plan_label } = req.body || {};
    const saved = await brevoService.saveCostConfig(pool, {
      monthly_plan_cost,
      extra_sms_cost,
      currency,
      plan_label
    });
    res.json({ success: true, config: saved });
  } catch (err) {
    console.error('[BREVO /config ERROR]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/brevo/sync-leads-fastgem — previsualiza o envía leads de Postgres leads_fastgem a Brevo
router.post('/sync-leads-fastgem', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { listId, newListName, workflowStatus, excludeBuyers = true, limit = 5000, dryRun = true } = req.body || {};
    const result = await brevoService.syncFastgemLeadsToBrevo(pool, {
      listId,
      newListName,
      workflowStatus,
      excludeBuyers,
      limit,
      dryRun
    });
    res.json({ success: true, ...result });
  } catch (err) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    res.status(status).json({
      success: false,
      code: err.code || err.brevoCode || 'brevo_leads_sync_error',
      error: err.message
    });
  }
});

module.exports = router;
