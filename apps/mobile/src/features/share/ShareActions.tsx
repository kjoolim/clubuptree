import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import {
  saveCardImage,
  shareCardImage,
  shareText,
  type CardImage,
  type ShareImageResult,
  type ShareTextResult,
} from '../../lib/platform/shareImage';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { useTheme } from '../../ui/theme';

type Props = {
  title: string;
  buildText: () => string;
  /** 이미지 카드를 못 만드는 플랫폼이면 undefined */
  buildCard?: () => CardImage;
};

type Outcome = ShareImageResult | ShareTextResult;

const OUTCOME_KEY: Partial<Record<Outcome, string>> = {
  shared: 'share.result.shared',
  copied: 'share.result.copied',
  downloaded: 'share.result.downloaded',
  unsupported: 'share.result.unsupported',
  failed: 'share.result.failed',
};

/** 카톡 공유 버튼 묶음: 이미지로 공유 · 이미지 저장 · 글 공유(못 하면 복사) */
export function ShareActions({ title, buildText, buildCard }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function run(action: () => Promise<Outcome>) {
    setBusy(true);
    setOutcome(null);
    try {
      setOutcome(await action());
    } finally {
      setBusy(false);
    }
  }

  const messageKey = outcome ? OUTCOME_KEY[outcome] : undefined;

  return (
    <View style={{ gap: theme.space[2] }}>
      {buildCard ? (
        <>
          <Button
            label={t('share.image')}
            size="lg"
            disabled={busy}
            onPress={() => void run(() => shareCardImage(buildCard()))}
          />
          <Button
            label={t('share.saveImage')}
            variant="secondary"
            disabled={busy}
            onPress={() => void run(() => saveCardImage(buildCard()))}
          />
        </>
      ) : null}
      <Button
        label={t('share.text')}
        variant={buildCard ? 'soft' : 'primary'}
        disabled={busy}
        onPress={() => void run(() => shareText(title, buildText()))}
      />
      {messageKey ? (
        <Banner tone={outcome === 'failed' ? 'danger' : 'info'} message={t(messageKey)} />
      ) : null}
    </View>
  );
}
