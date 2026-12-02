import { NextResponse, type NextRequest } from "next/server";
import { currentFamily } from "@/lib/family-auth";

// 2 Dec: where the installed app opens. A signed-in parent or student goes to their dashboard; anyone else on to
// /admin/start (under /admin, where the staff sign-in cookie can be read), which sends staff to theirs or shows sign-in.
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const f = await currentFamily().catch(() => null);
  const to = f && !f.viewer ? (f.kind === "student" ? "/student" : "/parent") : "/admin/start";
  return NextResponse.redirect(new URL(to, req.url), 303);
}
