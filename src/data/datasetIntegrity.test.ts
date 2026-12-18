import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import episodesData from './episodes.json';
import charactersData from './characters.json';
import { isValidDateKey } from '../lib/dateUtils';
import { unpackPuzzlePointer } from '../lib/puzzleLoader';
import type { CharacterEntry, EpisodeMetadata, SeasonBundle } from '../types';

const ROOT = path.resolve(__dirname, '../..');
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');

describe('Brooklyn Nine-Nine compiled dataset integrity', () => {
  const episodes = episodesData as EpisodeMetadata[];
  const characters = charactersData as CharacterEntry[];
  const puzzles = JSON.parse(
    fs.readFileSync(path.join(PUBLIC_DATA, 'puzzles.json'), 'utf8'),
  ) as number[];

  const seasonBundles = new Map<number, SeasonBundle>();
  for (let s = 1; s <= 8; s += 1) {
    const bundle = JSON.parse(
      fs.readFileSync(path.join(PUBLIC_DATA, `season-${s}.json`), 'utf8'),
    ) as SeasonBundle;
    seasonBundles.set(s, bundle);
  }

  it('contains all 153 episodes across Seasons 1-8 with complete metadata', () => {
    expect(episodes).toHaveLength(153);

    const expectedPerSeason: Record<number, number> = {
      1: 22,
      2: 23,
      3: 23,
      4: 22,
      5: 22,
      6: 18,
      7: 13,
      8: 10,
    };

    for (let s = 1; s <= 8; s += 1) {
      const seasonEps = episodes.filter((ep) => ep.season === s);
      expect(seasonEps).toHaveLength(expectedPerSeason[s]!);
      expect(seasonBundles.get(s)?.episodes).toHaveLength(expectedPerSeason[s]!);
    }

    for (const ep of episodes) {
      expect(isValidDateKey(ep.airDate)).toBe(true);
      expect(ep.title.trim().length).toBeGreaterThan(0);
      expect(ep.director.trim().length).toBeGreaterThan(0);
      expect(ep.writers.trim().length).toBeGreaterThan(0);
      expect(ep.imdbRating).toBeGreaterThan(0);
      expect(ep.imdbRating).toBeLessThanOrEqual(10);
      expect(ep.lineCount).toBeGreaterThanOrEqual(40);
    }
  });

  it('includes canonical character catalog sorted by lineCount descending with rich aliases', () => {
    const canonicalNames = new Set(characters.map((c) => c.canonical));
    const requiredCoreCharacters = [
      'Jake',
      'Holt',
      'Amy',
      'Terry',
      'Rosa',
      'Charles',
      'Gina',
      'Hitchcock',
      'Scully',
      'Kevin',
      'Doug Judy',
      'Pimento',
      'Wuntch',
      'The Vulture',
      'Bill',
      'Cheddar',
    ];

    for (const name of requiredCoreCharacters) {
      expect(canonicalNames.has(name)).toBe(true);
    }

    for (let i = 1; i < characters.length; i += 1) {
      expect(characters[i - 1]!.lineCount).toBeGreaterThanOrEqual(characters[i]!.lineCount);
    }
  });

  it('enforces candidate bounds, speaker attribution, and anti-clustering across all daily puzzles', () => {
    expect(puzzles.length).toBeGreaterThanOrEqual(365);
    const canonicalNames = new Set(characters.map((c) => c.canonical));
    const unpacked = puzzles.map((p) => unpackPuzzlePointer(p));
    const representedSeasons = new Set<number>();

    for (let i = 0; i < unpacked.length; i += 1) {
      const ptr = unpacked[i]!;
      representedSeasons.add(ptr.season);

      const bundle = seasonBundles.get(ptr.season)!;
      const ep = bundle.episodes.find((item) => item.episode === ptr.episode);
      expect(ep).toBeDefined();

      const lines = ep!.lines;
      // Guarantee >= 5 lines before and >= 5 lines after
      expect(ptr.lineIndex).toBeGreaterThanOrEqual(5);
      expect(ptr.lineIndex).toBeLessThan(lines.length - 5);

      const target = lines[ptr.lineIndex]!;
      expect(target.speaker).not.toBeNull();
      expect(canonicalNames.has(target.speaker!)).toBe(true);
      expect(target.text.length).toBeGreaterThanOrEqual(35);
      expect(target.text.length).toBeLessThanOrEqual(220);
      expect(target.text.trim().split(/\s+/).length).toBeGreaterThanOrEqual(7);

      // Same-scene immediate neighbors
      const prev = lines[ptr.lineIndex - 1]!;
      const next = lines[ptr.lineIndex + 1]!;
      expect(prev.scene ?? 0).toBe(target.scene ?? 0);
      expect(next.scene ?? 0).toBe(target.scene ?? 0);

      // Anti-clustering (including circular wrap-around):
      // 1) No same episode within 10-day window
      for (let k = 1; k <= 9; k += 1) {
        const neighbor = unpacked[(i - k + unpacked.length) % unpacked.length]!;
        const sameEpisode =
          neighbor.season === ptr.season && neighbor.episode === ptr.episode;
        expect(sameEpisode).toBe(false);
      }

      // 2) No same season 3 days in a row
      const prev1 = unpacked[(i - 1 + unpacked.length) % unpacked.length]!;
      const prev2 = unpacked[(i - 2 + unpacked.length) % unpacked.length]!;
      expect(ptr.season === prev1.season && ptr.season === prev2.season).toBe(false);
    }

    // All 8 seasons represented in the puzzle schedule
    expect([...representedSeasons].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
