"use client";

import { DashboardSection } from "@/components/admin/DashboardSection";
import { PollingBanner } from "@/components/admin/ErrorBanner";
import { LoadingSkeleton } from "@/components/admin/LoadingSkeleton";
import { MetricTable, type Column } from "@/components/admin/MetricTable";
import { RefreshButton } from "@/components/admin/RefreshButton";
import { formatDateTime } from "@/lib/admin/format";
import { useSystem } from "@/lib/admin/hooks";
import { serviceName } from "@/lib/admin/overview";
import type { FailureRow } from "@/lib/admin/types";

const COLUMNS: Column<FailureRow>[] = [
  { key: "at", header: "When (Kampala)", render: (r) => formatDateTime(r.at) },
  { key: "service", header: "Where", render: (r) => serviceName(r.service) },
  { key: "reason", header: "What happened", render: (r) => (r.reason ?? "failed").replace(/_/g, " ") },
  {
    key: "detail",
    header: "Detail",
    render: (r) => r.route ?? (r.code != null ? `Twilio code ${r.code}` : r.status ? `HTTP ${r.status}` : "—"),
  },
];

export default function LogsPage() {
  const system = useSystem();
  const { data, loading, refreshing, lastUpdated, refresh } = system;

  return (
    <DashboardSection
      title="Latest failures"
      description="The 20 most recent, from the last 7 days."
      actions={<RefreshButton onRefresh={refresh} refreshing={refreshing} lastUpdated={lastUpdated} />}
    >
      <PollingBanner result={system} />
      {loading && !data && <LoadingSkeleton variant="row" count={8} />}
      {data && !data.history && (
        <p className="text-sm text-slate-600">The database is not answering, so failures cannot be read.</p>
      )}
      {data?.history && (
        <MetricTable
          columns={COLUMNS}
          rows={data.history.latest_failures}
          rowKey={(_, index) => String(index)}
          emptyMessage="No failures recorded in the last 7 days."
        />
      )}
    </DashboardSection>
  );
}
