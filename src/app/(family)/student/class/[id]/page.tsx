import { GuideSlides } from "../../../../admin/GuideSlides";
import { FAMILY_GUIDES } from "../../../../admin/guides";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/family-auth";
import { studentClass } from "@/lib/family";
import { Head, dlong, MARK } from "../../../fmt";
import { joinLabel, toolOf } from "@/lib/video";
import { JoinOpen } from "../../../../LessonClock";
import { classQuizzes } from "@/lib/quizzes";
import Link from "next/link";
import { classroomUrl } from "@/lib/week-timetable";

export default async function StudentClass({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, f] = await Promise.all([params, requireStudent()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await studentClass(f.id, id);
  if (!c) notFound();
  const today = new Date().toISOString().slice(0, 10);
  const quizzes = await classQuizzes(f.id, id).catch(() => []);   // 30 Nov: the teacher's quizzes for this class
  const next = c.lessons.filter((l) => l.date >= today && l.status === "scheduled").slice(0, 4), past = c.lessons.filter((l) => l.date < today).reverse().slice(0, 8);
  return <>
    <Head title={`${c.g.level} ${c.g.subject}`} sub={`${c.g.slots ?? ""}${c.g.teacher ? ` · ${c.g.teacher}` : ""}`}><GuideSlides slides={[...FAMILY_GUIDES["s-class"].slides]} title={FAMILY_GUIDES["s-class"].title} />{c.g.meet && next.slice(0, 2).map((l) => <JoinOpen key={l.date + l.time} date={l.date} time={l.time} endTime={l.ends}><a className="abtn pri" href={`/join/${id}`} target="_blank" rel="noopener">{joinLabel(c.g.meet!)}</a></JoinOpen>)}</Head>
    <div className="dgrid"><div className="dstack">
      <section className="card" style={{ margin: 0 }}><h2>Coming up</h2>{next.length === 0 ? <p className="empty">No lessons coming up this term.</p> : next.map((l, i) => <div className="li" key={i}><div className="t"><b>{dlong(l.date)} {l.time}</b><span>{c.g.meet ? toolOf(c.g.meet).id === "other" ? "Live lesson" : toolOf(c.g.meet).name : "Live lesson"}</span></div></div>)}</section>
      <section className="card" style={{ margin: 0 }}><h2>Work</h2>{c.work.length === 0 ? <p className="empty">Your work is in Google Classroom; it shows here once the school connects it.</p> : c.work.map((w, i) => { const Row = w.link ? "a" : "div";   // 5 Dec (Alfonso): the whole row opens the work in Classroom
        return <Row className={`li${w.link ? " li-link" : ""}`} key={i} {...(w.link ? { href: w.link, target: "_blank", rel: "noopener" } : {})}>
        <div className="t"><b>{w.title}</b><span>{w.due_at ? `Due ${dlong(w.due_at)}` : "No due date"}</span></div>
        {w.status === "submitted" ? (w.points != null && w.max ? <span className="pill good">{Math.round(w.points / w.max * 100)}%</span> : w.not_marked_late ? <span className="pill mute" title="You handed it in after the deadline, so your teacher isn’t marking it">Not marked: handed in late</span> : w.content === "none" ? <span className="pill warn" title="You handed it in, but nothing was attached. Open it in Classroom, add your work and hand it in again.">Handed in, nothing attached</span> : w.photo_check === "sideways" || w.photo_check === "upside_down" ? <span className="pill warn" title="Your photo looks the wrong way round. In Classroom: Unsubmit, turn the photo the right way up, add it again and hand in.">Photo {w.photo_check === "sideways" ? "sideways" : "upside down"}: hand in again</span> : <span className="pill info">Handed in</span>) : w.status === "overdue" ? (w.content === "none" /* 5 Dec (Alfonso): not red, and gentler words, for students */
          ? <span className="pill warn" title="You handed it in with nothing attached. Open it in Classroom, add your work and hand it in again.">Nothing attached: hand in again</span>
          : <span className="pill mute">Too late to hand in</span>) : <span className="pill good">To do</span>}</Row>; })}</section>
    </div><div className="dstack">
      {quizzes.length > 0 && <section className="card" style={{ margin: 0 }}><h2>Quizzes</h2>{quizzes.map((z) => <div className="li" key={z.id}>
        <div className="t"><b><Link href={`/student/quiz/${z.id}`}>{z.title}</Link></b><span>{z.score != null ? "Done" : z.status === "closed" ? "Closed" : z.due_on ? `Due ${dlong(z.due_on)}` : "Open"}</span></div>
        {z.score != null ? <span className="pill good">{z.score}/{z.max}</span> : z.status === "open" ? <Link className="abtn sm pri" href={`/student/quiz/${z.id}`}>Start</Link> : null}</div>)}</section>}
      <section className="card" style={{ margin: 0 }}><h2>Your attendance</h2>{past.length === 0 ? <p className="empty">No lessons yet.</p> : past.map((l, i) => { const href = l.post ?? (c.g.course ? classroomUrl(c.g.course) : null), Row = href ? "a" : "div";   // 5 Dec: opens the teacher's post for that lesson
        return <Row className={`li${href ? " li-link" : ""}`} key={i} {...(href ? { href, target: "_blank", rel: "noopener", title: l.post ? "Open the lesson in Google Classroom" : "Open the class in Google Classroom" } : {})}>
        {l.mark ? <span className={`mark ${MARK[l.mark]?.[1]}`}>{MARK[l.mark]?.[2]}</span> : <span className="mark">–</span>}<div className="t"><b>{dlong(l.date)} {l.time}</b><span>{l.mark ? MARK[l.mark]?.[0] : "Not recorded"}</span></div></Row>; })}</section>
      <section className="card" style={{ margin: 0 }}><h2>Classmates</h2><p className="cs">{c.classmates.length ? c.classmates.join(", ") : "Just you so far."}</p></section>
    </div></div>
  </>;
}
