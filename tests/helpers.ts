import type { Detection } from '../src/inference/detection';

/** Detection on a 1000x1000 frame; default box is 200x100 (2% of the frame) in the middle. */
export function det(className: string, score = 0.9, box: [number, number, number, number] = [400, 450, 600, 550]): Detection {
  return { x1: box[0], y1: box[1], x2: box[2], y2: box[3], score, classId: 0, className };
}
export const W = 1000;
export const H = 1000;
