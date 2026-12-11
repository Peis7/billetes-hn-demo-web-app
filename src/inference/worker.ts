// Inference worker: owns the ONNX Runtime session so the UI and screen reader
// never freeze. Handles one frame at a time; the main thread drops frames while
// we are busy, and we also drop any frame that arrives mid-run.
import * as ort from 'onnxruntime-web';
import { loadModelBytes } from './model-store';
import { readOnnxInfo, parseUltralyticsNames, formatDims } from './onnx-meta';
import { drawLetterbox, meanLuma, rgbaToNchw } from './preprocess';
import { checkOutputShape } from './shape';
import { parseE2E } from './postprocess-e2e';
import { parseRawNms } from './postprocess-nms';
import type { Detection, FrameGeometry } from './detection';
import type { Backend, FromWorker, InitMsg, OutputInfo, ToWorker } from './protocol';

let session: ort.InferenceSession | null = null;
let init: InitMsg | null = null;
let backend: Backend = 'wasm';
let busy = false;
let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let input: Float32Array | null = null;

function post(msg: FromWorker): void {
  self.postMessage(msg);
}

function log(...args: unknown[]): void {
  if (init?.dev) console.info('[worker]', ...args);
}

function errText(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

function outputsOf(results: ort.InferenceSession.OnnxValueMapType, names: readonly string[]): OutputInfo[] {
  return names.map((name) => ({ name, dims: [...(results[name] as ort.Tensor).dims] }));
}

async function createSession(bytes: Uint8Array, ep: Backend): Promise<ort.InferenceSession> {
  return ort.InferenceSession.create(bytes, {
    executionProviders: [ep],
    graphOptimizationLevel: 'all',
  });
}

async function warmUp(s: ort.InferenceSession, size: number): Promise<{ ms: number; outputs: OutputInfo[] }> {
  const blank = new ort.Tensor('float32', new Float32Array(3 * size * size), [1, 3, size, size]);
  const t0 = performance.now();
  const results = await s.run({ [s.inputNames[0]!]: blank });
  const ms = performance.now() - t0;
  return { ms, outputs: outputsOf(results, s.outputNames) };
}

async function handleInit(msg: InitMsg): Promise<void> {
  // Re-init (dev: model or input-size switch): free the old session first, it
  // matters on phones with little memory. Frames are dropped meanwhile.
  const old = session;
  session = null;
  if (old) await old.release();
  init = msg;
  const t0 = performance.now();

  // The WASM runtime is emitted by Vite next to this worker (same origin, no CDN):
  // ORT finds it via import.meta.url, so env.wasm.wasmPaths is left unset.
  // Threads need cross-origin isolation, which GitHub Pages cannot enable.
  const isolated = (self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
  ort.env.wasm.numThreads = isolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  log(`crossOriginIsolated=${isolated}, wasm threads=${ort.env.wasm.numThreads}`);

  const { bytes, fromCache } = await loadModelBytes(msg.modelUrl, msg.modelVersion, (loaded, total) =>
    post({ type: 'progress', loaded, total }),
  );
  log(`model ${msg.modelId} ${(bytes.length / 1e6).toFixed(1)} MB, fromCache=${fromCache}`);

  // Class names and declared shapes straight from the file.
  let modelClasses: string[] | null = null;
  let inputDims: (number | null)[] | null = null;
  try {
    const info = readOnnxInfo(bytes);
    modelClasses = parseUltralyticsNames(info.metadata['names']);
    const d = info.inputs[0]?.dims;
    inputDims = d ? d.map((x) => (typeof x === 'number' ? x : null)) : null;
    log(`producer="${info.producer}"`);
    for (const i of info.inputs) log(`declared input  ${i.name} ${formatDims(i.dims)} elemType=${i.elemType}`);
    for (const o of info.outputs) log(`declared output ${o.name} ${formatDims(o.dims)} elemType=${o.elemType}`);
    log('metadata keys:', Object.keys(info.metadata).join(', '));
  } catch (e) {
    log('could not read ONNX metadata (continuing):', errText(e));
  }

  // A model exported with a fixed size cannot run at another size.
  const fixed = inputDims?.[2];
  if (typeof fixed === 'number' && fixed !== msg.inputSize) {
    throw new Error(`model input is fixed at ${fixed}px, cannot run at ${msg.inputSize}px (export with dynamic=True)`);
  }

  // WebGPU first, WASM fallback. A backend only counts if warm-up also works.
  const candidates: Backend[] = 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'];
  let lastErr: unknown = null;
  for (const ep of candidates) {
    try {
      const s = await createSession(bytes, ep);
      const warm = await warmUp(s, msg.inputSize);
      session = s;
      backend = ep;
      const loadMs = performance.now() - t0;
      log(`backend=${ep} inputNames=${s.inputNames.join(',')} outputNames=${s.outputNames.join(',')}`);
      for (const o of warm.outputs) log(`real output ${o.name} [${o.dims.join(', ')}]`);

      const first = warm.outputs[0];
      if (!first) throw new Error('model has no outputs');
      const check = checkOutputShape(msg.modelType, first.dims, msg.classes.length);
      if (!check.ok) {
        session = null;
        await s.release();
        post({ type: 'error', scope: 'model', detail: `shape mismatch for type "${msg.modelType}": ${check.reason}` });
        return;
      }

      input = new Float32Array(3 * msg.inputSize * msg.inputSize);
      canvas = new OffscreenCanvas(msg.inputSize, msg.inputSize);
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('OffscreenCanvas 2D context not available');

      post({
        type: 'ready',
        backend,
        fromCache,
        inputNames: [...s.inputNames],
        outputs: warm.outputs,
        modelClasses,
        inputDims,
        inputSize: msg.inputSize,
        loadMs,
        warmupMs: warm.ms,
      });
      return;
    } catch (e) {
      lastErr = e;
      log(`backend ${ep} failed:`, errText(e));
    }
  }
  throw lastErr ?? new Error('no backend available');
}

function parse(out: ort.Tensor, geo: FrameGeometry): Detection[] {
  const m = init!;
  const data = out.data as Float32Array;
  return m.modelType === 'e2e'
    ? parseE2E(data, out.dims, m.classes, m.minScore, geo)
    : parseRawNms(data, out.dims, m.classes, m.minScore, m.nmsIou, geo);
}

async function handleFrame(frameId: number, bitmap: ImageBitmap): Promise<void> {
  if (!session || !init || !ctx || !input || busy) {
    bitmap.close(); // drop, never queue
    return;
  }
  busy = true;
  try {
    const t0 = performance.now();
    const size = init.inputSize;
    const frameW = bitmap.width;
    const frameH = bitmap.height;
    const { lb, rgba } = drawLetterbox(ctx, bitmap, frameW, frameH, size);
    bitmap.close();
    const luma = meanLuma(rgba, lb);
    rgbaToNchw(rgba, size, input);
    const tensor = new ort.Tensor('float32', input, [1, 3, size, size]);
    const t1 = performance.now();
    const results = await session.run({ [session.inputNames[0]!]: tensor });
    const t2 = performance.now();
    const out = results[session.outputNames[0]!] as ort.Tensor;
    const detections = parse(out, { lb, frameW, frameH });
    const t3 = performance.now();
    post({
      type: 'result',
      frameId,
      frameW,
      frameH,
      detections,
      luma,
      inferenceMs: t2 - t1,
      totalMs: t3 - t0,
      outputs: outputsOf(results, session.outputNames),
    });
  } catch (e) {
    post({ type: 'error', scope: 'frame', detail: errText(e) });
  } finally {
    busy = false;
  }
}

async function handleBenchmark(runs: number, bitmap: ImageBitmap): Promise<void> {
  // Wait for the frame in flight (main pauses new frames before benchmarking).
  while (busy) await new Promise((r) => setTimeout(r, 10));
  if (!session || !init || !ctx || !input) {
    bitmap.close();
    post({ type: 'error', scope: 'frame', detail: 'benchmark: model not ready' });
    return;
  }
  busy = true;
  try {
    const size = init.inputSize;
    const { rgba } = drawLetterbox(ctx, bitmap, bitmap.width, bitmap.height, size);
    bitmap.close();
    rgbaToNchw(rgba, size, input);
    const tensor = new ort.Tensor('float32', input, [1, 3, size, size]);
    const feeds = { [session.inputNames[0]!]: tensor };
    const timesMs: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t = performance.now();
      await session.run(feeds);
      timesMs.push(performance.now() - t);
    }
    post({ type: 'benchmark-result', timesMs, inputSize: size });
  } catch (e) {
    post({ type: 'error', scope: 'frame', detail: `benchmark: ${errText(e)}` });
  } finally {
    busy = false;
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'init':
      handleInit(msg).catch((e: unknown) => post({ type: 'error', scope: 'model', detail: errText(e) }));
      break;
    case 'frame':
      void handleFrame(msg.frameId, msg.bitmap);
      break;
    case 'options':
      if (init) init = { ...init, nmsIou: msg.nmsIou };
      break;
    case 'benchmark':
      void handleBenchmark(msg.runs, msg.bitmap);
      break;
  }
};
