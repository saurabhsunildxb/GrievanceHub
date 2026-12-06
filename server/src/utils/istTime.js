const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+05:30

/**
 * Converts a Date (UTC instant) into an IST wall-clock Date object
 * whose UTC getters (getUTCFullYear, getUTCMonth, getUTCDate, getUTCDay, etc.)
 * represent IST calendar fields, independent of host OS/DB locale.
 */
function toISTParts(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(), // 0 = Sunday, 6 = Saturday
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
    isoDate: `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`,
  };
}

/**
 * Formats a Date (UTC instant) as an ISO-like string in IST (+05:30).
 */
function formatIST(date = new Date()) {
  const p = toISTParts(date);
  const hh = String(p.hours).padStart(2, '0');
  const mm = String(p.minutes).padStart(2, '0');
  const ss = String(p.seconds).padStart(2, '0');
  return `${p.isoDate}T${hh}:${mm}:${ss}+05:30`;
}

/**
 * Indian working-day rule:
 * - Sundays (dayOfWeek === 0) are non-working
 * - 2nd and 4th Saturdays of the month are non-working
 * - Configured database holidays (Set of 'YYYY-MM-DD' strings) are non-working
 */
function isIndianWorkingDay(date, holidayIsoSet = new Set()) {
  const { day, dayOfWeek, isoDate } = toISTParts(date);

  if (dayOfWeek === 0) {
    return false; // Sunday
  }

  if (dayOfWeek === 6) {
    const saturdayOrdinal = Math.ceil(day / 7);
    if (saturdayOrdinal === 2 || saturdayOrdinal === 4) {
      return false; // 2nd or 4th Saturday
    }
  }

  if (holidayIsoSet.has(isoDate)) {
    return false;
  }

  return true;
}

/**
 * Adds N Indian working days to a UTC instant, preserving IST time-of-day.
 */
function addIndianWorkingDays(startDate, workingDays, holidayIsoSet = new Set()) {
  const cursor = new Date(startDate.getTime());
  let remaining = workingDays;

  while (remaining > 0) {
    cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
    if (isIndianWorkingDay(cursor, holidayIsoSet)) {
      remaining -= 1;
    }
  }

  return cursor;
}

/**
 * Counts the number of Indian working days strictly after startDate up to and including endDate's IST calendar date.
 */
function countIndianWorkingDaysBetween(startDate, endDate, holidayIsoSet = new Set()) {
  if (endDate <= startDate) {
    return 0;
  }

  const startIso = toISTParts(startDate).isoDate;
  const endIso = toISTParts(endDate).isoDate;

  if (startIso === endIso) {
    return 0;
  }

  let count = 0;
  const cursor = new Date(startDate.getTime());

  while (toISTParts(cursor).isoDate < endIso) {
    cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
    if (isIndianWorkingDay(cursor, holidayIsoSet)) {
      count += 1;
    }
  }

  return count;
}

/**
 * Returns the effective SLA start instant in IST:
 * - If submitted on a non-working day OR at/after 18:00 IST,
 *   advances to 09:00:00 IST on the next Indian working day.
 * - Otherwise returns submittedAt as-is.
 */
function getEffectiveSlaStart(submittedAt, holidayIsoSet = new Set()) {
  const parts = toISTParts(submittedAt);
  const isAfterCutoff = parts.hours >= 18;
  const isWorking = isIndianWorkingDay(submittedAt, holidayIsoSet);

  if (isWorking && !isAfterCutoff) {
    return new Date(submittedAt.getTime());
  }

  // Start from IST midnight of submittedAt's IST calendar date, then advance until a working day
  const cursor = new Date(Date.UTC(parts.year, parts.month, parts.day, 3, 30, 0)); // 09:00 IST = 03:30 UTC
  do {
    cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
  } while (!isIndianWorkingDay(cursor, holidayIsoSet));

  return cursor;
}

module.exports = {
  IST_TIMEZONE,
  toISTParts,
  formatIST,
  isIndianWorkingDay,
  addIndianWorkingDays,
  countIndianWorkingDaysBetween,
  getEffectiveSlaStart,
};
