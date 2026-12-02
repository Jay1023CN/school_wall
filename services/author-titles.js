'use strict';

const { pool } = require('../config/database');

async function readAuthorTitles(authorIds, format = 'profile') {
  const ids = [...new Set(authorIds.filter(Boolean))];
  const grouped = new Map();
  if (!ids.length) return grouped;

  const profile = format === 'profile';
  const slots = ids.map(() => '?').join(',');
  const [rows] = await pool.execute(`
    SELECT utr.user_id, ut.id, ut.icon, ut.title_name, ut.title_color, ut.title_bg
    FROM user_title_relations utr
    JOIN user_titles ut ON utr.title_id = ut.id
    WHERE utr.user_id IN (${slots})
    ORDER BY ut.sort_order DESC, ut.id ASC
    ${profile && ids.length === 1 ? 'LIMIT 5' : ''}
  `, ids);

  for (const { user_id, id, icon, title_name, title_color, title_bg } of rows) {
    if (!grouped.has(user_id)) grouped.set(user_id, []);
    const titles = grouped.get(user_id);
    if (profile && titles.length >= 5) continue;
    const title = { icon, title_name, title_color, title_bg };
    if (!profile) title.id = id;
    titles.push(title);
  }
  return grouped;
}

async function readProfileTitles(userId) {
  const titles = await readAuthorTitles([userId]);
  return titles.get(userId) || [];
}

module.exports = { readAuthorTitles, readProfileTitles };
