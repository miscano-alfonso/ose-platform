import "server-only";
import { withSchool } from "./db";
import { googleAccess } from "./meet";
import { myClasses } from "./teacher-area";

// 30 Nov (Alfonso: "yes" to our own branded quiz page). A teacher's quiz for one class, shown to students in OH-SO ED's
// look (the subject's roundel and colour) at /student/quiz/<id>. It marks itself. Opening it puts an assignment in the
// class's Google Classroom with the link (made by ose@, so this site may set its marks), and each student's mark goes to
// the Classroom gradebook when they finish. In test mode the Classroom assignment is only a draft, so no student is told.

export type QType = "choice" | "multi" | "short" | "number";
export type Question = { id: string; type: QType; text: string; options?: string[]; answer: number | number[] | string[] | { value: number; within: number }; marks: number; explain?: string };
export type Quiz = { id: string; group_id: string; title: string; intro: string | null; questions: Question[]; status: "draft" | "open" | "closed"; show_answers: boolean; one_at_a_time: boolean; due_on: string | null;
  coursework_id: string | null; classroom_link: string | null; classroom_state: string | null; created_at: string; opened_at: string | null };
export type QuizClass = { code: string; level: string; subject: string; colour: string; course_id: string | null; teacher: string | null };
type Q = <T = Record<string, unknown>>(s: string, p?: unknown[]) => Promise<T[]>;
const CLASSROOM = () => process.env.CLASSROOM_API_URL || "https://classroom.googleapis.com/v1";
const UUID = /^[0-9a-f-]{36}$/i;

const rid = () => Math.random().toString(36).slice(2, 10);
const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s.,;:!?'"“”‘’]+/g, " ").trim();
/** Tidy questions from the editor or the Assistant: known types only, sensible lengths, answers that fit the options. */
export function cleanQuestions(raw: unknown): Question[] {
  const list = Array.isArray(raw) ? raw.slice(0, 60) : [];
  return list.map((r) => {
    const x = (r ?? {}) as Record<string, unknown>;
    const type: QType = (["choice", "multi", "short", "number"] as const).includes(x.type as QType) ? x.type as QType : Array.isArray(x.options) && (x.options as unknown[]).length ? "choice" : "short";
    const text = String(x.text ?? "").trim().slice(0, 2000);
    const options = (type === "choice" || type === "multi") ? (Array.isArray(x.options) ? x.options : []).map((o) => String(o ?? "").trim().slice(0, 400)).filter(Boolean).slice(0, 10) : undefined;
    const marks = Math.max(0, Math.min(50, Math.round(Number(x.marks) || 1)));
    let answer: Question["answer"];
    if (type === "choice") { const a = Number(Array.isArray(x.answer) ? x.answer[0] : x.answer); answer = Number.isInteger(a) && a >= 0 && a < (options?.length ?? 0) ? a : 0; }
    else if (type === "multi") answer = [...new Set((Array.isArray(x.answer) ? x.answer : [x.answer]).map(Number).filter((a) => Number.isInteger(a) && a >= 0 && a < (options?.length ?? 0)))].sort((a, b) => a - b);
    else if (type === "number") { const o = (x.answer && typeof x.answer === "object" && !Array.isArray(x.answer) ? x.answer : { value: x.answer }) as Record<string, unknown>;
      answer = { value: Number(o.value) || 0, within: Math.abs(Number(o.within) || 0) }; }
    else answer = (Array.isArray(x.answer) ? x.answer : String(x.answer ?? "").split("|")).map((a) => String(a ?? "").trim().slice(0, 200)).filter(Boolean).slice(0, 10);
    const explain = String(x.explain ?? "").trim().slice(0, 1000) || undefined;
    return { id: typeof x.id === "string" && /^[\w-]{4,20}$/.test(x.id) ? x.id : rid(), type, text, ...(options ? { options } : {}), answer, marks, ...(explain ? { explain } : {}) };
  }).filter((q) => q.text && (q.type !== "choice" && q.type !== "multi" || (q.options?.length ?? 0) >= 2));
}
export const totalMarks = (qs: Question[]) => qs.reduce((a, q) => a + q.marks, 0);

/** Mark one student's answers: marks per question, score and the most possible. Multi: all right = full marks, none for extras. */
export function markAnswers(qs: Question[], answers: Record<string, unknown>) {
  const marks: Record<string, number> = {};
  for (const q of qs) {
    const a = answers[q.id];
    let ok = false;
    if (q.type === "choice") ok = Number(a) === q.answer;
    else if (q.type === "multi") { const got = [...new Set((Array.isArray(a) ? a : []).map(Number))].sort((x, y) => x - y); ok = JSON.stringify(got) === JSON.stringify(q.answer); }
    else if (q.type === "number") { const n = Number(String(a ?? "").replace(/[,\s£$%]/g, "")); const t = q.answer as { value: number; within: number }; ok = String(a ?? "").trim() !== "" && Number.isFinite(n) && Math.abs(n - t.value) <= t.within + 1e-9; }
    else ok = (q.answer as string[]).some((x) => norm(x) === norm(String(a ?? "")));
    marks[q.id] = ok ? q.marks : 0;
  }
  return { marks, score: Object.values(marks).reduce((x, y) => x + y, 0), max: totalMarks(qs) };
}

async function ownClass(userId: string, groupId: string) {
  const c = (await myClasses(userId)).find((x) => x.id === groupId);
  if (!c) throw new Error("That isn’t one of your classes.");
  return c;
}
const QUIZ_COLS = `q.id, q.group_id, q.title, q.intro, q.questions, q.status, q.show_answers, q.one_at_a_time, q.due_on::text, q.coursework_id, q.classroom_link, q.classroom_state, q.created_at::text, q.opened_at::text`;
const CLASS_SQL = `select g.code, l.name as level, coalesce(sj.short_name, sj.name) as subject, coalesce(sj.colour, '') as colour, g.google_course_id as course_id, u.name as teacher
  from course_groups g join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id left join teachers t on t.id = g.teacher_id left join users u on u.id = t.user_id where g.id = $1`;

export type QuizRow = Quiz & { cls: string; code: string; attempts: number; students: number; average: number | null; max: number };
/** The teacher's quizzes, newest first, with how many have done each and the average. */
export async function teacherQuizzes(userId: string): Promise<QuizRow[]> {
  const ids = (await myClasses(userId)).map((c) => c.id);
  if (!ids.length) return [];
  const rows = await withSchool((q) => q<Quiz & { cls: string; code: string; attempts: number; students: number; avg: number | null }>(`select ${QUIZ_COLS}, l.name || ' ' || coalesce(sj.short_name, sj.name) as cls, g.code,
      (select count(*)::int from quiz_attempts a where a.quiz_id = q.id) as attempts,
      (select count(*)::int from enrolments e where e.group_id = q.group_id and e.status in ('active','pending') and not e.is_taster) as students,
      (select avg(a.score / nullif(a.max_score, 0))::float from quiz_attempts a where a.quiz_id = q.id) as avg
    from quizzes q join course_groups g on g.id = q.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
    where q.group_id = any($1::uuid[]) order by q.created_at desc`, [ids]));
  return rows.map((r) => ({ ...r, average: r.avg == null ? null : Math.round(r.avg * 100), max: totalMarks(r.questions) }));
}

export type Attempt = { id: string; student_id: string; name: string; score: number; max_score: number; submitted_at: string; synced_at: string | null; sync_error: string | null; marks: Record<string, number>; answers: Record<string, unknown> };
/** One quiz for its teacher: the quiz, the class, every student in the class and their attempt if any. */
export async function teacherQuiz(userId: string, id: string) {
  if (!UUID.test(id)) return null;
  const quiz = (await withSchool((q) => q<Quiz>(`select ${QUIZ_COLS} from quizzes q where q.id = $1`, [id])))[0];
  if (!quiz) return null;
  await ownClass(userId, quiz.group_id);
  return withSchool(async (q) => {
    const cls = (await q<QuizClass>(CLASS_SQL, [quiz.group_id]))[0];
    const attempts = await q<Attempt>(`select a.id, a.student_id, st.first_name || ' ' || st.last_name as name, a.score::float as score, a.max_score::float as max_score, a.submitted_at::text, a.synced_at::text, a.sync_error, a.marks, a.answers
      from quiz_attempts a join students st on st.id = a.student_id where a.quiz_id = $1 order by st.first_name, st.last_name`, [id]);
    const students = await q<{ id: string; name: string }>(`select st.id, st.first_name || ' ' || st.last_name as name from enrolments e join students st on st.id = e.student_id
      where e.group_id = $1 and e.status in ('active','pending') and not e.is_taster order by st.first_name, st.last_name`, [quiz.group_id]);
    return { quiz, cls, attempts, students };
  });
}

export async function createQuiz(userId: string, d: { groupId: string; title: string; intro?: string | null; questions?: unknown; due_on?: string | null }): Promise<string> {
  await ownClass(userId, d.groupId);
  const qs = cleanQuestions(d.questions ?? []);
  return (await withSchool((q) => q<{ id: string }>(`insert into quizzes (school_id, group_id, title, intro, questions, due_on, created_by) values (current_school(), $1, $2, $3, $4, $5, $6) returning id`,
    [d.groupId, d.title.trim().slice(0, 200) || "Quiz", d.intro?.trim().slice(0, 2000) || null, JSON.stringify(qs), /^\d{4}-\d{2}-\d{2}$/.test(d.due_on ?? "") ? d.due_on : null, userId])))[0].id;
}
/** Save the editor. Questions can only change while it's a draft (marks already given would no longer match). */
export async function saveQuiz(userId: string, id: string, d: { title: string; intro: string | null; questions: unknown; due_on: string | null; show_answers: boolean; one_at_a_time: boolean }): Promise<string | null> {
  const t = await teacherQuiz(userId, id); if (!t) return "That quiz wasn’t found.";
  const qs = cleanQuestions(d.questions);
  if (t.quiz.status !== "draft" && JSON.stringify(qs.map(({ id, type, options, answer, marks }) => ({ id, type, options, answer, marks }))) !== JSON.stringify(t.quiz.questions.map(({ id, type, options, answer, marks }) => ({ id, type, options, answer, marks }))))
    return "Questions and answers can’t change once students can take the quiz. Close it and make a copy instead.";
  await withSchool((q) => q(`update quizzes set title = $2, intro = $3, questions = $4, due_on = $5, show_answers = $6, one_at_a_time = $7, updated_at = now() where id = $1`,
    [id, d.title.trim().slice(0, 200) || "Quiz", d.intro?.trim().slice(0, 2000) || null, JSON.stringify(qs), /^\d{4}-\d{2}-\d{2}$/.test(d.due_on ?? "") ? d.due_on : null, d.show_answers, d.one_at_a_time]));
  return null;
}
export async function copyQuiz(userId: string, id: string): Promise<string | null> {
  const t = await teacherQuiz(userId, id); if (!t) return null;
  return createQuiz(userId, { groupId: t.quiz.group_id, title: `${t.quiz.title} (copy)`.slice(0, 200), intro: t.quiz.intro, questions: t.quiz.questions, due_on: null });
}
export async function deleteQuiz(userId: string, id: string): Promise<string | null> {
  const t = await teacherQuiz(userId, id); if (!t) return "That quiz wasn’t found.";
  if (t.attempts.length) return "Students have done this quiz, so it can’t be deleted. Close it instead.";
  await withSchool((q) => q(`delete from quizzes where id = $1`, [id]));
  return null;
}
export async function resetAttempt(userId: string, quizId: string, attemptId: string): Promise<string | null> {
  const t = await teacherQuiz(userId, quizId); if (!t) return "That quiz wasn’t found.";
  await withSchool((q) => q(`delete from quiz_attempts where id = $1 and quiz_id = $2`, [attemptId, quizId]));
  return null;
}

async function gfetch(token: string, url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})) as Record<string, unknown> & { error?: { message?: string } };
  if (!r.ok) throw new Error(j.error?.message?.slice(0, 200) || `Google said ${r.status}`);
  return j;
}
/** Let students take it. With a Classroom linked, an assignment with the quiz's link goes there too: published, or a draft
 *  while test mode is on (students aren't told; the teacher assigns it in Classroom later). */
export async function openQuiz(userId: string, id: string, base: string): Promise<{ error?: string; note?: string }> {
  const t = await teacherQuiz(userId, id); if (!t) return { error: "That quiz wasn’t found." };
  if (!t.quiz.questions.length) return { error: "Add at least one question first." };
  await withSchool((q) => q(`update quizzes set status = 'open', opened_at = coalesce(opened_at, now()), updated_at = now() where id = $1`, [id]));
  if (t.quiz.coursework_id || !t.cls?.course_id) return { note: t.cls?.course_id ? undefined : "This class has no Google Classroom linked, so students find the quiz on their class page." };
  const test = await import("./test-mode").then((m) => m.isTestMode()).catch(() => true);
  try {
    const token = await googleAccess("rec");
    const due = t.quiz.due_on?.split("-").map(Number);
    const cw = await gfetch(token, `${CLASSROOM()}/courses/${encodeURIComponent(t.cls.course_id)}/courseWork`, { method: "POST", body: JSON.stringify({
      title: t.quiz.title, description: `${t.quiz.intro ? t.quiz.intro + "\n\n" : ""}Open the quiz with the link below. Your mark is added here when you finish.`, workType: "ASSIGNMENT",
      state: test ? "DRAFT" : "PUBLISHED", maxPoints: totalMarks(t.quiz.questions), materials: [{ link: { url: `${base.replace(/\/$/, "")}/student/quiz/${id}` } }],
      ...(due ? { dueDate: { year: due[0], month: due[1], day: due[2] }, dueTime: { hours: 22, minutes: 59 } } : {}) }) }) as { id?: string; alternateLink?: string; state?: string };
    await withSchool((q) => q(`update quizzes set coursework_id = $2, classroom_link = $3, classroom_state = $4 where id = $1`, [id, cw.id ?? null, cw.alternateLink ?? null, cw.state ?? null]));
    return { note: test ? "Test mode is on, so the Classroom assignment is a draft: students aren’t told. Assign it in Classroom when you’re ready." : "It’s in Classroom too, with the link." };
  } catch (e) { return { note: `Students can take it, but it couldn’t be added to Classroom (${(e as Error).message}).` }; }
}
export async function setQuizStatus(userId: string, id: string, status: "open" | "closed"): Promise<string | null> {
  const t = await teacherQuiz(userId, id); if (!t) return "That quiz wasn’t found.";
  if (t.quiz.status === "draft") return "Open the quiz first.";
  await withSchool((q) => q(`update quizzes set status = $2, updated_at = now() where id = $1`, [id, status]));
  return null;
}

/** Put a student's mark in the Classroom gradebook (the assignment was made by this site, so Google allows it). */
export async function syncGrade(attemptId: string): Promise<string | null> {
  const r = (await withSchool((q) => q<{ score: number; email: string | null; course_id: string | null; cw: string | null }>(`select a.score::float as score, st.email::text as email, g.google_course_id as course_id, z.coursework_id as cw
    from quiz_attempts a join quizzes z on z.id = a.quiz_id join course_groups g on g.id = z.group_id join students st on st.id = a.student_id where a.id = $1`, [attemptId])))[0];
  if (!r?.cw || !r.course_id) return null;
  const done = (err: string | null) => withSchool((q) => q(`update quiz_attempts set synced_at = case when $2::text is null then now() else synced_at end, sync_error = $2 where id = $1`, [attemptId, err]));
  if (!r.email) { await done("The student has no Google account on their record."); return "no email"; }
  try {
    const token = await googleAccess("rec");
    const base = `${CLASSROOM()}/courses/${encodeURIComponent(r.course_id)}/courseWork/${encodeURIComponent(r.cw)}/studentSubmissions`;
    const list = await gfetch(token, `${base}?userId=${encodeURIComponent(r.email)}`) as { studentSubmissions?: { id: string; state?: string }[] };
    const sub = list.studentSubmissions?.[0];
    if (!sub) throw new Error("No Classroom submission for this student (are they in the Classroom?)");
    await gfetch(token, `${base}/${encodeURIComponent(sub.id)}?updateMask=draftGrade,assignedGrade`, { method: "PATCH", body: JSON.stringify({ draftGrade: r.score, assignedGrade: r.score }) });
    await gfetch(token, `${base}/${encodeURIComponent(sub.id)}:return`, { method: "POST", body: "{}" }).catch(() => null);   // returned = marked (it may refuse if not handed in)
    await done(null); return null;
  } catch (e) { const m = (e as Error).message.slice(0, 300); await done(m); return m; }
}
export async function resyncQuiz(userId: string, id: string): Promise<number> {
  const t = await teacherQuiz(userId, id); if (!t) return 0;
  let n = 0; for (const a of t.attempts) if (!a.synced_at) { if (!(await syncGrade(a.id))) n++; }
  return n;
}

// ---------- students ----------
export type StudentQuiz = { quiz: Omit<Quiz, "questions"> & { questions: (Omit<Question, "answer" | "explain"> & { answer?: Question["answer"]; explain?: string })[] }; cls: QuizClass;
  attempt: { score: number; max_score: number; submitted_at: string; answers: Record<string, unknown>; marks: Record<string, number> } | null; enrolled: boolean };
/** The quiz for a student: without answers until they've finished (and then only if the teacher shows them). */
export async function studentQuiz(studentId: string, id: string): Promise<StudentQuiz | null> {
  if (!UUID.test(id)) return null;
  return withSchool(async (q) => {
    const quiz = (await q<Quiz>(`select ${QUIZ_COLS} from quizzes q where q.id = $1 and q.status <> 'draft'`, [id]))[0];
    if (!quiz) return null;
    const cls = (await q<QuizClass>(CLASS_SQL, [quiz.group_id]))[0];
    const enrolled = (await q(`select 1 from enrolments where group_id = $1 and student_id = $2 and status in ('active','pending')`, [quiz.group_id, studentId])).length > 0;
    const attempt = (await q<NonNullable<StudentQuiz["attempt"]>>(`select score::float as score, max_score::float as max_score, submitted_at::text, answers, marks from quiz_attempts where quiz_id = $1 and student_id = $2`, [id, studentId]))[0] ?? null;
    const reveal = !!attempt && quiz.show_answers;
    return { quiz: { ...quiz, questions: quiz.questions.map(({ answer, explain, ...rest }) => reveal ? { ...rest, answer, explain } : rest) }, cls, attempt, enrolled };
  });
}
export async function submitQuiz(studentId: string, id: string, answers: Record<string, unknown>): Promise<{ error?: string; attemptId?: string }> {
  return withSchool(async (q: Q) => {
    const quiz = (await q<Quiz>(`select ${QUIZ_COLS} from quizzes q where q.id = $1`, [id]))[0];
    if (!quiz || quiz.status === "draft") return { error: "That quiz wasn’t found." };
    if (quiz.status === "closed") return { error: "This quiz has closed." };
    if (!(await q(`select 1 from enrolments where group_id = $1 and student_id = $2 and status in ('active','pending')`, [quiz.group_id, studentId])).length) return { error: "This quiz is for another class." };
    const clean: Record<string, unknown> = {};
    for (const qu of quiz.questions) { const a = answers[qu.id]; clean[qu.id] = Array.isArray(a) ? a.slice(0, 10).map((x) => String(x).slice(0, 10)) : String(a ?? "").slice(0, 400); }
    const m = markAnswers(quiz.questions, clean);
    const r = await q<{ id: string }>(`insert into quiz_attempts (school_id, quiz_id, student_id, answers, marks, score, max_score) values (current_school(), $1, $2, $3, $4, $5, $6)
      on conflict (quiz_id, student_id) do nothing returning id`, [id, studentId, JSON.stringify(clean), JSON.stringify(m.marks), m.score, m.max]);
    return r.length ? { attemptId: r[0].id } : { error: "You’ve already done this quiz." };
  });
}
/** A class's quizzes for its students (class page), with each one's mark if done. */
export async function classQuizzes(studentId: string, groupId: string) {
  return withSchool((q) => q<{ id: string; title: string; status: string; due_on: string | null; score: number | null; max: number }>(`select z.id, z.title, z.status, z.due_on::text,
      (select a.score::float from quiz_attempts a where a.quiz_id = z.id and a.student_id = $2) as score,
      (select coalesce(sum((x->>'marks')::int), 0)::int from jsonb_array_elements(z.questions) x) as max
    from quizzes z where z.group_id = $1 and z.status <> 'draft' order by coalesce(z.opened_at, z.created_at) desc limit 20`, [groupId, studentId]));
}

/** 30 Nov: a class's quizzes on the teacher's class page: done of how many, average. */
export async function classQuizSummary(userId: string, groupId: string) {
  return (await teacherQuizzes(userId)).filter((z) => z.group_id === groupId);
}
