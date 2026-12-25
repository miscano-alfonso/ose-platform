"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { goLiveAction } from "../../actions";

type Row = { id: string; phase: string; title: string; detail: string; who: string; href?: string; custom?: boolean; status: "open" | "help" | "done"; doneAt?: string; doneBy?: string; check: boolean | null };
type Phase = { id: string; title: string; note: string };
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** 24 Dec (Alfonso): the Countdown to-do list, phase by phase: Mark as resolved, Reopen, ✦ Ask for assistance (opens the
 *  Assistant with the item), and the office's own items. An item the site can check for itself says so. */
export function GoLiveList({ rows, phases, date }: { rows: Row[]; phases: Phase[]; date: string }) {
  const router = useRouter(), [pending, start] = useTransition();
  const act = (op: string, id: string) => start(async () => { const fd = new FormData(); fd.set("op", op); fd.set("id", id); fd.set("stay", "1"); await goLiveAction(fd); router.refresh(); });
  const help = (r: Row) => {
    window.dispatchEvent(new CustomEvent("ose-assistant-ask", { detail: { q: `I'm getting ready to move OH-SO ED's website (ohsoed.co.uk) from TechSaga to the new platform, switching on ${date}. Please help me with this step: ${r.title}. ${r.detail} Walk me through it one step at a time, check anything you can see in the admin, and never ask me to paste passwords or keys to you.` } }));
    act("help", r.id);
  };
  const isDone = (r: Row) => r.status === "done" || r.check === true;
  const item = (r: Row) => <li key={r.id} className={`ft-item${r.status === "help" ? " ft-help" : ""}${isDone(r) ? " ft-done" : ""}`}>
    <div className="ft-main"><b>{r.title}</b>
      <span className="gl-tags"><span className="pill mute">{r.who}</span>
        {r.status === "help" && <span className="pill info">Assistance asked</span>}
        {r.status === "done" && <span className="pill good">Resolved {day(r.doneAt)}{r.doneBy ? ` · ${r.doneBy.split(" ")[0]}` : ""}</span>}
        {r.status !== "done" && r.check === true && <span className="pill good">Checked by the site</span>}
        {r.status !== "done" && r.check === false && <span className="pill warn">Not done yet</span>}</span>
      {r.detail && <p className="ft-detail">{r.detail}</p>}
      {r.href && <Link className="ft-fam" href={r.href}>Open →</Link>}</div>
    <div className="ft-btns">{r.status === "done" ? <button type="button" className="abtn sm" disabled={pending} onClick={() => act("open", r.id)}>Reopen</button>
      : <><button type="button" className="abtn sm pri" disabled={pending} onClick={() => act("done", r.id)}>Mark as resolved</button>
        <button type="button" className="abtn sm" disabled={pending} onClick={() => help(r)}>✦ Ask for assistance</button></>}
      {r.custom && <button type="button" className="abtn sm" disabled={pending} onClick={() => act("del", r.id)} title="Remove this item">Remove</button>}</div></li>;
  return <>
    {phases.map((p) => { const L = rows.filter((r) => r.phase === p.id); if (!L.length) return null;
      const open = L.filter((r) => !isDone(r)), done = L.filter(isDone);
      return <section className="card ft-card gl-phase" key={p.id}>
        <div className="gl-ph"><h2>{p.title}</h2><span className={`pill ${open.length ? "warn" : "good"}`}>{done.length} of {L.length} done</span></div>
        <p className="cs">{p.note}</p>
        {open.length ? <ul className="ft-list">{open.map(item)}</ul> : <p className="muted">All done.</p>}
        {done.length > 0 && <details className="ft-donebox"><summary>Done ({done.length})</summary><ul className="ft-list">{done.map(item)}</ul></details>}
      </section>; })}
    <section className="card"><details className="ft-add" open={false}><summary>Add something to do</summary>
      <form className="eform" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, fd = new FormData(form); fd.set("op", "add"); fd.set("stay", "1"); start(async () => { await goLiveAction(fd); form.reset(); router.refresh(); }); }}>
        <label className="fld">What to do<input name="title" required maxLength={200} /></label>
        <label className="fld">Where it goes<select name="phase" defaultValue="data">{phases.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <label className="fld" style={{ gridColumn: "1 / -1" }}>Details<textarea name="detail" rows={3} maxLength={1500} /></label>
        <button className="abtn pri sm" type="submit" disabled={pending}>Add</button></form></details></section>
  </>;
}
