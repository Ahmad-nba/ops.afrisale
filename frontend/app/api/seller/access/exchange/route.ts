import {
  backendRequest,
  csrfFailure,
  errorResponse,
  PayloadTooLargeError,
  readLimitedBody,
  requestLimits,
  setSessionCookie,
} from "@/lib/seller/bff";

export const runtime = "nodejs";

const CREDENTIAL_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export async function POST(request: Request): Promise<Response> {
  const csrfError = csrfFailure(request);
  if (csrfError) return csrfError;

  const secret = process.env.SELLER_BFF_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    return errorResponse("Seller access is not configured on the server.", 503);
  }

  let bytes: Uint8Array;
  try {
    bytes = await readLimitedBody(request, requestLimits.json);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return errorResponse("Request body exceeds the allowed size.", 413);
    }
    return errorResponse("Invalid request body.", 400);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return errorResponse("Invalid JSON request body.", 400);
  }

  const credential =
    payload && typeof payload === "object" && "credential" in payload
      ? (payload as { credential?: unknown }).credential
      : null;
  if (typeof credential !== "string" || !CREDENTIAL_PATTERN.test(credential)) {
    return errorResponse("Invalid or expired seller access link.", 400);
  }

  const upstream = await backendRequest("/api/seller/access/exchange", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Seller-BFF-Secret": secret,
    },
    body: JSON.stringify({ credential }),
  });
  if (!upstream.ok) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store",
        ...(upstream.headers.get("retry-after")
          ? { "Retry-After": upstream.headers.get("retry-after") as string }
          : {}),
      },
    });
  }

  let result: unknown;
  try {
    result = await upstream.json();
  } catch {
    return errorResponse("Backend returned an invalid exchange response.", 502);
  }

  if (
    !result ||
    typeof result !== "object" ||
    !("seller_id" in result) ||
    !Number.isSafeInteger((result as { seller_id: unknown }).seller_id) ||
    !("session_credential" in result) ||
    typeof (result as { session_credential: unknown }).session_credential !== "string" ||
    !CREDENTIAL_PATTERN.test((result as { session_credential: string }).session_credential) ||
    !("expires_at" in result) ||
    typeof (result as { expires_at: unknown }).expires_at !== "string" ||
    !Number.isFinite(Date.parse((result as { expires_at: string }).expires_at))
  ) {
    return errorResponse("Backend returned an invalid exchange response.", 502);
  }

  const response = Response.json(
    { success: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  return setSessionCookie(
    response,
    (result as { session_credential: string }).session_credential,
  );
}
