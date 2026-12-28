import { StatusBadge } from "./StatusBadge";

interface HealthIndicatorProps {
  label: string;
  status: string | null | undefined;
  detail?: string;
}

/** A labeled component-health row, e.g. "Database — healthy". */
export function HealthIndicator({ label, status, detail }: HealthIndicatorProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        {detail && <p className="text-xs text-slate-500">{detail}</p>}
      </div>
      <StatusBadge status={status} />
    </div>
  );
}
