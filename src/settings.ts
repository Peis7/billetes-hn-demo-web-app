// User settings (Ajustes), persisted in localStorage. Pure load/save with an
// injectable store so it is unit-testable.
import type { KeyValueStore } from './storage';

export interface Settings {
  /** Speak with speechSynthesis instead of the screen reader's live region. */
  appVoice: boolean;
  vibration: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = { appVoice: false, vibration: true };

const KEY = 'billetes-hn.settings';

export function loadSettings(store: KeyValueStore | null): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? 'null');
    if (typeof raw === 'object' && raw !== null) {
      const r = raw as Record<string, unknown>;
      if (typeof r['appVoice'] === 'boolean') s.appVoice = r['appVoice'];
      if (typeof r['vibration'] === 'boolean') s.vibration = r['vibration'];
    }
  } catch {
    // corrupted value: defaults
  }
  return s;
}

export function saveSettings(store: KeyValueStore | null, s: Settings): void {
  try {
    store?.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full or blocked: the setting lasts for this session only
  }
}
