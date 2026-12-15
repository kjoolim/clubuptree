import { render, screen } from '@testing-library/react-native';

import { setLocale } from '../../lib/i18n';
import { MenuRow, MenuSection } from '../MenuList';
import { ThemeProvider } from '../theme';
import { colors } from '../tokens';

function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * linearize(r / 255) + 0.7152 * linearize(g / 255) + 0.0722 * linearize(b / 255);
}

function contrastRatio(fg: string, bg: string): number {
  const L1 = relativeLuminance(fg);
  const L2 = relativeLuminance(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('MenuRow chevron 대비 (CLU-201)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  it('라이트 테마 inkMuted(on surface)는 textSecondary 수준으로 4.5:1 이상이다', () => {
    expect(contrastRatio(colors.light.inkMuted, colors.light.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('줄 행은 버튼으로 찾을 수 있고 희미한 › 문자를 쓰지 않는다', async () => {
    await render(
      <ThemeProvider>
        <MenuSection title="나">
          <MenuRow title="이 클럽에서 쓰는 이름" value="김민수" onPress={() => undefined} last />
        </MenuSection>
      </ThemeProvider>,
    );
    expect(screen.getByRole('button', { name: '이 클럽에서 쓰는 이름, 김민수' })).toBeTruthy();
    expect(screen.queryByText('›')).toBeNull();
  });
});
