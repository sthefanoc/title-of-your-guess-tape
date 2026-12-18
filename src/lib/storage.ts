import type {
  CaseGameState,
  DailyPuzzle,
  EpisodeOutcome,
  GamePhase,
  GuessAttempt,
  RevealDirection,
} from '../types';
import { getUtcDateKey, isValidDateKey, msUntilNextUtcMidnight } from './dateUtils';
import {
  MAX_EXTRA_LINES,
  MAX_GUESS_ATTEMPTS,
  createInitialGameState,
} from './gameEngine';

export const STORAGE_KEY = 'b99_guess_tape_store_v1';

export interface PersistedStoreV1 {
  version: 1;
  hasSeenHowToPlay: boolean;
  casesByDate: Record<string, CaseGameState>;
}

function createEmptyStore(): PersistedStoreV1 {
  return {
    version: 1,
    hasSeenHowToPlay: false,
    casesByDate: {},
  };
}

function isRevealDirection(val: unknown): val is RevealDirection {
  return val === 'before' || val === 'after';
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

  const rawBefore = typeof rec.beforeCount === 'number' ? Math.max(0, Math.trunc(rec.beforeCount)) : 0;
  const rawAfter = typeof rec.afterCount === 'number' ? Math.max(0, Math.trunc(rec.afterCount)) : 0;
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

  // Reconcile outcome & phase deterministically from attempts so tampered storage cannot enter invalid states
  const hasWinningAttempt = attempts.some((a) => a.episodeCorrect);
  const episodeOutcome: EpisodeOutcome = hasWinningAttempt
    ? 'won'
    : attempts.length >= MAX_GUESS_ATTEMPTS
      ? 'lost'
      : 'pending';
  const phase: GamePhase = episodeOutcome === 'pending' ? 'guessing_episode' : 'completed';

  return {
    dateKey,
    packedPuzzle: rec.packedPuzzle,
    beforeCount,
    afterCount,
    revealHistory,
    attempts,
    episodeOutcome,
    phase,
  };
}

/**
 * Safely reads and validates the persisted store from localStorage.
 * Gracefully falls back to an empty in-memory store if storage is unavailable or corrupted.
 */
export function readPersistedStore(storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage()): PersistedStoreV1 {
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

    if (obj.casesByDate && typeof obj.casesByDate === 'object') {
      for (const [key, value] of Object.entries(obj.casesByDate as Record<string, unknown>)) {
        const cleanCase = sanitizeCaseGameState(key, value);
        if (cleanCase) {
          casesByDate[key] = cleanCase;
        }
      }
    }

    return {
      version: 1,
      hasSeenHowToPlay,
      casesByDate,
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
 * Hydrates the saved CaseGameState for `puzzle.dateKey` if present and matching `puzzle.pointer.packed`;
 * otherwise creates a clean initial state for `puzzle`.
 */
export function loadOrCreateCaseState(
  puzzle: DailyPuzzle,
  storage: Pick<Storage, 'getItem'> | null = getSafeLocalStorage(),
): CaseGameState {
  const store = readPersistedStore(storage);
  const existing = store.casesByDate[puzzle.dateKey];
  if (existing && existing.packedPuzzle === puzzle.pointer.packed) {
    return existing;
  }
  return createInitialGameState(puzzle);
}

/**
 * Persists an updated CaseGameState for its `dateKey` inside the versioned localStorage envelope.
 */
export function saveCaseState(
  caseState: CaseGameState,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getSafeLocalStorage(),
): boolean {
  const store = readPersistedStore(storage);
  const nextStore: PersistedStoreV1 = {
    ...store,
    casesByDate: {
      ...store.casesByDate,
      [caseState.dateKey]: caseState,
    },
  };
  return writePersistedStore(nextStore, storage);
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
 * AND `visibilitychange` / `focus` wake listeners so mobile/laptop sleep throttling
 * never misses a new daily case. Returns an unsubscribe cleanup function.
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
    // Add a 50ms buffer past 00:00:00.000Z so early timer jitter never re-fires at 23:59:59.999Z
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
