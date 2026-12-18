import { afterEach, describe, expect, it, vi } from 'vitest';
import { packPuzzlePointer } from './puzzleLoader';
import { createInitialGameState, expandTranscriptLine } from './gameEngine';
import {
  STORAGE_KEY,
  loadHasSeenHowToPlay,
  loadOrCreateCaseState,
  saveCaseState,
  saveHasSeenHowToPlay,
  subscribeToUtcMidnightRollover,
} from './storage';
import type { DailyPuzzle } from '../types';

function makeMockPuzzle(dateKey = '2026-01-01', packed = packPuzzlePointer(6, 1, 189)): DailyPuzzle {
  const lines = Array.from({ length: 15 }, (_, index) => ({
    index,
    speaker: 'Holt',
    text: `Line ${index}`,
    scene: 0,
  }));

  return {
    dateKey,
    caseNumber: 1,
    scheduleIndex: 0,
    pointer: { packed, season: 6, episode: 1, lineIndex: 7 },
    metadata: {
      season: 6,
      episode: 1,
      code: 'S06E01',
      title: 'Honeymoon',
      airDate: '2019-01-10',
      director: 'Giovani Lampassi',
      writers: 'Neil Campbell',
      imdbRating: 8.4,
      lineCount: 15,
      speakerAttributionRate: 1,
    },
    lines,
    targetLine: lines[7]!,
    hasSpeakerAttribution: true,
  };
}

describe('storage & midnight rollover', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('persists and hydrates per-date CaseGameState and HowToPlay flag cleanly', () => {
    const puzzle = makeMockPuzzle('2026-01-01');
    let state = createInitialGameState(puzzle);
    state = expandTranscriptLine(state, puzzle, 'before');
    state = expandTranscriptLine(state, puzzle, 'after');

    expect(saveCaseState(state)).toBe(true);
    expect(saveHasSeenHowToPlay(true)).toBe(true);

    const hydrated = loadOrCreateCaseState(puzzle);
    expect(hydrated).toEqual(state);
    expect(loadHasSeenHowToPlay()).toBe(true);
  });

  it('resets state if packedPuzzle changed while surviving malformed JSON or throwing storage', () => {
    const puzzleA = makeMockPuzzle('2026-01-01', packPuzzlePointer(6, 1, 7));
    const stateA = expandTranscriptLine(createInitialGameState(puzzleA), puzzleA, 'after');
    saveCaseState(stateA);

    // Same dateKey with a migrated puzzle pointer gets a fresh state
    const puzzleMigrated = makeMockPuzzle('2026-01-01', packPuzzlePointer(3, 4, 8));
    const fresh = loadOrCreateCaseState(puzzleMigrated);
    expect(fresh.afterCount).toBe(0);
    expect(fresh.packedPuzzle).toBe(puzzleMigrated.pointer.packed);

    // Corrupted JSON falls back cleanly
    window.localStorage.setItem(STORAGE_KEY, '{corrupted-json');
    expect(loadOrCreateCaseState(puzzleA).beforeCount).toBe(0);

    // QuotaExceededError on setItem returns false without throwing
    const throwingStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('QuotaExceeded', 'QuotaExceededError');
      },
    };
    expect(saveCaseState(stateA, throwingStorage)).toBe(false);

    // Tampered inconsistent phase/outcome is reconciled deterministically from attempts
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        hasSeenHowToPlay: false,
        casesByDate: {
          '2026-01-01': {
            dateKey: '2026-01-01',
            packedPuzzle: puzzleA.pointer.packed,
            beforeCount: 0,
            afterCount: 0,
            revealHistory: [],
            attempts: [
              {
                season: 6,
                episode: 1,
                code: 'S06E01',
                title: 'Honeymoon',
                revealedCount: 1,
                seasonCorrect: true,
                episodeCorrect: true,
              },
            ],
            episodeOutcome: 'pending',
            phase: 'guessing_episode',
          },
        },
      }),
    );
    const reconciled = loadOrCreateCaseState(puzzleA);
    expect(reconciled.episodeOutcome).toBe('won');
    expect(reconciled.phase).toBe('completed');
  });

  it('detects UTC midnight rollover via scheduled timer', () => {
    vi.useFakeTimers();
    let currentTime = new Date('2026-01-01T23:59:58.000Z');
    vi.setSystemTime(currentTime);

    const onRollover = vi.fn();
    const unsubscribe = subscribeToUtcMidnightRollover({
      activeDateKey: '2026-01-01',
      now: () => currentTime,
      onRollover,
    });

    // Advance 1.5s -> still 2026-01-01
    currentTime = new Date('2026-01-01T23:59:59.500Z');
    vi.advanceTimersByTime(1500);
    expect(onRollover).not.toHaveBeenCalled();

    // Advance across 00:00:00.050Z -> triggers 2026-01-02
    currentTime = new Date('2026-01-02T00:00:00.100Z');
    vi.advanceTimersByTime(700);
    expect(onRollover).toHaveBeenCalledTimes(1);
    expect(onRollover).toHaveBeenCalledWith('2026-01-02');

    unsubscribe();
  });

  it('detects UTC midnight rollover immediately upon window focus wake after device sleep', () => {
    vi.useFakeTimers();
    let currentTime = new Date('2026-01-01T22:00:00.000Z');
    const onRollover = vi.fn();

    const unsubscribe = subscribeToUtcMidnightRollover({
      activeDateKey: '2026-01-01',
      now: () => currentTime,
      onRollover,
    });

    // Simulate laptop waking at 08:30 UTC the next day before throttled timers fire
    currentTime = new Date('2026-01-02T08:30:00.000Z');
    window.dispatchEvent(new Event('focus'));

    expect(onRollover).toHaveBeenCalledTimes(1);
    expect(onRollover).toHaveBeenCalledWith('2026-01-02');
    unsubscribe();
  });
});
