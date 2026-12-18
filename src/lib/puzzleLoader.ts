import episodesCatalog from '../data/episodes.json';
import type {
  DailyPuzzle,
  EpisodeMetadata,
  SeasonBundle,
  UnpackedPuzzlePointer,
} from '../types';
import {
  EPOCH_DATE_KEY,
  getCaseNumberForDateKey,
  getDayOffsetFromEpoch,
  getUtcDateKey,
} from './dateUtils';

export const SEASON_MULTIPLIER = 1_000_000;
export const EPISODE_MULTIPLIER = 10_000;
export const MAX_PACKED_EPISODE = 99;
export const MAX_PACKED_LINE_INDEX = 9_999;

export type JsonFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface PuzzleLoaderOptions {
  /** Base path prefix (defaults to import.meta.env.BASE_URL or "/") */
  baseUrl?: string;
  /** Custom fetch implementation for unit tests */
  fetcher?: JsonFetcher;
  /** Optional override episode metadata catalog for isolated unit testing */
  episodes?: readonly EpisodeMetadata[];
  /** Epoch date key override (defaults to "2026-01-01") */
  epochDateKey?: string;
}

let scheduleCacheKey: string | null = null;
let schedulePromise: Promise<number[]> | null = null;
const seasonBundleCache = new Map<string, Promise<SeasonBundle>>();

const defaultEpisodesByKey = new Map<string, EpisodeMetadata>();
for (const ep of episodesCatalog as EpisodeMetadata[]) {
  defaultEpisodesByKey.set(`${ep.season}:${ep.episode}`, ep);
}

function normalizeBaseUrl(baseUrl?: string): string {
  const raw = baseUrl ?? import.meta.env.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

/**
 * Packs `(season, episode, lineIndex)` coordinates into a single 32-bit safe integer:
 * `packed = season * 1_000_000 + episode * 10_000 + lineIndex`
 */
export function packPuzzlePointer(season: number, episode: number, lineIndex: number): number {
  if (!Number.isInteger(season) || season < 1 || season > 99) {
    throw new RangeError(`Invalid season for packing (expected 1..99): ${String(season)}`);
  }
  if (!Number.isInteger(episode) || episode < 1 || episode > MAX_PACKED_EPISODE) {
    throw new RangeError(`Invalid episode for packing (expected 1..99): ${String(episode)}`);
  }
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex > MAX_PACKED_LINE_INDEX) {
    throw new RangeError(
      `Invalid lineIndex for packing (expected 0..${MAX_PACKED_LINE_INDEX}): ${String(lineIndex)}`,
    );
  }

  return season * SEASON_MULTIPLIER + episode * EPISODE_MULTIPLIER + lineIndex;
}

/**
 * Unpacks a packed integer pointer `season * 1_000_000 + episode * 10_000 + lineIndex`
 * back into its constituent coordinates.
 */
export function unpackPuzzlePointer(packed: number): UnpackedPuzzlePointer {
  if (!Number.isInteger(packed) || packed < SEASON_MULTIPLIER + EPISODE_MULTIPLIER) {
    throw new RangeError(`Invalid packed puzzle pointer: ${String(packed)}`);
  }

  const season = Math.floor(packed / SEASON_MULTIPLIER);
  const episode = Math.floor((packed % SEASON_MULTIPLIER) / EPISODE_MULTIPLIER);
  const lineIndex = packed % EPISODE_MULTIPLIER;

  if (season < 1 || season > 99 || episode < 1 || episode > MAX_PACKED_EPISODE || lineIndex < 0) {
    throw new RangeError(`Packed puzzle pointer decoded out-of-range coordinates: ${String(packed)}`);
  }

  return {
    packed,
    season,
    episode,
    lineIndex,
  };
}

/**
 * Maps any YYYY-MM-DD date key deterministically onto `[0, scheduleLength - 1]`
 * using Euclidean modulo so wrap-around and pre-epoch dates remain valid.
 */
export function resolveScheduleIndex(
  dateKey: string,
  scheduleLength: number,
  epochDateKey: string = EPOCH_DATE_KEY,
): number {
  if (!Number.isInteger(scheduleLength) || scheduleLength <= 0) {
    throw new RangeError(`Schedule length must be a positive integer, received: ${String(scheduleLength)}`);
  }
  const offset = getDayOffsetFromEpoch(dateKey, epochDateKey);
  return ((offset % scheduleLength) + scheduleLength) % scheduleLength;
}

async function fetchJsonResource<T>(url: string, fetcher: JsonFetcher): Promise<T> {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch puzzle resource "${url}" (HTTP ${response.status})`);
  }
  try {
    return (await response.json()) as T;
  } catch (err) {
    throw new Error(`Invalid JSON payload returned for puzzle resource "${url}"`, {
      cause: err,
    });
  }
}

/**
 * Lazily fetches and caches `public/data/puzzles.json`.
 * Failed fetches are evicted from cache so transient offline errors can retry cleanly.
 */
export function loadPuzzleSchedule(options: PuzzleLoaderOptions = {}): Promise<number[]> {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetcher = options.fetcher ?? fetch;
  const url = `${baseUrl}data/puzzles.json`;

  if (!options.fetcher && schedulePromise && scheduleCacheKey === url) {
    return schedulePromise;
  }

  const pending = fetchJsonResource<unknown>(url, fetcher).then((payload) => {
    if (!Array.isArray(payload) || payload.length === 0 || !payload.every((n) => Number.isInteger(n))) {
      throw new Error(`Malformed puzzle schedule at "${url}": expected non-empty integer array`);
    }
    // Reject malformed coordinates before a schedule can invalidate saved cases.
    payload.forEach(unpackPuzzlePointer);
    return payload as number[];
  });

  if (!options.fetcher) {
    const tracked = pending.catch((err: unknown) => {
      if (schedulePromise === tracked) {
        schedulePromise = null;
        scheduleCacheKey = null;
      }
      throw err;
    });
    scheduleCacheKey = url;
    schedulePromise = tracked;
    return tracked;
  }

  return pending;
}

/**
 * Lazily fetches and caches `public/data/season-{season}.json` for a single season.
 */
export function loadSeasonBundle(
  season: number,
  options: PuzzleLoaderOptions = {},
): Promise<SeasonBundle> {
  if (!Number.isInteger(season) || season < 1 || season > 8) {
    return Promise.reject(new RangeError(`Season must be an integer between 1 and 8, received: ${String(season)}`));
  }

  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetcher = options.fetcher ?? fetch;
  const url = `${baseUrl}data/season-${season}.json`;

  if (!options.fetcher) {
    const cached = seasonBundleCache.get(url);
    if (cached) {
      return cached;
    }
  }

  // A first visit can finish loading before the worker takes control. Warm only that season.
  if (import.meta.env.PROD && !options.fetcher && navigator.serviceWorker && !navigator.serviceWorker.controller) {
    const warm = () => void fetch(url).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', warm, { once: true });
  }
  const pending = fetchJsonResource<SeasonBundle>(url, fetcher).then((bundle) => {
    if (!bundle || bundle.season !== season || !Array.isArray(bundle.episodes)) {
      throw new Error(`Malformed season bundle at "${url}"`);
    }
    return bundle;
  });

  if (!options.fetcher) {
    const tracked = pending.catch((err: unknown) => {
      if (seasonBundleCache.get(url) === tracked) {
        seasonBundleCache.delete(url);
      }
      throw err;
    });
    seasonBundleCache.set(url, tracked);
    return tracked;
  }

  return pending;
}

function lookupEpisodeMetadata(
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
 * Resolves and loads the complete daily puzzle for a UTC date key (defaulting to today in UTC),
 * fetching only the schedule and the single required season transcript bundle.
 */
export async function loadDailyPuzzle(
  dateKey?: string,
  options: PuzzleLoaderOptions = {},
  loadedSchedule?: readonly number[],
): Promise<DailyPuzzle> {
  const effectiveDateKey = dateKey ?? getUtcDateKey();
  const epochDateKey = options.epochDateKey ?? EPOCH_DATE_KEY;

  const schedule = loadedSchedule ?? await loadPuzzleSchedule(options);
  const scheduleIndex = resolveScheduleIndex(effectiveDateKey, schedule.length, epochDateKey);
  const packed = schedule[scheduleIndex];
  if (packed === undefined) {
    throw new Error(`Missing packed puzzle entry at scheduleIndex=${scheduleIndex}`);
  }

  const pointer = unpackPuzzlePointer(packed);
  const metadata = lookupEpisodeMetadata(pointer.season, pointer.episode, options.episodes);
  if (!metadata) {
    throw new Error(
      `Episode metadata not found for S${String(pointer.season).padStart(2, '0')}E${String(pointer.episode).padStart(2, '0')}`,
    );
  }

  const seasonBundle = await loadSeasonBundle(pointer.season, options);
  const episodeTranscript = seasonBundle.episodes.find(
    (ep) => ep.season === pointer.season && ep.episode === pointer.episode,
  );
  if (!episodeTranscript) {
    throw new Error(
      `Episode transcript missing in season-${pointer.season}.json for episode ${pointer.episode}`,
    );
  }

  const targetLine = episodeTranscript.lines[pointer.lineIndex];
  if (!targetLine) {
    throw new RangeError(
      `Target line index ${pointer.lineIndex} out of bounds for S${pointer.season}E${pointer.episode} (${episodeTranscript.lines.length} lines)`,
    );
  }

  const hasSpeakerAttribution =
    typeof targetLine.speaker === 'string' && targetLine.speaker.trim().length > 0;

  return {
    dateKey: effectiveDateKey,
    caseNumber: getCaseNumberForDateKey(effectiveDateKey, epochDateKey),
    scheduleIndex,
    pointer,
    metadata,
    lines: episodeTranscript.lines,
    targetLine,
    hasSpeakerAttribution,
  };
}

/**
 * Clears in-memory schedule and season bundle caches (used in unit tests).
 */
export function clearPuzzleLoaderCache(): void {
  scheduleCacheKey = null;
  schedulePromise = null;
  seasonBundleCache.clear();
}
