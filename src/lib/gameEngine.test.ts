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

function createTestPuzzle(): DailyPuzzle {
  const speakers = [
    'Terry',
    'Rosa',
    'Amy',
    null, // index 3 unattributed
    'Jake', // index 4 (1 before target)
    'Holt', // index 5 (TARGET LINE)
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
    hasSpeakerAttribution: true,
  };
}

describe('gameEngine', () => {
  it('assigns SPEAKER A, B, C strictly in chronological reveal order without shifting existing labels', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);

    // Initially only line 5 (Holt) is visible -> SPEAKER A
    expect(getVisibleTranscriptLines(state, puzzle)).toEqual([
      expect.objectContaining({
        index: 5,
        isTargetLine: true,
        displaySpeaker: 'SPEAKER A',
        isMasked: true,
        speakerSlot: 0,
      }),
    ]);

    // Reveal previous line 4 (Jake) -> appears visually ABOVE Holt, but Jake must be SPEAKER B and Holt stays SPEAKER A!
    state = expandTranscriptLine(state, puzzle, 'before');
    expect(getVisibleTranscriptLines(state, puzzle).map((l) => [l.index, l.displaySpeaker])).toEqual([
      [4, 'SPEAKER B'],
      [5, 'SPEAKER A'],
    ]);

    // Reveal previous line 3 (null speaker) -> UNIDENTIFIED without consuming SPEAKER C
    state = expandTranscriptLine(state, puzzle, 'before');
    // Reveal next line 6 (Holt again) -> reuses SPEAKER A
    state = expandTranscriptLine(state, puzzle, 'after');
    // Reveal next line 7 (Amy) -> gets SPEAKER C (slot 2)
    state = expandTranscriptLine(state, puzzle, 'after');

    expect(getVisibleTranscriptLines(state, puzzle).map((l) => [l.index, l.displaySpeaker])).toEqual([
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

  it('evaluates Season/Episode matches accurately, rejects duplicate guesses, and unmasks on win', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);
    state = expandTranscriptLine(state, puzzle, 'before');
    state = expandTranscriptLine(state, puzzle, 'after'); // 3/6 lines visible

    // Guess S01E14 ("The Ebony Falcon"): wrong season AND wrong episode even though episode slot === 14!
    const try1 = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG);
    expect(try1.accepted).toBe(true);
    state = try1.state;
    expect(state.attempts[0]).toEqual({
      season: 1,
      episode: 14,
      code: 'S01E14',
      title: 'The Ebony Falcon',
      revealedCount: 3,
      seasonCorrect: false,
      episodeCorrect: false,
    });

    // Duplicate guess S01E14 must be rejected without consuming an attempt
    const dup = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG);
    expect(dup.accepted).toBe(false);
    expect(dup.error).toMatch(/already investigated/i);
    expect(dup.state.attempts).toHaveLength(1);

    // Guess S05E10 ("Game Night"): right season (🟩), wrong episode (🟥)
    const try2 = submitEpisodeGuess(state, puzzle, { season: 5, episode: 10 }, TEST_CATALOG);
    expect(try2.accepted).toBe(true);
    state = try2.state;
    expect(state.attempts[1]?.seasonCorrect).toBe(true);
    expect(state.attempts[1]?.episodeCorrect).toBe(false);
    expect(state.phase).toBe('guessing_episode');

    // Guess S05E14 ("The Box"): winning guess (🟩🟩) -> unmasks real speaker names!
    const try3 = submitEpisodeGuess(state, puzzle, { season: 5, episode: 14 }, TEST_CATALOG);
    expect(try3.accepted).toBe(true);
    state = try3.state;
    expect(state.episodeOutcome).toBe('won');
    expect(state.phase).toBe('completed');

    const unmasked = getVisibleTranscriptLines(state, puzzle);
    expect(unmasked.map((l) => l.displaySpeaker)).toEqual(['Jake', 'Holt', 'Holt']);
  });

  it('transitions to lost and unmasks speakers after 3 incorrect attempts', () => {
    const puzzle = createTestPuzzle();
    let state = createInitialGameState(puzzle);

    state = submitEpisodeGuess(state, puzzle, { season: 1, episode: 14 }, TEST_CATALOG).state;
    state = submitEpisodeGuess(state, puzzle, { season: 5, episode: 10 }, TEST_CATALOG).state;
    state = submitEpisodeGuess(state, puzzle, { season: 5, episode: 12 }, TEST_CATALOG).state;

    expect(state.attempts).toHaveLength(3);
    expect(state.episodeOutcome).toBe('lost');
    expect(state.phase).toBe('completed');
    expect(canExpandLine(state, puzzle, 'after')).toBe(false);

    // Further guess submissions after game over are rejected
    const extra = submitEpisodeGuess(state, puzzle, { season: 5, episode: 14 }, TEST_CATALOG);
    expect(extra.accepted).toBe(false);
  });
});
