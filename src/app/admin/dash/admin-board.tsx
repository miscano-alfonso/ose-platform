import { NotifyBell } from "../../NotifyBell";
import { ScrollNow } from "./ScrollNow";
import Link from "next/link";
import { openFlags, ruleLabel } from "@/lib/chat-safety";
import { getDashboard, getDashboardMore } from "@/lib/admin-data";
import type { Staff } from "@/lib/auth";
import { inboxList, inboxStatus } from "@/lib/inbox";
import { listThreads } from "@/lib/community";
import { officeThreads } from "@/lib/office-messages";
import { linkOptions, myLinks, DEFAULT_LINKS } from "@/lib/hero-links";
import { QuickLinks } from "./QuickLinks";
import { JoinOpen } from "../../LessonClock";
import { studentOverview } from "@/lib/student-overview";
import { readClassroomAction } from "../actions";
import { money, dayMonth, yearLabel } from "@/lib/format";
import { MoreList } from "../MoreList";
import { notInPlan, type PlanId } from "@/lib/plan";
import type { BoardModule } from "../BentoBoard";
import { LiveMessages } from "../LiveMessages";
import { messagesStamp } from "@/lib/live-stamp";
import { markingOverview } from "@/lib/marking";
import { moreAttention, digestUsers } from "@/lib/attention";
import { goLive, daysTo, PHASES } from "@/lib/golive";
import { AttentionList } from "./AttentionList";
import { attentionDigestAction } from "../actions";

const PILL: Record<string, [string, string]> = { failed: ["bad", "Payment failed"], full: ["warn", "Class full"], almost: ["warn", "Almost full"], enquiry: ["info", "New enquiry"], waitlist: ["mute", "Waiting list"],
  clash: ["bad", "Timetable clash"], lesson: ["warn", "Lesson change"], access: ["bad", "Lesson access"], low: ["warn", "Low attendance"], chat: ["bad", "Chat alert"],
  check: ["warn", "To check"], family: ["warn", "Payments"], report: ["info", "Reports"], marking: ["warn", "Marking"] };   // 24 Dec: anything that needs attention
const LOW = 50;
const DAY = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

/** A small ring gauge, 0–100. */
function Ring({ pct, tone = "brand" }: { pct: number | null; tone?: "brand" | "good" | "warn" | "bad" }) {
  const r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct ?? 0));
  return <svg className={`dx-ring ${tone}`} viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r={r} className="trk" />
    <circle cx="32" cy="32" r={r} className="val" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 32 32)" /></svg>;
}

const Ico = ({ d }: { d: string }) => <span className="dx-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></span>;
const I = {
  users: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 1 0 0-6M22 20c0-3-2-5-4-5",
  seat: "M5 11V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5M3 11h18v5H3zM6 16v4M18 16v4",
  pound: "M16 6a4 4 0 0 0-7 2v4H6M6 12h8M9 12v3c0 2-1 4-3 5h12",
  cal: "M4 6h16v14H4zM4 10h16M9 3v5M15 3v5",
  check: "M4 12l5 5L20 6",
  alert: "M12 3l10 18H2zM12 10v5M12 18h.01",
  meet: "M3 7h12v10H3zM15 11l6-4v10l-6-4",
};


/** The admin home's modules (also used by the Solo dashboard, which mixes them with the teacher's). */
export async function adminModules(me: Staff, plan: PlanId | null): Promise<BoardModule[]> {
  const [{ t, attention }, m, flags, box, threads, officeAll, gl] = await Promise.all([getDashboard(), getDashboardMore(LOW), openFlags().catch(() => []), inboxStatus().catch(() => null), listThreads(null, "open").catch(() => []), officeThreads("replies").catch(() => []), goLive().catch(() => null)]);
  const waitCut = Date.now() - 2 * 864e5, waiting = threads.filter((x) => x.last_sender === "parent" && Date.parse(x.last_message_at) < waitCut).length;
  const liveStamp = await messagesStamp();   // 26 Nov: the Messages box updates by itself
  // 28 Nov: the Tasters tile shows how tasters are going (came, enrolled) and where the latest ones are in their journey
  const tj = await import("@/lib/taster-journey").then((x) => x.tasterJourneys(90)).catch(() => []);
  const tfn = await import("@/lib/taster-journey").then((x) => x.tasterFunnel(tj, 90));
  const nowMs = Date.now();
  const tLatest = [...tj.filter((j) => j.outcome === "upcoming").sort((a, b) => Date.parse(a.starts) - Date.parse(b.starts)), ...tj.filter((j) => j.outcome !== "upcoming" && j.outcome !== "cancelled" && Date.parse(j.starts) < nowMs)].slice(0, 4);
  const [linkOpts, mine, so, la] = await Promise.all([linkOptions((h) => !notInPlan(plan, h)), myLinks(me.id), studentOverview({ termOnly: true }).catch(() => null),   // 26 Nov: this term's work only
    import("@/lib/lesson-access").then((m) => m.accessAlerts(7)).catch(() => ({ strangers: 0, open: 0 }))]);
  const sAgo = (iso: string) => { const n = Math.round((Date.now() - Date.parse(iso)) / 60000); return n < 1 ? "just now" : n < 60 ? `${n} min ago` : n < 1440 ? `${Math.round(n / 60)} h ago` : `${Math.round(n / 1440)} days ago`; };
  // students needing a nudge: most missing work first, then lowest attendance
  const worry = so ? so.rows.filter((r) => r.missing > 0 || (r.att != null && r.held >= 3 && r.att < 85))
    .sort((a, b) => b.missing - a.missing || (a.att ?? 100) - (b.att ?? 100)) : [];
  const handRate = so && so.totals.due ? Math.round((so.totals.handed / so.totals.due) * 100) : null;
  const replies = officeAll.filter((x) => x.unread > 0);
  // 27 Nov (Alfonso): every teacher's marking, so the office can keep tabs
  const mk = await markingOverview().catch(() => null);
  const mkQ = mk?.queue ?? [], mkOver = mkQ.filter((x) => x.daysLeft < 0).reduce((a, x) => a + x.toMark, 0);   // 5 Dec: hand-ins, not pieces
  const mkMarked = mk ? mk.teachers.reduce((a, x) => a + x.marked30, 0) : 0, mkOnTime = mk ? mk.teachers.reduce((a, x) => a + x.onTime30, 0) : 0;
  const fromParent = threads.filter((x) => x.last_sender === "parent").length + replies.length;
  const mail = box?.connected ? await inboxList("new").catch(() => ({ rows: [], unread: 0 })) : { rows: [], unread: 0 };
  const ago = (iso: string) => { const h = (Date.now() - Date.parse(iso)) / 3600e3; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 24 ? `${Math.round(h)} h ago` : dayMonth(iso.slice(0, 10)); };
  const pct = t.capacity ? Math.round((t.taken / t.capacity) * 100) : 0;
  const lessonReqs = await import("@/lib/lesson-changes").then((x) => x.changeRequests("pending")).catch(() => []);
  const [more, digest] = await Promise.all([moreAttention().catch(() => []), digestUsers().catch(() => [] as string[])]), digestOn = digest.includes(me.id);
  const items = [...flags.slice(0, 6).map((x) => ({ kind: "chat", title: `${x.rules.includes("wellbeing") ? "Urgent: " : ""}${x.rules.map(ruleLabel).join(", ")} · ${x.sender}`,
      detail: `${x.blocked ? "Blocked: " : ""}“${x.body.length > 70 ? x.body.slice(0, 70) + "…" : x.body}” · ${x.chat}`, href: "/admin/student-chat#alerts" })),
    ...attention.filter((a) => a.kind === "failed"),
    // 5 Nov: someone who isn't on a class's register was in its lesson, or a class's Meet link is open to anyone
    ...(la.strangers ? [{ kind: "access", title: `${la.strangers} ${la.strangers === 1 ? "person" : "people"} not on the register in lessons`, detail: "this week · see who, and which lessons", href: "/admin/students/access" }] : []),
    ...(la.open ? [{ kind: "access", title: `${la.open} class Meet link${la.open === 1 ? " is" : "s are"} open to anyone`, detail: "set them to Restricted in Meet", href: "/admin/students/access#meet" }] : []),
    // 26 Nov: teachers asking to cancel or move a lesson
    ...lessonReqs.map((r) => ({ kind: "lesson", title: `${r.requester ?? r.teacher ?? "A teacher"}: ${r.kind === "move" ? "move" : "cancel"} ${r.cls}`, detail: `${dayMonth(r.date)} ${r.start}${r.kind === "move" && r.new_date ? ` → ${dayMonth(r.new_date)} ${r.new_start}` : ""} · “${r.reason}”`, href: "/admin/lesson-changes" })),
    ...m.clashes.map((c) => ({ kind: "clash", title: c.title, detail: c.detail, href: "/admin/timetable-setup#clashes" })),
    // 24 Dec (Alfonso): to-dos, families, reports and marking; low attendance as one line, so it doesn't fill the list
    ...more,
    ...(m.att.low.length ? [{ kind: "low", title: `${m.att.low.length} student${m.att.low.length === 1 ? "" : "s"} below ${LOW}% attendance`, detail: m.att.low.slice(0, 3).map((x) => `${x.name} ${x.pct}%`).join(" · ") + (m.att.low.length > 3 ? ` and ${m.att.low.length - 3} more` : ""), href: "/admin/attendance" }] : []),
    ...attention.filter((a) => a.kind !== "failed")];
  const counts = items.reduce<Record<string, number>>((a, x) => ({ ...a, [x.kind]: (a[x.kind] ?? 0) + 1 }), {});
  const maxT = Math.max(1, ...m.byTerm.map((x) => x.billed));
  const billed = m.byTerm.reduce((a, x) => a + x.billed, 0);

  // greeting, date and how far through the term we are (London time)
  const hour = Number(m.day.now.slice(0, 2));
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = (me.name || "").split(" ")[0];
  const todayIso = m.day.today ? m.day.date : new Date().toISOString().slice(0, 10);
  let termLine = "Holidays", termPct = 0;
  if (m.term && t.term_name) {
    const s = Date.parse(m.term.starts_on), e = Date.parse(m.term.ends_on), n = Date.parse(todayIso);
    const weeks = Math.max(1, Math.ceil((e - s + 864e5) / (7 * 864e5))), week = Math.min(weeks, Math.floor((n - s) / (7 * 864e5)) + 1);
    const left = Math.max(0, Math.round((e - n) / 864e5));
    termPct = Math.round(Math.min(1, Math.max(0, (n - s) / (e - s || 1))) * 100);
    termLine = `${t.term_name} · week ${week} of ${weeks} · ${left} day${left === 1 ? "" : "s"} to the end of term`;
  }
  const attTone = m.att.pct == null ? "brand" : m.att.pct >= 90 ? "good" : m.att.pct >= 75 ? "brand" : m.att.pct >= LOW ? "warn" : "bad";

  // lesson status for the timeline
  const st = (l: (typeof m.day.lessons)[number]) => l.status === "cancelled" ? "cancelled" : !m.day.today ? "later" : m.day.now >= l.ends ? "done" : m.day.now >= l.starts ? "live" : "later";
  const nextIdx = m.day.lessons.findIndex((l) => st(l) === "later");
  // 2 Dec (Alfonso: "clearly show if the teacher is present"): for lessons live now (or starting within 10 minutes), whether
  // the teacher is in the class's Google Meet, read live from the Meet API (as on the register; cached 30s)
  const soon = (l: (typeof m.day.lessons)[number]) => m.day.today && l.status !== "cancelled" && m.day.now < l.ends && Date.parse(l.start_at) - Date.now() < 10 * 60e3;
  const { liveArrivals } = await import("@/lib/meet-live");
  // 4 Dec (Alfonso): and how many of the class's students are in the call now ("4/6 students"), from the same Meet read
  const live = m.day.lessons.filter((l) => soon(l) && l.meet);
  const { withSchool } = await import("@/lib/db");
  const roster = live.length ? await withSchool((q) => q<{ group_id: string; id: string; name: string; first: string }>(`select e.group_id, s.id, s.first_name || ' ' || s.last_name as name,
      coalesce(nullif(s.known_as, ''), s.first_name) as first from enrolments e join students s on s.id = e.student_id
    where e.group_id = any($1::uuid[]) and e.status in ('pending','active') and not e.is_taster`, [live.map((l) => l.group_id)])).catch(() => []) : [];
  const inCall = new Map<string, number>();
  const teacherIn = new Map<string, "in" | "left" | "out">(await Promise.all(live.map(async (l) => {
    const people = [...(l.teacher ? [{ id: "t", name: l.teacher, first: l.teacher.split(" ")[0] }] : []), ...roster.filter((x) => x.group_id === l.group_id)];
    const r = await liveArrivals(`dash:${l.id}`, l.meet, l.start_at, people).catch(() => null);
    if (r && r.ok) inCall.set(l.id, Object.entries(r.matched).filter(([id, p]) => id !== "t" && !p.left).length);
    const p = r && r.ok ? r.matched.t : undefined;
    return [l.id, !l.teacher || !r || !r.ok ? null : p ? (p.left ? "left" : "in") : "out"] as const;
  })).then((xs) => xs.filter((x): x is [string, "in" | "left" | "out"] => !!x[1])));

  const tasters = attention.filter((a) => a.kind === "enquiry").length;
  const node = (n: React.ReactNode) => n;
  const kpi = {
    students: <div className="dx-kpi"><Ico d={I.users} /><span className="k">Students enrolled</span><span className="v">{t.students}</span><span className="h">from {t.families} famil{t.families === 1 ? "y" : "ies"}</span></div>,
    places: <div className="dx-kpi ring"><div><span className="k">Class places filled</span><span className="v">{pct}%</span><span className="h">{t.taken} of {t.capacity} places</span></div><Ring pct={pct} /></div>,
    attendance: <div className="dx-kpi ring"><div><span className="k">Attendance this term</span><span className="v">{m.att.pct == null ? "–" : `${m.att.pct}%`}</span><span className="h">{m.att.pct == null ? "no lessons marked yet" : m.att.low.length ? `${m.att.low.length} below ${LOW}%` : "nobody below 50%"}</span></div><Ring pct={m.att.pct} tone={attTone} /></div>,
    collected: <div className="dx-kpi"><Ico d={I.pound} /><span className="k">Collected this year</span><span className="v">{money(t.collected)}</span>
      <div className="dx-meter" role="img" aria-label={`${billed ? Math.round((t.collected / billed) * 100) : 0}% of the year's billing collected`}><i style={{ width: `${billed ? Math.min(100, (t.collected / billed) * 100) : 0}%` }} /></div>
      <span className="h">{billed ? `of ${money(billed)} billed this year` : "paid instalments"}</span></div>,
    next: <div className="dx-kpi"><Ico d={I.cal} /><span className="k">Next charge{t.next_bills_on ? ` · ${dayMonth(t.next_bills_on)}` : ""}</span><span className="v">{money(t.next_amount)}</span><span className="h">{t.next_families} families{t.next_term ? ` · ${t.next_term}` : ""}</span></div>,
    failed: <Link href="/admin/payments" className={`dx-kpi${t.failed_count ? " alert" : " ok"}`}><Ico d={t.failed_count ? I.alert : I.check} /><span className="k">Failed payments</span><span className="v">{t.failed_count}</span><span className="h">{t.failed_count ? `${money(t.failed_amount)} to recover` : "Nothing to chase"}</span></Link>,
  };
  const modules: BoardModule[] = [
    { id: "hero", title: "Greeting and today", node: <section className="dx-hero">
      <div className="dx-hi">
        <p className="dx-date">{DAY(todayIso, { weekday: "long", day: "numeric", month: "long" })} · {yearLabel(t.year_label)} <NotifyBell settingsHref="/admin/notifications" /></p>
        <h1><span className="dx-hello">{hello}{first ? "," : ""}</span>{first ? ` ${first}` : ""}</h1>
        <p className="dx-term">{termLine}</p>
        {t.term_name && <div className="dx-prog" role="img" aria-label={`${termPct}% of the term done`}><i style={{ width: `${termPct}%` }} /></div>}
      </div>
      <div className="dx-today">
        <span className="dx-big">{m.day.lessons.filter((l) => l.status !== "cancelled").length}</span>
        <span>lesson{m.day.lessons.length === 1 ? "" : "s"} {m.day.today ? "today" : `on ${DAY(m.day.date, { weekday: "long" })}`}</span>
        {nextIdx >= 0 && <small>Next: {m.day.lessons[nextIdx].starts} {m.day.lessons[nextIdx].name}</small>}
        <QuickLinks links={(mine ?? DEFAULT_LINKS).map((h) => linkOpts.find((o) => o.href === h)).filter((x): x is { href: string; label: string } => !!x)} options={linkOpts} isDefault={!mine} />
      </div>
      {t.students === 0 && <Link className="dx-flag" href="/admin/import">No families imported yet: import them</Link>}
    </section> },
    // 24 Dec (Alfonso): Countdown to the move from TechSaga
    { id: "countdown", title: "Countdown to the switch", node: (() => {
      if (!gl) return <section className="dx-card"><header><h2>Countdown</h2></header><p className="empty">Couldn’t load the countdown.</p></section>;
      const n = daysTo(gl.date), isDone = (r: (typeof gl.rows)[number]) => r.status === "done" || r.check === true;
      const done = gl.rows.filter(isDone).length, pct = gl.rows.length ? Math.round((done / gl.rows.length) * 100) : 0;
      const order = (ph: string) => PHASES.findIndex((p) => p.id === ph);
      const next = gl.rows.filter((r) => !isDone(r)).sort((a, b) => order(a.phase) - order(b.phase)).slice(0, 4);
      return <section className="dx-card gl-mod"><header><h2>Countdown</h2><Link className="dx-more" href="/admin/go-live">Open the list →</Link></header>
        <div className="gl-mtop"><div className="gl-days sm"><b>{n > 0 ? n : n === 0 ? "Today" : "Live"}</b><span>{n > 1 ? "days to go" : n === 1 ? "day to go" : n === 0 ? "switch day" : "switched"}</span></div>
          <div className="gl-msum"><span>Switch day {new Date(`${gl.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>
            <div className="gl-bar"><i style={{ width: `${pct}%` }} /></div><span className="muted">{done} of {gl.rows.length} done</span></div></div>
        {next.length === 0 ? <div className="dx-clear"><Ico d={I.check} /><b>All done</b><span>Everything on the list is resolved.</span></div>
          : <ul className="gl-next">{next.map((r) => <li key={r.id}><Link href="/admin/go-live">{r.title}</Link><small>{PHASES[order(r.phase)]?.title ?? ""} · {r.who}{r.status === "help" ? " · assistance asked" : ""}</small></li>)}</ul>}
      </section>; })() },
    { id: "k-students", title: "Students enrolled", node: kpi.students },
    { id: "k-places", title: "Class places filled", node: kpi.places },
    { id: "k-attendance", title: "Attendance", node: kpi.attendance },
    { id: "k-collected", title: "Collected this year", node: kpi.collected },
    { id: "k-next", title: "Next charge", node: kpi.next },
    { id: "k-failed", title: "Failed payments", node: kpi.failed },
    { id: "today", title: m.day.today ? "Today’s lessons" : "Next lessons", node: <section className="dx-card">
      <header><h2>{m.day.today ? "Today" : `Next lessons · ${DAY(m.day.date, { weekday: "long", day: "numeric", month: "short" })}`}</h2><Link className="dx-more" href="/admin/timetable">Timetable →</Link></header>
      {m.day.lessons.length === 0 ? <p className="empty">No lessons coming up.</p> :
        <ScrollNow today={m.day.today} label="Lessons" className="dx-tl-scroll"><ol className="dx-tl">{m.day.lessons.map((l, i) => { const s = st(l); return <li key={i} data-lesson={`${l.name}, ${l.starts}`} data-s={l.starts} data-e={l.ends} data-x={s === "cancelled" ? "1" : undefined} className={`${s}${i === nextIdx ? " next" : ""}`} style={{ ["--c" as string]: l.colour }}>
          {/* 2 Dec (Alfonso): clicking a lesson opens its attendance page (Join stays its own button) */}
          <Link className="dx-tl-go" href={`/admin/register/${l.id}`} aria-label={`Attendance: ${l.name}, ${l.starts}`} />
          <span className="tm">{l.starts}<small>{l.ends}</small></span>
          <span className="bd"><b>{l.name}</b><span>{l.teacher ?? "No teacher set"}{teacherIn.has(l.id) && <span className={`dx-tin ${teacherIn.get(l.id)}`}>{teacherIn.get(l.id) === "in" ? "In the call" : teacherIn.get(l.id) === "left" ? "Left the call" : s === "live" ? "Not in the call" : "Not in yet"}</span>}</span><span>{s === "live" && inCall.has(l.id) ? <span className="dx-incall" title={`${inCall.get(l.id)} of ${l.students} in the Google Meet now`}>{inCall.get(l.id)}/</span> : null}{l.students} student{l.students === 1 ? "" : "s"} · {l.code}</span></span>
          <span className="ac">{s === "live" ? <span className="dx-live">Live now</span> : s === "done" ? <span className="pill mute">Done</span> : s === "cancelled" ? <span className="pill bad">Cancelled</span> : i === nextIdx ? <span className="pill info">Next</span> : null}
            {l.meet && s !== "cancelled" && s !== "done" && <JoinOpen date={m.day.date} time={l.starts} endTime={l.ends}><a className="abtn sm" href={l.meet} target="_blank" rel="noopener">Join</a></JoinOpen>}</span>
        </li>; })}</ol></ScrollNow>}
    </section> },
    { id: "attention", title: "Needs attention", node: <section className="dx-card">
      <header><h2>Needs attention</h2>{items.length > 0 && <span className="dx-count">{items.length}</span>}
        <form action={attentionDigestAction} style={{ marginLeft: "auto" }}><input type="hidden" name="op" value={digestOn ? "off" : "on"} /><button type="submit" className="dx-more lnk" title={digestOn ? "You get this list by email every morning" : "Get this list by email every morning (the first one comes now)"}>{digestOn ? "✓ Morning email · stop" : "Email me this every morning"}</button></form></header>
      {items.length === 0 ? <div className="dx-clear"><Ico d={I.check} /><b>All clear</b><span>Nothing needs you right now.</span></div> :
        <AttentionList items={items.map((a) => ({ kind: a.kind, title: a.title, detail: a.detail, href: a.href }))} pill={PILL} />}
    </section> },
    { id: "collections", title: "Collections by term", node: <section className="dx-card">
      <header><h2>Collections by term</h2><Link className="dx-more" href="/admin/payments">Payments →</Link></header>
      <div className="termbars dx-bars" role="img" aria-label="Collections by term">{m.byTerm.map((x) => <div className="tb" key={x.number} title={`${x.name}: billed ${money(x.billed)}, collected ${money(x.paid)}${x.failed ? `, failed ${money(x.failed)}` : ""}`}>
        <div className="col" style={{ height: `${Math.max(4, (x.billed / maxT) * 100)}%` }}><i style={{ height: `${x.billed ? (x.paid / x.billed) * 100 : 0}%` }} />
          {x.failed > 0 && <i className="bad" style={{ height: `${(x.failed / x.billed) * 100}%`, bottom: `${(x.paid / x.billed) * 100}%` }} />}</div>
        <b>{money(x.billed).replace(/\.\d+$/, "")}</b><span>T{x.number} · {dayMonth(x.bills_on)}</span></div>)}</div>
      <div className="legend"><span><i style={{ background: "var(--bar)" }} />Collected</span><span><i style={{ background: "var(--bad)" }} />Failed</span><span><i style={{ background: "var(--track)" }} />Still to bill</span></div>
    </section> },
    { id: "tasters", title: "Tasters", node: <Link href="/admin/tasters" className="dx-pop dx-taster">
      <span>Tasters · last 90 days{tasters ? ` · ${tasters} new request${tasters === 1 ? "" : "s"}` : ""}</span>
      <div className="dx-tf"><div><b>{tfn.came}/{tfn.booked}</b><span>came</span></div><div><b>{tfn.enrolled}</b><span>enrolled{tfn.rate != null ? ` (${tfn.rate}%)` : ""}</span></div><div><b>{tfn.upcoming}</b><span>coming up</span></div></div>
      {tLatest.length > 0 && <ul>{tLatest.map((j) => <li key={j.id}><span><b>{j.child.split(" ")[0]}</b> · {j.cls}</span>
        <span className="dots" aria-label={j.stage}>{j.steps.map((st) => <i key={st.key} className={st.state === "done" || st.state === "now" ? "done" : st.state === "bad" ? "bad" : undefined} />)}</span>
        <small>{j.stage}</small></li>)}</ul>}
      <b>All tasters →</b></Link> },
    { id: "bookings", title: "Latest bookings", node: <section className="dx-card">
      <header><h2>Latest bookings</h2><Link className="dx-more" href="/admin/families">Families →</Link></header>
      {m.recent.length === 0 ? <p className="empty">No bookings yet.</p> : <MoreList className="dx-people" limit={4}>{m.recent.map((r, i) =>
        <Link key={i} className="dx-person" href={`/admin/families?q=${encodeURIComponent(r.parent)}`}><span className="av">{initials(r.student)}</span>
          <span className="t"><b>{r.student}</b><span>{r.course} · {r.parent}</span></span><span className="amt">{money(r.amount)}<small>{dayMonth(r.on)}</small></span></Link>)}</MoreList>}
    </section> },
    { id: "coming", title: "Coming up", node: <section className="dx-card">
      <header><h2>Coming up</h2><span className="dx-sub">What the system does on its own</span></header>
      <ol className="dx-steps">{m.coming.filter((c) => !c.href || !notInPlan(plan, c.href)).map((c, i) => <li key={i} className={c.kind}><b>{c.href ? <Link href={c.href}>{c.title}</Link> : c.title}</b><span>{c.detail}</span></li>)}</ol>
    </section> },
    { id: "fullest", title: "Fullest classes", node: <section className="dx-card">
      <header><h2>Fullest classes</h2><Link className="dx-more" href="/admin/classes">All classes →</Link></header>
      {m.fullest.length === 0 ? <p className="empty">No open classes.</p> : <MoreList className="bars" limit={6}>{m.fullest.map((g, i) => <div className="brow" key={i} title={`${g.name}: ${g.taken} of ${g.capacity}`}>
        <span className="lbl"><span className="dot" style={{ background: g.colour }} />{g.name}</span><div className="track"><i className={g.taken >= g.capacity ? "full" : ""} style={{ width: `${Math.min(100, (g.taken / g.capacity) * 100)}%` }} /></div><span className="num">{g.taken}/{g.capacity}</span></div>)}</MoreList>}
    </section> },
    { id: "email", title: "Email", node: <section className="dx-card">
      <header><h2>Email</h2>{mail.unread > 0 && <span className="dx-count">{mail.unread}</span>}<Link className="dx-more" href="/admin/email?tab=inbox">Inbox →</Link></header>
      {!box?.connected ? <p className="empty">Connect the school inbox to see families’ emails here. <Link href="/admin/email?tab=inbox">Connect it</Link></p>
        : mail.rows.length === 0 ? <div className="dx-clear"><Ico d={I.check} /><b>All read</b><span>No new emails from families.</span></div>
        : <MoreList className="dx-list" limit={4}>{mail.rows.map((e) => <Link key={e.id} className="dx-item info" href="/admin/email?tab=inbox">
          <span className="t"><b>{e.from_name || e.from_email} · {e.subject || "(no subject)"}</b><span>{e.snippet.length > 90 ? e.snippet.slice(0, 90) + "…" : e.snippet}</span><span style={{ fontSize: 13 }}>{ago(e.received_at)}{e.family ? ` · ${e.family}` : ""}</span></span><span className="go" aria-hidden="true">→</span></Link>)}</MoreList>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}><Link className="abtn sm" href="/admin/email?tab=inbox">Reply to families</Link><Link className="abtn sm" href="/admin/email?tab=compose">Write an email</Link></div>
    </section> },
    { id: "messages", title: "Messages", node: <section className="dx-card">
      <header><h2>Messages</h2>{fromParent > 0 && <span className="dx-count">{fromParent}</span>}<LiveMessages stamp={liveStamp} seconds={8} /><Link className="dx-more" href="/admin/messages">All messages →</Link></header>
      {replies.length > 0 && <MoreList className="dx-list" limit={3}>{replies.map((x) => <Link key={x.id} className="dx-item warn" href={`/admin/messages/office/${x.id}`}>
        <span className="t"><b>{x.subject}</b><span>Reply from {x.name} to the office</span><span style={{ fontSize: 13 }}>{ago(x.last_message_at)}{x.batch ? ` · ${x.batch}` : ""}</span></span><span className="go" aria-hidden="true">→</span></Link>)}</MoreList>}
      {threads.length === 0 ? replies.length > 0 ? null : <div className="dx-clear"><Ico d={I.check} /><b>No open conversations</b><span>Messages between parents and teachers will show here.</span></div>
        : <>{waiting > 0 && <p style={{ margin: "0 0 10px", fontSize: 14 }}><span className="pill bad">{waiting} waiting over 2 days</span></p>}
          <MoreList className="dx-list" limit={4}>{threads.map((x) => { const late = x.last_sender === "parent" && Date.parse(x.last_message_at) < waitCut;
            return <Link key={x.id} className={`dx-item ${late ? "bad" : x.last_sender === "parent" ? "warn" : "info"}`} href={`/admin/messages/${x.id}`}>
              <span className="t"><b>{x.subject}</b><span>{x.parent} ↔ {x.teacher} · about {x.student}</span>
                <span style={{ fontSize: 13 }}>{x.last_sender === "parent" ? "Parent wrote" : x.last_sender === "teacher" ? "Teacher replied" : x.last_sender === "office" ? "Office replied" : "Started"} {ago(x.last_message_at)}{x.office_copied ? " · passed to the office" : ""}</span></span>
              <span className="go" aria-hidden="true">→</span></Link>; })}</MoreList></>}
    </section> },
    { id: "marking", title: "Marking", node: <section className="dx-card dx-amk">
      <header><h2>Marking</h2>{mkOver > 0 && <span className="dx-count" title="Hand-ins past the 7-day turnaround">{mkOver}</span>}<span className="dx-sub">7-day turnaround</span><Link className="dx-more" href="/admin/marking">All marking →</Link></header>
      {!mk ? <p className="empty">Couldn’t load the marking.</p> : <>
        <div className="dx-mini">
          <Link href="/admin/marking"><b>{mkQ.reduce((a, x) => a + x.toMark, 0)}</b><span>students’ hand-ins waiting to be marked</span></Link>
          <Link href="/admin/marking" className={mkOver ? "bad" : undefined}><b>{mkOver}</b><span>to mark past the 7-day marking deadline</span></Link>
          <Link href="/admin/marking"><b>{mkMarked ? `${Math.round((mkOnTime / mkMarked) * 100)}%` : "–"}</b><span>of hand-ins marked within 7 days (last 30 days)</span></Link>
        </div>
        {/* 28 Nov: only teachers with work past the 7-day window; work still within it isn't listed */}
        {!mk.teachers.some((x) => x.overdue) ? <div className="dx-clear"><Ico d={I.check} /><b>Nothing overdue</b><span>All marking is within the 7 days.</span></div>
          : <MoreList className="dx-list" limit={4}>{mk.teachers.filter((x) => x.overdue).map((x) => { const next = x.items[0];
            return <Link key={x.userId || "none"} className="dx-item bad" href={`/admin/marking?t=${x.userId}#work`}>
              <span className="t"><b>{x.name}</b><span>{x.overdue} overdue to mark</span>
                {next && next.daysLeft < 0 && <span style={{ fontSize: 13 }}>Oldest: {next.title} · {next.cls} · {-next.daysLeft} day{next.daysLeft === -1 ? "" : "s"} overdue</span>}</span>
              <span className="go" aria-hidden="true">→</span></Link>; })}</MoreList>}
      </>}
    </section> },
    { id: "students", title: "Students: work & attendance", node: <section className="dx-card">
      <header><h2>Students</h2>{so && so.totals.withMissing > 0 && <span className="dx-count">{so.totals.withMissing}</span>}<Link className="dx-more" href="/admin/students">All students →</Link></header>
      {!so ? <p className="empty">Couldn’t load the students’ work.</p> : <>
        <div className="dx-mini">
          <Link href="/admin/students"><b>{handRate == null ? "–" : `${handRate}%`}</b><span>work handed in{so.term ? ` in ${so.term.name}` : ""}</span></Link>
          <Link href="/admin/students?show=missing" className={so.totals.missing ? "bad" : undefined}><b>{so.totals.missing}</b><span>pieces missing{so.term ? ` in ${so.term.name}` : ""}</span></Link>
          <Link href="/admin/students?show=attendance" className={so.totals.lowAtt ? "warn" : undefined}><b>{so.totals.lowAtt}</b><span>under 85% attendance</span></Link>
          <Link href="/admin/students?show=points"><b>{so.totals.points}</b><span>reward points</span></Link>
        </div>
        {worry.length === 0 ? <div className="dx-clear"><Ico d={I.check} /><b>All on track</b><span>No missing work {so.term ? `in ${so.term.name}` : "this term"} and nobody under 85% attendance {so.term ? `in ${so.term.name}` : "lately"}.</span></div>
          : <MoreList className="dx-list" limit={4}>{worry.map((r) => <Link key={r.id} className={`dx-item dx-wk ${r.missing >= 2 || (r.att != null && r.att < 70) ? "bad" : "warn"}`} href={`/admin/students/${r.id}`}>
            <span className="t"><b>{r.name}</b><span>{[r.missing && `${r.missing} piece${r.missing === 1 ? "" : "s"} of work missing`, r.att != null && r.held >= 3 && r.att < 85 && `attendance ${r.att}%`].filter(Boolean).join(" · ")}</span>
              {r.missingList[0] && <span style={{ fontSize: 13 }}>Latest: {r.missingList[0].title} · {r.classes.find((c) => c.id === r.missingList[0].gid)?.name ?? r.missingList[0].code}</span>}</span><span className="go" aria-hidden="true">→</span></Link>)}</MoreList>}
        <div className="dx-sync"><span>{so.classroom.granted !== true ? "Google Classroom isn’t connected yet" : so.classroom.linked === 0 ? "No classes linked to Google Classroom yet" : so.classroom.error ? "Classroom couldn’t be read" : so.classroom.at ? `Classroom read ${sAgo(so.classroom.at)}` : "Classroom not read yet"}</span>
          <form action={readClassroomAction}><input type="hidden" name="back" value="/admin" /><button className="abtn sm" type="submit">Read now</button></form></div>
      </>}
    </section> },
    { id: "quick", title: "Quick links", node: <section className="dx-card">
      <header><h2>Quick links</h2></header>
      <div className="dx-quick"><Link href="/admin/classes">Classes</Link><Link href="/admin/tasters">Tasters</Link><Link href="/admin/enquiries">Enquiries</Link><Link href="/admin/reports">Reports</Link><Link href="/admin/payroll">Payroll</Link><Link href="/admin/newsletter">Newsletter</Link></div>
    </section> },
  ];
  void node;
  return modules;
}
