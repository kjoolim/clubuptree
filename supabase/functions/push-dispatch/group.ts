export type DueRow = {
  id: string;
  user_id: string;
  group_key: string | null;
};

/** 같은 user+group_key 는 한 묶음. group_key 없으면 id 단독. */
export function groupDueNotifications<T extends DueRow>(due: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of due) {
    const g = `${row.user_id}::${row.group_key ?? row.id}`;
    const list = groups.get(g) ?? [];
    list.push(row);
    groups.set(g, list);
  }
  return groups;
}

export function shouldDeletePushToken(status: number): boolean {
  return status === 410 || status === 404;
}

export function canSendWebPush(input: {
  vapidPublic?: string | null;
  vapidPrivate?: string | null;
  platform: string;
  webKeys: { p256dh?: string; auth?: string } | null;
}): boolean {
  return (
    input.platform === 'web' &&
    Boolean(input.vapidPublic && input.vapidPrivate) &&
    Boolean(input.webKeys?.p256dh && input.webKeys?.auth)
  );
}
