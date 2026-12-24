"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GuideSlides } from "./GuideSlides";
import { ASSISTANT_GUIDES } from "./guides";

type Proposal = { id: string; kind: string; params: Record<string, unknown>; summary: string; state?: "applied" | "dismissed"; note?: string; href?: string };
type Msg = { role: "user" | "assistant" | "tool"; text: string };
const ADMIN_SUGGEST = ["Summarise what needs my attention this week", "Who is below 50% attendance this term?", "Which payments have failed and how much is owed?",
  "Draft an email to waiting-list families for KS3 Science", "Plan a free KS3 History workshop for half term", "Which classes are nearly full?"];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const md = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^[-•*] (.*)$/gm, '<span class="ag-li">$1</span>').replace(/<\/span>\n/g, "</span>").replace(/\n/g, "<br>");   // 30 Nov: no blank line after each bullet

/** The floating ✦ Assistant (as in the prototype): looks things up and prepares changes; the admin approves every change. */
// 30 Nov: the same panel serves the teacher Assistant (its own API, suggestions and wording)
// 30 Nov (Alfonso chose these six)
const TEACHER_SUGGEST = ["Make a catch-up task for the students who missed my last lesson", "Suggest adjustments for my students with SEND", "Who hasn’t had any reward points this term?",
  "Write a message to my class about next week’s homework", "Explain a topic in simple steps I can put on a slide", "Write an online quiz for my next lesson"];
export function Assistant({ who = "admin" }: { who?: "admin" | "teacher" }) {
  const api = who === "teacher" ? "/admin/teacher-assistant-api" : "/admin/assistant-api", key = who === "teacher" ? "ose-assistant-t" : "ose-assistant";
  const SUGGEST = who === "teacher" ? TEACHER_SUGGEST : ADMIN_SUGGEST;
  const [open, setOpen] = useState(false), [msgs, setMsgs] = useState<Msg[]>([]), [props, setProps] = useState<Proposal[]>([]), [busy, setBusy] = useState(false), [text, setText] = useState("");
  const [prev, setPrev] = useState<Proposal | null>(null);   // 30 Nov: the card being previewed
  // 30 Nov (Alfonso: "can the assistant have a chat history?"): each chat is saved for its person; History lists them
  const [chatId, setChatId] = useState<string | null>(null), [view, setView] = useState<"chat" | "history">("chat");
  const [chats, setChats] = useState<{ id: string; title: string; updated_at: string; n: number }[] | null>(null), [histNote, setHistNote] = useState("");
  const post = async (action: string, b: unknown) => { const r = await fetch(`${api}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return r.json().catch(() => ({})); };
  useEffect(() => {
    if (busy || !msgs.some((m) => m.role === "user") || msgs.some((m) => m.role === "assistant" && !m.text)) return;
    const t = setTimeout(() => { post("save", { id: chatId, messages: msgs, proposals: props }).then((j) => { if (j?.id && j.id !== chatId) setChatId(j.id); }).catch(() => null); }, 600);
    return () => clearTimeout(t);
  }, [msgs, props, busy]);   // eslint-disable-line react-hooks/exhaustive-deps
  async function showHistory() { setView("history"); setChats(null); const j = await post("history", {}).catch(() => ({})); setChats(j.chats ?? []); setHistNote(j.note ?? ""); }
  async function openChat(id: string) { const j = await post("load", { id }); if (j.chat) { setMsgs(j.chat.messages ?? []); setProps(j.chat.proposals ?? []); setChatId(j.chat.id); setView("chat"); } }
  async function dropChat(id: string) { await post("delete", { id }); setChats((c) => (c ?? []).filter((x) => x.id !== id)); if (id === chatId) { setChatId(null); setMsgs([]); setProps([]); } }
  const newChat = () => { setMsgs([]); setProps([]); setChatId(null); setView("chat"); };
  const body = useRef<HTMLDivElement>(null), router = useRouter(), ctl = useRef<AbortController | null>(null);
  useEffect(() => { try { const s = JSON.parse(sessionStorage.getItem(key) || "null"); if (s) { setMsgs(s.msgs || []); setProps(s.props || []); setChatId(s.chatId ?? null); } } catch { /* fresh */ } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify({ msgs: msgs.slice(-40), props: props.slice(-20), chatId })); } catch { /* private mode */ } body.current?.scrollTo(0, 1e6); }, [msgs, props, open, chatId, key]);

  // 24 Dec: other parts of admin can ask the Assistant something (Families › To check › Ask for assistance)
  useEffect(() => {
    const f = (e: Event) => { const q = (e as CustomEvent<{ q?: string }>).detail?.q; if (!q) return; setOpen(true); setView("chat"); setTimeout(() => ask(q), 60); };
    window.addEventListener("ose-assistant-ask", f); return () => window.removeEventListener("ose-assistant-ask", f);
  });
  async function ask(q: string) {
    if (busy || !q.trim()) return;
    const hist: Msg[] = [...msgs, { role: "user", text: q }];
    setMsgs([...hist, { role: "assistant", text: "" }]); setBusy(true); setText("");
    ctl.current = new AbortController();
    try {
      const r = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, signal: ctl.current.signal,
        body: JSON.stringify({ messages: hist.filter((m) => m.role !== "tool").map((m) => ({ role: m.role, text: m.text })) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
      setMsgs([...hist, ...(j.steps as string[]).map((s) => ({ role: "tool" as const, text: s + "…" })), { role: "assistant", text: j.text }]);
      setProps((p) => [...p, ...(j.proposals as Proposal[])]);
    } catch (e) {
      setMsgs([...hist, { role: "assistant", text: (e as Error).name === "AbortError" ? "(Stopped.)" : (e as Error).message }]);
    }
    setBusy(false);
  }
  async function applyP(p: Proposal) {
    try {
      const r = await fetch(api + "?action=apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: p.kind, params: p.params }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn’t apply it.");
      // 30 Nov (Alfonso: "it says it's saved a draft in the classroom, but I can't see it"): the card stays, with where it went and a
      // link to it (opening a new tab by itself is often blocked by the browser)
      setProps((all) => all.map((x) => x.id === p.id ? { ...x, state: "applied", note: j.message, href: j.href } : x)); setPrev(null);
      if (j.href && !/^https?:/.test(j.href)) router.push(j.href); else router.refresh();
    } catch (e) { setMsgs((m) => [...m, { role: "tool", text: (e as Error).message }]); }
  }
  const shown = props.filter((p) => p.state !== "dismissed");
  return <>
    <button className="ag-btn" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>✦ Assistant</button>
    {open && <aside className="ag" aria-label="Assistant">
      <div className="ag-h"><b>✦ Assistant</b>
        <span className="ag-acts">{/* 30 Nov (Alfonso): how-to slides in the panel itself */}<GuideSlides slides={[...ASSISTANT_GUIDES[who].slides]} title={ASSISTANT_GUIDES[who].title} label="Tips" />
          {!busy && (view === "history" ? <button className="abtn sm" type="button" onClick={() => setView("chat")}>Back</button> : <button className="abtn sm" type="button" onClick={showHistory}>History</button>)}
          {(msgs.length > 0 || view === "history") && !busy && <button className="abtn sm" type="button" onClick={newChat}>New chat</button>}
          <button className="abtn sm" type="button" onClick={() => setOpen(false)} aria-label="Close">✕</button></span>
        <span className="ag-sub">Looks things up and prepares changes. You approve every change.</span></div>
      {view === "history" ? <div className="ag-body ag-hist">
        <p className="ag-note">Your chats with the Assistant, newest first. Only you can see them; they’re kept for 6 months.</p>
        {histNote && <p className="ag-note">{histNote}</p>}
        {chats === null ? <p className="ag-note">Loading…</p> : chats.length === 0 ? <p className="ag-note">No saved chats yet.</p>
          : <ul>{chats.map((c) => <li key={c.id} className={c.id === chatId ? "on" : ""}><button type="button" className="ag-hi" onClick={() => openChat(c.id)}><b>{c.title}</b>
              <span>{new Date(c.updated_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></button>
              <button type="button" className="abtn sm" aria-label={`Delete “${c.title}”`} title="Delete this chat" onClick={() => dropChat(c.id)}>✕</button></li>)}</ul>}
      </div> : <div className="ag-body" ref={body}>
        {msgs.length === 0 && <div className="ag-hello"><p>{who === "teacher" ? "Ask about your classes and students, your next lesson, marking, reports or pay, or ask me to plan or draft something." : "Ask about families, attendance, payments, classes, tasters, 1:1s, workshops or reports, or ask me to draft something."}</p>
          <div className="ag-sugg">{SUGGEST.map((q) => <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}</div></div>}
        {msgs.map((m, i) => m.role === "user" ? <div className="ag-m u" key={i}>{m.text}</div> : m.role === "tool" ? <div className="ag-t" key={i}>{m.text}</div>
          : <div className="ag-m a" key={i} dangerouslySetInnerHTML={{ __html: m.text ? md(m.text) : '<span class="muted">Thinking… (looking things up can take up to a minute)</span>' }} />)}
        {shown.map((p) => <div className={`ag-p${p.state === "applied" ? " done" : ""}`} key={p.id}>
          {p.state === "applied" ? <span className="pill good">Done</span> : <span className="pill info">Proposed change</span>}<b>{p.summary}</b>
          {p.state === "applied" ? <>{p.note && <p className="ag-note">{p.note}</p>}
            {p.href && (/^https?:/.test(p.href) ? <a className="abtn sm pri" href={p.href} target="_blank" rel="noopener">{p.kind === "classwork" ? "Open in Classroom ↗" : "Open it ↗"}</a> : <a className="abtn sm" href={p.href}>Open it →</a>)}</> : <>
          {(p.kind === "email" || p.kind === "chat") && <div className="ag-pre">{String(p.params.body ?? "").slice(0, 400)}</div>}
          {p.kind === "quiz" && <div className="ag-pre">{(p.params.questions as { text: string }[] ?? []).map((q, i) => `${i + 1}. ${q.text}`).join("\n").slice(0, 400)}</div>}
          {p.kind === "classwork" && <div className="ag-pre">{String(p.params.instructions ?? "").slice(0, 400)}</div>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><button className="abtn sm" type="button" onClick={() => setPrev(p)}>Preview</button>
            <button className="abtn sm pri" type="button" onClick={() => applyP(p)}>{applyLabel(p.kind)}</button>
            <button className="abtn sm" type="button" onClick={() => setProps((all) => all.map((x) => x.id === p.id ? { ...x, state: "dismissed" } : x))}>Dismiss</button></div></>}</div>)}
      </div>}
      <form className="ag-in" onSubmit={(e) => { e.preventDefault(); setView("chat"); ask(text); }}>
        <textarea rows={2} value={text} placeholder="Ask the assistant…" disabled={busy} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }} />
        {busy ? <button type="button" className="abtn sm" onClick={() => ctl.current?.abort()}>Stop</button> : <button className="abtn sm pri" type="submit">Send</button>}
      </form>
    </aside>}
    {prev && <div className="ag-prev" role="dialog" aria-modal="true" aria-label={`Preview: ${prev.summary}`} onClick={(e) => { if (e.target === e.currentTarget) setPrev(null); }}>
      <div className="ag-prev-box"><div className="ag-prev-h"><span className="pill info">Preview</span><b>{prev.summary}</b><button className="abtn sm" type="button" onClick={() => setPrev(null)} aria-label="Close">✕</button></div>
        <div className="ag-prev-body"><PreviewBody p={prev} /></div>
        <div className="ag-prev-f"><span className="muted">{prev.kind === "classwork" ? "Saved as a draft: students can’t see it until you assign it in Classroom." : prev.kind === "quiz" ? "Saved as a draft quiz for you to check, change and open." : "Nothing is sent until you press the button."}</span>
          <button className="abtn" type="button" onClick={() => setPrev(null)}>Close</button><button className="abtn pri" type="button" onClick={() => applyP(prev)}>{applyLabel(prev.kind)}</button></div></div>
    </div>}
  </>;
}

const applyLabel = (k: string) => k === "email" || k === "chat" ? "Open to review and send" : k === "classwork" ? "Save as draft in Classroom" : k === "quiz" ? "Save the quiz to check" : "Apply";
type PQ = { type: string; text: string; options?: string[]; answer: unknown; marks?: number; explain?: string };
/** 30 Nov (Alfonso: "a preview button in the assistant to see work produced before it is sent"): the whole piece, readable. */
function PreviewBody({ p }: { p: Proposal }) {
  const x = p.params, s = (k: string) => String(x[k] ?? "");
  if (p.kind === "email") return <><p className="ag-pv-k">Subject</p><h3>{s("subject")}</h3><div className="ag-pv-text">{s("body")}</div></>;
  if (p.kind === "chat") return <><p className="ag-pv-k">New thread in the class chat</p><h3>{s("topic")}</h3><div className="ag-pv-text">{s("body")}</div></>;
  if (p.kind === "classwork") return <><p className="ag-pv-k">Google Classroom assignment (draft){x.max_points ? ` · ${x.max_points} points` : ""}{x.due_date ? ` · due ${s("due_date")}` : ""}</p><h3>{s("title")}</h3><div className="ag-pv-text">{s("instructions")}</div></>;
  if (p.kind === "quiz") { const qs = (x.questions as PQ[]) ?? [];
    return <><p className="ag-pv-k">Quiz · {qs.length} questions · {qs.reduce((a, q) => a + (q.marks ?? 1), 0)} marks{x.due_date ? ` · due ${s("due_date")}` : ""}</p><h3>{s("title")}</h3>{s("intro") && <p>{s("intro")}</p>}
      <ol className="ag-pv-q">{qs.map((q, i) => <li key={i}><b>{q.text}</b> <span className="muted">({q.marks ?? 1} mark{(q.marks ?? 1) === 1 ? "" : "s"})</span>
        {q.options && <ul>{q.options.map((o, k) => { const right = Array.isArray(q.answer) ? (q.answer as number[]).includes(k) : q.answer === k; return <li key={k} className={right ? "right" : ""}>{o}{right && " ✓"}</li>; })}</ul>}
        {q.type === "short" && <p className="ag-pv-a">Accepted: {(q.answer as string[]).join(" or ")}</p>}
        {q.type === "number" && <p className="ag-pv-a">Answer: {String((q.answer as { value: number }).value)}{(q.answer as { within: number }).within ? ` (± ${(q.answer as { within: number }).within})` : ""}</p>}
        {q.explain && <p className="ag-pv-x">{q.explain}</p>}</li>)}</ol></>; }
  return <><h3>{p.summary}</h3><dl className="ag-pv-dl">{Object.entries(x).map(([k, v]) => <div key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd></div>)}</dl></>;
}
