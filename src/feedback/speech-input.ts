// One-shot Spanish speech recognition (Web Speech API). In Chrome the audio is
// sent to Google: only used with the user's "speech" consent.

// The Web Speech API is not in TypeScript's DOM lib; minimal typings.
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionEvent {
  results: ArrayLike<ArrayLike<RecognitionAlternative>>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionAvailable(): boolean {
  return typeof window !== 'undefined' && ctor() !== null;
}

/**
 * Listens once and resolves with the alternatives heard (best first), or an
 * empty list if nothing was understood. Rejects only if the mic is not allowed.
 */
export function recognizeOnce(lang = 'es-419', timeoutMs = 10000): Promise<string[]> {
  const C = ctor();
  if (!C) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const rec = new C();
    rec.lang = lang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 5;
    let settled = false;
    const finish = (alts: string[] | Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (alts instanceof Error) reject(alts);
      else resolve(alts);
    };
    const timer = window.setTimeout(() => {
      rec.abort();
      finish([]);
    }, timeoutMs);
    rec.onresult = (e) => {
      const first = e.results[0];
      const alts: string[] = [];
      if (first) for (let i = 0; i < first.length; i++) alts.push(first[i]!.transcript);
      finish(alts);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish(new Error(e.error));
      else finish([]);
    };
    rec.onend = () => finish([]);
    rec.start();
  });
}
