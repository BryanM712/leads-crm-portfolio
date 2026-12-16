'use strict';

/**
 * Servicio de integración con Brevo REST API v3 + caché/histórico en PostgreSQL.
 *
 * Usa fetch nativo de Node (sin dependencias externas adicionales para mantener
 * `npm ci --omit=dev` en Docker ligero) y soporta fallback en memoria cuando
 * PostgreSQL no está configurado localmente.
 */

const memoryStore = {
  campaigns: new Map(),
  lists: new Map(),
  events: [],
  config: {
    id: 1,
    monthly_plan_cost: 0,
    extra_sms_cost: 0,
    currency: 'USD',
    plan_label: '',
    account_snapshot: {},
    last_sync_at: null,
    last_sync_error: null
  }
};

function extractApiKeyFromMaybeBase64Json(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return '';
  if (raw.startsWith('xkeysib-') || raw.startsWith('xsmtpsib-')) return raw;
  if (raw.startsWith('eyJ')) {
    try {
      const decoded = Buffer.from(raw, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed && typeof parsed.api_key === 'string' && parsed.api_key.trim()) {
        return parsed.api_key.trim();
      }
    } catch (_) {}
  }
  return raw;
}

function getBrevoConfig() {
  const rawApiKey = (
    process.env.BREVO_API_KEY ||
    process.env.BREVO_V3_API_KEY ||
    process.env.BREVO_KEY ||
    ''
  ).trim();
  const rawMcpToken = (process.env.BREVO_MCP_TOKEN || '').trim();
  const webhookSecret = (process.env.BREVO_WEBHOOK_SECRET || '').trim();
  const baseUrl = (process.env.BREVO_API_BASE_URL || 'https://api.brevo.com/v3').replace(/\/$/, '');

  let apiKey = extractApiKeyFromMaybeBase64Json(rawApiKey);
  let decodedFromMcp = false;
  if (!apiKey && rawMcpToken) {
    const candidate = extractApiKeyFromMaybeBase64Json(rawMcpToken);
    if (candidate.startsWith('xkeysib-')) {
      apiKey = candidate;
      decodedFromMcp = true;
    }
  } else if (rawApiKey.startsWith('eyJ') && apiKey.startsWith('xkeysib-')) {
    decodedFromMcp = true;
  }

  let keyTypeHint = 'none';
  if (apiKey) {
    if (apiKey.startsWith('xkeysib-')) keyTypeHint = 'rest_v3';
    else if (apiKey.startsWith('xsmtpsib-')) keyTypeHint = 'smtp_key_not_rest';
    else keyTypeHint = 'custom_or_mcp';
  } else if (rawMcpToken) {
    keyTypeHint = 'mcp_only';
  }

  let reason = 'ready';
  if (!apiKey && rawMcpToken) reason = 'only_mcp_token_configured';
  else if (!apiKey) reason = 'missing_api_key';
  else if (keyTypeHint === 'smtp_key_not_rest') reason = 'smtp_key_instead_of_rest';

  return {
    configured: Boolean(apiKey),
    hasApiKey: Boolean(apiKey),
    hasMcpToken: Boolean(rawMcpToken),
    hasWebhookSecret: Boolean(webhookSecret),
    decodedFromMcp,
    keyTypeHint,
    reason,
    baseUrl,
    mcpEndpoint: 'https://mcp.brevo.com/v1/brevo/mcp',
    apiKey,
    mcpToken: rawMcpToken,
    webhookSecret
  };
}

async function brevoFetch(endpointPath, { method = 'GET', body, query, timeoutMs = 15000 } = {}) {
  const cfg = getBrevoConfig();
  if (!cfg.configured) {
    const err = new Error(
      cfg.reason === 'only_mcp_token_configured'
        ? 'Solo se encontró BREVO_MCP_TOKEN; la API REST de Brevo requiere BREVO_API_KEY estándar (xkeysib-...).'
        : 'BREVO_API_KEY no está configurada en las variables de entorno.'
    );
    err.statusCode = 424;
    err.code = cfg.reason;
    throw err;
  }

  const url = new URL(`${cfg.baseUrl}${endpointPath.startsWith('/') ? '' : '/'}${endpointPath}`);
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      'api-key': cfg.apiKey,
      Accept: 'application/json'
    };
    const init = { method, headers, signal: controller.signal };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    const res = await fetch(url.toString(), init);
    if (res.status === 204) return null;

    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch (_) {
      parsed = { raw: text };
    }

    if (!res.ok) {
      const msg = (parsed && parsed.message) || `Error HTTP ${res.status} de Brevo`;
      const err = new Error(msg);
      err.statusCode = res.status;
      err.brevoCode = parsed && parsed.code;
      const ipMatch = String(msg).match(/unrecognised IP address\s+([0-9]{1,3}(?:\.[0-9]{1,3}){3}|[0-9a-fA-F:]+)/i);
      if (res.status === 401 && ipMatch) {
        err.code = 'ip_not_authorized';
        err.blockedIp = ipMatch[1].replace(/[.:]+$/, '');
      } else if (res.status === 401 && !cfg.apiKey.startsWith('xkeysib-')) {
        err.code = 'invalid_or_mcp_key';
      }
      throw err;
    }

    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Tiempo de espera agotado consultando la API de Brevo');
      timeoutErr.statusCode = 504;
      timeoutErr.code = 'brevo_timeout';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toIsoOrNull(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function normalizeCampaignRow(c) {
  const ext = (c && c.statistics) || {};
  const g = (ext && ext.globalStats) || {};
  const listStats = Array.isArray(ext.campaignStats) ? ext.campaignStats : [];
  const sumFromLists = (key) => listStats.reduce((acc, item) => acc + (toNum(item[key]) || 0), 0);

  const subject = c.abTesting
    ? [c.subjectA, c.subjectB].filter(Boolean).join(' / ') || c.subject || ''
    : (c.subject || '');

  const sent = toNum(g.sent) > 0 ? toNum(g.sent) : sumFromLists('sent');
  const delivered = toNum(g.delivered) > 0 ? toNum(g.delivered) : sumFromLists('delivered');
  const viewed = toNum(g.viewed) > 0 ? toNum(g.viewed) : sumFromLists('viewed');
  const unique_views = toNum(g.uniqueViews) > 0 ? toNum(g.uniqueViews) : sumFromLists('uniqueViews');
  const trackable_views = toNum(g.trackableViews) > 0 ? toNum(g.trackableViews) : sumFromLists('trackableViews');
  const apple_mpp_opens = toNum(g.appleMppOpens) > 0 ? toNum(g.appleMppOpens) : sumFromLists('appleMppOpens');
  const clickers = toNum(g.clickers) > 0 ? toNum(g.clickers) : sumFromLists('clickers');
  const unique_clicks = toNum(g.uniqueClicks) > 0 ? toNum(g.uniqueClicks) : sumFromLists('uniqueClicks');
  const hard_bounces = toNum(g.hardBounces) > 0 ? toNum(g.hardBounces) : sumFromLists('hardBounces');
  const soft_bounces = toNum(g.softBounces) > 0 ? toNum(g.softBounces) : sumFromLists('softBounces');
  const unsubscriptions = toNum(g.unsubscriptions) > 0 ? toNum(g.unsubscriptions) : sumFromLists('unsubscriptions');
  const complaints = toNum(g.complaints) > 0 ? toNum(g.complaints) : sumFromLists('complaints');
  const deferred = toNum(g.deferred) > 0 ? toNum(g.deferred) : sumFromLists('deferred');
  const opens_rate = toNum(g.opensRate) > 0
    ? toNum(g.opensRate)
    : (delivered > 0 ? Number(((unique_views / delivered) * 100).toFixed(2)) : 0);

  return {
    campaign_id: Number(c.id),
    name: String(c.name || `Campaña #${c.id}`),
    subject: String(subject),
    status: String(c.status || 'draft'),
    type: String(c.type || 'classic'),
    sender_name: String((c.sender && c.sender.name) || ''),
    sender_email: String((c.sender && c.sender.email) || ''),
    sent_date: toIsoOrNull(c.sentDate),
    scheduled_at: toIsoOrNull(c.scheduledAt),
    created_at_brevo: toIsoOrNull(c.createdAt),
    modified_at_brevo: toIsoOrNull(c.modifiedAt),
    sent,
    delivered,
    viewed,
    unique_views,
    trackable_views,
    apple_mpp_opens,
    opens_rate,
    clickers,
    unique_clicks,
    hard_bounces,
    soft_bounces,
    unsubscriptions,
    complaints,
    deferred,
    remaining: toNum(ext.remaining),
    list_ids: Array.isArray(c.recipients && c.recipients.lists) ? c.recipients.lists : [],
    links_stats: ext.linksStats && typeof ext.linksStats === 'object' ? ext.linksStats : null,
    stats_by_device: ext.statsByDevice && typeof ext.statsByDevice === 'object' ? ext.statsByDevice : null,
    stats_by_domain: ext.statsByDomain && typeof ext.statsByDomain === 'object' ? ext.statsByDomain : null,
    stats_by_browser: ext.statsByBrowser && typeof ext.statsByBrowser === 'object' ? ext.statsByBrowser : null,
    utm_campaign: c.utmCampaignValue || c.utmCampaign || '',
    raw_data: c
  };
}

async function ensureBrevoTables(pool) {
  if (!pool) return;
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS analisis_marketing;

    CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_campaigns (
      campaign_id BIGINT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      subject VARCHAR(500),
      status VARCHAR(50),
      type VARCHAR(50),
      sender_name VARCHAR(255),
      sender_email VARCHAR(255),
      sent_date TIMESTAMP,
      scheduled_at TIMESTAMP,
      created_at_brevo TIMESTAMP,
      modified_at_brevo TIMESTAMP,
      sent BIGINT DEFAULT 0,
      delivered BIGINT DEFAULT 0,
      viewed BIGINT DEFAULT 0,
      unique_views BIGINT DEFAULT 0,
      trackable_views BIGINT DEFAULT 0,
      apple_mpp_opens BIGINT DEFAULT 0,
      opens_rate NUMERIC(7, 2) DEFAULT 0,
      clickers BIGINT DEFAULT 0,
      unique_clicks BIGINT DEFAULT 0,
      hard_bounces BIGINT DEFAULT 0,
      soft_bounces BIGINT DEFAULT 0,
      unsubscriptions BIGINT DEFAULT 0,
      complaints BIGINT DEFAULT 0,
      deferred BIGINT DEFAULT 0,
      remaining BIGINT DEFAULT 0,
      list_ids JSONB DEFAULT '[]'::jsonb,
      links_stats JSONB DEFAULT '{}'::jsonb,
      stats_by_device JSONB DEFAULT '{}'::jsonb,
      stats_by_domain JSONB DEFAULT '{}'::jsonb,
      stats_by_browser JSONB DEFAULT '{}'::jsonb,
      utm_campaign VARCHAR(255),
      raw_data JSONB DEFAULT '{}'::jsonb,
      synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_lists (
      list_id BIGINT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      folder_id BIGINT,
      unique_subscribers INTEGER DEFAULT 0,
      total_subscribers INTEGER DEFAULT 0,
      total_blacklisted INTEGER DEFAULT 0,
      synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_events (
      id SERIAL PRIMARY KEY,
      campaign_id BIGINT,
      campaign_name VARCHAR(255),
      email VARCHAR(255),
      event_type VARCHAR(60) NOT NULL,
      url TEXT,
      reason TEXT,
      tag VARCHAR(255),
      ts_event BIGINT,
      event_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      raw_payload JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS analisis_marketing.brevo_config (
      id INTEGER PRIMARY KEY DEFAULT 1,
      monthly_plan_cost NUMERIC(10, 2) DEFAULT 0,
      extra_sms_cost NUMERIC(10, 2) DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'USD',
      plan_label VARCHAR(120) DEFAULT '',
      account_snapshot JSONB DEFAULT '{}'::jsonb,
      last_sync_at TIMESTAMP,
      last_sync_error TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    INSERT INTO analisis_marketing.brevo_config (id, monthly_plan_cost, extra_sms_cost, currency, plan_label)
    VALUES (1, 0, 0, 'USD', '')
    ON CONFLICT (id) DO NOTHING;
  `);
}

async function fetchAllEmailCampaigns(maxPages = 4) {
  const all = [];
  const limit = 50;
  for (let page = 0; page < maxPages; page++) {
    const data = await brevoFetch('/emailCampaigns', {
      query: {
        limit,
        offset: page * limit,
        sort: 'desc',
        statistics: 'globalStats',
        excludeHtmlContent: true
      }
    });
    const batch = (data && Array.isArray(data.campaigns)) ? data.campaigns : [];
    all.push(...batch);
    const total = toNum(data && data.count);
    if (batch.length < limit || (total > 0 && all.length >= total)) break;
  }
  return all;
}

async function upsertCampaign(pool, row) {
  if (!pool) {
    const prev = memoryStore.campaigns.get(row.campaign_id) || {};
    memoryStore.campaigns.set(row.campaign_id, {
      ...prev,
      ...row,
      links_stats: row.links_stats || prev.links_stats || {},
      stats_by_device: row.stats_by_device || prev.stats_by_device || {},
      stats_by_domain: row.stats_by_domain || prev.stats_by_domain || {},
      stats_by_browser: row.stats_by_browser || prev.stats_by_browser || {},
      synced_at: new Date().toISOString()
    });
    return;
  }

  await pool.query(`
    INSERT INTO analisis_marketing.brevo_campaigns (
      campaign_id, name, subject, status, type, sender_name, sender_email,
      sent_date, scheduled_at, created_at_brevo, modified_at_brevo,
      sent, delivered, viewed, unique_views, trackable_views, apple_mpp_opens, opens_rate,
      clickers, unique_clicks, hard_bounces, soft_bounces, unsubscriptions, complaints, deferred, remaining,
      list_ids, links_stats, stats_by_device, stats_by_domain, stats_by_browser, utm_campaign, raw_data, synced_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,
      $12,$13,$14,$15,$16,$17,$18,
      $19,$20,$21,$22,$23,$24,$25,$26,
      $27::jsonb, COALESCE($28::jsonb, '{}'::jsonb), COALESCE($29::jsonb, '{}'::jsonb), COALESCE($30::jsonb, '{}'::jsonb), COALESCE($31::jsonb, '{}'::jsonb), $32, $33::jsonb, NOW()
    )
    ON CONFLICT (campaign_id) DO UPDATE SET
      name = EXCLUDED.name,
      subject = EXCLUDED.subject,
      status = EXCLUDED.status,
      type = EXCLUDED.type,
      sender_name = EXCLUDED.sender_name,
      sender_email = EXCLUDED.sender_email,
      sent_date = EXCLUDED.sent_date,
      scheduled_at = EXCLUDED.scheduled_at,
      created_at_brevo = EXCLUDED.created_at_brevo,
      modified_at_brevo = EXCLUDED.modified_at_brevo,
      sent = EXCLUDED.sent,
      delivered = EXCLUDED.delivered,
      viewed = EXCLUDED.viewed,
      unique_views = EXCLUDED.unique_views,
      trackable_views = EXCLUDED.trackable_views,
      apple_mpp_opens = EXCLUDED.apple_mpp_opens,
      opens_rate = EXCLUDED.opens_rate,
      clickers = EXCLUDED.clickers,
      unique_clicks = EXCLUDED.unique_clicks,
      hard_bounces = EXCLUDED.hard_bounces,
      soft_bounces = EXCLUDED.soft_bounces,
      unsubscriptions = EXCLUDED.unsubscriptions,
      complaints = EXCLUDED.complaints,
      deferred = EXCLUDED.deferred,
      remaining = EXCLUDED.remaining,
      list_ids = EXCLUDED.list_ids,
      links_stats = CASE WHEN $28::jsonb IS NOT NULL THEN $28::jsonb ELSE analisis_marketing.brevo_campaigns.links_stats END,
      stats_by_device = CASE WHEN $29::jsonb IS NOT NULL THEN $29::jsonb ELSE analisis_marketing.brevo_campaigns.stats_by_device END,
      stats_by_domain = CASE WHEN $30::jsonb IS NOT NULL THEN $30::jsonb ELSE analisis_marketing.brevo_campaigns.stats_by_domain END,
      stats_by_browser = CASE WHEN $31::jsonb IS NOT NULL THEN $31::jsonb ELSE analisis_marketing.brevo_campaigns.stats_by_browser END,
      utm_campaign = CASE WHEN COALESCE(EXCLUDED.utm_campaign, '') <> '' THEN EXCLUDED.utm_campaign ELSE analisis_marketing.brevo_campaigns.utm_campaign END,
      raw_data = EXCLUDED.raw_data,
      synced_at = NOW()
  `, [
    row.campaign_id, row.name, row.subject, row.status, row.type, row.sender_name, row.sender_email,
    row.sent_date, row.scheduled_at, row.created_at_brevo, row.modified_at_brevo,
    row.sent, row.delivered, row.viewed, row.unique_views, row.trackable_views, row.apple_mpp_opens, row.opens_rate,
    row.clickers, row.unique_clicks, row.hard_bounces, row.soft_bounces, row.unsubscriptions, row.complaints, row.deferred, row.remaining,
    JSON.stringify(row.list_ids || []),
    row.links_stats ? JSON.stringify(row.links_stats) : null,
    row.stats_by_device ? JSON.stringify(row.stats_by_device) : null,
    row.stats_by_domain ? JSON.stringify(row.stats_by_domain) : null,
    row.stats_by_browser ? JSON.stringify(row.stats_by_browser) : null,
    row.utm_campaign || '',
    JSON.stringify(row.raw_data || {})
  ]);
}

async function syncCampaignDetails(pool, campaignId) {
  const [detailLinks, detailDevice] = await Promise.all([
    brevoFetch(`/emailCampaigns/${campaignId}`, {
      query: { statistics: 'linksStats', excludeHtmlContent: true }
    }),
    brevoFetch(`/emailCampaigns/${campaignId}`, {
      query: { statistics: 'statsByDevice', excludeHtmlContent: true }
    }).catch(() => null)
  ]);

  const normalized = normalizeCampaignRow(detailLinks || {});
  if (detailDevice && detailDevice.statistics && detailDevice.statistics.statsByDevice) {
    normalized.stats_by_device = detailDevice.statistics.statsByDevice;
  }
  await upsertCampaign(pool, normalized);
  return normalized;
}

async function syncBrevoToDb(pool, { includeDetails = true, detailLimit = 10 } = {}) {
  if (pool) await ensureBrevoTables(pool);

  try {
    const [account, listsResp, campaignsRaw] = await Promise.all([
      brevoFetch('/account'),
      brevoFetch('/contacts/lists', { query: { limit: 50, offset: 0, sort: 'desc' } }).catch(() => ({ lists: [] })),
      fetchAllEmailCampaigns()
    ]);

    const normalizedCampaigns = campaignsRaw.map(normalizeCampaignRow);
    for (const c of normalizedCampaigns) {
      await upsertCampaign(pool, c);
    }

    if (includeDetails && detailLimit > 0) {
      const sentIds = normalizedCampaigns
        .filter(c => c.status === 'sent' || c.sent > 0)
        .slice(0, detailLimit)
        .map(c => c.campaign_id);

      for (const cid of sentIds) {
        try {
          await syncCampaignDetails(pool, cid);
        } catch (err) {
          if (err.statusCode === 429) break;
        }
      }
    }

    const lists = (listsResp && Array.isArray(listsResp.lists)) ? listsResp.lists : [];
    for (const l of lists) {
      const listRow = {
        list_id: Number(l.id),
        name: String(l.name || `Lista #${l.id}`),
        folder_id: l.folderId ? Number(l.folderId) : null,
        unique_subscribers: toNum(l.uniqueSubscribers),
        total_subscribers: toNum(l.totalSubscribers),
        total_blacklisted: toNum(l.totalBlacklisted)
      };
      if (!pool) {
        memoryStore.lists.set(listRow.list_id, { ...listRow, synced_at: new Date().toISOString() });
      } else {
        await pool.query(`
          INSERT INTO analisis_marketing.brevo_lists (list_id, name, folder_id, unique_subscribers, total_subscribers, total_blacklisted, synced_at)
          VALUES ($1, $2, $3, $4, $5, $6, NOW())
          ON CONFLICT (list_id) DO UPDATE SET
            name = EXCLUDED.name,
            folder_id = EXCLUDED.folder_id,
            unique_subscribers = EXCLUDED.unique_subscribers,
            total_subscribers = EXCLUDED.total_subscribers,
            total_blacklisted = EXCLUDED.total_blacklisted,
            synced_at = NOW()
        `, [listRow.list_id, listRow.name, listRow.folder_id, listRow.unique_subscribers, listRow.total_subscribers, listRow.total_blacklisted]);
      }
    }

    const sanitizedAccount = account ? {
      organization_id: account.organization_id || null,
      companyName: account.companyName || '',
      email: account.email || '',
      enterprise: Boolean(account.enterprise),
      plan: Array.isArray(account.plan) ? account.plan : [],
      planVerticals: Array.isArray(account.planVerticals) ? account.planVerticals : [],
      relayEnabled: Boolean(account.relay && account.relay.enabled),
      marketingAutomationEnabled: Boolean(account.marketingAutomation && account.marketingAutomation.enabled)
    } : {};

    if (!pool) {
      memoryStore.config.account_snapshot = sanitizedAccount;
      memoryStore.config.last_sync_at = new Date().toISOString();
      memoryStore.config.last_sync_error = null;
    } else {
      await pool.query(`
        INSERT INTO analisis_marketing.brevo_config (id, account_snapshot, last_sync_at, last_sync_error, updated_at)
        VALUES (1, $1::jsonb, NOW(), NULL, NOW())
        ON CONFLICT (id) DO UPDATE SET
          account_snapshot = EXCLUDED.account_snapshot,
          last_sync_at = NOW(),
          last_sync_error = NULL,
          updated_at = NOW()
      `, [JSON.stringify(sanitizedAccount)]);
    }

    return {
      success: true,
      syncedCampaigns: normalizedCampaigns.length,
      syncedLists: lists.length,
      lastSyncAt: new Date().toISOString(),
      account: sanitizedAccount
    };
  } catch (err) {
    if (!pool) {
      memoryStore.config.last_sync_error = err.message;
    } else {
      await pool.query(
        'UPDATE analisis_marketing.brevo_config SET last_sync_error = $1, updated_at = NOW() WHERE id = 1',
        [err.message]
      ).catch(() => {});
    }
    throw err;
  }
}

async function getDbConfig(pool) {
  if (!pool) return { ...memoryStore.config };
  await ensureBrevoTables(pool);
  const res = await pool.query('SELECT * FROM analisis_marketing.brevo_config WHERE id = 1 LIMIT 1');
  return res.rows[0] || { ...memoryStore.config };
}

async function saveCostConfig(pool, { monthly_plan_cost, extra_sms_cost, currency, plan_label }) {
  const planCost = Math.max(0, toNum(monthly_plan_cost));
  const smsCost = Math.max(0, toNum(extra_sms_cost));
  const curr = String(currency || 'USD').trim().toUpperCase().slice(0, 10) || 'USD';
  const lbl = String(plan_label || '').trim().slice(0, 120);

  if (!pool) {
    memoryStore.config.monthly_plan_cost = planCost;
    memoryStore.config.extra_sms_cost = smsCost;
    memoryStore.config.currency = curr;
    memoryStore.config.plan_label = lbl;
    return { ...memoryStore.config };
  }

  await ensureBrevoTables(pool);
  const res = await pool.query(`
    INSERT INTO analisis_marketing.brevo_config (id, monthly_plan_cost, extra_sms_cost, currency, plan_label, updated_at)
    VALUES (1, $1, $2, $3, $4, NOW())
    ON CONFLICT (id) DO UPDATE SET
      monthly_plan_cost = EXCLUDED.monthly_plan_cost,
      extra_sms_cost = EXCLUDED.extra_sms_cost,
      currency = EXCLUDED.currency,
      plan_label = EXCLUDED.plan_label,
      updated_at = NOW()
    RETURNING *
  `, [planCost, smsCost, curr, lbl]);
  return res.rows[0];
}

async function recordWebhookEvent(pool, payload) {
  const items = Array.isArray(payload) ? payload : [payload];
  let recorded = 0;

  for (const ev of items) {
    if (!ev || typeof ev !== 'object') continue;
    const eventType = String(ev.event || ev.eventName || 'unknown').toLowerCase().slice(0, 60);
    const campaignId = ev.camp_id ? Number(ev.camp_id) : (ev.campaign_id ? Number(ev.campaign_id) : null);
    const campaignName = ev.campaign_name ? String(ev.campaign_name).slice(0, 255) : null;
    const email = ev.email ? String(ev.email).trim().toLowerCase().slice(0, 255) : null;
    const url = ev.URL || ev.url || ev.link || null;
    const reason = ev.reason ? String(ev.reason) : null;
    const tag = ev.tag ? String(ev.tag).slice(0, 255) : null;
    const tsEvent = ev.ts_event || ev.ts ? Number(ev.ts_event || ev.ts) : null;
    const eventAt = tsEvent ? new Date(tsEvent * 1000).toISOString() : new Date().toISOString();

    if (!pool) {
      memoryStore.events.unshift({
        id: memoryStore.events.length + 1,
        campaign_id: campaignId,
        campaign_name: campaignName,
        email,
        event_type: eventType,
        url,
        reason,
        tag,
        ts_event: tsEvent,
        event_at: eventAt,
        raw_payload: ev
      });
      if (memoryStore.events.length > 200) memoryStore.events.length = 200;
      recorded++;
    } else {
      await ensureBrevoTables(pool);
      await pool.query(`
        INSERT INTO analisis_marketing.brevo_events
          (campaign_id, campaign_name, email, event_type, url, reason, tag, ts_event, event_at, raw_payload)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
      `, [campaignId, campaignName, email, eventType, url, reason, tag, tsEvent, eventAt, JSON.stringify(ev)]);
      recorded++;
    }
  }
  return recorded;
}

function getEffectiveDateStr(c) {
  const raw = c.sent_date || c.scheduled_at || c.created_at_brevo;
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  // Normalizar a zona Bogota (UTC-5) para empatar con el resto del HUB
  const bog = new Date(d.getTime() - 5 * 3600 * 1000);
  return bog.toISOString().split('T')[0];
}

function summarizeCampaigns(list, periodCostTotal) {
  let sent = 0, delivered = 0, viewed = 0, uniqueViews = 0, trackableViews = 0, appleMppOpens = 0;
  let clickers = 0, uniqueClicks = 0, hardBounces = 0, softBounces = 0, unsubscriptions = 0, complaints = 0, deferred = 0;

  for (const c of list) {
    sent += toNum(c.sent);
    delivered += toNum(c.delivered);
    viewed += toNum(c.viewed);
    uniqueViews += toNum(c.unique_views);
    trackableViews += toNum(c.trackable_views);
    appleMppOpens += toNum(c.apple_mpp_opens);
    clickers += toNum(c.clickers);
    uniqueClicks += toNum(c.unique_clicks);
    hardBounces += toNum(c.hard_bounces);
    softBounces += toNum(c.soft_bounces);
    unsubscriptions += toNum(c.unsubscriptions);
    complaints += toNum(c.complaints);
    deferred += toNum(c.deferred);
  }

  const bounces = hardBounces + softBounces;
  const cost = toNum(periodCostTotal);
  const deliveryRate = sent > 0 ? (delivered / sent) * 100 : 0;
  const openRate = delivered > 0 ? (uniqueViews / delivered) * 100 : 0;
  const realOpenRate = delivered > 0 ? (trackableViews / delivered) * 100 : 0;
  const ctr = delivered > 0 ? (uniqueClicks / delivered) * 100 : 0;
  const ctor = uniqueViews > 0 ? (uniqueClicks / uniqueViews) * 100 : 0;
  const bounceRate = sent > 0 ? (bounces / sent) * 100 : 0;
  const unsubRate = delivered > 0 ? (unsubscriptions / delivered) * 100 : 0;
  const spamRate = delivered > 0 ? (complaints / delivered) * 100 : 0;
  const cpmEmail = sent > 0 ? (cost / sent) * 1000 : 0;
  const costPerClick = uniqueClicks > 0 ? cost / uniqueClicks : 0;

  return {
    campaigns_count: list.length,
    sent,
    delivered,
    viewed,
    unique_views: uniqueViews,
    trackable_views: trackableViews,
    apple_mpp_opens: appleMppOpens,
    clickers,
    unique_clicks: uniqueClicks,
    hard_bounces: hardBounces,
    soft_bounces: softBounces,
    bounces,
    unsubscriptions,
    complaints,
    deferred,
    delivery_rate: Number(deliveryRate.toFixed(2)),
    open_rate: Number(openRate.toFixed(2)),
    real_open_rate: Number(realOpenRate.toFixed(2)),
    ctr: Number(ctr.toFixed(2)),
    ctor: Number(ctor.toFixed(2)),
    bounce_rate: Number(bounceRate.toFixed(2)),
    unsub_rate: Number(unsubRate.toFixed(2)),
    spam_rate: Number(spamRate.toFixed(3)),
    estimated_cost: Number(cost.toFixed(2)),
    cpm_email: Number(cpmEmail.toFixed(2)),
    cost_per_click: Number(costPerClick.toFixed(2))
  };
}

function buildDailyTimeline(campaigns, totalPeriodCost) {
  const map = {};
  const totalSentAll = campaigns.reduce((acc, c) => acc + toNum(c.sent), 0);

  for (const c of campaigns) {
    const dateStr = getEffectiveDateStr(c);
    if (!dateStr) continue;
    if (!map[dateStr]) {
      map[dateStr] = {
        date: dateStr,
        campaigns_count: 0,
        sent: 0,
        delivered: 0,
        unique_views: 0,
        viewed: 0,
        trackable_views: 0,
        apple_mpp_opens: 0,
        unique_clicks: 0,
        clickers: 0,
        bounces: 0,
        hard_bounces: 0,
        soft_bounces: 0,
        unsubscriptions: 0,
        complaints: 0,
        estimated_cost: 0,
        byEntity: {}
      };
    }

    const row = map[dateStr];
    const s = toNum(c.sent);
    const d = toNum(c.delivered);
    const uv = toNum(c.unique_views);
    const tv = toNum(c.trackable_views);
    const uc = toNum(c.unique_clicks);
    const hb = toNum(c.hard_bounces);
    const sb = toNum(c.soft_bounces);
    const un = toNum(c.unsubscriptions);
    const comp = toNum(c.complaints);
    const cCost = totalSentAll > 0 ? (totalPeriodCost * (s / totalSentAll)) : 0;

    row.campaigns_count += 1;
    row.sent += s;
    row.delivered += d;
    row.unique_views += uv;
    row.viewed += toNum(c.viewed);
    row.trackable_views += tv;
    row.apple_mpp_opens += toNum(c.apple_mpp_opens);
    row.unique_clicks += uc;
    row.clickers += toNum(c.clickers);
    row.hard_bounces += hb;
    row.soft_bounces += sb;
    row.bounces += hb + sb;
    row.unsubscriptions += un;
    row.complaints += comp;
    row.estimated_cost += cCost;

    const entName = c.name || `Campaña #${c.campaign_id}`;
    if (!row.byEntity[entName]) {
      row.byEntity[entName] = {
        sent: 0, delivered: 0, unique_views: 0, trackable_views: 0,
        unique_clicks: 0, bounces: 0, unsubscriptions: 0, estimated_cost: 0
      };
    }
    const er = row.byEntity[entName];
    er.sent += s;
    er.delivered += d;
    er.unique_views += uv;
    er.trackable_views += tv;
    er.unique_clicks += uc;
    er.bounces += hb + sb;
    er.unsubscriptions += un;
    er.estimated_cost += cCost;
  }

  for (const dateStr of Object.keys(map)) {
    const r = map[dateStr];
    r.open_rate = r.delivered > 0 ? (r.unique_views / r.delivered) * 100 : 0;
    r.real_open_rate = r.delivered > 0 ? (r.trackable_views / r.delivered) * 100 : 0;
    r.ctr = r.delivered > 0 ? (r.unique_clicks / r.delivered) * 100 : 0;
    r.ctor = r.unique_views > 0 ? (r.unique_clicks / r.unique_views) * 100 : 0;
    r.bounce_rate = r.sent > 0 ? (r.bounces / r.sent) * 100 : 0;
    r.unsub_rate = r.delivered > 0 ? (r.unsubscriptions / r.delivered) * 100 : 0;
    r.estimated_cost = Number(r.estimated_cost.toFixed(2));

    for (const ent of Object.keys(r.byEntity)) {
      const er = r.byEntity[ent];
      er.open_rate = er.delivered > 0 ? (er.unique_views / er.delivered) * 100 : 0;
      er.real_open_rate = er.delivered > 0 ? (er.trackable_views / er.delivered) * 100 : 0;
      er.ctr = er.delivered > 0 ? (er.unique_clicks / er.delivered) * 100 : 0;
      er.ctor = er.unique_views > 0 ? (er.unique_clicks / er.unique_views) * 100 : 0;
      er.bounce_rate = er.sent > 0 ? (er.bounces / er.sent) * 100 : 0;
      er.unsub_rate = er.delivered > 0 ? (er.unsubscriptions / er.delivered) * 100 : 0;
      er.estimated_cost = Number(er.estimated_cost.toFixed(2));
    }
  }

  return map;
}

async function getFastgemLeadsBridge(pool) {
  if (!pool) {
    return { available: false, total_rows: 0, valid_emails: 0, already_sold_emails: 0, ready_for_email: 0, top_statuses: [] };
  }
  try {
    const leadsRes = await pool.query(`
      SELECT
        COUNT(*)::int AS total_rows,
        COUNT(DISTINCT LOWER(TRIM(email))) FILTER (
          WHERE email IS NOT NULL AND TRIM(email) ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'
        )::int AS valid_emails
      FROM analisis_marketing.leads_fastgem
    `);

    const statusesRes = await pool.query(`
      SELECT COALESCE(NULLIF(TRIM(status), ''), 'Sin estado') AS status,
             COUNT(DISTINCT LOWER(TRIM(email)))::int AS emails
      FROM analisis_marketing.leads_fastgem
      WHERE email IS NOT NULL AND TRIM(email) ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 6
    `);

    let soldEmails = 0;
    try {
      const soldRes = await pool.query(`
        SELECT COUNT(DISTINCT LOWER(TRIM(l.email)))::int AS overlap
        FROM analisis_marketing.leads_fastgem l
        INNER JOIN analisis_marketing.fastgem f
          ON LOWER(TRIM(l.email)) = LOWER(TRIM(COALESCE(f.extra_data->>'Email', f.extra_data->>'email', '')))
        WHERE l.email IS NOT NULL AND TRIM(l.email) ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'
      `);
      soldEmails = toNum(soldRes.rows[0] && soldRes.rows[0].overlap);
    } catch (_) {}

    const totalRows = toNum(leadsRes.rows[0] && leadsRes.rows[0].total_rows);
    const validEmails = toNum(leadsRes.rows[0] && leadsRes.rows[0].valid_emails);

    return {
      available: true,
      total_rows: totalRows,
      valid_emails: validEmails,
      already_sold_emails: soldEmails,
      ready_for_email: Math.max(0, validEmails - soldEmails),
      top_statuses: statusesRes.rows
    };
  } catch (_) {
    return { available: false, total_rows: 0, valid_emails: 0, already_sold_emails: 0, ready_for_email: 0, top_statuses: [] };
  }
}

async function buildEmailAnalytics(pool, { from, to, prevFrom, prevTo, statusFilter = 'all', campaignIds = [] } = {}) {
  let campaigns = [];
  let lists = [];
  let recentEvents = [];
  const configRow = await getDbConfig(pool);

  if (!pool) {
    campaigns = Array.from(memoryStore.campaigns.values());
    lists = Array.from(memoryStore.lists.values());
    recentEvents = memoryStore.events.slice(0, 20);
  } else {
    await ensureBrevoTables(pool);
    const [cRes, lRes, eRes] = await Promise.all([
      pool.query('SELECT * FROM analisis_marketing.brevo_campaigns ORDER BY COALESCE(sent_date, scheduled_at, created_at_brevo) DESC NULLS LAST, campaign_id DESC'),
      pool.query('SELECT * FROM analisis_marketing.brevo_lists ORDER BY unique_subscribers DESC, list_id DESC'),
      pool.query('SELECT id, campaign_id, campaign_name, email, event_type, url, reason, tag, event_at FROM analisis_marketing.brevo_events ORDER BY event_at DESC, id DESC LIMIT 25')
    ]);
    campaigns = cRes.rows;
    lists = lRes.rows;
    recentEvents = eRes.rows;
  }

  const catalog = campaigns.map(c => ({
    id: Number(c.campaign_id),
    name: c.name,
    status: c.status,
    sent_date: getEffectiveDateStr(c)
  }));

  const matchesStaticFilters = (c) => {
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'active_queue') {
        if (!['queued', 'in_process', 'inProcess', 'in_review', 'inReview'].includes(c.status)) return false;
      } else if (c.status !== statusFilter) {
        return false;
      }
    }
    if (Array.isArray(campaignIds) && campaignIds.length > 0) {
      if (!campaignIds.includes(Number(c.campaign_id))) return false;
    }
    return true;
  };

  const filteredAll = campaigns.filter(matchesStaticFilters);

  const inRange = (c, startStr, endStr) => {
    const dStr = getEffectiveDateStr(c);
    if (!dStr) return false;
    if (startStr && dStr < startStr) return false;
    if (endStr && dStr > endStr) return false;
    return true;
  };

  const currentCampaigns = (from || to) ? filteredAll.filter(c => inRange(c, from, to)) : filteredAll;
  const prevCampaigns = (prevFrom && prevTo) ? filteredAll.filter(c => inRange(c, prevFrom, prevTo)) : [];

  const daysDiff = (s, e) => {
    if (!s || !e) return 30;
    const ms = Math.abs(new Date(e) - new Date(s));
    return Math.max(1, Math.round(ms / 86400000) + 1);
  };
  const monthlyCost = toNum(configRow.monthly_plan_cost) + toNum(configRow.extra_sms_cost);
  const currPeriodDays = daysDiff(from, to);
  const prevPeriodDays = (prevFrom && prevTo) ? daysDiff(prevFrom, prevTo) : currPeriodDays;
  const currProratedCost = monthlyCost > 0 ? (monthlyCost / 30) * currPeriodDays : 0;
  const prevProratedCost = monthlyCost > 0 ? (monthlyCost / 30) * prevPeriodDays : 0;

  const currentSummary = summarizeCampaigns(currentCampaigns, currProratedCost);
  const prevSummary = summarizeCampaigns(prevCampaigns, prevProratedCost);
  const timelineMap = buildDailyTimeline(currentCampaigns, currProratedCost);
  const prevTimelineMap = buildDailyTimeline(prevCampaigns, prevProratedCost);

  // Agregación de Top Links clicados y Dispositivos desde links_stats / stats_by_device
  const linksAgg = {};
  const deviceAgg = { desktop: 0, mobile: 0, tablet: 0, unknown: 0 };
  for (const c of currentCampaigns) {
    const ls = c.links_stats;
    if (ls && typeof ls === 'object') {
      for (const [url, clicks] of Object.entries(ls)) {
        linksAgg[url] = (linksAgg[url] || 0) + toNum(clicks);
      }
    }
    const dev = c.stats_by_device;
    if (dev && typeof dev === 'object') {
      for (const key of Object.keys(deviceAgg)) {
        if (dev[key]) {
          deviceAgg[key] += toNum(dev[key].clickers || dev[key].viewed || dev[key].uniqueViews);
        }
      }
    }
  }

  const totalLinkClicks = Object.values(linksAgg).reduce((a, b) => a + b, 0);
  const topLinks = Object.entries(linksAgg)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([url, clicks]) => ({
      url,
      clicks,
      share_pct: totalLinkClicks > 0 ? Number(((clicks / totalLinkClicks) * 100).toFixed(1)) : 0
    }));

  const acct = configRow.account_snapshot || {};
  const sendPlan = Array.isArray(acct.plan)
    ? (acct.plan.find(p => p.creditsType === 'sendLimit') || acct.plan[0] || null)
    : null;

  const totalContactsInLists = lists.reduce((acc, l) => acc + toNum(l.unique_subscribers), 0);
  const totalBlacklisted = lists.reduce((acc, l) => acc + toNum(l.total_blacklisted), 0);

  const leadsFastgemBridge = await getFastgemLeadsBridge(pool);

  const campaignsList = currentCampaigns.map(c => {
    const sent = toNum(c.sent);
    const deliv = toNum(c.delivered);
    const uv = toNum(c.unique_views);
    const tv = toNum(c.trackable_views);
    const uc = toNum(c.unique_clicks);
    const bounces = toNum(c.hard_bounces) + toNum(c.soft_bounces);
    return {
      id: Number(c.campaign_id),
      name: c.name,
      subject: c.subject,
      status: c.status,
      type: c.type,
      sender_email: c.sender_email,
      sent_date: getEffectiveDateStr(c),
      sent_at: c.sent_date || c.scheduled_at || c.created_at_brevo,
      sent,
      delivered: deliv,
      delivery_rate: sent > 0 ? Number(((deliv / sent) * 100).toFixed(1)) : 0,
      unique_views: uv,
      viewed: toNum(c.viewed),
      trackable_views: tv,
      apple_mpp_opens: toNum(c.apple_mpp_opens),
      open_rate: deliv > 0 ? Number(((uv / deliv) * 100).toFixed(1)) : toNum(c.opens_rate),
      real_open_rate: deliv > 0 ? Number(((tv / deliv) * 100).toFixed(1)) : 0,
      unique_clicks: uc,
      clickers: toNum(c.clickers),
      ctr: deliv > 0 ? Number(((uc / deliv) * 100).toFixed(2)) : 0,
      ctor: uv > 0 ? Number(((uc / uv) * 100).toFixed(2)) : 0,
      hard_bounces: toNum(c.hard_bounces),
      soft_bounces: toNum(c.soft_bounces),
      bounces,
      bounce_rate: sent > 0 ? Number(((bounces / sent) * 100).toFixed(2)) : 0,
      unsubscriptions: toNum(c.unsubscriptions),
      complaints: toNum(c.complaints),
      links_stats: c.links_stats || {},
      stats_by_device: c.stats_by_device || {},
      utm_campaign: c.utm_campaign || '',
      list_ids: Array.isArray(c.list_ids) ? c.list_ids : []
    };
  });

  return {
    summary: {
      current: currentSummary,
      previous: prevSummary,
      period_days: currPeriodDays,
      all_status_counts: {
        total: filteredAll.length,
        sent: filteredAll.filter(c => c.status === 'sent').length,
        draft: filteredAll.filter(c => c.status === 'draft').length,
        scheduled: filteredAll.filter(c => ['queued', 'in_process', 'inProcess'].includes(c.status)).length
      }
    },
    account: {
      company_name: acct.companyName || '',
      email: acct.email || '',
      remaining_credits: sendPlan ? toNum(sendPlan.credits) : null,
      plan_type: sendPlan ? sendPlan.type : null,
      plan_verticals: Array.isArray(acct.planVerticals) ? acct.planVerticals : [],
      configured_monthly_cost: toNum(configRow.monthly_plan_cost),
      configured_extra_sms_cost: toNum(configRow.extra_sms_cost),
      currency: configRow.currency || 'USD',
      plan_label: configRow.plan_label || (sendPlan ? sendPlan.type : '')
    },
    timelineMap,
    prevTimelineMap,
    campaigns: campaignsList,
    catalog,
    lists: lists.map(l => ({
      id: Number(l.list_id),
      name: l.name,
      unique_subscribers: toNum(l.unique_subscribers),
      total_subscribers: toNum(l.total_subscribers),
      total_blacklisted: toNum(l.total_blacklisted)
    })),
    audienceTotals: {
      lists_count: lists.length,
      total_subscribers: totalContactsInLists,
      total_blacklisted: totalBlacklisted
    },
    topLinks,
    deviceBreakdown: deviceAgg,
    recentEvents,
    leadsFastgemBridge,
    syncState: {
      lastSyncAt: configRow.last_sync_at || null,
      lastSyncError: configRow.last_sync_error || null
    }
  };
}

async function syncFastgemLeadsToBrevo(pool, { listId, newListName, workflowStatus, excludeBuyers = true, limit = 5000, dryRun = true } = {}) {
  if (!pool) {
    throw new Error('PostgreSQL no está conectado; no se puede leer analisis_marketing.leads_fastgem.');
  }

  const params = [];
  const whereParts = [
    "l.email IS NOT NULL",
    "TRIM(l.email) ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'"
  ];

  if (workflowStatus && workflowStatus !== 'all') {
    params.push(workflowStatus);
    whereParts.push(`LOWER(TRIM(COALESCE(l.status, ''))) = LOWER(TRIM($${params.length}))`);
  }

  if (excludeBuyers) {
    whereParts.push(`NOT EXISTS (
      SELECT 1 FROM analisis_marketing.fastgem f
      WHERE LOWER(TRIM(l.email)) = LOWER(TRIM(COALESCE(f.extra_data->>'Email', f.extra_data->>'email', '')))
    )`);
  }

  const maxLimit = Math.min(Math.max(1, Number(limit) || 5000), 25000);
  params.push(maxLimit);

  const sql = `
    SELECT DISTINCT ON (LOWER(TRIM(l.email)))
      LOWER(TRIM(l.email)) AS email,
      COALESCE(TRIM(l.first_name), '') AS first_name,
      COALESCE(TRIM(l.last_name), '') AS last_name,
      COALESCE(TRIM(l.mobile_phone), '') AS mobile_phone,
      COALESCE(TRIM(l.status), '') AS status,
      COALESCE(TRIM(l.campaign), '') AS campaign
    FROM analisis_marketing.leads_fastgem l
    WHERE ${whereParts.join(' AND ')}
    ORDER BY LOWER(TRIM(l.email)), l.created_date DESC NULLS LAST
    LIMIT $${params.length}
  `;

  const res = await pool.query(sql, params);
  const contacts = res.rows;

  if (dryRun) {
    return {
      dryRun: true,
      eligibleCount: contacts.length,
      excludeBuyers: Boolean(excludeBuyers),
      workflowStatus: workflowStatus || 'all'
    };
  }

  if (contacts.length === 0) {
    return { dryRun: false, eligibleCount: 0, imported: false, message: 'No hay contactos elegibles con los filtros actuales.' };
  }

  const payload = {
    jsonBody: contacts.map(c => ({
      email: c.email,
      attributes: {
        FNAME: c.first_name,
        LNAME: c.last_name,
        FIRSTNAME: c.first_name,
        LASTNAME: c.last_name,
        WORKFLOW_STATUS: c.status,
        SEGMENT_TAG: c.campaign
      }
    })),
    updateExistingContacts: true
  };

  if (listId) {
    payload.listIds = [Number(listId)];
  } else {
    payload.newList = { listName: String(newListName || `HUB_FASTGEM_${new Date().toISOString().split('T')[0]}`) };
  }

  const importRes = await brevoFetch('/contacts/import', { method: 'POST', body: payload, timeoutMs: 30000 });
  return {
    dryRun: false,
    eligibleCount: contacts.length,
    imported: true,
    processId: importRes && importRes.processId
  };
}

module.exports = {
  getBrevoConfig,
  brevoFetch,
  normalizeCampaignRow,
  ensureBrevoTables,
  syncBrevoToDb,
  syncCampaignDetails,
  getDbConfig,
  saveCostConfig,
  recordWebhookEvent,
  buildEmailAnalytics,
  syncFastgemLeadsToBrevo,
  memoryStore
};
