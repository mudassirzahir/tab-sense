import { describe, expect, it } from 'vitest';
import { fuzzyScore, parseLauncherPrefix } from './fuzzy';

describe('fuzzyScore', () => {
  it('boosts exact prefix matches over subsequence matches', () => {
    const exact = fuzzyScore('git', 'GitHub Pull Requests');
    const subseq = fuzzyScore('git', 'Going into testing');
    expect(exact).toBeGreaterThan(subseq);
  });

  it('returns -1 when characters do not match in order', () => {
    expect(fuzzyScore('xyz', 'Tab Sense')).toBe(-1);
  });

  it('returns 0 for empty query', () => {
    expect(fuzzyScore('', 'Anything')).toBe(0);
  });
});

describe('parseLauncherPrefix', () => {
  it('parses command prefix >', () => {
    expect(parseLauncherPrefix('> exclude')).toEqual({
      filterKind: 'command',
      cleanQuery: 'exclude',
    });
  });

  it('parses slash prefixes for bookmarks and history', () => {
    expect(parseLauncherPrefix('/b react')).toEqual({
      filterKind: 'bookmark',
      cleanQuery: 'react',
    });
    expect(parseLauncherPrefix('/h docs')).toEqual({
      filterKind: 'history',
      cleanQuery: 'docs',
    });
  });

  it('falls back to all when no prefix matches', () => {
    expect(parseLauncherPrefix('hello world')).toEqual({
      filterKind: 'all',
      cleanQuery: 'hello world',
    });
  });
});
