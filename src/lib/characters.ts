import charactersCatalog from '../data/characters.json';
import type { CharacterEntry } from '../types';

export interface CharacterSearchResult {
  entry: CharacterEntry;
  score: number;
  /** Specific alias/nickname matched when the query matched an alias rather than canonical/fullName */
  matchedAlias: string | null;
}

const RANK_PREFIX_PATTERN =
  /^(?:detective|det|sergeant|sgt|lieutenant|lt|captain|capt|cpt|deputy chief|chief|commissioner|officer|agent|dr|professor|mr|mrs|ms)\s+/;

/**
 * Normalizes a character search query or alias for case-, diacritic-, and punctuation-insensitive comparison.
 */
export function normalizeCharacterText(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDefaultCatalog(): readonly CharacterEntry[] {
  return charactersCatalog as CharacterEntry[];
}

/**
 * Looks up a canonical CharacterEntry by canonical name (e.g. "Holt").
 */
export function findCharacterByCanonical(
  canonicalName: string | null | undefined,
  catalog: readonly CharacterEntry[] = getDefaultCatalog(),
): CharacterEntry | null {
  if (!canonicalName) return null;
  const target = normalizeCharacterText(canonicalName);
  return catalog.find((c) => normalizeCharacterText(c.canonical) === target) ?? null;
}

/**
 * Resolves a player's submitted character input against canonical names, full names,
 * rank-stripped names, and nicknames/aliases (e.g. "Velvet Thunder" -> Holt, "The Pontiac Bandit" -> Doug Judy).
 */
export function resolveCharacterGuess(
  rawInput: string,
  catalog: readonly CharacterEntry[] = getDefaultCatalog(),
): CharacterEntry | null {
  const norm = normalizeCharacterText(rawInput);
  if (!norm) return null;

  const stripped = norm.replace(RANK_PREFIX_PATTERN, '').trim();
  const candidates = stripped && stripped !== norm ? [norm, stripped] : [norm];

  for (const key of candidates) {
    for (const entry of catalog) {
      if (normalizeCharacterText(entry.canonical) === key) {
        return entry;
      }
      if (normalizeCharacterText(entry.fullName) === key) {
        return entry;
      }
      for (const alias of entry.aliases) {
        if (normalizeCharacterText(alias) === key) {
          return entry;
        }
      }
    }
  }

  return null;
}

function scoreSingleCandidate(
  queryNorm: string,
  queryTokens: readonly string[],
  entry: CharacterEntry,
): { score: number; matchedAlias: string | null } {
  const canonicalNorm = normalizeCharacterText(entry.canonical);
  const fullNameNorm = normalizeCharacterText(entry.fullName);
  const aliasPairs = entry.aliases.map((raw) => ({
    raw,
    norm: normalizeCharacterText(raw),
  }));

  // Tier 1: Exact canonical match
  if (canonicalNorm === queryNorm) {
    return { score: 1_000, matchedAlias: null };
  }

  // Tier 2: Exact fullName or alias match
  if (fullNameNorm === queryNorm) {
    return { score: 920, matchedAlias: null };
  }
  for (const alias of aliasPairs) {
    if (alias.norm === queryNorm) {
      return { score: 900, matchedAlias: alias.raw };
    }
  }

  // Tier 3: Canonical prefix match ("ja" -> Jake, "ter" -> Terry)
  if (canonicalNorm.startsWith(queryNorm)) {
    return { score: 820, matchedAlias: null };
  }
  if (fullNameNorm.startsWith(queryNorm)) {
    return { score: 780, matchedAlias: null };
  }
  for (const alias of aliasPairs) {
    if (alias.norm.startsWith(queryNorm)) {
      return { score: 760, matchedAlias: alias.raw };
    }
  }

  // Tier 4: All query tokens match word prefixes in canonical, fullName, or an alias
  const matchesAllTokenPrefixes = (target: string): boolean => {
    const targetWords = target.split(' ').filter(Boolean);
    return queryTokens.every((qt) => targetWords.some((tw) => tw.startsWith(qt)));
  };

  if (matchesAllTokenPrefixes(canonicalNorm)) {
    return { score: 720, matchedAlias: null };
  }
  if (matchesAllTokenPrefixes(fullNameNorm)) {
    return { score: 700, matchedAlias: null };
  }
  for (const alias of aliasPairs) {
    if (matchesAllTokenPrefixes(alias.norm)) {
      return { score: 680, matchedAlias: alias.raw };
    }
  }

  // Tier 5: Substring match inside canonical, fullName, or alias
  if (canonicalNorm.includes(queryNorm)) {
    return { score: 540, matchedAlias: null };
  }
  if (fullNameNorm.includes(queryNorm)) {
    return { score: 520, matchedAlias: null };
  }
  for (const alias of aliasPairs) {
    if (alias.norm.includes(queryNorm)) {
      return { score: 500, matchedAlias: alias.raw };
    }
  }

  return { score: 0, matchedAlias: null };
}

/**
 * Ranks characters against an autocomplete query across canonical names, full rank titles,
 * and nicknames/aliases. When `query` is blank, returns the top squad characters by lineCount.
 */
export function searchCharacters(
  query: string,
  limit: number = 8,
  catalog: readonly CharacterEntry[] = getDefaultCatalog(),
): CharacterSearchResult[] {
  const maxResults = Math.max(1, Math.trunc(limit));
  const queryNorm = normalizeCharacterText(query);

  if (!queryNorm) {
    return catalog
      .toSorted((a, b) => b.lineCount - a.lineCount || a.canonical.localeCompare(b.canonical))
      .slice(0, maxResults)
      .map((entry) => ({
        entry,
        score: 100,
        matchedAlias: null,
      }));
  }

  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const matches: CharacterSearchResult[] = [];

  for (const entry of catalog) {
    const { score, matchedAlias } = scoreSingleCandidate(queryNorm, queryTokens, entry);
    if (score > 0) {
      matches.push({ entry, score, matchedAlias });
    }
  }

  return matches
    .toSorted(
      (a, b) =>
        b.score - a.score ||
        b.entry.lineCount - a.entry.lineCount ||
        a.entry.canonical.localeCompare(b.entry.canonical),
    )
    .slice(0, maxResults);
}
