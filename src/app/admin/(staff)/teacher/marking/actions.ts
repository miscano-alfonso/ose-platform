"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth";
import { resolveWork } from "@/lib/marking";

// 27 Nov (Alfonso): the teacher resolves a piece of work they've chosen not to mark (or puts it back on the list)
export async function resolveWorkAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const on = f.get("on") === "1", why = String(f.get("why") ?? ""), other = String(f.get("other") ?? "");
  const err = await resolveWork(me.id, String(f.get("cw") ?? "").slice(0, 40), on, why === "other" ? other : why);
  revalidatePath("/admin/teacher/marking"); revalidatePath("/admin/teacher");
  redirect(`/admin/teacher/marking?${err ? `err=${encodeURIComponent(err)}` : `ok=${encodeURIComponent(on ? "Resolved: it’s off your marking list (see Archived at the bottom)." : "Put back on your marking list.")}`}`);
}

// 5 Dec (Alfonso): late hand-ins the teacher won't mark (the student and parent see "Not marked: handed in late"), or put back
export async function lateNotMarkedAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const { setLateNotMarked } = await import("@/lib/marking");
  const on = f.get("on") === "1", ids = f.getAll("sid").map(String), cw = String(f.get("cw") ?? "") || undefined;
  const n = await setLateNotMarked(me.id, on, { ids, cw });
  revalidatePath("/admin/teacher/marking"); revalidatePath("/admin/teacher"); revalidatePath("/admin/marking"); revalidatePath("/admin");
  const back = String(f.get("back") ?? "") === "admin" ? "/admin/marking" : "/admin/teacher/marking";
  const msg = !n ? "Nothing changed: only late hand-ins that are still to mark can be skipped." : on ? `${n} late hand-in${n === 1 ? "" : "s"} won’t be marked. The student and parent see “Not marked: handed in late”.` : `${n} hand-in${n === 1 ? " is" : "s are"} back on the marking list.`;
  redirect(`${back}?${n ? "ok" : "err"}=${encodeURIComponent(msg)}${back === "/admin/marking" && f.get("t") ? `&t=${encodeURIComponent(String(f.get("t")))}` : ""}#work`);
}
