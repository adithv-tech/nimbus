// Small presentation helpers shared across Nimbus components.

/** Join truthy class names. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Format a kW value with a thousands separator and unit. */
export function kw(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} kW`;
}

/** Format a signed kW value (used for net power). */
export function signedKw(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("en-US")} kW`;
}

export function kwh(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} kWh`;
}

export function pct(value: number): string {
  return `${Math.round(value)}%`;
}
