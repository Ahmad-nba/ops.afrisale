import { relayResponse, sessionRequest } from "@/lib/seller/bff";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const upstream = await sessionRequest(request, "/api/seller/orders", "GET");
  return relayResponse(upstream, true);
}
