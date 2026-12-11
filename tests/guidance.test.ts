import { describe, it, expect } from 'vitest';
import { Guidance, HintLimiter, cutDirection, type FrameInfo } from '../src/counting/guidance';
import { det, W, H } from './helpers';

const cfg = {
  noBillsMs: 3000,
  acercaMaxPct: 8,
  alejaMinPct: 90,
  edgeMarginPct: 1,
  oscuroLuma: 40,
  areaMinPct: 1,
  confianzaBaja: 0.25,
};
// A 400x300 box = 12% of the frame, centered: no hint by itself.
const ok = (name = 'L100', score = 0.9) => det(name, score, [300, 350, 700, 650]);

function frame(p: Partial<FrameInfo>): FrameInfo {
  return { detections: [ok()], frameW: W, frameH: H, luma: 120, torchSupported: true, torchOn: false, unsure: false, now: 0, ...p };
}

describe('Guidance', () => {
  it('no hint for a well-framed bill', () => {
    expect(new Guidance(cfg).evaluate(frame({}))).toBeNull();
  });
  it('"No veo billetes" only after 3 s without detections', () => {
    const g = new Guidance(cfg);
    g.reset(0);
    expect(g.evaluate(frame({ detections: [], now: 2999 }))).toBeNull();
    expect(g.evaluate(frame({ detections: [], now: 3000 }))).toEqual({ id: 'noBills' });
  });
  it('seeing a bill restarts the 3 s timer', () => {
    const g = new Guidance(cfg);
    g.reset(0);
    g.evaluate(frame({ now: 2500 }));
    expect(g.evaluate(frame({ detections: [], now: 5000 }))).toBeNull();
    expect(g.evaluate(frame({ detections: [], now: 5500 }))).toEqual({ id: 'noBills' });
  });
  it('"Acerca" when the largest box is under 8%', () => {
    const small = det('L100', 0.9, [450, 450, 650, 650]); // 4%
    expect(new Guidance(cfg).evaluate(frame({ detections: [small] }))).toEqual({ id: 'closer' });
  });
  it('"Aleja" when boxes cover over 90%', () => {
    const huge = det('L100', 0.9, [0, 0, 1000, 950]); // 95%
    expect(new Guidance(cfg).evaluate(frame({ detections: [huge] }))).toEqual({ id: 'farther' });
  });
  it('cut bill: direction to move the phone', () => {
    const g = new Guidance(cfg);
    expect(g.evaluate(frame({ detections: [det('L100', 0.9, [0, 300, 400, 600])] }))).toEqual({ id: 'cut', dir: 'left' });
    expect(g.evaluate(frame({ detections: [det('L100', 0.9, [600, 300, 1000, 600])] }))).toEqual({ id: 'cut', dir: 'right' });
    expect(g.evaluate(frame({ detections: [det('L100', 0.9, [300, 0, 700, 300])] }))).toEqual({ id: 'cut', dir: 'up' });
    expect(g.evaluate(frame({ detections: [det('L100', 0.9, [300, 700, 700, 1000])] }))).toEqual({ id: 'cut', dir: 'down' });
  });
  it('dark only when the torch exists and is off', () => {
    const g = new Guidance(cfg);
    expect(g.evaluate(frame({ luma: 20 }))).toEqual({ id: 'dark' });
    expect(g.evaluate(frame({ luma: 20, torchSupported: false }))).toBeNull();
    expect(g.evaluate(frame({ luma: 20, torchOn: true }))).toBeNull();
  });
  it('"no estoy seguro" for mid-confidence frames', () => {
    expect(new Guidance(cfg).evaluate(frame({ unsure: true }))).toEqual({ id: 'unsure' });
  });
  it('ignores tiny and very low-score boxes', () => {
    const g = new Guidance(cfg);
    g.reset(0);
    const noise = [det('L1', 0.9, [0, 0, 50, 50]), det('L1', 0.1)];
    expect(g.evaluate(frame({ detections: noise, now: 3000 }))).toEqual({ id: 'noBills' });
  });
});

describe('cutDirection', () => {
  it('a box touching opposite edges is not "cut"', () => {
    expect(cutDirection(det('L1', 0.9, [0, 300, 1000, 600]), W, H, 1)).toBeNull();
  });
});

describe('HintLimiter', () => {
  it('max one hint every 4 s', () => {
    const l = new HintLimiter(4000, 8000);
    expect(l.allow({ id: 'closer' }, 0)).toBe(true);
    expect(l.allow({ id: 'noBills' }, 3999)).toBe(false);
    expect(l.allow({ id: 'noBills' }, 4000)).toBe(true);
  });
  it('the same hint is not repeated within 8 s', () => {
    const l = new HintLimiter(4000, 8000);
    expect(l.allow({ id: 'closer' }, 0)).toBe(true);
    expect(l.allow({ id: 'closer' }, 5000)).toBe(false);
    expect(l.allow({ id: 'closer' }, 8000)).toBe(true);
  });
  it('cut hints in different directions are different hints', () => {
    const l = new HintLimiter(4000, 8000);
    expect(l.allow({ id: 'cut', dir: 'left' }, 0)).toBe(true);
    expect(l.allow({ id: 'cut', dir: 'right' }, 4000)).toBe(true);
  });
});
