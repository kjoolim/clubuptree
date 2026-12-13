import { render } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  Badge,
  Banner,
  BottomActionBar,
  Button,
  Card,
  Chip,
  EmptyState,
  LevelAvatar,
  ListRow,
  ProgressBar,
  SectionLabel,
  SegmentedControl,
  Skeleton,
  TabBar,
  Toggle,
} from '../index';
import { ThemeProvider } from '../theme';
import { colors, radius } from '../tokens';

function wrap(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider initialMode={mode}>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('UI 기본 컴포넌트', () => {
  it.each(['light', 'dark'] as const)('%s 테마에서 역할·라벨·선택 상태를 렌더한다', async (mode) => {
    const { getByRole, getByLabelText, getByText, queryByText } = await render(
      wrap(
        <View>
          <Button label="저장" />
          <Chip label="필터" selected />
          <Badge label="우리 클럽" variant="brand-soft" />
          <Badge label="공식 규칙과 다르게 적용" variant="warning-soft" />
          <Badge label="가입 신청 2" variant="accent-soft" />
          <SegmentedControl
            options={[
              { value: 'a', label: '자동' },
              { value: 'b', label: '수동' },
            ]}
            value="a"
            onChange={() => undefined}
          />
          <Toggle value accessibilityLabel="알림" onValueChange={() => undefined} />
          <ListRow title="일정" subtitle="토요일" value="참석" onPress={() => undefined} />
          <Card accessibilityLabel="카드">
            <Text>내용</Text>
          </Card>
          <EmptyState message="비어 있어요" actionLabel="만들기" onAction={() => undefined} />
          <Skeleton />
          <Banner message="안내" />
          <ProgressBar value={0.4} accessibilityLabel="진행률" />
          <LevelAvatar label="나" level={3} />
          <TabBar
            items={[
              { key: 'home', label: '홈', badgeCount: 2 },
              { key: 'club', label: '클럽' },
            ]}
            activeKey="home"
            onChange={() => undefined}
          />
          <BottomActionBar
            hint="안내 문구"
            actions={[{ label: '확인', onPress: () => undefined }]}
          />
        </View>,
        mode,
      ),
    );

    expect(getByRole('button', { name: '저장' })).toBeTruthy();
    expect(getByRole('button', { name: '필터' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(getByLabelText('우리 클럽')).toBeTruthy();
    expect(getByLabelText('가입 신청 2')).toBeTruthy();
    expect(getByRole('tab', { name: '자동' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(getByRole('switch', { name: '알림' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(getByRole('button', { name: /일정/ })).toBeTruthy();
    expect(getByLabelText('카드')).toBeTruthy();
    expect(getByRole('button', { name: '만들기' })).toBeTruthy();
    expect(getByLabelText('loading')).toBeTruthy();
    expect(getByLabelText('안내')).toBeTruthy();
    // Banner 아이콘은 목업의 info 아이콘(원 안의 i)이고 '*' 글자가 아니다
    expect(queryByText('*')).toBeNull();
    expect(getByText('i', { includeHiddenElements: true })).toBeTruthy();
    expect(getByLabelText('진행률')).toBeTruthy();
    expect(getByLabelText(/level 3/)).toBeTruthy();
    expect(getByRole('tab', { name: '홈' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(getByRole('button', { name: '확인' })).toBeTruthy();
  });

  it('danger-outline 버튼은 테두리와 위험 색 글자로 그린다 (목업 Record [이의제기])', async () => {
    const { getByRole, getByText } = await render(
      wrap(<Button label="이의제기" variant="danger-outline" />),
    );
    expect(getByRole('button', { name: '이의제기' })).toHaveStyle({ borderWidth: 1 });
    expect(getByText('이의제기')).toHaveStyle({ color: colors.light.danger });
  });

  it('리프레시 Card는 헤어라인·card 반경, emphasized는 float·lg (T-210)', async () => {
    const { getByLabelText } = await render(
      wrap(
        <View>
          <Card accessibilityLabel="일반 카드">
            <Text>a</Text>
          </Card>
          <Card emphasized accessibilityLabel="주인공 카드">
            <Text>b</Text>
          </Card>
        </View>,
      ),
    );
    expect(getByLabelText('일반 카드')).toHaveStyle({
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: colors.light.line,
    });
    expect(getByLabelText('주인공 카드')).toHaveStyle({
      borderRadius: radius.lg,
    });
  });

  it('SectionLabel은 12px 자간 라벨이다 (T-210)', async () => {
    const { getByRole, getByText } = await render(wrap(<SectionLabel>NEXT ROUND</SectionLabel>));
    expect(getByRole('header', { name: 'NEXT ROUND' })).toBeTruthy();
    expect(getByText('NEXT ROUND')).toHaveStyle({
      fontSize: 12,
      letterSpacing: 1.68,
      color: colors.light.inkMuted,
    });
  });

  it('inverse 버튼은 아이보리 면 + brand 글자 (리프레시 홈 참석)', async () => {
    const { getByRole, getByText } = await render(
      wrap(<Button label="참석" variant="inverse" />),
    );
    expect(getByRole('button', { name: '참석' })).toHaveStyle({
      backgroundColor: colors.light.bg,
    });
    expect(getByText('참석')).toHaveStyle({ color: colors.light.brandText });
  });

  it('ListRow 구분선은 lineSoft다', async () => {
    const { getByRole } = await render(
      wrap(<ListRow title="일정" subtitle="토요일" value="참석" onPress={() => undefined} />),
    );
    expect(getByRole('button', { name: /일정/ })).toHaveStyle({
      borderBottomColor: colors.light.lineSoft,
      minHeight: 52,
    });
  });
});
