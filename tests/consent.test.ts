import { describe, it, expect } from 'vitest';
import {
  loadConsent,
  saveConsent,
  newParticipantCode,
  getParticipantCode,
  spellCode,
  runConsentQuestions,
  PARTICIPANT_RE,
} from '../src/feedback/consent';
import { ES } from '../src/i18n/es';
import type { KeyValueStore } from '../src/storage';
import { webcrypto } from 'node:crypto';

// Node 18 has no global `crypto` (browsers and Node 20+ do).
if (!('crypto' in globalThis)) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('consent storage', () => {
  it('null before the flow was completed', () => {
    expect(loadConsent(memStore())).toBeNull();
  });
  it('round-trips each answer independently', () => {
    const s = memStore();
    saveConsent(s, { speech: true, photo: false, voiceNote: true, publicDataset: false });
    expect(loadConsent(s)).toEqual({ speech: true, photo: false, voiceNote: true, publicDataset: false });
  });
  it('anything that is not exactly true counts as No', () => {
    const s = memStore();
    s.setItem('billetes-hn.consent', '{"speech":"yes","photo":1}');
    expect(loadConsent(s)).toEqual({ speech: false, photo: false, voiceNote: false, publicDataset: false });
  });
});

describe('participant code', () => {
  it('has the format P-XXXXXX', () => {
    for (let i = 0; i < 100; i++) expect(newParticipantCode()).toMatch(PARTICIPANT_RE);
  });
  it('rejects biased bytes (>= 252)', () => {
    // 255, 252 rejected; 0->A 1->B 35->9 36->A (36 % 36) 251->9 (251 % 36 = 35) 2->C
    const bytes = [255, 252, 0, 1, 35, 36, 251, 2];
    expect(newParticipantCode(() => bytes.shift()!)).toBe('P-AB9A9C');
  });
  it('is generated once and kept', () => {
    const s = memStore();
    const a = getParticipantCode(s);
    expect(getParticipantCode(s)).toBe(a);
  });
  it('is spelled out for voices', () => {
    expect(spellCode('P-7KX2QM')).toBe('P, 7, K, X, 2, Q, M');
  });
});

describe('runConsentQuestions', () => {
  it('asks the four questions in order, intro first', async () => {
    const asked: string[] = [];
    const c = await runConsentQuestions(async (q) => (asked.push(q), true), ES.consentIntro);
    expect(asked).toEqual([`${ES.consentIntro} ${ES.consentQSpeech}`, ES.consentQPhoto, ES.consentQVoiceNote, ES.consentQPublic]);
    expect(c).toEqual({ speech: true, photo: true, voiceNote: true, publicDataset: true });
  });
  it('skips the public-collection question when photos are refused', async () => {
    const asked: string[] = [];
    const c = await runConsentQuestions(async (q) => (asked.push(q), q !== ES.consentQPhoto), null);
    expect(asked).not.toContain(ES.consentQPublic);
    expect(c.publicDataset).toBe(false);
  });
});
