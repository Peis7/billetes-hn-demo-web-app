import { describe, it, expect } from 'vitest';
import { resolveDevMode } from '../src/dev/mode';
import type { KeyValueStore } from '../src/storage';

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('resolveDevMode', () => {
  it('is off by default', () => {
    expect(resolveDevMode('', memStore())).toBe(false);
  });
  it('?dev=1 turns it on and persists', () => {
    const s = memStore();
    expect(resolveDevMode('?dev=1', s)).toBe(true);
    expect(resolveDevMode('', s)).toBe(true);
  });
  it('?dev=0 turns it off', () => {
    const s = memStore();
    resolveDevMode('?dev=1', s);
    expect(resolveDevMode('?dev=0', s)).toBe(false);
    expect(resolveDevMode('', s)).toBe(false);
  });
  it('works without storage', () => {
    expect(resolveDevMode('?dev=1', null)).toBe(true);
  });
});
