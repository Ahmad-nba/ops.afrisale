"use client";

import { CardGrid, DashboardSection } from "@/components/admin/DashboardSection";
import { PollingBanner } from "@/components/admin/ErrorBanner";
import { HealthIndicator } from "@/components/admin/HealthIndicator";
import { LoadingSkeleton } from "@/components/admin/LoadingSkeleton";
import { MetricCard } from "@/components/admin/MetricCard";
import { MetricTable, type Column } from "@/components/admin/MetricTable";
import { RefreshButton } from "@/components/admin/RefreshButton";
import { StatusBadge, toneForCount } from "@/components/admin/StatusBadge";
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  formatRelativeTime,
  formatUsd,
} from "@/lib/admin/format";
import { useOverview } from "@/lib/admin/hooks";
import { attentionItems, serviceName, serviceReason } from "@/lib/admin/overview";
import type { AdminOverview, OverviewNumbers, SellerRow } from "@/lib/admin/types";

const SELLER_COLUMNS: Column<SellerRow>[] = [
  { key: "name", header: "Shop", render: (r) => r.name || `Seller ${r.seller_id}` },
  {
    key: "active",
    header: "Status",
    render: (r) => (
      <StatusBadge status={r.active ? "active" : "inactive"} tone={r.active ? "success" : "neutral"} />
    ),
  },
  {
    key: "pending",
    header: "Pending orders",
    align: "right",
    render: (r) => formatNumber(r.pending_orders),
  },
  {
    key: "used",
    header: "Last used dashboard",
    render: (r) => (r.last_used_dashboard_at ? formatRelativeTime(r.last_used_dashboard_at) : "Never"),
  },
  {
    key: "alerts",
    header: "New order alerts, 24 hours",
    render: (r) => {
      if (!r.order_alerts) return "—";
      if (r.order_alerts.total === 0) return "None needed";
      return `${r.order_alerts.accepted} of ${r.order_alerts.total} sent`;
    },
  },
];

export default function OverviewPage() {
  const overview = useOverview();
  const { data, error, loading, refreshing, lastUpdated, refresh } = overview;

  return (
    <div className="space-y-8">
      <DashboardSection
        title="Overview"
        description={
          data?.counting_since
            ? `Last 24 hours. Activity before ${formatDateTime(data.counting_since)} is not counted.`
            : "Last 24 hours, next to the 24 hours before."
        }
        actions={<RefreshButton onRefresh={refresh} refreshing={refreshing} lastUpdated={lastUpdated} />}
      >
        <PollingBanner result={overview} />
        {loading && !data && (
          <CardGrid>
            <LoadingSkeleton variant="card" count={8} />
          </CardGrid>
        )}
        {data && <Attention data={data} stale={error != null} />}
      </DashboardSection>

      {data && (
        <>
          <Numbers data={data} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <DashboardSection title="Services" description="Judged by real use in the last 24 hours.">
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
                {data.services.map((service) => (
                  <HealthIndicator
                    key={service.id}
                    label={serviceName(service.id)}
                    status={service.status}
                    detail={serviceReason(service)}
                  />
                ))}
              </div>
            </DashboardSection>
            <DashboardSection title="Sellers" description="Alerts count as sent when WhatsApp accepts them.">
              <MetricTable
                columns={SELLER_COLUMNS}
                rows={data.sellers}
                rowKey={(r) => String(r.seller_id)}
                emptyMessage="No sellers yet."
              />
            </DashboardSection>
          </div>
        </>
      )}
    </div>
  );
}

function Attention({ data, stale }: { data: AdminOverview; stale: boolean }) {
  const items = attentionItems(data);
  if (items.length === 0) {
    // Old data cannot promise that everything is fine now.
    if (stale) return null;
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <p className="text-sm font-medium text-emerald-700">Nothing needs your attention.</p>
      </div>
    );
  }
  return (
    <ul className="space-y-2" aria-label="Needs attention">
      {items.map((item) => (
        <li
          key={item.message}
          className={`rounded-xl border px-4 py-3 text-sm ${
            item.tone === "danger"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <p className="font-medium">{item.message}</p>
          {item.detail && <p className="mt-0.5">{item.detail}</p>}
        </li>
      ))}
    </ul>
  );
}

function Numbers({ data }: { data: AdminOverview }) {
  const { current, previous, currency } = data;
  const requests = current.human_requests;
  const undated = data.attention.orders_waiting.without_date;
  const before = (pick: (numbers: OverviewNumbers) => string) =>
    previous ? `${pick(previous)} the day before` : "No earlier day to compare with";

  return (
    <CardGrid>
      <MetricCard
        label="Orders placed"
        value={formatNumber(current.orders.placed)}
        sublabel={before((n) => formatNumber(n.orders.placed))}
      />
      <MetricCard
        label="Order value"
        value={formatMoney(current.orders.value, currency)}
        sublabel="Payment is not tracked"
      />
      <MetricCard
        label="Orders completed"
        value={formatNumber(current.orders.completed)}
        sublabel={before((n) => formatNumber(n.orders.completed))}
      />
      <MetricCard
        label="Orders pending now"
        value={formatNumber(data.pending_orders)}
        sublabel={undated > 0 ? `${undated} from before dates were saved` : "Waiting for the seller"}
      />
      <MetricCard
        label="Customers who wrote"
        value={formatNumber(current.customers.total)}
        sublabel={`${current.customers.new} new, ${current.customers.returning} returning`}
      />
      <MetricCard
        label="Failed replies"
        value={`${formatNumber(current.messages.failed)} of ${formatNumber(current.messages.total)}`}
        sublabel={before((n) => `${n.messages.failed} of ${n.messages.total}`)}
        tone={current.messages.total === 0 ? "neutral" : toneForCount(current.messages.failed, "danger")}
      />
      <MetricCard
        label="Asked for a person"
        value={formatNumber(requests?.total)}
        sublabel={
          !requests
            ? "Needs the latest backend"
            : requests.total > 0
              ? `${requests.sent_to_seller} sent to the seller`
              : before((n) => formatNumber(n.human_requests?.total))
        }
      />
      <MetricCard
        label="AI cost"
        value={`${formatUsd(current.ai_cost.usd)}${current.ai_cost.complete ? "" : "+"}`}
        sublabel={
          current.ai_cost.complete
            ? before((n) => formatUsd(n.ai_cost.usd))
            : "Some calls came back without a price"
        }
      />
    </CardGrid>
  );
}
