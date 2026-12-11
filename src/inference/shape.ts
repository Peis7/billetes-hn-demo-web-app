// Checks that a model's real output shape matches the type declared in the manifest.
// Pure logic, unit-tested.
import type { ModelType } from '../models/manifest';

export type ShapeCheck = { ok: true } | { ok: false; reason: string };

/**
 * e2e (YOLO26 end-to-end):  [1, N, 6]          rows [x1, y1, x2, y2, score, classId]
 * raw-nms (YOLO11):         [1, 4 + nc, A]     [cx, cy, w, h, class scores...]
 */
export function checkOutputShape(type: ModelType, dims: readonly number[], numClasses: number): ShapeCheck {
  const got = `[${dims.join(', ')}]`;
  if (dims.length !== 3 || dims[0] !== 1) {
    return { ok: false, reason: `expected 3-D output with batch 1, got ${got}` };
  }
  const [, a, b] = dims as [number, number, number];
  if (type === 'e2e') {
    if (b !== 6 || a < 1) return { ok: false, reason: `e2e expects [1, N, 6], got ${got}` };
    return { ok: true };
  }
  if (a !== 4 + numClasses || b < 1) {
    return { ok: false, reason: `raw-nms expects [1, ${4 + numClasses}, anchors] (${numClasses} classes), got ${got}` };
  }
  return { ok: true };
}
