import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { canSendWebPush, groupDueNotifications, shouldDeletePushToken } from './group.ts';

Deno.test('push-dispatch: group_key 묶음은 같은 user+group 만 합친다', () => {
  const groups = groupDueNotifications([
    { id: '1', user_id: 'u1', group_key: 'g1' },
    { id: '2', user_id: 'u1', group_key: 'g1' },
    { id: '3', user_id: 'u1', group_key: 'g2' },
    { id: '4', user_id: 'u2', group_key: 'g1' },
  ]);
  assertEquals(groups.size, 3);
  assertEquals(groups.get('u1::g1')?.map((r) => r.id), ['1', '2']);
  assertEquals(groups.get('u1::g2')?.map((r) => r.id), ['3']);
  assertEquals(groups.get('u2::g1')?.map((r) => r.id), ['4']);
});

Deno.test('push-dispatch: group_key null 이면 id 별도 묶음', () => {
  const groups = groupDueNotifications([
    { id: 'a', user_id: 'u', group_key: null },
    { id: 'b', user_id: 'u', group_key: null },
  ]);
  assertEquals(groups.size, 2);
});

Deno.test('push-dispatch: 410·404 는 토큰 삭제', () => {
  assertEquals(shouldDeletePushToken(410), true);
  assertEquals(shouldDeletePushToken(404), true);
  assertEquals(shouldDeletePushToken(200), false);
  assertEquals(shouldDeletePushToken(500), false);
});

Deno.test('push-dispatch: 웹 푸시는 VAPID+web_keys 있을 때만', () => {
  assertEquals(
    canSendWebPush({
      vapidPublic: 'pk',
      vapidPrivate: 'sk',
      platform: 'web',
      webKeys: { p256dh: 'x', auth: 'y' },
    }),
    true,
  );
  assertEquals(
    canSendWebPush({
      vapidPublic: null,
      vapidPrivate: 'sk',
      platform: 'web',
      webKeys: { p256dh: 'x', auth: 'y' },
    }),
    false,
  );
  assertEquals(
    canSendWebPush({
      vapidPublic: 'pk',
      vapidPrivate: 'sk',
      platform: 'ios',
      webKeys: { p256dh: 'x', auth: 'y' },
    }),
    false,
  );
});
