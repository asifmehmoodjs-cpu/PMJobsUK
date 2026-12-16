export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_MAP: Record<StatusTone, string> = {
  neutral: 'text-slate-600 border-slate-200 bg-slate-50',
  info: 'text-blue-900 border-blue-200 bg-blue-50',
  success: 'text-teal-800 border-teal-200 bg-teal-50',
  warning: 'text-amber-800 border-amber-200 bg-amber-50',
  danger: 'text-red-800 border-red-200 bg-red-50',
};

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: StatusTone;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${TONE_MAP[tone]}`}
    >
      {label}
    </span>
  );
}
