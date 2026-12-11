import { describe, it, expect } from 'vitest';
import { checkOutputShape } from '../src/inference/shape';

describe('checkOutputShape', () => {
  it('accepts e2e [1, N, 6]', () => {
    expect(checkOutputShape('e2e', [1, 300, 6], 9).ok).toBe(true);
  });
  it('accepts raw-nms [1, 4 + nc, anchors]', () => {
    expect(checkOutputShape('raw-nms', [1, 13, 8400], 9).ok).toBe(true);
    expect(checkOutputShape('raw-nms', [1, 13, 2100], 9).ok).toBe(true); // 320 px input
  });
  it('rejects a raw output declared as e2e and vice versa', () => {
    expect(checkOutputShape('e2e', [1, 13, 8400], 9).ok).toBe(false);
    expect(checkOutputShape('raw-nms', [1, 300, 6], 9).ok).toBe(false);
  });
  it('rejects wrong class count, rank or batch', () => {
    expect(checkOutputShape('raw-nms', [1, 84, 8400], 9).ok).toBe(false);
    expect(checkOutputShape('e2e', [300, 6], 9).ok).toBe(false);
    expect(checkOutputShape('e2e', [2, 300, 6], 9).ok).toBe(false);
  });
});
