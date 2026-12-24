import { NextResponse, type NextRequest } from "next/server";
import { sendDigests } from "@/lib/attention";

// 24 Dec 2026 (Alfonso): every morning, the Needs attention list by email to the staff who asked for it (Dashboard › Needs attention).
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await sendDigests()) }); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "failed" }); }
}
