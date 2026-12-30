import { ADMIN_MSG_COUNT_SQL } from "@/lib/admin-inbox";
import { DashRefresh } from "../../DashRefresh";
import { refreshMinutes } from "@/lib/dash-refresh";
import { NotifyCenter } from "../../NotifyCenter";
import type { Metadata } from "next";
import { after } from "next/server";
import { socialBackground } from "@/lib/social";
import { meetBackground } from "@/lib/meet";
import { automationsBackground } from "@/lib/automations";
import { classroomBackground } from "@/lib/classroom";
import { invitesBackground } from "@/lib/classroom-invites";
import { inboxBackground, unreadInbox } from "@/lib/inbox";
import { recordingsBackground } from "@/lib/recordings";
import { checkinsBackground } from "@/lib/checkins";
import { zoomBackground } from "@/lib/zoom";
import { requireStaff, isDemoVisitor } from "@/lib/auth";
import { withSchool } from "@/lib/db";
import { signOutAction } from "../actions";
import { AdminNav, AdminTabs } from "../AdminNav";
import { LessonWindow } from "../../LessonWindow";
import { menuFor } from "@/lib/menu-config";
import "../admin.css";
import { DashStyles } from "../DashStyles";
import { brandSrc } from "@/lib/brand";
import { cookies, headers } from "next/headers";
import { schoolPlan, notInPlan, PLAN_NAME, STUDENTS_INCLUDED } from "@/lib/plan";
import { schoolsFor, siteSchool, SCHOOL_COOKIE } from "@/lib/db";
import { Switchers } from "../Switchers";
import { Assistant } from "../Assistant";
import { SideFoot } from "../TopBar";
import { PageBoxes } from "../PageBoxes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const tv = (await cookies()).get("ose_theme")?.value, theme = tv === "light" || tv === "dark" ? tv : undefined;
  const me = await requireStaff();
  after(() => socialBackground());
  after(() => meetBackground());
  after(() => checkinsBackground()); // Join-button check-ins become marks once each lesson ends
  after(() => zoomBackground()); // who joined each Zoom lesson (every 3 hours), and new Zoom recordings to Classroom
  after(() => invitesBackground());   // Classroom invitations for new places, removals for ended ones (if switched on)
  after(() => classroomBackground());
  after(() => import("@/lib/one-meets").then((m) => m.oneMeetsBackground()).catch(() => null));   // 1:1 Meet links // class work and marks from Google Classroom, every 6 hours
  after(() => inboxBackground());
  after(() => import("@/lib/retention").then((m) => m.clearBackground()).catch(() => null)); // year-end clear-out of lesson chat records and transcripts (if switched on)
  after(() => recordingsBackground()); // lesson recordings: renamed, filed, posted to Classroom, title cards // families' emails from the school inbox, every 15 minutes
  after(() => import("@/lib/stripe-pay").then((m) => m.collectBackground()).catch(() => null)); // termly payments, when switched on (11 Nov)
  after(() => automationsBackground()); // lesson reminders, taster emails, payment reminders… // reads new Google Meet joins every few hours, and sends Friday's attendance alert // scheduled Instagram posts and the weekly moments report, after the page is sent
  const { logo, icon, custom } = await brandSrc();
  const [x] = await withSchool((q) => q<{ rep: number; msg: number; joins: number }>(`select
    (select count(*)::int from report_entries e join report_cycles c on c.id = e.cycle_id where e.status = 'submitted' and c.status <> 'published') as rep,
    ${ADMIN_MSG_COUNT_SQL} as msg,   -- 26 Nov: unread conversations in the admin's Messages inbox
    coalesce((select coalesce(value->>'people', value->>'unmatched')::int from meet_kv where key = 'sync'), 0) as joins`, [me.id])).catch(() => [{ rep: 0, msg: 0, joins: 0 }]);
  const [c] = await withSchool((q) => q<{ enq: number; jobs: number; failed: number; tasters: number }>(`select (select count(*)::int from enquiries where handled_at is null) as enq,
    (select count(*)::int from job_applications where status = 'new') as jobs, (select count(*)::int from instalments where status = 'failed') as failed,
    (select count(*)::int from taster_bookings b join lesson_events ev on ev.id = b.lesson_event_id where b.status = 'booked' and ev.lesson_date between current_date and current_date + 7) as tasters`)).catch(async () =>
    withSchool((q) => q<{ enq: number; jobs: number; failed: number; tasters: number }>(`select (select count(*)::int from enquiries where handled_at is null) as enq, (select count(*)::int from job_applications where status = 'new') as jobs,
      (select count(*)::int from instalments where status = 'failed') as failed, 0 as tasters`)));
  const inboxUnread = await unreadInbox();
  if (!isDemoVisitor(me.email)) await import("@/lib/visitors").then((v) => v.noteStaffBrowser(me.id)).catch(() => null);   // 27 Nov: Visitors can hide the office's own visits
  const mkOverdue = await import("@/lib/marking").then((m) => m.overdueMarkingCount()).catch(() => 0);
  const newIdeas = await import("@/lib/workshop-ideas").then((m) => m.newIdeasCount()).catch(() => 0);   // 27 Nov: teachers' workshop ideas to look at   // 27 Nov: pieces past the marking turnaround
  const newRes = await import("@/lib/resources").then((m) => m.newSuggestionsCount()).catch(() => 0);   // 27 Nov: teachers' resource suggestions
  const lessonReqs = await import("@/lib/lesson-changes").then((m) => m.pendingRequestCount()).catch(() => 0);   // teachers asking to cancel or move a lesson
  const chatAlerts = (await withSchool((q) => q<{ n: number }>(`select (select count(*)::int from student_chat_flags where status = 'open') + (select count(*)::int from student_chat_reports where status = 'open') as n`)).catch(() => [{ n: 0 }]))[0]?.n ?? 0;
  const pl = await schoolPlan();
  const menu = (await menuFor("admin")).map((g) => ({ ...g, items: g.items.filter((i) => !notInPlan(pl.plan, i.href)) })).filter((g) => g.items.length);
  if (pl.plan === "solo") {   // Solo: the one person is also the teacher, so the teacher's own pages sit in the same menu
    const { CATALOGUE } = await import("@/lib/menus");
    const want = ["/admin/teacher/timetable", "/admin/teacher/ones", "/admin/teacher/drive", "/admin/teacher/calendar"];
    menu.splice(1, 0, { title: "Teaching", items: CATALOGUE.teacher.filter((i) => want.includes(i.href)) });
  }
  const path = (await headers()).get("x-ose-path") ?? "";
  const testOn = await import("@/lib/test-mode").then((t) => t.isTestMode()).catch(() => false);
  const jar = await cookies();
  const sch = (await withSchool((q) => q<{ brand: { primary?: string; accent?: string }; is_demo: boolean; name: string }>(`select brand, is_demo, name from schools where id = current_school()`)))[0];
  const brand = sch?.brand ?? {}, demo = !!sch?.is_demo;
  const inkOn = (h: string) => { const n = parseInt(h.slice(1), 16), l = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return l < 0.6 ? "#ffffff" : "#0f1747"; };
  const hex = (v: unknown, d: string) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d;
  const [schools, teachers] = await Promise.all([schoolsFor(me.email), withSchool((q) => q<{ id: string; name: string }>(`select u.id, u.name from teachers t join users u on u.id = t.user_id where t.archived_at is null and u.disabled_at is null order by u.name`))]);
  const school = jar.get(SCHOOL_COOKIE)?.value || siteSchool();
  const views = [{ value: "admin", label: "Admin" }, ...teachers.map((t) => ({ value: `t:${t.id}`, label: `Teacher: ${t.name}` })),
    { value: "p", label: "Parent…" }, { value: "s", label: "Student…" }];
  // 5 Nov: the School and Viewing as pickers sit at the top right, beside the section tabs (on phones they stay in the menu)
  const switchers = (idp: string) => <Switchers idp={idp} schools={schools.filter((x) => !isDemoVisitor(me.email) || x.slug === school).map((x) => ({ value: x.slug, label: x.name }))} school={school} views={views} view="admin" />;
  const navCounts: Record<string, number> = { "/admin/enquiries": c.enq, "/admin/jobs": c.jobs, "/admin/payments": c.failed, "/admin/tasters": c.tasters, "/admin/reports": x.rep, "/admin/messages": x.msg, "/admin/students": x.joins, "/admin/email": inboxUnread, "/admin/student-chat": chatAlerts, "/admin/timetable": lessonReqs, "/admin/marking": mkOverdue, "/admin/workshops": newIdeas, "/admin/resources": newRes };
  return <div className="adm" data-theme={theme} data-palette={demo ? "demo" : undefined} style={{ ["--brand" as string]: hex(brand.primary, "#0f1747"), ["--brand-accent" as string]: hex(brand.accent, "#e3cd4b"), ["--brand-accent-ink" as string]: inkOn(hex(brand.accent, "#e3cd4b")) }}><DashStyles /><LessonWindow /><NotifyCenter api="/admin/notify-api" role="admin" /><div className="app">
    <aside className="side">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {demo || (pl.plan && !custom.logo) ? <a className="logo" href="/admin" title="Dashboard" style={{ color: "#fff", font: "600 24px/1.1 Jost, sans-serif", letterSpacing: ".06em", textTransform: "uppercase", textDecoration: "none" }}>{sch.name}<br /><span style={{ fontSize: 12, letterSpacing: ".2em", opacity: .8 }}>{demo ? "Demo school" : `${PLAN_NAME[pl.plan!]} plan`}</span><span className="logo-m logo-l" aria-hidden="true">{(sch?.name ?? "O").slice(0, 1)}</span></a>
      : <a className="logo" href="/admin" title="Back to the dashboard" style={{ ["--logo" as string]: `url("${logo}")` }}><span className="logo-i"><img src={logo} alt="OH-SO ED: go to the dashboard" width={773} height={224} /></span>{custom.icon && <span className="logo-m" aria-hidden="true"><img src={icon} alt="" width={40} height={40} /></span>}<span className="logo-m logo-l" aria-hidden="true">{(sch?.name ?? "O").slice(0, 1)}</span></a>}
      <AdminNav counts={navCounts} groups={menu} />
      <SideFoot theme={theme} signOut={signOutAction} toggle home={{ href: "/admin", label: "Dashboard" }} mode={await import("@/lib/staff-mode").then((m) => m.teachesSelf(me.id)).catch(() => false) ? "admin" : undefined} note={!demo && !pl.plan && testOn ? <a className="tm-pill" href="/admin/test-mode" title="Test mode is on: real data is read as normal, but nothing goes to families, students or teachers. Click to see what’s held.">Test mode on</a> : null} switchers={<div className="sw-side">{switchers("s")}</div>} 
        site={pl.plan ? [{ href: "/osedtech", label: "OH-SO EdTech" }] : isDemoVisitor(me.email) ? [{ href: "/osedtech/demo/site", label: "View the school’s website" }, { href: "/osedtech", label: "Back to OH-SO EdTech" }] : undefined} />
    </aside>
    <main className="main"><div className="topbar adm-tabs"><AdminTabs counts={navCounts} groups={menu} /><div id="tb-slot" className="tb-slot" /><div className="sw-top">{switchers("t")}</div>
</div>{demo && (isDemoVisitor(me.email) ? <p className="note msg" style={{ marginTop: 0 }}><b>Demo school.</b> Everything here is made up, so click anything: nothing is ever emailed, charged or posted, and the demo is made fresh every day. Try <b>Viewing as</b> (bottom left) to see a teacher’s, parent’s or student’s view. <a href="/osedtech/trial">Start a free trial</a> to get your own school. <a href="/admin/leave-demo">Leave the demo</a></p> : <p className="note msg" style={{ marginTop: 0 }}><b>Demo school.</b> Everything here is made up (families, children, payments and messages), so you can click anything safely. Nothing is ever emailed or charged. Switch back with the School menu.</p>)}{pl.plan && !demo && <TrialBar plan={PLAN_NAME[pl.plan]} days={pl.daysLeft} ended={pl.ended} students={pl.students} included={STUDENTS_INCLUDED[pl.plan]} />}{pl.ended ? <TrialEnded /> : notInPlan(pl.plan, path) ? <NotInPlan plan={PLAN_NAME[pl.plan!]} /> : <>{pl.plan && path === "/admin" && pl.classes === 0 && <GettingStarted name={sch.name} />}<PageBoxes />{children}</>}</main>
    {!pl.plan || pl.plan === "school" ? <Assistant /> : null}
    <DashRefresh minutes={await refreshMinutes()} />
  </div></div>;
}

/** OH-SO EdTech trial schools: days left, and what the trial does and doesn't do. */
function TrialBar({ plan, days, ended, students, included }: { plan: string; days: number | null; ended: boolean; students: number; included: number }) {
  if (ended) return null;
  return <p className="note msg" style={{ marginTop: 0 }}><b>{plan} trial{days != null ? ` · ${days} day${days === 1 ? "" : "s"} left` : ""}.</b> {students} of {included} students included.
    {" "}While you try it, nothing is emailed to families or charged, and families can’t sign in yet. <a href="/osedtech/pricing">Compare plans</a> · <a href="mailto:alfonso@ohsoed.co.uk?subject=OH-SO%20EdTech%20trial">Ask us anything</a></p>;
}
function TrialEnded() {
  return <div className="card" style={{ maxWidth: 640 }}><h1 style={{ marginTop: 0 }}>Your free trial has ended</h1>
    <p>Thanks for trying OH-SO EdTech. Everything you added is kept for now. To carry on, choose a plan and we’ll switch your school over, or ask us for a few more days.</p>
    <p style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><a className="abtn pri" href="mailto:alfonso@ohsoed.co.uk?subject=OH-SO%20EdTech%3A%20carry%20on%20after%20my%20trial">Email us to carry on</a><a className="abtn" href="/osedtech/pricing">See the plans</a></p></div>;
}
function NotInPlan({ plan }: { plan: string }) {
  return <div className="card" style={{ maxWidth: 640 }}><h1 style={{ marginTop: 0 }}>Not in the {plan} plan</h1>
    <p>This part of the dashboard comes with a bigger plan.</p><p><a className="abtn" href="/osedtech/pricing">Compare plans</a> <a className="abtn" href="/admin">Back to the dashboard</a></p></div>;
}

/** A new trial school, before its first class: where to start. */
function GettingStarted({ name }: { name: string }) {
  const steps: [string, string, string][] = [
    ["/admin/school", "Your school", "Check the name and pick your colours."],
    ["/admin/website#brand", "Your logo", "Upload your logo and browser icon."],
    ["/admin/school#live", "Live lessons", "Choose Google Meet, Zoom, Teams or any video tool, and connect Zoom if you use it."],
    ["/admin/term-dates", "Term dates", "UK term dates are in already. Change them to yours."],
    ["/admin/prices", "Prices", "Set your price per lesson for each level."],
    ["/admin/classes", "Classes", "Add your first class, then its weekly time in Timetable setup."],
    ["/admin/families", "Families", "Add families and their children, or import a spreadsheet."],
  ];
  return <div className="card" style={{ marginBottom: 18 }}><h2 style={{ marginTop: 0 }}>Welcome to {name}</h2>
    <p className="muted" style={{ marginTop: -4 }}>Seven steps to see your school running. This goes once your first class is added.</p>
    <ol style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 10, padding: 0, margin: 0, listStyle: "none", counterReset: "s" }}>
      {steps.map(([href, t, d], i) => <li key={href}><a href={href} className="gs-step"><b>{i + 1}. {t}</b><span>{d}</span></a></li>)}</ol></div>;
}
