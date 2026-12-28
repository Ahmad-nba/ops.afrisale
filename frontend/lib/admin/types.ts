/**
 * TypeScript contracts for the Operations Console.
 *
 * Shapes mirror the FastAPI responses:
 *   GET /api/admin/overview  -> AdminOverview
 *   GET /api/admin/system    -> AdminSystem
 *   GET /api/metrics         -> RuntimeMetrics
 *   GET /api/metrics/summary -> BusinessSummary
 *   GET /api/admin/me        -> AdminMe
 *
 * Fields are intentionally permissive (optional / index signatures) so a
 * malformed or partial backend response degrades gracefully in the UI rather
 * than crashing the dashboard.
 */

export interface DurationStat {
  count: number;
  avg_ms: number;
  max_ms: number;
  last_ms?: number;
}

export interface OutboundRecovery {
  pending: number;
  failed: number;
}

export interface RuntimeMetrics {
  counters: Record<string, number>;
  durations: Record<string, DurationStat>;
  outbound_recovery?: OutboundRecovery;
}

export interface ConversationCounts {
  total: number;
  successful: number;
  failed: number;
  escalated: number;
}

export interface OrderCounts {
  created: number;
  completed: number;
}

export interface CostSummary {
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
  cost_per_conversation_usd: number;
  daily_cost_usd: number;
}

export interface BusinessSummary {
  scope: string;
  conversations: ConversationCounts;
  orders: OrderCounts;
  latency_ms: Record<string, DurationStat>;
  cost: CostSummary;
  error?: string;
}

export interface AdminMe {
  email: string;
  authenticated: boolean;
}

export interface LoginResult {
  success: boolean;
  email: string;
}

// --- /api/admin pages --------------------------------------------------------
// Times are UTC ISO strings. null means "not known", never zero.

export interface ServiceStatus {
  id: string;
  status: "operational" | "degraded" | "down" | "unknown" | "not_configured" | string;
  reason: string;
  failures_24h?: number;
  last_success_at?: string | null;
  last_failure_at?: string | null;
  answered_in_ms?: number;
}

export interface UnsentMessages {
  failed: number;
  window_closed: number;
  retrying: number;
  last_failed_at: string | null;
}

export interface OverviewNumbers {
  orders: { placed: number; completed: number; value: number };
  customers: { total: number; new: number; returning: number };
  messages: {
    total: number;
    success: number;
    escalated: number;
    unclear: number;
    blocked: number;
    failed: number;
  };
  /** Missing until the backend that tracks the hand-off is deployed. */
  human_requests?: {
    total: number;
    sent_to_seller: number;
    not_sent: number;
    last_not_sent_at: string | null;
  };
  unsent: UnsentMessages;
  /** `complete` is false when some calls had no price: the real cost is higher. */
  ai_cost: { usd: number; complete: boolean };
}

export interface SellerRow {
  seller_id: number;
  name: string;
  active: boolean;
  pending_orders: number | null;
  last_used_dashboard_at: string | null;
  order_alerts: { total: number; accepted: number } | null;
}

export interface AdminOverview {
  generated_at: string;
  counting_since: string | null;
  currency: string;
  current: OverviewNumbers;
  previous: OverviewNumbers | null;
  pending_orders: number;
  attention: {
    orders_waiting: {
      count: number;
      oldest: {
        order_id: number;
        value: number;
        placed_at: string;
        waiting_seconds: number;
      } | null;
      without_date: number;
    };
    human_requests_not_sent?: { count: number; last_at: string | null };
    unsent_messages: UnsentMessages;
    services: ServiceStatus[];
  };
  services: ServiceStatus[];
  sellers: SellerRow[];
}

export interface FailureRow {
  at: string;
  service: string;
  reason?: string;
  code?: number | null;
  status?: number | null;
  route?: string;
}

export interface AdminSystem {
  services: ServiceStatus[];
  /** null when the database is down. */
  history: { latest_failures: FailureRow[] } | null;
}
