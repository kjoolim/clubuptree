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
const mockPickImages = jest.fn();
const mockPrepareOcr = jest.fn();
const mockRecognizeOcr = jest.fn();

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

jest.mock('../../../lib/platform', () => {
  const actual = jest.requireActual('../../../lib/platform') as Record<string, unknown>;
  return {
    ...actual,
    imagePicker: { pickImages: (...a: unknown[]) => mockPickImages(...a) },
  };
});

jest.mock('../ocrQualityPrefs', () => ({
  loadOcrQualityOption: async () => 'standard',
  saveOcrQualityOption: jest.fn(async () => {}),
}));

jest.mock('../scorecardOcrApi', () => {
  const actual = jest.requireActual('../scorecardOcrApi') as Record<string, unknown>;
  return {
    ...actual,
    prepareOcrImage: (...a: unknown[]) => mockPrepareOcr(...a),
    recognizeScorecardPhotos: (...a: unknown[]) => mockRecognizeOcr(...a),
  };
});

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
    mockPickImages.mockReset();
    mockPrepareOcr.mockReset();
    mockRecognizeOcr.mockReset();
    mockGetEventDetail.mockResolvedValue({
      event: {
        title: '3월 월례회',
        course_name: '스크린A',
        round_kind: 'screen',
      },
      going: [{ user_id: U1, name: '김민수' }],
    });
    mockListScores.mockResolvedValue([]);
    mockPrepareOcr.mockResolvedValue({
      mime: 'image/jpeg',
      data_base64: 'AAAA',
      sha256: 'a'.repeat(64),
      quality: 'standard',
    });
    mockRecognizeOcr.mockResolvedValue({
      rows: [
        {
          name: '김민수',
          holes: Array(18).fill(5),
          total: 90,
          confidence: { name: 0.95, total: 0.9 },
        },
      ],
      remaining: 19,
    });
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

  it('사진 선택 후 화질 세그먼트를 getByRole로 고를 수 있다', async () => {
    const photo = {
      arrayBuffer: async () => new ArrayBuffer(8),
      size: 8,
      type: 'image/jpeg',
    };
    mockPickImages.mockResolvedValue([
      {
        clientId: 'p1',
        mime: 'image/jpeg',
        source: photo,
        name: 'card.jpg',
      },
    ]);

    await act(async () => {
      await renderScreen('admin');
    });
    await waitFor(() => expect(screen.getByText('3월 월례회')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: '출력물 사진' }));
    });

    await act(async () => {
      fireEvent.press(await screen.findByRole('button', { name: '사진 올리기' }));
    });

    await waitFor(() => expect(mockPickImages).toHaveBeenCalled());
    expect(await screen.findByRole('tablist', { name: '인식 화질' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '표준(권장)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '고화질' })).toBeTruthy();
    expect(screen.getByText(/글씨가 작거나 흐리면 고화질/)).toBeTruthy();
    await waitFor(() => expect(mockPrepareOcr).toHaveBeenCalledWith(photo, 'standard'));

    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: '고화질' }));
    });
    await waitFor(() => expect(mockPrepareOcr).toHaveBeenCalledWith(photo, 'high'));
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
