import { afterEach, describe, expect, it, vi } from 'vitest';
import { packPuzzlePointer } from './puzzleLoader';
import { createInitialGameState, expandTranscriptLine } from './gameEngine';
import {
  STORAGE_KEY,
  reconcileSchedule,
  readPersistedStore,
  loadHasSeenHowToPlay,
  loadOrCreateCaseState,
  recomputeStatsFromHistory,
  saveCaseState,
  saveHasSeenHowToPlay,
  subscribeToUtcMidnightRollover,
} from './storage';
import type { CaseHistoryEntry, DailyPuzzle } from '../types';

function makeMockPuzzle(
  dateKey = '2026-01-01',
  packed = packPuzzlePointer(6, 1, 189),
): DailyPuzzle {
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

describe('storage, dual streaks, & midnight rollover', () => {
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

  it('recomputes independent Episode Streak and Character Streak across consecutive and gapped dates', () => {
    const history: Record<string, CaseHistoryEntry> = {
      '2026-01-01': {
        dateKey: '2026-01-01',
        packedPuzzle: 6010189,
        episodeWon: true,
        attemptsUsed: 1,
        bonusOutcome: 'won',
      },
      '2026-01-02': {
        dateKey: '2026-01-02',
        packedPuzzle: 3040079,
        episodeWon: false, // Missed episode -> resets Episode Streak, but solved Bonus!
        attemptsUsed: 3,
        bonusOutcome: 'won',
      },
      '2026-01-03': {
        dateKey: '2026-01-03',
        packedPuzzle: 1030008,
        episodeWon: true,
        attemptsUsed: 2,
        bonusOutcome: 'won',
      },
    };

    const activeStats = recomputeStatsFromHistory(history, '2026-01-03');
    expect(activeStats.casesPlayed).toBe(3);
    expect(activeStats.episodesWon).toBe(2);
    expect(activeStats.episodeWinRate).toBe(67);
    expect(activeStats.currentEpisodeStreak).toBe(1);
    expect(activeStats.maxEpisodeStreak).toBe(1);
    expect(activeStats.bonusWon).toBe(3);
    expect(activeStats.bonusWinRate).toBe(100);
    expect(activeStats.currentCharacterStreak).toBe(3);
    expect(activeStats.maxCharacterStreak).toBe(3);
    expect(activeStats.guessDistribution).toEqual([1, 1, 0]);

    // If 2 days pass without playing (referenceTodayKey = 2026-01-05), active streaks expire to 0 while max stays 3
    const expiredStats = recomputeStatsFromHistory(history, '2026-01-05');
    expect(expiredStats.currentEpisodeStreak).toBe(0);
    expect(expiredStats.currentCharacterStreak).toBe(0);
    expect(expiredStats.maxCharacterStreak).toBe(3);
  });

  it('resets state if packedPuzzle changed while reconciling tampered phases deterministically', () => {
    const puzzleA = makeMockPuzzle('2026-01-01', packPuzzlePointer(6, 1, 7));
    const stateA = expandTranscriptLine(createInitialGameState(puzzleA), puzzleA, 'after');
    saveCaseState(stateA);

    const puzzleMigrated = makeMockPuzzle('2026-01-01', packPuzzlePointer(3, 4, 8));
    const fresh = loadOrCreateCaseState(puzzleMigrated);
    expect(fresh.afterCount).toBe(0);

    // Tampered state with winning episode attempt but no bonusGuess reconciles to 'bonus_round'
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
            bonusGuess: null,
            bonusOutcome: 'pending',
            phase: 'guessing_episode',
          },
        },
      }),
    );
    const reconciled = loadOrCreateCaseState(puzzleA);
    expect(reconciled.episodeOutcome).toBe('won');
    expect(reconciled.phase).toBe('bonus_round');
  });

  it('detects UTC midnight rollover via scheduled timer and window focus wake', () => {
    vi.useFakeTimers();
    let currentTime = new Date('2026-01-01T23:59:59.000Z');
    vi.setSystemTime(currentTime);

    const onRollover = vi.fn();
    const unsubscribe = subscribeToUtcMidnightRollover({
      activeDateKey: '2026-01-01',
      now: () => currentTime,
      onRollover,
    });

    currentTime = new Date('2026-01-02T00:00:00.100Z');
    vi.advanceTimersByTime(1100);
    expect(onRollover).toHaveBeenCalledWith('2026-01-02');
    unsubscribe();
  });
});

function win(dateKey: string, attemptsUsed = 1): CaseHistoryEntry {
  return { dateKey, packedPuzzle: 1010001, episodeWon: true, attemptsUsed, bonusOutcome: 'won' };
}

it('bridges both streaks by calendar date and expires only the active runs', () => {
  const first = '2026-01-01';
  const third = '2026-01-03';
  const gap = { [third]: win(third, 3), [first]: win(first) };
  expect(recomputeStatsFromHistory(gap, third).maxEpisodeStreak).toBe(1);
  const bridged = { ...gap, '2026-01-02': win('2026-01-02', 2) };
  expect(recomputeStatsFromHistory(bridged, third)).toMatchObject({
    casesPlayed: 3, episodesWon: 3, bonusWon: 3, guessDistribution: [1, 1, 1],
    currentEpisodeStreak: 3, currentCharacterStreak: 3,
    maxEpisodeStreak: 3, maxCharacterStreak: 3,
  });
  expect(recomputeStatsFromHistory(bridged, '2026-09-01')).toMatchObject({
    casesPlayed: 3, currentEpisodeStreak: 0, currentCharacterStreak: 0,
    maxEpisodeStreak: 3, maxCharacterStreak: 3,
  });
  expect(recomputeStatsFromHistory(gap, first).casesPlayed).toBe(1);
});

it('checks both maps across schedule wraparound without mutating the original store', () => {
  const a = '2026-01-01';
  const b = '2026-01-02';
  const c = '2026-01-03';
  const store = readPersistedStore(null);
  store.casesByDate[a] = createInitialGameState(makeMockPuzzle(a, 1010002));
  store.casesByDate[b] = createInitialGameState(makeMockPuzzle(b, 1010002));
  store.history = { [a]: win(a), [b]: win(b), [c]: win(c) };
  const next = reconcileSchedule(store, [1010001, 1010002]);
  expect(Object.keys(next.casesByDate)).toEqual([b]);
  expect(Object.keys(next.history)).toEqual([a, c]);
  expect(store.history[b]).toBeDefined();
});
