import { KakaoAuthCallback } from "@/components/KakaoAuthCallback";
import { getMessages } from "@/lib/i18n";

type Search = { code?: string; state?: string; error?: string };

/** 카카오 Redirect URI (WEB-08). origin은 런타임 window.location — 하드코딩 금지 */
export default async function KakaoCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  return (
    <KakaoAuthCallback
      locale="ko"
      messages={getMessages("ko")}
      code={params.code}
      state={params.state}
      error={params.error}
    />
  );
}
