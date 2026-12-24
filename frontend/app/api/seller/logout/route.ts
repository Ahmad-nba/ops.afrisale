import {
  clearSessionCookie,
  csrfFailure,
  relayResponse,
  readSessionCredential,
  sessionRequest,
} from "@/lib/seller/bff";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const csrfError = csrfFailure(request);
  if (csrfError) return csrfError;

  if (!readSessionCredential(request)) {
    return clearSessionCookie(new Response(null, { status: 204 }));
  }

  const upstream = await sessionRequest(request, "/api/seller/logout", "POST");
  const response =
    upstream.status === 401
      ? new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
      : relayResponse(upstream);
  return clearSessionCookie(response);
}
