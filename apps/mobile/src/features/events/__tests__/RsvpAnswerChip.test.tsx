import { fireEvent, render, screen } from '@testing-library/react-native';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import {
  hasRsvpAnswer,
  RsvpAnswerChip,
  shouldExpandRsvpAnswers,
} from '../components/RsvpAnswerChip';

describe('RsvpAnswerChip (CLU-172, SCR-101·102)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  it('내 응답 칩 a11y·문구가 상세 바와 같다', async () => {
    const onPress = jest.fn();
    await render(
      <ThemeProvider>
        <RsvpAnswerChip status="going" onPress={onPress} />
      </ThemeProvider>,
    );
    const chip = await screen.findByRole('button', { name: /내 응답 참석/ });
    expect(screen.getByText('내 응답: 참석 · 수정')).toBeTruthy();
    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalled();
  });

  it('onBrand 톤에서도 같은 칩 역할을 쓴다', async () => {
    await render(
      <ThemeProvider>
        <RsvpAnswerChip status="not_going" tone="onBrand" onPress={jest.fn()} />
      </ThemeProvider>,
    );
    expect(await screen.findByRole('button', { name: /내 응답 불참/ })).toBeTruthy();
    expect(screen.getByText('내 응답: 불참 · 수정')).toBeTruthy();
  });
});

describe('shouldExpandRsvpAnswers / hasRsvpAnswer', () => {
  it('미응답·대기·마감·취소는 펼치고, 일반 응답은 접는다', () => {
    expect(shouldExpandRsvpAnswers({ mine: null })).toBe(true);
    expect(shouldExpandRsvpAnswers({ mine: 'waitlist' })).toBe(true);
    expect(shouldExpandRsvpAnswers({ mine: 'going', closed: true })).toBe(true);
    expect(shouldExpandRsvpAnswers({ mine: 'going', cancelled: true })).toBe(true);
    expect(shouldExpandRsvpAnswers({ mine: 'going' })).toBe(false);
    expect(shouldExpandRsvpAnswers({ mine: 'maybe' })).toBe(false);
  });

  it('응답 여부를 판별한다', () => {
    expect(hasRsvpAnswer(null)).toBe(false);
    expect(hasRsvpAnswer('going')).toBe(true);
    expect(hasRsvpAnswer('waitlist')).toBe(true);
  });
});
