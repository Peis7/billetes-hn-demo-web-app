import { describe, it, expect } from 'vitest';
import { SpeechQueue, type SpeechEngine } from '../src/a11y/speech-queue';

/** Fake engine: records what is spoken; `finish()` ends the current utterance. */
function fakeEngine() {
  const spoken: string[] = [];
  let onEnd: (() => void) | null = null;
  let cancels = 0;
  const engine: SpeechEngine = {
    speak(text, end) {
      spoken.push(text);
      onEnd = end;
    },
    cancel() {
      cancels++;
      const end = onEnd;
      onEnd = null;
      end?.(); // browsers fire onend/onerror on cancel
    },
  };
  return {
    engine,
    spoken,
    finish: () => {
      const end = onEnd;
      onEnd = null;
      end?.();
    },
    get cancels() {
      return cancels;
    },
  };
}

describe('SpeechQueue', () => {
  it('speaks one utterance at a time, in order', () => {
    const f = fakeEngine();
    const q = new SpeechQueue(f.engine);
    q.enqueue('a', 'info');
    q.enqueue('b', 'info');
    expect(f.spoken).toEqual(['a']);
    f.finish();
    expect(f.spoken).toEqual(['a', 'b']);
  });

  it('a total drops queued hints and interrupts a hint being spoken', () => {
    const f = fakeEngine();
    const q = new SpeechQueue(f.engine);
    q.enqueue('hint 1', 'hint');
    q.enqueue('hint 2', 'hint');
    q.enqueue('Tienes 100', 'total');
    expect(f.cancels).toBe(1);
    expect(f.spoken).toEqual(['hint 1', 'Tienes 100']);
    expect(q.pending).toEqual([]);
  });

  it('a total replaces an older total, but keeps queued info', () => {
    const f = fakeEngine();
    const q = new SpeechQueue(f.engine);
    q.enqueue('listo', 'info');
    q.enqueue('Tienes 100', 'total');
    q.enqueue('Tienes 150', 'total');
    expect(f.spoken).toEqual(['listo']);
    expect(q.pending).toEqual(['Tienes 150']);
    f.finish();
    expect(f.spoken).toEqual(['listo', 'Tienes 150']);
  });

  it('info being spoken is not interrupted by a total', () => {
    const f = fakeEngine();
    const q = new SpeechQueue(f.engine);
    q.enqueue('listo', 'info');
    q.enqueue('Tienes 100', 'total');
    expect(f.cancels).toBe(0);
    expect(q.speaking).toBe('listo');
  });

  it('a late onEnd from a cancelled utterance does not skip the next one', () => {
    const spoken: string[] = [];
    const ends: (() => void)[] = [];
    const q = new SpeechQueue({
      speak: (t, end) => {
        spoken.push(t);
        ends.push(end);
      },
      cancel: () => {}, // this engine fires onEnd late (not during cancel)
    });
    q.enqueue('hint', 'hint');
    q.enqueue('total', 'total');
    expect(spoken).toEqual(['hint', 'total']);
    ends[0]!(); // stale callback
    expect(q.speaking).toBe('total');
  });

  it('clear() stops everything', () => {
    const f = fakeEngine();
    const q = new SpeechQueue(f.engine);
    q.enqueue('a', 'info');
    q.enqueue('b', 'info');
    q.clear();
    expect(q.speaking).toBeNull();
    expect(q.pending).toEqual([]);
  });
});
