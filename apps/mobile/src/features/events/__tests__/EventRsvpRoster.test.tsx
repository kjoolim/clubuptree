import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { EventRsvpRoster } from '../components/EventRsvpRoster';

describe('EventRsvpRoster (CLU-162)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  it('회원 행에 세그먼트·운영자 입력·앱 미가입 배지를 보여 준다', async () => {
    const onChange = jest.fn();
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <EventRsvpRoster
            members={[
              {
                user_id: 'b2222222-2222-4222-8222-222222222222',
                name: '김민수',
                is_placeholder: false,
                status: 'waitlist',
                waitlist_pos: 2,
                set_by_admin: true,
              },
              {
                user_id: 'e5555555-5555-4555-8555-555555555555',
                name: '명부회원',
                is_placeholder: true,
                status: null,
                waitlist_pos: null,
                set_by_admin: false,
              },
            ]}
            onChange={onChange}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByLabelText('참석자')).toBeTruthy();
    expect(screen.getByText('운영자 입력')).toBeTruthy();
    expect(screen.getByText('대기 2번째')).toBeTruthy();
    expect(screen.getByText('앱 미가입')).toBeTruthy();
    expect(screen.getByLabelText('명부회원, 앱 미가입 참석·불참·미정')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '참석', selected: true })).toBeTruthy();

    await fireEvent.press(
      screen.getAllByRole('tab', { name: '불참' })[1]!,
    );
    expect(onChange).toHaveBeenCalledWith(
      'e5555555-5555-4555-8555-555555555555',
      'not_going',
    );
  });
});
