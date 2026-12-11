// Developer mode: ?dev=1 turns it on (persisted), ?dev=0 turns it off.

const KEY = 'billetes-hn.dev';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Pure: resolves dev mode from the URL query and storage, updating storage. */
export function resolveDevMode(search: string, store: KeyValueStore | null): boolean {
  const param = new URLSearchParams(search).get('dev');
  try {
    if (param === '1') store?.setItem(KEY, '1');
    else if (param === '0') store?.removeItem(KEY);
    return store?.getItem(KEY) === '1' || param === '1';
  } catch {
    return param === '1'; // storage blocked (private mode)
  }
}

function safeLocalStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const DEV: boolean =
  typeof window !== 'undefined' ? resolveDevMode(window.location.search, safeLocalStorage()) : false;

export function devLog(...args: unknown[]): void {
  if (DEV) console.info('[dev]', ...args);
}

export function devError(...args: unknown[]): void {
  if (DEV) console.error('[dev]', ...args);
}
