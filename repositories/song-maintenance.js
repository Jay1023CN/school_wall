'use strict';

function createSongMaintenanceRepository(db) {
  return {
    async findActiveSlots(today) {
      const [slots] = await db.execute(
        'SELECT time_slots.*, EXISTS(SELECT 1 FROM slot_dates WHERE play_date < ?) AS has_expired_dates ' +
        'FROM time_slots WHERE is_active = 1 ORDER BY id', [today]);
      return slots;
    },
    async findFutureDates(today) {
      const [rows] = await db.execute(
        'SELECT slot_id, max_songs, manual_override, play_date FROM slot_dates WHERE play_date >= ? ORDER BY play_date DESC, id DESC', [today]);
      return rows;
    },
    async insertDates(batch) {
      const placeholders = batch.map(() => '(?, ?, ?)').join(', ');
      const [result] = await db.execute(
        `INSERT IGNORE INTO slot_dates (slot_id, play_date, max_songs) VALUES ${placeholders}`, batch.flat());
      return result.affectedRows || 0;
    },
    async deleteExpiredDates(today) {
      await db.execute('DELETE FROM slot_dates WHERE play_date < ?', [today]);
    },
    async deleteUnusedDatesAfter(rangeEnd) {
      await db.execute(
        'DELETE sd FROM slot_dates sd LEFT JOIN song_requests sr ON sd.id = sr.slot_date_id AND sr.status IN ("pending","approved") ' +
        'WHERE sd.play_date >= ? AND sr.id IS NULL', [rangeEnd]);
    }
  };
}

module.exports = { createSongMaintenanceRepository };
