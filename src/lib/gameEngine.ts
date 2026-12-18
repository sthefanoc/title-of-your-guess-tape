import episodesCatalog from '../data/episodes.json';
import type {
  CaseGameState,
  CharacterEntry,
  DailyPuzzle,
  EpisodeMetadata,
  GuessAttempt,
  RevealDirection,
  VisibleTranscriptLine,
} from '../types';
import { normalizeCharacterText, resolveCharacterGuess } from './characters';

export const MAX_GUESS_ATTEMPTS = 3;
export const MAX_EXTRA_LINES = 5;
export const MAX_TOTAL_VISIBLE_LINES = 1 + MAX_EXTRA_LINES;

export interface GuessSubmissionResult {
  state: CaseGameState;
  accepted: boolean;
  error?: string;
}

const defaultEpisodesByKey = new Map<string, EpisodeMetadata>();
for (const ep of episodesCatalog as EpisodeMetadata[]) {
  defaultEpisodesByKey.set(`${ep.season}:${ep.episode}`, ep);
}

/**
 * Initializes a fresh, immutable game state for a loaded daily puzzle.
 */
export function createInitialGameState(puzzle: DailyPuzzle): CaseGameState {
  return {
    dateKey: puzzle.dateKey,
    packedPuzzle: puzzle.pointer.packed,
    beforeCount: 0,
    afterCount: 0,
    revealHistory: [],
    attempts: [],
    episodeOutcome: 'pending',
    bonusGuess: null,
    bonusOutcome: 'pending',
    phase: 'guessing_episode',
  };
}

/**
 * Returns total currently revealed dialogue lines (`1..6`).
 */
export function getRevealedLineCount(
  state: Pick<CaseGameState, 'beforeCount' | 'afterCount'>,
): number {
  return 1 + state.beforeCount + state.afterCount;
}

/**
 * Returns remaining extra line reveals available (`0..5`).
 */
export function getRemainingExpansions(
  state: Pick<CaseGameState, 'beforeCount' | 'afterCount'>,
): number {
  return Math.max(0, MAX_EXTRA_LINES - (state.beforeCount + state.afterCount));
}

/**
 * Returns true if the player has taken any action (expanded a line, submitted an episode guess,
 * or answered the bonus round) on this case file.
 */
export function hasPlayerInteracted(state: CaseGameState): boolean {
  return (
    state.beforeCount > 0 ||
    state.afterCount > 0 ||
    state.attempts.length > 0 ||
    state.bonusGuess !== null
  );
}

/**
 * Checks whether a player can reveal one more line in the requested direction.
 */
export function canExpandLine(
  state: CaseGameState,
  puzzle: DailyPuzzle,
  direction: RevealDirection,
): boolean {
  if (state.phase !== 'guessing_episode') {
    return false;
  }
  if (state.beforeCount + state.afterCount >= MAX_EXTRA_LINES) {
    return false;
  }

  const targetIdx = puzzle.pointer.lineIndex;
  if (direction === 'before') {
    return targetIdx - (state.beforeCount + 1) >= 0;
  }
  return targetIdx + (state.afterCount + 1) < puzzle.lines.length;
}

/**
 * Immutably reveals one previous or next context line.
 * Returns the exact input reference if the expansion is disallowed.
 */
export function expandTranscriptLine(
  state: CaseGameState,
  puzzle: DailyPuzzle,
  direction: RevealDirection,
): CaseGameState {
  if (!canExpandLine(state, puzzle, direction)) {
    return state;
  }

  return {
    ...state,
    beforeCount: direction === 'before' ? state.beforeCount + 1 : state.beforeCount,
    afterCount: direction === 'after' ? state.afterCount + 1 : state.afterCount,
    revealHistory: [...state.revealHistory, direction],
  };
}

/**
 * Computes the exact chronological sequence of transcript indices in the order they were revealed,
 * always starting with `targetIndex`. Used to assign `SPEAKER A`, `SPEAKER B`, `SPEAKER C`
 * deterministically so clicking "+ Add Previous Line" never mutates previously assigned letters.
 */
export function computeRevealSequenceIndices(
  targetIndex: number,
  beforeCount: number,
  afterCount: number,
  revealHistory: readonly RevealDirection[],
): number[] {
  const sequence: number[] = [targetIndex];
  const seen = new Set<number>([targetIndex]);

  let usedBefore = 0;
  let usedAfter = 0;

  for (const step of revealHistory) {
    if (step === 'before' && usedBefore < beforeCount) {
      usedBefore += 1;
      const idx = targetIndex - usedBefore;
      if (!seen.has(idx)) {
        seen.add(idx);
        sequence.push(idx);
      }
    } else if (step === 'after' && usedAfter < afterCount) {
      usedAfter += 1;
      const idx = targetIndex + usedAfter;
      if (!seen.has(idx)) {
        seen.add(idx);
        sequence.push(idx);
      }
    }
  }

  while (usedBefore < beforeCount) {
    usedBefore += 1;
    const idx = targetIndex - usedBefore;
    if (!seen.has(idx)) {
      seen.add(idx);
      sequence.push(idx);
    }
  }
  while (usedAfter < afterCount) {
    usedAfter += 1;
    const idx = targetIndex + usedAfter;
    if (!seen.has(idx)) {
      seen.add(idx);
      sequence.push(idx);
    }
  }

  return sequence;
}

/**
 * Converts a 0-based speaker slot into its precinct anonymization label:
 * `0 -> "SPEAKER A"`, `1 -> "SPEAKER B"`, ..., `25 -> "SPEAKER Z"`.
 */
export function formatMaskedSpeakerLabel(slot: number): string {
  if (slot >= 0 && slot < 26) {
    return `SPEAKER ${String.fromCharCode(65 + slot)}`;
  }
  return `SPEAKER ${slot + 1}`;
}

/**
 * Speakers MUST remain masked during BOTH `'guessing_episode'` AND `'bonus_round'`,
 * unmasking ONLY once `state.phase === 'completed'`.
 */
export function shouldMaskSpeakers(state: Pick<CaseGameState, 'phase'>): boolean {
  return state.phase !== 'completed';
}

/**
 * Builds the ordered list of currently visible transcript lines (`[target - beforeCount .. target + afterCount]`),
 * applying reveal-order speaker anonymization (`SPEAKER A`, `SPEAKER B`, ...) while masked.
 */
export function getVisibleTranscriptLines(
  state: CaseGameState,
  puzzle: DailyPuzzle,
): VisibleTranscriptLine[] {
  const targetIndex = puzzle.pointer.lineIndex;
  const startIdx = Math.max(0, targetIndex - state.beforeCount);
  const endIdx = Math.min(puzzle.lines.length - 1, targetIndex + state.afterCount);
  const masked = shouldMaskSpeakers(state);

  const revealSequence = computeRevealSequenceIndices(
    targetIndex,
    targetIndex - startIdx,
    endIdx - targetIndex,
    state.revealHistory,
  );

  const speakerToSlot = new Map<string, number>();
  for (const idx of revealSequence) {
    const line = puzzle.lines[idx];
    const speaker = line?.speaker?.trim();
    if (speaker && !speakerToSlot.has(speaker)) {
      speakerToSlot.set(speaker, speakerToSlot.size);
    }
  }

  const visible: VisibleTranscriptLine[] = [];
  for (let idx = startIdx; idx <= endIdx; idx += 1) {
    const line = puzzle.lines[idx];
    if (!line) continue;

    const canonicalSpeaker = line.speaker?.trim() || null;
    const slot = canonicalSpeaker ? (speakerToSlot.get(canonicalSpeaker) ?? null) : null;

    let displaySpeaker: string;
    if (masked) {
      displaySpeaker = slot !== null ? formatMaskedSpeakerLabel(slot) : 'UNIDENTIFIED';
    } else {
      displaySpeaker = canonicalSpeaker ?? 'UNIDENTIFIED';
    }

    visible.push({
      index: line.index,
      text: line.text,
      isTargetLine: idx === targetIndex,
      displaySpeaker,
      isMasked: masked,
      speakerSlot: slot,
    });
  }

  return visible;
}

/**
 * Checks whether `(season, episode)` has already been submitted in a prior attempt.
 */
export function isDuplicateGuess(
  state: Pick<CaseGameState, 'attempts'>,
  season: number,
  episode: number,
): boolean {
  return state.attempts.some(
    (attempt) => attempt.season === season && attempt.episode === episode,
  );
}

function findEpisodeMetadata(
  season: number,
  episode: number,
  overrideCatalog?: readonly EpisodeMetadata[],
): EpisodeMetadata | undefined {
  if (overrideCatalog) {
    return overrideCatalog.find((ep) => ep.season === season && ep.episode === episode);
  }
  return defaultEpisodesByKey.get(`${season}:${episode}`);
}

/**
 * Validates and submits a `(season, episode)` guess immutably.
 * Upon solving the episode or exhausting all 3 attempts, transitions to `'bonus_round'`
 * (or directly to `'completed'` with `bonusOutcome: 'skipped'` if `!puzzle.hasSpeakerAttribution`).
 */
export function submitEpisodeGuess(
  state: CaseGameState,
  puzzle: DailyPuzzle,
  guess: { season: number; episode: number },
  overrideCatalog?: readonly EpisodeMetadata[],
): GuessSubmissionResult {
  if (state.phase !== 'guessing_episode' || state.episodeOutcome !== 'pending') {
    return {
      state,
      accepted: false,
      error: 'Episode guessing for this case file has already concluded.',
    };
  }

  if (state.attempts.length >= MAX_GUESS_ATTEMPTS) {
    return {
      state,
      accepted: false,
      error: 'All 3 investigation attempts have been used.',
    };
  }

  const guessedMeta = findEpisodeMetadata(guess.season, guess.episode, overrideCatalog);
  if (!guessedMeta) {
    return {
      state,
      accepted: false,
      error: 'Select a valid Brooklyn Nine-Nine season and episode.',
    };
  }

  if (isDuplicateGuess(state, guess.season, guess.episode)) {
    return {
      state,
      accepted: false,
      error: `You already investigated ${guessedMeta.code} ("${guessedMeta.title}"). Choose a different episode.`,
    };
  }

  const seasonCorrect = guess.season === puzzle.metadata.season;
  const episodeCorrect = seasonCorrect && guess.episode === puzzle.metadata.episode;

  const attemptRecord: GuessAttempt = {
    season: guessedMeta.season,
    episode: guessedMeta.episode,
    code: guessedMeta.code,
    title: guessedMeta.title,
    revealedCount: getRevealedLineCount(state),
    seasonCorrect,
    episodeCorrect,
  };

  const nextAttempts = [...state.attempts, attemptRecord];
  const isWon = episodeCorrect;
  const isLost = !isWon && nextAttempts.length >= MAX_GUESS_ATTEMPTS;
  const nextEpisodeOutcome = isWon ? 'won' : isLost ? 'lost' : 'pending';

  if (nextEpisodeOutcome === 'pending') {
    return {
      accepted: true,
      state: {
        ...state,
        attempts: nextAttempts,
        episodeOutcome: 'pending',
        phase: 'guessing_episode',
      },
    };
  }

  // Episode guessing ended: enter character bonus round if starting line has speaker attribution
  if (puzzle.hasSpeakerAttribution && puzzle.targetLine.speaker) {
    return {
      accepted: true,
      state: {
        ...state,
        attempts: nextAttempts,
        episodeOutcome: nextEpisodeOutcome,
        bonusGuess: null,
        bonusOutcome: 'pending',
        phase: 'bonus_round',
      },
    };
  }

  // Fallback guard for any unattributed line: gracefully skip bonus round and complete
  return {
    accepted: true,
    state: {
      ...state,
      attempts: nextAttempts,
      episodeOutcome: nextEpisodeOutcome,
      bonusGuess: null,
      bonusOutcome: 'skipped',
      phase: 'completed',
    },
  };
}

/**
 * Validates and submits the "Guess Who Said That Line" character bonus guess.
 * Resolves nicknames/aliases to canonical speaker names and transitions `phase` to `'completed'`,
 * unmasking all speakers in the transcript and unlocking the Complete Case Dossier.
 */
export function submitCharacterBonusGuess(
  state: CaseGameState,
  puzzle: DailyPuzzle,
  rawCharacterInput: string,
  overrideCharacterCatalog?: readonly CharacterEntry[],
): GuessSubmissionResult {
  if (state.phase !== 'bonus_round') {
    return {
      state,
      accepted: false,
      error: 'Bonus round is not active for this case file.',
    };
  }

  if (!puzzle.hasSpeakerAttribution || !puzzle.targetLine.speaker) {
    return {
      accepted: true,
      state: {
        ...state,
        bonusGuess: null,
        bonusOutcome: 'skipped',
        phase: 'completed',
      },
    };
  }

  const trimmed = rawCharacterInput.trim();
  if (!trimmed) {
    return {
      state,
      accepted: false,
      error: 'Enter or select a character from the 99th Precinct roster.',
    };
  }

  const resolved = resolveCharacterGuess(trimmed, overrideCharacterCatalog);
  if (!resolved) {
    return {
      state,
      accepted: false,
      error: `"${trimmed}" is not in the precinct character roster. Pick a suggestion from the list.`,
    };
  }

  const isCorrect =
    normalizeCharacterText(resolved.canonical) ===
    normalizeCharacterText(puzzle.targetLine.speaker);

  return {
    accepted: true,
    state: {
      ...state,
      bonusGuess: resolved.canonical,
      bonusOutcome: isCorrect ? 'won' : 'lost',
      phase: 'completed',
    },
  };
}
