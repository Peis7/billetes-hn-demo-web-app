import { describe, it, expect } from 'vitest';
import { totalPhrase, totalOf, countClasses, joinList } from '../src/counting/phrase';

describe('totalPhrase', () => {
  it('orders from highest value to lowest', () => {
    expect(totalPhrase({ L50: 1, L100: 1 })).toBe('Tienes 150 lempiras: 1 de 100 y 1 de 50.');
  });
  it('single class', () => {
    expect(totalPhrase({ L100: 1 })).toBe('Tienes 100 lempiras: 1 de 100.');
  });
  it('three or more classes use commas and a final "y"', () => {
    expect(totalPhrase({ L5: 2, L500: 1, L20: 3 })).toBe('Tienes 570 lempiras: 1 de 500, 3 de 20 y 2 de 5.');
  });
  it('orders by value, not alphabetically (L100 vs L20 vs L5)', () => {
    expect(totalPhrase({ L5: 1, L20: 1, L100: 1 })).toBe('Tienes 125 lempiras: 1 de 100, 1 de 20 y 1 de 5.');
  });
  it('singular "lempira" for a total of 1', () => {
    expect(totalPhrase({ L1: 1 })).toBe('Tienes 1 lempira: 1 de 1.');
  });
  it('plural counts of one bill type', () => {
    expect(totalPhrase({ L1: 2 })).toBe('Tienes 2 lempiras: 2 de 1.');
  });
  it('empty -> null', () => {
    expect(totalPhrase({})).toBeNull();
    expect(totalPhrase({ L100: 0 })).toBeNull();
  });
});

describe('helpers', () => {
  it('countClasses and totalOf', () => {
    const c = countClasses(['L100', 'L50', 'L100']);
    expect(c).toEqual({ L100: 2, L50: 1 });
    expect(totalOf(c)).toBe(250);
  });
  it('joinList', () => {
    expect(joinList([])).toBe('');
    expect(joinList(['a'])).toBe('a');
    expect(joinList(['a', 'b'])).toBe('a y b');
    expect(joinList(['a', 'b', 'c'])).toBe('a, b y c');
  });
});
