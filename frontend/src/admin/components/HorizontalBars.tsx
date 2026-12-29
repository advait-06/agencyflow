/** Ranked list with a proportional bar for each row. Used for top products and sizes. */
export function HorizontalBars({ rows }: { rows: { key: string; label: string; detail: string; value: number; valueText: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="space-y-3">
      {rows.map((row, index) => (
        <li key={row.key} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              <span className="mr-2 text-muted-foreground">{index + 1}.</span>
              <span className="font-medium">{row.label}</span>
              <span className="text-muted-foreground"> · {row.detail}</span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{row.valueText}</span>
          </div>
          <div className="h-2 rounded-full bg-secondary" aria-hidden="true">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
