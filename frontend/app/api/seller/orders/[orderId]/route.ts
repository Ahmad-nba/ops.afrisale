import {
  csrfFailure,
  errorResponse,
  PayloadTooLargeError,
  readLimitedBody,
  relayResponse,
  sessionRequest,
} from "@/lib/seller/bff";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
): Promise<Response> {
  const csrfError = csrfFailure(request);
  if (csrfError) return csrfError;

  const { orderId: rawOrderId } = await context.params;
  const orderId = Number(rawOrderId);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return errorResponse("Invalid order ID.", 400);
  }

  let bytes: Uint8Array;
  try {
    bytes = await readLimitedBody(request, 1024);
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
  if (
    !payload ||
    typeof payload !== "object" ||
    !("status" in payload) ||
    (payload as { status: unknown }).status !== "completed"
  ) {
    return errorResponse("Order status must be completed.", 400);
  }

  const upstream = await sessionRequest(
    request,
    `/api/seller/orders/${orderId}`,
    "PATCH",
    bytes,
    "application/json",
  );
  return relayResponse(upstream, true);
}
