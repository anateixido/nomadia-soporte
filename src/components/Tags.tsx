import { STATUS_LABELS, type Status } from "@/lib/constants";

export function CategoryTag({ name }: { id?: string | null; name: string }) {
  return <span className="tag">{name}</span>;
}

export function StatusChip({ status }: { status: Status }) {
  return (
    <span className="chip" data-status={status}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function ConfidenceValue({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">Sin dato</span>;
  return <span className="conf-num">{Math.round(value * 100)}%</span>;
}
