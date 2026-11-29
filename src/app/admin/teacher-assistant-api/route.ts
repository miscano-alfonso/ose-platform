import { NextResponse, type NextRequest } from "next/server";
import { currentStaff, requireViewer } from "@/lib/auth";
import { AsstError } from "@/lib/assistant";
import { askTeacher, applyTeacher } from "@/lib/teacher-assistant";

// 30 Nov: the teacher Assistant (ask: read-only look-ups in the teacher's own classes; apply: the teacher pressed Apply).
// An admin "Viewing as" a teacher can ask (they can see that teacher's pages anyway) but not apply.
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const out = (d: unknown, status = 200) => NextResponse.json(d, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest) {
  if (!(await currentStaff())) return out({ error: "Sign in again." }, 401);
  const o = req.headers.get("origin"); if (o && new URL(o).host !== req.headers.get("host")) return out({ error: "Not allowed." }, 403);
  const me = await requireViewer();
  if (me.role !== "teacher" && !(await import("@/lib/staff-mode").then((m) => m.teachesSelf(me.id)).catch(() => false))) return out({ error: "The teacher assistant is for teachers." }, 403);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const action = req.nextUrl.searchParams.get("action") ?? "";
    if (["history", "load", "save", "delete"].includes(action)) {   // 30 Nov: chat history (not kept while an admin is viewing as the teacher)
      if (me.viewing) return out(action === "history" ? { chats: [], note: "Chat history isn’t kept while viewing as a teacher." } : { id: null });
      return out(await (await import("@/lib/assistant-history")).historyAction(action, me.id, "teacher", b));
    }
    if (action === "apply") {
      if (me.viewing) return out({ error: `You’re viewing as ${me.name}, so changes are off.` }, 403);
      return out(await applyTeacher(me.id, b as { kind: string; params: Record<string, unknown> }));
    }
    const hist = Array.isArray(b.messages) ? (b.messages as { role: string; text: string }[]).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.text === "string") as { role: "user" | "assistant"; text: string }[] : [];
    return out(await askTeacher(me.id, me.name, hist));
  } catch (e) {
    if (e instanceof AsstError) return out({ error: e.message }, e.status);
    console.error("teacher assistant", e); return out({ error: "Something went wrong. Try again." }, 500);
  }
}
