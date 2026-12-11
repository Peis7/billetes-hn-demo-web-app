// Report payload (REQUIREMENTS §9.4), sending, and the offline queue logic.
// Pure logic with injected fetch/store so it is unit-tested.
// Never include names, phone numbers, location or EXIF.

export type ReportType = 'confirm' | 'incorrect' | 'voice_note' | 'benchmark';

export interface Report {
  participant: string;
  type: ReportType;
  appVersion: string;
  model: string;
  modelVersion: string;
  predicted: { total: number; items: Record<string, number> } | null;
  correct?: boolean;
  correctTotal?: number;
  confidenceMin: number | null;
  backend: string;
  inferenceMs: number | null;
  inputSize: number;
  device: string;
  timestamp: string;
  imageBase64?: string;
  audioBase64?: string;
  publicDatasetConsent: boolean;
  /** Only for type "benchmark" (dev layer). */
  benchmark?: { runs: number; medianMs: number; p90Ms: number; meanMs: number; minMs: number; maxMs: number };
}

export interface ReportContext {
  participant: string;
  appVersion: string;
  model: string;
  modelVersion: string;
  backend: string;
  inputSize: number;
  device: string;
}

export interface PredictedTotal {
  total: number;
  counts: Record<string, number>;
  scores: readonly number[];
  inferenceMs: number;
}

export function buildReport(
  ctx: ReportContext,
  type: ReportType,
  predicted: PredictedTotal | null,
  extra: {
    correct?: boolean;
    correctTotal?: number;
    imageBase64?: string;
    audioBase64?: string;
    publicDatasetConsent?: boolean;
    benchmark?: Report['benchmark'];
    now?: Date;
  } = {},
): Report {
  const r: Report = {
    participant: ctx.participant,
    type,
    appVersion: ctx.appVersion,
    model: ctx.model,
    modelVersion: ctx.modelVersion,
    predicted: predicted ? { total: predicted.total, items: { ...predicted.counts } } : null,
    confidenceMin: predicted && predicted.scores.length ? Math.round(Math.min(...predicted.scores) * 1000) / 1000 : null,
    backend: ctx.backend,
    inferenceMs: predicted ? Math.round(predicted.inferenceMs) : null,
    inputSize: ctx.inputSize,
    device: ctx.device,
    timestamp: (extra.now ?? new Date()).toISOString(),
    // Public-collection consent only matters when a photo is attached.
    publicDatasetConsent: extra.imageBase64 ? extra.publicDatasetConsent === true : false,
  };
  if (extra.correct !== undefined) r.correct = extra.correct;
  if (extra.correctTotal !== undefined) r.correctTotal = extra.correctTotal;
  if (extra.imageBase64) r.imageBase64 = extra.imageBase64;
  if (extra.audioBase64) r.audioBase64 = extra.audioBase64;
  if (extra.benchmark) r.benchmark = { ...extra.benchmark };
  return r;
}

export type SendResult =
  /** Stored by the server. */
  | 'sent'
  /** Network problem or server error: keep it and retry later. */
  | 'retry'
  /** The server refused it (validation, rate limit): retrying will not help. */
  | 'rejected'
  /** No REPORT_ENDPOINT configured: sending is disabled. */
  | 'disabled';

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

/**
 * POSTs as text/plain (a CORS "simple request": no preflight, which Apps Script
 * cannot answer).
 */
export async function sendReport(endpoint: string, report: Report, fetchFn: FetchLike): Promise<SendResult> {
  if (!endpoint) return 'disabled';
  let res;
  try {
    res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(report),
    });
  } catch {
    return 'retry';
  }
  if (res.status >= 500 || res.status === 429) return 'retry';
  if (!res.ok) return 'rejected';
  try {
    const body = JSON.parse(await res.text()) as { ok?: unknown };
    return body.ok === true ? 'sent' : 'rejected';
  } catch {
    return 'retry'; // e.g. an HTML error page from Google
  }
}

/** Persistent queue of unsent reports (IndexedDB in the browser, memory in tests). */
export interface ReportStore {
  add(report: Report): Promise<void>;
  /** Oldest first. */
  list(): Promise<{ id: number; report: Report }[]>;
  remove(id: number): Promise<void>;
}

export const MAX_QUEUED = 30;

/** Queues a report, dropping the oldest ones beyond MAX_QUEUED. */
export async function enqueueReport(store: ReportStore, report: Report): Promise<void> {
  await store.add(report);
  const items = await store.list();
  for (const it of items.slice(0, Math.max(0, items.length - MAX_QUEUED))) await store.remove(it.id);
}

/** Sends queued reports oldest first; stops at the first 'retry' (still offline). */
export async function flushQueue(
  store: ReportStore,
  send: (r: Report) => Promise<SendResult>,
): Promise<{ sent: number; dropped: number; left: number }> {
  let sent = 0;
  let dropped = 0;
  const items = await store.list();
  for (let i = 0; i < items.length; i++) {
    const { id, report } = items[i]!;
    const result = await send(report);
    if (result === 'retry' || result === 'disabled') return { sent, dropped, left: items.length - i };
    await store.remove(id);
    if (result === 'sent') sent++;
    else dropped++;
  }
  return { sent, dropped, left: 0 };
}
