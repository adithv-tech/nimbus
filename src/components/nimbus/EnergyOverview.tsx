"use client";

import type { ReactNode } from "react";
import type { HistoryPoint, IslandState } from "@/lib/nimbus/types";
import { useAnimatedNumber } from "@/hooks/useAnimatedNumber";
import { metricTrend, type Trend, type TrendKind } from "@/lib/nimbus/derive";
import { TrendChart } from "./TrendChart";

type Tone = "stable" | "warning" | "critical";

interface MetricDef {
  label: string;
  raw: number;
  unit: string;
  decimals?: number;
  sub: string;
  icon: ReactNode;
  tone: Tone;
  trend: Trend;
  sparkKey?: keyof HistoryPoint;
  sparkSigned?: boolean;
}

function Spark({
  history,
  dataKey,
  signed,
}: {
  history: HistoryPoint[];
  dataKey: keyof HistoryPoint;
  signed?: boolean;
}) {
  const pts = history.slice(-48);
  if (pts.length < 2) return <div className="metric-spark" aria-hidden />;

  const vals = pts.map((p) => p[dataKey] as number);
  const min = signed ? Math.min(0, ...vals) : Math.min(...vals);
  const max = Math.max(...vals, signed ? 0 : min + 1);
  const span = Math.max(1, max - min);
  const W = 120;
  const H = 30;

  const d = vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * W;
      const y = H - ((v - min) / span) * H;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const zeroY = signed ? H - ((0 - min) / span) * H : null;

  return (
    <svg
      className="metric-spark"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {zeroY != null && (
        <line
          x1={0}
          x2={W}
          y1={zeroY}
          y2={zeroY}
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      )}
      <path
        d={`${d} L${W},${H} L0,${H} Z`}
        fill="var(--sev)"
        opacity={0.1}
      />
      <path
        d={d}
        fill="none"
        stroke="var(--sev)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MetricCard({
  m,
  history,
}: {
  m: MetricDef;
  history: HistoryPoint[];
}) {
  const shown = useAnimatedNumber(m.raw);
  const value =
    m.decimals != null
      ? shown.toFixed(m.decimals)
      : Math.round(shown).toLocaleString("en-US");
  const signPrefix = m.unit === "kW-signed" && m.raw > 0 ? "+" : "";
  const unitText = m.unit === "kW-signed" ? "kW" : m.unit;

  return (
    <article className="metric" data-tone={m.tone}>
      <div className="metric-top">
        <span className="metric-icon">{m.icon}</span>
        <span className={`metric-trend trend-${m.trend.tone}`}>
          <span aria-hidden>{m.trend.glyph}</span>
          {m.trend.label}
        </span>
      </div>

      <p className="metric-value">
        {signPrefix}
        {value}
        <span className="metric-unit">{unitText}</span>
      </p>
      <p className="metric-label">{m.label}</p>
      <p className="metric-sub">{m.sub}</p>

      {m.sparkKey && (
        <Spark history={history} dataKey={m.sparkKey} signed={m.sparkSigned} />
      )}
    </article>
  );
}

// --- icons ---------------------------------------------------------------

const I = {
  solar: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
    </svg>
  ),
  wind: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h9" />
    </svg>
  ),
  bolt: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M13 2 4.5 13.5H11l-1.5 8.5L20 10h-6.5L13 2Z" />
    </svg>
  ),
  demand: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12h4l3 8 4-16 3 8h4" />
    </svg>
  ),
  balance: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 4v16M4 9h16M4 15h16" />
    </svg>
  ),
  battery: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <rect x="2" y="7" width="17" height="10" rx="2.5" />
      <path d="M22 10v4" strokeLinecap="round" />
      <rect x="4.5" y="9.5" width="8" height="5" rx="1" fill="currentColor" stroke="none" />
    </svg>
  ),
};

function toneFromBattery(pct: number): Tone {
  if (pct < 18) return "critical";
  if (pct < 35) return "warning";
  return "stable";
}

function toneFromNet(kw: number): Tone {
  if (kw < -260) return "critical";
  if (kw < -40) return "warning";
  return "stable";
}

export function EnergyOverview({
  state,
  history,
}: {
  state: IslandState;
  history: HistoryPoint[];
}) {
  const supply = Math.max(1, state.totalGenerationKw);
  const t = (key: keyof HistoryPoint, kind: TrendKind) =>
    metricTrend(history, key, kind);

  const metrics: MetricDef[] = [
    {
      label: "Solar Generation",
      raw: state.solarKw,
      unit: "kW",
      sub: `${Math.round((state.solarKw / supply) * 100)}% of supply`,
      icon: I.solar,
      tone: "stable",
      trend: t("solarKw", "generation"),
      sparkKey: "solarKw",
    },
    {
      label: "Wind Generation",
      raw: state.windKw,
      unit: "kW",
      sub: `${Math.round((state.windKw / supply) * 100)}% of supply`,
      icon: I.wind,
      tone: "stable",
      trend: t("windKw", "generation"),
      sparkKey: "windKw",
    },
    {
      label: "Total Generation",
      raw: state.totalGenerationKw,
      unit: "kW",
      sub: "solar + wind combined",
      icon: I.bolt,
      tone: "stable",
      trend: t("generationKw", "generation"),
      sparkKey: "generationKw",
    },
    {
      label: "Total Demand",
      raw: state.totalDemandKw,
      unit: "kW",
      sub: "all island loads",
      icon: I.demand,
      tone: "stable",
      trend: t("demandKw", "demand"),
      sparkKey: "demandKw",
    },
    {
      label: "Net Energy Balance",
      raw: state.netPowerKw,
      unit: "kW-signed",
      sub: state.netPowerKw >= 0 ? "charging the battery" : "drawing from the battery",
      icon: I.balance,
      tone: toneFromNet(state.netPowerKw),
      trend: t("netPowerKw", "balance"),
      sparkKey: "netPowerKw",
      sparkSigned: true,
    },
    {
      label: "Battery Reserve",
      raw: state.batteryPct,
      unit: "%",
      decimals: 1,
      sub: `${Math.round(state.batteryKwh).toLocaleString("en-US")} / ${state.batteryCapacityKwh.toLocaleString("en-US")} kWh`,
      icon: I.battery,
      tone: toneFromBattery(state.batteryPct),
      trend: t("batteryPct", "battery"),
      sparkKey: "batteryPct",
    },
  ];

  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Key Energy Metrics</h2>

      <div className="nb-metrics">
        {metrics.map((m) => (
          <MetricCard key={m.label} m={m} history={history} />
        ))}
      </div>

      <div className="nb-chart-head">
        <span>Live Energy Chart</span>
        <span className="nb-chart-sub">
          recorded simulation history · kW &amp; %
        </span>
      </div>
      <TrendChart history={history} />
    </section>
  );
}
