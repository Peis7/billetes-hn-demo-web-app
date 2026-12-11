// "Escena" counting (REQUIREMENTS §6.3): announce a total once the same set of
// bills is seen in most of the recent frames. Pure logic, unit-tested.
import type { Detection } from '../inference/detection';
import { countClasses, totalOf } from './phrase';

export interface SceneConfig {
  /** Score needed for a bill to count (CONFIANZA). */
  confianza: number;
  /** Detections between this and `confianza` make the frame "unsure" (CONFIANZA_BAJA). */
  confianzaBaja: number;
  /** Minimum box area, % of the frame (AREA_MIN_PCT). */
  areaMinPct: number;
  /** Frames in the stability window (ESTABLE). */
  estable: number;
  /** Fraction of the window one signature needs (ESTABLE_RATIO). */
  estableRatio: number;
}

export type SceneResult =
  /** A new stable total: announce it. `detections` = this frame's counted bills. */
  | { kind: 'announce'; signature: string; counts: Record<string, number>; total: number; detections: Detection[] }
  /** The frame shows the total that was already announced. */
  | { kind: 'stable'; signature: string }
  /** Some bills are mid-confidence: do not announce; hint "no estoy seguro". */
  | { kind: 'unsure' }
  /** Not stable yet (or nothing in view). */
  | { kind: 'pending' };

export function boxAreaPct(d: Detection, frameW: number, frameH: number): number {
  return (((d.x2 - d.x1) * (d.y2 - d.y1)) / (frameW * frameH)) * 100;
}

/** Signature = sorted class names, e.g. "L100,L50,L50". Empty string = no bills. */
export function signatureOf(classNames: readonly string[]): string {
  return [...classNames].sort().join(',');
}

/** Detections that count as bills: big enough and score >= CONFIANZA. */
export function countedDetections(
  detections: readonly Detection[],
  cfg: Pick<SceneConfig, 'confianza' | 'areaMinPct'>,
  frameW: number,
  frameH: number,
): Detection[] {
  return detections.filter((d) => d.score >= cfg.confianza && boxAreaPct(d, frameW, frameH) >= cfg.areaMinPct);
}

export class SceneCounter {
  /** Recent signatures; null = an "unsure" frame (never matches). */
  private window: (string | null)[] = [];
  private lastAnnounced: string | null = null;

  /** `cfg` is read on every frame, so the dev panel can tune it live. */
  constructor(private readonly cfg: SceneConfig) {}

  /** Forget the window and the last total (e.g. after the model changes). */
  reset(): void {
    this.window = [];
    this.lastAnnounced = null;
  }

  push(detections: readonly Detection[], frameW: number, frameH: number): SceneResult {
    const { confianza, confianzaBaja, areaMinPct, estable, estableRatio } = this.cfg;
    const big = detections.filter((d) => boxAreaPct(d, frameW, frameH) >= areaMinPct);
    const sure = countedDetections(big, { confianza, areaMinPct }, frameW, frameH);
    const unsure = big.some((d) => d.score >= confianzaBaja && d.score < confianza);

    const sig = unsure ? null : signatureOf(sure.map((d) => d.className));
    this.window.push(sig);
    while (this.window.length > estable) this.window.shift();
    if (sig === null) return { kind: 'unsure' };

    // Count of the current signature in the window (out of ESTABLE, not of the
    // frames seen so far, so the first total needs enough frames).
    const hits = this.window.filter((s) => s === sig).length;
    if (hits < Math.ceil(estable * estableRatio - 1e-9)) return { kind: 'pending' };

    if (sig === '') {
      // Bills removed: the same total may be announced again when they come back.
      this.lastAnnounced = null;
      return { kind: 'pending' };
    }
    if (sig === this.lastAnnounced) return { kind: 'stable', signature: sig };

    this.lastAnnounced = sig;
    const counts = countClasses(sure.map((d) => d.className));
    return { kind: 'announce', signature: sig, counts, total: totalOf(counts), detections: sure };
  }
}
