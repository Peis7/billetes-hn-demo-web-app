// Generates the PWA icons in public/icons/ with no dependencies (raw PNG via zlib).
// Design: a yellow bill with a black circle on black, high contrast.
//   node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const YELLOW = [0xff, 0xd4, 0x00];
const BLACK = [0, 0, 0];

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x + 0.5, y + 0.5);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Bill drawing; `k` scales the artwork (smaller for maskable safe zone). */
function bill(size, k) {
  const c = size / 2;
  const w = size * 0.78 * k;
  const h = size * 0.46 * k;
  const r = size * 0.06 * k; // corner radius
  const circleR = h * 0.28;
  return (x, y) => {
    const dx = Math.abs(x - c) - (w / 2 - r);
    const dy = Math.abs(y - c) - (h / 2 - r);
    const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
    if (outside > 0) return BLACK;
    if (Math.hypot(x - c, y - c) < circleR) return BLACK;
    return YELLOW;
  };
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, bill(192, 1)));
writeFileSync('public/icons/icon-512.png', png(512, bill(512, 1)));
writeFileSync('public/icons/icon-maskable-512.png', png(512, bill(512, 0.72)));
writeFileSync(
  'public/icons/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#000"/>
  <rect x="11" y="27" width="78" height="46" rx="6" fill="#ffd400"/>
  <circle cx="50" cy="50" r="13" fill="#000"/>
</svg>
`,
);
console.log('icons written to public/icons/');
