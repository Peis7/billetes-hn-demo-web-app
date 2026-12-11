// Letterbox + tensor conversion. The math is pure and unit-tested; the canvas
// drawing (drawLetterbox) is the only part that touches browser APIs.

export interface Letterbox {
  /** Source -> model scale factor. */
  scale: number;
  /** Size of the resized image inside the square, in model pixels. */
  newW: number;
  newH: number;
  /** Padding on the left/top, in model pixels. */
  padX: number;
  padY: number;
  /** Model input size (square). */
  size: number;
}

export const PAD_GRAY = 114;

/** Keeps aspect ratio and centers the image in a size x size square (Ultralytics style). */
export function letterboxParams(srcW: number, srcH: number, size: number): Letterbox {
  if (srcW <= 0 || srcH <= 0) throw new Error('letterbox: empty source');
  const scale = Math.min(size / srcW, size / srcH);
  const newW = Math.round(srcW * scale);
  const newH = Math.round(srcH * scale);
  return {
    scale,
    newW,
    newH,
    padX: Math.floor((size - newW) / 2),
    padY: Math.floor((size - newH) / 2),
    size,
  };
}

/** RGBA bytes (size*size*4) -> float32 NCHW [1,3,size,size] RGB in [0,1]. */
export function rgbaToNchw(rgba: Uint8ClampedArray, size: number, out?: Float32Array): Float32Array {
  const plane = size * size;
  if (rgba.length !== plane * 4) throw new Error('rgbaToNchw: wrong buffer size');
  const t = out ?? new Float32Array(3 * plane);
  for (let i = 0, p = 0; p < plane; i += 4, p++) {
    t[p] = rgba[i]! / 255;
    t[p + plane] = rgba[i + 1]! / 255;
    t[p + 2 * plane] = rgba[i + 2]! / 255;
  }
  return t;
}

/** Draws a frame letterboxed onto ctx (size x size) and returns its RGBA pixels. */
export function drawLetterbox(
  ctx: OffscreenCanvasRenderingContext2D,
  frame: CanvasImageSource,
  srcW: number,
  srcH: number,
  size: number,
): { lb: Letterbox; rgba: Uint8ClampedArray } {
  const lb = letterboxParams(srcW, srcH, size);
  ctx.fillStyle = `rgb(${PAD_GRAY},${PAD_GRAY},${PAD_GRAY})`;
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(frame, lb.padX, lb.padY, lb.newW, lb.newH);
  return { lb, rgba: ctx.getImageData(0, 0, size, size).data };
}

/**
 * Mean luma (0-255, Rec. 601) of the image area inside the letterbox (padding
 * excluded), sampling every `step`-th pixel in both directions.
 */
export function meanLuma(rgba: Uint8ClampedArray, lb: Letterbox, step = 4): number {
  let sum = 0;
  let n = 0;
  for (let y = lb.padY; y < lb.padY + lb.newH; y += step) {
    for (let x = lb.padX; x < lb.padX + lb.newW; x += step) {
      const i = (y * lb.size + x) * 4;
      sum += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
      n++;
    }
  }
  return n ? sum / n : 0;
}
