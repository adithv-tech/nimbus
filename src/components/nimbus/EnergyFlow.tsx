import type { CSSProperties } from "react";
import type { IslandState } from "@/lib/nimbus/types";
import { flowModel } from "@/lib/nimbus/derive";
import { kw, kwh, pct } from "@/lib/utils";
import { resourceStateText } from "./presentation";

const VB_W = 960;
const VB_H = 300;

const LOAD_COLOR: Record<string, string> = {
  hospital: "var(--emerald)",
  desalination: "var(--ocean)",
  residential: "var(--green-soft)",
  resort: "var(--lime)",
};

const STATE_SEV: Record<string, string> = {
  protected: "var(--emerald)",
  normal: "var(--emerald)",
  restoring: "var(--green-soft)",
  cooldown: "var(--ocean)",
  throttled: "var(--amber)",
  reduced: "var(--amber)",
  shed: "var(--coral)",
};

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

function linkStyle(intensity: number, color: string): CSSProperties {
  return {
    "--flow-color": color,
    "--flow-w": (2 + intensity * 5).toFixed(2),
    "--flow-op": (0.1 + intensity * 0.4).toFixed(3),
    "--flow-dash-op": intensity < 0.06 ? "0" : (0.3 + intensity * 0.6).toFixed(3),
    "--flow-dur": `${(2.8 - intensity * 2).toFixed(2)}s`,
  } as CSSProperties;
}

function Link({
  d,
  intensity,
  color,
}: {
  d: string;
  intensity: number;
  color: string;
}) {
  const style = linkStyle(intensity, color);
  return (
    <g style={style}>
      <path className="flow-link" d={d} />
      <path className="flow-link-dash" d={d} />
    </g>
  );
}

function Node({
  x,
  y,
  w,
  h,
  title,
  value,
  klass,
  state,
  stateColor,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  value: string;
  klass: string;
  state?: string;
  stateColor?: string;
}) {
  return (
    <g className={`flow-node ${klass}`}>
      <rect x={x} y={y} width={w} height={h} rx={16} />
      <text className="flow-title" x={x + 16} y={y + 21}>
        {title}
      </text>
      <text className="flow-value" x={x + 16} y={y + 38}>
        {value}
      </text>
      {state && (
        <text
          className="flow-state"
          x={x + 16}
          y={y + (h > 72 ? h - 16 : 53)}
          fill={stateColor}
        >
          {state}
        </text>
      )}
    </g>
  );
}

export function EnergyFlow({ state }: { state: IslandState }) {
  const m = flowModel(state);

  // Source anchors
  const solarOut = { x: 210, y: 74 };
  const windOut = { x: 210, y: 200 };
  const battIn = { x: 360, y: 150 };
  const battOut = { x: 560, y: 150 };

  const loadRows = [
    { y: 24 },
    { y: 96 },
    { y: 168 },
    { y: 240 },
  ];
  const loadX = 740;

  return (
    <section className="nb-panel nb-panel-pad nb-flow">
      <div className="nb-flow-head">
        <h2 className="nb-panel-title" style={{ margin: 0 }}>
          Island Energy Flow
        </h2>
        <span className="nb-flow-note">
          {m.batteryCharging
            ? `Battery charging · surplus ${state.netPowerKw >= 0 ? "+" : ""}${state.netPowerKw} kW`
            : `Battery discharging · deficit ${state.netPowerKw} kW`}
        </span>
      </div>

      <svg
        className="nb-flow-svg"
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        role="img"
        aria-label="Live diagram of solar and wind feeding the battery and the island loads"
      >
        {/* renewables -> battery */}
        <Link
          d={curve(solarOut.x, solarOut.y, battIn.x, battIn.y - 18)}
          intensity={m.solar}
          color="var(--amber)"
        />
        <Link
          d={curve(windOut.x, windOut.y, battIn.x, battIn.y + 18)}
          intensity={m.wind}
          color="var(--teal)"
        />

        {/* battery -> loads */}
        {m.loads.map((l, i) => (
          <Link
            key={l.id}
            d={curve(battOut.x, battOut.y, loadX, loadRows[i].y + 30)}
            intensity={l.off ? 0 : l.intensity * (0.35 + m.batteryFlow * 0.65 + 0.3)}
            color={l.off ? "var(--coral)" : LOAD_COLOR[l.id]}
          />
        ))}

        {/* nodes */}
        <Node
          x={40}
          y={44}
          w={170}
          h={60}
          title="Solar"
          value={kw(state.solarKw)}
          klass="is-source"
        />
        <Node
          x={40}
          y={170}
          w={170}
          h={60}
          title="Wind"
          value={kw(state.windKw)}
          klass="is-source"
        />
        <Node
          x={360}
          y={96}
          w={200}
          h={108}
          title="Battery Reserve"
          value={`${pct(state.batteryPct)} · ${kwh(state.batteryKwh)}`}
          klass="is-battery"
          state={m.batteryCharging ? "Charging" : "Discharging"}
          stateColor={m.batteryCharging ? "var(--emerald)" : "var(--amber)"}
        />

        {m.loads.map((l, i) => (
          <Node
            key={l.id}
            x={loadX}
            y={loadRows[i].y}
            w={180}
            h={60}
            title={l.label}
            value={`${pct(l.intensity * 100)} · ${kw(l.demandKw)}`}
            klass={l.off ? "is-off" : ""}
            state={resourceStateText[l.state]}
            stateColor={STATE_SEV[l.state]}
          />
        ))}
      </svg>
    </section>
  );
}
