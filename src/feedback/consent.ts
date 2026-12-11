// Consent answers and the anonymous participant code (REQUIREMENTS §8).
// Pure storage logic with an injectable store; the questions are asked by
// runConsentQuestions with an injected yes/no prompt.
import type { KeyValueStore } from '../storage';
import { ES } from '../i18n/es';

export interface Consent {
  /** Use Google speech recognition when reporting an error. */
  speech: boolean;
  /** Send a photo when the count fails. */
  photo: boolean;
  /** Send voice notes. */
  voiceNote: boolean;
  /** Include my photos in a public research collection. */
  publicDataset: boolean;
}

export const NO_CONSENT: Readonly<Consent> = { speech: false, photo: false, voiceNote: false, publicDataset: false };

const CONSENT_KEY = 'billetes-hn.consent';
const PARTICIPANT_KEY = 'billetes-hn.participant';
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Returns stored answers, or null if the consent flow has never been completed. */
export function loadConsent(store: KeyValueStore | null): Consent | null {
  try {
    const raw: unknown = JSON.parse(store?.getItem(CONSENT_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    const b = (k: keyof Consent) => r[k] === true; // default = No
    return { speech: b('speech'), photo: b('photo'), voiceNote: b('voiceNote'), publicDataset: b('publicDataset') };
  } catch {
    return null;
  }
}

export function saveConsent(store: KeyValueStore | null, c: Consent): void {
  try {
    store?.setItem(CONSENT_KEY, JSON.stringify({ ...c, savedAt: new Date().toISOString() }));
  } catch {
    // blocked storage: answers last for this session only
  }
}

/** "P-" + 6 random [A-Z0-9], unbiased. `randomByte` is injectable for tests. */
export function newParticipantCode(randomByte: () => number = cryptoByte): string {
  let s = '';
  while (s.length < 6) {
    const b = randomByte();
    if (b < 252) s += CODE_CHARS[b % 36]; // 252 = 7 * 36: rejection sampling
  }
  return `P-${s}`;
}

function cryptoByte(): number {
  return crypto.getRandomValues(new Uint8Array(1))[0]!;
}

export const PARTICIPANT_RE = /^P-[A-Z0-9]{6}$/;

export function getParticipantCode(store: KeyValueStore | null, make: () => string = newParticipantCode): string {
  try {
    const existing = store?.getItem(PARTICIPANT_KEY);
    if (existing && PARTICIPANT_RE.test(existing)) return existing;
    const code = make();
    store?.setItem(PARTICIPANT_KEY, code);
    return code;
  } catch {
    return make();
  }
}

/** "P-7KX2QM" -> "P, 7, K, X, 2, Q, M" so voices read it letter by letter. */
export function spellCode(code: string): string {
  return code.replace('-', '').split('').join(', ');
}

/**
 * Asks the questions one per screen. The public-collection question only makes
 * sense if photos are allowed; otherwise it is skipped and stored as No.
 */
export async function runConsentQuestions(
  ask: (question: string) => Promise<boolean>,
  intro: string | null,
): Promise<Consent> {
  const speech = await ask(intro ? `${intro} ${ES.consentQSpeech}` : ES.consentQSpeech);
  const photo = await ask(ES.consentQPhoto);
  const voiceNote = await ask(ES.consentQVoiceNote);
  const publicDataset = photo ? await ask(ES.consentQPublic) : false;
  return { speech, photo, voiceNote, publicDataset };
}
