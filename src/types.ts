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
