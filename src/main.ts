// App bootstrap: camera + model loading in a worker + frame loop + scene counting.
// The full state machine and accessible layout come in later stages.
import './style.css';
import { APP_NAME, ES } from './i18n/es';
import { CONFIG } from './config';
import { startCamera, CameraError, type Camera } from './camera';
import { parseManifest, diffClasses, type ModelEntry } from './models/manifest';
import { initAnnouncer, announce, announceError } from './a11y/announcer';
import { DEV, devLog, devError } from './dev/mode';
import type { FromWorker, ReadyMsg, ToWorker } from './inference/protocol';
import type { Detection } from './inference/detection';
import type { ResultMsg } from './inference/protocol';
import { SceneCounter } from './counting/scene';
import { Guidance, HintLimiter, type Hint } from './counting/guidance';
import { totalPhrase } from './counting/phrase';

const BASE = import.meta.env.BASE_URL;

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
}

const video = $('preview') as HTMLVideoElement;
const statusEl = $('status');
const devInfo = $('dev-info');

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function cameraMessage(e: unknown): string {
  if (e instanceof CameraError) {
    return { insecure: ES.errInsecure, denied: ES.errCameraDenied, missing: ES.errCameraMissing, other: ES.errCameraOther }[
      e.kind
    ];
  }
  return ES.errCameraOther;
}

// ---- Inference stats (dev) -------------------------------------------------
const recentMs: number[] = [];
let frames = 0;
let fpsWindowStart = performance.now();
let fps = 0;
let ready: ReadyMsg | null = null;
let model: { id: string; entry: ModelEntry } | null = null;

function renderDevInfo(lastMs: number, lastDims: string, dets: readonly Detection[], extra: string): void {
  if (!DEV || !ready || !model) return;
  const avg = recentMs.reduce((a, b) => a + b, 0) / Math.max(1, recentMs.length);
  devInfo.textContent = [
    `${model.id} ${model.entry.version} (${model.entry.type}) ${model.entry.inputSize}px`,
    `backend: ${ready.backend}  cache: ${ready.fromCache ? 'yes' : 'no'}`,
    `load ${ready.loadMs.toFixed(0)} ms  warm-up ${ready.warmupMs.toFixed(0)} ms`,
    `inference ${lastMs.toFixed(0)} ms (avg30 ${avg.toFixed(0)})  fps ${fps.toFixed(1)}`,
    `out ${lastDims}`,
    `detections (${dets.length}): ${dets.map((d) => `${d.className} ${d.score.toFixed(2)}`).join(', ') || '-'}`,
    extra,
  ].join('\n');
}

// ---- Counting and guidance ------------------------------------------------------------
type AppState = 'LOADING' | 'COUNTING' | 'CONFIRMING';
let state: AppState = 'LOADING';

const scene = new SceneCounter({
  confianza: CONFIG.CONFIANZA,
  confianzaBaja: CONFIG.CONFIANZA_BAJA,
  areaMinPct: CONFIG.AREA_MIN_PCT,
  estable: CONFIG.ESTABLE,
  estableRatio: CONFIG.ESTABLE_RATIO,
});
const guidance = new Guidance({
  noBillsMs: CONFIG.NO_BILLS_HINT_MS,
  acercaMaxPct: CONFIG.ACERCA_MAX_PCT,
  alejaMinPct: CONFIG.ALEJA_MIN_PCT,
  edgeMarginPct: CONFIG.EDGE_MARGIN_PCT,
  oscuroLuma: CONFIG.OSCURO_LUMA,
  areaMinPct: CONFIG.AREA_MIN_PCT,
  confianzaBaja: CONFIG.CONFIANZA_BAJA,
});
const hintLimiter = new HintLimiter(CONFIG.HINT_MIN_INTERVAL_MS, CONFIG.HINT_REPEAT_MS);
/** No hints before this time, so they don't cut off "ready" or a total being read. */
let quietUntil = 0;

/** Last announced total (for "Repetir total" and reports in later stages). */
let lastTotal: { phrase: string; total: number; counts: Record<string, number>; detections: Detection[] } | null = null;

function hintText(h: Hint): string {
  switch (h.id) {
    case 'dark':
      return ES.hintDark;
    case 'noBills':
      return ES.hintNoBills;
    case 'farther':
      return ES.hintFarther;
    case 'cut':
      return ES.hintCut(h.dir);
    case 'closer':
      return ES.hintCloser;
    case 'unsure':
      return ES.hintUnsure;
  }
}

/** Runs scene counting + guidance for one frame. Returns a dev-info line. */
function onResult(msg: ResultMsg, now: number): string {
  if (state === 'LOADING') return '';
  const r = scene.push(msg.detections, msg.frameW, msg.frameH);
  if (r.kind === 'announce') {
    const phrase = totalPhrase(r.counts)!;
    lastTotal = { phrase, total: r.total, counts: r.counts, detections: r.detections };
    state = 'CONFIRMING';
    setStatus(`${ES.totalShort(r.total)} — ${phrase}`);
    announce(`${phrase} ${ES.askCorrect}`);
    quietUntil = now + CONFIG.HINT_MIN_INTERVAL_MS;
    devLog('announce', r.signature, r.total);
    return `scene: ANNOUNCE ${r.signature}`;
  }
  let hintLine = '';
  // While the announced bills are still in view, framing is fine: stay quiet.
  if (r.kind !== 'stable' && now >= quietUntil) {
    const hint = guidance.evaluate({
      detections: msg.detections,
      frameW: msg.frameW,
      frameH: msg.frameH,
      luma: msg.luma,
      torchSupported: camera?.torchSupported ?? false,
      torchOn: false, // torch toggle comes in stage 4
      unsure: r.kind === 'unsure',
      now,
    });
    if (hint) {
      const spoken = hintLimiter.allow(hint, now);
      if (spoken) announce(hintText(hint));
      hintLine = `  hint: ${hint.id}${hint.id === 'cut' ? ':' + hint.dir : ''}${spoken ? ' (spoken)' : ''}`;
    }
  }
  const last = lastTotal ? `  last: ${ES.totalShort(lastTotal.total)}` : '';
  return `scene: ${r.kind}${'signature' in r ? ' ' + r.signature : ''}  luma ${msg.luma.toFixed(0)}${last}${hintLine}`;
}

// ---- Worker -------------------------------------------------------------------
const worker = new Worker(new URL('./inference/worker.ts', import.meta.url), { type: 'module' });
let workerBusy = false;
let frameId = 0;

function send(msg: ToWorker, transfer: Transferable[] = []): void {
  worker.postMessage(msg, transfer);
}

worker.onmessage = (ev: MessageEvent<FromWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'progress': {
      if (msg.total > 0) setStatus(ES.loadingModelProgress(Math.floor((msg.loaded / msg.total) * 100)));
      break;
    }
    case 'ready': {
      ready = msg;
      onModelReady(msg);
      break;
    }
    case 'result': {
      workerBusy = false;
      recentMs.push(msg.inferenceMs);
      if (recentMs.length > 30) recentMs.shift();
      frames++;
      const now = performance.now();
      if (now - fpsWindowStart >= 1000) {
        fps = (frames * 1000) / (now - fpsWindowStart);
        frames = 0;
        fpsWindowStart = now;
      }
      const extra = onResult(msg, now);
      renderDevInfo(msg.inferenceMs, msg.outputs.map((o) => `${o.name}[${o.dims.join(',')}]`).join(' '), msg.detections, extra);
      break;
    }
    case 'error': {
      if (msg.scope === 'frame') {
        workerBusy = false;
        devError('frame failed:', msg.detail);
      } else {
        devError('model load failed:', msg.detail);
        setStatus(ES.errModelLoad);
        announceError(ES.errModelLoad);
        if (DEV) devInfo.textContent = `MODEL ERROR\n${msg.detail}`;
      }
      break;
    }
  }
};

worker.onerror = (ev) => {
  devError('worker crashed:', ev.message);
  setStatus(ES.errModelLoad);
  announceError(ES.errModelLoad);
};

// ---- Startup ----------------------------------------------------------------------
let camera: Camera | null = null;
let cameraFailed = false;

function onModelReady(msg: ReadyMsg): void {
  if (!model) return;
  devLog(`backend=${msg.backend} fromCache=${msg.fromCache} load=${msg.loadMs.toFixed(0)}ms warm-up=${msg.warmupMs.toFixed(0)}ms`);
  devLog(`inputs: ${msg.inputNames.join(', ')}`);
  for (const o of msg.outputs) devLog(`output ${o.name}: [${o.dims.join(', ')}]`);

  // Spec 5.1: warn (always) if ONNX class names differ from the manifest.
  if (msg.modelClasses) {
    const diff = diffClasses(model.entry.classes, msg.modelClasses);
    if (diff) console.warn(`[${APP_NAME}] class names differ for ${model.id}: ${diff}`);
  } else {
    console.warn(`[${APP_NAME}] ${model.id}: no "names" metadata in the ONNX file; using manifest classes`);
  }
  maybeAnnounceReady();
}

function maybeAnnounceReady(): void {
  if (!ready || !camera) return;
  setStatus(ES.ready);
  announce(ES.ready);
  state = 'COUNTING';
  // Give the "ready" message time to be read before the first hint.
  const now = performance.now();
  guidance.reset(now);
  quietUntil = now + CONFIG.HINT_MIN_INTERVAL_MS;
  startFrameLoop();
}

async function loadModel(): Promise<void> {
  const res = await fetch(`${BASE}models/manifest.json`);
  if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
  const manifest = parseManifest(await res.json());
  // Dev only: ?model=<id> picks another manifest model (full switcher in stage 6).
  const requested = DEV ? new URLSearchParams(location.search).get('model') : null;
  const id = requested && requested in manifest.models ? requested : manifest.default;
  const entry = manifest.models[id]!;
  model = { id, entry };
  devLog(`model ${id}:`, entry);
  send({
    type: 'init',
    modelId: id,
    modelUrl: new URL(`${BASE}models/${entry.file}`, location.href).href,
    modelVersion: entry.version,
    modelType: entry.type,
    inputSize: entry.inputSize,
    classes: entry.classes,
    minScore: CONFIG.CONFIANZA_BAJA,
    nmsIou: CONFIG.NMS_IOU,
    dev: DEV,
  });
}

function startFrameLoop(): void {
  const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const schedule = (): void => {
    if (hasRvfc) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  const tick = (): void => {
    schedule();
    // Drop frames while the worker is busy or the page is hidden; never queue.
    if (workerBusy || document.hidden || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    workerBusy = true;
    createImageBitmap(video)
      .then((bitmap) => send({ type: 'frame', frameId: ++frameId, bitmap }, [bitmap]))
      .catch((e: unknown) => {
        workerBusy = false;
        devError('createImageBitmap failed:', e);
      });
  };
  schedule();
}

function main(): void {
  document.title = APP_NAME;
  initAnnouncer($('live'), $('alert'));
  if (DEV) devInfo.hidden = false;

  setStatus(ES.loadingModel);
  announce(ES.loadingModel);

  startCamera(video)
    .then((c) => {
      camera = c;
      devLog(`camera: ${JSON.stringify(c.track.getSettings())}`);
      maybeAnnounceReady();
    })
    .catch((e: unknown) => {
      cameraFailed = true;
      devError('camera failed:', e);
      const text = cameraMessage(e);
      setStatus(text);
      announceError(text);
    });

  loadModel().catch((e: unknown) => {
    devError('model setup failed:', e);
    if (!cameraFailed) {
      setStatus(ES.errModelLoad);
      announceError(ES.errModelLoad);
    }
  });
}

main();
