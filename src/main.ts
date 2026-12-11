// App bootstrap and state machine:
//   LOADING -> CONSENT (first run only) -> COUNTING <-> CONFIRMING -> (reporting) -> COUNTING
import './style.css';
import { APP_NAME, ES } from './i18n/es';
import { CONFIG } from './config';
import { startCamera, CameraError, type Camera } from './camera';
import { parseManifest, diffClasses, type ModelEntry } from './models/manifest';
import { initAnnouncer, announce, announceError, stopAppVoice, ttsAvailable } from './a11y/announcer';
import { createHaptics } from './a11y/haptics';
import { keepScreenOn } from './wake-lock';
import { buildLayout } from './ui/layout';
import { ZonePrompt } from './ui/prompt';
import { loadSettings, saveSettings } from './settings';
import { safeLocalStorage } from './storage';
import { DEV, devLog, devError } from './dev/mode';
import type { FromWorker, ReadyMsg, ResultMsg, ToWorker } from './inference/protocol';
import type { Detection } from './inference/detection';
import { SceneCounter, countedDetections, type SceneConfig } from './counting/scene';
import { DevPanel, type Tuning } from './dev/panel';
import { clearBoxes, drawBoxes } from './dev/overlay';
import { summarize } from './dev/stats';
import { buildReport } from './feedback/report';
import type { Manifest } from './models/manifest';
import { Guidance, HintLimiter, type GuidanceConfig, type Hint } from './counting/guidance';
import { totalPhrase } from './counting/phrase';
import { getParticipantCode, loadConsent, runConsentQuestions, saveConsent, spellCode, NO_CONSENT, type Consent } from './feedback/consent';
import { FeedbackController } from './feedback/controller';
import { FrameSnapshot } from './feedback/frame-snapshot';
import { idbReportStore } from './feedback/report-queue';
import type { PredictedTotal, ReportContext } from './feedback/report';

const BASE = import.meta.env.BASE_URL;
const store = safeLocalStorage();
const settings = loadSettings(store);
const participant = getParticipantCode(store);
const ui = buildLayout(document.getElementById('root')!);
const haptics = createHaptics(() => settings.vibration);
const prompt = new ZonePrompt(ui, (q) => announce(q));
const snapshot = new FrameSnapshot();

function setStatus(text: string): void {
  // While a question is on screen, the status line shows the question.
  if (!prompt.active) ui.status.textContent = text;
}

function cameraMessage(e: unknown): string {
  if (e instanceof CameraError) {
    return { insecure: ES.errInsecure, denied: ES.errCameraDenied, missing: ES.errCameraMissing, other: ES.errCameraOther }[
      e.kind
    ];
  }
  return ES.errCameraOther;
}

// ---- State -----------------------------------------------------------------------
type AppState = 'LOADING' | 'CONSENT' | 'COUNTING' | 'CONFIRMING';
let state: AppState = 'LOADING';
/** Consent answers; null until the first-run flow is completed. */
let consent: Consent | null = loadConsent(store);
/** Why frame processing is paused (settings open, reporting, recording...). */
const pauseReasons = new Set<string>();
const paused = () => pauseReasons.size > 0;
let camera: Camera | null = null;
let cameraFailed = false;
let torchOn = false;
let ready: ReadyMsg | null = null;
let model: { id: string; entry: ModelEntry } | null = null;

/** Last announced total (Repetir total, reports). */
let lastTotal: (PredictedTotal & { phrase: string; detections: Detection[] }) | null = null;

function pause(reason: string): void {
  pauseReasons.add(reason);
}

function resume(reason: string): void {
  pauseReasons.delete(reason);
  // Don't let a hint cut in right after a dialog or a report.
  quietUntil = Math.max(quietUntil, performance.now() + CONFIG.HINT_MIN_INTERVAL_MS);
}

// ---- Counting and guidance -----------------------------------------------------------
// Mutable copies of the CONFIG defaults: the dev panel tunes them live.
// (CONFIG itself is never changed.)
const defaultTuning = (): Tuning => ({
  confianza: CONFIG.CONFIANZA,
  nmsIou: CONFIG.NMS_IOU,
  estable: CONFIG.ESTABLE,
  areaMinPct: CONFIG.AREA_MIN_PCT,
});
const tuning: Tuning = defaultTuning();
const sceneCfg: SceneConfig = {
  confianza: tuning.confianza,
  confianzaBaja: CONFIG.CONFIANZA_BAJA,
  areaMinPct: tuning.areaMinPct,
  estable: tuning.estable,
  estableRatio: CONFIG.ESTABLE_RATIO,
};
const guidanceCfg: GuidanceConfig = {
  noBillsMs: CONFIG.NO_BILLS_HINT_MS,
  acercaMaxPct: CONFIG.ACERCA_MAX_PCT,
  alejaMinPct: CONFIG.ALEJA_MIN_PCT,
  edgeMarginPct: CONFIG.EDGE_MARGIN_PCT,
  oscuroLuma: CONFIG.OSCURO_LUMA,
  areaMinPct: tuning.areaMinPct,
  confianzaBaja: CONFIG.CONFIANZA_BAJA,
};
const scene = new SceneCounter(sceneCfg);
const guidance = new Guidance(guidanceCfg);
const hintLimiter = new HintLimiter(CONFIG.HINT_MIN_INTERVAL_MS, CONFIG.HINT_REPEAT_MS);
/** No hints before this time, so they don't cut off "ready" or a total being read. */
let quietUntil = 0;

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

function speakTotal(withQuestion: boolean): void {
  if (!lastTotal) return;
  announce(withQuestion ? `${lastTotal.phrase} ${ES.askCorrect}` : lastTotal.phrase, 'total');
}

/**
 * Runs scene counting + guidance for one frame. Returns a dev-info line and the
 * detections that belong to the announced result (green boxes in dev mode).
 */
function onResult(msg: ResultMsg, now: number): { line: string; counted: Detection[] } {
  if ((state !== 'COUNTING' && state !== 'CONFIRMING') || paused()) return { line: '', counted: [] };
  const r = scene.push(msg.detections, msg.frameW, msg.frameH);
  if (r.kind === 'announce') {
    const phrase = totalPhrase(r.counts)!;
    lastTotal = {
      phrase,
      total: r.total,
      counts: r.counts,
      detections: r.detections,
      scores: r.detections.map((d) => d.score),
      inferenceMs: msg.inferenceMs,
    };
    if (consent?.photo) snapshot.commit();
    state = 'CONFIRMING';
    ui.total.textContent = ES.totalShort(r.total);
    setStatus(phrase);
    speakTotal(true);
    haptics.total();
    quietUntil = now + CONFIG.HINT_MIN_INTERVAL_MS;
    devLog('announce', r.signature, r.total);
    return { line: `scene: ANNOUNCE ${r.signature}`, counted: r.detections };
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
      torchOn,
      unsure: r.kind === 'unsure',
      now,
    });
    if (hint) {
      const spoken = hintLimiter.allow(hint, now);
      if (spoken) {
        const text = hintText(hint);
        setStatus(text);
        announce(text, 'hint');
        haptics.hint();
      }
      hintLine = `  hint: ${hint.id}${hint.id === 'cut' ? ':' + hint.dir : ''}${spoken ? ' (spoken)' : ''}`;
    }
  }
  const last = lastTotal ? `  last: ${ES.totalShort(lastTotal.total)}` : '';
  return {
    line: `scene: ${r.kind}${'signature' in r ? ' ' + r.signature : ''}  luma ${msg.luma.toFixed(0)}${last}${hintLine}`,
    counted: r.kind === 'stable' ? countedDetections(msg.detections, sceneCfg, msg.frameW, msg.frameH) : [],
  };
}

// ---- Feedback ------------------------------------------------------------------------
function reportContext(): ReportContext | null {
  if (!model || !ready) return null;
  return {
    participant,
    appVersion: __APP_VERSION__,
    model: model.id,
    modelVersion: model.entry.version,
    backend: ready.backend,
    inputSize: ready.inputSize,
    device: navigator.userAgent,
  };
}

const feedback = new FeedbackController({
  ui,
  prompt,
  announce,
  consent: () => consent ?? NO_CONSENT,
  context: reportContext,
  lastTotal: () => lastTotal,
  snapshot,
  queue: idbReportStore,
  pause,
  resume,
  answered: () => {
    if (state === 'CONFIRMING') state = 'COUNTING';
  },
});

// ---- Consent ---------------------------------------------------------------------
async function askConsent(firstRun: boolean): Promise<void> {
  pause('consent');
  try {
    consent = await runConsentQuestions((q) => prompt.ask(q), firstRun ? ES.consentIntro : null);
    saveConsent(store, consent);
    devLog('consent', consent);
  } finally {
    resume('consent');
  }
}

async function firstRunConsent(): Promise<void> {
  state = 'CONSENT';
  await askConsent(true);
  state = 'LOADING';
  if (cameraFailed) return; // the camera error was already announced
  if (ready && camera) maybeStartCounting();
  else {
    setStatus(ES.loadingModel);
    announce(ES.loadingModel);
  }
}

// ---- Controls --------------------------------------------------------------------
function onRepeat(): void {
  if (state === 'LOADING' || state === 'CONSENT') {
    announce(ui.status.textContent || ES.loadingModel);
  } else if (lastTotal) {
    speakTotal(state === 'CONFIRMING');
  } else {
    announce(ES.noTotalYet);
  }
}

function countingActive(): boolean {
  return (state === 'COUNTING' || state === 'CONFIRMING') && !prompt.active && !feedback.reporting;
}

async function onTorch(): Promise<void> {
  if (!camera?.torchSupported) return;
  try {
    torchOn = await camera.setTorch(!torchOn);
  } catch (e) {
    devError('torch failed:', e);
    announceError(ES.errTorch);
    return;
  }
  ui.torch.setAttribute('aria-label', torchOn ? ES.torchTurnOff : ES.torchTurnOn);
  ui.torch.classList.toggle('on', torchOn);
  announce(torchOn ? ES.torchIsOn : ES.torchIsOff);
}

function openSettings(): void {
  ui.appVoice.checked = settings.appVoice;
  ui.vibration.checked = settings.vibration;
  ui.participantCode.textContent = ES.participantCodeLabel(participant);
  ui.participantCode.setAttribute('aria-label', ES.participantCodeLabel(spellCode(participant)));
  pause('settings');
  ui.dialog.showModal();
}

/** Long press (>= LONG_PRESS_MS) on the top zone records a voice note. */
function wireLongPress(): void {
  let timer: number | null = null;
  let longPressed = false;
  let holding = false;
  const cancelTimer = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };
  ui.repeat.addEventListener('pointerdown', () => {
    longPressed = false;
    if (!countingActive()) return;
    cancelTimer();
    timer = window.setTimeout(() => {
      timer = null;
      longPressed = true;
      holding = true;
      void feedback.startVoiceNote('hold');
    }, CONFIG.LONG_PRESS_MS);
  });
  const release = () => {
    cancelTimer();
    if (holding) {
      holding = false;
      void feedback.stopVoiceNote();
    }
  };
  ui.repeat.addEventListener('pointerup', release);
  ui.repeat.addEventListener('pointercancel', release);
  ui.repeat.addEventListener('pointerleave', release);
  ui.repeat.addEventListener('contextmenu', (e) => e.preventDefault());
  ui.repeat.addEventListener('click', (e) => {
    // The click that ends a long press must not also repeat the total.
    if (longPressed) {
      longPressed = false;
      e.stopImmediatePropagation();
    }
  });
}

function wireControls(): void {
  wireLongPress();
  ui.repeat.addEventListener('click', () => {
    if (!prompt.handle('top')) onRepeat();
  });
  ui.correct.addEventListener('click', () => {
    if (prompt.handle('yes')) return;
    if (countingActive()) feedback.confirm();
    else onRepeat();
  });
  ui.incorrect.addEventListener('click', () => {
    if (prompt.handle('no')) return;
    if (countingActive()) void feedback.incorrect();
    else onRepeat();
  });
  ui.voiceNote.addEventListener('click', () => {
    if (feedback.recordingVoice) void feedback.stopVoiceNote();
    else if (countingActive()) void feedback.startVoiceNote('tap');
  });
  ui.torch.addEventListener('click', () => void onTorch());
  ui.settings.addEventListener('click', openSettings);
  ui.closeSettings.addEventListener('click', () => ui.dialog.close());
  ui.dialog.addEventListener('close', () => {
    resume('settings');
    if (!prompt.active) ui.settings.focus();
  });
  ui.permissions.addEventListener('click', () => {
    if (prompt.active || state === 'CONSENT') return;
    ui.dialog.close();
    void askConsent(false).then(() => announce(ES.consentSaved));
  });
  ui.participantCode.addEventListener('click', () => announce(ES.participantCodeSpoken(spellCode(participant))));
  ui.appVoice.addEventListener('change', () => {
    if (ui.appVoice.checked && !ttsAvailable()) {
      ui.appVoice.checked = false;
      announce(ES.appVoiceUnavailable);
      return;
    }
    if (!ui.appVoice.checked) stopAppVoice();
    settings.appVoice = ui.appVoice.checked;
    saveSettings(store, settings);
  });
  ui.vibration.addEventListener('change', () => {
    settings.vibration = ui.vibration.checked;
    saveSettings(store, settings);
  });
  window.addEventListener('online', () => void feedback.flush());
}

// ---- Developer layer (?dev=1) ---------------------------------------------------------
const recentMs: number[] = [];
let frames = 0;
let fpsWindowStart = performance.now();
let fps = 0;
let manifest: Manifest | null = null;
let devPanel: DevPanel | null = null;
/** Model/size switch in progress (dev), and what to go back to if it fails. */
let switching: { previous: { id: string; size: number }; reverting: boolean } | null = null;
let benchmarking = false;

function renderDevInfo(lastMs: number, dets: readonly Detection[], line: string): void {
  if (!devPanel || !ready || !model) return;
  const avg = recentMs.reduce((a, b) => a + b, 0) / Math.max(1, recentMs.length);
  const pausedNote = paused() ? ` (pausa: ${[...pauseReasons].join(',')})` : '';
  devPanel.setStats(
    ES.dev.stats({
      model: model.id,
      version: model.entry.version,
      type: model.entry.type,
      size: ready.inputSize,
      backend: ready.backend,
      cached: ready.fromCache,
      loadMs: Math.round(ready.loadMs),
      warmupMs: Math.round(ready.warmupMs),
      lastMs: Math.round(lastMs),
      avgMs: Math.round(avg),
      fps: Math.round(fps * 10) / 10,
      detections: dets.map((d) => `${d.className} ${d.score.toFixed(2)}`).join(', '),
      state: state + pausedNote,
      scene: line,
    }) + (CONFIG.REPORT_ENDPOINT ? '' : `\n${ES.dev.noEndpoint}`),
  );
}

function setupDevPanel(): void {
  devPanel = new DevPanel(document.getElementById('app')!, ui.video, tuning, {
    onModel: (id) => {
      const entry = manifest?.models[id];
      if (entry) switchModel(id, entry.inputSize);
    },
    onInputSize: (size) => {
      if (model) switchModel(model.id, size);
    },
    onTuning: (key) => applyTuning(key),
    onResetTuning: () => {
      Object.assign(tuning, defaultTuning());
      applyTuning('estable');
      applyTuning('nmsIou');
    },
    onBenchmark: () => void runBenchmark(),
  });
}

function applyTuning(key: keyof Tuning): void {
  sceneCfg.confianza = tuning.confianza;
  sceneCfg.areaMinPct = tuning.areaMinPct;
  sceneCfg.estable = tuning.estable;
  guidanceCfg.areaMinPct = tuning.areaMinPct;
  if (key === 'nmsIou') send({ type: 'options', nmsIou: tuning.nmsIou });
  if (key === 'estable') scene.reset();
  devLog('tuning', { ...tuning });
}

function switchModel(id: string, size: number): void {
  if (!manifest || !model || !ready || switching) return;
  switching = { previous: { id: model.id, size: ready.inputSize }, reverting: false };
  pause('model');
  devPanel?.setBusy(true);
  devPanel?.setStats(ES.dev.switching);
  if (devPanel) clearBoxes(devPanel.canvas);
  initModel(id, size);
}

function onSwitchDone(): void {
  switching = null;
  scene.reset();
  recentMs.length = 0;
  devPanel?.setBusy(false);
  resume('model');
}

async function runBenchmark(): Promise<void> {
  if (!ready || benchmarking || switching) return;
  benchmarking = true;
  pause('benchmark');
  devPanel?.setBusy(true);
  devPanel?.setBenchmark(ES.dev.benchmarkRunning);
  try {
    const bitmap = await createImageBitmap(ui.video);
    send({ type: 'benchmark', runs: 50, bitmap }, [bitmap]);
  } catch (e) {
    devError('benchmark capture failed:', e);
    endBenchmark(ES.dev.benchmarkFailed);
  }
}

function endBenchmark(text: string): void {
  benchmarking = false;
  devPanel?.setBenchmark(text);
  devPanel?.setBusy(false);
  resume('benchmark');
}

async function onBenchmarkResult(timesMs: number[], inputSize: number): Promise<void> {
  const sum = summarize(timesMs);
  const backend = ready?.backend ?? '?';
  devLog('benchmark', { ...sum, inputSize, backend, timesMs });
  let text = ES.dev.benchmarkResult(sum.medianMs, sum.p90Ms, inputSize, backend);
  const ctx = reportContext();
  if (ctx && CONFIG.REPORT_ENDPOINT) {
    const outcome = await feedback.submit(buildReport(ctx, 'benchmark', null, { benchmark: sum }));
    if (outcome === 'sent') text += ` ${ES.dev.benchmarkReportSent}`;
  }
  endBenchmark(text);
}

// ---- Worker ----------------------------------------------------------------------
const worker = new Worker(new URL('./inference/worker.ts', import.meta.url), { type: 'module' });
let workerBusy = false;
let frameId = 0;

function send(msg: ToWorker, transfer: Transferable[] = []): void {
  worker.postMessage(msg, transfer);
}

function failModel(detail: string): void {
  devError('model failed:', detail);
  if (switching && !switching.reverting) {
    // Dev switch failed: show why and reload the model that worked (the worker
    // already released it).
    devPanel?.setBenchmark(ES.dev.modelError(detail));
    switching.reverting = true;
    initModel(switching.previous.id, switching.previous.size);
    return;
  }
  if (switching) {
    // Even the previous model failed to reload: treat as a normal load error.
    switching = null;
    devPanel?.setBusy(false);
  }
  devPanel?.setStats(ES.dev.modelError(detail));
  if (cameraFailed) return; // the camera error was already announced
  setStatus(ES.errModelLoad);
  announceError(ES.errModelLoad);
}

worker.onmessage = (ev: MessageEvent<FromWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'progress': {
      if (msg.total > 0 && !switching) setStatus(ES.loadingModelProgress(Math.floor((msg.loaded / msg.total) * 100)));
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
      const { line, counted } = onResult(msg, now);
      if (devPanel) {
        drawBoxes(devPanel.canvas, msg.detections, new Set(counted), msg.frameW, msg.frameH);
        renderDevInfo(msg.inferenceMs, msg.detections, line);
      }
      break;
    }
    case 'benchmark-result': {
      void onBenchmarkResult(msg.timesMs, msg.inputSize);
      break;
    }
    case 'error': {
      if (msg.scope === 'frame') {
        workerBusy = false;
        devError('frame failed:', msg.detail);
        if (benchmarking && msg.detail.startsWith('benchmark')) endBenchmark(ES.dev.benchmarkFailed);
      } else {
        failModel(msg.detail);
      }
      break;
    }
  }
};

worker.onerror = (ev) => failModel(`worker crashed: ${ev.message}`);

// ---- Startup ---------------------------------------------------------------------
function onModelReady(msg: ReadyMsg): void {
  if (!model) return;
  devLog(`backend=${msg.backend} fromCache=${msg.fromCache} load=${msg.loadMs.toFixed(0)}ms warm-up=${msg.warmupMs.toFixed(0)}ms`);
  devLog(`inputs: ${msg.inputNames.join(', ')} declared ${JSON.stringify(msg.inputDims)} running at ${msg.inputSize}px`);
  for (const o of msg.outputs) devLog(`output ${o.name}: [${o.dims.join(', ')}]`);

  // Spec 5.1: warn (always) if ONNX class names differ from the manifest.
  if (msg.modelClasses) {
    const diff = diffClasses(model.entry.classes, msg.modelClasses);
    if (diff) console.warn(`[${APP_NAME}] class names differ for ${model.id}: ${diff}`);
  } else {
    console.warn(`[${APP_NAME}] ${model.id}: no "names" metadata in the ONNX file; using manifest classes`);
  }
  devPanel?.setModelInfo(model.entry.type === 'raw-nms', msg.inputDims, msg.inputSize);
  if (switching) onSwitchDone();
  else maybeStartCounting();
}

function maybeStartCounting(): void {
  if (state !== 'LOADING' || !consent || !ready || !camera) return;
  setStatus(ES.ready);
  announce(ES.ready);
  state = 'COUNTING';
  // Give the "ready" message time to be read before the first hint.
  const now = performance.now();
  guidance.reset(now);
  quietUntil = now + CONFIG.HINT_MIN_INTERVAL_MS;
  startFrameLoop();
  void feedback.flush();
}

/** Loads (or switches to) a model from the manifest, at a given input size. */
function initModel(id: string, inputSize: number): void {
  const entry = manifest!.models[id]!;
  model = { id, entry };
  devLog(`model ${id} at ${inputSize}px:`, entry);
  devPanel?.setModels(Object.keys(manifest!.models), id);
  send({
    type: 'init',
    modelId: id,
    modelUrl: new URL(`${BASE}models/${entry.file}`, location.href).href,
    modelVersion: entry.version,
    modelType: entry.type,
    inputSize,
    classes: entry.classes,
    minScore: CONFIG.CONFIANZA_BAJA,
    nmsIou: tuning.nmsIou,
    dev: DEV,
  });
}

async function loadModel(): Promise<void> {
  const res = await fetch(`${BASE}models/manifest.json`);
  if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
  manifest = parseManifest(await res.json());
  // Dev only: ?model=<id> picks the starting model.
  const requested = DEV ? new URLSearchParams(location.search).get('model') : null;
  const id = requested && requested in manifest.models ? requested : manifest.default;
  initModel(id, manifest.models[id]!.inputSize);
}

function startFrameLoop(): void {
  const video = ui.video;
  const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const schedule = (): void => {
    if (hasRvfc) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  const tick = (): void => {
    schedule();
    // Drop frames while the worker is busy, paused or hidden; never queue.
    if (workerBusy || paused() || document.hidden || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    workerBusy = true;
    createImageBitmap(video)
      .then((bitmap) => {
        // Keep a copy for a possible "Incorrecto" photo (only with consent).
        if (consent?.photo) snapshot.capture(bitmap, bitmap.width, bitmap.height);
        send({ type: 'frame', frameId: ++frameId, bitmap }, [bitmap]);
      })
      .catch((e: unknown) => {
        workerBusy = false;
        devError('createImageBitmap failed:', e);
      });
  };
  schedule();
}

/** Offline support (production builds only; the dev server has no sw.js). */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register(`${BASE}sw.js`, { scope: BASE })
    .then((reg) => devLog('service worker registered', reg.scope))
    .catch((e: unknown) => devError('service worker failed:', e));
  // Ask the browser not to evict the cached model and runtime under storage pressure.
  void navigator.storage?.persist?.().then((p) => devLog('persistent storage:', p));
}

function main(): void {
  document.title = APP_NAME;
  ui.sourceLink.href = CONFIG.SOURCE_URL;
  registerServiceWorker();
  initAnnouncer(ui.live, ui.alert, () => settings.appVoice);
  if (DEV) setupDevPanel();
  if (!CONFIG.REPORT_ENDPOINT) devLog('WARNING: CONFIG.REPORT_ENDPOINT is empty; reports are disabled');
  wireControls();
  keepScreenOn();

  setStatus(ES.loadingModel);
  if (consent) announce(ES.loadingModel);

  startCamera(ui.video)
    .then((c) => {
      camera = c;
      ui.torch.hidden = !c.torchSupported;
      devLog(`camera: ${JSON.stringify(c.track.getSettings())} torch=${c.torchSupported}`);
      maybeStartCounting();
    })
    .catch((e: unknown) => {
      cameraFailed = true;
      devError('camera failed:', e);
      const text = cameraMessage(e);
      setStatus(text);
      announceError(text);
    });

  loadModel().catch((e: unknown) => failModel(e instanceof Error ? e.message : String(e)));

  // First run: ask for consent while the model downloads.
  if (!consent) void firstRunConsent();
}

main();
