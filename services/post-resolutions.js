'use strict';

const OUTCOMES = Object.freeze({
  help: ['solved'],
  lost_found: ['found', 'returned']
});

const POST_RESOLUTIONS_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS post_resolutions (
    post_id INT NOT NULL PRIMARY KEY,
    outcome ENUM('found', 'returned', 'solved') NOT NULL,
    resolved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_post_resolutions_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`;

function supportsResolution(category) {
  return Object.prototype.hasOwnProperty.call(OUTCOMES, category);
}

function acceptsOutcome(category, outcome) {
  return supportsResolution(category) && (outcome === 'open' || OUTCOMES[category].includes(outcome));
}

module.exports = { POST_RESOLUTIONS_SCHEMA_SQL, supportsResolution, acceptsOutcome };
