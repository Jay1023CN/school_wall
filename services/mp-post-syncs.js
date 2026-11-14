'use strict';

const MP_POST_SYNCS_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS mp_post_syncs (
  post_id INT NOT NULL PRIMARY KEY,
  sync_job_id VARCHAR(64) NOT NULL,
  media_id VARCHAR(512) NOT NULL,
  synced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mp_post_sync_job (sync_job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

function normalizePostIds(value) {
  const input = value == null ? [] : value;
  if (!Array.isArray(input) || input.length > 100) return { ok: false, ids: [] };

  const ids = [];
  const seen = new Set();
  for (const item of input) {
    const raw = typeof item === 'number' ? String(item) : String(item || '');
    if (!/^\d+$/.test(raw)) return { ok: false, ids: [] };
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, ids: [] };
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return { ok: true, ids };
}

async function recordSyncedPosts(db, postIds, syncJobId, mediaId) {
  const normalized = normalizePostIds(postIds);
  if (!normalized.ok) throw new TypeError('公众号同步帖子 ID 无效');
  if (!normalized.ids.length) return { affected: 0 };
  if (!db || typeof db.execute !== 'function') throw new TypeError('数据库连接不可用');

  const jobId = String(syncJobId || '').trim();
  const externalMediaId = String(mediaId || '').trim();
  if (!jobId || !externalMediaId) throw new TypeError('公众号草稿标识缺失');

  const values = normalized.ids.map(() => '(?, ?, ?, NOW())').join(', ');
  const params = normalized.ids.flatMap(postId => [postId, jobId, externalMediaId]);
  const [result] = await db.execute(
    `INSERT INTO mp_post_syncs (post_id, sync_job_id, media_id, synced_at)
     VALUES ${values}
     ON DUPLICATE KEY UPDATE sync_job_id = VALUES(sync_job_id), media_id = VALUES(media_id), synced_at = NOW()`,
    params
  );
  return { affected: Number(result && result.affectedRows) || 0 };
}

module.exports = {
  MP_POST_SYNCS_SCHEMA_SQL,
  normalizePostIds,
  recordSyncedPosts
};
