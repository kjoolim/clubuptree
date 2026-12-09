import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { EventDetailScreen } from '../screens/EventDetailScreen';

const mockGet = jest.fn();
const mockRsvp = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'e1111111-1111-4111-8111-111111111111' }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('../rsvpApi', () => ({
  getEventDetail: (...args: unknown[]) => mockGet(...args),
  rsvpEvent: (...args: unknown[]) => mockRsvp(...args),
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
});
