import { render } from '@testing-library/react-native';

import { setLocale } from '../../lib/i18n';
import { ThemeProvider } from '../theme';
import { TopBar } from '../TopBar';

describe('TopBar', () => {
  it('클럽 전환·알림·프로필 자리 버튼이 접근성 라벨을 가진다', async () => {
    await setLocale('ko');
    const { getByRole } = await render(
      <ThemeProvider>
        <TopBar />
      </ThemeProvider>,
    );

    expect(getByRole('button', { name: '클럽 선택' })).toBeTruthy();
    expect(getByRole('button', { name: '알림함' })).toBeTruthy();
    expect(getByRole('button', { name: '내 프로필' })).toBeTruthy();
  });
});
