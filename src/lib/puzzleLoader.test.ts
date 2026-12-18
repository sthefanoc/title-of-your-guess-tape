import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EpisodeMetadata, SeasonBundle } from '../types';
import {
  clearPuzzleLoaderCache,
  loadDailyPuzzle,
  loadPuzzleSchedule,
  loadSeasonBundle,
  packPuzzlePointer,
  resolveScheduleIndex,
  unpackPuzzlePointer,
} from './puzzleLoader';

const MOCK_EPISODES: EpisodeMetadata[] = [
  {
    season: 1,
    episode: 1,
    code: 'S01E01',
    title: 'Pilot',
    airDate: '2013-09-17',
    director: 'Phil Lord & Christopher Miller',
    writers: 'Dan Goor & Michael Schur',
    imdbRating: 8.4,
    lineCount: 15,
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
    imdbRating: 9.5,
    lineCount: 15,
    speakerAttributionRate: 1,
  },
];

function createMockSeasonBundle(season: number, episode: number, title: string, withSpeaker = true): SeasonBundle {
  return {
    season,
    episodes: [
      {
        season,
        episode,
        title,
        lines: Array.from({ length: 15 }, (_, index) => ({
          index,
          speaker: withSpeaker ? (index % 2 === 0 ? 'Jake' : 'Holt') : null,
          text: `Transcript evidence line ${index} from ${title} inside the interrogation room.`,
          scene: 0,
        })),
      },
    ],
  };
}

describe('puzzleLoader', () => {
  afterEach(() => {
    clearPuzzleLoaderCache();
    vi.restoreAllMocks();
  });

  it('packs and unpacks (season, episode, lineIndex) losslessly', () => {
    const packed = packPuzzlePointer(5, 14, 237);
    expect(packed).toBe(5_140_237);
    expect(unpackPuzzlePointer(packed)).toEqual({
      packed: 5_140_237,
      season: 5,
      episode: 14,
      lineIndex: 237,
    });

    expect(packPuzzlePointer(1, 1, 5)).toBe(1_010_005);
    expect(unpackPuzzlePointer(1_010_005)).toEqual({
      packed: 1_010_005,
      season: 1,
      episode: 1,
      lineIndex: 5,
    });
  });

  it('rejects out-of-range coordinates when packing or unpacking', () => {
    expect(() => packPuzzlePointer(0, 1, 10)).toThrow(RangeError);
    expect(() => packPuzzlePointer(1, 100, 10)).toThrow(RangeError);
    expect(() => packPuzzlePointer(1, 1, 10_000)).toThrow(RangeError);
    expect(() => packPuzzlePointer(1, 1, -1)).toThrow(RangeError);
    expect(() => unpackPuzzlePointer(999_999)).toThrow(RangeError);
    expect(() => unpackPuzzlePointer(1_000_005)).toThrow(RangeError); // episode === 0
  });

  it('resolves Euclidean modulo schedule indices across epoch, wrap-around, and pre-epoch dates', () => {
    expect(resolveScheduleIndex('2026-01-01', 100)).toBe(0);
    expect(resolveScheduleIndex('2026-01-02', 100)).toBe(1);
    expect(resolveScheduleIndex('2026-04-11', 100)).toBe(0); // +100 days wraps to 0
    expect(resolveScheduleIndex('2025-12-31', 100)).toBe(99); // -1 day wraps cleanly to 99
  });

  it('lazy-loads only the target season bundle and exposes hasSpeakerAttribution accurately', async () => {
    const requestedUrls: string[] = [];
    const schedule = [packPuzzlePointer(1, 1, 6), packPuzzlePointer(5, 14, 7)];

    const fetcher = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      if (url.endsWith('data/puzzles.json')) {
        return new Response(JSON.stringify(schedule), { status: 200 });
      }
      if (url.endsWith('data/season-5.json')) {
        return new Response(
          JSON.stringify(createMockSeasonBundle(5, 14, 'The Box', true)),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const puzzle = await loadDailyPuzzle('2026-01-02', {
      baseUrl: '/',
      fetcher,
      episodes: MOCK_EPISODES,
    });

    expect(requestedUrls).toEqual(['/data/puzzles.json', '/data/season-5.json']);
    expect(puzzle.caseNumber).toBe(2);
    expect(puzzle.scheduleIndex).toBe(1);
    expect(puzzle.metadata.title).toBe('The Box');
    expect(puzzle.targetLine.index).toBe(7);
    expect(puzzle.targetLine.speaker).toBe('Holt');
    expect(puzzle.hasSpeakerAttribution).toBe(true);
  });

  it('sets hasSpeakerAttribution to false when a fallback line lacks speaker attribution', async () => {
    const schedule = [packPuzzlePointer(1, 1, 6)];
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('data/puzzles.json')) {
        return new Response(JSON.stringify(schedule), { status: 200 });
      }
      return new Response(
        JSON.stringify(createMockSeasonBundle(1, 1, 'Pilot', false)),
        { status: 200 },
      );
    });

    const puzzle = await loadDailyPuzzle('2026-01-01', {
      baseUrl: '/',
      fetcher,
      episodes: MOCK_EPISODES,
    });

    expect(puzzle.targetLine.speaker).toBeNull();
    expect(puzzle.hasSpeakerAttribution).toBe(false);
  });

  it('caches global schedule and season requests and evicts failed promises for clean retry', async () => {
    let failFirst = true;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (failFirst) {
        failFirst = false;
        return new Response('Gateway Timeout', { status: 504 });
      }
      if (url.endsWith('data/puzzles.json')) {
        return new Response(JSON.stringify([packPuzzlePointer(1, 1, 5)]), { status: 200 });
      }
      return new Response(JSON.stringify(createMockSeasonBundle(1, 1, 'Pilot', true)), {
        status: 200,
      });
    });

    await expect(loadPuzzleSchedule({ baseUrl: '/' })).rejects.toThrow(/HTTP 504/);

    // Subsequent retry succeeds and caches the resolved promise
    const firstOk = await loadPuzzleSchedule({ baseUrl: '/' });
    const secondOk = await loadPuzzleSchedule({ baseUrl: '/' });
    expect(firstOk).toEqual([1_010_005]);
    expect(secondOk).toBe(firstOk);

    const b1 = await loadSeasonBundle(1, { baseUrl: '/' });
    const b2 = await loadSeasonBundle(1, { baseUrl: '/' });
    expect(b1.season).toBe(1);
    expect(b2).toBe(b1);
    // 1 failed schedule + 1 ok schedule + 1 ok season-1 = 3 network calls total
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('chains error cause cleanly when an endpoint returns HTML instead of JSON', async () => {
    const htmlFallbackFetcher = vi.fn(
      async () => new Response('<!DOCTYPE html><html></html>', { status: 200 }),
    );

    let caughtError: Error | undefined;
    try {
      await loadPuzzleSchedule({ baseUrl: '/', fetcher: htmlFallbackFetcher });
    } catch (err) {
      caughtError = err as Error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect(caughtError?.message).toMatch(/Invalid JSON payload/);
    expect(caughtError?.cause).toBeDefined();
  });
});
