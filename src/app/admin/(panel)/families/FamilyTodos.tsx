"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { familyTodoAction } from "../../actions";

type Todo = { id: string; title: string; detail: string; family: string | null; status: "open" | "help" | "done"; at: string; by: string; doneAt?: string; doneBy?: string };
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** 24 Dec (Alfonso): the office's To check list (Families › Needs attention, and on a family's own page): Mark as resolved, or
 *  Ask for assistance, which opens the ✦ Assistant with the item and the family to look into. */
export function FamilyTodos({ items, names, families, back, compact }: { items: Todo[]; names: Record<string, string>; families?: { id: string; name: string }[]; back: string; compact?: boolean }) {
  const router = useRouter(), [pending, start] = useTransition();
  const act = (op: string, id: string) => start(async () => { const fd = new FormData(); fd.set("op", op); fd.set("id", id); fd.set("stay", "1"); await familyTodoAction(fd); router.refresh(); });
  const help = (t: Todo) => {
    const fam = t.family ? names[t.family] : null;
    window.dispatchEvent(new CustomEvent("ose-assistant-ask", { detail: { q: `Please help me check this${fam ? ` for the ${fam} family` : ""}: ${t.title}. ${t.detail} Look up their courses and termly payments, tell me what you think is right, and suggest any change for me to approve.` } }));
    act("help", t.id);
  };
  const open = items.filter((t) => t.status !== "done" && !t.id.startsWith("fam:")), done = items.filter((t) => t.status === "done");
  if (compact && !open.length) return null;
  const row = (t: Todo) => <li key={t.id} className={`ft-item${t.status === "help" ? " ft-help" : ""}${t.status === "done" ? " ft-done" : ""}`}>
    <div className="ft-main"><b>{!compact && t.family && names[t.family] ? `${names[t.family]}: ` : ""}{t.title}</b>{t.status === "help" && <span className="pill info">Assistance asked</span>}{t.status === "done" && <span className="pill good">Resolved {day(t.doneAt)}{t.doneBy ? ` · ${t.doneBy.split(" ")[0]}` : ""}</span>}
      {t.detail && <p className="ft-detail">{t.detail}</p>}
      {!compact && t.family && <Link className="ft-fam" href={`/admin/families/${t.family}`}>{names[t.family] ?? "Open the family"} →</Link>}</div>
    <div className="ft-btns">{t.status === "done" ? <button type="button" className="abtn sm" disabled={pending} onClick={() => act("open", t.id)}>Reopen</button>
      : <><button type="button" className="abtn sm pri" disabled={pending} onClick={() => act("done", t.id)}>Mark as resolved</button>
        <button type="button" className="abtn sm" disabled={pending} onClick={() => help(t)}>✦ Ask for assistance</button></>}</div></li>;
  return <section className="card ft-card"><h2>{compact ? "To check for this family" : `To check (${open.length})`}</h2>
    {!compact && <p className="cs">Things to look into, such as a payment here that doesn’t match the payment sheets. Mark each as resolved, or ask the ✦ Assistant to look into it with you.</p>}
    {open.length ? <ul className="ft-list">{open.map(row)}</ul> : <p className="muted">Nothing to check.</p>}
    {!compact && done.length > 0 && <details className="ft-donebox"><summary>Resolved ({done.length})</summary><ul className="ft-list">{[...done].reverse().map(row)}</ul></details>}
    {!compact && families && <details className="ft-add"><summary>Add something to check</summary>
      <form className="eform" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, fd = new FormData(form); fd.set("op", "add"); fd.set("stay", "1"); start(async () => { await familyTodoAction(fd); form.reset(); router.refresh(); }); }}>
        <label className="fld">What to check<input name="title" required maxLength={200} /></label>
        <label className="fld">Family<select name="family" defaultValue=""><option value="">None</option>{families.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="fld" style={{ gridColumn: "1 / -1" }}>Details<textarea name="detail" rows={3} maxLength={1500} /></label>
        <button className="abtn pri sm" type="submit">Add</button></form></details>}
  </section>;
}
