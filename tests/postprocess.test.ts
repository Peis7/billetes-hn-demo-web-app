import { describe, it, expect } from 'vitest';
import { parseE2E } from '../src/inference/postprocess-e2e';
import { parseRawNms, nmsPerClass } from '../src/inference/postprocess-nms';
import { letterboxParams } from '../src/inference/preprocess';

// Same class order as the real models.
const CLASSES = ['L1', 'L10', 'L100', 'L2', 'L20', 'L200', 'L5', 'L50', 'L500'];
// Square 640 frame: no letterbox offset, so frame coords == model coords.
const geo = { lb: letterboxParams(640, 640, 640), frameW: 640, frameH: 640 };

describe('parseE2E ([1, N, 6])', () => {
  const rows = [
    [100, 100, 300, 200, 0.9, 2], // L100
    [400, 100, 600, 200, 0.3, 7], // L50, low score
    [10, 10, 20, 20, 0.1, 0], // below minScore
    [0, 0, 0, 0, 0, 0], // padding row
    [50, 50, 60, 60, 0.95, 42], // invalid class id
  ];
  const data = new Float32Array(rows.flat());
  const dims = [1, rows.length, 6];

  it('keeps rows with score >= minScore and valid class, best first', () => {
    const d = parseE2E(data, dims, CLASSES, 0.25, geo);
    expect(d.map((x) => [x.className, x.score])).toEqual([
      ['L100', expect.closeTo(0.9)],
      ['L50', expect.closeTo(0.3)],
    ]);
    expect([d[0]!.x1, d[0]!.y1, d[0]!.x2, d[0]!.y2]).toEqual([100, 100, 300, 200]);
  });
  it('maps boxes to frame pixels through the letterbox', () => {
    const lgeo = { lb: letterboxParams(1280, 720, 640), frameW: 1280, frameH: 720 };
    const d = parseE2E(new Float32Array([100, 240, 200, 340, 0.8, 1]), [1, 1, 6], CLASSES, 0.25, lgeo);
    expect(d[0]).toMatchObject({ x1: 200, y1: 200, x2: 400, y2: 400, className: 'L10' });
  });
  it('rejects wrong dims', () => {
    expect(() => parseE2E(data, [1, 5, 7], CLASSES, 0.25, geo)).toThrow();
  });
});

/** Builds a channel-major [1, 4 + nc, A] tensor from per-anchor rows. */
function rawTensor(anchors: { cx: number; cy: number; w: number; h: number; scores: Record<number, number> }[]) {
  const nc = CLASSES.length;
  const a = anchors.length;
  const data = new Float32Array((4 + nc) * a);
  anchors.forEach((an, i) => {
    data[i] = an.cx;
    data[a + i] = an.cy;
    data[2 * a + i] = an.w;
    data[3 * a + i] = an.h;
    for (const [c, s] of Object.entries(an.scores)) data[(4 + Number(c)) * a + i] = s;
  });
  return { data, dims: [1, 4 + nc, a] };
}

describe('parseRawNms ([1, 4 + nc, A])', () => {
  it('decodes cxcywh and picks the best class per anchor', () => {
    const { data, dims } = rawTensor([{ cx: 200, cy: 150, w: 200, h: 100, scores: { 2: 0.8, 6: 0.5 } }]);
    const d = parseRawNms(data, dims, CLASSES, 0.25, 0.7, geo);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ x1: 100, y1: 100, x2: 300, y2: 200, className: 'L100' });
    expect(d[0]!.score).toBeCloseTo(0.8);
  });
  it('two overlapping boxes of the same class -> one (the best)', () => {
    const { data, dims } = rawTensor([
      { cx: 200, cy: 150, w: 200, h: 100, scores: { 2: 0.7 } },
      { cx: 205, cy: 152, w: 200, h: 100, scores: { 2: 0.9 } },
    ]);
    const d = parseRawNms(data, dims, CLASSES, 0.25, 0.7, geo);
    expect(d).toHaveLength(1);
    expect(d[0]!.score).toBeCloseTo(0.9);
    expect(d[0]!.x1).toBe(105);
  });
  it('overlapping boxes of different classes are both kept (per-class NMS)', () => {
    const { data, dims } = rawTensor([
      { cx: 200, cy: 150, w: 200, h: 100, scores: { 2: 0.7 } },
      { cx: 205, cy: 152, w: 200, h: 100, scores: { 7: 0.9 } },
    ]);
    expect(parseRawNms(data, dims, CLASSES, 0.25, 0.7, geo).map((x) => x.className)).toEqual(['L50', 'L100']);
  });
  it('same class, separate places -> both kept (two bills of 100)', () => {
    const { data, dims } = rawTensor([
      { cx: 150, cy: 150, w: 200, h: 100, scores: { 2: 0.8 } },
      { cx: 450, cy: 150, w: 200, h: 100, scores: { 2: 0.8 } },
    ]);
    expect(parseRawNms(data, dims, CLASSES, 0.25, 0.7, geo)).toHaveLength(2);
  });
  it('filters anchors below minScore', () => {
    const { data, dims } = rawTensor([{ cx: 200, cy: 150, w: 200, h: 100, scores: { 2: 0.2 } }]);
    expect(parseRawNms(data, dims, CLASSES, 0.25, 0.7, geo)).toEqual([]);
  });
  it('rejects a class count that does not match', () => {
    expect(() => parseRawNms(new Float32Array(84 * 2), [1, 84, 2], CLASSES, 0.25, 0.7, geo)).toThrow();
  });
});

describe('nmsPerClass', () => {
  const c = (x: number, score: number, classId = 0) => ({ box: [x, 0, x + 10, 10] as const, score, classId });
  it('respects the IoU threshold (strictly greater suppresses)', () => {
    // iou([0..10],[5..15]) = 1/3
    expect(nmsPerClass([c(0, 0.9), c(5, 0.8)], 0.3)).toHaveLength(1);
    expect(nmsPerClass([c(0, 0.9), c(5, 0.8)], 0.5)).toHaveLength(2);
  });
  it('caps the number of detections', () => {
    const many = Array.from({ length: 10 }, (_, i) => c(i * 100, 0.5));
    expect(nmsPerClass(many, 0.7, 3)).toHaveLength(3);
  });
});
