import { describe, it, expect } from 'vitest';
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../src/settings';
import type { KeyValueStore } from '../src/storage';

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('settings', () => {
  it('defaults: app voice off, vibration on', () => {
    expect(loadSettings(memStore())).toEqual({ appVoice: false, vibration: true });
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it('round-trips', () => {
    const s = memStore();
    saveSettings(s, { appVoice: true, vibration: false });
    expect(loadSettings(s)).toEqual({ appVoice: true, vibration: false });
  });
  it('ignores corrupted or wrongly typed values', () => {
    const s = memStore();
    s.setItem('billetes-hn.settings', '{not json');
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    s.setItem('billetes-hn.settings', '{"appVoice":"yes","vibration":false}');
    expect(loadSettings(s)).toEqual({ appVoice: false, vibration: false });
  });
});
