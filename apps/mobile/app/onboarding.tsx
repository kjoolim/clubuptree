import { Redirect, type Href } from 'expo-router';

/** 온보딩 3장은 로그인 한 화면으로 합쳤다 (T-010c). 예전 주소·홈 화면 바로가기는 로그인으로 보낸다 */
export default function OnboardingRoute() {
  return <Redirect href={'/login' as Href} />;
}
