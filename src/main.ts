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
import { SceneCounter } from './counting/scene';
import { Guidance, HintLimiter, type Hint } from './counting/guidance';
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

/** Runs scene counting + guidance for one frame. Returns a dev-info line. */
function onResult(msg: ResultMsg, now: number): string {
  if ((state !== 'COUNTING' && state !== 'CONFIRMING') || paused()) return '';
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
  return `scene: ${r.kind}${'signature' in r ? ' ' + r.signature : ''}  luma ${msg.luma.toFixed(0)}${last}${hintLine}`;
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
    inputSize: model.entry.inputSize,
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

// ---- Inference stats (dev) ---------------------------------------------------------
const recentMs: number[] = [];
let frames = 0;
let fpsWindowStart = performance.now();
let fps = 0;

function renderDevInfo(lastMs: number, lastDims: string, dets: readonly Detection[], extra: string): void {
  if (!DEV || !ready || !model) return;
  const avg = recentMs.reduce((a, b) => a + b, 0) / Math.max(1, recentMs.length);
  ui.devInfo.textContent = [
    `${model.id} ${model.entry.version} (${model.entry.type}) ${model.entry.inputSize}px`,
    `backend: ${ready.backend}  cache: ${ready.fromCache ? 'yes' : 'no'}`,
    `load ${ready.loadMs.toFixed(0)} ms  warm-up ${ready.warmupMs.toFixed(0)} ms`,
    `inference ${lastMs.toFixed(0)} ms (avg30 ${avg.toFixed(0)})  fps ${fps.toFixed(1)}`,
    `out ${lastDims}`,
    `detections (${dets.length}): ${dets.map((d) => `${d.className} ${d.score.toFixed(2)}`).join(', ') || '-'}`,
    `state ${state}${paused() ? ` (paused: ${[...pauseReasons].join(',')})` : ''}  ${extra}`,
    CONFIG.REPORT_ENDPOINT ? '' : 'WARNING: REPORT_ENDPOINT empty, reports are not sent',
  ].join('\n');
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
  if (DEV) ui.devInfo.textContent = `MODEL ERROR\n${detail}`;
  if (cameraFailed) return; // the camera error was already announced
  setStatus(ES.errModelLoad);
  announceError(ES.errModelLoad);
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
  devLog(`inputs: ${msg.inputNames.join(', ')}`);
  for (const o of msg.outputs) devLog(`output ${o.name}: [${o.dims.join(', ')}]`);

  // Spec 5.1: warn (always) if ONNX class names differ from the manifest.
  if (msg.modelClasses) {
    const diff = diffClasses(model.entry.classes, msg.modelClasses);
    if (diff) console.warn(`[${APP_NAME}] class names differ for ${model.id}: ${diff}`);
  } else {
    console.warn(`[${APP_NAME}] ${model.id}: no "names" metadata in the ONNX file; using manifest classes`);
  }
  maybeStartCounting();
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

function main(): void {
  document.title = APP_NAME;
  initAnnouncer(ui.live, ui.alert, () => settings.appVoice);
  if (DEV) ui.devInfo.hidden = false;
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
