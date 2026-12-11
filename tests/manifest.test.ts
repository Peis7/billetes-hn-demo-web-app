import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseManifest, classValue, diffClasses } from '../src/models/manifest';

const good = () => ({
  default: 'a',
  models: { a: { file: 'a.onnx', version: 'v1', type: 'e2e', inputSize: 640, classes: ['L1', 'L100'] } },
});

describe('parseManifest', () => {
  it('accepts the shipped public/models/manifest.json', () => {
    const json = JSON.parse(readFileSync('public/models/manifest.json', 'utf8'));
    const m = parseManifest(json);
    expect(m.default).toBe('yolo26n');
    expect(m.models['yolo26n']!.type).toBe('e2e');
    expect(m.models['yolo11n']!.type).toBe('raw-nms');
  });
  it('accepts a minimal valid manifest', () => {
    expect(parseManifest(good()).models['a']!.classes).toEqual(['L1', 'L100']);
  });
  it('rejects a default that is not listed', () => {
    expect(() => parseManifest({ ...good(), default: 'zz' })).toThrow(/default/);
  });
  it('rejects bad type, inputSize and classes', () => {
    const bad = (patch: object) => {
      const g = good();
      Object.assign(g.models.a, patch);
      return () => parseManifest(g);
    };
    expect(bad({ type: 'yolo' })).toThrow(/type/);
    expect(bad({ inputSize: 600 })).toThrow(/inputSize/);
    expect(bad({ classes: [] })).toThrow(/classes/);
    expect(bad({ classes: ['100'] })).toThrow(/class name/);
  });
});

describe('classValue', () => {
  it('parses L<value>', () => {
    expect(classValue('L1')).toBe(1);
    expect(classValue('L500')).toBe(500);
  });
  it('rejects other names', () => {
    expect(() => classValue('100')).toThrow();
    expect(() => classValue('L')).toThrow();
  });
});

describe('diffClasses', () => {
  it('null when equal, message when different', () => {
    expect(diffClasses(['L1', 'L2'], ['L1', 'L2'])).toBeNull();
    expect(diffClasses(['L1', 'L2'], ['L2', 'L1'])).toMatch(/!=/);
    expect(diffClasses(['L1'], ['L1', 'L2'])).toMatch(/!=/);
  });
});
