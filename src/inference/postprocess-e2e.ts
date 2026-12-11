// YOLO26 end-to-end output: [1, N, 6], rows [x1, y1, x2, y2, score, classId]
// in model-input pixels. The model already removed duplicates: no NMS.
import { toDetection, type Detection, type FrameGeometry } from './detection';

export function parseE2E(
  data: Float32Array,
  dims: readonly number[],
  classes: readonly string[],
  minScore: number,
  geo: FrameGeometry,
): Detection[] {
  const [, n, cols] = dims as [number, number, number];
  if (dims.length !== 3 || cols !== 6 || data.length < n * 6) throw new Error(`e2e: bad output dims [${dims.join(', ')}]`);
  const out: Detection[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    const score = data[o + 4]!;
    if (!(score >= minScore)) continue; // also skips NaN
    const classId = Math.round(data[o + 5]!);
    if (classId < 0 || classId >= classes.length) continue;
    const d = toDetection([data[o]!, data[o + 1]!, data[o + 2]!, data[o + 3]!], score, classId, classes, geo);
    if (d) out.push(d);
  }
  return out.sort((a, b) => b.score - a.score);
}
