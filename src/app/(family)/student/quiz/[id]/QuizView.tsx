import type { StudentQuiz, Question } from "@/lib/quizzes";
import { QuizSteps } from "./QuizSteps";

// 30 Nov: the quiz as a student sees it (and as the teacher previews it), in OH-SO ED's look: the subject's roundel and
// colour on the header and the question numbers. Plain form, no scripts: it works on any device.
const ink = (hex: string) => { const n = parseInt(hex.replace("#", "").slice(0, 6), 16); if (!Number.isFinite(n)) return "#0f1747";
  const l = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return l < 0.6 ? "#ffffff" : "#0f1747"; };
const dlong = (d: string) => new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
type Q = StudentQuiz["quiz"]["questions"][number];

function answerText(q: Q): string {
  const a = q.answer;
  if (a == null) return "";
  if (q.type === "choice") return q.options?.[a as number] ?? "";
  if (q.type === "multi") return (a as number[]).map((i) => q.options?.[i]).filter(Boolean).join(", ");
  if (q.type === "number") { const t = a as { value: number; within: number }; return `${t.value}${t.within ? ` (± ${t.within})` : ""}`; }
  return (a as string[]).join(" or ");
}

export function QuizView({ d, roundel, colour, action, viewing, ok, err, preview = false, trial = false }: { d: StudentQuiz; roundel: string; colour: string; action?: (f: FormData) => Promise<void>;
  viewing?: boolean; ok?: string; err?: string; preview?: boolean; /** 30 Nov: the teacher trying it as a student (nothing is saved) */ trial?: boolean }) {
  const { quiz, cls, attempt } = d;
  const max = quiz.questions.reduce((a, q) => a + q.marks, 0);
  const done = !!attempt, reveal = preview || (done && (quiz.show_answers || trial));
  const canTake = trial ? !done : !preview && !done && d.enrolled && quiz.status === "open" && !viewing;
  const style = { ["--qc" as string]: colour, ["--qc-ink" as string]: ink(colour) };
  const pct = attempt && attempt.max_score ? Math.round((attempt.score / attempt.max_score) * 100) : 0;
  const mine = (q: Q) => attempt?.answers?.[q.id];
  const got = (q: Q) => attempt?.marks?.[q.id] ?? 0;
  /* eslint-disable @next/next/no-img-element */
  return <div className="qz" style={style}>
    <header className="qz-head">
      <img className="qz-roundel" src={roundel} alt="" width={84} height={84} />
      <div>
        <p className="qz-k">{cls.level} {cls.subject} · Quiz{preview ? " · preview" : trial ? " · trying it as a student" : ""}</p>
        <h1>{quiz.title}</h1>
        <p className="qz-meta">{[cls.teacher ? `With ${cls.teacher}` : null, `${quiz.questions.length} question${quiz.questions.length === 1 ? "" : "s"}`, `${max} mark${max === 1 ? "" : "s"}`, quiz.due_on ? `Due ${dlong(quiz.due_on)}` : null].filter(Boolean).join(" · ")}</p>
        {quiz.intro && <p className="qz-intro">{quiz.intro}</p>}
      </div>
    </header>
    {ok && <p className="note msg">{ok}</p>}{err && <p className="note msg bad">{err}</p>}
    {attempt && <section className="qz-score" aria-label="Your mark">
      <div className="qz-ring" style={{ ["--p" as string]: `${pct}%` }}><b>{attempt.score}</b><span>out of {attempt.max_score}</span></div>
      <div><h2>{pct >= 80 ? "Brilliant work!" : pct >= 50 ? "Good effort!" : "Thanks for trying it"}</h2>
        <p>You scored {pct}%. {quiz.show_answers ? "Have a look at the answers below, especially any you missed." : "Your teacher will go through the answers with you."}</p>
        {trial ? <p className="qz-small">Only a try: nothing was saved.</p> : quiz.classroom_link && <p className="qz-small">Your mark goes into Google Classroom too.</p>}</div>
    </section>}
    {!preview && !trial && !d.enrolled && <p className="note">This quiz is for {cls.level} {cls.subject} ({cls.code}).</p>}
    {!preview && !trial && !done && quiz.status === "closed" && <p className="note">This quiz has closed.</p>}
    {viewing && !done && <p className="note">You’re viewing as this student, so you can see the quiz but not hand it in.</p>}
    <form action={canTake ? action : undefined} className="qz-form" id={`qz-${quiz.id}`}>
      <input type="hidden" name="quiz" value={quiz.id} />
      {quiz.questions.map((q, i) => {
        const right = reveal && !preview && got(q) > 0, wrong = reveal && !preview && got(q) === 0;
        return <fieldset key={q.id} className={`qz-q${right ? " right" : ""}${wrong ? " wrong" : ""}`} disabled={!canTake}>
          <legend><span className="qz-n">{i + 1}</span><span className="qz-text">{q.text}</span><span className="qz-marks">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></legend>
          {(q.type === "choice" || q.type === "multi") && <>
            {q.type === "multi" && <p className="qz-hint">Choose all that apply.</p>}
            <div className="qz-opts">{q.options!.map((o, k) => {
              const picked = done && (q.type === "multi" ? (Array.isArray(mine(q)) ? (mine(q) as string[]).map(Number) : []).includes(k) : Number(mine(q)) === k && String(mine(q) ?? "") !== "");
              const correct = reveal && (q.type === "multi" ? ((q.answer as number[] | undefined) ?? []).includes(k) : q.answer === k);
              return <label key={k} className={`qz-opt${picked ? " picked" : ""}${correct ? " correct" : ""}`}>
                <input type={q.type === "multi" ? "checkbox" : "radio"} name={q.type === "multi" ? `q_${q.id}[]` : `q_${q.id}`} value={k} defaultChecked={picked} required={canTake && q.type === "choice"} />
                <span>{o}</span>{correct && <i className="qz-tag">{preview ? "Answer" : "Correct answer"}</i>}{picked && !correct && reveal && <i className="qz-tag no">Your answer</i>}</label>; })}</div></>}
          {(q.type === "short" || q.type === "number") && <>
            <input className="qz-in" name={`q_${q.id}`} inputMode={q.type === "number" ? "decimal" : undefined} autoComplete="off" placeholder={q.type === "number" ? "Your answer (a number)" : "Your answer"}
              defaultValue={done ? String(mine(q) ?? "") : undefined} required={canTake} />
            {reveal && <p className="qz-ans">{preview ? "Accepted: " : "Answer: "}<b>{answerText(q)}</b></p>}</>}
          {reveal && q.explain && <p className="qz-explain">{q.explain}</p>}
        </fieldset>; })}
      {canTake && <div className="qz-submit"><p>{trial ? "This is only a try: nothing is saved." : "Check your answers: you can hand it in once."}</p><button className="abtn pri" type="submit">{trial ? "See my mark" : "Hand in"}</button></div>}
    </form>
    {canTake && quiz.one_at_a_time && quiz.questions.length > 1 && <QuizSteps form={`qz-${quiz.id}`} />}
  </div>;
}
export type { Question };
