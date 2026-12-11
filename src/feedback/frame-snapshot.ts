// Keeps a copy of the frame that produced the announced total, so a report can
// attach exactly that image. Re-encoding through a canvas as JPEG drops all
// EXIF/GPS metadata. Only used when the user agreed to send photos.

export const MAX_SIDE = 1280;
export const JPEG_QUALITY = 0.8;

export class FrameSnapshot {
  /** Frame currently being processed by the worker. */
  private pending = document.createElement('canvas');
  /** Frame of the last announced total. */
  private announced = document.createElement('canvas');
  private hasAnnounced = false;

  /** Copies a frame before it is sent to the worker. */
  capture(source: CanvasImageSource, w: number, h: number): void {
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    if (this.pending.width !== cw || this.pending.height !== ch) {
      this.pending.width = cw;
      this.pending.height = ch;
    }
    this.pending.getContext('2d')?.drawImage(source, 0, 0, cw, ch);
  }

  /** The pending frame produced a total: keep it. */
  commit(): void {
    [this.pending, this.announced] = [this.announced, this.pending];
    this.hasAnnounced = true;
  }

  clear(): void {
    this.hasAnnounced = false;
  }

  /** JPEG of the announced frame as base64 (no data: prefix), or null. */
  async jpegBase64(): Promise<string | null> {
    if (!this.hasAnnounced) return null;
    const blob = await new Promise<Blob | null>((r) => this.announced.toBlob(r, 'image/jpeg', JPEG_QUALITY));
    if (!blob) return null;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }
}
