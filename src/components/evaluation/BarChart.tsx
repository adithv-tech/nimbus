// Small dependency-free SVG bar chart for controller comparisons.

interface Datum {
  label: string;
  value: number;
  color: string;
}

export function BarChart({
  title,
  unit,
  better,
  data,
  format,
}: {
  title: string;
  unit: string;
  better: "higher" | "lower";
  data: Datum[];
  format: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  const W = 320;
  const H = 150;
  const padL = 8;
  const padR = 8;
  const padT = 22;
  const padB = 26;
  const bandW = (W - padL - padR) / data.length;
  const barW = Math.min(64, bandW * 0.56);

  return (
    <figure className="eval-chart">
      <figcaption className="eval-chart-cap">
        <span>{title}</span>
        <em>
          {unit} · {better === "higher" ? "higher is better" : "lower is better"}
        </em>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title} by controller`}
        className="eval-chart-svg"
      >
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={padL}
            x2={W - padR}
            y1={padT + (1 - f) * (H - padT - padB)}
            y2={padT + (1 - f) * (H - padT - padB)}
            stroke="rgba(18,60,44,0.08)"
            strokeWidth="1"
          />
        ))}
        {data.map((d, i) => {
          const h = (Math.abs(d.value) / max) * (H - padT - padB);
          const x = padL + i * bandW + (bandW - barW) / 2;
          const y = H - padB - h;
          return (
            <g key={d.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, h)}
                rx={4}
                fill={d.color}
                opacity={0.92}
              />
              <text
                x={x + barW / 2}
                y={Math.max(11, y - 4)}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-1)"
                fontFamily="var(--font-mono)"
              >
                {format(d.value)}
              </text>
              <text
                x={x + barW / 2}
                y={H - 9}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-2)"
                style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
