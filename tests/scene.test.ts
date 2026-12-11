import { describe, it, expect } from 'vitest';
import { SceneCounter, signatureOf } from '../src/counting/scene';
import { det, W, H } from './helpers';

const cfg = { confianza: 0.45, confianzaBaja: 0.25, areaMinPct: 1, estable: 8, estableRatio: 0.7 };

function feed(s: SceneCounter, frames: number, make: () => ReturnType<typeof det>[]) {
  const out = [];
  for (let i = 0; i < frames; i++) out.push(s.push(make(), W, H));
  return out;
}

describe('signatureOf', () => {
  it('is order independent', () => {
    expect(signatureOf(['L50', 'L100', 'L50'])).toBe(signatureOf(['L100', 'L50', 'L50']));
  });
});

describe('SceneCounter', () => {
  it('announces after 70% of ESTABLE frames (6 of 8), not before', () => {
    const s = new SceneCounter(cfg);
    const r = feed(s, 6, () => [det('L100'), det('L50')]);
    expect(r.slice(0, 5).every((x) => x.kind === 'pending')).toBe(true);
    expect(r[5]).toMatchObject({ kind: 'announce', total: 150, counts: { L100: 1, L50: 1 } });
  });
  it('tolerates a few noisy frames inside the window', () => {
    const s = new SceneCounter(cfg);
    const seq = [['L100'], ['L100'], ['L20'], ['L100'], [], ['L100'], ['L100'], ['L100']];
    const r = seq.map((names) => s.push(names.map((n) => det(n)), W, H));
    expect(r[7]).toMatchObject({ kind: 'announce', total: 100 });
  });
  it('does not re-announce the same signature', () => {
    const s = new SceneCounter(cfg);
    feed(s, 6, () => [det('L100')]);
    const r = feed(s, 10, () => [det('L100')]);
    expect(r.every((x) => x.kind === 'stable')).toBe(true);
  });
  it('announces a different signature once it becomes stable', () => {
    const s = new SceneCounter(cfg);
    feed(s, 6, () => [det('L100')]);
    const r = feed(s, 6, () => [det('L100'), det('L20')]);
    expect(r.filter((x) => x.kind === 'announce')).toHaveLength(1);
    expect(r[5]).toMatchObject({ kind: 'announce', total: 120 });
  });
  it('re-announces the same bills after they were removed (empty scene stable)', () => {
    const s = new SceneCounter(cfg);
    feed(s, 6, () => [det('L100')]);
    feed(s, 8, () => []);
    const r = feed(s, 6, () => [det('L100')]);
    expect(r[5]).toMatchObject({ kind: 'announce', total: 100 });
  });
  it('never announces an empty scene', () => {
    const s = new SceneCounter(cfg);
    expect(feed(s, 20, () => []).every((x) => x.kind === 'pending')).toBe(true);
  });
  it('two-threshold rule: a mid-confidence bill blocks the total', () => {
    const s = new SceneCounter(cfg);
    const r = feed(s, 10, () => [det('L100'), det('L50', 0.3)]);
    expect(r.every((x) => x.kind === 'unsure')).toBe(true);
  });
  it('ignores detections below CONFIANZA_BAJA', () => {
    const s = new SceneCounter(cfg);
    const r = feed(s, 6, () => [det('L100'), det('L50', 0.2)]);
    expect(r[5]).toMatchObject({ kind: 'announce', total: 100 });
  });
  it('ignores boxes smaller than AREA_MIN (even mid-confidence ones)', () => {
    const s = new SceneCounter(cfg);
    const tiny: [number, number, number, number] = [0, 0, 50, 50]; // 0.25%
    const r = feed(s, 6, () => [det('L100'), det('L500', 0.9, tiny), det('L5', 0.3, tiny)]);
    expect(r[5]).toMatchObject({ kind: 'announce', total: 100 });
  });
  it('returns the counted detections of the announcing frame', () => {
    const s = new SceneCounter(cfg);
    const r = feed(s, 6, () => [det('L100'), det('L1', 0.2)]);
    expect(r[5]!.kind === 'announce' && r[5]!.detections.map((d) => d.className)).toEqual(['L100']);
  });
});
