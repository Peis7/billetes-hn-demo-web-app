import { describe, it, expect } from 'vitest';
import { iou, unletterbox, toDetection } from '../src/inference/detection';
import { letterboxParams } from '../src/inference/preprocess';

describe('iou', () => {
  it('identical = 1, disjoint = 0, touching = 0', () => {
    expect(iou([0, 0, 10, 10], [0, 0, 10, 10])).toBe(1);
    expect(iou([0, 0, 10, 10], [20, 20, 30, 30])).toBe(0);
    expect(iou([0, 0, 10, 10], [10, 0, 20, 10])).toBe(0);
  });
  it('half overlap', () => {
    // inter 50, union 150
    expect(iou([0, 0, 10, 10], [5, 0, 15, 10])).toBeCloseTo(1 / 3);
  });
});

describe('unletterbox', () => {
  const lb = letterboxParams(1280, 720, 640); // scale 0.5, padY 140
  it('maps model pixels back to frame pixels', () => {
    expect(unletterbox([0, 140, 640, 500], lb, 1280, 720)).toEqual([0, 0, 1280, 720]);
    expect(unletterbox([100, 240, 200, 340], lb, 1280, 720)).toEqual([200, 200, 400, 400]);
  });
  it('clamps boxes that spill into the padding', () => {
    expect(unletterbox([-10, 100, 700, 600], lb, 1280, 720)).toEqual([0, 0, 1280, 720]);
  });
});

describe('toDetection', () => {
  const geo = { lb: letterboxParams(1280, 720, 640), frameW: 1280, frameH: 720 };
  it('drops boxes that lie only in the padding', () => {
    expect(toDetection([10, 0, 50, 100], 0.9, 0, ['L1'], geo)).toBeNull();
  });
  it('fills class name', () => {
    expect(toDetection([100, 240, 200, 340], 0.9, 1, ['L1', 'L10'], geo)?.className).toBe('L10');
  });
});
