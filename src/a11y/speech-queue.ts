// Utterance queue for the app voice. Pure logic over an injectable engine, so
// the policy is unit-tested: one utterance at a time; a new total (or an error)
// drops pending hints/totals and interrupts a hint that is being spoken.

export type AnnounceKind = 'total' | 'hint' | 'info' | 'error';

export interface SpeechEngine {
  /** Speaks `text`; must call `onEnd` exactly once when done, cancelled or failed. */
  speak(text: string, onEnd: () => void): void;
  /** Stops the current utterance. */
  cancel(): void;
}

interface Item {
  text: string;
  kind: AnnounceKind;
}

export class SpeechQueue {
  private queue: Item[] = [];
  private current: Item | null = null;
  /** Ignores late onEnd callbacks from cancelled utterances. */
  private token = 0;

  constructor(private readonly engine: SpeechEngine) {}

  enqueue(text: string, kind: AnnounceKind): void {
    if (kind === 'total' || kind === 'error') {
      // Older totals and hints are stale now.
      this.queue = this.queue.filter((i) => i.kind === 'info' || i.kind === 'error');
      if (this.current && (this.current.kind === 'hint' || this.current.kind === 'total')) this.stopCurrent();
    }
    this.queue.push({ text, kind });
    this.pump();
  }

  /** Drops everything (e.g. the app voice was turned off). */
  clear(): void {
    this.queue = [];
    if (this.current) this.stopCurrent();
  }

  get pending(): readonly string[] {
    return this.queue.map((i) => i.text);
  }

  get speaking(): string | null {
    return this.current?.text ?? null;
  }

  private stopCurrent(): void {
    this.current = null;
    this.token++;
    this.engine.cancel();
  }

  private pump(): void {
    if (this.current) return;
    const next = this.queue.shift();
    if (!next) return;
    this.current = next;
    const token = ++this.token;
    this.engine.speak(next.text, () => {
      if (token !== this.token) return;
      this.current = null;
      this.pump();
    });
  }
}
