// localStorage access that never throws (private mode, blocked storage).

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function safeLocalStorage(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    const probe = 'billetes-hn.probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
