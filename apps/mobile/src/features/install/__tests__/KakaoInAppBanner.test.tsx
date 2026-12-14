import { act, fireEvent, render } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { KakaoInAppBanner } from '../KakaoInAppBanner';

const mockGetBrowserContext = jest.fn();
const mockOpenInExternalBrowser = jest.fn();

jest.mock('../../../lib/platform/browserEnv', () => ({
  getBrowserContext: () => mockGetBrowserContext(),
  openInExternalBrowser: () => mockOpenInExternalBrowser(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function renderBanner() {
  return render(
    <ThemeProvider>
      <KakaoInAppBanner />
    </ThemeProvider>,
  );
}

describe('SCR-509 KakaoInAppBanner', () => {
  beforeEach(() => {
    mockGetBrowserContext.mockReset();
    mockOpenInExternalBrowser.mockReset();
  });

  it('카카오톡 인앱이 아니면 아무것도 보이지 않는다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: true, standalone: false });
    const { queryByRole } = await renderBanner();
    expect(queryByRole('button', { name: 'install.kakao.open' })).toBeNull();
  });

  it('보여 주기만 하고 외부 브라우저로 자동 이동하지 않는다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: true, ios: true, standalone: false });
    const { getByRole } = await renderBanner();
    expect(getByRole('button', { name: 'install.kakao.open' })).toBeTruthy();
    expect(mockOpenInExternalBrowser).not.toHaveBeenCalled();
  });

  it('[외부 브라우저로 열기]를 누를 때만 한 번 연다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: true, ios: false, standalone: false });
    const { getByRole } = await renderBanner();
    fireEvent.press(getByRole('button', { name: 'install.kakao.open' }));
    expect(mockOpenInExternalBrowser).toHaveBeenCalledTimes(1);
  });

  it('주소 복사와 여는 방법을 보여 준다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: true, ios: true, standalone: false });
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'window', {
      value: { location: { href: 'https://app.test/home' } },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { writeText } },
      configurable: true,
    });
    const { getByRole, getByText } = await renderBanner();
    expect(getByText('install.kakao.howTo')).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByRole('button', { name: 'install.kakao.copyUrl' }));
    });
    expect(writeText).toHaveBeenCalledWith('https://app.test/home');
  });

  it('[닫기]를 누르면 안내가 사라진다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: true, ios: false, standalone: false });
    const { getByRole, queryByRole } = await renderBanner();
    await act(async () => {
      fireEvent.press(getByRole('button', { name: 'install.kakao.dismissLabel' }));
    });
    expect(queryByRole('button', { name: 'install.kakao.open' })).toBeNull();
    expect(mockOpenInExternalBrowser).not.toHaveBeenCalled();
  });
});
