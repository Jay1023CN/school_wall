'use strict';

const { pool } = require('../config/database');

const RETENTION_SETTING_KEY = 'post_view_retention';
const DEFAULT_RETENTION_DAYS = 30;
const MIN_RETENTION_DAYS = 1;
const MAX_RETENTION_DAYS = 36500;
const RETENTION_SCHEDULE = 'server-local-03:00-and-startup';

function defaultRetentionConfig(extra) {
  return Object.assign({
    enabled: true,
    days: DEFAULT_RETENTION_DAYS,
    valid: true,
    configured: false
  }, extra || {});
}

function disabledRetentionConfig(extra) {
  return Object.assign({
    enabled: false,
    days: DEFAULT_RETENTION_DAYS,
    valid: false,
    configured: true
  }, extra || {});
}

function parseRetentionConfig(value) {
  if (value === undefined) {
    return defaultRetentionConfig();
  }

  if (value === null || value === '') {
    return disabledRetentionConfig({ reason: 'invalid-value' });
  }

  let parsed;
  try {
    parsed = typeof value === 'string' || Buffer.isBuffer(value)
      ? JSON.parse(String(value))
      : value;
  } catch (_) {
    return disabledRetentionConfig({ reason: 'invalid-json' });
  }

  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object'
    || typeof parsed.enabled !== 'boolean'
    || !Number.isInteger(parsed.days)
    || parsed.days < MIN_RETENTION_DAYS
    || parsed.days > MAX_RETENTION_DAYS) {
    return disabledRetentionConfig({ reason: 'invalid-value' });
  }

  return {
    enabled: parsed.enabled,
    days: parsed.days,
    valid: true,
    configured: true
  };
}

function validateRetentionInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || typeof input.enabled !== 'boolean'
    || !Number.isInteger(input.days)
    || input.days < MIN_RETENTION_DAYS
    || input.days > MAX_RETENTION_DAYS) {
    return null;
  }
  return { enabled: input.enabled, days: input.days };
}

async function getPostViewRetention(db) {
  db = db || pool;
  const [rows] = await db.execute(
    'SELECT config_value FROM settings WHERE config_key = ? LIMIT 1',
    [RETENTION_SETTING_KEY]
  );
  if (!rows || rows.length === 0) return defaultRetentionConfig();
  if (!rows[0] || !Object.prototype.hasOwnProperty.call(rows[0], 'config_value')) {
    return disabledRetentionConfig({ reason: 'invalid-row' });
  }
  return parseRetentionConfig(rows[0].config_value);
}

async function savePostViewRetention(input, db) {
  db = db || pool;
  const config = validateRetentionInput(input);
  if (!config) {
    const error = new Error('浏览记录保留配置无效');
    error.code = 'INVALID_POST_VIEW_RETENTION';
    throw error;
  }
  const value = JSON.stringify(config);
  await db.execute(
    'INSERT INTO settings (config_key, config_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE config_value = ?',
    [RETENTION_SETTING_KEY, value, value]
  );
  return Object.assign({ valid: true, configured: true }, config);
}

module.exports = {
  RETENTION_SETTING_KEY,
  DEFAULT_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
  MAX_RETENTION_DAYS,
  RETENTION_SCHEDULE,
  parseRetentionConfig,
  validateRetentionInput,
  getPostViewRetention,
  savePostViewRetention
};
