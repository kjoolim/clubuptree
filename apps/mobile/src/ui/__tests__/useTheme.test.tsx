import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ThemeProvider, useTheme } from '../theme';

function Probe() {
  const theme = useTheme();
  return (
    <>
      <Text accessibilityRole="text" accessibilityLabel={`테마 ${theme.scheme}`}>
        {theme.scheme}
      </Text>
      <Text accessibilityRole="text" accessibilityLabel="브랜드 색">
        {theme.colors.brand}
      </Text>
    </>
  );
}

describe('useTheme', () => {
  it('라이트 모드에서 라이트 브랜드 색을 제공한다', async () => {
    const { getByLabelText } = await render(
      <ThemeProvider initialMode="light">
        <Probe />
      </ThemeProvider>,
    );

    expect(getByLabelText('테마 light')).toBeTruthy();
    expect(getByLabelText('브랜드 색')).toHaveTextContent('#1e7a4c');
  });

  it('다크 모드에서 다크 브랜드 색을 제공한다', async () => {
    const { getByLabelText } = await render(
      <ThemeProvider initialMode="dark">
        <Probe />
      </ThemeProvider>,
    );

    expect(getByLabelText('테마 dark')).toBeTruthy();
    expect(getByLabelText('브랜드 색')).toHaveTextContent('#4cc38a');
  });
});
