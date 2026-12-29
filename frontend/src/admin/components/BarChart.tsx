import { formatINR } from "@/lib/format";

export interface BarDatum {
  label: string;
  value: number;
  detail: string;
}

/**
 * A simple column chart drawn in SVG (no chart library). Each bar has an accessible
 * title. The same figures appear in a table next to the chart.
 */
export function BarChart({ data, title, valueLabel = formatINR }: { data: BarDatum[]; title: string; valueLabel?: (value: number) => string }) {
  const width = Math.max(480, data.length * 22);
  const height = 220;
  const padTop = 12;
  const padBottom = 36;
  const plot = height - padTop - padBottom;
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = width / Math.max(1, data.length);
  const labelEvery = Math.ceil(data.length / 12);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="h-56 w-full min-w-[480px]">
        <line x1="0" x2={width} y1={height - padBottom} y2={height - padBottom} className="stroke-border" />
        {data.map((d, index) => {
          const barHeight = (d.value / max) * plot;
          const x = index * slot + slot * 0.15;
          return (
            <g key={d.label}>
              <rect
                data-testid="bar"
                x={x}
                y={height - padBottom - barHeight}
                width={slot * 0.7}
                height={Math.max(barHeight, d.value > 0 ? 2 : 0)}
                rx="2"
                className={d.value > 0 ? "fill-primary" : "fill-muted"}
              >
                <title>{`${d.label}: ${d.detail} · ${valueLabel(d.value)}`}</title>
              </rect>
              {index % labelEvery === 0 && (
                <text x={x + slot * 0.35} y={height - padBottom + 16} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
