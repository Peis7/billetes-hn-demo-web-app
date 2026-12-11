// Shared detection type and box helpers. Pure logic, unit-tested.
import type { Letterbox } from './preprocess';

export interface Detection {
  /** Box corners in source-frame pixels (after undoing the letterbox). */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
  classId: number;
  className: string;
}

/** Box in any coordinate space, as [x1, y1, x2, y2]. */
export type Box = readonly [number, number, number, number];

export function iou(a: Box, b: Box): number {
  const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (iw <= 0 || ih <= 0) return 0;
  const inter = iw * ih;
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter;
  return union > 0 ? inter / union : 0;
}

/** Model-input box -> source-frame box, clamped to the frame. */
export function unletterbox(box: Box, lb: Letterbox, frameW: number, frameH: number): Box {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return [
    clamp((box[0] - lb.padX) / lb.scale, frameW),
    clamp((box[1] - lb.padY) / lb.scale, frameH),
    clamp((box[2] - lb.padX) / lb.scale, frameW),
    clamp((box[3] - lb.padY) / lb.scale, frameH),
  ];
}

/** Where the model output must be mapped back to. */
export interface FrameGeometry {
  lb: Letterbox;
  frameW: number;
  frameH: number;
}

export function toDetection(
  box: Box,
  score: number,
  classId: number,
  classes: readonly string[],
  geo: FrameGeometry,
): Detection | null {
  const [x1, y1, x2, y2] = unletterbox(box, geo.lb, geo.frameW, geo.frameH);
  // Boxes that fall entirely in the padding collapse to nothing: drop them.
  if (x2 - x1 < 1 || y2 - y1 < 1) return null;
  return { x1, y1, x2, y2, score, classId, className: classes[classId]! };
}
