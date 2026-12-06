import { GuideSlides } from "../../admin/GuideSlides";
import { FAMILY_GUIDES } from "../../admin/guides";
import { NotifyBell } from "../../NotifyBell";
import Link from "next/link";
import { JoinOpen, LessonClock, LessonCountdown, RefreshAt } from "../../LessonClock";
const ldate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
import { requireStudent } from "@/lib/family-auth";
import { studentHome, studentNextOne, weekOrNext, assignments } from "@/lib/family";
import { WorkPill, dueText } from "./WorkPill";
import { ThisWeek } from "../ThisWeek";
import { studentOneCourses } from "@/lib/one-courses";
import { studentLastSlides } from "@/lib/lesson-slides";
import { boardLayout } from "@/lib/dashboard-layout";
import { BOARD_MODULES } from "@/lib/dash-modules";
import { BentoBoard, type BoardModule } from "../../admin/BentoBoard";
import { dlong, hm } from "../fmt";
import { joinLabel } from "@/lib/video";
import { Ico, IC, ordinal } from "../../admin/DashBits";
import { termWeekFor, heroWhen } from "@/lib/term-week";
import { Roundel } from "../../(site)/CourseCard";

// The student's home, Bento style: the next lesson up top with Join, reward points in lime, a coloured tile per class.
export default async function StudentHome() {
  const f = await requireStudent();
  const [h, last, one, ones, week, work] = await Promise.all([studentHome(f.id), studentLastSlides(f.id).catch(() => new Map()), studentNextOne(f.id).catch(() => null), studentOneCourses(f.id), weekOrNext({ student: f.id }),
    assignments([f.id]).catch(() => [])]);
  // 5 Dec (Alfonso): the work still to do (handed-in work and work it's too late for are on the Assignments page), soonest due first
  const todo = work.filter((w) => w.status === "due" || w.sent_back || (w.status === "overdue" && w.content === "none")).sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"));
  const now = Date.now();
  const next = h.classes.filter((c) => c.next).sort((a, b) => Date.parse(a.next!) - Date.parse(b.next!))[0];
  const pts = h.points?.points ?? 0, rank = h.points?.rank;
  const chatOff = h.me.chat_access === "none";
  // 1 Nov: a 1:1 that comes before the next class takes the top spot, with its own Meet link
  const oneFirst = !!one && (!next?.next || Date.parse(one.at) < Date.parse(next.next));
  // 27 Nov: the hero mirrors the teacher's: "Term 2 · Week 4 · Friday 27 Nov · 10:30", then Hi, then NEXT LESSON and the class
  const today = ldate(new Date(now).toISOString());
  const heroAt = oneFirst && one ? one.at : next?.next ?? null;
  const tw = heroAt ? await termWeekFor(ldate(heroAt)) : "";
  const eyebrow = (at: string) => <p className="fx-live">{ldate(at) === today && <i />}{tw && <span className="fx-tw">{tw} ·</span>}<span className="fx-daytime">{heroWhen(ldate(at), hm(at), today)}</span> <NotifyBell settingsHref="/student/notifications" /><GuideSlides variant="info" label="How it works" slides={[...FAMILY_GUIDES["s-home"].slides]} title={FAMILY_GUIDES["s-home"].title} /></p>;
  const oneHero = one && <section className="dx-hero c8 has-clock" data-lesson={`1:1 ${one.subject}, ${hm(one.at)}`}><div className="fx-main">
      {eyebrow(one.at)}
      <h1 className="fx-hero-t"><span className="fx-hi"><span className="fx-hello">Hi</span> {h.me.first} ✦</span><span className="fx-nextk">Next lesson</span>1:1 · {one.subject}</h1>
      <p className="fx-hero-s">{hm(one.at)} with {one.teacher} · {one.minutes} min{one.level ? ` · ${one.level}` : ""}</p>
      <div className="fx-btns">{one.meet ? <JoinOpen at={one.at} minutes={one.minutes}><a className="go" href={one.meet} target="_blank" rel="noopener">Join the 1:1</a></JoinOpen> : <span className="fx-nomeet" title="The Google Meet invitation comes to your Google account">Meet link to follow</span>}
        <LessonCountdown date={ldate(one.at)} time={hm(one.at)} /></div>
    </div><div className="fx-side"><LessonClock date={ldate(one.at)} time={hm(one.at)} /></div></section>;
  // 2 Nov: when the lesson (or 1:1) at the top ends, the page moves on to the next one by itself
  const heroEnds = oneFirst && one ? new Date(Date.parse(one.at) + one.minutes * 60e3).toISOString() : next?.next_end ?? null;
  const modules: BoardModule[] = [
    { id: "hero", title: "Next lesson", node: oneFirst && oneHero ? oneHero : <section className={`dx-hero c8${next ? " has-clock" : ""}`} data-lesson={next ? `${next.subject}, ${hm(next.next!)}` : undefined}>
        {next ? <><div className="fx-main">
          {eyebrow(next.next!)}
          <h1 className="fx-hero-t"><span className="fx-hi"><span className="fx-hello">Hi</span> {h.me.first} ✦</span><span className="fx-nextk">Next lesson</span><Link className="fx-title-link" href={`/student/class/${next.group_id}`}>{next.subject}</Link></h1>
          <p className="fx-hero-s">{hm(next.next!)}{next.teacher ? ` with ${next.teacher}` : ""} · {next.level}</p>
          {next.invited && <p className="fx-hero-s"><b>Accept the Google Classroom invitation in your email first.</b></p>}
          <div className="fx-btns">{next.meet && <JoinOpen at={next.next} end={next.next_end}><a className="go" href={`/join/${next.group_id}`} target="_blank" rel="noopener">{joinLabel(next.meet)}</a></JoinOpen>}<Link href={`/student/class/${next.group_id}`}>Open class</Link>
            {last.get(next.group_id) && <a href={last.get(next.group_id)!.url} target="_blank" rel="noopener" title={last.get(next.group_id)!.title}>Last lesson’s slides</a>}
            <LessonCountdown date={ldate(next.next!)} time={hm(next.next!)} /></div>
        </div><div className="fx-side"><LessonClock date={ldate(next.next!)} time={hm(next.next!)} /></div></> : <><h1 className="fx-hero-t"><span className="fx-hello">Hi</span> {h.me.first} ✦</h1><p className="fx-hero-s">{h.classes.length ? "No lessons coming up just now: enjoy the break." : "You’re not in any classes yet."}</p></>}
      </section> },
    { id: "points", title: "Reward points", node: <Link href="/student/rewards" className="dx-pop c4"><span>Reward points this term</span><b className="fx-big">{pts}</b>
        <span>{rank && pts ? `${ordinal(rank)} in the school →` : "Earn points for great work →"}</span></Link> },
    { id: "thisweek", title: "This week", size: "l", node: <ThisWeek rows={week.rows} next={week.next} more={{ href: "/student/calendar", label: "Calendar" }} /> },
    { id: "work", title: "Assignments", size: "l", node: <section className="dx-card c6"><header><h2>Assignments</h2>{todo.length > 0 && <span className="dx-count">{todo.length}</span>}<Link className="dx-more" href="/student/assignments">All work →</Link></header>
        {todo.length === 0 ? <div className="dx-clear"><Ico d={IC.check} /><b>Nothing to do right now</b><span>{work.length ? "Well done! New work shows here when your teachers set it." : "Your work shows here once your classes are linked to Google Classroom."}</span></div>
        : <div className="dx-list">{todo.slice(0, 5).map((w, i) => { const Row = w.link ? "a" : "div";
          return <Row key={i} className="li li-link fx-work" {...(w.link ? { href: w.link, target: "_blank", rel: "noopener" } : {})}>
            <span className="dot" style={{ background: w.colour }} /><div className="t"><b>{w.title}</b><span>{w.class} · {dueText(w.due_at)}</span></div><WorkPill w={w} /></Row>; })}
          {todo.length > 5 && <Link className="dx-more" href="/student/assignments">{todo.length - 5} more →</Link>}</div>}</section> },
    // 5 Dec (Alfonso: "make the courses look like they do on the website, ie use the roundel")
    { id: "classes", title: "My classes", size: "full", node: <div className="fx-tiles" style={{ ["--nl" as string]: Math.max(6, ...h.classes.map((c) => c.subject.length), ...ones.map((o) => (o.subject ?? "My 1:1").length)) }}>{h.classes.map((c) => <Link key={c.group_id} href={`/student/class/${c.group_id}`} className="fx-cls fx-cls-rd c4" style={{ ["--c" as string]: c.colour }}>
        <span className="fx-cls-top"><span className="fx-cls-name"><small>{c.level}</small><b>{c.subject}</b></span><Roundel subject={c.subject} className="fx-cls-roundel" size={96} /></span>
        {c.invited && <em>Accept your Classroom invitation</em>}
        <span className="fx-cls-when">{c.next ? `Next: ${dlong(c.next)} ${hm(c.next)}` : c.slots ?? "Times to follow"}</span></Link>)}
        {ones.map((o) => <Link key={o.id} href={`/student/one/${o.id}`} className="fx-cls fx-cls-rd c4" style={{ ["--c" as string]: "#8494c2" }}>
          <span className="fx-cls-top"><span className="fx-cls-name"><small>1:1</small><b>{o.subject ?? "My 1:1"}</b></span><Roundel subject={o.subject ?? ""} className="fx-cls-roundel" size={96} /></span>
          <span className="fx-cls-when">{one && one.subject === o.subject ? `Next: ${dlong(one.at)} ${hm(one.at)}` : `With ${o.teacher}`}</span></Link>)}</div> },
    // 6 Dec (Alfonso): the Chat box only shows once a parent has switched chat on (kept when the office arranges the board)
    ...(chatOff && !f.viewer ? [] : [{ id: "chat", title: "Chat", node: <section className="dx-card c4"><header><h2>Chat</h2>{!chatOff && <Link className="dx-more" href="/student/chat">Open →</Link>}</header>
        <div className="fx-ringv"><Ico d={IC.chat} /><span>{chatOff ? "Chat is off. Ask your parent to turn it on." : h.me.chat_access === "class" ? "Talk with your classes and teachers." : "Talk with your classes, teachers and friends."}</span></div></section> }]),
  ];
  const b = await boardLayout("student-home", null, BOARD_MODULES["student-home"], BUILT_IN);
  return <div className="fx fx-board"><RefreshAt at={heroEnds} />
    <BentoBoard page="student-home" modules={modules} layout={b.layout} defaults={BUILT_IN}
      saved={b.std} scope="standard" locked={!f.viewer || b.mirrored} audience="students" />
  </div>;
}

const BUILT_IN: { id: string; size: "s" | "q" | "m" | "l" | "xl" | "full" }[] = [
  { id: "hero", size: "xl" }, { id: "points", size: "m" }, { id: "thisweek", size: "l" }, { id: "work", size: "l" }, { id: "chat", size: "l" }, { id: "classes", size: "full" },
];
