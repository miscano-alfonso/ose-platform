"use client";
// 20 Dec 2026: "This week" on the Marketing overview (after Attimo's Dashboard). Plan my week's drafts, each with Approve
// (puts it on the calendar for each platform), Schedule and Edit (open it in the post editor on Social), and dismiss.
// With no drafts, the next moments worth posting about. Nothing posts from here without a click.
import { useState } from "react";
import Link from "next/link";

type Draft = { id: string; momentId: string; bookId: string; date: string; time: string; platforms: string[]; title: string; why: string; pic: string; picAt: string;
  text: { facebook: string; instagram: string; short: string }; status: string };
type Next = { id: string; date: string; title: string; kind: string; course: string };
const PLN: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", x: "X", threads: "Threads", bluesky: "Bluesky" };
const DEF = ["instagram", "x", "threads", "bluesky"];
const short = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
async function api(action: string, body?: unknown) {
  const r = await fetch("/admin/social-api?action=" + action, body === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "Unexpected reply (" + r.status + ")" }));
  if (!r.ok || j.error) throw new Error(j.error || "Error " + r.status);
  return j;
}
const link = (base: string, id: string, p: string) => base.replace(/\/$/, "") + "/s/" + encodeURIComponent(id) + "?utm_source=" + p + "&utm_medium=social&utm_campaign=" + encodeURIComponent(id);
function textFor(d: Draft, p: string, base: string) {
  const t = p === "facebook" || p === "linkedin" ? d.text.facebook || d.text.instagram : p === "instagram" ? d.text.instagram || d.text.facebook : d.text.short || d.text.facebook;
  const id = d.bookId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(t || "").replace(new RegExp("https?://[^\\s]*/s/" + id + "(?![\\w.-])", "g"), link(base, d.bookId, p));
}

export function WeekDrafts({ drafts: start, anyDrafts, ai, base, courses, next }: { drafts: Draft[]; anyDrafts: boolean; ai: boolean; base: string; courses: Record<string, { t: string; c: string; r: string }>; next: Next[] }) {
  const [drafts, setDrafts] = useState<Draft[]>(start);
  const [any, setAny] = useState(anyDrafts);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const keep = (L: Draft[]) => { setDrafts(L.filter((d) => d.status === "draft")); setAny(L.length > 0); };
  const where = () => { try { const w = JSON.parse(localStorage.getItem("ose-social-where") || "null"); if (Array.isArray(w) && w.length) return w; } catch { /* the default */ } return DEF; };
  async function plan() {
    setBusy("plan"); setMsg("Writing this week’s posts: about a minute.");
    try { const r = await api("socialplanweek", { platforms: where() }); keep(r.drafts); setMsg(r.added ? `${r.added} draft${r.added === 1 ? "" : "s"} to check${r.failed ? ` (${r.failed} couldn’t be written: try again)` : ""}` : r.failed ? "The drafts couldn’t be written this time. Try again in a minute." : "Every idea this week already has a draft."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "That didn’t work."); }
    setBusy("");
  }
  async function approve(d: Draft) {
    setBusy(d.id); setMsg("");
    try {
      for (const p of d.platforms) await api("socialplansave", { platform: p, date: d.date, bookId: d.bookId, text: textFor(d, p, base), link: link(base, d.bookId, p) });
      const r = await api("socialdraftset", { id: d.id, status: "approved" }); keep(r.drafts); setMsg(`On the calendar for ${short(d.date)}.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "That didn’t work."); }
    setBusy("");
  }
  async function dismiss(d: Draft) {
    setBusy(d.id);
    try { const r = await api("socialdraftset", { id: d.id, status: "dismissed" }); keep(r.drafts); } catch (e) { setMsg(e instanceof Error ? e.message : "That didn’t work."); }
    setBusy("");
  }
  return <>
    <div className="mw-head"><h2 style={{ margin: 0 }}>This week</h2>{drafts.length > 0 && <span className="mw-pill">{drafts.length} draft{drafts.length === 1 ? "" : "s"} to check</span>}
      <span className="grow" />{ai && <button className="abtn" type="button" onClick={plan} disabled={!!busy}>{busy === "plan" ? "Writing…" : any ? "Plan the rest of the week" : "Plan my week"}</button>}</div>
    {msg && <p className="note" role="status" style={{ margin: "0 0 10px" }}>{msg}</p>}
    {drafts.length > 0 ? <>
      <div className="mw-cards">{drafts.map((d) => { const c = courses[d.bookId]; const op = String(d.text.facebook || d.text.instagram || "").split(/\n\s*\n/)[0];
        return <article key={d.id} className="mw-card">
          <span className="mw-when">{short(d.date)} · {d.time}</span>
          <div className="mw-pic" style={{ background: c?.c ?? "#0F1747" }}>{d.pic ? <img className="d" src={`/admin/social-api?action=studiopic&id=${encodeURIComponent(d.pic)}&v=${encodeURIComponent(d.picAt || "")}`} alt="" loading="lazy" /> : c ? <img className="r" src={c.r} alt="" /> : null}</div>
          <b>{d.title}</b><span className="mw-sub">{c?.t ?? ""} · {d.platforms.map((p) => PLN[p] ?? p).join(", ")}</span>
          <p className="mw-op">{op}</p>
          {d.why && <p className="mw-why"><b>Why:</b> {d.why}</p>}
          <div className="mw-acts"><button className="abtn sm pri" type="button" disabled={!!busy} onClick={() => approve(d)}>{busy === d.id ? "Saving…" : "Approve"}</button>
            <Link className="abtn sm" href={`/admin/social?draft=${encodeURIComponent(d.id)}&step=4`}>Schedule</Link>
            <Link className="abtn sm" href={`/admin/social?draft=${encodeURIComponent(d.id)}&step=2`}>Edit</Link>
            <button className="mw-x" type="button" aria-label={`Dismiss the draft about ${d.title}`} title="Dismiss" disabled={!!busy} onClick={() => dismiss(d)}>✕</button></div>
        </article>; })}</div>
      <p className="muted" style={{ margin: "10px 0 0" }}>Approved drafts go on the Calendar for their day, and show under Social today when the day comes. Schedule and Edit open the post on Social with the draft filled in.</p></>
    : <>
      <p className="cs">{any ? "All this week’s drafts are checked." : ai ? "Plan my week: Claude writes a post for each of the week’s moments, for the platforms you post to, ready for you to check." : "The next moments worth posting about, found by Claude."}</p>
      {next.length === 0 ? <p className="muted">None coming up yet.</p> : <div className="list">{next.map((x) => <div key={x.id} className="li"><div className="t"><b>{x.date ? new Date(x.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " : ""}{x.title}</b><span>{x.kind}{x.course ? " · " + x.course : ""}</span></div><Link className="abtn sm" href={`/admin/moments?social=moments&m=${encodeURIComponent(x.id)}`}>Make a post</Link></div>)}</div>}
      <div style={{ marginTop: 10 }}><Link className="abtn" href="/admin/moments">All moments</Link></div></>}
  </>;
}
