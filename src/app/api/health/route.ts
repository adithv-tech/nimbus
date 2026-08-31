import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** GET /api/health — confirms the Next.js app is running. */
export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "nimbus",
    phase: 3,
    groq: Boolean(process.env.GROQ_API_KEY && process.env.GROQ_MODEL),
    supabase: Boolean(
      process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    timestamp: new Date().toISOString(),
  });
}
