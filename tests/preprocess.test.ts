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
