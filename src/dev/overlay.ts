// Draws detection boxes over the camera preview (dev layer only).
import type { Detection } from '../inference/detection';

export interface CoverTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Frame pixels -> element pixels for a video shown with `object-fit: cover`
 * (scaled to fill the element, centered, overflow cropped). Pure, unit-tested.
 */
export function coverTransform(frameW: number, frameH: number, elW: number, elH: number): CoverTransform {
  const scale = Math.max(elW / frameW, elH / frameH);
  return { scale, offsetX: (elW - frameW * scale) / 2, offsetY: (elH - frameH * scale) / 2 };
}

export const COLOR_DETECTED = '#00e5ff'; // cyan
export const COLOR_COUNTED = '#00e676'; // green: part of the announced stable result

export function drawBoxes(
  canvas: HTMLCanvasElement,
  detections: readonly Detection[],
  counted: ReadonlySet<Detection>,
  frameW: number,
  frameH: number,
): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const t = coverTransform(frameW, frameH, w, h);
  ctx.lineWidth = 3;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textBaseline = 'top';
  for (const d of detections) {
    const x = d.x1 * t.scale + t.offsetX;
    const y = d.y1 * t.scale + t.offsetY;
    const bw = (d.x2 - d.x1) * t.scale;
    const bh = (d.y2 - d.y1) * t.scale;
    const color = counted.has(d) ? COLOR_COUNTED : COLOR_DETECTED;
    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, bw, bh);
    const label = `${d.className} ${d.score.toFixed(2)}`;
    const tw = ctx.measureText(label).width + 6;
    const ly = Math.max(0, y - 18);
    ctx.fillStyle = color;
    ctx.fillRect(x, ly, tw, 18);
    ctx.fillStyle = '#000';
    ctx.fillText(label, x + 3, ly + 2);
  }
}

export function clearBoxes(canvas: HTMLCanvasElement): void {
  canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
}
