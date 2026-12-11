import { describe, it, expect } from 'vitest';
import { letterboxParams, rgbaToNchw } from '../src/inference/preprocess';

describe('letterboxParams', () => {
  it('landscape 1280x720 -> 640: pads top and bottom', () => {
    expect(letterboxParams(1280, 720, 640)).toEqual({ scale: 0.5, newW: 640, newH: 360, padX: 0, padY: 140, size: 640 });
  });
  it('portrait 720x1280 -> 640: pads left and right', () => {
    const lb = letterboxParams(720, 1280, 640);
    expect([lb.newW, lb.newH, lb.padX, lb.padY]).toEqual([360, 640, 140, 0]);
  });
  it('square input is not padded; small input is upscaled', () => {
    expect(letterboxParams(320, 320, 640)).toMatchObject({ scale: 2, padX: 0, padY: 0 });
  });
  it('rejects empty frames', () => {
    expect(() => letterboxParams(0, 10, 640)).toThrow();
  });
});

describe('rgbaToNchw', () => {
  it('splits RGBA into planar RGB in [0,1] and drops alpha', () => {
    // 2x2 image: red, green, blue, white
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 0]);
    const t = rgbaToNchw(rgba, 2);
    expect(Array.from(t)).toEqual([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]);
  });
  it('rejects a wrong buffer size', () => {
    expect(() => rgbaToNchw(new Uint8ClampedArray(10), 2)).toThrow();
  });
});

import { meanLuma } from '../src/inference/preprocess';

describe('meanLuma', () => {
  it('averages only the image area, not the gray padding', () => {
    // 4x4 square; image is the middle 4x2 rows (padY 1), black; padding gray 114.
    const lb = { scale: 1, newW: 4, newH: 2, padX: 0, padY: 1, size: 4 };
    const rgba = new Uint8ClampedArray(4 * 4 * 4).fill(114);
    for (let y = 1; y <= 2; y++) for (let x = 0; x < 4; x++) rgba.fill(0, (y * 4 + x) * 4, (y * 4 + x) * 4 + 3);
    expect(meanLuma(rgba, lb, 1)).toBe(0);
  });
  it('white is 255', () => {
    const lb = { scale: 1, newW: 2, newH: 2, padX: 0, padY: 0, size: 2 };
    expect(meanLuma(new Uint8ClampedArray(16).fill(255), lb, 1)).toBeCloseTo(255);
  });
});
