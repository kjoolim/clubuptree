/** 값을 [min, max] 구간으로 자른다. 샘플 순수 함수 (T-003). */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) {
    throw new Error('min은 max보다 작거나 같아야 해요');
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
