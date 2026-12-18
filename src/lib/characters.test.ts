import { describe, expect, it } from 'vitest';
import {
  findCharacterByCanonical,
  resolveCharacterGuess,
  searchCharacters,
} from './characters';

describe('characters alias resolution & multi-tier search', () => {
  it('resolves canonical names, full precinct titles, and nicknames case-insensitively', () => {
    expect(resolveCharacterGuess('Jake')?.canonical).toBe('Jake');
    expect(resolveCharacterGuess('Detective Jake Peralta')?.canonical).toBe('Jake');
    expect(resolveCharacterGuess('jake peralta')?.canonical).toBe('Jake');

    expect(resolveCharacterGuess('Holt')?.canonical).toBe('Holt');
    expect(resolveCharacterGuess('Captain Raymond Holt')?.canonical).toBe('Holt');
    expect(resolveCharacterGuess('Ray Holt')?.canonical).toBe('Holt');
    expect(resolveCharacterGuess('Velvet Thunder')?.canonical).toBe('Holt');

    expect(resolveCharacterGuess('Doug Judy')?.canonical).toBe('Doug Judy');
    expect(resolveCharacterGuess('The Pontiac Bandit')?.canonical).toBe('Doug Judy');

    expect(resolveCharacterGuess('Sergeant Terry Jeffords')?.canonical).toBe('Terry');
    expect(resolveCharacterGuess('The Ebony Falcon')?.canonical).toBe('Terry');
    expect(resolveCharacterGuess('Amy Santiago')?.canonical).toBe('Amy');
    expect(resolveCharacterGuess('Rosa Diaz')?.canonical).toBe('Rosa');
    expect(resolveCharacterGuess('Charles Boyle')?.canonical).toBe('Charles');
    expect(resolveCharacterGuess('Gina Linetti')?.canonical).toBe('Gina');
    expect(resolveCharacterGuess('Keith Pembroke')?.canonical).toBe('The Vulture');
    expect(resolveCharacterGuess('C.J.')?.canonical).toBe('CJ');
    expect(resolveCharacterGuess('Not A Real Detective')).toBeNull();
  });

  it('ranks autocomplete results across exact, prefix, alias, and lineCount tie-breakers', () => {
    // Empty query returns top main cast ordered by lineCount
    const topDefault = searchCharacters('', 5);
    expect(topDefault).toHaveLength(5);
    expect(topDefault[0]?.entry.canonical).toBe('Jake');

    // Nickname search surfaces matchedAlias
    const velvetResults = searchCharacters('velvet', 5);
    expect(velvetResults[0]?.entry.canonical).toBe('Holt');
    expect(velvetResults[0]?.matchedAlias).toBe('Velvet Thunder');

    const pontiacResults = searchCharacters('pontiac', 5);
    expect(pontiacResults[0]?.entry.canonical).toBe('Doug Judy');
    expect(pontiacResults[0]?.matchedAlias).toMatch(/Pontiac Bandit/i);

    // Shared family surname ranks main squad character Amy ahead of guest family members
    const santiagoResults = searchCharacters('santiago', 5);
    expect(santiagoResults[0]?.entry.canonical).toBe('Amy');

    expect(findCharacterByCanonical('Holt')?.fullName).toBe('Captain Raymond Holt');
  });
});
