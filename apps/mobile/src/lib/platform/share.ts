export type ShareCard = {
  title: string;
  description: string;
  url: string;
};

export async function shareInviteCard(card: ShareCard): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: card.title,
        text: card.description,
        url: card.url,
      });
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${card.title}\n${card.description}\n${card.url}`);
      return 'copied';
    }
    return 'failed';
  } catch {
    return 'failed';
  }
}
