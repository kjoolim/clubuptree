import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { BulkResultsScreen } from '../screens/BulkResultsScreen';

const EVENT = 'e1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';
const U1 = 'a0000000-0000-4000-8000-000000000001';

const mockGetEventDetail = jest.fn();
const mockListScores = jest.fn();
const mockSubmitBulk = jest.fn();
const mockSubmitScorecard = jest.fn();
const mockDownload = jest.fn();
const mockPick = jest.fn();
const mockParse = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({ id: EVENT }),
}));

jest.mock('../../events/rsvpApi', () => ({
  getEventDetail: (...a: unknown[]) => mockGetEventDetail(...a),
}));

jest.mock('../api', () => ({
  listEventGolfScores: (...a: unknown[]) => mockListScores(...a),
  submitBulkResults: (...a: unknown[]) => mockSubmitBulk(...a),
  submitBulkScorecard: (...a: unknown[]) => mockSubmitScorecard(...a),
}));

jest.mock('../bulkExcelFile', () => ({
  downloadBulkExcelTemplate: (...a: unknown[]) => mockDownload(...a),
  pickExcelFile: (...a: unknown[]) => mockPick(...a),
  parseBulkExcelFile: (...a: unknown[]) => mockParse(...a),
}));

async function renderScreen(role: 'member' | 'admin' = 'admin') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role, level: 1 }],
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <BulkResultsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CLU-181 일괄 등록', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    mockGetEventDetail.mockReset();
    mockListScores.mockReset();
    mockSubmitBulk.mockReset();
    mockSubmitScorecard.mockReset();
    mockDownload.mockReset();
    mockPick.mockReset();
    mockParse.mockReset();
    mockGetEventDetail.mockResolvedValue({
      event: {
        title: '3월 월례회',
        course_name: '스크린A',
        round_kind: 'screen',
      },
      going: [{ user_id: U1, name: '김민수' }],
    });
    mockListScores.mockResolvedValue([]);
  });

  it('운영진이 아니면 안내만 보인다', async () => {
    await act(async () => {
      await renderScreen('member');
    });
    expect(await screen.findByText('운영진만 일괄 입력할 수 있어요.')).toBeTruthy();
  });

  it('엑셀·사진·합계 탭이 있다', async () => {
    await act(async () => {
      await renderScreen('admin');
    });
    await waitFor(() => expect(screen.getByText('3월 월례회')).toBeTruthy());
    expect(screen.getByRole('tab', { name: '엑셀 파일' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '출력물 사진' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '합계 입력' })).toBeTruthy();
  });

  it('사진 탭에서 사진 올리기 버튼이 있다', async () => {
    await act(async () => {
      await renderScreen('admin');
    });
    await waitFor(() => expect(screen.getByText('3월 월례회')).toBeTruthy());
    fireEvent.press(screen.getByRole('tab', { name: '출력물 사진' }));
    expect(await screen.findByRole('button', { name: '사진 올리기' })).toBeTruthy();
  });

  it('합계 탭에서 미입력을 표시한다', async () => {
    await act(async () => {
      await renderScreen('admin');
    });
    await waitFor(() => expect(screen.getByText('3월 월례회')).toBeTruthy());
    fireEvent.press(screen.getByRole('tab', { name: '합계 입력' }));
    expect(await screen.findByText(/미입력 1명/)).toBeTruthy();
    expect(screen.getByLabelText(/김민수.*타수/)).toBeTruthy();
  });

  it('엑셀 미리보기 확인 행을 저장한다', async () => {
    mockPick.mockResolvedValue({ name: 'a.xlsx' });
    mockParse.mockResolvedValue({
      ok: true,
      holePars: Array(18).fill(4),
      rows: [
        {
          rowIndex: 3,
          name: '김민수',
          userId: U1,
          gross: 85,
          holeScores: null,
          outSum: null,
          inSum: null,
          status: 'ok',
        },
      ],
    });
    mockSubmitScorecard.mockResolvedValue({
      match_ids: ['m1111111-1111-4111-8111-111111111111'],
      created: 1,
      overwritten: 0,
    });

    await act(async () => {
      await renderScreen('admin');
    });
    await waitFor(() => expect(screen.getByText('3월 월례회')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: '파일 올리기' }));
    });
    expect(await screen.findByText('확인')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: '저장·확정' }));
    });
    await waitFor(() => expect(mockSubmitScorecard).toHaveBeenCalled());
    expect(mockSubmitScorecard.mock.calls[0]?.[1]).toMatchObject({
      overwrite: false,
      rows: [{ user_id: U1, gross: 85 }],
    });
  });
});
