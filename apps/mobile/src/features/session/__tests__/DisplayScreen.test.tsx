import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { DisplayScreen } from '../screens/DisplayScreen';

const mockFetch = jest.fn();
const mockCheckIn = jest.fn();
const mockCourtStart = jest.fn();
const mockCourtFinish = jest.fn();

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'a0000000-0000-4000-8000-000000000001' } }),
}));

jest.mock('../../../lib/env', () => ({
  getSiteUrl: () => 'https://app.example',
}));

jest.mock('../displayApi', () => ({
  fetchDisplaySnapshot: (...a: unknown[]) => mockFetch(...a),
}));

jest.mock('../api', () => ({
  checkIn: (...a: unknown[]) => mockCheckIn(...a),
  courtStart: (...a: unknown[]) => mockCourtStart(...a),
  courtFinish: (...a: unknown[]) => mockCourtFinish(...a),
}));

jest.mock('react-native-qrcode-svg', () => {
  const { View } = require('react-native');
  return function MockQr() {
    return <View testID="qr-mock" />;
  };
});

function wrap(ui: ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 1280, height: 720 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

const snap = {
  session_id: 's0000000-0000-4000-8000-000000000001',
  club_name: '위시티 배드민턴',
  event_title: '목요 정기 운동',
  format_label: '25점 1게임',
  checked_in: 22,
  resting: 0,
  kiosk_enabled: true,
  overtime_min: 25,
  check_in_path: '/session/s0000000-0000-4000-8000-000000000001',
  courts: [
    {
      no: 3,
      label: '3번',
      blocked: false,
      game: {
        id: 'g0000000-0000-4000-8000-000000000003',
        status: 'called' as const,
        team1: ['강태호', '서하늘'],
        team2: ['신동욱', '문가영'],
        team1_ids: [],
        team2_ids: [],
        scores: [],
        called_at: '2026-12-13T11:40:00.000Z',
        started_at: null,
      },
    },
  ],
  next: [{ rank: 1, game_id: 'g0000000-0000-4000-8000-000000000010', label: 'A vs B' }],
  solo_waiting: 2,
  check_in_list: [{ user_id: 'b0000000-0000-4000-8000-000000000002', name: '홍길동' }],
};

describe('DisplayScreen SCR-613', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    // React 19 + RNTL: worker 오염 시 act 환경이 꺼져 waitFor가 실패한다
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(snap);
    mockCheckIn.mockReset();
    mockCheckIn.mockResolvedValue(undefined);
    mockCourtStart.mockReset();
    mockCourtFinish.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('코트·다음 순서·QR·호출 중 라벨을 보여 준다', async () => {
    // jest-expo RNTL: await render — screen 전역은 경쟁으로 flake 남
    const view = await render(wrap(<DisplayScreen token="display-token-xyz" />));
    await waitFor(() => {
      expect(view.getByLabelText(/큰 화면/)).toBeTruthy();
    });
    expect(view.getByText(/다음 순서/)).toBeTruthy();
    expect(view.getByLabelText('체크인 QR')).toBeTruthy();
    expect(view.getByLabelText('3번 코트 시작')).toBeTruthy();
  });

  it('키오스크에서 이름을 누르면 체크인한다', async () => {
    const view = await render(wrap(<DisplayScreen token="display-token-xyz" />));
    await waitFor(() => view.getByRole('button', { name: '홍길동 체크인' }));
    await act(async () => {
      fireEvent.press(view.getByRole('button', { name: '홍길동 체크인' }));
    });
    await waitFor(() =>
      expect(mockCheckIn).toHaveBeenCalledWith(
        's0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-000000000002',
      ),
    );
  });

  it('닫힌 토큰은 안내만 보여 준다', async () => {
    const err = new Error('gone');
    err.name = 'GONE';
    mockFetch.mockRejectedValue(err);
    const view = await render(wrap(<DisplayScreen token="old" />));
    await waitFor(() => {
      expect(view.getByLabelText('이 게임판 화면은 끝났어요')).toBeTruthy();
    });
  });
});
