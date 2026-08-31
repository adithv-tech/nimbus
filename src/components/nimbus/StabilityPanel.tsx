import type { IslandState } from "@/lib/nimbus/types";
import { signedKw } from "@/lib/utils";
import {
  netPowerClass,
  severityClass,
  severityText,
  trajectoryClass,
  trajectoryText,
  velocityClass,
} from "./presentation";

function fmt(n: number, unit: string, signed = false): string {
  const r = Math.round(n * 100) / 100;
  const sign = signed && r > 0 ? "+" : "";
  return `${sign}${r.toLocaleString("en-US")} ${unit}`;
}

export function StabilityPanel({ state }: { state: IslandState }) {
  const sig = state.signals;

  const rows = [
    {
      label: "Energy Balance",
      value: signedKw(sig.energyBalanceKw),
      cls: netPowerClass(sig.energyBalanceKw),
    },
    {
      label: "Filtered Energy Balance",
      value: signedKw(sig.filteredNetPowerKw),
      cls: netPowerClass(sig.filteredNetPowerKw),
    },
    {
      label: "Velocity",
      value: fmt(sig.velocityKwS, "kW/s", true),
      cls: velocityClass(sig.velocityKwS),
    },
    {
      label: "Acceleration",
      value: fmt(sig.accelerationKwS2, "kW/s²", true),
      cls: velocityClass(sig.accelerationKwS2),
    },
    {
      label: "Severity",
      value: severityText[sig.severity],
      cls: severityClass[sig.severity],
    },
    {
      label: "Trajectory",
      value: trajectoryText[sig.trajectory],
      cls: trajectoryClass[sig.trajectory],
    },
  ];

  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Stability Panel</h2>
      <div>
        {rows.map((r) => (
          <div key={r.label} className="stab-row">
            <span className="stab-label">{r.label}</span>
            <span className={`stab-value ${r.cls}`}>{r.value}</span>
          </div>
        ))}
      </div>
      <p className="stab-interp">{sig.interpretation}</p>
    </section>
  );
}
