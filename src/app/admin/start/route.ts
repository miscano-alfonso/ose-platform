import { NextResponse, type NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth";

// 2 Dec: the installed app's second stop (see /dashboard). Staff go to their dashboard; nobody signed in goes to /account,
// where families sign in (it links to the staff sign-in too).
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const me = await currentStaff().catch(() => null);
  const to = me ? (me.role === "teacher" ? "/admin/teacher" : "/admin") : "/account";
  return NextResponse.redirect(new URL(to, req.url), 303);
}
