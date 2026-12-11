// Parses a spoken or typed amount in Spanish into an integer 1..10000.
// Accepts digits ("150", "1,500", "1.500", "L 150") and words ("ciento cincuenta",
// "dos mil quinientos", "veintidós"), with filler words ("tengo", "lempiras")
// ignored. Returns null if nothing valid is found. Pure logic, unit-tested.

export const MIN_AMOUNT = 1;
export const MAX_AMOUNT = 10000;

const WORDS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23,
  veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100,
  doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
  seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};

function normalize(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // accents
      // thousands separators: 1,500 / 1.500 / 1 500 -> 1500
      .replace(/(\d)[.,\s](?=\d{3}\b)/g, '$1')
      // "L150" / "l 150" -> "150"
      .replace(/\bl\s*(?=\d)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  );
}

/** Words for amounts far above the range: the whole answer is invalid. */
const TOO_BIG = new Set(['millon', 'millones', 'billon', 'billones']);

export function parseAmount(text: string): number | null {
  const tokens = normalize(text).split(' ').filter(Boolean);
  if (tokens.some((t) => TOO_BIG.has(t))) return null;
  let total = 0;
  let current = 0;
  let found = false;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      current += Number(t);
      found = true;
    } else if (t === 'mil') {
      current = (current || 1) * 1000;
      total += current;
      current = 0;
      found = true;
    } else if (t in WORDS) {
      current += WORDS[t]!;
      found = true;
    }
    // anything else ("tengo", "lempiras", "y", "son") is ignored
  }
  const value = total + current;
  return found && value >= MIN_AMOUNT && value <= MAX_AMOUNT ? value : null;
}
