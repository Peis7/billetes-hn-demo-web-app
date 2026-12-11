// Messages between the main thread and the inference worker.
import type { ModelType } from '../models/manifest';
import type { Detection } from './detection';

export type Backend = 'webgpu' | 'wasm';

export interface InitMsg {
  type: 'init';
  modelId: string;
  modelUrl: string;
  modelVersion: string;
  modelType: ModelType;
  inputSize: number;
  classes: string[];
  /** Lowest score kept (CONFIANZA_BAJA): scene logic applies the two thresholds. */
  minScore: number;
  /** IoU threshold for per-class NMS (raw-nms models only). */
  nmsIou: number;
  dev: boolean;
}

export interface FrameMsg {
  type: 'frame';
  frameId: number;
  bitmap: ImageBitmap;
}

/** Dev: change NMS IoU without reloading the model. */
export interface OptionsMsg {
  type: 'options';
  nmsIou: number;
}

/** Dev: run the model `runs` times on one frame and report the timings. */
export interface BenchmarkMsg {
  type: 'benchmark';
  runs: number;
  bitmap: ImageBitmap;
}

export type ToWorker = InitMsg | FrameMsg | OptionsMsg | BenchmarkMsg;

export interface OutputInfo {
  name: string;
  dims: number[];
}

export interface ProgressMsg {
  type: 'progress';
  loaded: number;
  /** 0 when the server did not send Content-Length. */
  total: number;
}

export interface ReadyMsg {
  type: 'ready';
  backend: Backend;
  fromCache: boolean;
  inputNames: string[];
  /** Real output dims, taken from the warm-up run. */
  outputs: OutputInfo[];
  /** Class names stored in the ONNX metadata (null if absent). */
  modelClasses: string[] | null;
  /** Declared input shape (null dims = dynamic), e.g. [1, 3, 640, 640]. */
  inputDims: (number | null)[] | null;
  inputSize: number;
  loadMs: number;
  warmupMs: number;
}

export interface ResultMsg {
  type: 'result';
  frameId: number;
  /** Size of the camera frame the boxes refer to. */
  frameW: number;
  frameH: number;
  /** Detections with score >= minScore, best first, in frame pixels. */
  detections: Detection[];
  /** Mean luma 0-255 of the camera image (for the "dark" hint). */
  luma: number;
  inferenceMs: number;
  /** Total time in the worker: preprocessing + inference. */
  totalMs: number;
  outputs: OutputInfo[];
}

export interface ErrorMsg {
  type: 'error';
  /** 'model' = could not load / wrong shape; 'frame' = one frame failed. */
  scope: 'model' | 'frame';
  detail: string;
}

export interface BenchmarkResultMsg {
  type: 'benchmark-result';
  /** Inference time of each run, ms (pre-processing excluded). */
  timesMs: number[];
  inputSize: number;
}

export type FromWorker = ProgressMsg | ReadyMsg | ResultMsg | ErrorMsg | BenchmarkResultMsg;
