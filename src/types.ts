export interface TranscriptLine {
  /** 0-based index within the episode transcript */
  index: number;
  /** Canonical character name, or null when unattributed */
  speaker: string | null;
  /** Normalized dialogue text */
  text: string;
  /** Optional scene index within the episode so candidate filtering respects scene cuts */
  scene?: number;
}

export interface EpisodeMetadata {
  /** 1-based season number (1..8) */
  season: number;
  /** 1-based episode number within the season */
  episode: number;
  /** Production / broadcast code such as "S01E01" */
  code: string;
  /** Canonical episode title */
  title: string;
  /** Original US broadcast date in YYYY-MM-DD format */
  airDate: string;
  /** Episode director(s) */
  director: string;
  /** Credited teleplay/story writer(s) */
  writers: string;
  /** IMDb community rating (0..10 scale) */
  imdbRating: number;
  /** Total transcript dialogue lines in the episode */
  lineCount: number;
  /** Ratio (0..1) of lines with canonical speaker attribution */
  speakerAttributionRate: number;
}

export interface SeasonEpisodeTranscript {
  season: number;
  episode: number;
  title: string;
  lines: TranscriptLine[];
}

export interface SeasonBundle {
  season: number;
  episodes: SeasonEpisodeTranscript[];
}

export interface CharacterEntry {
  /** Canonical character display/match name (e.g. "Jake", "Holt", "Doug Judy") */
  canonical: string;
  /** Full name & precinct rank or moniker shown in UI dossier/autocomplete */
  fullName: string;
  /** Alternate full names, nicknames, ranks, and aliases */
  aliases: string[];
  /** Total attributed lines across Seasons 1-8 */
  lineCount: number;
}

export interface UnpackedPuzzlePointer {
  /** Packed integer: season * 1_000_000 + episode * 10_000 + lineIndex */
  packed: number;
  season: number;
  episode: number;
  lineIndex: number;
}

export interface DailyPuzzle {
  /** UTC calendar key in YYYY-MM-DD format */
  dateKey: string;
  /** 1-based case number since 2026-01-01 (Case #001) */
  caseNumber: number;
  /** Deterministically selected schedule index into puzzles.json */
  scheduleIndex: number;
  /** Unpacked pointer coordinates */
  pointer: UnpackedPuzzlePointer;
  /** Episode metadata from src/data/episodes.json */
  metadata: EpisodeMetadata;
  /** Full transcript lines for the target episode */
  lines: TranscriptLine[];
  /** Starting target line */
  targetLine: TranscriptLine;
  /** Whether the starting line has a verified canonical speaker for the bonus round */
  hasSpeakerAttribution: boolean;
}

export type RevealDirection = 'before' | 'after';

export type EpisodeOutcome = 'pending' | 'won' | 'lost';

export type BonusOutcome = 'pending' | 'won' | 'lost' | 'skipped';

export type GamePhase = 'guessing_episode' | 'bonus_round' | 'completed';

export interface GuessAttempt {
  /** 1-based season guessed */
  season: number;
  /** 1-based episode number within the season guessed */
  episode: number;
  /** Episode code such as "S05E14" */
  code: string;
  /** Canonical episode title */
  title: string;
  /** Number of transcript lines visible when this guess was submitted (1..6) */
  revealedCount: number;
  /** True when guessed season matches the daily puzzle season */
  seasonCorrect: boolean;
  /** True when both season and episode match the daily puzzle */
  episodeCorrect: boolean;
}

export interface CaseGameState {
  /** UTC calendar key in YYYY-MM-DD format */
  dateKey: string;
  /** Packed puzzle integer so stale state is invalidated if schedule ever changes */
  packedPuzzle: number;
  /** Number of context lines revealed prior to targetLine (0..5) */
  beforeCount: number;
  /** Number of context lines revealed after targetLine (0..5) */
  afterCount: number;
  /** Exact chronological sequence of 'before' | 'after' reveals for invariant speaker masking */
  revealHistory: RevealDirection[];
  /** Submitted episode guesses (up to 3) */
  attempts: GuessAttempt[];
  /** Current win/loss outcome of the episode guessing phase */
  episodeOutcome: EpisodeOutcome;
  /** Canonical character guessed during the bonus round, or null before submission */
  bonusGuess: string | null;
  /** Outcome of the "Guess Who Said That Line" character bonus round */
  bonusOutcome: BonusOutcome;
  /** Active workflow phase */
  phase: GamePhase;
}

export interface VisibleTranscriptLine {
  /** Absolute 0-based index inside the episode transcript */
  index: number;
  /** Normalized dialogue sentence(s) */
  text: string;
  /** True if this line is the initial daily quote */
  isTargetLine: boolean;
  /** Masked label ("SPEAKER A") while phase !== 'completed', or canonical speaker once completed */
  displaySpeaker: string;
  /** True when displaySpeaker is currently anonymized */
  isMasked: boolean;
  /** 0-based reveal-order speaker index (0 -> SPEAKER A, 1 -> SPEAKER B), or null if unattributed */
  speakerSlot: number | null;
}

export interface CaseHistoryEntry {
  /** UTC calendar date key (YYYY-MM-DD) */
  dateKey: string;
  /** Packed puzzle integer at completion time */
  packedPuzzle: number;
  /** Whether the player identified the episode within 3 attempts */
  episodeWon: boolean;
  /** Number of attempts used (1..3) */
  attemptsUsed: number;
  /** Outcome of the character bonus round */
  bonusOutcome: Exclude<BonusOutcome, 'pending'>;
}

export interface PlayerStats {
  casesPlayed: number;
  episodesWon: number;
  /** Integer percentage 0..100 */
  episodeWinRate: number;
  currentEpisodeStreak: number;
  maxEpisodeStreak: number;
  bonusPlayed: number;
  bonusWon: number;
  /** Integer percentage 0..100 */
  bonusWinRate: number;
  currentCharacterStreak: number;
  maxCharacterStreak: number;
  /** Episode wins broken down by [1 try, 2 tries, 3 tries] */
  guessDistribution: [number, number, number];
}
