// Rear camera access and torch. Frame capture for reports comes in stage 5.

export type CameraErrorKind = 'insecure' | 'denied' | 'missing' | 'other';

export class CameraError extends Error {
  constructor(
    readonly kind: CameraErrorKind,
    detail: string,
  ) {
    super(detail);
    this.name = 'CameraError';
  }
}

export interface Camera {
  stream: MediaStream;
  track: MediaStreamTrack;
  /** The camera has a controllable torch (Android Chrome rear cameras usually do). */
  torchSupported: boolean;
  /** Turns the torch on/off. Resolves to the real torch state afterwards. */
  setTorch(on: boolean): Promise<boolean>;
  stop(): void;
}

/** Opens the rear camera without asking the user to choose, and plays it in `video`. */
export async function startCamera(video: HTMLVideoElement): Promise<Camera> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('insecure', 'getUserMedia unavailable (needs HTTPS or localhost)');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new CameraError('denied', detail);
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new CameraError('missing', detail);
    throw new CameraError('other', detail);
  }
  const track = stream.getVideoTracks()[0];
  if (!track) throw new CameraError('missing', 'stream has no video track');

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();

  // `torch` is not in TypeScript's MediaTrackCapabilities yet.
  const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };

  return {
    stream,
    track,
    torchSupported: caps.torch === true,
    async setTorch(on: boolean) {
      // `torch` is not in TypeScript's MediaTrackConstraintSet yet.
      await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      return (track.getSettings() as MediaTrackSettings & { torch?: boolean }).torch === true;
    },
    stop() {
      for (const t of stream.getTracks()) t.stop();
      video.srcObject = null;
    },
  };
}
