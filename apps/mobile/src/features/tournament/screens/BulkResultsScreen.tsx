import {
  bulkExcelSavableRows,
  mapOcrRowsToBulkPreview,
  reclassifyBulkPreviewRow,
  type BulkExcelPreviewRow,
  type BulkExcelRosterMember,
} from '@clubuptree/core';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { imagePicker } from '../../../lib/platform';
import { useClubStore } from '../../club/clubStore';
import { listClubMembers } from '../../club/membersApi';
import { getEventDetail } from '../../events/rsvpApi';
import {
  type BulkGolfMatchPayload,
  listEventGolfScores,
  submitBulkResults,
  submitBulkScorecard,
} from '../api';
import { downloadBulkExcelTemplate, parseBulkExcelFile, pickExcelFile } from '../bulkExcelFile';
import { loadOcrQualityOption, saveOcrQualityOption } from '../ocrQualityPrefs';
import {
  prepareOcrImage,
  recognizeScorecardPhotos,
  ScorecardOcrError,
  type OcrQualityOption,
} from '../scorecardOcrApi';

type Mode = 'excel' | 'photo' | 'totals';
type TotalsRow = { user_id: string; name: string; gross: string; is_placeholder: boolean };

function defaultPar(holes: 9 | 18) {
  return holes === 18 ? 72 : 36;
}

function parseGross(value: string): number | null {
  if (!value.trim().length) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function statusTone(
  status: BulkExcelPreviewRow['status'],
): 'ok' | 'warn' | 'danger' {
  if (status === 'ok') return 'ok';
  if (status === 'name_confirm' || status === 'needs_review') return 'warn';
  return 'danger';
}

export function BulkResultsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubRole = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.role);
  const isAdmin = clubRole === 'owner' || clubRole === 'admin';

  const [mode, setMode] = useState<Mode>('excel');
  const [title, setTitle] = useState('');
  const [roster, setRoster] = useState<BulkExcelRosterMember[]>([]);
  const [rows, setRows] = useState<TotalsRow[]>([]);
  const [roundKind, setRoundKind] = useState<'screen' | 'field'>('screen');
  const [courseName, setCourseName] = useState('');
  const [holes, setHoles] = useState<9 | 18>(18);
  const [par, setPar] = useState('72');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [ocrErrorKey, setOcrErrorKey] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [preview, setPreview] = useState<BulkExcelPreviewRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [ocrQuality, setOcrQuality] = useState<OcrQualityOption>('standard');
  const [pendingPhotos, setPendingPhotos] = useState<{ blob: Blob; uri: string }[]>([]);

  const reload = useCallback(async () => {
    if (!id) return;
    const detail = await getEventDetail(id);
    const members = await listClubMembers(detail.event.club_id).catch(() => []);
    const placeholders = new Set(members.filter((m) => m.is_placeholder).map((m) => m.user_id));
    setTitle(detail.event.title);
    if (detail.event.course_name) setCourseName(detail.event.course_name);
    if (detail.event.round_kind === 'screen' || detail.event.round_kind === 'field') {
      setRoundKind(detail.event.round_kind);
    }
    const baseRoster: BulkExcelRosterMember[] = detail.going.map((g) => ({
      userId: g.user_id,
      name: g.name,
    }));
    setRoster(baseRoster);
    const base: TotalsRow[] = detail.going.map((g) => ({
      user_id: g.user_id,
      name: g.name,
      gross: '',
      is_placeholder: placeholders.has(g.user_id),
    }));
    const existing = await listEventGolfScores(id).catch(() => []);
    const byUser = new Map(existing.map((e) => [e.user_id, String(e.gross)]));
    setRows(
      base.map((r) => ({
        ...r,
        gross: byUser.get(r.user_id) ?? r.gross,
      })),
    );
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setErrorKey('load'));
  }, [reload]);

  useEffect(() => {
    void loadOcrQualityOption().then(setOcrQuality);
  }, []);

  useEffect(() => {
    return () => {
      for (const p of pendingPhotos) {
        if (p.uri.startsWith('blob:')) URL.revokeObjectURL(p.uri);
      }
    };
  }, [pendingPhotos]);

  const entries = useMemo(() => {
    const out: { user_id: string; gross: number }[] = [];
    for (const r of rows) {
      const g = parseGross(r.gross);
      if (g != null) out.push({ user_id: r.user_id, gross: g });
    }
    return out;
  }, [rows]);

  const missingCount = useMemo(
    () => rows.filter((r) => !r.gross.trim().length).length,
    [rows],
  );

  const savablePreview = useMemo(() => bulkExcelSavableRows(preview), [preview]);

  const canSubmitTotals =
    isAdmin && courseName.trim().length > 0 && entries.length > 0 && !busy;

  const canSubmitPreview =
    isAdmin &&
    courseName.trim().length > 0 &&
    savablePreview.length > 0 &&
    !busy &&
    (mode === 'excel' || mode === 'photo');

  async function saveTotals() {
    if (!id || !canSubmitTotals) return;
    setBusy(true);
    setErrorKey(null);
    setSavedCount(null);
    try {
      const playedAt = new Date().toISOString();
      const parN = Number(par) || defaultPar(holes);
      const matches: BulkGolfMatchPayload[] = entries.map((e) => ({
        played_at: playedAt,
        round_kind: roundKind,
        course_name: courseName.trim(),
        holes,
        par: parN,
        scores: [e],
        idempotency_key: globalThis.crypto?.randomUUID?.() ?? `${id}-${e.user_id}-${Date.now()}`,
      }));
      const ids = await submitBulkResults(id, matches);
      setSavedCount(ids.length);
      await reload();
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'FORBIDDEN') setErrorKey('forbidden');
      else if (name === 'VALIDATION_FAILED') setErrorKey('validation');
      else setErrorKey('save');
    } finally {
      setBusy(false);
    }
  }

  async function savePreview(overwrite: boolean) {
    if (!id || !canSubmitPreview) return;
    setBusy(true);
    setErrorKey(null);
    setSavedCount(null);
    try {
      const parN = Number(par) || defaultPar(holes);
      const result = await submitBulkScorecard(id, {
        round_kind: roundKind,
        course_name: courseName.trim(),
        holes,
        par: parN,
        overwrite,
        played_at: new Date().toISOString(),
        rows: savablePreview.map((r) => ({
          user_id: r.userId!,
          gross: r.gross!,
          hole_scores: r.holeScores,
        })),
      });
      setSavedCount(result.match_ids.length);
      setPreview([]);
      await reload();
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'NEED_OVERWRITE') {
        Alert.alert(
          t('tournament.bulk.overwriteTitle'),
          t('tournament.bulk.overwriteBody'),
          [
            { text: t('tournament.bulk.overwriteCancel'), style: 'cancel' },
            {
              text: t('tournament.bulk.overwriteConfirm'),
              style: 'destructive',
              onPress: () => void savePreview(true),
            },
          ],
        );
      } else if (name === 'FORBIDDEN') setErrorKey('forbidden');
      else if (name === 'VALIDATION_FAILED') setErrorKey('validation');
      else setErrorKey('save');
    } finally {
      setBusy(false);
    }
  }

  function onDownloadTemplate() {
    setErrorKey(null);
    try {
      const pars = Array.from({ length: holes }, () => Math.round(defaultPar(holes) / holes));
      downloadBulkExcelTemplate(roster, {
        holes,
        holePars: pars,
        frontCourseName: courseName.trim() || undefined,
      });
    } catch {
      setErrorKey('webOnly');
    }
  }

  async function onPickExcel() {
    setParseError(null);
    setErrorKey(null);
    const file = await pickExcelFile();
    if (!file) return;
    try {
      const parsed = await parseBulkExcelFile(file, roster, holes);
      if (!parsed.ok) {
        setParseError(parsed.reason);
        setPreview([]);
        return;
      }
      setPreview(parsed.rows);
      if (parsed.holePars.every((p) => p != null)) {
        const sum = parsed.holePars.reduce<number>((a, b) => a + (b ?? 0), 0);
        if (sum > 0) setPar(String(sum));
      }
    } catch {
      setParseError('unreadable');
      setPreview([]);
    }
  }

  function mapOcrError(e: unknown) {
    if (e instanceof ScorecardOcrError) {
      const code = e.name;
      if (code === 'RATE_LIMITED') setOcrErrorKey('rateLimited');
      else if (code === 'TIMEOUT') setOcrErrorKey('timeout');
      else if (code === 'OCR_NOT_CONFIGURED') setOcrErrorKey('notConfigured');
      else if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED') setOcrErrorKey('forbidden');
      else if (code === 'VALIDATION_FAILED') {
        setOcrErrorKey(e.message?.includes('tooLarge') ? 'tooLarge' : 'validation');
      } else setOcrErrorKey('failed');
    } else {
      setOcrErrorKey('failed');
    }
  }

  async function runOcrOnBlobs(blobs: Blob[], quality: OcrQualityOption) {
    if (!id || !blobs.length) return;
    setBusy(true);
    setOcrErrorKey(null);
    try {
      const images = [];
      for (const blob of blobs) {
        images.push(await prepareOcrImage(blob, quality));
      }
      const result = await recognizeScorecardPhotos({
        eventId: id,
        holes,
        courseName: courseName.trim() || undefined,
        attendees: roster.map((r) => ({ user_id: r.userId, name: r.name })),
        images,
        quality,
      });
      setPreview(mapOcrRowsToBulkPreview(result.rows, roster, holes));
    } catch (e) {
      mapOcrError(e);
      setPreview([]);
    } finally {
      setBusy(false);
    }
  }

  async function onPickPhotos() {
    setOcrErrorKey(null);
    setErrorKey(null);
    setParseError(null);
    if (!id) return;
    try {
      const picked = await imagePicker.pickImages(3);
      if (!picked.length) return;
      const next: { blob: Blob; uri: string }[] = [];
      for (const p of picked) {
        const source = p.source;
        const isBlob =
          typeof source === 'object' &&
          source != null &&
          typeof (source as Blob).arrayBuffer === 'function';
        if (!isBlob) {
          setOcrErrorKey('webOnly');
          return;
        }
        const blob = source as Blob;
        let uri = '';
        try {
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            uri = URL.createObjectURL(blob);
          }
        } catch {
          uri = '';
        }
        next.push({ blob, uri });
      }
      setPendingPhotos((prev) => {
        for (const old of prev) {
          if (old.uri.startsWith('blob:')) URL.revokeObjectURL(old.uri);
        }
        return next;
      });
      await runOcrOnBlobs(
        next.map((n) => n.blob),
        ocrQuality,
      );
    } catch (e) {
      mapOcrError(e);
      setPreview([]);
    }
  }

  function onOcrQualityChange(value: string) {
    const next = value === 'high' ? 'high' : 'standard';
    setOcrQuality(next);
    void saveOcrQualityOption(next);
    if (pendingPhotos.length) {
      void runOcrOnBlobs(
        pendingPhotos.map((p) => p.blob),
        next,
      );
    }
  }

  function pickMemberForRow(row: BulkExcelPreviewRow) {
    if (!roster.length) return;
    Alert.alert(
      t('tournament.bulk.ocr.pickMemberTitle'),
      row.name,
      [
        ...roster.map((m) => ({
          text: m.name,
          onPress: () => {
            setPreview((prev) =>
              prev.map((r) =>
                r.rowIndex === row.rowIndex
                  ? reclassifyBulkPreviewRow(
                      { ...r, userId: m.userId, name: m.name },
                      holes,
                      { markReviewed: true },
                    )
                  : r,
              ),
            );
          },
        })),
        { text: t('tournament.bulk.overwriteCancel'), style: 'cancel' },
      ],
    );
  }

  function updatePreviewGross(row: BulkExcelPreviewRow, value: string) {
    const n = parseGross(value);
    setPreview((prev) =>
      prev.map((r) =>
        r.rowIndex === row.rowIndex
          ? reclassifyBulkPreviewRow(
              { ...r, gross: n, holeScores: n != null && r.holeScores ? r.holeScores : r.holeScores },
              holes,
              { markReviewed: true },
            )
          : r,
      ),
    );
  }

  function confirmReview(row: BulkExcelPreviewRow) {
    setPreview((prev) =>
      prev.map((r) =>
        r.rowIndex === row.rowIndex
          ? reclassifyBulkPreviewRow(r, holes, { markReviewed: true })
          : r,
      ),
    );
  }

  function back() {
    goBackOrReplace((id ? `/event/${id}` : '/events') as Href);
  }

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t('tournament.bulk.title')}
          leading={{ kind: 'back', label: t('me.back'), onPress: back }}
        />
        <View style={{ flex: 1, padding: theme.space[4] }}>
          <Banner tone="info" message={t('tournament.bulk.adminOnly')} />
        </View>
      </View>
    );
  }

  const showMeta = mode === 'excel' || mode === 'photo' || mode === 'totals';
  const showPreview = (mode === 'excel' || mode === 'photo') && preview.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={title || t('tournament.bulk.title')}
        leading={{ kind: 'back', label: t('me.back'), onPress: back }}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: 120 }}
      >
        <SegmentedControl
          accessibilityLabel={t('tournament.bulk.tabsLabel')}
          value={mode}
          onChange={(v) => {
            setMode(v as Mode);
            setParseError(null);
            setOcrErrorKey(null);
          }}
          options={[
            { value: 'excel', label: t('tournament.bulk.tabExcel') },
            { value: 'photo', label: t('tournament.bulk.tabPhoto') },
            { value: 'totals', label: t('tournament.bulk.tabTotals') },
          ]}
        />

        {errorKey ? (
          <Banner tone="danger" message={t(`tournament.bulk.error.${errorKey}` as const)} />
        ) : null}
        {savedCount != null ? (
          <Banner tone="info" message={t('tournament.bulk.saved', { count: savedCount })} />
        ) : null}

        {showMeta ? (
          <>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t('tournament.bulk.roundKind')}
            </Text>
            <SegmentedControl
              value={roundKind}
              onChange={(v) => setRoundKind(v as 'screen' | 'field')}
              options={[
                { value: 'screen', label: t('golf.kind.screen') },
                { value: 'field', label: t('golf.kind.field') },
              ]}
            />

            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t('tournament.bulk.course')}
            </Text>
            <TextInput
              value={courseName}
              onChangeText={setCourseName}
              placeholder={t('tournament.bulk.coursePlaceholder')}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radius.md,
                padding: theme.space[3],
                fontFamily: fontFamily.regular,
                color: theme.colors.ink,
              }}
            />

            <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                  {t('tournament.bulk.holes')}
                </Text>
                <SegmentedControl
                  value={String(holes)}
                  onChange={(v) => {
                    const h = Number(v) as 9 | 18;
                    setHoles(h);
                    setPar(String(defaultPar(h)));
                  }}
                  options={[
                    { value: '9', label: '9' },
                    { value: '18', label: '18' },
                  ]}
                />
              </View>
              <View style={{ width: 88 }}>
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                  {t('tournament.bulk.par')}
                </Text>
                <TextInput
                  value={par}
                  onChangeText={setPar}
                  keyboardType="number-pad"
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
              </View>
            </View>
          </>
        ) : null}

        {mode === 'excel' ? (
          <View style={{ gap: theme.space[3] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.bulk.excelHint')}
            </Text>
            <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
              <Button
                label={t('tournament.bulk.downloadTemplate')}
                onPress={onDownloadTemplate}
                variant="secondary"
              />
              <Button
                label={t('tournament.bulk.uploadFile')}
                onPress={() => void onPickExcel()}
                variant="secondary"
              />
            </View>
            {parseError ? (
              <Banner
                tone="danger"
                message={t(`tournament.bulk.parseError.${parseError}` as const)}
              />
            ) : null}
          </View>
        ) : null}

        {mode === 'photo' ? (
          <View style={{ gap: theme.space[3] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.bulk.ocr.hint')}
            </Text>
            <Button
              label={t('tournament.bulk.ocr.pickPhotos')}
              onPress={() => void onPickPhotos()}
              variant="secondary"
              disabled={busy}
              loading={busy}
            />
            {pendingPhotos.length > 0 ? (
              <View style={{ gap: theme.space[2] }}>
                <ScrollView
                  horizontal
                  accessibilityLabel={t('tournament.bulk.ocr.photoPreviewLabel')}
                  style={{ maxHeight: 96 }}
                >
                  {pendingPhotos.map((p, i) =>
                    p.uri ? (
                      <Image
                        key={`${p.uri}-${i}`}
                        source={{ uri: p.uri }}
                        accessibilityLabel={t('tournament.bulk.ocr.photoPreviewItem', {
                          n: i + 1,
                        })}
                        style={{
                          width: 72,
                          height: 72,
                          marginRight: theme.space[2],
                          borderRadius: theme.radius.sm,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                    ) : null,
                  )}
                </ScrollView>
                <SegmentedControl
                  accessibilityLabel={t('tournament.bulk.ocr.qualitySegmentLabel')}
                  value={ocrQuality}
                  onChange={onOcrQualityChange}
                  disabled={busy}
                  options={[
                    {
                      value: 'standard',
                      label: t('tournament.bulk.ocr.qualityStandard'),
                    },
                    {
                      value: 'high',
                      label: t('tournament.bulk.ocr.qualityHigh'),
                    },
                  ]}
                />
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                  {t('tournament.bulk.ocr.qualityHint')}
                </Text>
              </View>
            ) : null}
            {ocrErrorKey ? (
              <Banner
                tone="danger"
                message={t(`tournament.bulk.ocr.error.${ocrErrorKey}` as const)}
              />
            ) : null}
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.bulk.ocr.noAutoSave')}
            </Text>
          </View>
        ) : null}

        {showPreview ? (
          <View style={{ gap: theme.space[2] }}>
            <View
              style={{
                flexDirection: 'row',
                borderBottomWidth: 1,
                borderColor: theme.colors.line,
                paddingBottom: theme.space[2],
              }}
            >
              <Text
                style={{ flex: 1, fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}
              >
                {t('tournament.bulk.colName')}
              </Text>
              <Text
                style={{
                  width: 56,
                  textAlign: 'right',
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.inkMuted,
                }}
              >
                {t('tournament.bulk.colGross')}
              </Text>
              <Text
                style={{
                  width: 72,
                  textAlign: 'right',
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.inkMuted,
                }}
              >
                {t('tournament.bulk.colStatus')}
              </Text>
            </View>
            {preview.map((row) => {
              const tone = statusTone(row.status);
              const color =
                tone === 'ok'
                  ? theme.colors.ink
                  : tone === 'warn'
                    ? theme.colors.warning
                    : theme.colors.danger;
              return (
                <View
                  key={`${row.rowIndex}-${row.name}`}
                  style={{ gap: theme.space[1], paddingVertical: theme.space[1] }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${row.name}, ${t('tournament.bulk.ocr.pickMemberTitle')}`}
                      onPress={() => pickMemberForRow(row)}
                      style={{ flex: 1, minHeight: theme.size.touchMin, justifyContent: 'center' }}
                    >
                      <Text
                        style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}
                        numberOfLines={1}
                      >
                        {row.name}
                      </Text>
                    </Pressable>
                    <TextInput
                      value={row.gross != null ? String(row.gross) : ''}
                      onChangeText={(v) => updatePreviewGross(row, v)}
                      keyboardType="number-pad"
                      accessibilityLabel={`${row.name} ${t('tournament.bulk.colGross')}`}
                      style={{
                        width: 56,
                        textAlign: 'right',
                        borderWidth: 1,
                        borderColor: theme.colors.line,
                        borderRadius: theme.radius.sm,
                        paddingVertical: theme.space[2],
                        paddingHorizontal: theme.space[1],
                        fontFamily: fontFamily.semibold,
                        color: theme.colors.ink,
                        minHeight: theme.size.touchMin,
                      }}
                    />
                    <Text
                      accessibilityLabel={t(`tournament.bulk.status.${row.status}`)}
                      style={{
                        width: 72,
                        textAlign: 'right',
                        fontFamily: fontFamily.semibold,
                        color,
                        fontSize: theme.text.caption.fontSize,
                      }}
                    >
                      {t(`tournament.bulk.status.${row.status}`)}
                    </Text>
                  </View>
                  {row.status === 'needs_review' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('tournament.bulk.ocr.markReviewed')}
                      onPress={() => confirmReview(row)}
                    >
                      <Text
                        style={{
                          fontFamily: fontFamily.semibold,
                          color: theme.colors.brandText,
                          fontSize: theme.text.caption.fontSize,
                        }}
                      >
                        {t('tournament.bulk.ocr.markReviewed')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.bulk.excelSavable', {
                ok: savablePreview.length,
                total: preview.length,
              })}
            </Text>
          </View>
        ) : null}

        {mode === 'totals' ? (
          <View style={{ gap: theme.space[3] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.bulk.hint')}
            </Text>
            {missingCount > 0 ? (
              <Banner
                tone="info"
                message={t('tournament.bulk.missing', { count: missingCount })}
              />
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                borderBottomWidth: 1,
                borderColor: theme.colors.line,
                paddingBottom: theme.space[2],
              }}
            >
              <Text
                style={{ flex: 1, fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}
              >
                {t('tournament.bulk.colName')}
              </Text>
              <Text
                style={{
                  width: 72,
                  textAlign: 'right',
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.inkMuted,
                }}
              >
                {t('tournament.bulk.colGross')}
              </Text>
            </View>
            {rows.map((row) => {
              const missing = !row.gross.trim().length;
              return (
                <View
                  key={row.user_id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
                >
                  <Text
                    style={{ flex: 1, fontFamily: fontFamily.regular, color: theme.colors.ink }}
                    accessibilityLabel={
                      row.is_placeholder
                        ? `${row.name}, ${t('roster.badgeNotJoined')}`
                        : row.name
                    }
                  >
                    {row.name}
                    {missing ? (
                      <Text style={{ color: theme.colors.inkMuted }}>
                        {' '}
                        ({t('tournament.bulk.missingLabel')})
                      </Text>
                    ) : null}
                  </Text>
                  {row.is_placeholder ? (
                    <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                  ) : null}
                  <TextInput
                    value={row.gross}
                    onChangeText={(v) =>
                      setRows((prev) =>
                        prev.map((r) => (r.user_id === row.user_id ? { ...r, gross: v } : r)),
                      )
                    }
                    keyboardType="number-pad"
                    placeholder="—"
                    accessibilityLabel={`${row.name} ${t('tournament.bulk.colGross')}`}
                    style={{
                      width: 72,
                      textAlign: 'right',
                      borderWidth: 1,
                      borderColor: missing ? theme.colors.warning : theme.colors.line,
                      borderRadius: theme.radius.sm,
                      paddingVertical: theme.space[2],
                      paddingHorizontal: theme.space[2],
                      fontFamily: fontFamily.semibold,
                      color: theme.colors.ink,
                    }}
                  />
                </View>
              );
            })}
          </View>
        ) : null}

        {id ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tournament.bulk.viewStandings')}
            onPress={() => router.push(`/tournament/${id}` as Href)}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
              {t('tournament.bulk.viewStandings')}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {mode === 'excel' || mode === 'photo' ? (
        <BottomActionBar
          hint={busy ? '…' : undefined}
          actions={[
            {
              label: t('tournament.bulk.submit'),
              onPress: () => void savePreview(false),
              variant: 'primary',
              disabled: !canSubmitPreview,
            },
          ]}
        />
      ) : null}
      {mode === 'totals' ? (
        <BottomActionBar
          hint={busy ? '…' : undefined}
          actions={[
            {
              label: t('tournament.bulk.submit'),
              onPress: () => void saveTotals(),
              variant: 'primary',
              disabled: !canSubmitTotals,
            },
          ]}
        />
      ) : null}
    </View>
  );
}
