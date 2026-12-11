// Vibration feedback (Android). iPhone Safari has no navigator.vibrate: no-op.

const TOTAL_PATTERN = [40];
const HINT_PATTERN = [40, 80, 40];

function vibrate(pattern: number[], enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignored: vibration is a nice-to-have
  }
}

export function createHaptics(enabled: () => boolean) {
  return {
    /** Short pulse: a total was announced. */
    total: () => vibrate(TOTAL_PATTERN, enabled()),
    /** Double pulse: a hint was given. */
    hint: () => vibrate(HINT_PATTERN, enabled()),
  };
}
