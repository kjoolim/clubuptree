import {
  settlementNeedsBalanceWarning,
  type RemainderBearer,
  type RemainderRound,
} from "@clubuptree/core";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { useOnline } from "../../../lib/platform";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { Banner } from "../../../ui/Banner";
import { Badge } from "../../../ui/Badge";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { SearchField } from "../../../ui/SearchField";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { listClubMembers, type ClubMember } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import { getTermSummary, listTerms } from "../../club/termsApi";
import { drawListCard, listCardSize } from "../../share/listCard";
import { ShareActions } from "../../share/ShareActions";
import { useAppOutbox } from "../../sync/appOutbox";
import {
  confirmCashPayments,
  confirmEventItemSettlement,
  getEventItemSettlement,
  saveSettlementLines,
  sendSettlementReminders,
  unconfirmSettlementPayment,
  upsertEventItemSettlement,
  type PayerType,
  type SettlementLine,
  type SettlementMode,
  type SplitType,
  type SubsidyType,
} from "../api";
import { formatAmountComma, formatAmountInput, parseAmountDigits } from "../amountFormat";
import { CollectionPanel } from "../components/CollectionPanel";
import { ReceiptPanel } from "../components/ReceiptPanel";
import { findTreasurerUserId, pickDefaultPayerUserId } from "../defaultPayer";
import { applySplitResult, linesFromApi, redistribute, type LocalLine } from "../settlementView";
import {
  buildSettlementResultShareCardModel,
  buildSettlementResultShareText,
  buildSponsorNoticeCardModel,
  buildSponsorNoticeText,
} from "../mealShareCard";
import { submitClaimPaymentViaOutbox } from "../submitClaimPayment";
import { submitConfirmPaymentViaOutbox } from "../submitConfirmPayment";
import type { TransferStatus } from "../mySettlementSummary";

const PAYER_OPTIONS: PayerType[] = ["club_dues", "treasurer", "member", "self_pay", "sponsor"];
const SUBSIDY_OPTIONS: SubsidyType[] = ["none", "dues_full", "dues_per_capita", "sponsor"];
const SPLIT_OPTIONS: SplitType[] = ["equal", "tiered", "manual"];

/** CLU-186 PR3: 정산 설정 · 1인당 금액 (스펙 §3·§4) */
export function SettlementScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id: eventId, itemId } = useLocalSearchParams<{ id: string; itemId: string }>();
  const { user } = useAuth();
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const club = clubs.find((c) => c.id === activeClubId);
  const storeAdmin = club?.role === "owner" || club?.role === "admin";
  const { isOnline } = useOnline();
  const { enqueue, outbox } = useAppOutbox();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(storeAdmin);
  const [isCollector, setIsCollector] = useState(false);
  const [status, setStatus] = useState<"draft" | "confirmed" | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [payerQuery, setPayerQuery] = useState("");
  const [apiLines, setApiLines] = useState<SettlementLine[]>([]);

  const [payerType, setPayerType] = useState<PayerType>("treasurer");
  const [payerUserId, setPayerUserId] = useState<string | null>(null);
  const [subsidyType, setSubsidyType] = useState<SubsidyType>("none");
  const [subsidyAmount, setSubsidyAmount] = useState(0);
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorUserId, setSponsorUserId] = useState<string | null>(null);
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [totalAmount, setTotalAmount] = useState(0);
  const [tierMember, setTierMember] = useState(0);
  const [tierGuest, setTierGuest] = useState(0);
  const [tierExempt, setTierExempt] = useState(0);
  const [remainderRound, setRemainderRound] = useState<RemainderRound>("none");
  const [remainderBearer, setRemainderBearer] = useState<RemainderBearer>("treasurer");
  const [lines, setLines] = useState<LocalLine[]>([]);
  const [myAmount, setMyAmount] = useState<number | null>(null);
  const [myTransferStatus, setMyTransferStatus] = useState<TransferStatus | null>(null);
  const [myDelta, setMyDelta] = useState<number | null>(null);
  const [collectorName, setCollectorName] = useState<string | null>(null);
  const [overTotalWarn, setOverTotalWarn] = useState(false);
  const [showRemainder, setShowRemainder] = useState(false);
  /** 항목 settlement_mode=flat_cash: 실비≠정액합은 회비 차액 안내 (CLU-186 0113) */
  const [settlementMode, setSettlementMode] = useState<SettlementMode>("standard");
  const isFlatCash = settlementMode === "flat_cash";
  /** 웹에서는 Alert.alert가 동작하지 않아 시트로 확인 (CLU-186) */
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sponsorShareOpen, setSponsorShareOpen] = useState(false);
  const [resultShareOpen, setResultShareOpen] = useState(false);
  const [includePersonalList, setIncludePersonalList] = useState(false);

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineSoft,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.space[3],
    minHeight: theme.size.touchMin,
    ...theme.text.body,
    color: theme.colors.ink,
    ...tabularNums,
  } as const;

  const load = useCallback(async () => {
    if (!itemId) return;
    setError(false);
    try {
      const detail = await getEventItemSettlement(itemId);
      setIsAdmin(detail.is_admin || storeAdmin);
      setIsCollector(detail.is_collector || detail.is_admin || storeAdmin);
      const s = detail.settlement;
      if (s) {
        setStatus(s.status);
        setPayerType(s.payer_type);
        setPayerUserId(s.payer_user_id ?? null);
        setSubsidyType(s.subsidy_type);
        setSubsidyAmount(s.subsidy_amount ?? 0);
        setSponsorName(s.subsidy_sponsor_name ?? "");
        setSponsorUserId(s.subsidy_sponsor_user_id ?? null);
        setSplitType(s.split_type);
        setTotalAmount(s.total_amount);
        setTierMember(s.tier_member_fee ?? 0);
        setTierGuest(s.tier_guest_fee ?? 0);
        setTierExempt(s.tier_exempt_fee ?? 0);
        setRemainderRound(s.remainder_round);
        setRemainderBearer(s.remainder_bearer);
        setSettlementMode(s.settlement_mode ?? "standard");
      } else {
        setStatus(null);
        setSettlementMode("standard");
      }
      setApiLines(detail.lines);
      setLines(linesFromApi(detail.lines));
      setMyAmount(detail.my_line?.amount ?? null);
      setMyTransferStatus((detail.my_line?.transfer_status as TransferStatus | undefined) ?? null);
      setMyDelta(detail.my_line?.delta ?? null);
      setCollectorName(detail.my_line?.collector_name ?? null);
      if (activeClubId && (detail.is_admin || storeAdmin)) {
        const list = await listClubMembers(activeClubId).catch(() => [] as ClubMember[]);
        setMembers(list);
        if (!s?.payer_user_id) {
          let treasurerId: string | null = null;
          try {
            const terms = await listTerms(activeClubId);
            const active = terms.find((term) => term.status === "active");
            if (active) {
              const summary = await getTermSummary(activeClubId, active.id);
              treasurerId = findTreasurerUserId(summary.officers);
            }
          } catch {
            treasurerId = null;
          }
          const fallback = pickDefaultPayerUserId({
            treasurerUserId: treasurerId,
            selfUserId: user?.id ?? null,
          });
          if (fallback) setPayerUserId((prev) => prev ?? fallback);
        }
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [itemId, activeClubId, storeAdmin, user?.id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const splitPreview = useMemo(() => {
    if (payerType === "self_pay") {
      return {
        lines: [],
        allocatedSum: 0,
        difference: 0,
        remainder: 0,
      };
    }
    return redistribute(lines, totalAmount, splitType, {
      tierFees: { member: tierMember, guest: tierGuest, exempt: tierExempt },
      remainderRound,
      remainderBearer,
      remainderBearerUserId: payerUserId,
    });
  }, [
    lines,
    totalAmount,
    splitType,
    tierMember,
    tierGuest,
    tierExempt,
    remainderRound,
    remainderBearer,
    payerUserId,
    payerType,
  ]);

  const displayLines = useMemo(() => {
    if (payerType === "self_pay" || splitType === "manual") return lines;
    return applySplitResult(lines, splitPreview);
  }, [lines, splitPreview, splitType, payerType]);

  const allocatedSum =
    payerType === "self_pay"
      ? 0
      : splitType === "manual"
        ? lines.filter((l) => l.included).reduce((s, l) => s + l.amount, 0)
        : splitPreview.allocatedSum;
  const difference = payerType === "self_pay" ? 0 : totalAmount - allocatedSum;

  function recomputeLocal(nextLines: LocalLine[], total = totalAmount, split = splitType) {
    if (payerType === "self_pay" || split === "manual") {
      setLines(nextLines);
      return;
    }
    const result = redistribute(nextLines, total, split, {
      tierFees: { member: tierMember, guest: tierGuest, exempt: tierExempt },
      remainderRound: "none",
      remainderBearer,
      remainderBearerUserId: payerUserId,
    });
    setLines(applySplitResult(nextLines, result));
  }

  function onToggleInclude(userId: string, included: boolean) {
    const next = lines.map((l) =>
      l.userId === userId
        ? { ...l, included, amount: included ? l.amount : 0, fixed: included ? l.fixed : false }
        : l,
    );
    recomputeLocal(next);
  }

  function onToggleFixed(userId: string, fixed: boolean) {
    const next = lines.map((l) => (l.userId === userId ? { ...l, fixed } : l));
    recomputeLocal(next);
  }

  function onAmountChange(userId: string, raw: string) {
    const amount = parseAmountDigits(raw);
    if (totalAmount > 0 && amount > totalAmount) setOverTotalWarn(true);
    else setOverTotalWarn(false);
    const next = lines.map((l) =>
      l.userId === userId ? { ...l, amount, fixed: true, included: true } : l,
    );
    recomputeLocal(next);
  }

  async function saveConfigOnly() {
    if (!itemId || !isAdmin) return;
    setBusy(true);
    setNotice(null);
    setError(false);
    try {
      await upsertEventItemSettlement(itemId, {
        payer_type: payerType,
        payer_user_id: payerType === "treasurer" || payerType === "member" ? payerUserId : null,
        subsidy_type: subsidyType,
        subsidy_amount:
          subsidyType === "dues_per_capita" || subsidyType === "sponsor" ? subsidyAmount : null,
        subsidy_sponsor_user_id: subsidyType === "sponsor" ? sponsorUserId : null,
        subsidy_sponsor_name: subsidyType === "sponsor" ? sponsorName || null : null,
        split_type: splitType,
        tier_member_fee: splitType === "tiered" ? tierMember : null,
        tier_guest_fee: splitType === "tiered" ? tierGuest : null,
        tier_exempt_fee: splitType === "tiered" ? tierExempt : null,
        total_amount: payerType === "self_pay" ? 0 : totalAmount,
        remainder_round: remainderRound,
        remainder_bearer: remainderBearer,
        settlement_mode: settlementMode,
      });
      setNotice(t("settlement.config.saved"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function saveLines(forceRemainder = false) {
    if (!itemId || !isAdmin || payerType === "self_pay") return;
    const working = displayLines;
    const preview = redistribute(working, totalAmount, splitType, {
      tierFees: { member: tierMember, guest: tierGuest, exempt: tierExempt },
      remainderRound: forceRemainder || showRemainder ? remainderRound : "none",
      remainderBearer,
      remainderBearerUserId: payerUserId,
    });
    const toSave = applySplitResult(working, preview);
    if (
      !isFlatCash &&
      !forceRemainder &&
      settlementNeedsBalanceWarning(preview) &&
      difference !== 0
    ) {
      setShowRemainder(true);
      setNotice(t("settlement.amounts.diffWarn"));
      return;
    }
    setBusy(true);
    setNotice(null);
    setError(false);
    try {
      const bearer = isFlatCash && difference !== 0 ? ("club_dues" as const) : remainderBearer;
      const remainderAmount = isFlatCash ? difference : preview.remainder;
      await upsertEventItemSettlement(itemId, {
        payer_type: payerType,
        payer_user_id: payerType === "treasurer" || payerType === "member" ? payerUserId : null,
        subsidy_type: subsidyType,
        subsidy_amount:
          subsidyType === "dues_per_capita" || subsidyType === "sponsor" ? subsidyAmount : null,
        subsidy_sponsor_user_id: subsidyType === "sponsor" ? sponsorUserId : null,
        subsidy_sponsor_name: subsidyType === "sponsor" ? sponsorName || null : null,
        split_type: splitType,
        tier_member_fee: splitType === "tiered" ? tierMember : null,
        tier_guest_fee: splitType === "tiered" ? tierGuest : null,
        tier_exempt_fee: splitType === "tiered" ? tierExempt : null,
        total_amount: totalAmount,
        remainder_round: remainderRound,
        remainder_bearer: bearer,
        settlement_mode: settlementMode,
      });
      const wasConfirmed = status === "confirmed";
      await saveSettlementLines(
        itemId,
        toSave.map((l) => ({
          user_id: l.userId,
          included: l.included,
          amount: l.amount,
          amount_fixed: l.fixed,
          tier: l.tier,
          guest_count: l.guestCount,
        })),
        remainderAmount,
      );
      setLines(toSave);
      setShowRemainder(false);
      setNotice(
        wasConfirmed ? t("settlement.amounts.ledgerCorrected") : t("settlement.amounts.saved"),
      );
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function askConfirm() {
    if (!itemId || !isAdmin) return;
    if (payerType !== "self_pay" && difference !== 0 && !isFlatCash) {
      setShowRemainder(true);
      setNotice(t("settlement.amounts.diffWarn"));
      return;
    }
    setConfirmOpen(true);
  }

  async function doConfirm() {
    if (!itemId) return;
    setConfirmOpen(false);
    setBusy(true);
    setError(false);
    try {
      await saveLines(true);
      await confirmEventItemSettlement(itemId);
      setNotice(t("settlement.confirm.done"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onClaim() {
    if (!itemId || myAmount == null || myAmount <= 0) return;
    setBusy(true);
    setError(false);
    setNotice(null);
    // 낙관적: 확인 대기로
    setMyTransferStatus("claimed");
    const sent = await submitClaimPaymentViaOutbox({
      itemId,
      isOnline,
      enqueue,
      remove: (id) => outbox.remove(id),
    });
    setBusy(false);
    if (sent.outcome === "queued") {
      setNotice(t("settlement.member.queued"));
      return;
    }
    if (sent.outcome === "rejected") {
      setMyTransferStatus((prev) => prev);
      setError(true);
      await load();
      return;
    }
    setNotice(t("settlement.member.claimDone"));
    await load();
  }

  async function onConfirmPayment(userId: string) {
    if (!itemId) return;
    setBusy(true);
    setError(false);
    setNotice(null);
    setApiLines((prev) =>
      prev.map((l) => (l.user_id === userId ? { ...l, transfer_status: "confirmed" } : l)),
    );
    const sent = await submitConfirmPaymentViaOutbox({
      itemId,
      userId,
      isOnline,
      enqueue,
      remove: (id) => outbox.remove(id),
    });
    setBusy(false);
    if (sent.outcome === "queued") {
      setNotice(t("settlement.collect.queued"));
      return;
    }
    if (sent.outcome === "rejected") {
      setError(true);
      await load();
      return;
    }
    setNotice(t("settlement.collect.confirmedNotice"));
    await load();
  }

  async function onUnconfirmPayment(userId: string, reason: string) {
    if (!itemId) return;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      const result = await unconfirmSettlementPayment(itemId, userId, reason);
      setApiLines((prev) =>
        prev.map((l) =>
          l.user_id === userId ? { ...l, transfer_status: result.transfer_status } : l,
        ),
      );
      setNotice(t("settlement.collect.unconfirmedNotice"));
      await load();
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onRemind() {
    if (!itemId) return;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      const n = await sendSettlementReminders(itemId);
      setNotice(t("settlement.collect.reminded", { count: n }));
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      const msg = e instanceof Error ? e.message : String(e);
      if (name === "RATE_LIMITED" || msg.includes("RATE_LIMITED")) {
        setNotice(t("settlement.collect.remindLimited"));
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmCash(userIds: string[]) {
    if (!itemId || userIds.length === 0) return;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      const n = await confirmCashPayments("settlement", itemId, userIds);
      setNotice(t("settlement.collect.cashDone", { count: n }));
      await load();
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const showMemberPay =
    status === "confirmed" && payerType !== "self_pay" && myAmount != null && myAmount > 0;

  const showCollection =
    status === "confirmed" && payerType !== "self_pay" && isCollector && (isAdmin || isCollector);

  const clubName = club?.name ?? t("settlement.share.clubFallback");
  const eventTitle = t("settlement.share.eventFallback");
  const itemTitle = t("settlement.share.eventFallback");
  const includedLines = displayLines.filter((l) => l.included && l.amount > 0);
  const perPersonTypical =
    includedLines.length > 0
      ? Math.round(includedLines.reduce((s, l) => s + l.amount, 0) / includedLines.length)
      : 0;

  const sponsorShareInput = {
    clubName,
    eventTitle,
    itemTitle,
    sponsorName: sponsorName || "—",
    amountLabel: `${formatAmountComma(subsidyAmount)}원`,
  };
  const sponsorLabels = {
    title: t("settlement.shareSponsor.title"),
    subtitle: t("settlement.shareSponsor.subtitle"),
    item: (name: string) => t("settlement.shareSponsor.item", { name }),
    sponsor: (name: string) => t("settlement.shareSponsor.sponsor", { name }),
    amount: (amount: string) => t("settlement.shareSponsor.amount", { amount }),
    footer: t("settlement.shareSponsor.footer"),
  };
  const buildSponsorText = () => buildSponsorNoticeText(sponsorShareInput, sponsorLabels);
  const buildSponsorCard = (): CardImage => {
    const model = buildSponsorNoticeCardModel(sponsorShareInput, sponsorLabels);
    return {
      ...listCardSize(model),
      fileName: t("settlement.shareSponsor.fileName"),
      title: model.title,
      text: buildSponsorText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  const resultShareInput = {
    clubName,
    eventTitle,
    itemTitle,
    perPersonLabel: `${formatAmountComma(perPersonTypical)}원`,
    collectorName: collectorName ?? t("settlement.payer.treasurer"),
    totalLabel: `${formatAmountComma(totalAmount)}원`,
    includePersonalList,
    personalLines: includedLines.map((l) => ({
      name: l.name,
      amountLabel: `${formatAmountComma(l.amount)}원`,
    })),
  };
  const resultLabels = {
    title: t("settlement.shareResult.title"),
    subtitle: t("settlement.shareResult.subtitle"),
    perPerson: (amount: string) => t("settlement.shareResult.perPerson", { amount }),
    collector: (name: string) => t("settlement.shareResult.collector", { name }),
    total: (amount: string) => t("settlement.shareResult.total", { amount }),
    personalHeading: t("settlement.shareResult.personalHeading"),
    footer: t("settlement.shareResult.footer"),
  };
  const buildResultText = () => buildSettlementResultShareText(resultShareInput, resultLabels);
  const buildResultCard = (): CardImage => {
    const model = buildSettlementResultShareCardModel(resultShareInput, resultLabels);
    return {
      ...listCardSize(model),
      fileName: t("settlement.shareResult.fileName"),
      title: model.title,
      text: buildResultText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  const labelStyle = { ...theme.text.label, color: theme.colors.ink };
  const hintStyle = { ...theme.text.caption, color: theme.colors.inkMuted };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
        <Skeleton height={120} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("settlement.title")}
        leading={{
          kind: "back",
          label: t("settlement.back"),
          onPress: () => {
            if (router.canGoBack()) router.back();
            else if (eventId) router.replace(`/event/${eventId}/items` as Href);
          },
        }}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[4],
          paddingBottom: theme.space[8] + 120,
        }}
      >
        {error ? <Banner tone="danger" message={t("settlement.loadError")} /> : null}
        {notice ? <Banner tone="info" message={notice} /> : null}
        {overTotalWarn ? (
          <Banner tone="warning" message={t("settlement.amounts.overTotal")} />
        ) : null}

        {itemId && eventId && activeClubId ? (
          <ReceiptPanel
            itemId={itemId}
            eventId={eventId}
            clubId={activeClubId}
            canEdit={isAdmin || isCollector}
            busy={busy}
            onApplyTotal={(total) => {
              setTotalAmount(total);
              recomputeLocal(lines, total, splitType);
              setNotice(t("settlement.receipt.totalUpdated"));
            }}
            onNotice={setNotice}
            onError={() => setError(true)}
          />
        ) : null}

        {showMemberPay || (!isAdmin && !isCollector) ? (
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.lineSoft,
              padding: theme.space[4],
              gap: theme.space[2],
            }}
          >
            <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
              {t("settlement.member.myAmount")}
            </Text>
            <Text
              style={{
                ...theme.text.title,
                color: theme.colors.ink,
                ...tabularNums,
              }}
            >
              {myAmount == null
                ? t("settlement.member.none")
                : t("settlement.member.amountValue", { amount: formatAmountComma(myAmount) })}
            </Text>
            {collectorName ? (
              <Text style={hintStyle}>
                {t("settlement.member.collector", { name: collectorName })}
              </Text>
            ) : null}
            {showMemberPay && myDelta != null && myDelta !== 0 ? (
              <Banner
                tone="warning"
                message={
                  myDelta > 0
                    ? t("settlement.member.deltaExtra", {
                        amount: formatAmountComma(myDelta),
                      })
                    : t("settlement.member.deltaRefund", {
                        amount: formatAmountComma(Math.abs(myDelta)),
                      })
                }
              />
            ) : null}
            {showMemberPay &&
            myTransferStatus === "claimed" &&
            (myDelta == null || myDelta === 0) ? (
              <Badge label={t("settlement.member.claimed")} />
            ) : null}
            {showMemberPay &&
            myTransferStatus === "confirmed" &&
            (myDelta == null || myDelta === 0) ? (
              <Badge label={t("settlement.member.confirmed")} />
            ) : null}
            {showMemberPay &&
            (myTransferStatus === "none" ||
              (myTransferStatus === "claimed" && myDelta != null && myDelta !== 0)) ? (
              <Button
                label={
                  myTransferStatus === "none"
                    ? t("settlement.member.claim")
                    : t("settlement.member.reclaim")
                }
                disabled={busy}
                onPress={() => void onClaim()}
                accessibilityLabel={
                  myTransferStatus === "none"
                    ? t("settlement.member.claim")
                    : t("settlement.member.reclaim")
                }
              />
            ) : null}
            {showMemberPay ? (
              <Text style={hintStyle}>{t("settlement.member.kakaoAccount")}</Text>
            ) : null}
          </View>
        ) : null}

        {showCollection ? (
          <CollectionPanel
            lines={apiLines}
            busy={busy}
            onConfirm={(userId) => void onConfirmPayment(userId)}
            onUnconfirm={(userId, reason) => void onUnconfirmPayment(userId, reason)}
            onRemind={() => void onRemind()}
            onConfirmCash={(ids) => void onConfirmCash(ids)}
          />
        ) : null}

        {isAdmin ? (
          <>
            <View style={{ gap: theme.space[2] }}>
              <Text
                accessibilityRole="header"
                style={{ ...theme.text.heading, color: theme.colors.ink }}
              >
                {t("settlement.config.payer")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                {PAYER_OPTIONS.map((p) => (
                  <Chip
                    key={p}
                    label={t(`settlement.payer.${p}`)}
                    selected={payerType === p}
                    disabled={busy || status === "confirmed"}
                    onPress={() => setPayerType(p)}
                  />
                ))}
              </View>
              {(payerType === "treasurer" || payerType === "member") && members.length > 0 ? (
                <View style={{ gap: theme.space[2] }}>
                  <Text
                    accessibilityRole="header"
                    style={{ ...theme.text.label, color: theme.colors.ink }}
                  >
                    {t("settlement.config.pickPayer")}
                  </Text>
                  <SearchField
                    value={payerQuery}
                    onChangeText={setPayerQuery}
                    accessibilityLabel={t("settlement.config.searchPayer")}
                    clearLabel={t("settlement.config.searchPayerClear")}
                    placeholder={t("settlement.config.searchPayerPlaceholder")}
                  />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                    {members
                      .filter((m) => {
                        const q = payerQuery.trim().toLowerCase();
                        if (!q) return true;
                        if (m.user_id === payerUserId) return true;
                        return m.name.toLowerCase().includes(q);
                      })
                      .map((m) => (
                        <View
                          key={m.user_id}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: theme.space[1],
                          }}
                        >
                          <Chip
                            label={m.name}
                            accessibilityLabel={
                              m.is_placeholder ? `${m.name}, ${t("roster.badgeNotJoined")}` : m.name
                            }
                            selected={payerUserId === m.user_id}
                            disabled={busy}
                            onPress={() => setPayerUserId(m.user_id)}
                          />
                          {m.is_placeholder ? (
                            <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                          ) : null}
                        </View>
                      ))}
                  </View>
                </View>
              ) : null}
            </View>

            {payerType === "self_pay" ? (
              <Banner tone="info" message={t("settlement.config.selfPayOnly")} />
            ) : (
              <>
                <View style={{ gap: theme.space[2] }}>
                  <Text style={labelStyle}>{t("settlement.config.subsidy")}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                    {SUBSIDY_OPTIONS.map((s) => (
                      <Chip
                        key={s}
                        label={t(`settlement.subsidy.${s}`)}
                        selected={subsidyType === s}
                        disabled={busy}
                        onPress={() => setSubsidyType(s)}
                      />
                    ))}
                  </View>
                  {subsidyType === "dues_per_capita" || subsidyType === "sponsor" ? (
                    <TextInput
                      value={subsidyAmount ? formatAmountComma(subsidyAmount) : ""}
                      onChangeText={(v) => setSubsidyAmount(parseAmountDigits(v))}
                      keyboardType="number-pad"
                      accessibilityLabel={t("settlement.config.subsidyAmount")}
                      placeholder={t("settlement.config.subsidyAmount")}
                      placeholderTextColor={theme.colors.inkMuted}
                      style={inputStyle}
                    />
                  ) : null}
                  {subsidyType === "sponsor" ? (
                    <TextInput
                      value={sponsorName}
                      onChangeText={setSponsorName}
                      accessibilityLabel={t("settlement.config.sponsorName")}
                      placeholder={t("settlement.config.sponsorName")}
                      placeholderTextColor={theme.colors.inkMuted}
                      style={inputStyle}
                    />
                  ) : null}
                </View>

                <View style={{ gap: theme.space[2] }}>
                  <Text style={labelStyle}>{t("settlement.config.split")}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                    {SPLIT_OPTIONS.map((s) => (
                      <Chip
                        key={s}
                        label={t(`settlement.split.${s}`)}
                        selected={splitType === s}
                        disabled={busy}
                        onPress={() => {
                          setSplitType(s);
                          recomputeLocal(lines, totalAmount, s);
                        }}
                      />
                    ))}
                  </View>
                </View>

                <View style={{ gap: theme.space[2] }}>
                  <Text style={labelStyle}>{t("settlement.config.total")}</Text>
                  <TextInput
                    value={totalAmount ? formatAmountComma(totalAmount) : ""}
                    onChangeText={(v) => {
                      const n = parseAmountDigits(v);
                      setTotalAmount(n);
                      recomputeLocal(lines, n, splitType);
                    }}
                    keyboardType="number-pad"
                    accessibilityLabel={t("settlement.config.total")}
                    style={inputStyle}
                  />
                </View>

                {splitType === "tiered" ? (
                  <View style={{ gap: theme.space[2] }}>
                    <Text style={labelStyle}>{t("settlement.config.tierFees")}</Text>
                    {(
                      [
                        ["member", tierMember, setTierMember],
                        ["guest", tierGuest, setTierGuest],
                        ["exempt", tierExempt, setTierExempt],
                      ] as const
                    ).map(([key, val, setVal]) => (
                      <TextInput
                        key={key}
                        value={val ? formatAmountComma(val) : ""}
                        onChangeText={(v) => {
                          const n = parseAmountDigits(v);
                          setVal(n);
                        }}
                        keyboardType="number-pad"
                        accessibilityLabel={t(`settlement.config.tier.${key}`)}
                        placeholder={t(`settlement.config.tier.${key}`)}
                        placeholderTextColor={theme.colors.inkMuted}
                        style={inputStyle}
                      />
                    ))}
                  </View>
                ) : null}

                {(subsidyType !== "none" || sponsorName) && (
                  <View
                    style={{
                      backgroundColor: theme.colors.surfaceAlt,
                      borderRadius: theme.radius.md,
                      padding: theme.space[3],
                      gap: theme.space[1],
                    }}
                  >
                    <Text style={labelStyle}>{t("settlement.config.summary")}</Text>
                    <Text style={hintStyle}>
                      {t("settlement.config.summaryLine", {
                        subsidy: t(`settlement.subsidy.${subsidyType}`),
                        amount: formatAmountComma(subsidyAmount),
                        sponsor: sponsorName || "—",
                      })}
                    </Text>
                  </View>
                )}

                {subsidyType === "sponsor" && sponsorName ? (
                  <Button
                    label={t("settlement.shareSponsor.action")}
                    variant="secondary"
                    disabled={busy}
                    accessibilityLabel={t("settlement.shareSponsor.action")}
                    onPress={() => setSponsorShareOpen(true)}
                  />
                ) : null}

                <Button
                  label={t("settlement.config.save")}
                  disabled={busy}
                  onPress={() => void saveConfigOnly()}
                />

                <Text
                  accessibilityRole="header"
                  style={{ ...theme.text.heading, color: theme.colors.ink }}
                >
                  {t("settlement.amounts.title")}
                </Text>
                {displayLines.length === 0 ? (
                  <Text style={hintStyle}>{t("settlement.amounts.empty")}</Text>
                ) : (
                  displayLines.map((row) => (
                    <View
                      key={row.userId}
                      style={{
                        backgroundColor: theme.colors.surface,
                        borderRadius: theme.radius.md,
                        borderWidth: 1,
                        borderColor: theme.colors.lineSoft,
                        padding: theme.space[3],
                        gap: theme.space[2],
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: theme.space[2],
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: theme.space[2],
                            flex: 1,
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              ...theme.text.label,
                              fontFamily: fontFamily.semibold,
                              color: theme.colors.ink,
                              flexShrink: 1,
                            }}
                          >
                            {row.name}
                          </Text>
                          {row.isPlaceholder ? <Badge label={t("roster.badgeNotJoined")} /> : null}
                          {row.fixed ? <Badge label={t("settlement.amounts.locked")} /> : null}
                          {row.guestCount > 0 ? (
                            <Text style={hintStyle}>
                              {t("settlement.amounts.guests", { count: row.guestCount })}
                            </Text>
                          ) : null}
                        </View>
                        <Toggle
                          value={row.included}
                          disabled={busy}
                          accessibilityLabel={t("settlement.amounts.include", { name: row.name })}
                          onValueChange={(v) => onToggleInclude(row.userId, v)}
                        />
                      </View>
                      {row.included ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: theme.space[2],
                          }}
                        >
                          <TextInput
                            value={row.amount ? formatAmountComma(row.amount) : ""}
                            onChangeText={(v) => onAmountChange(row.userId, formatAmountInput(v))}
                            keyboardType="number-pad"
                            accessibilityLabel={t("settlement.amounts.amountOf", {
                              name: row.name,
                            })}
                            style={{ ...inputStyle, flex: 1 }}
                          />
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              row.fixed
                                ? t("settlement.amounts.unlock", { name: row.name })
                                : t("settlement.amounts.lock", { name: row.name })
                            }
                            onPress={() => onToggleFixed(row.userId, !row.fixed)}
                            style={{
                              minHeight: theme.size.touchMin,
                              minWidth: theme.size.touchMin,
                              justifyContent: "center",
                              alignItems: "center",
                            }}
                          >
                            <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                              {row.fixed
                                ? t("settlement.amounts.unlockAction")
                                : t("settlement.amounts.lockAction")}
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ))
                )}

                {isFlatCash && difference !== 0 ? (
                  <Banner
                    tone="info"
                    message={t("settlement.amounts.flatCashDiff", {
                      amount: formatAmountComma(Math.abs(difference)),
                    })}
                  />
                ) : null}
                {showRemainder && !isFlatCash ? (
                  <View style={{ gap: theme.space[2] }}>
                    <Text style={labelStyle}>{t("settlement.remainder.title")}</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                      {(
                        [
                          ["none", "none"],
                          ["100", "100"],
                          ["1000", "1000"],
                        ] as const
                      ).map(([val, key]) => (
                        <Chip
                          key={val}
                          label={t(`settlement.remainder.round.${key}`)}
                          selected={remainderRound === val}
                          onPress={() => setRemainderRound(val)}
                        />
                      ))}
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                      <Chip
                        label={t("settlement.remainder.bearer.treasurer")}
                        selected={remainderBearer === "treasurer"}
                        onPress={() => setRemainderBearer("treasurer")}
                      />
                      <Chip
                        label={t("settlement.remainder.bearer.club_dues")}
                        selected={remainderBearer === "club_dues"}
                        onPress={() => setRemainderBearer("club_dues")}
                      />
                    </View>
                    <Button
                      label={t("settlement.remainder.apply")}
                      disabled={busy}
                      onPress={() => void saveLines(true)}
                    />
                  </View>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </ScrollView>

      {isAdmin && payerType !== "self_pay" ? (
        <BottomActionBar
          hint={t("settlement.footer.hint", {
            total: formatAmountComma(totalAmount),
            sum: formatAmountComma(allocatedSum),
            diff: formatAmountComma(Math.abs(difference)),
            sign: difference > 0 ? "+" : difference < 0 ? "−" : "",
          })}
          actions={[
            {
              label: t("settlement.amounts.save"),
              onPress: () => void saveLines(false),
              disabled: busy,
              variant: "secondary",
            },
            {
              label: t("settlement.confirm.action"),
              onPress: askConfirm,
              disabled: busy || status === "confirmed",
            },
          ]}
        />
      ) : null}

      {status === "confirmed" && payerType !== "self_pay" ? (
        <View style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[3] }}>
          <Button
            label={t("settlement.shareResult.action")}
            variant="secondary"
            disabled={busy}
            accessibilityLabel={t("settlement.shareResult.action")}
            onPress={() => setResultShareOpen(true)}
          />
        </View>
      ) : null}

      {confirmOpen ? (
        <BottomSheet
          visible
          title={t("settlement.confirm.title")}
          closeLabel={t("settlement.confirm.cancel")}
          onClose={() => setConfirmOpen(false)}
        >
          <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
            {t("settlement.confirm.body")}
          </Text>
          <Button
            label={t("settlement.confirm.ok")}
            disabled={busy}
            onPress={() => void doConfirm()}
          />
        </BottomSheet>
      ) : null}

      <BottomSheet
        visible={sponsorShareOpen}
        title={t("settlement.shareSponsor.title")}
        closeLabel={t("settlement.shareSponsor.close")}
        onClose={() => setSponsorShareOpen(false)}
      >
        <ShareActions
          title={t("settlement.shareSponsor.title")}
          buildText={buildSponsorText}
          buildCard={canRenderCardImage ? buildSponsorCard : undefined}
        />
      </BottomSheet>

      <BottomSheet
        visible={resultShareOpen}
        title={t("settlement.shareResult.title")}
        closeLabel={t("settlement.shareResult.close")}
        onClose={() => setResultShareOpen(false)}
      >
        <Toggle
          value={includePersonalList}
          accessibilityLabel={t("settlement.shareResult.includePersonal")}
          onValueChange={setIncludePersonalList}
        />
        <Text style={hintStyle}>{t("settlement.shareResult.includePersonal")}</Text>
        <ShareActions
          title={t("settlement.shareResult.title")}
          buildText={buildResultText}
          buildCard={canRenderCardImage ? buildResultCard : undefined}
        />
      </BottomSheet>
    </View>
  );
}
