import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { EventDetailScreen } from '../screens/EventDetailScreen';

const mockGet = jest.fn();
const mockRsvp = jest.fn();
const mockCanMake = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useLocalSearchParams: () => ({ id: 'e1111111-1111-4111-8111-111111111111' }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('../rsvpApi', () => ({
  getEventDetail: (...args: unknown[]) => mockGet(...args),
  rsvpEvent: (...args: unknown[]) => mockRsvp(...args),
}));

jest.mock('../../teams/api', () => ({
  canMakeTeams: (...args: unknown[]) => mockCanMake(...args),
}));

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    channel: () => ({ on: () => ({ subscribe: () => ({}) }), }),
    removeChannel: jest.fn(),
  }),
}));

function wrap(ui: React.ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('TC-APP-EV-01 EventDetailScreen', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockRsvp.mockReset();
    mockPush.mockReset();
    mockCanMake.mockResolvedValue(false);
    useClubStore.setState({
      activeClubId: 'c1111111-1111-4111-8111-111111111111',
      clubs: [{ id: 'c1111111-1111-4111-8111-111111111111', name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
    });
    mockGet.mockResolvedValue({
      event: {
        id: 'e1111111-1111-4111-8111-111111111111',
        club_id: 'c1111111-1111-4111-8111-111111111111',
        title: '토요 정모',
        starts_at: '2026-12-12T01:00:00.000Z',
        capacity: 16,
        kind: 'regular',
      },
      my_rsvp: null,
      going: [],
      going_count: 0,
      waitlist_count: 0,
    });
  });

  it('참석 탭 실패 시 오류 문구를 보여 준다', async () => {
    mockRsvp.mockRejectedValue(new Error('fail'));
    const screen = await render(wrap(<EventDetailScreen />));
    await waitFor(() => expect(screen.getByText('토요 정모')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.detail.going'));
    });
    await waitFor(() => expect(screen.getByText('events.detail.error')).toBeTruthy());
  }, 15000);

  it('골프 일정은 조편성 버튼 하나만 보이고, 권한이 있으면 조편성 하기로 간다 (T-043a)', async () => {
    mockCanMake.mockResolvedValue(true);
    const screen = await render(wrap(<EventDetailScreen />));
    const button = await screen.findByRole('button', { name: 'events.detail.groupsMake' });
    expect(screen.queryByRole('button', { name: 'events.detail.teams' })).toBeNull();
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith('/event/e1111111-1111-4111-8111-111111111111/groups');
  });

  it('골프 회원은 내 조 보기, 족구 클럽은 편짜기 버튼을 본다', async () => {
    const screen = await render(wrap(<EventDetailScreen />));
    await screen.findByRole('button', { name: 'events.detail.groupsMine' });
    await screen.unmount();

    useClubStore.setState({
      clubs: [{ id: 'c1111111-1111-4111-8111-111111111111', name: '족구', sport: 'jokgu', role: 'member', level: 1 }],
    });
    const jokgu = await render(wrap(<EventDetailScreen />));
    const teams = await jokgu.findByRole('button', { name: 'events.detail.teams' });
    expect(jokgu.queryByRole('button', { name: /events.detail.groups/ })).toBeNull();
    await fireEvent.press(teams);
    expect(mockPush).toHaveBeenCalledWith('/event/e1111111-1111-4111-8111-111111111111/teams');
  });
});
