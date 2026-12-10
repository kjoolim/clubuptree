import { render, screen } from '@testing-library/react-native';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { ClubSettingsScreen } from '../screens/ClubSettingsScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const mockRow = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: mockRow(), error: null }) }) }),
    }),
  }),
}));

describe('SCR-424 ClubSettingsScreen', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '위시티 족구', sport: 'jokgu', role: 'owner', level: 1 }],
    });
  });

  it.each([
    ['private', '비공개'],
    ['public', '공개'],
  ])('클럽 공개 범위 %s는 생활어(%s)로 보인다', async (visibility, label) => {
    mockRow.mockReturnValue({
      join_mode: 'auto',
      invite_policy: 'admins_only',
      require_real_name: false,
      visibility,
      operation_mode: 'invite',
      readonly_share: 'none',
      auto_confirm_hours: 24,
      team_making_policy: 'admins',
    });
    await render(
      <ThemeProvider>
        <ClubSettingsScreen />
      </ThemeProvider>,
    );
    expect(await screen.findByText(label)).toBeTruthy();
    expect(screen.queryByText(visibility)).toBeNull();
  });
});
