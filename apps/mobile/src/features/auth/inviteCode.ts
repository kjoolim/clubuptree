const CODE = /^[A-Za-z0-9]{6}$/;

/** 붙여 넣은 초대 링크(`…/invite/ABC123`, `…/i/ABC123`) 또는 6자리 초대코드에서 코드를 꺼낸다 (FR-A02) */
export function parseInviteCode(input: string): string | null {
  const text = input.trim();
  if (CODE.test(text)) return text;
  const match = /\/(?:invite|i)\/([A-Za-z0-9]{6})(?:[/?#]|$)/.exec(text);
  return match?.[1] ?? null;
}
