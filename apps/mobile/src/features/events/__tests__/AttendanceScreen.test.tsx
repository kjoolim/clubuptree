import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { AttendanceScreen } from '../screens/AttendanceScreen';

const mockGet = jest.fn();
const mockConfirm = jest.fn();
const mockIssue = jest.fn();
const mockCandidates = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'e1111111-1111-4111-8111-111111111111' }),
}));

jest.mock('../../../lib/env', () => ({
  getSiteUrl: () => 'https://app.test',
  getWebSiteUrl: () => null,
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
  listAttendanceCandidates: (...args: unknown[]) => mockCandidates(...args),
}));

jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: ({ value }: { value: string }) =>
      React.createElement(RNView, {
        accessibilityLabel: `qr:${value}`,
        testID: 'attendance-qr',
      }),
  };
});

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
    mockCandidates.mockReset();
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
      going: [{ user_id: 'b2222222-2222-4222-8222-222222222222', name: '민수' }],
      going_count: 1,
      waitlist_count: 0,
    });
    mockCandidates.mockResolvedValue([
      {
        user_id: 'b2222222-2222-4222-8222-222222222222',
        name: '민수',
        is_placeholder: false,
        rsvp_going: true,
        already_attended: false,
      },
      {
        user_id: 'd4444444-4444-4444-8444-444444444444',
        name: '권명부',
        is_placeholder: true,
        rsvp_going: false,
        already_attended: false,
      },
    ]);
    mockConfirm.mockResolvedValue({ attended: 1, no_shows: 1 });
    mockIssue.mockResolvedValue({
      token: 'e1111111-1111-4111-8111-111111111111.1734000000.abcdef',
      expires_at: '2026-12-12T01:00:30.000Z',
    });
  });

  it('참석 응답자는 기본 체크하고 명부 회원도 보여 준다 (FR-A21)', async () => {
    await render(wrap(<AttendanceScreen />));
    await waitFor(() => expect(screen.getByText('토요 정모')).toBeTruthy());
    expect(screen.getByText('민수')).toBeTruthy();
    expect(screen.getByText('권명부')).toBeTruthy();
    expect(screen.getByText('roster.badgeNotJoined')).toBeTruthy();
    expect(screen.getByLabelText('권명부, roster.badgeNotJoined')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.attendance.confirm'));
    });
    await waitFor(() =>
      expect(mockConfirm).toHaveBeenCalledWith('e1111111-1111-4111-8111-111111111111', [
        'b2222222-2222-4222-8222-222222222222',
      ]),
    );
  }, 15000);

  it('명부 회원을 켜서 출석 확정할 수 있다', async () => {
    await render(wrap(<AttendanceScreen />));
    await waitFor(() => expect(screen.getByText('권명부')).toBeTruthy());
    await act(async () => {
      fireEvent(
        screen.getByLabelText('events.attendance.toggle:{"name":"권명부"}'),
        'valueChange',
        true,
      );
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.attendance.confirm'));
    });
    await waitFor(() =>
      expect(mockConfirm).toHaveBeenCalledWith(
        'e1111111-1111-4111-8111-111111111111',
        expect.arrayContaining([
          'b2222222-2222-4222-8222-222222222222',
          'd4444444-4444-4444-8444-444444444444',
        ]),
      ),
    );
  }, 15000);

  it('QR 표시 세그먼트에서 토큰을 QR 이미지로 보여 준다 (T-022a)', async () => {
    await render(wrap(<AttendanceScreen />));
    await waitFor(() => expect(screen.getByText('토요 정모')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: 'events.attendance.qr' }));
    });
    await waitFor(() =>
      expect(mockIssue).toHaveBeenCalledWith('e1111111-1111-4111-8111-111111111111'),
    );
    expect(screen.getByLabelText('events.attendance.qrCode')).toBeTruthy();
    expect(
      screen.getByLabelText(
        'qr:https://app.test/a/e1111111-1111-4111-8111-111111111111.1734000000.abcdef',
      ),
    ).toBeTruthy();
  }, 15000);
});
