/**
 * Turns the backend's overview numbers into the sentences shown on the page.
 * Pure functions: no React, no fetch.
 */

import { formatDateTime, formatMoney, formatRelativeTime } from "./format";
import type { AdminOverview, ServiceStatus } from "./types";

export interface AttentionItem {
  message: string;
  detail?: string;
  tone: "warning" | "danger";
}

const SERVICE_NAMES: Record<string, string> = {
  backend: "Backend",
  database: "Database",
  whatsapp: "WhatsApp",
  ai: "AI assistant",
  search: "Image search",
  photos: "Product photos",
  // Names used in failure records.
  api: "Backend",
  twilio: "WhatsApp",
  openrouter: "AI assistant",
  voyage: "Image search",
  r2: "Product photos",
};

export function serviceName(id: string): string {
  return SERVICE_NAMES[id] ?? id;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function serviceReason(service: ServiceStatus): string {
  const failedAt = service.last_failure_at
    ? `, latest ${formatRelativeTime(service.last_failure_at)}`
    : "";
  switch (service.reason) {
    case "working":
      if (service.answered_in_ms != null) return `Answered in ${service.answered_in_ms} ms`;
      return service.last_success_at
        ? `Last worked ${formatRelativeTime(service.last_success_at)}`
        : "Answering now";
    case "not_used_in_24h":
      return "Not used in the last 24 hours";
    case "last_attempt_failed":
      return `The latest attempt failed${failedAt}`;
    case "last_attempts_failed":
      return `The latest attempts all failed${failedAt}`;
    case "repeated_failures":
      return `${plural(service.failures_24h ?? 0, "failure", "failures")} in 24 hours${failedAt}`;
    case "not_configured":
      return "Not set up on the backend";
    case "not_answering":
      return "Not answering";
    case "database_down":
      return "Can't tell while the database is down";
    default:
      return service.reason.replace(/_/g, " ");
  }
}

export function attentionItems(data: AdminOverview): AttentionItem[] {
  const { orders_waiting, human_requests_not_sent, unsent_messages, services } = data.attention;
  const items: AttentionItem[] = [];

  if (human_requests_not_sent && human_requests_not_sent.count > 0) {
    items.push({
      message: `${plural(human_requests_not_sent.count, "request", "requests")} for a person did not reach the seller`,
      detail: human_requests_not_sent.last_at
        ? `Latest ${formatDateTime(human_requests_not_sent.last_at)}`
        : undefined,
      tone: "danger",
    });
  }
  if (orders_waiting.count > 0) {
    const oldest = orders_waiting.oldest;
    items.push({
      message: `${plural(orders_waiting.count, "order", "orders")} waiting for over 24 hours`,
      detail: oldest
        ? `Oldest: order ${oldest.order_id}, ${formatMoney(oldest.value, data.currency)}, placed ${formatDateTime(oldest.placed_at)}`
        : undefined,
      tone: "warning",
    });
  }
  if (unsent_messages.failed > 0) {
    items.push({
      message: `${plural(unsent_messages.failed, "message", "messages")} could not be sent`,
      detail: "Not accepted by WhatsApp after all retries",
      tone: "danger",
    });
  }
  if (unsent_messages.window_closed > 0) {
    items.push({
      message: `${plural(unsent_messages.window_closed, "order update", "order updates")} not sent to the customer`,
      detail: "WhatsApp only allows these within 24 hours of the customer's last message",
      tone: "warning",
    });
  }
  if (unsent_messages.retrying > 0) {
    items.push({
      message: `${plural(unsent_messages.retrying, "message is", "messages are")} being retried`,
      tone: "warning",
    });
  }
  for (const service of services) {
    items.push({
      message: `${serviceName(service.id)}: ${service.status.replace(/_/g, " ")}`,
      detail: serviceReason(service),
      tone: service.status === "down" ? "danger" : "warning",
    });
  }
  return items;
}
