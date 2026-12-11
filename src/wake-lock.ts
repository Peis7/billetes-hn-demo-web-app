// Keeps the screen on while the app is open; re-acquired when the page becomes
// visible again (the browser releases it when hidden).
import { devLog } from './dev/mode';

export function keepScreenOn(): void {
  if (!('wakeLock' in navigator)) {
    devLog('wake lock not supported');
    return;
  }
  let lock: WakeLockSentinel | null = null;
  const acquire = async () => {
    if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      devLog('wake lock acquired');
    } catch (e) {
      devLog('wake lock failed:', e);
    }
  };
  document.addEventListener('visibilitychange', () => void acquire());
  void acquire();
}
