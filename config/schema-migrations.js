'use strict';

const SCHEMA_MIGRATIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INT NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`;

const SCHEMA_CONTRACTS = Object.freeze([
  {
    table: 'manual_contributions',
    columns: { id: 'int', author_name: 'varchar(80)', title: 'varchar(80)', created_at: 'timestamp' },
    indexes: [
      { name: 'PRIMARY', columns: ['id'], unique: true },
      { name: 'unique_manual_contribution', columns: ['author_name', 'title'], unique: true }
    ]
  },
  {
    table: 'feedbacks',
    columns: { contribution_title: 'varchar(80)' },
    indexes: []
  },
  {
    table: 'post_resolutions',
    columns: { post_id: 'int', outcome: "enum('found','returned','solved')", resolved_at: 'datetime' },
    indexes: [{ name: 'PRIMARY', columns: ['post_id'], unique: true }]
  },
  {
    table: 'schema_migrations',
    columns: { version: 'int', name: 'varchar(255)', applied_at: 'datetime' },
    indexes: [{ name: 'PRIMARY', columns: ['version'], unique: true }]
  },
  {
    table: 'slot_reservations',
    columns: { id: 'int', user_id: 'int', slot_id: 'int', reservation_date: 'date', status: "enum('confirmed','cancelled')", created_at: 'timestamp' },
    indexes: [
      { name: 'PRIMARY', columns: ['id'], unique: true },
      { name: 'unique_reservation', columns: ['user_id', 'slot_id', 'reservation_date'], unique: true },
      { name: 'idx_reservations_slot_date_status', columns: ['slot_id', 'reservation_date', 'status'] },
      { name: 'idx_reservations_user_slot_date_status', columns: ['user_id', 'slot_id', 'reservation_date', 'status'] }
    ]
  },
  {
    table: 'api_write_requests',
    columns: { user_id: 'int', scope: 'varchar(80)', request_key: 'varchar(128)', payload_hash: 'char(64)', response_status: 'int', response_body: 'json', created_at: 'datetime' },
    indexes: [
      { name: 'PRIMARY', columns: ['user_id', 'scope', 'request_key'], unique: true },
      { name: 'idx_write_created', columns: ['created_at'] }
    ]
  },
  {
    table: 'notification_outbox',
    columns: { id: 'bigint', dedupe_key: 'varchar(191)', recipient: 'varchar(255)', subject: 'varchar(500)', html: 'mediumtext', notification_type: 'varchar(50)', recipient_name: 'varchar(100)', status: "enum('pending','processing','sent','failed')", attempts: 'int', next_attempt_at: 'datetime', lease_until: 'datetime', claim_token: 'char(36)', last_error: 'varchar(500)', created_at: 'datetime', sent_at: 'datetime' },
    indexes: [
      { name: 'PRIMARY', columns: ['id'], unique: true },
      { name: 'dedupe_key', columns: ['dedupe_key'], unique: true },
      { name: 'idx_notification_outbox_status_next_attempt', columns: ['status', 'next_attempt_at'] },
      { name: 'idx_notification_outbox_lease_until', columns: ['lease_until'] }
    ]
  },
  {
    table: 'mp_sync_jobs',
    columns: { id: 'varchar(64)', owner_id: 'bigint', status: 'varchar(24)', payload: 'longtext', progress: 'longtext', result: 'longtext', error: 'text', lease_until: 'datetime', claim_token: 'char(36)', attempts: 'int', external_started_at: 'datetime', created_at: 'timestamp', updated_at: 'timestamp' },
    indexes: [
      { name: 'PRIMARY', columns: ['id'], unique: true },
      { name: 'idx_mp_sync_claim', columns: ['status', 'lease_until', 'created_at'] },
      { name: 'idx_mp_sync_owner_status', columns: ['owner_id', 'status'] }
    ]
  },
  {
    table: 'mp_sync_owners',
    columns: { owner_id: 'bigint', job_id: 'varchar(64)', created_at: 'timestamp' },
    indexes: [{ name: 'PRIMARY', columns: ['owner_id'], unique: true }]
  },
  {
    table: 'mp_sync_queue_guard',
    columns: { id: 'tinyint', created_at: 'timestamp' },
    indexes: [{ name: 'PRIMARY', columns: ['id'], unique: true }]
  },
  {
    table: 'mp_post_syncs',
    columns: { post_id: 'int', sync_job_id: 'varchar(64)', media_id: 'varchar(512)', synced_at: 'datetime' },
    indexes: [
      { name: 'PRIMARY', columns: ['post_id'], unique: true },
      { name: 'idx_mp_post_sync_job', columns: ['sync_job_id'] }
    ]
  }
]);

const SCHEMA_MIGRATIONS = Object.freeze([
  {
    version: 1,
    name: 'write-requests-outbox-and-reservations',
    async up(executor) {
      await executor.execute(`
        CREATE TABLE IF NOT EXISTS slot_reservations (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          slot_id INT NOT NULL,
          reservation_date DATE NOT NULL,
          status ENUM('confirmed', 'cancelled') NOT NULL DEFAULT 'confirmed',
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY unique_reservation (user_id, slot_id, reservation_date),
          INDEX idx_reservations_slot_date_status (slot_id, reservation_date, status),
          INDEX idx_reservations_user_slot_date_status (user_id, slot_id, reservation_date, status),
          CONSTRAINT fk_slot_reservations_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_slot_reservations_slot FOREIGN KEY (slot_id) REFERENCES song_slots(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      await executor.execute(`
        CREATE TABLE IF NOT EXISTS api_write_requests (
          user_id INT NOT NULL,
          scope VARCHAR(80) NOT NULL,
          request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
          payload_hash CHAR(64) CHARACTER SET ascii NOT NULL,
          response_status INT NULL,
          response_body JSON NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, scope, request_key),
          INDEX idx_write_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      await executor.execute(`
        CREATE TABLE IF NOT EXISTS notification_outbox (
          id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          dedupe_key VARCHAR(191) CHARACTER SET ascii NOT NULL UNIQUE,
          recipient VARCHAR(255) NOT NULL,
          subject VARCHAR(500) NOT NULL,
          html MEDIUMTEXT NOT NULL,
          notification_type VARCHAR(50) NOT NULL,
          recipient_name VARCHAR(100) NULL,
          status ENUM('pending', 'processing', 'sent', 'failed') NOT NULL DEFAULT 'pending',
          attempts INT NOT NULL DEFAULT 0,
          next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          lease_until DATETIME NULL,
          claim_token CHAR(36) NULL,
          last_error VARCHAR(500) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          sent_at DATETIME NULL,
          INDEX idx_notification_outbox_status_next_attempt (status, next_attempt_at),
          INDEX idx_notification_outbox_lease_until (lease_until)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    }
  },
  {
    version: 2,
    name: 'durable-mp-sync-jobs',
    async up(executor) {
      const { MP_SYNC_SCHEMA_SQL } = require('../services/mp-sync-jobs');
      for (const sql of MP_SYNC_SCHEMA_SQL) await executor.execute(sql);
      await executor.execute('INSERT IGNORE INTO mp_sync_queue_guard (id) VALUES (1)');
    }
  },
  {
    version: 3,
    name: 'track-mp-synced-posts',
    async up(executor) {
      const { MP_POST_SYNCS_SCHEMA_SQL } = require('../services/mp-post-syncs');
      await executor.execute(MP_POST_SYNCS_SCHEMA_SQL);
    }
  },
  {
    version: 4,
    name: 'post-resolution-results',
    async up(executor) {
      const { POST_RESOLUTIONS_SCHEMA_SQL } = require('../services/post-resolutions');
      await executor.execute(POST_RESOLUTIONS_SCHEMA_SQL);
    }
  },
  {
    version: 5,
    name: 'reviewed-feedback-contribution-title',
    async up(executor) {
      const [columns] = await executor.execute("SHOW COLUMNS FROM feedbacks LIKE 'contribution_title'");
      if (!columns.length) await executor.execute('ALTER TABLE feedbacks ADD COLUMN contribution_title VARCHAR(80) NULL');
    }
  },
  {
    version: 6,
    name: 'manual-contribution-wall-entries',
    async up(executor) {
      await executor.execute(`
        CREATE TABLE IF NOT EXISTS manual_contributions (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          author_name VARCHAR(80) NOT NULL,
          title VARCHAR(80) NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY unique_manual_contribution (author_name, title)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    }
  }
]);

function assertExecutor(executor) {
  if (!executor || typeof executor.execute !== 'function') {
    throw new TypeError('schema migration executor must provide execute(sql, params)');
  }
}

function contractError(message, table) {
  const error = new Error('SCHEMA_CONTRACT_MISMATCH: ' + message);
  error.code = 'SCHEMA_CONTRACT_MISMATCH';
  if (table) error.table = table;
  return error;
}

function normalizeType(type) {
  let value = String(type || '').trim().toLowerCase().replace(/\s*,\s*/g, ',');
  value = value.replace(/^(tinyint|smallint|mediumint|int|bigint)\(\d+\)( unsigned)?$/, '$1$2');
  return value;
}

function indexColumns(rows, keyName) {
  return rows
    .filter(row => String(row.Key_name || row.key_name || '') === keyName)
    .sort((a, b) => Number(a.Seq_in_index || a.seq_in_index) - Number(b.Seq_in_index || b.seq_in_index))
    .map(row => String(row.Column_name || row.column_name || '').toLowerCase());
}

function compatibleReservationStatusType(type) {
  const actual = normalizeType(type);
  const varchar = actual.match(/^varchar\((\d+)\)$/);
  if (varchar) return Number(varchar[1]) >= 'confirmed'.length;
  if (!/^enum\((?:'[a-z_]+')(?:,'[a-z_]+')*\)$/.test(actual)) return false;
  const values = [...actual.matchAll(/'([a-z_]+)'/g)].map(match => match[1]);
  return values.includes('confirmed') && values.includes('cancelled');
}

async function validateSchemaContracts(executor) {
  assertExecutor(executor);
  for (const contract of SCHEMA_CONTRACTS) {
    let columns;
    let indexes;
    let tableStatus;
    try {
      [columns] = await executor.execute(`SHOW COLUMNS FROM \`${contract.table}\``);
      [indexes] = await executor.execute(`SHOW INDEX FROM \`${contract.table}\``);
      [tableStatus] = await executor.execute(
        'SELECT ENGINE AS Engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
        [contract.table]
      );
    } catch (error) {
      if (error && error.code === 'SCHEMA_CONTRACT_MISMATCH') throw error;
      throw contractError(`${contract.table} 无法读取表结构：${error.message || error}`, contract.table);
    }
    const statusRows = Array.isArray(tableStatus) ? tableStatus : [];
    if (!statusRows.length || String(statusRows[0].Engine || statusRows[0].engine || '').toLowerCase() !== 'innodb') {
      throw contractError(`${contract.table} 存储引擎必须为 InnoDB`, contract.table);
    }
    const columnRows = Array.isArray(columns) ? columns : [];
    const columnMap = new Map(columnRows.map(row => [String(row.Field || row.field || '').toLowerCase(), row]));
    const missingColumns = Object.keys(contract.columns).filter(name => !columnMap.has(name));
    if (missingColumns.length) {
      throw contractError(`${contract.table} 缺少必需列：${missingColumns.join(', ')}`, contract.table);
    }
    for (const [name, expected] of Object.entries(contract.columns)) {
      const actual = columnMap.get(name);
      const reservationStatus = contract.table === 'slot_reservations' && name === 'status';
      const compatible = reservationStatus
        ? compatibleReservationStatusType(actual.Type || actual.type)
        : normalizeType(actual.Type || actual.type) === normalizeType(expected);
      if (!compatible) {
        const error = contractError(`${contract.table}.${name} 类型为 ${actual.Type || actual.type}，要求 ${expected}`, contract.table);
        error.actualType = normalizeType(actual.Type || actual.type);
        error.expectedType = normalizeType(expected);
        throw error;
      }
      if (reservationStatus) {
        const [unsupported] = await executor.execute("SELECT id FROM slot_reservations WHERE status IS NULL OR status NOT IN ('confirmed', 'cancelled') LIMIT 1");
        if (unsupported.length) {
          throw contractError('slot_reservations.status 存在不受支持的历史状态，要求 confirmed/cancelled', contract.table);
        }
      }
    }
    const indexRows = Array.isArray(indexes) ? indexes : [];
    for (const required of contract.indexes) {
      const equivalentName = [...new Set(indexRows.map(row => String(row.Key_name || row.key_name || '')))].find(name => {
        if (required.name === 'PRIMARY' && name !== 'PRIMARY') return false;
        if (JSON.stringify(indexColumns(indexRows, name)) !== JSON.stringify(required.columns)) return false;
        const row = indexRows.find(item => String(item.Key_name || item.key_name || '') === name);
        return !required.unique || Number(row.Non_unique ?? row.non_unique) === 0;
      });
      const chosenName = equivalentName || required.name;
      const rows = indexRows.filter(row => String(row.Key_name || row.key_name || '') === chosenName);
      const actualColumns = indexColumns(indexRows, chosenName);
      if (!rows.length || JSON.stringify(actualColumns) !== JSON.stringify(required.columns)) {
        throw contractError(`${contract.table}.${required.name} 索引列不匹配：实际 ${actualColumns.join(',') || '不存在'}，要求 ${required.columns.join(',')}`, contract.table);
      }
      if (required.unique && Number(rows[0].Non_unique ?? rows[0].non_unique) !== 0) {
        throw contractError(`${contract.table}.${required.name} 必须是唯一索引`, contract.table);
      }
    }
  }
}

async function runSchemaMigrations(executor) {
  assertExecutor(executor);
  await executor.execute(SCHEMA_MIGRATIONS_TABLE_SQL);
  const [rows] = await executor.execute(
    'SELECT version FROM schema_migrations ORDER BY version'
  );
  const applied = new Set((rows || []).map(row => Number(row.version)));

  for (const migration of SCHEMA_MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    await migration.up(executor);
    await executor.execute(
      'INSERT INTO schema_migrations (version, name) VALUES (?, ?)',
      [migration.version, migration.name]
    );
  }
  await validateSchemaContracts(executor);
}

module.exports = {
  SCHEMA_MIGRATIONS,
  SCHEMA_MIGRATIONS_TABLE_SQL,
  SCHEMA_CONTRACTS,
  validateSchemaContracts,
  runSchemaMigrations
};
