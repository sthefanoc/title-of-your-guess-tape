import { afterEach, describe, expect, it, vi } from 'vitest';
import { packPuzzlePointer } from './puzzleLoader';
import {
  buildShareableCaseReport,
  shareOrCopyCaseReport,
  shouldUseNativeWebShare,
  toUnicodeSansSerifItalic,
} from './share';
import type { CaseGameState, DailyPuzzle } from '../types';

function createCompletedSample(): { puzzle: DailyPuzzle; state: CaseGameState } {
  const line = {
    index: 5,
    speaker: 'Holt',
    text: 'Hot damn! Velvet Thunder has spoken.',
    scene: 0,
  };
  const puzzle: DailyPuzzle = {
    dateKey: '2026-01-01',
    caseNumber: 1,
    scheduleIndex: 0,
    pointer: { packed: packPuzzlePointer(5, 14, 5), season: 5, episode: 14, lineIndex: 5 },
    metadata: {
      season: 5,
      episode: 14,
      code: 'S05E14',
      title: 'The Box',
      airDate: '2018-04-01',
      director: 'Claire Scanlon',
      writers: 'Luke Del Tredici',
      imdbRating: 9.6,
      lineCount: 15,
      speakerAttributionRate: 1,
    },
    lines: Array.from({ length: 12 }, (_, idx) => (idx === 5 ? line : { ...line, index: idx })),
    targetLine: line,
    hasSpeakerAttribution: true,
  };

  const state: CaseGameState = {
    dateKey: '2026-01-01',
    packedPuzzle: puzzle.pointer.packed,
    beforeCount: 1,
    afterCount: 1,
    revealHistory: ['before', 'after'],
    attempts: [
      {
        season: 5,
        episode: 10,
        code: 'S05E10',
        title: 'Game Night',
        revealedCount: 3,
        seasonCorrect: true,
        episodeCorrect: false,
      },
      {
        season: 5,
        episode: 14,
        code: 'S05E14',
        title: 'The Box',
        revealedCount: 3,
        seasonCorrect: true,
        episodeCorrect: true,
      },
    ],
    episodeOutcome: 'won',
    bonusGuess: 'Holt',
    bonusOutcome: 'won',
    phase: 'completed',
  };

  return { puzzle, state };
}

describe('share formatter & Web Share / clipboard routing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converts ASCII letters to contiguous Unicode Mathematical Sans-Serif Italic code points', () => {
    const converted = toUnicodeSansSerifItalic('Azh 99!');
    // 'A' -> U+1D608 ('𝘈'), 'z' -> U+1D63B ('𝘻'), 'h' -> U+1D629 ('𝘩')
    expect(converted).toBe('𝘈𝘻𝘩 99!');
  });

  it('builds a spoiler-free Wordle-style case report with attempts, bonus status, and URL', () => {
    const { puzzle, state } = createCompletedSample();
    const report = buildShareableCaseReport(puzzle, state, {
      appUrl: 'https://b99.example.com',
    });

    expect(report).toBe(
      [
        'Title of Your Guess Tape #001 (Jan 1, 2026) — 2/3 tries',
        `“${toUnicodeSansSerifItalic('Hot damn! Velvet Thunder has spoken.')}”`,
        'Try 1: 📼3/6 🟩🟥',
        'Try 2: 📼3/6 🟩🟩',
        'Bonus (Who said it): 🗣️🟩',
        'https://b99.example.com',
      ].join('\n'),
    );
    // Must not leak episode title or character name
    expect(report).not.toContain('The Box');
    expect(report).not.toContain('Holt');
  });

  it('detects mobile and iPadOS desktop-UA multi-touch devices for native Web Share', () => {
    const shareFn = vi.fn(async () => {});

    // Desktop macOS Safari (maxTouchPoints: 0) -> prefers clipboard over desktop share popover
    expect(
      shouldUseNativeWebShare('report', {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
        share: shareFn,
      }),
    ).toBe(false);

    // iPadOS 13+ requesting desktop UA (Macintosh + maxTouchPoints: 5) -> uses native Web Share!
    expect(
      shouldUseNativeWebShare('report', {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        share: shareFn,
      }),
    ).toBe(true);

    // iPhone iOS Safari -> uses native Web Share
    expect(
      shouldUseNativeWebShare('report', {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        maxTouchPoints: 5,
        share: shareFn,
      }),
    ).toBe(true);
  });

  it('handles Web Share AbortError cleanly and falls back from clipboard.writeText to execCommand', async () => {
    const abortShare = vi.fn(async () => {
      const err = new Error('User cancelled');
      err.name = 'AbortError';
      throw err;
    });
    const writeText = vi.fn(async () => {});

    // User cancelling native share sheet must NOT silently overwrite their clipboard
    const cancelledOutcome = await shareOrCopyCaseReport('report', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)',
      share: abortShare,
      clipboard: { writeText },
    });
    expect(cancelledOutcome).toEqual({ method: 'web-share', ok: false, cancelled: true });
    expect(writeText).not.toHaveBeenCalled();

    // Desktop clipboard writeText path
    const clipOutcome = await shareOrCopyCaseReport('report', {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      maxTouchPoints: 0,
      clipboard: { writeText },
    });
    expect(clipOutcome).toEqual({ method: 'clipboard', ok: true });
    expect(writeText).toHaveBeenCalledWith('report');

    // Legacy execCommand fallback when writeText rejects
    const originalExecCommand = document.execCommand;
    document.execCommand = vi.fn(() => true);
    try {
      const fallbackOutcome = await shareOrCopyCaseReport('report', {
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
        clipboard: {
          writeText: async () => {
            throw new Error('Clipboard permission denied');
          },
        },
      });
      expect(fallbackOutcome).toEqual({ method: 'clipboard', ok: true });
      expect(document.execCommand).toHaveBeenCalledWith('copy');
    } finally {
      document.execCommand = originalExecCommand;
    }
  });
});
