'use strict';

const { pool } = require('../../config/database');
const { createSongMaintenanceRepository } = require('../../repositories/song-maintenance');
const { createSongMaintenance } = require('../../services/song-maintenance');

const maintenance = createSongMaintenance({
  repository: createSongMaintenanceRepository(pool)
});

module.exports = { maintenance };
