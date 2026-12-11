// Framing hints (REQUIREMENTS §6.4) and their rate limiter. Pure logic.
import type { Detection } from '../inference/detection';
import { boxAreaPct } from './scene';

export type CutDir = 'left' | 'right' | 'up' | 'down';

export type Hint =
  | { id: 'dark' }
  | { id: 'noBills' }
  | { id: 'farther' }
  | { id: 'cut'; dir: CutDir }
  | { id: 'closer' }
  | { id: 'unsure' };

export interface GuidanceConfig {
  noBillsMs: number;
  acercaMaxPct: number;
  alejaMinPct: number;
  edgeMarginPct: number;
  oscuroLuma: number;
  /** Ignore boxes below this % of the frame (AREA_MIN_PCT). */
  areaMinPct: number;
  /** Lowest score considered at all (CONFIANZA_BAJA). */
  confianzaBaja: number;
}

export interface FrameInfo {
  detections: readonly Detection[];
  frameW: number;
  frameH: number;
  /** Mean luma 0-255 of the camera image. */
  luma: number;
  torchSupported: boolean;
  torchOn: boolean;
  /** Scene said the frame has mid-confidence bills. */
  unsure: boolean;
  now: number;
}

/** Which edge a cut box touches, as the direction to move the phone. */
export function cutDirection(d: Detection, frameW: number, frameH: number, marginPct: number): CutDir | null {
  const mx = (frameW * marginPct) / 100;
  const my = (frameH * marginPct) / 100;
  const left = d.x1 <= mx;
  const right = d.x2 >= frameW - mx;
  const top = d.y1 <= my;
  const bottom = d.y2 >= frameH - my;
  // Touching both opposite edges means "too close", not "cut on one side".
  if (left && !right) return 'left';
  if (right && !left) return 'right';
  if (top && !bottom) return 'up';
  if (bottom && !top) return 'down';
  return null;
}

/**
 * Picks at most one hint per frame. Priority: dark, no bills, too close,
 * cut bill, too far, unsure. "Boxes cover" uses the sum of box areas
 * (overlaps count twice; good enough for "bill fills the screen").
 */
export class Guidance {
  private lastSeenAt: number | null = null;

  constructor(private readonly cfg: GuidanceConfig) {}

  reset(now: number): void {
    this.lastSeenAt = now;
  }

  evaluate(f: FrameInfo): Hint | null {
    const c = this.cfg;
    if (this.lastSeenAt === null) this.lastSeenAt = f.now;
    const dets = f.detections.filter(
      (d) => d.score >= c.confianzaBaja && boxAreaPct(d, f.frameW, f.frameH) >= c.areaMinPct,
    );

    if (f.torchSupported && !f.torchOn && f.luma < c.oscuroLuma) return { id: 'dark' };

    if (dets.length === 0) {
      return f.now - this.lastSeenAt >= c.noBillsMs ? { id: 'noBills' } : null;
    }
    this.lastSeenAt = f.now;

    const areas = dets.map((d) => boxAreaPct(d, f.frameW, f.frameH));
    if (areas.reduce((a, b) => a + b, 0) > c.alejaMinPct) return { id: 'farther' };

    for (const d of dets) {
      const dir = cutDirection(d, f.frameW, f.frameH, c.edgeMarginPct);
      if (dir) return { id: 'cut', dir };
    }

    if (Math.max(...areas) < c.acercaMaxPct) return { id: 'closer' };
    if (f.unsure) return { id: 'unsure' };
    return null;
  }
}

export function hintKey(h: Hint): string {
  return h.id === 'cut' ? `cut:${h.dir}` : h.id;
}

/** At most one hint every `minIntervalMs`; never the same hint twice within `repeatMs`. */
export class HintLimiter {
  private lastAt = -Infinity;
  private lastKey: string | null = null;

  constructor(
    private readonly minIntervalMs: number,
    private readonly repeatMs: number,
  ) {}

  /** Returns true (and records it) if the hint may be spoken now. */
  allow(h: Hint, now: number): boolean {
    const key = hintKey(h);
    if (now - this.lastAt < this.minIntervalMs) return false;
    if (key === this.lastKey && now - this.lastAt < this.repeatMs) return false;
    this.lastAt = now;
    this.lastKey = key;
    return true;
  }
}
