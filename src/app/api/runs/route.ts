// ============================================================================
// POST /api/runs  —  optional Supabase persistence of a simulation run
// ============================================================================
//
// Server-only. Persists a run row to Supabase ONLY when both SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are present in the server environment. When they are
// not, the route returns a clear "persistence unavailable" response with HTTP
// 200 so the dashboard keeps working unchanged. The service-role key is never
// returned to the client. No authentication is added.
//
// Uses the Supabase REST (PostgREST) endpoint directly via fetch, so no extra
// npm dependency is required.
// ============================================================================

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RunPayload {
  controller_mode?: string;
  event_type?: string | null;
  final_battery_pct?: number;
  result_summary?: string;
  telemetry_json?: unknown;
}

export async function GET() {
  const configured = Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  return NextResponse.json({
    persistence: configured ? "available" : "unavailable",
  });
}

export async function POST(request: Request) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return NextResponse.json({
      persisted: false,
      reason: "persistence unavailable — Supabase environment variables are not set",
    });
  }

  let body: RunPayload;
  try {
    body = (await request.json()) as RunPayload;
  } catch {
    return NextResponse.json(
      { persisted: false, reason: "invalid JSON body" },
      { status: 400 },
    );
  }

  const row = {
    controller_mode: body.controller_mode ?? "nimbus",
    event_type: body.event_type ?? null,
    final_battery_pct:
      typeof body.final_battery_pct === "number" ? body.final_battery_pct : null,
    result_summary: body.result_summary ?? "",
    telemetry_json: body.telemetry_json ?? null,
  };

  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/simulation_runs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(row),
    });

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { persisted: false, reason: `supabase responded ${res.status}`, detail },
        { status: 502 },
      );
    }

    const saved = (await res.json()) as Array<{ id?: string; created_at?: string }>;
    return NextResponse.json({
      persisted: true,
      id: saved[0]?.id ?? null,
      created_at: saved[0]?.created_at ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        persisted: false,
        reason: "supabase request failed",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }
}
