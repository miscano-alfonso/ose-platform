import Link from "next/link";
import { requireViewer } from "@/lib/auth";
import { myClasses } from "@/lib/teacher-area";
import { teacherQuizzes } from "@/lib/quizzes";
import { createQuizAction } from "../../../actions";

export const dynamic = "force-dynamic";
const dm = (d: string) => new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const ST: Record<string, [string, string]> = { draft: ["Draft", "mute"], open: ["Open", "good"], closed: ["Closed", "info"] };

// 30 Nov: Quizzes. Teachers make a quiz for a class (or ask the Assistant to write one), open it to students (it goes to
// Google Classroom too), and see the marks as they come in.
export default async function Quizzes({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; group?: string }> }) {
  const [sp, me] = await Promise.all([searchParams, requireViewer()]);
  const [list, classes] = await Promise.all([teacherQuizzes(me.id), myClasses(me.id)]);
  return <>
    <div className="top"><div><h1>Quizzes</h1><div className="sub">Quizzes in OH-SO ED’s look for your classes. They mark themselves, go into Google Classroom as an assignment, and send each mark to the Classroom gradebook. Tip: ask the ✦ Assistant to write one.</div></div></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}{sp.err && <p className="note msg bad">{sp.err}</p>}
    <section className="card" id="new"><h2>New quiz</h2>
      {classes.length ? <form action={createQuizAction} className="eform">
        <label className="fld">Class<select name="group" required defaultValue={classes.some((c) => c.id === sp.group) ? sp.group : undefined}>{classes.map((c) => <option key={c.id} value={c.id}>{c.level} {c.subject} ({c.code})</option>)}</select></label>
        <label className="fld" style={{ flex: "1 1 260px" }}>Title<input name="title" required maxLength={200} placeholder="e.g. Solving quadratics" /></label>
        <button className="abtn pri" type="submit" disabled={me.viewing}>Make it</button></form> : <p className="empty">You have no classes this year.</p>}
    </section>
    <section className="card"><h2>Your quizzes</h2>
      {list.length ? <div className="tw" style={{ marginBottom: 0 }}><table><thead><tr><th>Quiz</th><th>Class</th><th>Status</th><th className="n">Done</th><th className="n">Average</th><th>Due</th></tr></thead><tbody>
        {list.map((z) => <tr key={z.id}><td><Link href={`/admin/teacher/quizzes/${z.id}`}><b>{z.title}</b></Link><div className="muted" style={{ fontSize: 13.5 }}>{z.questions.length} question{z.questions.length === 1 ? "" : "s"} · {z.max} mark{z.max === 1 ? "" : "s"}</div></td>
          <td>{z.cls}<div className="muted" style={{ fontSize: 13.5 }}>{z.code}</div></td><td><span className={`pill ${ST[z.status][1]}`}>{ST[z.status][0]}</span>{z.classroom_link && <div className="muted" style={{ fontSize: 13 }}>In Classroom{z.classroom_state === "DRAFT" ? " (draft)" : ""}</div>}</td>
          <td className="n">{z.status === "draft" ? "—" : `${z.attempts} of ${z.students}`}</td><td className="n">{z.average != null ? `${z.average}%` : "—"}</td><td>{z.due_on ? dm(z.due_on) : <span className="muted">—</span>}</td></tr>)}
      </tbody></table></div> : <p className="empty">No quizzes yet. Make one above, or ask the ✦ Assistant: “Write a 10-question quiz on fractions for my KS3 class”.</p>}
    </section>
  </>;
}
