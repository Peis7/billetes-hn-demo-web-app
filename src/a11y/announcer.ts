// Everything the user hears goes through here.
// - Default: exactly one polite live region (totals, hints, info); errors use a
//   separate assertive region. The screen reader speaks them in its own voice.
// - "Usar voz de la app" on: speechSynthesis instead. Never both at once.
import { SpeechQueue, type AnnounceKind, type SpeechEngine } from './speech-queue';

export type { AnnounceKind };

let polite: HTMLElement | null = null;
let assertive: HTMLElement | null = null;
let useAppVoice: () => boolean = () => false;
let queue: SpeechQueue | null = null;
let voice: SpeechSynthesisVoice | null = null;

export function ttsAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Prefers Latin-American Spanish, then any Spanish voice. */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  const rank = (v: SpeechSynthesisVoice) => {
    const l = v.lang.toLowerCase().replace('_', '-');
    if (l === 'es-419' || l === 'es-hn') return 0;
    if (['es-us', 'es-mx', 'es-gt', 'es-co'].includes(l)) return 1;
    if (l.startsWith('es')) return 2;
    return 9;
  };
  const best = [...voices].sort((a, b) => rank(a) - rank(b))[0];
  return best && rank(best) < 9 ? best : null;
}

const browserEngine: SpeechEngine = {
  speak(text, onEnd) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? 'es-419';
    if (voice) u.voice = voice;
    let done = false;
    const end = () => {
      if (!done) {
        done = true;
        onEnd();
      }
    };
    u.onend = end;
    u.onerror = end;
    speechSynthesis.speak(u);
  },
  cancel() {
    speechSynthesis.cancel();
  },
};

export function initAnnouncer(politeEl: HTMLElement, assertiveEl: HTMLElement, appVoice: () => boolean): void {
  polite = politeEl;
  assertive = assertiveEl;
  useAppVoice = appVoice;
  if (ttsAvailable()) {
    queue = new SpeechQueue(browserEngine);
    voice = pickVoice();
    speechSynthesis.addEventListener('voiceschanged', () => {
      voice = pickVoice();
    });
  }
}

function write(el: HTMLElement | null, text: string): void {
  if (!el) return;
  // Clear first so repeating the same text is announced again.
  el.textContent = '';
  window.setTimeout(() => {
    el.textContent = text;
  }, 50);
}

export function announce(text: string, kind: AnnounceKind = 'info'): void {
  if (useAppVoice() && queue) {
    queue.enqueue(text, kind);
    return;
  }
  write(kind === 'error' ? assertive : polite, text);
}

export function announceError(text: string): void {
  announce(text, 'error');
}

/** Stops the app voice (when the setting is turned off). */
export function stopAppVoice(): void {
  queue?.clear();
}
