import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { useOnline } from '../../../lib/platform';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { tabularNums } from '../../../ui/tokens';
import { useAppOutbox } from '../../sync/appOutbox';
import { listEventRsvpRoster } from '../../events/rsvpApi';
import {
  assignLateCancelSubstitute,
  computePrepaidBalances,
  confirmCashPayments,
  getEventPrepaidDetail,
  getLateCancelSummary,
  listEventLateCancels,
  sendPrepaidReminders,
  setPrepaidPaymentMethod,
  setPrepaidRefundStatus,
  syncEventPrepaidPayments,
  unconfirmPrepaidPayment,
  waiveLateCancel,
  type EventPrepaidDetail,
  type LateCancelRow,
  type LateCancelSummary,
  type PaymentMethod,
} from '../api';
import { formatAmountComma } from '../amountFormat';
import { LateCancelTreasurerPanel } from '../components/LateCancelTreasurerPanel';
import { PrepaidCollectionPanel } from '../components/PrepaidCollectionPanel';
import { prepaidBalanceLabelKey, prepaidStatusLabelKey } from '../prepaidMemberLabel';
import { submitClaimPrepaidViaOutbox } from '../submitClaimPrepaid';
import { submitConfirmPrepaidViaOutbox } from '../submitConfirmPrepaid';
import { submitRefundPrepaidViaOutbox } from '../submitRefundPrepaid';

/** CLU-186 정산 보완 PR2: 선입금 수금·잔액·임박 취소 총무 */
export function PrepaidScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isOnline } = useOnline();
  const { enqueue, outbox } = useAppOutbox();

  const [detail, setDetail] = useState<EventPrepaidDetail | null>(null);
  const [summary, setSummary] = useState<LateCancelSummary | null>(null);
  const [lateRows, setLateRows] = useState<LateCancelRow[]>([]);
  const [candidates, setCandidates] = useState<
    Array<{ user_id: string; name: string; is_placeholder: boolean }>
  >([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(false);
    try {
      await syncEventPrepaidPayments(id).catch(() => undefined);
      const next = await getEventPrepaidDetail(id);
      const rosterAlways = await listEventRsvpRoster(id).catch(() => []);
      const placeholders = new Set(
        rosterAlways.filter((r) => r.is_placeholder).map((r) => r.user_id),
      );
      setDetail({
        ...next,
        payments: next.payments.map((p) => ({
          ...p,
          is_placeholder: Boolean(p.is_placeholder) || placeholders.has(p.user_id),
        })),
      });
      if (next.is_treasurer || next.is_admin) {
        const [sum, rows, roster] = await Promise.all([
          getLateCancelSummary(id).catch(() => null),
          listEventLateCancels(id).catch(() => [] as LateCancelRow[]),
          Promise.resolve(rosterAlways),
        ]);
        setSummary(sum);
        setLateRows(rows);
        setCandidates(
          roster
            .filter((r) => r.status === 'waitlist' || r.status === 'going')
            .map((r) => ({
              user_id: r.user_id,
              name: r.name,
              is_placeholder: Boolean(r.is_placeholder),
            })),
        );
      } else {
        setSummary(null);
        setLateRows([]);
        setCandidates([]);
      }
    } catch {
      setError(true);
      setDetail(null);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function back() {
    if (router.canGoBack?.()) router.back();
    else router.replace(`/event/${id}` as Href);
  }

  async function onClaim() {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    setError(false);
    const sent = await submitClaimPrepaidViaOutbox({
      eventId: id,
      isOnline,
      enqueue,
      remove: (k) => outbox.remove(k),
    });
    setBusy(false);
    if (sent.outcome === 'queued') {
      setNotice(t('settlement.prepaid.member.queued'));
      return;
    }
    if (sent.outcome === 'rejected') {
      setError(true);
      await load();
      return;
    }
    setNotice(t('settlement.prepaid.member.claimDone'));
    await load();
  }

  async function onConfirm(userId: string) {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    const sent = await submitConfirmPrepaidViaOutbox({
      eventId: id,
      userId,
      isOnline,
      enqueue,
      remove: (k) => outbox.remove(k),
    });
    setBusy(false);
    if (sent.outcome === 'queued') {
      setNotice(t('settlement.prepaid.collect.queued'));
      return;
    }
    if (sent.outcome === 'rejected') {
      setError(true);
      await load();
      return;
    }
    setNotice(t('settlement.prepaid.collect.confirmedNotice'));
    await load();
  }

  async function onUnconfirm(userId: string, reason: string) {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      await unconfirmPrepaidPayment(id, userId, reason);
      setNotice(t('settlement.prepaid.collect.unconfirmedNotice'));
      await load();
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onRemind() {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      const n = await sendPrepaidReminders(id);
      setNotice(t('settlement.prepaid.collect.reminded', { count: n }));
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      const msg = e instanceof Error ? e.message : String(e);
      if (name === 'RATE_LIMITED' || msg.includes('RATE_LIMITED')) {
        setNotice(t('settlement.prepaid.collect.remindLimited'));
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmCash(userIds: string[]) {
    if (!id || userIds.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const n = await confirmCashPayments('prepaid', id, userIds);
      setNotice(t('settlement.prepaid.collect.cashDone', { count: n }));
      await load();
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onSetMethod(userId: string, method: PaymentMethod) {
    if (!id) return;
    setBusy(true);
    try {
      await setPrepaidPaymentMethod(id, userId, method);
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onMarkRefunded(userId: string, amount: number, method: PaymentMethod) {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    // 낙관적: 목록에서 즉시 refunded로 보이게
    setDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        payments: prev.payments.map((p) =>
          p.user_id === userId
            ? {
                ...p,
                refund_status: 'refunded',
                refund_amount: amount,
                refund_method: method,
              }
            : p,
        ),
      };
    });
    const sent = await submitRefundPrepaidViaOutbox({
      eventId: id,
      userId,
      amount,
      method,
      isOnline,
      enqueue,
      remove: (k) => outbox.remove(k),
    });
    setBusy(false);
    if (sent.outcome === 'queued') {
      setNotice(t('settlement.prepaid.collect.refundQueued'));
      return;
    }
    if (sent.outcome === 'rejected') {
      setError(true);
      await load();
      return;
    }
    setNotice(t('settlement.prepaid.collect.refundMarked'));
    await load();
  }

  async function onUndoRefund(userId: string) {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      await setPrepaidRefundStatus(id, userId, 'pending');
      setNotice(t('settlement.prepaid.collect.refundUndone'));
      await load();
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onComputeBalances() {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      const n = await computePrepaidBalances(id);
      setNotice(t('settlement.prepaid.balance.computed', { count: n }));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const mine = detail?.my_payment ?? null;
  const showMember =
    detail?.prepaid != null && mine != null && mine.amount > 0 && mine.status !== 'confirmed';
  const showTreasurer = Boolean(detail && (detail.is_treasurer || detail.is_admin));
  const nameByUserId = Object.fromEntries(
    (detail?.payments ?? []).map((p) => [p.user_id, p.name]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('settlement.prepaid.screenTitle')}
        leading={{ kind: 'back', label: t('settlement.back'), onPress: back }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}>
        {error ? <Banner tone="danger" message={t('settlement.loadError')} /> : null}
        {notice ? <Banner tone="info" message={notice} /> : null}
        {!detail ? (
          <Skeleton height={120} />
        ) : detail.prepaid == null ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('settlement.prepaid.none')}
          </Text>
        ) : (
          <>
            {mine ? (
              <View style={{ gap: theme.space[2] }}>
                <Text
                  accessibilityRole="header"
                  style={{ ...theme.text.heading, color: theme.colors.ink }}
                >
                  {t('settlement.prepaid.member.title')}
                </Text>
                <Text
                  style={{ ...theme.text.body, color: theme.colors.ink, ...tabularNums }}
                  accessibilityLabel={t('settlement.prepaid.summary.line', {
                    amount: formatAmountComma(mine.amount),
                    status: t(prepaidStatusLabelKey(mine.status)),
                  })}
                >
                  {t('settlement.prepaid.summary.line', {
                    amount: formatAmountComma(mine.amount),
                    status: t(prepaidStatusLabelKey(mine.status)),
                  })}
                </Text>
                {mine.balance_amount != null && mine.balance_amount !== 0 ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, ...tabularNums }}>
                    {t(
                      prepaidBalanceLabelKey(
                        mine.balance_amount,
                        detail.prepaid.balance_policy,
                      ) ?? 'settlement.prepaid.balance.refund',
                      { amount: formatAmountComma(Math.abs(mine.balance_amount)) },
                    )}
                  </Text>
                ) : null}
                {showMember ? (
                  <Button
                    label={
                      mine.status === 'claimed'
                        ? t('settlement.prepaid.member.reclaim')
                        : t('settlement.prepaid.member.claim')
                    }
                    disabled={busy || mine.method === 'cash'}
                    onPress={() => void onClaim()}
                    accessibilityLabel={t('settlement.prepaid.member.claim')}
                  />
                ) : null}
                {mine.method === 'cash' && mine.status !== 'confirmed' ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t('settlement.prepaid.member.cashHint')}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {showTreasurer ? (
              <>
                <PrepaidCollectionPanel
                  lines={detail.payments}
                  sums={detail.sums}
                  busy={busy}
                  onConfirm={(uid) => void onConfirm(uid)}
                  onUnconfirm={(uid, reason) => void onUnconfirm(uid, reason)}
                  onRemind={() => void onRemind()}
                  onConfirmCash={(ids) => void onConfirmCash(ids)}
                  onSetMethod={(uid, m) => void onSetMethod(uid, m)}
                  onMarkRefunded={(uid, amount, method) =>
                    void onMarkRefunded(uid, amount, method)
                  }
                  onUndoRefund={(uid) => void onUndoRefund(uid)}
                />
                <Button
                  label={t('settlement.prepaid.balance.compute')}
                  variant="soft"
                  disabled={busy}
                  onPress={() => void onComputeBalances()}
                  accessibilityLabel={t('settlement.prepaid.balance.compute')}
                />
                <LateCancelTreasurerPanel
                  summary={summary}
                  rows={lateRows}
                  nameByUserId={nameByUserId}
                  busy={busy}
                  substituteCandidates={candidates.filter(
                    (c) => !lateRows.some((r) => r.user_id === c.user_id),
                  )}
                  onAssign={(cancelId, subId) => {
                    if (!id) return;
                    setBusy(true);
                    void assignLateCancelSubstitute(id, cancelId, subId)
                      .then(async () => {
                        setNotice(t('settlement.lateCancel.summary.assigned'));
                        await load();
                      })
                      .catch(() => setError(true))
                      .finally(() => setBusy(false));
                  }}
                  onWaive={(uid, reason) => {
                    if (!id) return;
                    setBusy(true);
                    void waiveLateCancel(id, uid, reason)
                      .then(async () => {
                        setNotice(t('settlement.lateCancel.summary.waived'));
                        await load();
                      })
                      .catch(() => setError(true))
                      .finally(() => setBusy(false));
                  }}
                />
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
