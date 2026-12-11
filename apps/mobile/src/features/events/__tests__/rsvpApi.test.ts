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

  it('같은 일정 화면이 겹쳐 떠도 채널 하나를 나눠 쓰고, 마지막 화면이 닫힐 때 채널을 닫는다', () => {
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
    const first = jest.fn();
    const second = jest.fn();

    const unsubscribeFirst = subscribeEventRsvps(EVENT, first);
    const unsubscribeSecond = subscribeEventRsvps(EVENT, second);
    expect(channel).toHaveBeenCalledTimes(1);
    expect(channelObj.on).toHaveBeenCalledTimes(1);

    handler?.();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    unsubscribeFirst();
    expect(removeChannel).not.toHaveBeenCalled();
    handler?.();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);

    unsubscribeSecond();
    expect(removeChannel).toHaveBeenCalledWith(channelObj);

    subscribeEventRsvps(EVENT, jest.fn())();
    expect(channel).toHaveBeenCalledTimes(2);
  });
});
