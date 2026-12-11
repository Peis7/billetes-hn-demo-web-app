import { describe, it, expect } from 'vitest';
import { percentile, summarize } from '../src/dev/stats';
import { coverTransform } from '../src/dev/overlay';

describe('benchmark stats', () => {
  it('median and p90', () => {
    const t = Array.from({ length: 10 }, (_, i) => (i + 1) * 10); // 10..100
    const s = summarize(t);
    expect(s.runs).toBe(10);
    expect(s.medianMs).toBe(55);
    expect(s.p90Ms).toBe(91);
    expect(s.meanMs).toBe(55);
    expect([s.minMs, s.maxMs]).toEqual([10, 100]);
  });
  it('is order independent', () => {
    expect(summarize([300, 100, 200]).medianMs).toBe(200);
  });
  it('percentile edge cases', () => {
    expect(percentile([5], 90)).toBe(5);
    expect(percentile([], 50)).toBeNaN();
  });
});

describe('coverTransform (object-fit: cover)', () => {
  it('portrait camera on a portrait screen area: fills width, crops height', () => {
    // 720x1280 frame shown in a 360x400 area: scale = max(0.5, 0.3125) = 0.5
    const t = coverTransform(720, 1280, 360, 400);
    expect(t.scale).toBe(0.5);
    expect(t.offsetX).toBe(0);
    expect(t.offsetY).toBe((400 - 640) / 2); // -120: top and bottom cropped
  });
  it('landscape camera in a wide area: fills height, crops width', () => {
    const t = coverTransform(1280, 720, 800, 600);
    expect(t.scale).toBeCloseTo(600 / 720);
    expect(t.offsetY).toBeCloseTo(0);
    expect(t.offsetX).toBeCloseTo((800 - 1280 * (600 / 720)) / 2);
  });
  it('maps the frame center to the element center', () => {
    const t = coverTransform(720, 1280, 360, 400);
    expect(360 * t.scale + t.offsetX).toBe(180);
    expect(640 * t.scale + t.offsetY).toBe(200);
  });
});
