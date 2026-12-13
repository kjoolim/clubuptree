/** 웹 푸시 배너용 한국어 문구 (SW는 title/body만 표시). title_key는 인박스 i18n용으로 유지. */

const TITLE: Record<string, string> = {
  "notif.bm.called.title": "{{court_no}}번 코트로 와 주세요",
  "notif.bm.recall.title": "{{court_no}}번 코트, 아직이에요",
  "notif.bm.overtime.title": "경기가 길어진 것 같아요",
  "notif.bm.edited.title": "점수가 바뀌었어요",
  "notif.level.up.title": "레벨 {{level}} 달성",
  "notif.bylaws.amended.title": "회칙이 바뀌었어요",
  "notif.bylaws.voteOpened.title": "회칙 개정 투표가 열렸어요",
  "notif.bylaws.voteRejected.title": "회칙 개정안이 부결됐어요",
};

const BODY: Record<string, string> = {
  "notif.bm.called.body": "호출됐어요. 코트에서 시작해 주세요",
  "notif.bm.recall.body": "곧 다음 순서로 넘어가요. 서둘러 와 주세요",
  "notif.bm.overtime.body": "끝났으면 코트에서 끝을 눌러 주세요",
  "notif.bm.edited.body": "같이 친 경기가 수정됐어요. 확인해 주세요",
  "notif.level.up.body": "활동으로 레벨이 올랐어요",
  "notif.bylaws.amended.body": "v{{version_no}} 회칙을 확인하고 동의해 주세요",
  "notif.bylaws.voteOpened.body": "마감 전에 찬성·반대를 골라 주세요",
  "notif.bylaws.voteRejected.body": "이번 개정은 시행되지 않아요",
};

function fill(template: string, params: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => {
    const v = params[key];
    return v === undefined || v === null ? "" : String(v);
  });
}

export function resolvePushCopy(
  titleKey: string,
  bodyKey: string,
  params: Record<string, unknown>,
): { title: string; body: string } {
  const titleTpl = TITLE[titleKey];
  const bodyTpl = BODY[bodyKey];
  return {
    title: titleTpl ? fill(titleTpl, params) : "ClubUpTree",
    body: bodyTpl ? fill(bodyTpl, params) : "",
  };
}
