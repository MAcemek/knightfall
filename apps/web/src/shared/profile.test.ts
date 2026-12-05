import { describe, expect, it } from 'vitest';
import { cleanPlayerName, isGeneratedName } from './profile.ts';

describe('isGeneratedName', () => {
  it('spots the random name every new player starts with', () => {
    expect(isGeneratedName('SwiftKnight42')).toBe(true);
    expect(isGeneratedName('GoldenZugzwang10')).toBe(true);
  });
  it('leaves names people chose alone', () => {
    expect(isGeneratedName('Ana')).toBe(false);
    expect(isGeneratedName('SwiftKnight')).toBe(false);
    expect(isGeneratedName('Swift Knight 42')).toBe(false);
    expect(isGeneratedName('')).toBe(false);
  });
});

describe('cleanPlayerName', () => {
  it('trims, squeezes spaces and needs two characters', () => {
    expect(cleanPlayerName('  Ana   Lee ')).toBe('Ana Lee');
    expect(cleanPlayerName(' A ')).toBeNull();
  });
});
