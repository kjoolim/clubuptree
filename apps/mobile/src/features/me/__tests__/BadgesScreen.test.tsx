import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { BadgesScreen } from '../screens/BadgesScreen';

const mockBack = jest.fn();
const mockLoad = jest.fn();
const mockTitles = jest.fn();
const mockEquipped = jest.fn();
const mockSetFeatured = jest.fn();
const mockEquip = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({
    back: mockBack,
    canGoBack: () => true,
    replace: jest.fn(),
  }),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
  }),
}));

jest.mock('../badgesApi', () => ({
  loadBadgeCatalog: (...args: unknown[]) => mockLoad(...args),
  listTitles: () => mockTitles(),
  getEquippedTitleId: (...args: unknown[]) => mockEquipped(...args),
  setFeaturedBadges: (...args: unknown[]) => mockSetFeatured(...args),
  equipTitle: (...args: unknown[]) => mockEquip(...args),
}));

async function renderBadges() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <BadgesScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  return tree;
}

describe('BadgesScreen SCR-503', () => {
  beforeEach(async () => {
    await setLocale('ko');
    mockLoad.mockReset();
    mockTitles.mockReset();
    mockEquipped.mockReset();
    mockSetFeatured.mockReset();
    mockEquip.mockReset();
    useClubStore.setState({
      activeClubId: 'c1',
      clubs: [{ id: 'c1', name: '테스트', sport: 'jokgu', role: 'member', level: 12 }],
    });
    mockLoad.mockResolvedValue({
      featuredIds: [],
      items: [
        {
          id: 'a0510000-0000-4000-8000-000000000001',
          code: 'first_match',
          sport: null,
          name_key: 'badges.first_match.name',
          desc_key: 'badges.first_match.desc',
          icon: 'first_match',
          rule: { type: 'first_match' },
          earned: true,
          featured: false,
          earnedAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'a0510000-0000-4000-8000-000000000002',
          code: 'attend_10',
          sport: null,
          name_key: 'badges.attend_10.name',
          desc_key: 'badges.attend_10.desc',
          icon: 'attend_10',
          rule: { type: 'attend_count', count: 10 },
          earned: false,
          featured: false,
          earnedAt: null,
        },
      ],
    });
    mockTitles.mockResolvedValue([
      {
        id: 'b0510000-0000-4000-8000-000000000002',
        code: 'single_handicapper',
        name_key: 'honorTitle.single_handicapper.name',
        unlock: { level: 10 },
      },
    ]);
    mockEquipped.mockResolvedValue(null);
    mockSetFeatured.mockResolvedValue(undefined);
    mockEquip.mockResolvedValue(undefined);
  });

  it('받은 배지를 대표로 고르고 해금 칭호를 장착한다', async () => {
    const { getByRole, findByRole } = await renderBadges();

    const badge = await findByRole('button', {
      name: /첫 경기.*받음/,
    });
    fireEvent.press(badge);
    await waitFor(() =>
      expect(mockSetFeatured).toHaveBeenCalledWith('c1', [
        'a0510000-0000-4000-8000-000000000001',
      ]),
    );

    const title = getByRole('button', { name: /싱글 핸디캐퍼.*장착/ });
    fireEvent.press(title);
    await waitFor(() =>
      expect(mockEquip).toHaveBeenCalledWith(
        'c1',
        'b0510000-0000-4000-8000-000000000002',
      ),
    );
  });
});
