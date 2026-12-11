import { describe, it, expect } from 'vitest';
import {
  buildReport,
  sendReport,
  enqueueReport,
  flushQueue,
  MAX_QUEUED,
  type FetchLike,
  type Report,
  type ReportStore,
} from '../src/feedback/report';

const ctx = {
  participant: 'P-7KX2QM',
  appVersion: '1.0.0',
  model: 'yolo26n',
  modelVersion: '2026-12-v1',
  backend: 'wasm',
  inputSize: 640,
  device: 'test-agent',
};
const predicted = { total: 150, counts: { L100: 1, L50: 1 }, scores: [0.91, 0.523], inferenceMs: 143.4 };
const now = new Date('2026-12-10T12:00:00Z');

describe('buildReport', () => {
  it('confirm: metadata only, no media', () => {
    const r = buildReport(ctx, 'confirm', predicted, { correct: true, now });
    expect(r).toEqual({
      ...ctx,
      type: 'confirm',
      predicted: { total: 150, items: { L100: 1, L50: 1 } },
      correct: true,
      confidenceMin: 0.523,
      inferenceMs: 143,
      timestamp: '2026-12-10T12:00:00.000Z',
      publicDatasetConsent: false,
    });
  });
  it('incorrect with photo and public consent', () => {
    const r = buildReport(ctx, 'incorrect', predicted, {
      correct: false,
      correctTotal: 170,
      imageBase64: '/9j/AA',
      publicDatasetConsent: true,
      now,
    });
    expect(r.correctTotal).toBe(170);
    expect(r.imageBase64).toBe('/9j/AA');
    expect(r.publicDatasetConsent).toBe(true);
  });
  it('public consent is false when no photo is attached', () => {
    expect(buildReport(ctx, 'incorrect', predicted, { publicDatasetConsent: true }).publicDatasetConsent).toBe(false);
  });
  it('voice note without a total', () => {
    const r = buildReport(ctx, 'voice_note', null, { audioBase64: 'GkXf' });
    expect(r.predicted).toBeNull();
    expect(r.confidenceMin).toBeNull();
    expect(r.audioBase64).toBe('GkXf');
  });
  it('never contains personal fields', () => {
    const keys = Object.keys(buildReport(ctx, 'incorrect', predicted, { imageBase64: 'x', audioBase64: 'y' }));
    for (const k of ['name', 'phone', 'location', 'lat', 'lng', 'email']) expect(keys).not.toContain(k);
  });
});

function fakeFetch(status: number, body: string | Error): FetchLike & { calls: { url: string; init: unknown }[] } {
  const calls: { url: string; init: unknown }[] = [];
  const f = (async (url: string, init: unknown) => {
    calls.push({ url, init });
    if (body instanceof Error) throw body;
    return { ok: status >= 200 && status < 300, status, text: async () => body };
  }) as FetchLike & { calls: typeof calls };
  f.calls = calls;
  return f;
}

describe('sendReport', () => {
  const r = buildReport(ctx, 'confirm', predicted, { correct: true });
  it('POSTs text/plain JSON (no CORS preflight)', async () => {
    const f = fakeFetch(200, '{"ok":true}');
    expect(await sendReport('https://x', r, f)).toBe('sent');
    expect(f.calls[0]!.init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  });
  it('disabled without an endpoint', async () => {
    expect(await sendReport('', r, fakeFetch(200, '{"ok":true}'))).toBe('disabled');
  });
  it('network error / 5xx / non-JSON -> retry', async () => {
    expect(await sendReport('https://x', r, fakeFetch(0, new TypeError('offline')))).toBe('retry');
    expect(await sendReport('https://x', r, fakeFetch(503, ''))).toBe('retry');
    expect(await sendReport('https://x', r, fakeFetch(200, '<html>'))).toBe('retry');
  });
  it('server refusal -> rejected', async () => {
    expect(await sendReport('https://x', r, fakeFetch(200, '{"ok":false,"error":"rate"}'))).toBe('rejected');
    expect(await sendReport('https://x', r, fakeFetch(400, ''))).toBe('rejected');
  });
});

function memQueue(): ReportStore & { items: { id: number; report: Report }[] } {
  let next = 1;
  const q = {
    items: [] as { id: number; report: Report }[],
    async add(report: Report) {
      q.items.push({ id: next++, report });
    },
    async list() {
      return [...q.items];
    },
    async remove(id: number) {
      q.items = q.items.filter((i) => i.id !== id);
    },
  };
  return q;
}

describe('offline queue', () => {
  const rep = (n: number) => buildReport(ctx, 'confirm', { ...predicted, total: n });
  it('keeps at most MAX_QUEUED, dropping the oldest', async () => {
    const q = memQueue();
    for (let i = 1; i <= MAX_QUEUED + 3; i++) await enqueueReport(q, rep(i));
    expect(q.items).toHaveLength(MAX_QUEUED);
    expect(q.items[0]!.report.predicted!.total).toBe(4);
  });
  it('flushes oldest first and stops at the first retry', async () => {
    const q = memQueue();
    for (const n of [1, 2, 3]) await enqueueReport(q, rep(n));
    const results = ['sent', 'retry'] as const;
    let i = 0;
    const r = await flushQueue(q, async () => results[i++]!);
    expect(r).toEqual({ sent: 1, dropped: 0, left: 2 });
    expect(q.items.map((x) => x.report.predicted!.total)).toEqual([2, 3]);
  });
  it('drops rejected reports instead of retrying them forever', async () => {
    const q = memQueue();
    await enqueueReport(q, rep(1));
    expect(await flushQueue(q, async () => 'rejected')).toEqual({ sent: 0, dropped: 1, left: 0 });
    expect(q.items).toHaveLength(0);
  });
});

describe('benchmark report', () => {
  it('carries the timing summary and no total', () => {
    const b = { runs: 50, medianMs: 120.5, p90Ms: 140, meanMs: 122, minMs: 110, maxMs: 160 };
    const r = buildReport(ctx, 'benchmark', null, { benchmark: b });
    expect(r.type).toBe('benchmark');
    expect(r.predicted).toBeNull();
    expect(r.benchmark).toEqual(b);
  });
});
