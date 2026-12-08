import { describe, expect, it } from 'vitest';

import { clamp } from './clamp.js';

describe('clamp', () => {
  it('구간 안 값은 그대로 둔다', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('하한보다 작으면 하한으로 자른다', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
  });

  it('상한보다 크면 상한으로 자른다', () => {
    expect(clamp(99, 0, 10)).toBe(10);
  });

  it('min > max이면 오류를 던진다', () => {
    expect(() => clamp(1, 5, 2)).toThrow(/min/);
  });
});
