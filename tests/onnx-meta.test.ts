import { describe, it, expect } from 'vitest';
import { readOnnxInfo, parseUltralyticsNames, formatDims } from '../src/inference/onnx-meta';

// --- Tiny protobuf encoder for building synthetic ONNX files -----------------
function varint(n: number): number[] {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}
const enc = new TextEncoder();
const tag = (field: number, wire: number) => varint(field * 8 + wire);
const vField = (field: number, n: number) => [...tag(field, 0), ...varint(n)];
const lField = (field: number, bytes: number[]) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const sField = (field: number, s: string) => lField(field, [...enc.encode(s)]);

function dim(d: number | string): number[] {
  return typeof d === 'number' ? vField(1, d) : sField(2, d);
}
function valueInfo(name: string, dims: (number | string)[], elemType = 1): number[] {
  const shape = dims.flatMap((d) => lField(1, dim(d)));
  const tensor = [...vField(1, elemType), ...lField(2, shape)];
  return [...sField(1, name), ...lField(2, lField(1, tensor))];
}

function model(): Uint8Array {
  const graph = [
    ...lField(1, [1, 2, 3]), // a node (skipped)
    ...lField(5, [...sField(8, 'weight0'), ...lField(9, new Array(64).fill(7))]), // initializer
    ...lField(11, valueInfo('images', [1, 3, 640, 640])),
    ...lField(11, valueInfo('weight0', [16])), // old exporter: initializer listed as input
    ...lField(12, valueInfo('output0', ['batch', 300, 6])),
    ...tag(99, 5), 1, 2, 3, 4, // unknown fixed32 field
    ...tag(98, 1), 1, 2, 3, 4, 5, 6, 7, 8, // unknown fixed64 field
  ];
  const meta = (k: string, v: string) => lField(14, [...sField(1, k), ...sField(2, v)]);
  return new Uint8Array([
    ...vField(1, 9), // ir_version
    ...sField(2, 'pytorch'),
    ...lField(7, graph),
    ...meta('names', "{0: 'L1', 1: 'L2', 2: 'L5'}"),
    ...meta('task', 'detect'),
  ]);
}

describe('readOnnxInfo', () => {
  const info = readOnnxInfo(model());

  it('reads graph inputs, excluding initializers', () => {
    expect(info.inputs).toEqual([{ name: 'images', elemType: 1, dims: [1, 3, 640, 640] }]);
  });
  it('reads outputs with symbolic dims', () => {
    expect(info.outputs).toEqual([{ name: 'output0', elemType: 1, dims: ['batch', 300, 6] }]);
  });
  it('reads metadata and producer', () => {
    expect(info.metadata).toEqual({ names: "{0: 'L1', 1: 'L2', 2: 'L5'}", task: 'detect' });
    expect(info.producer).toBe('pytorch');
  });
  it('handles large varints (dims > 2^28)', () => {
    const big = new Uint8Array(lField(7, lField(12, valueInfo('o', [2 ** 33]))));
    expect(readOnnxInfo(big).outputs[0]!.dims).toEqual([2 ** 33]);
  });
  it('throws on truncated data', () => {
    const bytes = model();
    expect(() => readOnnxInfo(bytes.subarray(0, bytes.length - 5))).toThrow(/truncated/);
  });
});

describe('parseUltralyticsNames', () => {
  it('parses a python dict literal in index order', () => {
    expect(parseUltralyticsNames("{1: 'L2', 0: 'L1', 2: \"L5\"}")).toEqual(['L1', 'L2', 'L5']);
  });
  it('returns null for missing, empty or gapped dicts', () => {
    expect(parseUltralyticsNames(undefined)).toBeNull();
    expect(parseUltralyticsNames('{}')).toBeNull();
    expect(parseUltralyticsNames("{0: 'a', 2: 'b'}")).toBeNull();
  });
});

describe('formatDims', () => {
  it('formats known, symbolic and unknown dims', () => {
    expect(formatDims([1, 'n', null])).toBe('[1, n, ?]');
    expect(formatDims(null)).toBe('[unknown]');
  });
});
