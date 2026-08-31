// GET /api/selftest — runs the deterministic self-test suite server-side.
import { NextResponse } from "next/server";
import { runSelfTests } from "@/lib/nimbus/selftest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const report = runSelfTests();
  return NextResponse.json(report, { status: report.passed ? 200 : 500 });
}
