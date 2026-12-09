import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { AttendanceScreen } from '../screens/AttendanceScreen';

const mockGet = jest.fn();
const mockConfirm = jest.fn();
const mockIssue = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'e1111111-1111-4111-8111-111111111111' }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

jest.mock('../rsvpApi', () => ({
  getEventDetail: (...args: unknown[]) => mockGet(...args),
}));

jest.mock('../attendanceApi', () => ({
  confirmAttendance: (...args: unknown[]) => mockConfirm(...args),
  issueAttendanceQr: (...args: unknown[]) => mockIssue(...args),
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

describe('AttendanceScreen', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockConfirm.mockReset();
    mockIssue.mockReset();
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
      going: [
        { user_id: 'b2222222-2222-4222-8222-222222222222', name: '민수' },
        { user_id: 'c3333333-3333-4333-8333-333333333333', name: '지영' },
      ],
      going_count: 2,
      waitlist_count: 0,
    });
    mockConfirm.mockResolvedValue({ attended: 1, no_shows: 1 });
  });

  it('참석 응답자를 기본 체크한 뒤 확정한다', async () => {
    const screen = await render(wrap(<AttendanceScreen />));
    await waitFor(() => expect(screen.getByText('토요 정모')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.attendance.confirm'));
    });
    await waitFor(() =>
      expect(mockConfirm).toHaveBeenCalledWith('e1111111-1111-4111-8111-111111111111', [
        'b2222222-2222-4222-8222-222222222222',
        'c3333333-3333-4333-8333-333333333333',
      ]),
    );
  }, 15000);
});
