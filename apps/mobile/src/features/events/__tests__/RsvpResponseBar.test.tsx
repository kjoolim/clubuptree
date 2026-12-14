import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { RsvpResponseBar } from '../components/RsvpResponseBar';

const mockLoad = jest.fn(async (): Promise<{ hidden: boolean }> => ({ hidden: false }));
const mockSave = jest.fn(async (_prefs: { hidden: boolean }): Promise<void> => undefined);

jest.mock('../rsvpBarPrefs', () => ({
  loadRsvpBarPrefs: () => mockLoad(),
  saveRsvpBarPrefs: (prefs: { hidden: boolean }) => mockSave(prefs),
  DEFAULT_RSVP_BAR_PREFS: { hidden: false },
}));

async function renderBar(
  props: Partial<ComponentProps<typeof RsvpResponseBar>> & {
    onRespond?: (s: 'going' | 'not_going' | 'maybe') => void;
  } = {},
) {
  const onRespond = props.onRespond ?? jest.fn();
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <RsvpResponseBar
          mine={props.mine}
          status={props.status}
          busy={props.busy}
          disabled={props.disabled}
          onRespond={onRespond}
          forceExpandToken={props.forceExpandToken}
        />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('RsvpResponseBar 접이식 응답 바 (CLU-163, SCR-102)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockLoad.mockResolvedValue({ hidden: false });
  });

  it('미응답이면 참석·불참·미정 버튼을 펼친다', async () => {
    await renderBar({ mine: null });
    expect(await screen.findByRole('button', { name: '참석' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '불참' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '미정' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '응답 바 숨기기' })).toBeTruthy();
  });

  it('이미 참석 응답이면 칩으로 접힌다', async () => {
    await renderBar({
      mine: 'going',
      status: { text: '참석으로 응답했어요', tone: 'success', xpLabel: '+5 XP' },
    });
    expect(await screen.findByRole('button', { name: /내 응답 참석/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '미정' })).toBeNull();
  });

  it('숨김 설정이 켜져 있으면 바를 그리지 않는다', async () => {
    mockLoad.mockResolvedValue({ hidden: true });
    await renderBar({ mine: null });
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '참석' })).toBeNull();
  });

  it('forceExpandToken으로 숨김을 풀고 펼친다', async () => {
    mockLoad.mockResolvedValue({ hidden: true });
    const view = await renderBar({ mine: 'going', forceExpandToken: 0 });
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '참석' })).toBeNull();

    await view.rerender(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <RsvpResponseBar mine="going" onRespond={jest.fn()} forceExpandToken={1} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(await screen.findByRole('button', { name: '참석', selected: true })).toBeTruthy();
    expect(mockSave).toHaveBeenCalledWith({ hidden: false });
  });

  it('참석을 누르면 onRespond를 호출한다', async () => {
    const onRespond = jest.fn();
    await renderBar({ mine: null, onRespond });
    await fireEvent.press(await screen.findByRole('button', { name: '참석' }));
    expect(onRespond).toHaveBeenCalledWith('going');
  });
});
