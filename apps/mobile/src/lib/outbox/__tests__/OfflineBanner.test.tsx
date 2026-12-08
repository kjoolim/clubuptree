import { render } from '@testing-library/react-native';

import { setLocale } from '../../i18n';
import { ThemeProvider } from '../../../ui/theme';
import { OfflineBanner } from '../OfflineBanner';

describe('OfflineBanner', () => {
  it('오프라인 안내를 보여 준다', async () => {
    await setLocale('ko');
    const { getByLabelText } = await render(
      <ThemeProvider>
        <OfflineBanner visible />
      </ThemeProvider>,
    );
    expect(getByLabelText(/오프라인/)).toBeTruthy();
  });

  it('실패 건수를 보여 준다', async () => {
    await setLocale('ko');
    const { getByLabelText } = await render(
      <ThemeProvider>
        <OfflineBanner visible={false} failedCount={2} />
      </ThemeProvider>,
    );
    expect(getByLabelText(/2개/)).toBeTruthy();
  });
});
