export const EPOCH_DATE_KEY = '2026-01-01';
export const MS_PER_UTC_DAY = 86_400_000;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates that a string is a real Gregorian calendar date in YYYY-MM-DD format.
 * Rejects impossible calendar dates such as "2026-02-29" or "2026-04-31".
 */
export function isValidDateKey(dateKey: string): boolean {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const verify = new Date(utcMs);
  return (
    verify.getUTCFullYear() === year &&
    verify.getUTCMonth() === month - 1 &&
    verify.getUTCDate() === day
  );
}

/**
 * Parses a validated YYYY-MM-DD calendar key into its UTC midnight timestamp (ms).
 * Throws a RangeError if the key is malformed or not a real calendar date.
 */
export function parseDateKeyToUtcMs(dateKey: string): number {
  if (!isValidDateKey(dateKey)) {
    throw new RangeError(`Invalid YYYY-MM-DD date key: "${dateKey}"`);
  }

  const [yearPart, monthPart, dayPart] = dateKey.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  return Date.UTC(year, month - 1, day);
}

/**
 * Formats a UTC millisecond timestamp into a canonical YYYY-MM-DD date key.
 */
export function formatUtcMsToDateKey(utcMs: number): string {
  if (!Number.isFinite(utcMs)) {
    throw new RangeError(`Expected finite UTC timestamp in ms, received: ${String(utcMs)}`);
  }

  const d = new Date(utcMs);
  const year = String(d.getUTCFullYear()).padStart(4, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns the canonical UTC calendar date key (YYYY-MM-DD) for a given Date instant.
 */
export function getUtcDateKey(date: Date = new Date()): string {
  return formatUtcMsToDateKey(date.getTime());
}

/**
 * Returns a YYYY-MM-DD date key projected into an explicit IANA timeZone (e.g. "America/New_York").
 */
export function getDateKeyInTimeZone(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new RangeError(`Unable to format date in timeZone "${timeZone}"`);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Adds an integer number of calendar days to a YYYY-MM-DD key using pure UTC day math,
 * remaining completely immune to local Daylight Saving Time 23h/25h transitions.
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError(`Expected integer deltaDays, received: ${String(deltaDays)}`);
  }
  const baseMs = parseDateKeyToUtcMs(dateKey);
  return formatUtcMsToDateKey(baseMs + deltaDays * MS_PER_UTC_DAY);
}

/**
 * Computes exact integer calendar days elapsed from `fromDateKey` to `toDateKey`
 * (`toDateKey - fromDateKey`).
 */
export function diffDateKeysInDays(fromDateKey: string, toDateKey: string): number {
  const fromMs = parseDateKeyToUtcMs(fromDateKey);
  const toMs = parseDateKeyToUtcMs(toDateKey);
  return Math.round((toMs - fromMs) / MS_PER_UTC_DAY);
}

/**
 * Chronological comparator for validated YYYY-MM-DD keys (-1, 0, or 1).
 */
export function compareDateKeys(a: string, b: string): -1 | 0 | 1 {
  const aMs = parseDateKeyToUtcMs(a);
  const bMs = parseDateKeyToUtcMs(b);
  if (aMs < bMs) return -1;
  if (aMs > bMs) return 1;
  return 0;
}

/**
 * Returns the 0-based day offset since EPOCH_DATE_KEY ("2026-01-01" -> 0).
 */
export function getDayOffsetFromEpoch(
  dateKey: string,
  epochDateKey: string = EPOCH_DATE_KEY,
): number {
  return diffDateKeysInDays(epochDateKey, dateKey);
}

/**
 * Returns the 1-based Precinct Case Number for a given date key ("2026-01-01" -> 1).
 */
export function getCaseNumberForDateKey(
  dateKey: string,
  epochDateKey: string = EPOCH_DATE_KEY,
): number {
  return getDayOffsetFromEpoch(dateKey, epochDateKey) + 1;
}

/**
 * Inverse of getCaseNumberForDateKey: converts a 1-based case number to its YYYY-MM-DD key.
 */
export function getDateKeyForCaseNumber(
  caseNumber: number,
  epochDateKey: string = EPOCH_DATE_KEY,
): string {
  if (!Number.isInteger(caseNumber) || caseNumber < 1) {
    throw new RangeError(`Case number must be a positive integer >= 1, received: ${String(caseNumber)}`);
  }
  return addDaysToDateKey(epochDateKey, caseNumber - 1);
}

/**
 * Formats a positive integer case number with leading hashtag and minimum 3-digit zero padding
 * (e.g. 1 -> "#001", 99 -> "#099", 1024 -> "#1024").
 */
export function formatCaseNumber(caseNumber: number): string {
  const normalized = Math.max(1, Math.trunc(caseNumber));
  return `#${String(normalized).padStart(3, '0')}`;
}

/**
 * Formats a YYYY-MM-DD key for human display (e.g. "Jan 1, 2026") anchored in UTC
 * so viewers west of UTC never see the previous calendar day.
 */
export function formatShortDateKey(dateKey: string, locale: string = 'en-US'): string {
  const utcMs = parseDateKeyToUtcMs(dateKey);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(utcMs));
}

/**
 * Enumerates every calendar date key chronologically from `startDateKey` to `endDateKey` inclusive.
 * Returns an empty array if `startDateKey > endDateKey`.
 */
export function enumerateDateKeysInclusive(startDateKey: string, endDateKey: string): string[] {
  const span = diffDateKeysInDays(startDateKey, endDateKey);
  if (span < 0) {
    return [];
  }
  const keys: string[] = [];
  for (let offset = 0; offset <= span; offset += 1) {
    keys.push(addDaysToDateKey(startDateKey, offset));
  }
  return keys;
}

/**
 * Computes milliseconds remaining until the next UTC midnight rollover (00:00:00.000Z).
 */
export function msUntilNextUtcMidnight(now: Date = new Date()): number {
  const currentMs = now.getTime();
  const nextMidnightMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  return Math.max(1, nextMidnightMs - currentMs);
}
