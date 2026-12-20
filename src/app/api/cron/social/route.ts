import { NextResponse, type NextRequest } from "next/server";
import { runDue, weeklyMaybe, drawWeek } from "@/lib/social";

// 20 Dec 2026 (Social upgrade §8): scheduled Instagram posts and the weekly Moments update and email go out on time,
// even when nobody opens the admin. Vercel Cron calls this (vercel.json) with "Authorization: Bearer <CRON_SECRET>".
// The Hobby plan allows each cron entry once a day (within the hour), so vercel.json lists it at 7am, 12 and 5pm UTC;
// on Pro, replace those with one entry every 5 minutes ("*/5 * * * *").
// Opening the admin still runs the same jobs too, so a post is never later than the next visit or the next run.
export const dynamic = "force-dynamic";
export const maxDuration = 300; // the week’s pictures take a minute or two each

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const out: Record<string, unknown> = {};
  try { out.posted = await runDue(5); } catch (e) { out.postsError = e instanceof Error ? e.message : "failed"; }
  try { await weeklyMaybe(); out.weekly = "checked"; } catch (e) { out.weeklyError = e instanceof Error ? e.message : "failed"; }
  try { out.pictures = await drawWeek(2); } catch (e) { out.picturesError = e instanceof Error ? e.message : "failed"; }
  return NextResponse.json({ ok: true, ...out });
}
