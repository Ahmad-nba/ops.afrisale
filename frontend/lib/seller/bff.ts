import "server-only";

const SESSION_COOKIE = "__Host-afrisale_seller_session";
const DEVELOPMENT_COOKIE = "afrisale_seller_session_dev";
const MAX_JSON_BYTES = 16 * 1024;
const MAX_PRODUCT_BYTES = 10 * 1024 * 1024 + 128 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);
const CSRF_HEADER = "x-afrisale-request";
const CSRF_VALUE = "seller-bff";

export class PayloadTooLargeError extends Error {}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function cookieName(): string {
  return isProduction() ? SESSION_COOKIE : DEVELOPMENT_COOKIE;
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

export function errorResponse(detail: string, status: number): Response {
  return jsonResponse({ detail }, status);
}

export function csrfFailure(request: Request): Response | null {
  const configuredOrigin = process.env.SELLER_APP_ORIGIN;
  let expectedOrigin: string;

  try {
    if (!configuredOrigin && isProduction()) return errorResponse("Request origin is not configured.", 500);
    expectedOrigin = new URL(configuredOrigin || request.url).origin;
  } catch {
    return errorResponse("Request origin is not configured.", 500);
  }

  if (
    request.headers.get("origin") !== expectedOrigin ||
    request.headers.get(CSRF_HEADER) !== CSRF_VALUE
  ) {
    return errorResponse("Cross-origin request rejected.", 403);
  }

  return null;
}

export async function readLimitedBody(
  request: Request,
  limit: number,
): Promise<Uint8Array> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader !== null) {
    const length = Number(lengthHeader);
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new Error("Invalid Content-Length.");
    }
    if (length > limit) throw new PayloadTooLargeError();
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export function readSessionCredential(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const wanted = `${cookieName()}=`;
  for (const item of cookieHeader.split(";")) {
    const value = item.trim();
    if (value.startsWith(wanted)) {
      const credential = value.slice(wanted.length);
      return /^[A-Za-z0-9_-]{43}$/.test(credential) ? credential : null;
    }
  }
  return null;
}

function cookieHeader(credential: string, maxAge: number): string {
  const attributes = [
    `${cookieName()}=${credential}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isProduction()) attributes.push("Secure");
  return attributes.join("; ");
}

export function setSessionCookie(response: Response, credential: string): Response {
  response.headers.append("Set-Cookie", cookieHeader(credential, 3600));
  return response;
}

export function clearSessionCookie(response: Response): Response {
  response.headers.append(
    "Set-Cookie",
    `${cookieHeader("", 0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
  return response;
}

function apiBase(): string {
  const base =
    process.env.SELLER_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8000";
  return base.replace(/\/$/, "");
}

export async function backendRequest(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    return await fetch(`${apiBase()}${path}`, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    return errorResponse(
      controller.signal.aborted ? "Backend request timed out." : "Backend is unavailable.",
      controller.signal.aborted ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function relayResponse(upstream: Response, clearCookieOnUnauthorized = false): Response {
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  const retryAfter = upstream.headers.get("retry-after");
  if (contentType) headers.set("Content-Type", contentType);
  if (retryAfter) headers.set("Retry-After", retryAfter);
  headers.set("Cache-Control", "no-store");

  const body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const response = new Response(body, { status: upstream.status, headers });
  if (clearCookieOnUnauthorized && upstream.status === 401) {
    clearSessionCookie(response);
  }
  return response;
}

export function unauthorizedResponse(): Response {
  return errorResponse("Seller session is missing or expired.", 401);
}

export function sessionRequest(
  request: Request,
  path: string,
  method: string,
  body?: BodyInit,
  contentType?: string,
): Promise<Response> | Response {
  const credential = readSessionCredential(request);
  if (!credential) return unauthorizedResponse();

  const headers = new Headers({
    Accept: "application/json",
    Authorization: `Bearer ${credential}`,
  });
  if (contentType) headers.set("Content-Type", contentType);
  return backendRequest(path, { method, headers, body });
}

export function validateProductForm(form: FormData): string | null {
  const name = form.get("name");
  const price = form.get("price");
  const stock = form.get("stock_quantity");
  const description = form.get("description");

  if (typeof name !== "string" || !name.trim() || name.length > 200) {
    return "Product name is required and must be at most 200 characters.";
  }
  if (
    typeof price !== "string" ||
    !Number.isFinite(Number(price)) ||
    Number(price) < 0 ||
    !Number.isSafeInteger(Number(price))
  ) {
    return "Product price must be a non-negative whole number.";
  }
  if (
    typeof stock !== "string" ||
    !/^\d+$/.test(stock) ||
    !Number.isSafeInteger(Number(stock))
  ) {
    return "Stock quantity must be a non-negative integer.";
  }
  if (typeof description === "string" && description.length > 1000) {
    return "Product description must be at most 1000 characters.";
  }

  const image = form.get("image");
  if (image && typeof image !== "string" && image.size > 0) {
    if (image.size > MAX_IMAGE_BYTES) return "Product image exceeds the 10 MB limit.";
    if (!IMAGE_TYPES.has(image.type)) return "Unsupported product image type.";
  }

  return null;
}

export const requestLimits = {
  json: MAX_JSON_BYTES,
  product: MAX_PRODUCT_BYTES,
};
