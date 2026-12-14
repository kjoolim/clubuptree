import { fireEvent, render } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { AppUpdateBanner } from '../AppUpdateBanner';

const mockUseAppUpdate = jest.fn();
const mockUsePathname = jest.fn();

jest.mock('../../../lib/pwa/useAppUpdate', () => ({
  useAppUpdate: (opts: { enabled?: boolean }) => mockUseAppUpdate(opts),
}));

jest.mock('expo-router', () => ({
  usePathname: () => mockUsePathname(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

async function renderBanner() {
  return render(
    <ThemeProvider>
      <AppUpdateBanner />
    </ThemeProvider>,
  );
}

describe('AppUpdateBanner (TC-WEB-04)', () => {
  beforeEach(() => {
    mockUseAppUpdate.mockReset();
    mockUsePathname.mockReset();
    mockUsePathname.mockReturnValue('/home');
    mockUseAppUpdate.mockReturnValue({ updateAvailable: false, applyUpdate: jest.fn() });
  });

  it('업데이트가 없으면 아무것도 보이지 않는다', async () => {
    const { queryByRole } = await renderBanner();
    expect(queryByRole('button', { name: 'pwa.update.refreshLabel' })).toBeNull();
  });

  it('새 버전이 있으면 안내와 새로고침 버튼을 보여 준다', async () => {
    const applyUpdate = jest.fn();
    mockUseAppUpdate.mockReturnValue({ updateAvailable: true, applyUpdate });
    const { getByRole, getByLabelText } = await renderBanner();
    expect(getByLabelText('pwa.update.message')).toBeTruthy();
    fireEvent.press(getByRole('button', { name: 'pwa.update.refreshLabel' }));
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it('경기 입력 경로에서는 enabled=false로 훅을 호출한다', async () => {
    mockUsePathname.mockReturnValue('/match/new/jokgu');
    await renderBanner();
    expect(mockUseAppUpdate).toHaveBeenCalledWith({ enabled: false });
  });

  it('일반 경로에서는 enabled=true다', async () => {
    mockUsePathname.mockReturnValue('/record');
    await renderBanner();
    expect(mockUseAppUpdate).toHaveBeenCalledWith({ enabled: true });
  });
});
