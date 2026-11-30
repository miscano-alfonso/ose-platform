import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { familyMsgsOn } from "@/lib/teacher-area";
import { myClasses, myStudents, classWork } from "@/lib/teacher-area";
import { StudentRows, StudentTable, ViewSwitch, sortOf, sortStudents } from "../../StudentRows";
import { ClassWorkList } from "./ClassWork";
import { DAY, dm } from "../../fmt";
import { classQuizSummary } from "@/lib/quizzes";

export const dynamic = "force-dynamic";

/** One of the teacher's classes: times and links, its students with their details (sortable), then its Google Classroom assignments. */
export default async function MyClass({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; sort?: string; dir?: string }> }) {
  const sp = await searchParams;
  const view = sp.view === "cards" ? "cards" : "list", so = sortOf(sp);
  const me = await requireViewer();
  const canMsg = await familyMsgsOn();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = (await myClasses(me.id)).find((x) => x.id === id);
  if (!c) notFound();
  const [all, work, quizzes] = await Promise.all([myStudents(me.id, id), classWork(id), classQuizSummary(me.id, id).catch(() => [])]);
  const list = sortStudents(all, so.key, so.dir);
  const qs = (o: Record<string, string>) => { const u = new URLSearchParams(o).toString(); return `/admin/teacher/classes/${id}${u ? `?${u}` : ""}`; };
  return <>
    <p className="backlink"><Link className="abtn sm" href="/admin/teacher/classes">← My classes</Link></p>
    <div className="top"><div><h1>{c.level} {c.subject}<span className="h1-code">{c.code}</span></h1>
      <div className="sub">{(c.slots ?? []).map((s) => `${DAY[s.d]} ${s.t}–${s.e}`).join(" · ")} · {c.students} student{c.students === 1 ? "" : "s"}{c.att !== null ? ` · ${c.att}% attendance` : ""}</div></div>
      <span className="grow" /><div className="acts">
        {c.next && <Link className="abtn sm pri" href={`/admin/register/${c.next.id}?back=${encodeURIComponent("/admin/teacher/classes/" + c.id)}`}>Next lesson’s attendance · {dm(c.next.d)}</Link>}
        {c.classroom && <a className="abtn sm" href={c.classroom} target="_blank" rel="noopener">Classroom</a>}
        {canMsg ? <Link className="abtn sm" href="/admin/teacher/chats">Class chat</Link> : <span className="abtn sm is-dis" title="Switched off for now">Class chat</span>}</div></div>
    {list.length > 0 && <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}><ViewSwitch view={view} href={(w) => qs(w === "cards" ? { view: "cards" } : {})} /></div>}
    {list.length === 0 ? <p className="empty">No students in this class yet.</p> : view === "list" ? <StudentTable canMsg={canMsg} list={list} showClasses={false} sort={{ ...so, href: (k, d) => qs({ ...(k !== "name" ? { sort: k } : {}), ...(d === "desc" ? { dir: "desc" } : {}) }) }} /> : <StudentRows canMsg={canMsg} list={list} showClasses={false} />}
    <p className="note">SEND details show only where the parent agreed to share them with teachers. {canMsg ? <>To contact a parent, use <Link href="/admin/teacher/messages">Messages</Link>.</> : null}</p>
    {/* 30 Nov: this class's quizzes, with how many have done each and the average */}
    <section className="card" id="quizzes"><div style={{ display: "flex", alignItems: "baseline", gap: 10 }}><h2 style={{ margin: 0 }}>Quizzes</h2><span className="grow" style={{ flex: 1 }} />
      <Link className="abtn sm" href={`/admin/teacher/quizzes?group=${c.id}#new`}>New quiz</Link></div>
      {quizzes.length ? <div className="tw" style={{ margin: "10px 0 0" }}><table><thead><tr><th>Quiz</th><th>Status</th><th className="n">Done</th><th className="n">Average</th><th /></tr></thead><tbody>
        {quizzes.map((z) => <tr key={z.id}><td><Link href={`/admin/teacher/quizzes/${z.id}`}><b>{z.title}</b></Link><div className="muted" style={{ fontSize: 13 }}>{z.questions.length} questions · {z.max} marks{z.due_on ? ` · due ${dm(z.due_on)}` : ""}</div></td>
          <td>{z.status === "draft" ? <span className="pill mute">Draft</span> : z.status === "open" ? <span className="pill good">Open</span> : <span className="pill info">Closed</span>}</td>
          <td className="n">{z.status === "draft" ? "—" : `${z.attempts} of ${z.students}`}</td><td className="n">{z.average != null ? `${z.average}%` : "—"}</td>
          <td><Link className="abtn sm" href={`/admin/teacher/quizzes/${z.id}?tab=results`}>Results</Link></td></tr>)}</tbody></table></div>
        : <p className="empty" style={{ marginBottom: 0 }}>No quizzes for this class yet. Make one, or ask the ✦ Assistant to write one.</p>}</section>
    <ClassWorkList work={work} classroom={c.classroom} />
  </>;
}
