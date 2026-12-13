/** 브라우저(웹앱)에서 호출하는 Edge Functions용 CORS. Origin 하드코딩 금지. */
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function corsPreflightResponse(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * OPTIONS → 204 CORS, POST 외 → 405(+CORS). POST면 null(본 처리로 진행).
 * 웹앱에서 호출하는 함수 진입부에 사용.
 */
export function gateBrowserPost(req: Request): Response | null {
  if (req.method === 'OPTIONS') return corsPreflightResponse();
  if (req.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
  return null;
}
