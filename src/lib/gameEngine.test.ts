import { describe, expect, it } from 'vitest';
import { packPuzzlePointer } from './puzzleLoader';
import {
  MAX_EXTRA_LINES,
  canExpandLine,
  createInitialGameState,
  expandTranscriptLine,
  getRemainingExpansions,
  getRevealedLineCount,
  getVisibleTranscriptLines,
  submitCharacterBonusGuess,
  submitEpisodeGuess,
} from './gameEngine';
import type { DailyPuzzle, EpisodeMetadata } from '../types';

const TEST_CATALOG: EpisodeMetadata[] = [
  {
    season: 1,
    episode: 14,
    code: 'S01E14',
    title: 'The Ebony Falcon',
    airDate: '2014-01-21',
    director: 'Michael Blieden',
    writers: 'Prentice Penny',
    imdbRating: 8.1,
    lineCount: 20,
    speakerAttributionRate: 1,
  },
  {
    season: 5,
    episode: 10,
    code: 'S05E10',
    title: 'Game Night',
    airDate: '2017-12-12',
    director: 'Tristram Shapeero',
    writers: 'Justin Noble & Carly Hallam Tosh',
    imdbRating: 8.8,
    lineCount: 20,
    speakerAttributionRate: 1,
  },
  {
    season: 5,
    episode: 12,
    code: 'S05E12',
    title: 'Safe House',
    airDate: '2018-03-18',
    director: 'Nisha Ganatra',
    writers: 'Andy Gosche',
    imdbRating: 8.4,
    lineCount: 20,
    speakerAttributionRate: 1,
  },
  {
    season: 5,
    episode: 14,
    code: 'S05E14',
    title: 'The Box',
    airDate: '2018-04-01',
    director: 'Claire Scanlon',
    writers: 'Luke Del Tredici',
    imdbRating: 9.6,
    lineCount: 20,
    speakerAttributionRate: 1,
  },
];

function createTestPuzzle(withAttribution = true): DailyPuzzle {
  const speakers = [
    'Terry',
    'Rosa',
    'Amy',
    null, // index 3 unattributed
    'Jake', // index 4 (1 before target)
    withAttribution ? 'Holt' : null, // index 5 (TARGET LINE)
    'Holt', // index 6 (1 after target)
    'Amy', // index 7 (2 after target)
    'Jake', // index 8
    'Rosa', // index 9
    'Terry', // index 10
    'Holt', // index 11
  ];

  const lines = speakers.map((speaker, index) => ({
    index,
    speaker,
    text: `Interrogation evidence line #${index} recorded in Room B.`,
    scene: 0,
  }));

  return {
    dateKey: '2026-01-01',
    caseNumber: 1,
    scheduleIndex: 0,
    pointer: {
      packed: packPuzzlePointer(5, 14, 5),
      season: 5,
      episode: 14,
      lineIndex: 5,
    },
    metadata: TEST_CATALOG[3]!,
    lines,
    targetLine: lines[5]!,
    hasSpeakerAttribution: withAttribution,
  };
}

describe('gameEngine', () => {
  it('assigns SPEAKER A, B, C strictly in chronological reveal order without shifting existing labels', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);

    expect(getVisibleTranscriptLines(state, puzzle)).toEqual([
      expect.objectContaining({
        index: 5,
        isTargetLine: true,
        displaySpeaker: 'SPEAKER A',
        isMasked: true,
        speakerSlot: 0,
      }),
    ]);

    state = expandTranscriptLine(state, puzzle, 'before');
    expect(
      getVisibleTranscriptLines(state, puzzle).map((l) => [l.index, l.displaySpeaker]),
    ).toEqual([
      [4, 'SPEAKER B'],
      [5, 'SPEAKER A'],
    ]);

    state = expandTranscriptLine(state, puzzle, 'before');
    state = expandTranscriptLine(state, puzzle, 'after');
    state = expandTranscriptLine(state, puzzle, 'after');

    expect(
      getVisibleTranscriptLines(state, puzzle).map((l) => [l.index, l.displaySpeaker]),
    ).toEqual([
      [3, 'UNIDENTIFIED'],
      [4, 'SPEAKER B'],
      [5, 'SPEAKER A'],
      [6, 'SPEAKER A'],
      [7, 'SPEAKER C'],
    ]);
  });

  it('caps extra line expansions at 5 (6 visible sentences max) and returns identical state ref when full', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);

    for (let i = 0; i < MAX_EXTRA_LINES; i += 1) {
      state = expandTranscriptLine(state, puzzle, i % 2 === 0 ? 'after' : 'before');
    }

    expect(getRevealedLineCount(state)).toBe(6);
    expect(getRemainingExpansions(state)).toBe(0);
    expect(canExpandLine(state, puzzle, 'before')).toBe(false);
    expect(canExpandLine(state, puzzle, 'after')).toBe(false);

    const unchanged = expandTranscriptLine(state, puzzle, 'after');
    expect(unchanged).toBe(state);
  });

  it('keeps speakers masked during bonus_round and unmasks only after character bonus submission', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);
    state = expandTranscriptLine(state, puzzle, 'before');
    state = expandTranscriptLine(state, puzzle, 'after');

    // Wrong season/episode despite matching slot 14
    const try1 = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG);
    expect(try1.accepted).toBe(true);
    state = try1.state;
    expect(state.attempts[0]?.seasonCorrect).toBe(false);
    expect(state.attempts[0]?.episodeCorrect).toBe(false);

    // Duplicate rejected without spending Try 2
    const dup = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG);
    expect(dup.accepted).toBe(false);

    // Winning episode guess transitions to bonus_round while keeping speakers MASKED!
    const try2 = submitEpisodeGuess(state, puzzle, { season: 5, episode: 14 }, TEST_CATALOG);
    expect(try2.accepted).toBe(true);
    state = try2.state;
    expect(state.episodeOutcome).toBe('won');
    expect(state.phase).toBe('bonus_round');
    expect(getVisibleTranscriptLines(state, puzzle).map((l) => l.displaySpeaker)).toEqual([
      'SPEAKER B',
      'SPEAKER A',
      'SPEAKER A',
    ]);

    // Invalid character name rejected without completing bonus round
    const badBonus = submitCharacterBonusGuess(state, puzzle, 'Sherlock Holmes');
    expect(badBonus.accepted).toBe(false);
    expect(badBonus.state.phase).toBe('bonus_round');

    // Alias submission ("Velvet Thunder" -> "Holt") wins bonus round & unmasks all speakers!
    const winBonus = submitCharacterBonusGuess(state, puzzle, 'Velvet Thunder');
    expect(winBonus.accepted).toBe(true);
    state = winBonus.state;
    expect(state.bonusGuess).toBe('Holt');
    expect(state.bonusOutcome).toBe('won');
    expect(state.phase).toBe('completed');
    expect(getVisibleTranscriptLines(state, puzzle).map((l) => l.displaySpeaker)).toEqual([
      'Jake',
      'Holt',
      'Holt',
    ]);
  });

  it('triggers bonus_round after 3 failed episode attempts and skips cleanly if unattributed', () => {
    const puzzle = createTestPuzzle(true);
    let state = createInitialGameState(puzzle);

    state = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG).state;
    state = submitEpisodeGuess(state, puzzle, { season: 5, episode: 10 }, TEST_CATALOG).state;
    state = submitEpisodeGuess(state, puzzle, { season: 5, episode: 12 }, TEST_CATALOG).state;

    expect(state.episodeOutcome).toBe('lost');
    expect(state.phase).toBe('bonus_round');

    const missBonus = submitCharacterBonusGuess(state, puzzle, 'Jake Peralta');
    expect(missBonus.accepted).toBe(true);
    expect(missBonus.state.bonusGuess).toBe('Jake');
    expect(missBonus.state.bonusOutcome).toBe('lost');
    expect(missBonus.state.phase).toBe('completed');

    // Unattributed fallback puzzle skips bonus_round directly to completed
    const unattributedPuzzle = createTestPuzzle(false);
    const solvedFallback = submitEpisodeGuess(
      createInitialGameState(unattributedPuzzle),
      unattributedPuzzle,
      { season: 5, episode: 14 },
      TEST_CATALOG,
    ).state;
    expect(solvedFallback.phase).toBe('completed');
    expect(solvedFallback.bonusOutcome).toBe('skipped');
  });
});
