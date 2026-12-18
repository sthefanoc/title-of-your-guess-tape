import type {
  BonusOutcome,
  CaseGameState,
  CaseHistoryEntry,
  DailyPuzzle,
  EpisodeOutcome,
  GamePhase,
  GuessAttempt,
  PlayerStats,
  RevealDirection,
} from '../types';
import {
  EPOCH_DATE_KEY,
  compareDateKeys,
  diffDateKeysInDays,
  getUtcDateKey,
  isValidDateKey,
  msUntilNextUtcMidnight,
} from './dateUtils';
import {
  MAX_EXTRA_LINES,
  MAX_GUESS_ATTEMPTS,
  createInitialGameState,
  hasPlayerInteracted,
} from './gameEngine';
import { resolveScheduleIndex } from './puzzleLoader';

export const STORAGE_KEY = 'b99_guess_tape_store_v1';

export interface PersistedStoreV1 {
  version: 1;
  hasSeenHowToPlay: boolean;
  casesByDate: Record<string, CaseGameState>;
  history: Record<string, CaseHistoryEntry>;
}

function createEmptyStore(): PersistedStoreV1 {
  return {
    version: 1,
    hasSeenHowToPlay: false,
    casesByDate: {},
    history: {},
  };
}

export function createEmptyPlayerStats(): PlayerStats {
  return {
    casesPlayed: 0,
    episodesWon: 0,
    episodeWinRate: 0,
    currentEpisodeStreak: 0,
    maxEpisodeStreak: 0,
    bonusPlayed: 0,
    bonusWon: 0,
    bonusWinRate: 0,
    currentCharacterStreak: 0,
    maxCharacterStreak: 0,
    guessDistribution: [0, 0, 0],
  };
}

function isRevealDirection(val: unknown): val is RevealDirection {
  return val === 'before' || val === 'after';
}

function isCompletedBonusOutcome(val: unknown): val is Exclude<BonusOutcome, 'pending'> {
  return val === 'won' || val === 'lost' || val === 'skipped';
}

function sanitizeAttempt(raw: unknown): GuessAttempt | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.season !== 'number' ||
    !Number.isInteger(rec.season) ||
    typeof rec.episode !== 'number' ||
    !Number.isInteger(rec.episode) ||
    typeof rec.code !== 'string' ||
    typeof rec.title !== 'string' ||
    typeof rec.revealedCount !== 'number' ||
    typeof rec.seasonCorrect !== 'boolean' ||
    typeof rec.episodeCorrect !== 'boolean'
  ) {
    return null;
  }

  return {
    season: rec.season,
    episode: rec.episode,
    code: rec.code,
    title: rec.title,
    revealedCount: Math.min(1 + MAX_EXTRA_LINES, Math.max(1, Math.trunc(rec.revealedCount))),
    seasonCorrect: rec.seasonCorrect,
    episodeCorrect: rec.episodeCorrect,
  };
}

function sanitizeCaseGameState(dateKey: string, raw: unknown): CaseGameState | null {
  if (!isValidDateKey(dateKey) || !raw || typeof raw !== 'object') {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.packedPuzzle !== 'number' || !Number.isInteger(rec.packedPuzzle)) {
    return null;
  }

  const rawBefore =
    typeof rec.beforeCount === 'number' ? Math.max(0, Math.trunc(rec.beforeCount)) : 0;
  const rawAfter =
    typeof rec.afterCount === 'number' ? Math.max(0, Math.trunc(rec.afterCount)) : 0;
  const beforeCount = Math.min(MAX_EXTRA_LINES, rawBefore);
  const afterCount = Math.min(MAX_EXTRA_LINES - beforeCount, rawAfter);

  const revealHistory = Array.isArray(rec.revealHistory)
    ? rec.revealHistory.filter(isRevealDirection).slice(0, MAX_EXTRA_LINES)
    : [];

  const attempts: GuessAttempt[] = [];
  if (Array.isArray(rec.attempts)) {
    for (const item of rec.attempts.slice(0, MAX_GUESS_ATTEMPTS)) {
      const clean = sanitizeAttempt(item);
      if (clean) {
        attempts.push(clean);
      }
    }
  }

  // Reconcile episodeOutcome, bonusOutcome, and phase deterministically
  const hasWinningAttempt = attempts.some((a) => a.episodeCorrect);
  const episodeOutcome: EpisodeOutcome = hasWinningAttempt
    ? 'won'
    : attempts.length >= MAX_GUESS_ATTEMPTS
      ? 'lost'
      : 'pending';

  const bonusGuess =
    typeof rec.bonusGuess === 'string' && rec.bonusGuess.trim().length > 0
      ? rec.bonusGuess.trim()
      : null;

  let bonusOutcome: BonusOutcome = 'pending';
  let phase: GamePhase = 'guessing_episode';

  if (episodeOutcome !== 'pending') {
    if (rec.bonusOutcome === 'won' || rec.bonusOutcome === 'lost') {
      bonusOutcome = bonusGuess ? rec.bonusOutcome : 'pending';
    } else if (rec.bonusOutcome === 'skipped') {
      bonusOutcome = 'skipped';
    } else {
      bonusOutcome = 'pending';
    }

    phase = bonusOutcome === 'pending' ? 'bonus_round' : 'completed';
  }

  return {
    dateKey,
    packedPuzzle: rec.packedPuzzle,
    beforeCount,
    afterCount,
    revealHistory,
    attempts,
    episodeOutcome,
    bonusGuess: phase === 'completed' ? bonusGuess : null,
    bonusOutcome,
    phase,
  };
}

function sanitizeHistoryEntry(dateKey: string, raw: unknown): CaseHistoryEntry | null {
  if (!isValidDateKey(dateKey) || !raw || typeof raw !== 'object') {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.packedPuzzle !== 'number' ||
    !Number.isInteger(rec.packedPuzzle) ||
    typeof rec.episodeWon !== 'boolean' ||
    typeof rec.attemptsUsed !== 'number' ||
    !isCompletedBonusOutcome(rec.bonusOutcome)
  ) {
    return null;
  }

  return {
    dateKey,
    packedPuzzle: rec.packedPuzzle,
    episodeWon: rec.episodeWon,
    attemptsUsed: Math.min(MAX_GUESS_ATTEMPTS, Math.max(1, Math.trunc(rec.attemptsUsed))),
    bonusOutcome: rec.bonusOutcome,
  };
}

function buildHistoryEntryFromCompletedState(state: CaseGameState): CaseHistoryEntry | null {
  if (state.phase !== 'completed' || state.episodeOutcome === 'pending') {
    return null;
  }
  const bonusOutcome: Exclude<BonusOutcome, 'pending'> =
    state.bonusOutcome === 'pending' ? 'skipped' : state.bonusOutcome;

  return {
    dateKey: state.dateKey,
    packedPuzzle: state.packedPuzzle,
    episodeWon: state.episodeOutcome === 'won',
    attemptsUsed: Math.min(MAX_GUESS_ATTEMPTS, Math.max(1, state.attempts.length)),
    bonusOutcome,
  };
}

/**
 * Deterministically recomputes total wins, rates, guess distribution, max streaks,
 * and active chronological streaks for BOTH Episode and Character Bonus rounds from `history`.
 */
export function recomputeStatsFromHistory(
  history: Readonly<Record<string, CaseHistoryEntry>>,
  referenceTodayKey?: string,
): PlayerStats {
  const entries = Object.values(history)
    .filter(({ dateKey }) => isValidDateKey(dateKey) && dateKey >= EPOCH_DATE_KEY &&
      (!referenceTodayKey || !isValidDateKey(referenceTodayKey) || dateKey <= referenceTodayKey))
    .toSorted((a, b) => compareDateKeys(a.dateKey, b.dateKey));

  if (entries.length === 0) {
    return createEmptyPlayerStats();
  }

  let episodesWon = 0;
  let bonusPlayed = 0;
  let bonusWon = 0;
  const guessDistribution: [number, number, number] = [0, 0, 0];

  let runningEpisodeStreak = 0;
  let maxEpisodeStreak = 0;
  let runningCharStreak = 0;
  let maxCharacterStreak = 0;
  let prevDateKey: string | null = null;

  for (const entry of entries) {
    const isConsecutiveDay =
      prevDateKey !== null && diffDateKeysInDays(prevDateKey, entry.dateKey) === 1;

    if (!isConsecutiveDay) {
      runningEpisodeStreak = 0;
      runningCharStreak = 0;
    }

    if (entry.episodeWon) {
      episodesWon += 1;
      const bucketIdx = Math.min(2, Math.max(0, entry.attemptsUsed - 1)) as 0 | 1 | 2;
      guessDistribution[bucketIdx] += 1;
      runningEpisodeStreak += 1;
      if (runningEpisodeStreak > maxEpisodeStreak) {
        maxEpisodeStreak = runningEpisodeStreak;
      }
    } else {
      runningEpisodeStreak = 0;
    }

    if (entry.bonusOutcome === 'won') {
      bonusPlayed += 1;
      bonusWon += 1;
      runningCharStreak += 1;
      if (runningCharStreak > maxCharacterStreak) {
        maxCharacterStreak = runningCharStreak;
      }
    } else if (entry.bonusOutcome === 'lost') {
      bonusPlayed += 1;
      runningCharStreak = 0;
    }
    // Note: 'skipped' (if an unattributed fallback line ever occurs) neither increments nor breaks runningCharStreak

    prevDateKey = entry.dateKey;
  }

  // Active streak remains live if the most recent completed entry is today or yesterday (<= 1 day gap)
  const lastEntry = entries.at(-1)!;
  const streakStillActive =
    !referenceTodayKey ||
    !isValidDateKey(referenceTodayKey) ||
    diffDateKeysInDays(lastEntry.dateKey, referenceTodayKey) <= 1;

  const casesPlayed = entries.length;

  return {
    casesPlayed,
    episodesWon,
    episodeWinRate: Math.round((episodesWon / casesPlayed) * 100),
    currentEpisodeStreak: streakStillActive ? runningEpisodeStreak : 0,
    maxEpisodeStreak,
    bonusPlayed,
    bonusWon,
    bonusWinRate: bonusPlayed > 0 ? Math.round((bonusWon / bonusPlayed) * 100) : 0,
    currentCharacterStreak: streakStillActive ? runningCharStreak : 0,
    maxCharacterStreak,
    guessDistribution,
  };
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or sandboxed iframe blocked localStorage
  }
  return null;
}

/**
 * Safely reads and validates the persisted store from localStorage.
 */
export function readPersistedStore(
  storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage(),
): PersistedStoreV1 {
  if (!storage) {
    return createEmptyStore();
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyStore();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyStore();
    }

    const obj = parsed as Record<string, unknown>;
    const hasSeenHowToPlay = obj.hasSeenHowToPlay === true;
    const casesByDate: Record<string, CaseGameState> = {};
    const history: Record<string, CaseHistoryEntry> = {};

    if (obj.casesByDate && typeof obj.casesByDate === 'object') {
      for (const [key, value] of Object.entries(obj.casesByDate as Record<string, unknown>)) {
        const cleanCase = sanitizeCaseGameState(key, value);
        if (cleanCase) {
          casesByDate[key] = cleanCase;
          const derivedHistory = buildHistoryEntryFromCompletedState(cleanCase);
          if (derivedHistory) {
            history[key] = derivedHistory;
          }
        }
      }
    }

    if (obj.history && typeof obj.history === 'object') {
      for (const [key, value] of Object.entries(obj.history as Record<string, unknown>)) {
        const cleanEntry = sanitizeHistoryEntry(key, value);
        if (cleanEntry) {
          // Prefer a completed state when both records describe the same puzzle.
          if (history[key]?.packedPuzzle !== cleanEntry.packedPuzzle) {
            // Keep conflicting pointers until the schedule can decide which one is valid.
            history[key] = cleanEntry;
          }
        }
      }
    }

    return {
      version: 1,
      hasSeenHowToPlay,
      casesByDate,
      history,
    };
  } catch {
    return createEmptyStore();
  }
}

/**
 * Safely writes the persisted store to localStorage, swallowing SecurityError / QuotaExceededError.
 */
export function writePersistedStore(
  store: PersistedStoreV1,
  storage: Pick<Storage, 'setItem'> | null = getSafeLocalStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/**
 * Hydrates the saved CaseGameState for `puzzle.dateKey` if present and matching `puzzle.pointer.packed`;
 * otherwise creates a clean initial state for `puzzle`.
 */
export function loadOrCreateCaseState(
  puzzle: DailyPuzzle,
  storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage(),
): CaseGameState {
  const store = readPersistedStore(storage);
  return hydrateCase(store, puzzle);
}

export function hydrateCase(store: PersistedStoreV1, puzzle: DailyPuzzle): CaseGameState {
  const existing = store.casesByDate[puzzle.dateKey];
  if (existing && existing.packedPuzzle === puzzle.pointer.packed) {
    // If a fallback unattributed puzzle was somehow saved in 'bonus_round', advance it safely
    if (existing.phase === 'bonus_round' && !puzzle.hasSpeakerAttribution) {
      return {
        ...existing,
        bonusGuess: null,
        bonusOutcome: 'skipped',
        phase: 'completed',
      };
    }
    return existing;
  }
  return createInitialGameState(puzzle);
}

/**
 * Persists an updated CaseGameState and automatically records its CaseHistoryEntry when completed.
 */
export function saveCaseState(
  caseState: CaseGameState,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getSafeLocalStorage(),
): boolean {
  const store = readPersistedStore(storage);
  return writePersistedStore(withCaseState(store, caseState), storage);
}

export function withCaseState(store: PersistedStoreV1, caseState: CaseGameState): PersistedStoreV1 {
  const nextHistory = { ...store.history };
  const completedEntry = buildHistoryEntryFromCompletedState(caseState);
  if (completedEntry) {
    nextHistory[caseState.dateKey] = completedEntry;
  } else if (nextHistory[caseState.dateKey]?.packedPuzzle !== caseState.packedPuzzle) {
    delete nextHistory[caseState.dateKey];
  }

  return {
    ...store,
    casesByDate: {
      ...store.casesByDate,
      [caseState.dateKey]: caseState,
    },
    history: nextHistory,
  };
}

/**
 * Loads current recomputed dual-streak PlayerStats from persisted history.
 */
export function loadPlayerStats(
  referenceTodayKey?: string,
  storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage(),
): PlayerStats {
  const store = readPersistedStore(storage);
  return recomputeStatsFromHistory(store.history, referenceTodayKey);
}

export function loadHasSeenHowToPlay(
  storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage(),
): boolean {
  return readPersistedStore(storage).hasSeenHowToPlay;
}

export function saveHasSeenHowToPlay(
  seen: boolean = true,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getSafeLocalStorage(),
): boolean {
  const store = readPersistedStore(storage);
  return writePersistedStore({ ...store, hasSeenHowToPlay: seen }, storage);
}

export interface MidnightRolloverWatcherOptions {
  /** Active UTC date key currently loaded in the UI */
  activeDateKey: string;
  /** Callback invoked as soon as the system UTC calendar key advances past `activeDateKey` */
  onRollover: (newUtcDateKey: string) => void;
  /** Optional clock override for deterministic unit testing */
  now?: () => Date;
}

/**
 * Subscribes to UTC midnight rollover (`00:00:00.000Z`) using both a scheduled timer
 * AND `visibilitychange` / `focus` wake listeners.
 */
export function subscribeToUtcMidnightRollover({
  activeDateKey,
  onRollover,
  now = () => new Date(),
}: MidnightRolloverWatcherOptions): () => void {
  let notified = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const checkRollover = () => {
    if (notified) return;
    const currentKey = getUtcDateKey(now());
    if (currentKey !== activeDateKey) {
      notified = true;
      onRollover(currentKey);
      return;
    }
    scheduleNextCheck();
  };

  const scheduleNextCheck = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    const delayMs = msUntilNextUtcMidnight(now()) + 50;
    timerId = setTimeout(checkRollover, delayMs);
  };

  const handleVisibilityOrFocus = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      checkRollover();
    }
  };

  scheduleNextCheck();

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleVisibilityOrFocus);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  }

  return () => {
    notified = true;
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleVisibilityOrFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    }
  };
}

/** Validate both maps independently, including dates the player never reopens. */
export function reconcileSchedule(
  store: PersistedStoreV1,
  schedule: readonly number[],
  epoch = EPOCH_DATE_KEY,
): PersistedStoreV1 {
  const matches = (key: string, packed: number) =>
    isValidDateKey(key) && key >= epoch &&
    schedule[resolveScheduleIndex(key, schedule.length, epoch)] === packed;

  const history = Object.fromEntries(
    Object.entries(store.history).filter(([key, entry]) => matches(key, entry.packedPuzzle)),
  );
  const casesByDate: PersistedStoreV1['casesByDate'] = {};
  for (const [key, state] of Object.entries(store.casesByDate)) {
    if (!matches(key, state.packedPuzzle)) continue;
    casesByDate[key] = state;
    const completed = buildHistoryEntryFromCompletedState(state);
    if (completed) history[key] = completed;
  }
  return { ...store, casesByDate, history };
}

export function getCaseStatus(store: PersistedStoreV1, key: string) {
  const state = store.casesByDate[key];
  if (state?.phase === 'completed') return state.episodeOutcome === 'won' ? 'Solved' : 'Missed';
  if (state?.phase === 'bonus_round') return 'Bonus Pending';
  if (state && hasPlayerInteracted(state)) return 'In Progress';
  const entry = store.history[key];
  if (entry) return entry.episodeWon ? 'Solved' : 'Missed';
  return 'Unsolved';
}
