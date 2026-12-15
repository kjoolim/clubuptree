import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useOnline } from '../../../lib/platform';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Banner } from '../../../ui/Banner';
import { Toggle } from '../../../ui/Toggle';
import { useTheme } from '../../../ui/theme';
import { useAppOutbox } from '../../sync/appOutbox';
import { listEventItems, type EventItem } from '../api';
import { submitItemRsvpViaOutbox } from '../submitItemRsvp';

type Props = {
  visible: boolean;
  eventId: string;
  onClose: () => void;
  onSaved?: () => void;
};

/** 홈·요약에서 항목 참석을 고치는 시트 (CLU-186 PR2) */
export function ItemRsvpSheet({ visible, eventId, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { isOnline } = useOnline();
  const { enqueue, outbox } = useAppOutbox();
  const [items, setItems] = useState<EventItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [queued, setQueued] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      setItems(await listEventItems(eventId));
    } catch {
      setError(true);
      setItems([]);
    }
  }, [eventId]);

  useEffect(() => {
    if (!visible) return;
    void load();
  }, [visible, load]);

  async function toggle(item: EventItem, attending: boolean) {
    if (item.rsvp_deadline && Date.parse(item.rsvp_deadline) < Date.now()) return;
    setBusy(true);
    setQueued(false);
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, my_attending: attending } : row)),
    );
    try {
      const result = await submitItemRsvpViaOutbox({
        itemId: item.id,
        attending,
        guestCount: attending ? item.guest_count ?? 0 : 0,
        guestNames: [],
        isOnline,
        enqueue,
        remove: (id) => outbox.remove(id),
      });
      if (result.outcome === 'queued') setQueued(true);
      else if (result.outcome === 'rejected') {
        setError(true);
        await load();
      } else {
        await load();
        onSaved?.();
      }
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={t('settlement.items.sheetTitle')}
      closeLabel={t('settlement.items.sheetClose')}
      onClose={onClose}
    >
      {error ? <Banner tone="danger" message={t('settlement.items.loadError')} /> : null}
      {queued ? <Banner tone="warning" message={t('settlement.items.queued')} /> : null}
      {items.length === 0 && !error ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('settlement.items.empty')}
        </Text>
      ) : (
        items.map((item) => {
          const attending = item.my_attending === true;
          const locked = !!(item.rsvp_deadline && Date.parse(item.rsvp_deadline) < Date.now());
          return (
            <View
              key={item.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.space[3],
                minHeight: theme.size.touchMin,
              }}
            >
              <View style={{ flex: 1, gap: theme.space[1] }}>
                <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{item.title}</Text>
                {!attending ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t('settlement.items.optedOut')}
                  </Text>
                ) : null}
                {locked ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
                    {t('settlement.items.locked')}
                  </Text>
                ) : null}
              </View>
              <Toggle
                value={attending}
                disabled={busy || locked}
                accessibilityLabel={t('settlement.items.toggleMine', { title: item.title })}
                onValueChange={(next) => void toggle(item, next)}
              />
            </View>
          );
        })
      )}
    </BottomSheet>
  );
}
