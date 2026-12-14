import {
  bumpHoleStroke,
  canSaveHoleScores,
  formatVsPar,
  halfForIndex,
  indexesForHalf,
  initHoleScores,
  sumHoleScores,
} from '../holeByHoleView';

describe('CLU-180 holeByHoleView', () => {
  it('전반·후반 인덱스를 나눈다', () => {
    expect(halfForIndex(0)).toBe('OUT');
    expect(halfForIndex(8)).toBe('OUT');
    expect(halfForIndex(9)).toBe('IN');
    expect(indexesForHalf(18, 'OUT')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(indexesForHalf(18, 'IN')).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(indexesForHalf(9, 'IN')).toEqual([]);
  });

  it('기존 홀별이 있으면 그대로, 없으면 파(또는 4)로 채운다', () => {
    const pars = [4, 3, 5, 4, 4, 4, 3, 4, 5];
    expect(initHoleScores(9, [5, 4, 3, 4, 4, 4, 3, 4, 5], pars)).toEqual([
      5, 4, 3, 4, 4, 4, 3, 4, 5,
    ]);
    expect(initHoleScores(9, null, pars)).toEqual(pars);
    expect(initHoleScores(9, null, null)).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4]);
  });

  it('타수 증감은 1~15로 막는다', () => {
    expect(bumpHoleStroke(1, -1)).toBe(1);
    expect(bumpHoleStroke(15, 1)).toBe(15);
    expect(bumpHoleStroke(4, 1)).toBe(5);
  });

  it('합계만 기록에 홀별을 넣을 때 합이 같아야 저장한다', () => {
    const nine = [4, 4, 4, 4, 4, 4, 4, 4, 4];
    expect(canSaveHoleScores(nine, 9, 36)).toBe(true);
    expect(canSaveHoleScores(nine, 9, 40)).toBe(false);
    expect(canSaveHoleScores(nine, 9, null)).toBe(true);
    expect(sumHoleScores(nine)).toBe(36);
  });

  it('누적 오버파 표시 문자열을 만든다', () => {
    expect(formatVsPar(0)).toBe('E');
    expect(formatVsPar(3)).toBe('+3');
    expect(formatVsPar(-2)).toBe('-2');
    expect(formatVsPar(null)).toBeNull();
  });
});
