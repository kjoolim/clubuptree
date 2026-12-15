import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { imagePicker } from '../../../lib/platform';
import type { PickedImage } from '../../../lib/platform';
import { Banner } from '../../../ui/Banner';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { Chip } from '../../../ui/Chip';
import { useTheme } from '../../../ui/theme';
import { tabularNums } from '../../../ui/tokens';
import { formatAmountComma, parseAmountDigits } from '../amountFormat';
import {
  attachEventItemReceipt,
  ensureReceiptAlbum,
  listEventItemReceipts,
  prepareReceiptOcrImage,
  recognizeReceipt,
  ReceiptOcrError,
  uploadReceiptProofs,
  type EventItemReceipt,
  type ReceiptOcrResult,
} from '../receiptOcrApi';

type Props = {
  itemId: string;
  eventId: string;
  clubId: string;
  canEdit: boolean;
  busy: boolean;
  onApplyTotal: (total: number) => void;
  onNotice: (msg: string) => void;
  onError: () => void;
};

/** CLU-186 PR5: 영수증 촬영·OCR·총액 반영·증빙 첨부 */
export function ReceiptPanel({
  itemId,
  eventId,
  clubId,
  canEdit,
  busy,
  onApplyTotal,
  onNotice,
  onError,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const [receipts, setReceipts] = useState<EventItemReceipt[]>([]);
  const [quality, setQuality] = useState<'standard' | 'high'>('standard');
  const [localBusy, setLocalBusy] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [preview, setPreview] = useState<ReceiptOcrResult | null>(null);
  const [editTotal, setEditTotal] = useState('');
  const [pendingPicked, setPendingPicked] = useState<PickedImage[]>([]);
  const [pendingOcr, setPendingOcr] = useState<ReceiptOcrResult | null>(null);

  const load = useCallback(async () => {
    try {
      setReceipts(await listEventItemReceipts(itemId));
    } catch {
      /* 참석자 아니면 목록 비움 */
      setReceipts([]);
    }
  }, [itemId]);

  useEffect(() => {
    void load();
  }, [load]);

  const working = busy || localBusy;
  const slotsLeft = Math.max(0, 3 - receipts.length);

  async function ensureAlbum(): Promise<string> {
    if (!user?.id) throw new ReceiptOcrError('UNAUTHORIZED');
    return ensureReceiptAlbum({
      clubId,
      eventId,
      userId: user.id,
      title: t('settlement.receipt.albumTitle'),
    });
  }

  async function blobFromPicked(picked: PickedImage): Promise<Blob> {
    if (typeof picked.source === 'string') {
      return (await fetch(picked.source)).blob();
    }
    return picked.source;
  }

  /** 사진만 첨부(증빙) — OCR 없음 */
  async function attachPhotosOnly(picked: PickedImage[]) {
    const albumId = await ensureAlbum();
    const mediaIds = await uploadReceiptProofs({ clubId, albumId, picked });
    for (const mid of mediaIds) {
      await attachEventItemReceipt(itemId, mid, null);
    }
  }

  async function pickAndAttach(opts: { withOcr: boolean }) {
    if (!canEdit || slotsLeft <= 0) return;
    setLocalBusy(true);
    try {
      const picked = await imagePicker.pickImages(slotsLeft);
      if (!picked.length) return;

      if (!opts.withOcr) {
        await attachPhotosOnly(picked);
        onNotice(t('settlement.receipt.attachedOnly'));
        await load();
        return;
      }

      // 스펙: 선택 → 인식 확인 시트 → 총액 반영 시 업로드+attach
      const first = picked[0];
      if (!first) return;
      const image = await prepareReceiptOcrImage(await blobFromPicked(first), quality);
      try {
        const result = await recognizeReceipt({
          itemId,
          clubId,
          images: [image],
        });
        setPendingPicked(picked);
        setPendingOcr(result);
        setPreview(result);
        setEditTotal(result.total != null ? formatAmountComma(result.total) : '');
        setSheetOpen(true);
      } catch (e) {
        if (e instanceof ReceiptOcrError && e.code === 'OCR_NOT_CONFIGURED') {
          await attachPhotosOnly(picked);
          onNotice(t('settlement.receipt.ocrUnavailable'));
          await load();
          return;
        }
        throw e;
      }
    } catch {
      onError();
    } finally {
      setLocalBusy(false);
    }
  }

  async function confirmApply() {
    const total = parseAmountDigits(editTotal);
    setLocalBusy(true);
    try {
      const ocr = pendingOcr
        ? { ...pendingOcr, total: total || pendingOcr.total }
        : null;
      if (pendingPicked.length > 0) {
        const albumId = await ensureAlbum();
        const mediaIds = await uploadReceiptProofs({
          clubId,
          albumId,
          picked: pendingPicked,
        });
        for (const mid of mediaIds) {
          await attachEventItemReceipt(itemId, mid, ocr);
        }
      }
      if (total > 0) onApplyTotal(total);
      onNotice(t('settlement.receipt.applied'));
      setSheetOpen(false);
      setPreview(null);
      setPendingPicked([]);
      setPendingOcr(null);
      await load();
    } catch {
      onError();
    } finally {
      setLocalBusy(false);
    }
  }

  const hintStyle = { ...theme.text.caption, color: theme.colors.inkMuted } as const;

  return (
    <View style={{ gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
        {t('settlement.receipt.title')}
      </Text>
      <Text style={hintStyle}>{t('settlement.receipt.hint')}</Text>

      {canEdit ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          <Chip
            label={t('settlement.receipt.quality.standard')}
            selected={quality === 'standard'}
            onPress={() => setQuality('standard')}
          />
          <Chip
            label={t('settlement.receipt.quality.high')}
            selected={quality === 'high'}
            onPress={() => setQuality('high')}
          />
        </View>
      ) : null}

      {receipts.length === 0 ? (
        <Text style={hintStyle}>{t('settlement.receipt.empty')}</Text>
      ) : (
        <View style={{ gap: theme.space[2] }}>
          {receipts.map((r, i) => (
            <Text key={r.id} style={{ ...theme.text.body, color: theme.colors.ink }}>
              {t('settlement.receipt.thumb', { n: i + 1 })}
            </Text>
          ))}
        </View>
      )}

      {canEdit && slotsLeft > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Button
            label={t('settlement.receipt.scan')}
            disabled={working}
            onPress={() => void pickAndAttach({ withOcr: true })}
            accessibilityLabel={t('settlement.receipt.scan')}
          />
          <Button
            label={t('settlement.receipt.attachOnly')}
            variant="secondary"
            disabled={working}
            onPress={() => void pickAndAttach({ withOcr: false })}
            accessibilityLabel={t('settlement.receipt.attachOnly')}
          />
        </View>
      ) : null}

      {sheetOpen && preview ? (
        <BottomSheet
          visible
          title={t('settlement.receipt.confirmTitle')}
          closeLabel={t('settlement.receipt.cancel')}
          onClose={() => {
            setSheetOpen(false);
            setPreview(null);
            setPendingPicked([]);
            setPendingOcr(null);
          }}
        >
          <View style={{ gap: theme.space[3] }}>
            {preview.needs_review ? (
              <Banner tone="warning" message={t('settlement.receipt.needsReview')} />
            ) : null}
            <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
              {t('settlement.receipt.store', {
                name: preview.store_name ?? t('settlement.receipt.unknown'),
              })}
            </Text>
            <Text style={hintStyle}>
              {t('settlement.receipt.date', {
                date: preview.date ?? t('settlement.receipt.unknown'),
              })}
            </Text>
            {(preview.items ?? []).slice(0, 8).map((it, idx) => (
              <Text key={`${it.name}-${idx}`} style={hintStyle}>
                {it.name}
                {it.qty != null ? ` ×${it.qty}` : ''}
                {it.amount != null ? ` · ${formatAmountComma(it.amount)}원` : ''}
              </Text>
            ))}
            <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
              {t('settlement.receipt.total')}
            </Text>
            <TextInput
              value={editTotal}
              onChangeText={setEditTotal}
              keyboardType="number-pad"
              accessibilityLabel={t('settlement.receipt.total')}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.lineSoft,
                borderRadius: theme.radius.sm,
                paddingHorizontal: theme.space[3],
                minHeight: theme.size.touchMin,
                ...theme.text.body,
                color: theme.colors.ink,
                ...tabularNums,
              }}
            />
            <Button
              label={t('settlement.receipt.applyTotal')}
              disabled={working}
              onPress={() => void confirmApply()}
              accessibilityLabel={t('settlement.receipt.applyTotal')}
            />
          </View>
        </BottomSheet>
      ) : null}
    </View>
  );
}
