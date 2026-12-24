/**
 * Same-origin client for seller operations. Authentication is held by the
 * HttpOnly cookie managed by the Next.js BFF.
 */

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isConflict(): boolean {
    return this.status === 409;
  }
}

export type ApiOptions = Omit<RequestInit, "cache">;

export async function callApi<T>(
  path: string,
  opts: ApiOptions = {},
): Promise<T> {
  const headers = new Headers(opts.headers);
  headers.set("Accept", "application/json");
  const method = (opts.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers.set("X-Afrisale-Request", "seller-bff");
  }
  const response = await fetch(path, {
    ...opts,
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    if (
      response.status === 401 &&
      path !== "/api/seller/session" &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new CustomEvent("afrisale:seller-session-expired"));
    }
    let detail = "";
    try {
      const data = await response.json();
      detail = (data && (data.detail || data.message)) || "";
    } catch {
      detail = await response.text().catch(() => "");
    }
    const message =
      detail || `${response.status} ${response.statusText || "Request failed"}`;
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export interface SellerSession {
  seller_id: number;
  display_name: string;
  session_expires_at: string | null;
}

export function exchangeSellerAccess(credential: string): Promise<{ success: boolean }> {
  return callApi("/api/seller/access/exchange", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential }),
  });
}

export function getSellerSession(): Promise<SellerSession> {
  return callApi<SellerSession>("/api/seller/session");
}

export function logoutSeller(): Promise<void> {
  return callApi<void>("/api/seller/logout", { method: "POST" });
}

export interface CatalogueItem {
  id: number;
  name: string;
  description: string;
  price: number;
  stock_total: number;
  stock_label: "in" | "low" | "out";
  variants_count: number;
  image_url: string;
  image_gcs_uri: string;
}

export interface OrderItem {
  product_name: string;
  size: string;
  color: string;
  quantity: number;
  unit_price: number;
}

export interface SellerOrder {
  id: number;
  buyer_name: string;
  phone: string;
  delivery_location: string;
  items: OrderItem[];
  total_price: number;
  status: string;
}

export function getCatalogue(): Promise<CatalogueItem[]> {
  return callApi<CatalogueItem[]>("/api/seller/catalogue");
}

export function getOrders(): Promise<SellerOrder[]> {
  return callApi<SellerOrder[]>("/api/seller/orders");
}

export function completeOrder(orderId: number): Promise<SellerOrder> {
  return callApi<SellerOrder>(`/api/seller/orders/${orderId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "completed" }),
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export function createProduct(form: FormData): Promise<{
  id: number;
  name: string;
  variant_id: number;
  price: number;
  stock_quantity: number;
  image_url?: string;
  image_error?: string;
}> {
  return callApi("/api/seller/products", {
    method: "POST",
    body: form,
  });
}
