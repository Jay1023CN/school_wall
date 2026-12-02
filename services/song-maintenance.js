'use strict';
const { parseBoundedPositiveInt } = require('./number-utils');
const { getChinaDate, getChinaJsDayOfWeek, getChinaDayRange } = require('./date');

function createSongMaintenance({ repository, now = () => new Date(), logger = console }) {
  let stop = null;
  async function markDueApprovedSongsAsPlayed() { return 0; }

  let futureDatesTask = null;
  let futureDatesTimer = null;
  let stopFutureDatesMaintenance = null;
  const FUTURE_DATES_INITIAL_DELAY_MS = 5000;
  const FUTURE_DATES_REFRESH_MS = 60 * 60 * 1000;
  const FUTURE_DATES_RETRY_MS = 60 * 1000;

  async function populateFutureDates() {
    try {
      const todayNow = now();
      const { today, rangeEnd } = getChinaDayRange(todayNow);
      const [slots, dates] = await Promise.all([
        repository.findActiveSlots(today), repository.findFutureDates(today)
      ]);
      if (!slots.length) return true;

      const existing = new Set();
      const slotCapacityById = new Map();
      for (const date of dates) {
        existing.add(date.slot_id + '/' + date.play_date);
        if (!slotCapacityById.has(date.slot_id) && Number(date.manual_override) !== 1) {
          slotCapacityById.set(date.slot_id, parseBoundedPositiveInt(date.max_songs, 10, 100));
        }
      }

      const dateRows = [];
      for (let i = 0; i < 14; i++) {
        const dateStr = getChinaDate(i, todayNow);
        const weekday = getChinaJsDayOfWeek(dateStr);
        for (const slot of slots) {
          if (existing.has(slot.id + '/' + dateStr)) continue;
          const effectiveStartDate = slot.effective_start_date;
          if (effectiveStartDate && dateStr < effectiveStartDate) continue;
          if (slot.weekdays && !slot.weekdays.split(',').some(day => parseInt(day) === weekday)) continue;
          const capacity = Number(slot.max_songs) > 0
            ? parseBoundedPositiveInt(slot.max_songs, 10, 100) : slotCapacityById.get(slot.id) || 10;
          dateRows.push([slot.id, dateStr, capacity]);
        }
      }

      for (let start = 0; start < dateRows.length; start += 200) {
        const batch = dateRows.slice(start, start + 200);
        await repository.insertDates(batch);
      }
      if (Number(slots[0].has_expired_dates)) await repository.deleteExpiredDates(today);
      if (dates.length && dates[0].play_date >= rangeEnd) await repository.deleteUnusedDatesAfter(rangeEnd);
      return true;
    } catch (e) {
      logger.error('[时段] 自动补充日期失败:', e.message);
      return false;
    }
  }

  function ensureFutureDates() {
    if (!futureDatesTask) {
      futureDatesTask = populateFutureDates().finally(() => {
        futureDatesTask = null;
      });
    }
    return futureDatesTask;
  }

  function startFutureDatesMaintenance() {
    if (stopFutureDatesMaintenance) return stopFutureDatesMaintenance;
    let active = true;

    let run;
    const scheduleNext = delay => {
      if (!active) return;
      futureDatesTimer = setTimeout(run, delay);
      if (typeof futureDatesTimer.unref === 'function') futureDatesTimer.unref();
    };

    run = () => {
      futureDatesTimer = null;
      ensureFutureDates()
        .then(success => scheduleNext(success ? FUTURE_DATES_REFRESH_MS : FUTURE_DATES_RETRY_MS))
        .catch(error => {
          logger.error('[时段] 后台维护任务失败:', error.message);
          scheduleNext(FUTURE_DATES_RETRY_MS);
        });
    };

    scheduleNext(FUTURE_DATES_INITIAL_DELAY_MS);
    stopFutureDatesMaintenance = function stopMaintenance() {
      if (active) {
        active = false;
        clearTimeout(futureDatesTimer);
        futureDatesTimer = null;
        stopFutureDatesMaintenance = null;
      }
      return futureDatesTask || Promise.resolve();
    };
    return stopFutureDatesMaintenance;
  }

  function start() {
    if (stop) return stop;
    const stopDates = startFutureDatesMaintenance();
    let stopping;
    stop = () => {
      if (stopping) return stopping;
      stop = null;
      stopping = Promise.all([stopDates()]);
      return stopping;
    };
    return stop;
  }

  async function drain() {
    await Promise.all([futureDatesTask]);
  }

  return { ensureFutureDates, markDueApprovedSongsAsPlayed, start, drain };
}

module.exports = { createSongMaintenance };
