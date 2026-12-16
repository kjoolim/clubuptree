import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { CourseSetupScreen } from '../screens/CourseSetupScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const COURSE = '3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb';
const VENUE = 'v1111111-1111-4111-8111-111111111111';

const mockMeta = jest.fn();
const mockDetail = jest.fn();
const mockUpsert = jest.fn();
const mockSearch = jest.fn();

jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ courseId: COURSE, clubId: CLUB }),
}));

jest.mock('../api', () => ({
  getGolfCourseMeta: (...a: unknown[]) => mockMeta(...a),
  getCourseHolesDetail: (...a: unknown[]) => mockDetail(...a),
  upsertClubCourseOverride: (...a: unknown[]) => mockUpsert(...a),
  searchGolfVenues: (...a: unknown[]) => mockSearch(...a),
}));

jest.mock('../../matches/api', () => ({
  getGolfRound: jest.fn(),
}));

jest.mock('../components/GolfVenueSheet', () => ({
  GolfVenueSheet: () => null,
}));

async function renderScreen(role: 'owner' | 'member' = 'owner') {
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
        <CourseSetupScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CLU-203 CourseSetupScreen', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockMeta.mockResolvedValue({
      id: COURSE,
      name: '레이크',
      holes: 9,
      par: 36,
      holePars: null,
      venueId: VENUE,
      venueName: '솔빛레이크CC',
      venueKind: 'field',
    });
    mockDetail.mockResolvedValue({
      course_id: COURSE,
      holes: 9,
      par: 36,
      hole_pars: null,
      hole_handicaps: null,
      source: 'master_unverified',
      verified: false,
    });
    mockUpsert.mockResolvedValue('o1111111-1111-4111-8111-111111111111');
    mockSearch.mockResolvedValue([]);
  });

  it('운영진이 아니면 안내만 보인다', async () => {
    await renderScreen('member');
    expect(
      await screen.findByText('코스 홀 정보는 운영진만 넣을 수 있어요'),
    ).toBeTruthy();
  });

  it('홀 파 칩과 출처 배지를 보이고 저장한다', async () => {
    await renderScreen('owner');
    expect(await screen.findByRole('header', { name: '솔빛레이크CC' })).toBeTruthy();
    expect(screen.getByText('확인 전')).toBeTruthy();
    expect(screen.getByRole('button', { name: '1홀 파 3' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1홀 파 6' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '1홀 파 3' }));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          clubId: CLUB,
          courseId: COURSE,
          holePars: [3, 4, 4, 4, 4, 4, 4, 4, 4],
          par: 35,
        }),
      );
    });
    expect(await screen.findByText('저장했어요')).toBeTruthy();
  });
});
