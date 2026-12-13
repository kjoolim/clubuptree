import { Redirect } from "expo-router";

/** 홈 갤러리 CTA·옛 경로 → 앨범 목록 */
export default function AlbumIndexRedirect() {
  return <Redirect href="/albums" />;
}
