// ============================================================================
// POST /api/explain  —  optional LLM rephrasing of a controller decision
// ============================================================================
//
// This route is server-only. It reads GROQ_API_KEY and GROQ_MODEL from the
// server environment and never returns them. If either is missing, or the Groq
// request fails or times out, it returns the deterministic fallback explanation
// that was supplied in the request body. The controller NEVER depends on this
// route for its decisions — it is pure presentation polish.
// ============================================================================

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ExplainRequest {
  controllerMode?: string;
  severity?: string;
  trajectory?: string;
  action?: string;
  reasonCode?: string;
  protectedResource?: string;
  reducedResource?: string | null;
  batteryPct?: number;
  filteredNetPowerKw?: number;
  velocityKwS?: number;
  /** Deterministic explanation to fall back to. Required. */
  fallbackExplanation: string;
  fallbackExpectedOutcome?: string;
}

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const TIMEOUT_MS = 6000;

export async function POST(request: Request) {
  let body: ExplainRequest;
  try {
    body = (await request.json()) as ExplainRequest;
  } catch {
    return NextResponse.json(
      { source: "fallback", error: "invalid JSON body", explanation: "" },
      { status: 400 },
    );
  }

  const fallback = {
    source: "fallback" as const,
    explanation: body.fallbackExplanation ?? "",
    expectedOutcome: body.fallbackExpectedOutcome ?? "",
  };

  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL;
  if (!apiKey || !model) {
    return NextResponse.json({ ...fallback, reason: "groq-not-configured" });
  }

  const prompt = [
    `Controller: ${body.controllerMode ?? "nimbus"}`,
    `Severity: ${body.severity ?? "unknown"} | Trajectory: ${body.trajectory ?? "unknown"}`,
    `Action taken: ${body.action ?? "hold"}`,
    `Reason code: ${body.reasonCode ?? "n/a"}`,
    `Protected: ${body.protectedResource ?? "Hospital"} | Reduced: ${body.reducedResource ?? "none"}`,
    `Battery: ${round(body.batteryPct)}% | Filtered net power: ${round(body.filteredNetPowerKw)} kW | Velocity: ${round(body.velocityKwS)} kW/s`,
    `Deterministic explanation: ${body.fallbackExplanation}`,
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 512,
        reasoning_effort: "low",
        messages: [
          {
            role: "system",
            content:
              "You are the narration layer of an island microgrid controller dashboard. Rewrite the provided deterministic explanation as 2 concise, confident sentences for a control-room operator. Do not invent numbers. Do not contradict the action or reason code.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!res.ok) {
      return NextResponse.json({ ...fallback, reason: `groq-http-${res.status}` });
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return NextResponse.json({ ...fallback, reason: "groq-empty" });
    }
    return NextResponse.json({
      source: "groq",
      model,
      explanation: text,
      expectedOutcome: body.fallbackExpectedOutcome ?? "",
    });
  } catch (err) {
    return NextResponse.json({
      ...fallback,
      reason: err instanceof Error && err.name === "AbortError" ? "groq-timeout" : "groq-error",
    });
  } finally {
    clearTimeout(timer);
  }
}

function round(n: number | undefined): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 0;
}
