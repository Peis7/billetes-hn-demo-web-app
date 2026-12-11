// Model manifest (public/models/manifest.json): types, validation, helpers.
// Pure logic: no DOM, so it is unit-testable.

export type ModelType = 'e2e' | 'raw-nms';

export interface ModelEntry {
  file: string;
  version: string;
  type: ModelType;
  inputSize: number;
  classes: string[];
}

export interface Manifest {
  default: string;
  models: Record<string, ModelEntry>;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Validates parsed JSON and returns a typed manifest, or throws with a clear message. */
export function parseManifest(json: unknown): Manifest {
  if (!isObject(json)) throw new Error('manifest: not an object');
  const { default: def, models } = json;
  if (typeof def !== 'string') throw new Error('manifest: "default" must be a string');
  if (!isObject(models)) throw new Error('manifest: "models" must be an object');
  const out: Record<string, ModelEntry> = {};
  for (const [id, raw] of Object.entries(models)) {
    if (!isObject(raw)) throw new Error(`manifest: model "${id}" is not an object`);
    const { file, version, type, inputSize, classes } = raw;
    if (typeof file !== 'string' || file === '') throw new Error(`manifest: "${id}.file" missing`);
    if (typeof version !== 'string') throw new Error(`manifest: "${id}.version" missing`);
    if (type !== 'e2e' && type !== 'raw-nms') {
      throw new Error(`manifest: "${id}.type" must be "e2e" or "raw-nms"`);
    }
    if (typeof inputSize !== 'number' || !Number.isInteger(inputSize) || inputSize <= 0 || inputSize % 32 !== 0) {
      throw new Error(`manifest: "${id}.inputSize" must be a positive multiple of 32`);
    }
    if (!Array.isArray(classes) || classes.length === 0 || !classes.every((c) => typeof c === 'string')) {
      throw new Error(`manifest: "${id}.classes" must be a non-empty string array`);
    }
    for (const c of classes as string[]) classValue(c); // throws on bad names
    out[id] = { file, version, type, inputSize, classes: classes as string[] };
  }
  if (!(def in out)) throw new Error(`manifest: default model "${def}" is not in "models"`);
  return { default: def, models: out };
}

/** Bill value from a class name: "L100" -> 100. */
export function classValue(name: string): number {
  const m = /^L(\d+)$/.exec(name);
  if (!m) throw new Error(`invalid class name "${name}" (expected L<value>, e.g. L100)`);
  return Number(m[1]);
}

/** Compares class lists; returns a human-readable difference or null if equal. */
export function diffClasses(manifest: readonly string[], model: readonly string[]): string | null {
  if (manifest.length === model.length && manifest.every((c, i) => c === model[i])) return null;
  return `manifest [${manifest.join(', ')}] != model [${model.join(', ')}]`;
}
