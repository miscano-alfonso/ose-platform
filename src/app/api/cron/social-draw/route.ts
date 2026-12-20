import { NextResponse, type NextRequest } from "next/server";
import { drawWeek } from "@/lib/social";

// 20 Dec 2026: once a week, overnight, every upcoming moment gets its Sketch Studio picture (the Moments page's
// "Draw all the pictures" does the same by hand). vercel.json calls this five times early on Monday (01:15 to 05:15 UTC);
// on the Hobby plan each runs some time within its hour. Each run draws up to four at a time, twice if there's time,
// and stops when they're all drawn. Moments already drawn are left alone.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const t0 = Date.now(); const runs: unknown[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const r = await drawWeek(4, i === 0, "", true); runs.push(r);
      if (!r.left || (!r.drawn && !r.busy) || Date.now() - t0 > 130000) break;
    }
  } catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "failed", runs }); }
  return NextResponse.json({ ok: true, runs });
}
