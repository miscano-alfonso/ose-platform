import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { teacherQuiz, totalMarks, markAnswers } from "@/lib/quizzes";
import { withSchool } from "@/lib/db";
import { roundelSrc, subjectColour } from "../../../../../(site)/CourseCard";
import { QuizView } from "../../../../../(family)/student/quiz/[id]/QuizView";
import { saveQuizAction, quizOpAction, tryQuizAction } from "../../../../actions";
import { QuizEditor } from "./QuizEditor";

export const dynamic = "force-dynamic";
const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const ST: Record<string, [string, string]> = { draft: ["Draft: only you can see it", "mute"], open: ["Open to students", "good"], closed: ["Closed", "info"] };

// 30 Nov: one quiz for its teacher: Edit, Preview (as students see it, with the answers) and Results.
export default async function QuizPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string; mode?: string; t?: string }> }) {
  const [{ id }, sp, me] = await Promise.all([params, searchParams, requireViewer()]);
  const t = await teacherQuiz(me.id, id).catch(() => null);
  if (!t) notFound();
  const { quiz, cls, attempts, students } = t;
  const tab = sp.tab === "preview" || sp.tab === "results" ? sp.tab : quiz.status === "draft" ? "edit" : "results";
  const demo = (await withSchool((q) => q<{ is_demo: boolean }>(`select is_demo from schools where id = current_school()`)))[0]?.is_demo ?? false;
  const max = totalMarks(quiz.questions), done = new Map(attempts.map((a) => [a.student_id, a]));
  const avg = attempts.length ? Math.round(attempts.reduce((s, a) => s + (a.max_score ? a.score / a.max_score : 0), 0) / attempts.length * 100) : null;
  const href = (k: string) => `/admin/teacher/quizzes/${id}?tab=${k}`;
  const op = (o: string, label: string, pri = false, extra?: Record<string, string>) => <form action={quizOpAction} style={{ display: "inline" }}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={o} />
    {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<button className={`abtn sm${pri ? " pri" : ""}`} type="submit" disabled={me.viewing}>{label}</button></form>;
  return <>
    <p className="backlink"><Link className="abtn sm" href="/admin/teacher/quizzes">← Quizzes</Link></p>
    <div className="top"><div><h1>{quiz.title}</h1><div className="sub">{cls.level} {cls.subject} ({cls.code}) · {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} · {max} mark{max === 1 ? "" : "s"} · <span className={`pill ${ST[quiz.status][1]}`}>{ST[quiz.status][0]}</span>
      {quiz.classroom_link && <> · <a href={quiz.classroom_link} target="_blank" rel="noopener">In Classroom{quiz.classroom_state === "DRAFT" ? " (draft)" : ""} ↗</a></>}</div></div>
      <div className="acts" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{quiz.status === "open" && op("close", "Close")}{quiz.status === "closed" && op("reopen", "Open again")}{op("copy", "Make a copy")}{!attempts.length && op("delete", "Delete")}</div></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}{sp.err && <p className="note msg bad">{sp.err}</p>}
    <div className="segl" role="tablist" style={{ marginBottom: 14 }}>
      <Link href={href("edit")} aria-current={tab === "edit" ? "true" : undefined}>Edit</Link><Link href={href("preview")} aria-current={tab === "preview" ? "true" : undefined}>Preview</Link>
      <Link href={href("results")} aria-current={tab === "results" ? "true" : undefined}>Results{quiz.status !== "draft" ? ` (${attempts.length}/${students.length})` : ""}</Link></div>

    {tab === "edit" && <section className="card"><QuizEditor id={id} title0={quiz.title} intro0={quiz.intro ?? ""} due0={quiz.due_on ?? ""} show0={quiz.show_answers} steps0={quiz.one_at_a_time} questions0={quiz.questions} locked={quiz.status !== "draft"} action={saveQuizAction} />
      {quiz.status === "draft" && <p className="muted" style={{ fontSize: 14, marginBottom: 0 }}>{cls.course_id ? "Opening it adds an assignment with the quiz’s link to the class’s Google Classroom (a draft while test mode is on), and each mark goes to the Classroom gradebook." : "This class has no Google Classroom linked: students find the quiz on their class page."}</p>}</section>}

    {tab === "preview" && (() => {
      // 30 Nov: "With answers" (the teacher's check) or "Try it as a student" (take it, see the mark; nothing is saved)
      const tryIt = sp.mode === "try";
      let tried: Record<string, unknown> | null = null;
      if (tryIt && sp.t) { try { tried = JSON.parse(Buffer.from(sp.t, "base64url").toString()); } catch { tried = null; } }
      const m = tried ? markAnswers(quiz.questions, tried) : null;
      const attempt = tried && m ? { score: m.score, max_score: m.max, submitted_at: new Date().toISOString(), answers: tried, marks: m.marks } : null;
      return <>
        <div className="segl" role="group" aria-label="Preview" style={{ marginBottom: 12 }}>
          <Link href={href("preview")} aria-current={!tryIt ? "true" : undefined}>With answers</Link>
          <Link href={`${href("preview")}&mode=try`} aria-current={tryIt ? "true" : undefined}>Try it as a student</Link></div>
        {tryIt && attempt && <p><Link className="abtn sm" href={`${href("preview")}&mode=try`}>Try again</Link></p>}
        {tryIt ? <QuizView trial d={{ quiz, cls, attempt, enrolled: true }} roundel={roundelSrc(cls.subject, demo)} colour={subjectColour(cls.subject, cls.colour)} action={tryQuizAction} />
          : <QuizView preview d={{ quiz, cls, attempt: null, enrolled: true }} roundel={roundelSrc(cls.subject, demo)} colour={subjectColour(cls.subject, cls.colour)} />}
      </>; })()}

    {tab === "results" && <section className="card" id="results">
      {quiz.status === "draft" ? <p className="empty">Open the quiz to students to see results here.</p> : <>
        <div className="tiles" style={{ marginBottom: 14 }}><div className="tile"><span className="k">Done</span><span className="v">{attempts.length} of {students.length}</span></div>
          <div className="tile"><span className="k">Average</span><span className="v">{avg != null ? `${avg}%` : "—"}</span></div>
          <div className="tile"><span className="k">Marks in Classroom</span><span className="v">{quiz.coursework_id ? `${attempts.filter((a) => a.synced_at).length} of ${attempts.length}` : "—"}</span>{quiz.coursework_id && attempts.some((a) => !a.synced_at) && <span className="h">{op("resync", "Send again")}</span>}</div></div>
        {attempts.length > 0 && <><h3>Each question</h3><div className="tw"><table><thead><tr><th>#</th><th>Question</th><th className="n">Got it right</th></tr></thead><tbody>
          {quiz.questions.map((q, i) => { const right = attempts.filter((a) => (a.marks?.[q.id] ?? 0) > 0).length, p = Math.round(right / attempts.length * 100);
            return <tr key={q.id}><td>{i + 1}</td><td style={{ maxWidth: 520 }}>{q.text.length > 140 ? q.text.slice(0, 138) + "…" : q.text}</td><td className="n"><span className={`pill ${p >= 70 ? "good" : p >= 40 ? "warn" : "bad"}`}>{right} · {p}%</span></td></tr>; })}
        </tbody></table></div></>}
        <h3>Each student</h3><div className="tw" style={{ marginBottom: 0 }}><table><thead><tr><th>Student</th><th className="n">Mark</th><th>Handed in</th><th>Classroom</th><th /></tr></thead><tbody>
          {students.map((s) => { const a = done.get(s.id);
            return <tr key={s.id}><td>{s.name}</td><td className="n">{a ? <b>{a.score}/{a.max_score} · {Math.round(a.max_score ? a.score / a.max_score * 100 : 0)}%</b> : <span className="muted">Not yet</span>}</td>
              <td>{a ? when(a.submitted_at) : <span className="muted">—</span>}</td>
              <td>{!a || !quiz.coursework_id ? <span className="muted">—</span> : a.synced_at ? <span className="pill good">Mark sent</span> : a.sync_error ? <span className="pill warn" title={a.sync_error}>Not sent</span> : <span className="pill mute">Sending…</span>}</td>
              <td>{a && op("reset", "Let them redo it", false, { attempt: a.id })}</td></tr>; })}
          {attempts.filter((a) => !students.some((s) => s.id === a.student_id)).map((a) => <tr key={a.id}><td>{a.name} <span className="muted">(left the class)</span></td><td className="n">{a.score}/{a.max_score}</td><td>{when(a.submitted_at)}</td><td /><td /></tr>)}
        </tbody></table></div></>}
    </section>}
  </>;
}
