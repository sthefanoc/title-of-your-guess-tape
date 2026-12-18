import { describe, expect, it } from 'vitest';
import {
  EPOCH_DATE_KEY,
  addDaysToDateKey,
  compareDateKeys,
  diffDateKeysInDays,
  enumerateDateKeysInclusive,
  formatCaseNumber,
  formatShortDateKey,
  formatUtcMsToDateKey,
  getCaseNumberForDateKey,
  getDateKeyForCaseNumber,
  getDateKeyInTimeZone,
  getDayOffsetFromEpoch,
  getUtcDateKey,
  isValidDateKey,
  msUntilNextUtcMidnight,
  parseDateKeyToUtcMs,
} from './dateUtils';

describe('dateUtils', () => {
  it('validates genuine Gregorian YYYY-MM-DD keys and rejects impossible dates', () => {
    expect(isValidDateKey('2026-01-01')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true); // leap year
    expect(isValidDateKey('2026-02-29')).toBe(false); // non-leap year
    expect(isValidDateKey('2026-04-31')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-00-10')).toBe(false);
    expect(isValidDateKey('2026-1-1')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
  });

  it('round-trips date keys through UTC midnight timestamps without timezone drift', () => {
    const ms = parseDateKeyToUtcMs('2026-01-01');
    expect(ms).toBe(Date.UTC(2026, 0, 1));
    expect(formatUtcMsToDateKey(ms)).toBe('2026-01-01');
    expect(() => parseDateKeyToUtcMs('2026-02-30')).toThrow(RangeError);
  });

  it('computes Case #001 on launch epoch 2026-01-01 and handles multi-year offsets', () => {
    expect(getDayOffsetFromEpoch(EPOCH_DATE_KEY)).toBe(0);
    expect(getCaseNumberForDateKey('2026-01-01')).toBe(1);
    expect(getCaseNumberForDateKey('2026-01-02')).toBe(2);
    expect(getCaseNumberForDateKey('2026-12-31')).toBe(365);
    expect(getCaseNumberForDateKey('2027-01-01')).toBe(366);

    expect(getDateKeyForCaseNumber(1)).toBe('2026-01-01');
    expect(getDateKeyForCaseNumber(365)).toBe('2026-12-31');
    expect(() => getDateKeyForCaseNumber(0)).toThrow(RangeError);
  });

  it('remains completely immune to US and EU Daylight Saving Time transitions', () => {
    // US Spring Forward (March 8, 2026) & Fall Back (November 1, 2026)
    expect(addDaysToDateKey('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDaysToDateKey('2026-03-08', 1)).toBe('2026-03-09');
    expect(diffDateKeysInDays('2026-03-07', '2026-03-09')).toBe(2);

    expect(addDaysToDateKey('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDaysToDateKey('2026-11-01', 1)).toBe('2026-11-02');
    expect(diffDateKeysInDays('2026-10-31', '2026-11-02')).toBe(2);
    expect(() => addDaysToDateKey('2026-01-01', 1.5)).toThrow(RangeError);
  });

  it('formats short dates in UTC and zero-pads case numbers cleanly', () => {
    expect(formatShortDateKey('2026-01-01', 'en-US')).toBe('Jan 1, 2026');
    expect(formatCaseNumber(1)).toBe('#001');
    expect(formatCaseNumber(42)).toBe('#042');
    expect(formatCaseNumber(999)).toBe('#999');
    expect(formatCaseNumber(1000)).toBe('#1000');
  });

  it('projects instants into explicit IANA time zones accurately', () => {
    const instant = new Date('2026-05-10T02:30:00.000Z');
    expect(getUtcDateKey(instant)).toBe('2026-05-10');
    expect(getDateKeyInTimeZone(instant, 'America/New_York')).toBe('2026-05-09');
    expect(getDateKeyInTimeZone(instant, 'Asia/Tokyo')).toBe('2026-05-10');
  });

  it('compares and enumerates inclusive date key ranges', () => {
    expect(compareDateKeys('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareDateKeys('2026-01-02', '2026-01-02')).toBe(0);
    expect(compareDateKeys('2026-01-03', '2026-01-02')).toBe(1);

    expect(enumerateDateKeysInclusive('2026-01-01', '2026-01-04')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
    expect(enumerateDateKeysInclusive('2026-01-05', '2026-01-04')).toEqual([]);
  });

  it('calculates remaining milliseconds until next UTC midnight', () => {
    const oneMinuteBefore = new Date('2026-09-17T23:59:00.000Z');
    expect(msUntilNextUtcMidnight(oneMinuteBefore)).toBe(60_000);
  });
});
