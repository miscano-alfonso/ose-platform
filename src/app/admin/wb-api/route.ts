import { NextResponse, type NextRequest } from "next/server";
import { act, listAll, openBoard, saveBoard, whoAmI, GUEST_DAYS } from "@/lib/whiteboards";

// 3 Dec: the whiteboards' API. Under /admin so a signed-in teacher's session (cookie path /admin) comes with it; guests use
// their own cookie; shared links send the link's token. Only same-site requests may change anything.
export const dynamic = "force-dynamic";
const j = (v: unknown, status = 200) => NextResponse.json(v, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, a = sp.get("action");
  const me = await whoAmI(false);
  if (a === "list") return j(me ? await listAll(me) : { boards: [], folders: [], subjects: [], owner: { kind: "guest", days: GUEST_DAYS } });
  if (a === "board") { const b = await openBoard(me, { id: sp.get("id"), token: sp.get("t") }); return b ? j(b) : j({ error: "This board wasn’t found, or its link has been switched off." }, 404); }
  return j({ error: "Unknown action." }, 400);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return j({ error: "Not allowed." }, 403);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return j({ error: "That couldn’t be read." }, 400); }
  if (b.action === "save") {
    const me = await whoAmI(false);
    const r = await saveBoard(me, { id: typeof b.id === "string" ? b.id : null, token: typeof b.t === "string" ? b.t : null }, b.data, Number(b.version) || 0, typeof b.title === "string" ? b.title : undefined);
    return r.ok ? j(r) : j(r, r.latest ? 409 : 403);
  }
  const me = await whoAmI(true);
  if (!me) return j({ error: "Not allowed." }, 403);
  const r = await act(me, b);
  return r.error ? j(r, 400) : j(r);
}
