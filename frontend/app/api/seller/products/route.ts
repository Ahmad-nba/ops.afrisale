import {
  csrfFailure,
  errorResponse,
  PayloadTooLargeError,
  readLimitedBody,
  readSessionCredential,
  relayResponse,
  requestLimits,
  sessionRequest,
  validateProductForm,
} from "@/lib/seller/bff";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const csrfError = csrfFailure(request);
  if (csrfError) return csrfError;
  if (!readSessionCredential(request)) {
    return errorResponse("Seller session is missing or expired.", 401);
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return errorResponse("Product upload must use multipart/form-data.", 415);
  }

  let bytes: Uint8Array;
  try {
    bytes = await readLimitedBody(request, requestLimits.product);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return errorResponse("Product upload exceeds the 10 MB limit.", 413);
    }
    return errorResponse("Invalid product upload.", 400);
  }

  let form: FormData;
  try {
    form = await new Request("http://localhost", {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: bytes,
    }).formData();
  } catch {
    return errorResponse("Invalid multipart product upload.", 400);
  }
  const validationError = validateProductForm(form);
  if (validationError) return errorResponse(validationError, 400);

  const upstream = await sessionRequest(
    request,
    "/api/seller/products",
    "POST",
    bytes,
    contentType,
  );
  return relayResponse(upstream, true);
}
