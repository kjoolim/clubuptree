import {
  cellDisplayStrokes,
  cellLabel,
  markTone,
  scorecardBlockTitle,
  summaryLine,
} from '../scorecardView';

describe('SCR-204 scorecardView (T-213)', () => {
  it('마크 톤을 분류한다', () => {
    expect(markTone('eagle_or_better')).toBe('eagle');
    expect(markTone('birdie')).toBe('birdie');
    expect(markTone('bogey')).toBe('bogey');
    expect(markTone('double_or_worse')).toBe('double');
    expect(markTone('par')).toBe('none');
    expect(markTone(null)).toBe('none');
  });

  it('셀 a11y는 기호+타수, 표시는 숫자만', () => {
    expect(cellLabel(3, 'birdie')).toBe('○3');
    expect(cellLabel(5, 'bogey')).toBe('□5');
    expect(cellLabel(4, 'par')).toBe('4');
    expect(cellDisplayStrokes(7)).toBe('7');
  });

  it('블록 제목은 코스명이 있으면 레이크 OUT, 없으면 기존 전반 (OUT)을 유지한다', () => {
    expect(scorecardBlockTitle('OUT', '레이크', '전반 (OUT)')).toBe('레이크 OUT');
    expect(scorecardBlockTitle('IN', '마운틴', '후반 (IN)')).toBe('마운틴 IN');
    expect(scorecardBlockTitle('OUT', null, '전반 (OUT)')).toBe('전반 (OUT)');
  });

  it('요약에 더블+를 포함한다', () => {
    const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const scores = [3, 4, 3, 5, 4, 4, 3, 4, 7]; // birdie on 1, double on 9 (par 5)
    expect(summaryLine(scores, pars)).toEqual({
      birdies: 1,
      pars: 7,
      bogeys: 0,
      doubles: 1,
    });
  });
});
