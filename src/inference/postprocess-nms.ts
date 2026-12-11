// YOLO11 raw output: [1, 4 + nc, A], channel-major: value(c, a) = data[c * A + a].
// Channels 0..3 are [cx, cy, w, h] in model-input pixels, then one score per class.
// Take the best class per anchor, filter by score, then per-class NMS.
import { iou, toDetection, type Box, type Detection, type FrameGeometry } from './detection';

export const MAX_DETECTIONS = 300;

interface Candidate {
  box: Box;
  score: number;
  classId: number;
}

/** Greedy per-class NMS. Input need not be sorted. Returns kept candidates, best first. */
export function nmsPerClass<T extends Candidate>(cands: readonly T[], iouThreshold: number, maxDet = MAX_DETECTIONS): T[] {
  const sorted = [...cands].sort((a, b) => b.score - a.score);
  const kept: T[] = [];
  for (const c of sorted) {
    if (kept.length >= maxDet) break;
    if (kept.some((k) => k.classId === c.classId && iou(k.box, c.box) > iouThreshold)) continue;
    kept.push(c);
  }
  return kept;
}

export function parseRawNms(
  data: Float32Array,
  dims: readonly number[],
  classes: readonly string[],
  minScore: number,
  iouThreshold: number,
  geo: FrameGeometry,
): Detection[] {
  const [, ch, a] = dims as [number, number, number];
  const nc = classes.length;
  if (dims.length !== 3 || ch !== 4 + nc || data.length < ch * a) {
    throw new Error(`raw-nms: bad output dims [${dims.join(', ')}] for ${nc} classes`);
  }
  const cands: Candidate[] = [];
  for (let i = 0; i < a; i++) {
    let best = -1;
    let score = -Infinity;
    for (let c = 0; c < nc; c++) {
      const s = data[(4 + c) * a + i]!;
      if (s > score) {
        score = s;
        best = c;
      }
    }
    if (!(score >= minScore)) continue;
    const cx = data[i]!;
    const cy = data[a + i]!;
    const hw = data[2 * a + i]! / 2;
    const hh = data[3 * a + i]! / 2;
    cands.push({ box: [cx - hw, cy - hh, cx + hw, cy + hh], score, classId: best });
  }
  const out: Detection[] = [];
  for (const k of nmsPerClass(cands, iouThreshold)) {
    const d = toDetection(k.box, k.score, k.classId, classes, geo);
    if (d) out.push(d);
  }
  return out;
}
