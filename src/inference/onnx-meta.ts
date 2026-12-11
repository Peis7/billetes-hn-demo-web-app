// Minimal ONNX (protobuf) reader: extracts graph input/output names + shapes and
// model metadata_props (Ultralytics stores class names under "names").
// onnxruntime-web does not expose metadata_props, hence this reader.
// Pure logic (bytes in, data out): no DOM, unit-testable, also runs in Node.

/** A dimension: fixed size, symbolic name (e.g. "batch"), or unknown. */
export type Dim = number | string | null;

export interface ValueInfo {
  name: string;
  /** Tensor element type (ONNX TensorProto.DataType; 1 = float32). */
  elemType: number | null;
  dims: Dim[] | null;
}

export interface OnnxInfo {
  inputs: ValueInfo[];
  outputs: ValueInfo[];
  metadata: Record<string, string>;
  producer: string;
}

const WIRE_VARINT = 0;
const WIRE_I64 = 1;
const WIRE_LEN = 2;
const WIRE_I32 = 5;

class Reader {
  pos: number;
  constructor(
    readonly buf: Uint8Array,
    start = 0,
    readonly end = buf.length,
  ) {
    this.pos = start;
  }

  done(): boolean {
    return this.pos >= this.end;
  }

  varint(): number {
    // Numbers > 2^53 lose precision; ONNX dims and tags we read are far smaller.
    let result = 0;
    let mult = 1;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.end) throw new Error('onnx: truncated varint');
      const b = this.buf[this.pos++]!;
      result += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) return result;
      mult *= 128;
    }
    throw new Error('onnx: varint too long');
  }

  /** Returns [start, end) of a length-delimited field and advances past it. */
  lenSpan(): [number, number] {
    const len = this.varint();
    const start = this.pos;
    const end = start + len;
    if (end > this.end) throw new Error('onnx: truncated field');
    this.pos = end;
    return [start, end];
  }

  string(): string {
    const [s, e] = this.lenSpan();
    return new TextDecoder().decode(this.buf.subarray(s, e));
  }

  skip(wire: number): void {
    switch (wire) {
      case WIRE_VARINT:
        this.varint();
        return;
      case WIRE_I64:
        this.pos += 8;
        return;
      case WIRE_LEN:
        this.lenSpan();
        return;
      case WIRE_I32:
        this.pos += 4;
        return;
      default:
        throw new Error(`onnx: unsupported wire type ${wire}`);
    }
  }

  /** Iterates the fields of the current message. */
  *fields(): Generator<{ field: number; wire: number }> {
    while (!this.done()) {
      const tag = this.varint();
      yield { field: Math.floor(tag / 8), wire: tag % 8 };
    }
  }

  sub(): Reader {
    const [s, e] = this.lenSpan();
    return new Reader(this.buf, s, e);
  }
}

// TensorShapeProto.Dimension: dim_value = 1, dim_param = 2
function readDim(r: Reader): Dim {
  let dim: Dim = null;
  for (const { field, wire } of r.fields()) {
    if (field === 1 && wire === WIRE_VARINT) dim = r.varint();
    else if (field === 2 && wire === WIRE_LEN) dim = r.string();
    else r.skip(wire);
  }
  return dim;
}

// TensorShapeProto: dim = 1
function readShape(r: Reader): Dim[] {
  const dims: Dim[] = [];
  for (const { field, wire } of r.fields()) {
    if (field === 1 && wire === WIRE_LEN) dims.push(readDim(r.sub()));
    else r.skip(wire);
  }
  return dims;
}

// TypeProto: tensor_type = 1 -> TypeProto.Tensor: elem_type = 1, shape = 2
function readType(r: Reader): { elemType: number | null; dims: Dim[] | null } {
  let elemType: number | null = null;
  let dims: Dim[] | null = null;
  for (const { field, wire } of r.fields()) {
    if (field === 1 && wire === WIRE_LEN) {
      const t = r.sub();
      for (const f of t.fields()) {
        if (f.field === 1 && f.wire === WIRE_VARINT) elemType = t.varint();
        else if (f.field === 2 && f.wire === WIRE_LEN) dims = readShape(t.sub());
        else t.skip(f.wire);
      }
    } else r.skip(wire);
  }
  return { elemType, dims };
}

// ValueInfoProto: name = 1, type = 2
function readValueInfo(r: Reader): ValueInfo {
  const info: ValueInfo = { name: '', elemType: null, dims: null };
  for (const { field, wire } of r.fields()) {
    if (field === 1 && wire === WIRE_LEN) info.name = r.string();
    else if (field === 2 && wire === WIRE_LEN) Object.assign(info, readType(r.sub()));
    else r.skip(wire);
  }
  return info;
}

/**
 * Parses an .onnx file. Only reads what we need; large fields (weights) are skipped.
 * Graph inputs that are also initializers (old exporters) are excluded from `inputs`.
 */
export function readOnnxInfo(bytes: Uint8Array): OnnxInfo {
  const info: OnnxInfo = { inputs: [], outputs: [], metadata: {}, producer: '' };
  const initializerNames = new Set<string>();
  const r = new Reader(bytes);
  for (const { field, wire } of r.fields()) {
    if (field === 2 && wire === WIRE_LEN) {
      info.producer = r.string(); // producer_name
    } else if (field === 7 && wire === WIRE_LEN) {
      // GraphProto: initializer = 5 (TensorProto, name = 8), input = 11, output = 12
      const g = r.sub();
      for (const f of g.fields()) {
        if (f.field === 11 && f.wire === WIRE_LEN) info.inputs.push(readValueInfo(g.sub()));
        else if (f.field === 12 && f.wire === WIRE_LEN) info.outputs.push(readValueInfo(g.sub()));
        else if (f.field === 5 && f.wire === WIRE_LEN) {
          const t = g.sub();
          for (const tf of t.fields()) {
            if (tf.field === 8 && tf.wire === WIRE_LEN) initializerNames.add(t.string());
            else t.skip(tf.wire);
          }
        } else g.skip(f.wire);
      }
    } else if (field === 14 && wire === WIRE_LEN) {
      // StringStringEntryProto: key = 1, value = 2
      const e = r.sub();
      let key = '';
      let value = '';
      for (const f of e.fields()) {
        if (f.field === 1 && f.wire === WIRE_LEN) key = e.string();
        else if (f.field === 2 && f.wire === WIRE_LEN) value = e.string();
        else e.skip(f.wire);
      }
      info.metadata[key] = value;
    } else {
      r.skip(wire);
    }
  }
  info.inputs = info.inputs.filter((i) => !initializerNames.has(i.name));
  return info;
}

/**
 * Parses Ultralytics' "names" metadata, a Python dict literal such as
 * "{0: 'L1', 1: 'L2'}", into an array ordered by class index.
 * Returns null if absent or unparsable.
 */
export function parseUltralyticsNames(value: string | undefined): string[] | null {
  if (!value) return null;
  const re = /(\d+)\s*:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  const entries: [number, string][] = [];
  for (const m of value.matchAll(re)) entries.push([Number(m[1]), (m[2] ?? m[3])!]);
  if (entries.length === 0) return null;
  entries.sort((a, b) => a[0] - b[0]);
  // Indices must be 0..n-1 without gaps.
  if (!entries.every(([i], k) => i === k)) return null;
  return entries.map(([, name]) => name);
}

export function formatDims(dims: readonly Dim[] | null): string {
  return dims ? `[${dims.map((d) => (d === null ? '?' : d)).join(', ')}]` : '[unknown]';
}
