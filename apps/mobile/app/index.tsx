import { Redirect } from "expo-router";

/** SPA root → 홈 탭 (web.output: single / PWA start_url ".") */
export default function Index() {
  return <Redirect href="/home" />;
}
