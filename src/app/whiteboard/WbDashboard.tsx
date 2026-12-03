"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import "./wb.css";

// 3 Dec (Alfonso): the whiteboards dashboard. Teachers see their subject folders and their own folders; guests see their
// own folders. New board (blank or from a template), open, rename, move, duplicate, share (view / edit links), delete to
// the bin (kept 30 days), restore. Boards open in the editor at /whiteboard/b/<id>.
type El = { t: string; x?: number; y?: number; w?: number; h?: number; c?: string; p?: number[][]; s?: string };
type Frame = { name: string; x: number; y: number; w: number; h: number };
type Board = { id: string; title: string; folder_id: string | null; subject_id: string | null; updated_at: string; deleted_at: string | null; view_on: boolean; edit_on: boolean; data: { els: El[]; frames: Frame[] } };
type Data = { boards: Board[]; folders: { id: string; name: string; boards: number }[]; subjects: { id: string; name: string; colour: string }[]; owner: { kind: "user"; name: string } | { kind: "guest"; days: number } };
type Dlg = { k: "new" } | { k: "rename" | "move" | "share" | "delete" | "purge"; b: Board } | { k: "folder"; id?: string; name?: string } | { k: "folder-delete"; id: string; name: string };
type View = { k: "all" } | { k: "bin" } | { k: "folder"; id: string } | { k: "subject"; id: string } | { k: "loose" };
const API = "/admin/wb-api";
const post = async (b: Record<string, unknown>) => { const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "That didn’t work."); return j; };
const when = (s: string) => { const d = new Date(s), m = (Date.now() - d.getTime()) / 60e3;
  return m < 1 ? "just now" : m < 60 ? `${Math.round(m)} min ago` : m < 1440 && d.getDate() === new Date().getDate() ? `today ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };

const LESSON: Frame[] = [{ name: "Starter", x: 0, y: 0, w: 560, h: 420 }, { name: "Main task", x: 620, y: 0, w: 820, h: 420 }, { name: "Your turn: one sticky each", x: 0, y: 490, w: 1440, h: 330 }, { name: "Exit ticket", x: 1500, y: 0, w: 420, h: 820 }];
const TEMPLATES: { id: string; name: string; hint: string; data: { els: El[]; frames: Frame[] } }[] = [
  { id: "blank", name: "Blank board", hint: "Start from nothing", data: { els: [], frames: [] } },
  { id: "lesson", name: "Lesson", hint: "Starter, main task, your turn, exit ticket", data: { els: [{ t: "text", x: 28, y: 30, s: "Starter question" }, { t: "text", x: 650, y: 30, s: "Today’s topic" }, { t: "text", x: 1530, y: 30, s: "One thing I learned today" }], frames: LESSON } },
  { id: "mind", name: "Mind map", hint: "A topic in the middle", data: { els: [{ t: "ellipse", x: 300, y: 200, w: 200, h: 100, c: "#1d7fd1" }, { t: "text", x: 350, y: 235, s: "Topic" }, ...[[40, 40], [560, 40], [40, 360], [560, 360]].map(([x, y]) => ({ t: "note", x, y, w: 160, h: 100, c: "#f7e27a", s: "Idea" }))], frames: [] } },
  { id: "kwl", name: "Know · Want · Learned", hint: "Three columns", data: { els: ["Know", "Want to know", "Learned"].flatMap((s, i) => [{ t: "rect", x: i * 240, y: 0, w: 220, h: 360, c: ["#1d7fd1", "#d9a400", "#1f9d5b"][i] }, { t: "text", x: i * 240 + 16, y: 14, s }]), frames: [] } },
];

/** A small picture of the board: notes as coloured blocks, shapes and drawings as lines. */
function Thumb({ d }: { d: Board["data"] }) {
  const els = d?.els ?? [], fr = d?.frames ?? [];
  const pts: number[][] = [];
  els.forEach((e) => { if (e.p) e.p.forEach((q) => pts.push(q)); else if (e.x != null) { pts.push([e.x, e.y ?? 0]); pts.push([e.x + (e.w ?? 120), (e.y ?? 0) + (e.h ?? 30)]); } });
  fr.forEach((f) => { pts.push([f.x, f.y]); pts.push([f.x + f.w, f.y + f.h]); });
  if (!pts.length) return <div className="wb-thumb empty"><span>Empty board</span></div>;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x0 = Math.min(...xs) - 30, y0 = Math.min(...ys) - 30, w = Math.max(...xs) - x0 + 30, h = Math.max(...ys) - y0 + 30;
  const ink = (c?: string) => !c || c === "ink" ? "var(--ink)" : c;
  return <svg className="wb-thumb" viewBox={`${x0} ${y0} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    {fr.map((f, i) => <rect key={"f" + i} x={f.x} y={f.y} width={f.w} height={f.h} rx={16} fill="none" stroke="var(--muted)" strokeOpacity={.55} strokeWidth={Math.max(3, w / 160)} strokeDasharray="12 10" />)}
    {els.slice(0, 400).map((e, i) => e.t === "note" ? <rect key={i} x={e.x} y={e.y} width={e.w ?? 160} height={e.h ?? 110} rx={6} fill={e.c ?? "#f7e27a"} />
      : e.t === "rect" ? <rect key={i} x={Math.min(e.x!, e.x! + (e.w ?? 0))} y={Math.min(e.y!, e.y! + (e.h ?? 0))} width={Math.abs(e.w ?? 0)} height={Math.abs(e.h ?? 0)} rx={12} fill="none" stroke={ink(e.c)} strokeWidth={Math.max(3, w / 200)} />
      : e.t === "ellipse" ? <ellipse key={i} cx={e.x! + (e.w ?? 0) / 2} cy={e.y! + (e.h ?? 0) / 2} rx={Math.abs((e.w ?? 0) / 2)} ry={Math.abs((e.h ?? 0) / 2)} fill="none" stroke={ink(e.c)} strokeWidth={Math.max(3, w / 200)} />
      : e.t === "arrow" ? <line key={i} x1={e.x} y1={e.y} x2={e.x! + (e.w ?? 0)} y2={e.y! + (e.h ?? 0)} stroke={ink(e.c)} strokeWidth={Math.max(3, w / 200)} />
      : e.t === "path" && e.p ? <polyline key={i} points={e.p.map((q) => q.join(",")).join(" ")} fill="none" stroke={ink(e.c)} strokeWidth={Math.max(3, w / 220)} strokeLinecap="round" />
      : e.t === "text" ? <rect key={i} x={e.x} y={e.y} width={Math.min(260, (e.s?.length ?? 6) * 11)} height={16} rx={4} fill="var(--muted)" opacity={.45} /> : null)}
  </svg>;
}

export function WbDashboard({ home }: { home: "teacher" | "guest" }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState(""), [view, setView] = useState<View>({ k: "all" }), [q, setQ] = useState("");
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { try { const r = await fetch(`${API}?action=list`, { cache: "no-store" }); setD(await r.json()); } catch { setErr("Couldn’t load your boards. Check your connection and refresh."); } }, []);
  useEffect(() => { load(); }, [load]);
  const toast = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3000); };
  const run = async (b: Record<string, unknown>, done?: string) => { try { const r = await post(b); if (done) toast(done); await load(); return r; } catch (e) { toast((e as Error).message); } };
  const open = (id: string) => { location.href = `/whiteboard/b/${id}`; };
  const boards = useMemo(() => (d?.boards ?? []).filter((b) => (view.k === "bin" ? !!b.deleted_at : !b.deleted_at)
    && (view.k === "folder" ? b.folder_id === view.id : view.k === "subject" ? b.subject_id === view.id : view.k === "loose" ? !b.folder_id && !b.subject_id : true)
    && (!q || b.title.toLowerCase().includes(q.toLowerCase()))), [d, view, q]);
  if (err) return <p className="note msg bad">{err}</p>;
  if (!d) return <p className="muted">Loading your boards…</p>;
  const teacher = d.owner.kind === "user";
  const title = view.k === "all" ? "All boards" : view.k === "bin" ? "Bin" : view.k === "loose" ? "Not in a folder" : view.k === "folder" ? d.folders.find((f) => f.id === view.id)?.name ?? "Folder" : d.subjects.find((s) => s.id === view.id)?.name ?? "Subject";
  const count = (f: (b: Board) => boolean) => d.boards.filter((b) => !b.deleted_at && f(b)).length;
  const binN = d.boards.filter((b) => b.deleted_at).length;
  const here = view.k === "folder" ? { folder: view.id } : view.k === "subject" ? { subject: view.id } : {};
  const Nav = ({ v, label, n, colour }: { v: View; label: string; n: number; colour?: string }) => <button type="button" className={`wb-nav${JSON.stringify(v) === JSON.stringify(view) ? " on" : ""}`} onClick={() => setView(v)}>
    {colour && <i style={{ background: colour }} />}<span>{label}</span><small>{n}</small></button>;
  return <div className="wb">
    <aside className="wb-side">
      <button type="button" className="abtn pri wb-new" onClick={() => setDlg({ k: "new" })}>+ New board</button>
      <Nav v={{ k: "all" }} label="All boards" n={count(() => true)} />
      <Nav v={{ k: "loose" }} label="Not in a folder" n={count((b) => !b.folder_id && !b.subject_id)} />
      {teacher && d.subjects.length > 0 && <><p className="wb-h">Subjects</p>{d.subjects.map((s) => <Nav key={s.id} v={{ k: "subject", id: s.id }} label={s.name} colour={s.colour} n={count((b) => b.subject_id === s.id)} />)}</>}
      <p className="wb-h">My folders <button type="button" className="wb-plus" onClick={() => setDlg({ k: "folder" })} aria-label="New folder" title="New folder">+</button></p>
      {d.folders.length === 0 && <p className="wb-empty-f">No folders yet.</p>}
      {d.folders.map((f) => <div key={f.id} className="wb-frow"><Nav v={{ k: "folder", id: f.id }} label={f.name} n={f.boards} />
        <details className="wb-fmenu"><summary aria-label={`Folder options: ${f.name}`}>⋯</summary><div><button type="button" onClick={() => setDlg({ k: "folder", id: f.id, name: f.name })}>Rename</button><button type="button" onClick={() => setDlg({ k: "folder-delete", id: f.id, name: f.name })}>Delete folder</button></div></details></div>)}
      <div className="wb-gap" /><Nav v={{ k: "bin" }} label="Bin" n={binN} />
      {!teacher && <p className="wb-guest">You’re using the whiteboard as a guest. Boards are kept on this browser and deleted {d.owner.kind === "guest" ? d.owner.days : 30} days after your last change. {home === "guest" && <>OH-SO ED teachers: <a href="/admin/teacher/whiteboards">sign in</a> to keep yours.</>}</p>}
    </aside>
    <section className="wb-main">
      <div className="wb-top"><h2>{title}</h2><span className="grow" /><input className="wb-search" type="search" placeholder="Search boards" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search boards" /></div>
      {view.k === "bin" && <p className="muted">Deleted boards stay here for 30 days, then they’re gone for good.</p>}
      {boards.length === 0 ? <div className="wb-none"><b>{view.k === "bin" ? "The bin is empty." : q ? "No boards match." : "No boards here yet."}</b>{view.k !== "bin" && !q && <button type="button" className="abtn pri" onClick={() => setDlg({ k: "new" })}>+ New board</button>}</div>
      : <div className="wb-grid">{boards.map((b) => { const s = d.subjects.find((x) => x.id === b.subject_id), f = d.folders.find((x) => x.id === b.folder_id);
        return <article key={b.id} className="wb-card">
          <button type="button" className="wb-open" onClick={() => b.deleted_at ? null : open(b.id)} disabled={!!b.deleted_at} aria-label={`Open ${b.title}`}><Thumb d={b.data} /></button>
          <div className="wb-meta"><div className="t"><b title={b.title}>{b.title}</b><span>{b.deleted_at ? `Deleted ${when(b.deleted_at)}` : `Edited ${when(b.updated_at)}`}</span>
            <span className="wb-tags">{s && <em style={{ ["--c" as string]: s.colour }}>{s.name}</em>}{f && <em>{f.name}</em>}{(b.view_on || b.edit_on) && <em className="sh">{b.edit_on ? "Shared: can edit" : "Shared: can view"}</em>}</span></div>
            <details className="wb-menu"><summary aria-label={`Options for ${b.title}`}>⋯</summary><div>
              {b.deleted_at ? <><button type="button" onClick={() => run({ action: "restore", id: b.id }, "Board restored")}>Restore</button><button type="button" className="bad" onClick={() => setDlg({ k: "purge", b })}>Delete for good</button></>
              : <><button type="button" onClick={() => open(b.id)}>Open</button><button type="button" onClick={() => setDlg({ k: "rename", b })}>Rename</button><button type="button" onClick={() => setDlg({ k: "move", b })}>Move to a folder</button>
                <button type="button" onClick={() => run({ action: "duplicate", id: b.id }, "Copy made")}>Duplicate</button><button type="button" onClick={() => setDlg({ k: "share", b })}>Share</button>
                <button type="button" className="bad" onClick={() => setDlg({ k: "delete", b })}>Delete</button></>}
            </div></details></div>
        </article>; })}</div>}
    </section>
    {dlg && <Dialog d={d} dlg={dlg} here={here} close={() => setDlg(null)} run={run} open={open} />}
    <div className={`wb-toast${msg ? " show" : ""}`} role="status">{msg}</div>
  </div>;
}

function Dialog({ d, dlg, here, close, run, open }: { d: Data; dlg: Dlg;
  here: { folder?: string; subject?: string }; close: () => void; run: (b: Record<string, unknown>, done?: string) => Promise<{ id?: string } | undefined>; open: (id: string) => void }) {
  const b = "b" in dlg ? dlg.b : undefined, fid = "id" in dlg ? dlg.id : undefined, fname = "name" in dlg ? dlg.name : undefined;
  const [name, setName] = useState(dlg.k === "rename" ? b!.title : dlg.k === "folder" ? fname ?? "" : ""), [tpl, setTpl] = useState("lesson");
  const [dest, setDest] = useState(b ? (b.subject_id ? `s:${b.subject_id}` : b.folder_id ? `f:${b.folder_id}` : "") : here.subject ? `s:${here.subject}` : here.folder ? `f:${here.folder}` : "");
  const [copied, setCopied] = useState("");
  const base = typeof location !== "undefined" ? location.origin : "";
  const destPick = <label className="fld">Folder<select value={dest} onChange={(e) => setDest(e.target.value)}><option value="">Not in a folder</option>
    {d.subjects.length > 0 && <optgroup label="Subjects">{d.subjects.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}</optgroup>}
    {d.folders.length > 0 && <optgroup label="My folders">{d.folders.map((f) => <option key={f.id} value={`f:${f.id}`}>{f.name}</option>)}</optgroup>}</select></label>;
  const where = () => ({ folder: dest.startsWith("f:") ? dest.slice(2) : null, subject: dest.startsWith("s:") ? dest.slice(2) : null });
  const [links, setLinks] = useState<{ view_token: string | null; edit_token: string | null; view_on: boolean; edit_on: boolean } | null>(null);
  useEffect(() => { if (dlg.k === "share" && b) fetch(`${API}?action=board&id=${b.id}`).then((r) => r.json()).then(setLinks).catch(() => null); }, [dlg.k, b]);
  const share = async (p: Record<string, unknown>) => { await run({ action: "share", id: b!.id, ...p }); const r = await fetch(`${API}?action=board&id=${b!.id}`).then((x) => x.json()); setLinks(r); };
  const copy = async (k: string, url: string) => { try { await navigator.clipboard.writeText(url); setCopied(k); setTimeout(() => setCopied(""), 2000); } catch { setCopied("fail"); } };
  return <div className="wb-dlg" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) close(); }}><div className="wb-box">
    {dlg.k === "new" && <form onSubmit={async (e) => { e.preventDefault(); const t = TEMPLATES.find((x) => x.id === tpl)!; const r = await run({ action: "create", title: name || (tpl === "blank" ? "Untitled board" : t.name), template: t.data, ...where() }); if (r?.id) open(r.id); }}>
      <h2>New board</h2><label className="fld">Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Photosynthesis, Lesson 9" /></label>
      <div className="wb-tpls" role="radiogroup" aria-label="Start from">{TEMPLATES.map((t) => <label key={t.id} className={tpl === t.id ? "on" : ""}><input type="radio" name="tpl" checked={tpl === t.id} onChange={() => setTpl(t.id)} /><b>{t.name}</b><span>{t.hint}</span></label>)}</div>
      {destPick}<div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button className="abtn pri" type="submit">Create and open</button></div></form>}
    {dlg.k === "rename" && <form onSubmit={async (e) => { e.preventDefault(); await run({ action: "rename", id: b!.id, title: name }, "Renamed"); close(); }}><h2>Rename board</h2>
      <label className="fld">Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></label><div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button className="abtn pri" type="submit">Save</button></div></form>}
    {dlg.k === "move" && <form onSubmit={async (e) => { e.preventDefault(); await run({ action: "move", id: b!.id, ...where() }, "Moved"); close(); }}><h2>Move “{b!.title}”</h2>{destPick}
      <div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button className="abtn pri" type="submit">Move</button></div></form>}
    {dlg.k === "folder" && <form onSubmit={async (e) => { e.preventDefault(); await run(fid ? { action: "folder_rename", folder: fid, name } : { action: "folder_create", name }, fid ? "Folder renamed" : "Folder made"); close(); }}>
      <h2>{fid ? "Rename folder" : "New folder"}</h2><label className="fld">Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="e.g. Revision" /></label>
      <div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button className="abtn pri" type="submit">{fid ? "Save" : "Make folder"}</button></div></form>}
    {dlg.k === "folder-delete" && <><h2>Delete the folder “{fname}”?</h2><p>Its boards aren’t deleted: they move to “Not in a folder”.</p>
      <div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button type="button" className="abtn danger" onClick={async () => { await run({ action: "folder_delete", folder: fid }, "Folder deleted"); close(); }}>Delete folder</button></div></>}
    {dlg.k === "delete" && <><h2>Delete “{b!.title}”?</h2><p>It goes to the bin for 30 days, so you can restore it. {(b!.view_on || b!.edit_on) && "Its shared links stop working."}</p>
      <div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button type="button" className="abtn danger" onClick={async () => { await run({ action: "delete", id: b!.id }, "Moved to the bin"); close(); }}>Delete</button></div></>}
    {dlg.k === "purge" && <><h2>Delete “{b!.title}” for good?</h2><p>This can’t be undone.</p>
      <div className="wb-acts"><button type="button" className="abtn" onClick={close}>Cancel</button><button type="button" className="abtn danger" onClick={async () => { await run({ action: "purge", id: b!.id }, "Deleted for good"); close(); }}>Delete for good</button></div></>}
    {dlg.k === "share" && <><h2>Share “{b!.title}”</h2><p className="muted">Anyone with a link can open the board, without an account. Switch a link off to stop it working.</p>
      {!links ? <p className="muted">Loading…</p> : <>{([["view", "Can view", "They can look and move around, but not change anything."], ["edit", "Can edit", "They can add, draw and change things, like you."]] as const).map(([k, l, h]) => { const on = k === "view" ? links.view_on : links.edit_on, url = `${base}/whiteboard/s/${k === "view" ? links.view_token : links.edit_token}`;
        return <div key={k} className="wb-share"><div className="sw2"><span><b>{l}</b><small>{h}</small></span><button type="button" className={`tog${on ? " on" : ""}`} aria-pressed={on} aria-label={`${l} link`} onClick={() => share({ [k]: !on })} /></div>
          {on && <div className="wb-link"><input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label={`${l} link`} /><button type="button" className="abtn sm" onClick={() => copy(k, url)}>{copied === k ? "Copied" : "Copy"}</button></div>}</div>; })}
        {copied === "fail" && <p className="muted">Couldn’t copy: select the link and copy it yourself.</p>}
        <button type="button" className="abtn sm" onClick={() => share({ reset: true })}>Make new links (the old ones stop working)</button></>}
      <div className="wb-acts"><button type="button" className="abtn pri" onClick={close}>Done</button></div></>}
  </div></div>;
}
