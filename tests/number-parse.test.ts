import { describe, it, expect } from 'vitest';
import { parseAmount } from '../src/feedback/number-parse';

describe('parseAmount: digits', () => {
  it.each([
    ['150', 150],
    ['150 lempiras', 150],
    ['L 150', 150],
    ['L150', 150],
    ['1,500', 1500],
    ['1.500', 1500],
    ['1 500', 1500],
    ['10000', 10000],
    ['1', 1],
  ])('%s -> %i', (text, n) => expect(parseAmount(text)).toBe(n));
});

describe('parseAmount: words', () => {
  it.each([
    ['uno', 1],
    ['un lempira', 1],
    ['cinco', 5],
    ['quince', 15],
    ['veinte', 20],
    ['veintidós', 22],
    ['veintiún lempiras', 21],
    ['treinta y cinco', 35],
    ['noventa y nueve', 99],
    ['cien', 100],
    ['cien lempiras', 100],
    ['ciento cincuenta', 150],
    ['ciento uno', 101],
    ['doscientos', 200],
    ['quinientos cincuenta', 550],
    ['setecientos setenta y siete', 777],
    ['novecientos noventa y nueve', 999],
    ['mil', 1000],
    ['mil quinientos', 1500],
    ['dos mil', 2000],
    ['dos mil quinientos veinte', 2520],
    ['nueve mil novecientos noventa y nueve', 9999],
    ['diez mil', 10000],
    ['Tengo ciento cincuenta lempiras', 150],
    ['CIENTO CINCUENTA', 150],
    ['2 mil', 2000],
  ])('%s -> %i', (text, n) => expect(parseAmount(text)).toBe(n));
});

describe('parseAmount: invalid', () => {
  it.each([[''], ['hola'], ['lempiras'], ['0'], ['cero'], ['10001'], ['once mil'], ['un millón']])('%s -> null', (text) =>
    expect(parseAmount(text)).toBeNull(),
  );
});

describe('parseAmount: every value 1..10000 written with digits', () => {
  it('round-trips', () => {
    for (let n = 1; n <= 10000; n++) expect(parseAmount(String(n))).toBe(n);
  });
});
