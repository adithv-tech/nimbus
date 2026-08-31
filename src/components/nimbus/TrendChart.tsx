import type { HistoryPoint } from "@/lib/nimbus/types";

const W = 660;
const H = 210;
const PAD_L = 6;
const PAD_R = 6;
const PAD_Y = 14;
const VIEW = 200;

interface Series {
  key: keyof HistoryPoint;
  label: string;
  color: string;
  width: number;
  dash?: string;
  axis: "power" | "pct";
  fill?: boolean;
}

const SERIES: Series[] = [
  { key: "solarKw", label: "Solar", color: "var(--amber)", width: 1.8, axis: "power" },
  { key: "windKw", label: "Wind", color: "var(--teal)", width: 1.8, axis: "power" },
  { key: "demandKw", label: "Demand", color: "var(--charcoal)", width: 2, axis: "power" },
  { key: "netPowerKw", label: "Net balance", color: "var(--emerald)", width: 2.4, axis: "power", fill: true },
  {
    key: "batteryPct",
    label: "Battery",
    color: "var(--ocean)",
    width: 1.6,
    dash: "4 4",
    axis: "pct",
  },
];

function niceMax(v: number, step: number): number {
  return Math.ceil((v + 1) / step) * step;
}
function niceMin(v: number, step: number): number {
  return Math.floor((v - 1) / step) * step;
}

function project(
  points: HistoryPoint[],
  pick: (p: HistoryPoint) => number,
  min: number,
  max: number,
): Array<[number, number]> {
  const span = Math.max(1, max - min);
  const stepX = (W - PAD_L - PAD_R) / Math.max(1, VIEW - 1);
  const offset = Math.max(0, VIEW - points.length);
  return points.map((p, i) => {
    const x = PAD_L + (offset + i) * stepX;
    const norm = (pick(p) - min) / span;
    const y = H - PAD_Y - norm * (H - PAD_Y * 2);
    return [x, y];
  });
}

function toPath(coords: Array<[number, number]>): string {
  return coords
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
}

export function TrendChart({ history }: { history: HistoryPoint[] }) {
  const points = history.slice(-VIEW);

  const powerVals = points.flatMap((p) => [
    p.solarKw,
    p.windKw,
    p.demandKw,
    p.netPowerKw,
  ]);
  const powerMax = powerVals.length ? niceMax(Math.max(...powerVals), 1000) : 8000;
  const powerMin = powerVals.length
    ? Math.min(0, niceMin(Math.min(...powerVals), 500))
    : 0;

  const domainFor = (axis: Series["axis"]) =>
    axis === "pct" ? ([0, 100] as const) : ([powerMin, powerMax] as const);

  const zeroNorm = (0 - powerMin) / Math.max(1, powerMax - powerMin);
  const zeroY = H - PAD_Y - zeroNorm * (H - PAD_Y * 2);

  return (
    <div className="nb-chartwrap">
      <svg
        className="nb-chart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Solar, wind, demand, net balance and battery over the recorded simulation history"
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={PAD_L}
            x2={W - PAD_R}
            y1={PAD_Y + f * (H - PAD_Y * 2)}
            y2={PAD_Y + f * (H - PAD_Y * 2)}
            stroke="rgba(18,60,44,0.07)"
            strokeWidth="1"
          />
        ))}

        {powerMin < 0 && (
          <line
            x1={PAD_L}
            x2={W - PAD_R}
            y1={zeroY}
            y2={zeroY}
            stroke="rgba(18,60,44,0.2)"
            strokeWidth="1"
            strokeDasharray="2 4"
          />
        )}

        {points.length > 1 &&
          SERIES.map((s) => {
            const [min, max] = domainFor(s.axis);
            const coords = project(points, (p) => p[s.key] as number, min, max);
            const path = toPath(coords);
            return (
              <g key={s.key}>
                {s.fill && coords.length > 1 && (
                  <path
                    d={`${path} L${coords[coords.length - 1][0].toFixed(1)},${zeroY.toFixed(1)} L${coords[0][0].toFixed(1)},${zeroY.toFixed(1)} Z`}
                    fill={s.color}
                    opacity={0.1}
                  />
                )}
                <path
                  d={path}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeDasharray={s.dash}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={s.key === "batteryPct" ? 0.9 : 1}
                />
              </g>
            );
          })}

        {points.length <= 1 && (
          <text
            x={W / 2}
            y={H / 2}
            textAnchor="middle"
            fill="var(--text-2)"
            fontSize="12"
          >
            Collecting telemetry…
          </text>
        )}
      </svg>

      <div className="nb-legend">
        {SERIES.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color, opacity: s.dash ? 0.9 : 1 }} />
            {s.label}
            <em>{s.axis === "pct" ? "%" : "kW"}</em>
          </span>
        ))}
      </div>
    </div>
  );
}
