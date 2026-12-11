// Voice note recording (MediaRecorder), max CONFIG.MAX_VOICE_NOTE_S seconds.
// The microphone is opened only while recording.

export interface Recording {
  /** Stops and resolves with the audio, or null if nothing was recorded. */
  stop(): Promise<Blob | null>;
}

function pickMime(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];
  return candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
}

export function voiceNoteSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Short beep ("habla después del tono"). */
export async function playTone(): Promise<void> {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.2;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.15);
  await new Promise((r) => setTimeout(r, 200));
  await ctx.close();
}

/**
 * Opens the mic and starts recording; auto-stops after `maxSeconds` and then
 * calls `onAutoStop`. Throws if the mic is denied.
 */
export async function startRecording(maxSeconds: number, onAutoStop: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<Blob | null>((resolve) => {
    rec.onstop = () => {
      for (const t of stream.getTracks()) t.stop();
      resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }) : null);
    };
  });
  rec.start();
  const timer = window.setTimeout(() => {
    if (rec.state !== 'inactive') {
      rec.stop();
      onAutoStop();
    }
  }, maxSeconds * 1000);
  return {
    stop() {
      window.clearTimeout(timer);
      if (rec.state !== 'inactive') rec.stop();
      return stopped;
    },
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
