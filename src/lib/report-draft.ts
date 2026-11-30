import "server-only";
import { countWords, MIN_WORDS, MAX_WORDS } from "./report-words";
import { withSchool, runAsSchool, siteSchool } from "./db";
import { getAiConfig } from "./social";

// "Draft with AI" for report comments (31 Oct). Claude writes a first attempt for one student from what the school knows:
// earlier reports (so it builds on them and doesn't repeat them), this term's Classroom work in the class (titles, marks,
// late or missing, rubric levels), reward points and their reasons, attendance, and what the student said in the Meet chat
// of recent lessons. The teacher edits it before saving: nothing is saved here.
// Note: Google Classroom doesn't let other apps read the private comments on students' work, so those can't be used.

type Ctx = {
  student: string; first: string; klass: string; cycle: string; teacher: string; gcse: boolean; group_id: string; marks_from: string; comments_due: string;
  previous: { cycle: string; klass: string; comment: string; effort: number | null; working: number | null; predicted: number | null }[];
  work: { title: string; due: string | null; max: number | null; points: number | null; state: string; late: boolean; missing: boolean; rubric: unknown }[];
  rewards: { points: number; reason: string; on: string }[];
  quizzes: { title: string; score: number; max: number; on: string }[];   // 30 Nov: online quizzes in the class
  att: number | null; lessons: number; gender: string | null;
  style: string[];   // the teacher's own writing (their earlier report comments, messages to families, class-chat posts), to match their voice
};

async function context(actor: { id: string; role: string }, entryId: string): Promise<Ctx | null> {
  return withSchool(async (q) => {
    const e = (await q<Omit<Ctx, "previous" | "work" | "rewards" | "style" | "quizzes"> & { student_id: string; teacher_user: string | null; teacher_id: string | null }>(`
      select e.student_id, nullif(s.gender, '') as gender, t.user_id as teacher_user, t.id as teacher_id, s.first_name || ' ' || s.last_name as student, coalesce(nullif(s.known_as, ''), s.first_name) as first, l.name || ' ' || sj.name as klass,
        c.name as cycle, coalesce(tu.name, '') as teacher, (l.name ilike '%GCSE%' and l.name not ilike 'Pre-%' and pp.year_of_course >= pp.course_years) as gcse, e.group_id, c.marks_from::text, c.comments_due::text,
        (select round(100.0 * count(*) filter (where m.mark in ('present','late')) / nullif(count(*) filter (where m.mark <> 'approved_absence'), 0))::int
           from attendance_marks m join lesson_events ev on ev.id = m.lesson_event_id where ev.group_id = e.group_id and m.student_id = e.student_id and ev.lesson_date >= c.marks_from - 14) as att,
        (select count(*)::int from attendance_marks m join lesson_events ev on ev.id = m.lesson_event_id where ev.group_id = e.group_id and m.student_id = e.student_id and ev.lesson_date >= c.marks_from - 14) as lessons
      from report_entries e join report_cycles c on c.id = e.cycle_id join students s on s.id = e.student_id join course_groups g on g.id = e.group_id join price_plans pp on pp.id = g.price_plan_id
        join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id left join teachers t on t.id = g.teacher_id left join users tu on tu.id = t.user_id
      where e.id = $1 and ($3 = 'school_admin' or t.user_id = $2)`, [entryId, actor.id, actor.role]))[0];
    if (!e) return null;
    const previous = await q<Ctx["previous"][number]>(`
      select c.name as cycle, l.name || ' ' || sj.name as klass, e.comment, e.effort, e.working_grade as working, e.predicted_grade as predicted
      from report_entries e join report_cycles c on c.id = e.cycle_id join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      where e.student_id = $1 and e.id <> $2 and coalesce(e.comment, '') <> '' and (c.status = 'published' or e.status = 'approved')
      order by (e.group_id = $3) desc, c.publish_on desc limit 4`, [e.student_id, entryId, e.group_id]);
    const work = await q<Ctx["work"][number]>(`
      select cw.title, cw.due_at::date::text as due, cw.max_points::float as max, cs.points::float as points, coalesce(cs.state::text, 'assigned') as state, coalesce(cs.late, false) as late,
        (coalesce(cs.state::text, 'assigned') = 'assigned' and cw.due_at < now()) as missing, cs.rubric
      from classroom_coursework cw left join classroom_submissions cs on cs.coursework_id = cw.id and cs.student_id = $1
      where cw.group_id = $2 and coalesce(cw.due_at::date, cw.created_at::date) between $3::date - 14 and $4::date + 7
        and not exists (select 1 from quizzes z where z.coursework_id = cw.coursework_id)
      order by cw.due_at nulls last limit 25`, [e.student_id, e.group_id, e.marks_from, e.comments_due]);
    const quizzes = await q<Ctx["quizzes"][number]>(`select z.title, a.score::float as score, a.max_score::float as max, a.submitted_at::date::text as on
      from quiz_attempts a join quizzes z on z.id = a.quiz_id where a.student_id = $1 and z.group_id = $2 and a.submitted_at::date between $3::date - 14 and $4::date + 7
      order by a.submitted_at limit 15`, [e.student_id, e.group_id, e.marks_from, e.comments_due]).catch(() => []);
    const rewards = await q<Ctx["rewards"][number]>(`select points, reason, awarded_on::text as on from reward_points
      where student_id = $1 and group_id = $2 and awarded_on >= $3::date - 14 order by awarded_on desc limit 15`, [e.student_id, e.group_id, e.marks_from]);
    // the teacher's own words, newest first: report comments for other students, messages to parents, class-chat posts
    const style = e.teacher_id ? (await q<{ t: string }>(`
      (select x.comment as t, coalesce(x.submitted_at, now() - interval '1 year') as at from report_entries x join course_groups g2 on g2.id = x.group_id
         where (x.teacher_id = $1 or (x.teacher_id is null and g2.teacher_id = $1)) and x.student_id <> $2 and coalesce(x.comment, '') <> ''
         order by (g2.subject_id = (select g3.subject_id from course_groups g3 where g3.id = $3)) desc, 2 desc limit 6)
      union all (select m.body, m.created_at from messages m join message_threads th on th.id = m.thread_id
         where th.teacher_id = $1 and m.sender = 'teacher' and char_length(m.body) > 60 order by m.created_at desc limit 4)
      union all (select cm.body, cm.created_at from student_chat_messages cm where cm.sender_teacher_id = $1 and char_length(cm.body) > 40 order by cm.created_at desc limit 4)
      order by 2 desc limit 10`, [e.teacher_id, e.student_id, e.group_id]).catch(() => [])).map((r) => r.t.slice(0, 500)) : [];   // 27 Nov: this subject's comments first
    return { ...e, previous, work, rewards, style, quizzes };
  });
}

const SYSTEM = `You help UK secondary school teachers at a live online school draft end-of-term report comments for parents.
Write ONE comment for the student, as the teacher, in British English: warm, specific, honest and encouraging. Between 120 and 180 words (the school asks for 100 to 200), plain text, two short paragraphs, no headings, lists, emoji or sign-off.
- Name at least one specific piece of work by its title (and what it showed), so the comment is clearly about this child.
- Say what they have done well, then give one or two clear, practical targets for next term, linked to the subject.
- If there is a previous report, build on it: note progress on earlier targets where the evidence shows it, and don't repeat its wording.
- Use the effort and progress scores the teacher has chosen as the overall tone.
- Only use facts given to you. Never invent marks, events, quotes or diagnoses. Don't mention SEND, attendance percentages or reward point totals by number.
- Use the student's first name, and the pronouns given with the student (he/him/his, she/her or they/their). If none are given, use they/their.
- Write in the teacher's own voice: when examples of their writing are given, match their tone, warmth, sentence length and the way they phrase praise and targets (without copying sentences).
- Make it clearly about this subject: use the subject's own skills and vocabulary (e.g. analysing quotations in English, method and working in Maths, evaluating sources in History). Earlier reports from other subjects are background only: never reuse their wording, structure or targets.
- Avoid stock report phrases ("has worked hard this term", "is a pleasure to teach", "keep up the good work") unless the teacher's examples use them, and vary how the comment opens.
Reply with the comment only.`;

/** A first draft of the comment for one report entry. `scores` are what the teacher has picked on the page right now. */
export async function draftComment(actor: { id: string; role: string }, entryId: string, scores: { effort?: number | null; progress?: number | null; working?: number | null; predicted?: number | null }, demo: boolean): Promise<{ text?: string; error?: string }> {
  if (!/^[0-9a-f-]{36}$/.test(entryId)) return { error: "That report wasn’t found." };
  const c = await context(actor, entryId);
  if (!c) return { error: "That report isn’t one of yours." };
  // the demo school borrows the platform's key, a few times a day, so visitors can try it
  const ai = demo ? await runAsSchool(siteSchool(), getAiConfig) : await getAiConfig();
  if (!ai.key) return { error: "Drafting needs the Anthropic API key (Social › Connect to Social › AI searches)." };
  if (demo) {
    const used = await withSchool((q) => q<{ n: number }>(`insert into meet_kv (school_id, key, value) values (current_school(), 'ai_drafts:' || current_date, '1'::jsonb)
      on conflict (school_id, key) do update set value = to_jsonb(coalesce((meet_kv.value)::text::int, 0) + 1), updated_at = now() returning (value)::text::int as n`)).then((r) => r[0]?.n ?? 0).catch(() => 0);
    if (used > 40) return { error: "The demo has used today’s AI drafts. Try again tomorrow." };
  }
  const { studentChatLines } = await import("./recordings");
  const chat = demo ? [] : await studentChatLines(c.group_id, [c.student, c.first], c.marks_from, 25).catch(() => []);
  const pct = (w: Ctx["work"][number]) => w.points != null && w.max ? ` ${w.points}/${w.max} (${Math.round(w.points / w.max * 100)}%)` : "";
  const facts = [
    `Student: ${c.first} (${c.student}). Pronouns: ${c.gender === "Male" ? "he/him/his (a boy)" : c.gender === "Female" ? "she/her/hers (a girl)" : c.gender === "Non-binary" ? "they/them/their (non-binary: always use they, never he or she)" : "not given by the family: use the student's name and they/their; never guess he or she from the name"}. Class: ${c.klass}. Report: ${c.cycle}. Teacher: ${c.teacher || "the class teacher"}.`,
    `Scores chosen by the teacher (1-5, 5 = exceeding): effort ${scores.effort ?? "not chosen yet"}, progress ${scores.progress ?? "not chosen yet"}.${c.gcse ? ` GCSE grades: working ${scores.working ?? "-"}, predicted ${scores.predicted ?? "-"}.` : ""}`,
    c.lessons ? `Attendance this term: ${c.att != null && c.att >= 95 ? "excellent" : c.att != null && c.att >= 85 ? "good" : "some lessons missed"} (${c.lessons} lessons registered).` : "",
    c.work.length ? `Classroom work this term:\n${c.work.map((w) => `- "${w.title}"${w.due ? `, due ${w.due}` : ""}: ${w.state === "returned" ? `marked${pct(w)}` : w.state === "turned_in" ? "handed in, not marked yet" : w.missing ? "not handed in" : "not due yet"}${w.late ? ", handed in late" : ""}${w.rubric ? `; rubric: ${JSON.stringify(w.rubric).slice(0, 400)}` : ""}`).join("\n")}` : "No Classroom work recorded this term.",
    c.quizzes.length ? `Online quizzes this term (marked automatically):\n${c.quizzes.map((z) => `- "${z.title}" on ${z.on}: ${z.score}/${z.max} (${Math.round(z.max ? z.score / z.max * 100 : 0)}%)`).join("\n")}` : "",
    c.rewards.length ? `Reward points from the teacher, with reasons:\n${c.rewards.map((r) => `- ${r.on}: +${r.points} for "${r.reason}"`).join("\n")}` : "",
    chat.length ? `Things ${c.first} wrote in the lesson chat (Google Meet) recently, as evidence of how they take part:\n${chat.map((l) => `- ${l.day}: "${l.text}"`).join("\n")}` : "",
    // 27 Nov (Alfonso: "the comments should not all sound the same for each subject"): this class's earlier reports to build on, others as background
    (() => { const line = (p: Ctx["previous"][number]) => `- ${p.cycle}, ${p.klass}${p.effort ? `, effort ${p.effort}` : ""}${p.working ? `, working grade ${p.working}` : ""}${p.predicted ? `, predicted ${p.predicted}` : ""}: "${p.comment.slice(0, 900)}"`;
      const same = c.previous.filter((p) => p.klass === c.klass), other = c.previous.filter((p) => p.klass !== c.klass);
      return [same.length ? `Earlier reports for this class (build on these):\n${same.map(line).join("\n")}` : "No earlier report for this class.",
        other.length ? `Earlier reports from other subjects (background only: don't reuse their wording or targets):\n${other.map(line).join("\n")}` : ""].filter(Boolean).join("\n\n"); })(),
    c.style.length ? `Examples of how ${c.teacher || "this teacher"} writes (match this voice; don't copy sentences or details about other students):\n${c.style.map((t) => `- "${t.replace(/\s+/g, " ")}"`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  try {
    const res = await fetch(process.env.ANTHROPIC_API_URL || "https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "x-api-key": ai.key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: ai.model || "claude-sonnet-5-5", max_tokens: 4000, system: SYSTEM, messages: [{ role: "user", content: facts }] }), signal: AbortSignal.timeout(60000),
    });
    const j = await res.json().catch(() => ({})) as { content?: { type: string; text?: string }[]; error?: { message?: string }; stop_reason?: string; model?: string };
    if (!res.ok) return { error: `Claude couldn’t draft it just now${j.error?.message ? `: ${j.error.message.slice(0, 120)}` : ""}.` };
    let text = (j.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
    // 27 Nov (Alfonso): comments are 100–200 words; if the draft lands outside that, ask once more for the right length
    const n = countWords(text);
    if (text && (n < MIN_WORDS || n > MAX_WORDS)) {
      const again = await fetch(process.env.ANTHROPIC_API_URL || "https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "x-api-key": ai.key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: ai.model || "claude-sonnet-5-5", max_tokens: 4000, system: SYSTEM, messages: [{ role: "user", content: facts }, { role: "assistant", content: text },
          { role: "user", content: `That is ${n} words. Rewrite it to between 120 and 180 words, keeping the same facts and voice. Reply with the comment only.` }] }), signal: AbortSignal.timeout(60000),
      }).then((r) => r.ok ? r.json() : null).catch(() => null) as { content?: { type: string; text?: string }[] } | null;
      const t2 = (again?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
      if (t2 && Math.abs(countWords(t2) - 150) < Math.abs(n - 150)) text = t2;
    }
    if (!text) console.error("report draft: no text", j.model, j.stop_reason, (j.content ?? []).map((b) => b.type).join(","));
    return text ? { text: text.slice(0, 2000) }
      : { error: j.stop_reason === "refusal" ? "Claude declined to write this one. Try again, or write it yourself."
          : `Claude didn’t return a draft (${j.stop_reason ?? "no reason given"}${j.model ? `, ${j.model}` : ""}). Try again.` };
  } catch { return { error: "Couldn’t reach Claude. Try again in a moment." }; }
}
