import { subscribeEventRsvps } from '../rsvpApi';
import { __setSupabaseForTest } from '../../../lib/supabase/client';

const EVENT = '11111111-1111-4111-8111-111111111111';

describe('subscribeEventRsvps', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('private 채널 event:{id}:rsvp로 그 일정의 참석 응답 변경을 받는다 (05_API §4)', () => {
    let handler: (() => void) | undefined;
    type FakeChannel = { on: jest.Mock; subscribe: jest.Mock };
    const channelObj: FakeChannel = {
      on: jest.fn((_type: string, _filter: unknown, cb: () => void): FakeChannel => {
        handler = cb;
        return channelObj;
      }),
      subscribe: jest.fn((): FakeChannel => channelObj),
    };
    const channel = jest.fn(() => channelObj);
    const removeChannel = jest.fn();
    __setSupabaseForTest({ channel, removeChannel } as never);
    const onChange = jest.fn();

    const unsubscribe = subscribeEventRsvps(EVENT, onChange);

    expect(channel).toHaveBeenCalledWith(`event:${EVENT}:rsvp`, { config: { private: true } });
    expect(channelObj.on).toHaveBeenCalledWith(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'event_rsvps', filter: `event_id=eq.${EVENT}` },
      expect.any(Function),
    );
    handler?.();
    expect(onChange).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(removeChannel).toHaveBeenCalledWith(channelObj);
  });
});
