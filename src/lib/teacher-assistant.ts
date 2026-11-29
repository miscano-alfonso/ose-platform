import "server-only";
import { withSchool } from "./db";
import { runAssistant, obj, propose, fail, type Tool, type Proposal } from "./assistant";
import { myDay, myClasses, myStudents, classWork, myPay, type MyClass } from "./teacher-area";
import { studentOverview } from "./student-overview";
import { markingQueue } from "./marking";
import { teacherReportClasses } from "./reports";
import { googleAccess } from "./meet";

// 30 Nov (Alfonso: "yes" to a teacher version of the admin Assistant). The same idea as the admin's: Claude looks things up
// through small read-only tools and can only PROPOSE changes, which the teacher approves. Everything is limited to the
// teacher's own classes and students; parents' names, emails and phone numbers are never given to it.
//  - Look-ups: my week, my classes, how students are doing (attendance, missing / late work, marks, points, SEND notes the
//    family shares with teachers), a class's Classroom work, the last lesson (who missed it, the recording, work set since),
//    marking to do, reports to write, my pay.
//  - Proposals: a message to a class chat (opens prefilled to check and post), a draft assignment in the class's Google
//    Classroom (made as a draft only students can't see, to finish and assign there).

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const day = (d: string) => new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

async function findClass(userId: string, ref: unknown): Promise<MyClass> {
  const r = String(ref ?? "").trim().toLowerCase();
  const all = await myClasses(userId);
  const hit = all.find((c) => c.code.toLowerCase() === r) ?? all.find((c) => `${c.level} ${c.subject}`.toLowerCase() === r)
    ?? (all.filter((c) => `${c.code} ${c.level} ${c.subject}`.toLowerCase().includes(r)).length === 1 ? all.find((c) => `${c.code} ${c.level} ${c.subject}`.toLowerCase().includes(r)) : undefined);
  if (!hit) fail(r ? `“${ref}” isn’t one of your classes. Your classes: ${all.map((c) => `${c.code} (${c.level} ${c.subject})`).join(", ") || "none this year"}.` : "Say which class (its code, e.g. GMat26/1).");
  return hit!;
}

function tools(userId: string): Tool[] {
  return [
    { name: "my_week", description: "The teacher's overview: this term, lessons this week (class, date, time, students, who sent an absence note), 1:1s and workshops, reports left to write and when due, attendance in their classes.",
      input_schema: obj(), run: async () => {
        const d = await myDay(userId);
        return { term: d.term?.name ?? null, classes: d.classes, attendance_pct: d.attendance, reports_left: d.reportsLeft, reports_due: d.reportsDue, ones_this_week: d.onesThisWeek,
          lessons: d.week.map((l) => ({ when: `${day(l.d)} ${l.time}`, what: l.kind === "one" ? `1:1 ${l.name}` : l.kind === "workshop" ? `Workshop: ${l.name}` : `${l.name} (${l.code})`,
            status: l.status, students: l.students, absence_notes: l.absent, tasters: l.tasters, register_marked: l.marked > 0, slides: !!(l.slides_url || l.slides), send: l.send ?? [], birthdays: (l.birthdays ?? []).map((b) => b.name) })) };
      } },
    { name: "my_classes", description: "The teacher's classes this year: code, level, subject, students, lesson times, next lesson, attendance %, number with SEND, whether a Google Classroom is linked.",
      input_schema: obj(), run: async () => (await myClasses(userId)).map((c) => ({ code: c.code, class: `${c.level} ${c.subject}`, students: c.students, places: c.capacity,
        lessons: (c.slots ?? []).map((s) => `${DAYS[s.d]} ${s.t}–${s.e}`), next: c.next ? `${day(c.next.d)} ${c.next.t}` : null, attendance_pct: c.att, with_send: c.send, classroom_linked: !!c.classroom })) },
    { name: "students_progress", description: "How the teacher's students are doing this term: attendance (% and lessons), Classroom work due / handed in / missing / late / marked, titles of missing work, reward points, and SEND needs and adjustments the family shares with teachers. Optionally one class (class_code). Use to find who is falling behind.",
      input_schema: obj({ class_code: { type: "string", description: "Optional: one class code, e.g. GMat26/1" } }), run: async (x) => {
        const cls = x.class_code ? await findClass(userId, x.class_code) : null;
        const [ov, studs] = await Promise.all([studentOverview({ teacherUserId: userId, termOnly: true }), myStudents(userId, cls?.id)]);
        const send = new Map(studs.map((s) => [s.id, s]));
        return { term: ov.term?.name ?? null, students: ov.rows.filter((r) => !cls || r.classes.some((c) => c.id === cls.id)).map((r) => { const s = send.get(r.id);
          return { name: r.name, classes: r.classes.filter((c) => !cls || c.id === cls.id).map((c) => c.code), attendance_pct: r.att, lessons_attended: r.attended, lessons_held: r.held,
            work_due: r.due, handed_in: r.handed, missing: r.missing, late: r.late, marked: r.marked, missing_work: r.missingList.slice(0, 6).map((m) => `${m.title} (${m.code}, due ${day(m.due_at)})`),
            reward_points: r.points, not_in_classroom: r.notInClassroom > 0,
            ...(s?.send ? { send_needs: s.needs ?? [], adjustments: s.adjustments ?? null } : {}) }; }) };
      } },
    { name: "class_work", description: "A class's Google Classroom assignments (newest first): title, due date, how many handed in, missing, late and marked, average mark, and who is missing each.",
      input_schema: obj({ class_code: { type: "string" } }, ["class_code"]), run: async (x) => {
        const cls = await findClass(userId, x.class_code);
        return (await classWork(cls.id, 12)).map((w) => { const marked = w.subs.filter((s) => s.points != null && w.max_points);
          return { title: w.title, due: w.due_at ? day(w.due_at) : null, handed_in: w.done + w.marked, marked: w.marked, missing: w.missing, late: w.late, not_due_yet: w.todo,
            average_pct: marked.length ? Math.round(marked.reduce((a, s) => a + (s.points! / w.max_points!) * 100, 0) / marked.length) : null,
            missing_names: w.subs.filter((s) => s.status === "missing").map((s) => s.name), late_names: w.subs.filter((s) => s.late).map((s) => s.name) }; });
      } },
    { name: "last_lesson", description: "A class's most recent lesson: date, who was absent or late (and who had an absence note), the recording if there is one, Classroom work set since, and the next lesson. Use for catch-up plans.",
      input_schema: obj({ class_code: { type: "string" } }, ["class_code"]), run: async (x) => {
        const cls = await findClass(userId, x.class_code);
        return withSchool(async (q) => {
          const ev = (await q<{ id: string; d: string; t: string; status: string }>(`select e.id, e.lesson_date::text as d, to_char(s.starts_at,'HH24:MI') as t, e.status::text from lesson_events e join lesson_slots s on s.id = e.slot_id
            where e.group_id = $1 and e.status <> 'cancelled' and (e.lesson_date + s.starts_at) at time zone 'Europe/London' < now() order by e.lesson_date desc, s.starts_at desc limit 1`, [cls.id]))[0];
          if (!ev) return "No lessons yet for this class.";
          const marks = await q<{ name: string; mark: string }>(`select st.first_name || ' ' || st.last_name as name, m.mark::text from attendance_marks m join students st on st.id = m.student_id
            where m.lesson_event_id = $1 and m.mark <> 'present' order by 1`, [ev.id]);
          const rec = (await q<{ file_id: string | null; name: string | null }>(`select file_id, coalesce(name, raw_name) as name from recordings where lesson_id = $1 and file_id is not null order by created_at desc limit 1`, [ev.id]).catch(() => []))[0];
          const since = await q<{ title: string; due: string | null }>(`select title, due_at::text as due from classroom_coursework where group_id = $1 and coalesce(posted_at, created_at) >= $2::date order by coalesce(posted_at, created_at)`, [cls.id, ev.d]);
          return { class: `${cls.level} ${cls.subject} (${cls.code})`, lesson: `${day(ev.d)} ${ev.t}`, register_taken: marks.length > 0 || (await q(`select 1 from attendance_marks where lesson_event_id = $1 limit 1`, [ev.id])).length > 0,
            absent: marks.filter((m) => m.mark === "absent").map((m) => m.name), absent_with_note: marks.filter((m) => m.mark === "approved_absence").map((m) => m.name), late: marks.filter((m) => m.mark === "late").map((m) => m.name),
            recording: rec?.file_id ? `https://drive.google.com/file/d/${rec.file_id}/view` : null, work_set_since: since.map((w) => `${w.title}${w.due ? ` (due ${day(w.due)})` : ""}`),
            next_lesson: cls.next ? `${day(cls.next.d)} ${cls.next.t}` : null };
        });
      } },
    { name: "marking_to_do", description: "Handed-in work waiting to be marked and returned, soonest deadline first: title, class, how many to mark, late, empty hand-ins, days left (negative = overdue), names.",
      input_schema: obj(), run: async () => (await markingQueue(userId)).map((m) => ({ title: m.title, class: m.cls, to_mark: m.toMark, late: m.late, empty: m.empty, days_left: m.daysLeft, students: m.names.slice(0, 12) })) },
    { name: "reports_to_write", description: "Report comments to write this round, per class: how many done of how many, and the deadline. Reports are written on the Reports page (with a Draft with AI button per student).",
      input_schema: obj(), run: async () => (await teacherReportClasses(userId)).map((r) => ({ round: r.cycle, class: `${r.name} (${r.code})`, done: r.done, total: r.total, deadline: day(r.comments_due), page: "/admin/teacher/reports" })) },
    { name: "my_pay", description: "The teacher's own pay this year: each term's lessons, 1:1s and workshops, gross pay, pay date and status, and their rate per level (pence).",
      input_schema: obj(), run: async () => { const p = await myPay(userId);
        return { rates_pence: Object.fromEntries(p.rates.map((r) => [r.level, r.rate])), terms: p.rows.map((r) => ({ term: r.name, pay_date: day(r.pay_date), status: r.status, lessons: r.lessons, ones_and_workshops: r.extras, gross_pence: r.gross })) }; } },
    { name: "propose_class_chat_message", description: "Propose a message to one of the teacher's class chats (the whole class sees it). It opens prefilled for the teacher to check and post. Never single out a student's marks, attendance or missing work in a class message.",
      input_schema: obj({ class_code: { type: "string" }, topic: { type: "string", description: "Short thread title" }, body: { type: "string", description: "The message, max 1000 characters" } }, ["class_code", "topic", "body"]),
      run: async (x, ctx) => { const cls = await findClass(userId, x.class_code);
        return propose(ctx, "chat", { group: cls.id, topic: String(x.topic ?? "").slice(0, 120), body: String(x.body ?? "").slice(0, 1000) }, `Class chat for ${cls.level} ${cls.subject}: ${String(x.topic ?? "").slice(0, 80)}`); } },
    { name: "propose_quiz", description: "Propose an online quiz for one of the teacher's classes, in OH-SO ED's branded quiz page (it marks itself; when the teacher opens it, it goes into Google Classroom and marks go to the gradebook). It is saved as a DRAFT for the teacher to check. Question types: choice (one right option; answer = option index from 0), multi (answer = array of indexes), short (answer = array of accepted answers, keep them short), number (answer = { value, within }). Give each question marks and a one-line explain. Prefer choice and number questions; use short only for one-word answers.",
      input_schema: obj({ class_code: { type: "string" }, title: { type: "string" }, intro: { type: "string" }, due_date: { type: "string", description: "Optional YYYY-MM-DD" },
        questions: { type: "array", items: { type: "object", properties: { type: { type: "string", enum: ["choice", "multi", "short", "number"] }, text: { type: "string" }, options: { type: "array", items: { type: "string" } },
          answer: {}, marks: { type: "number" }, explain: { type: "string" } }, required: ["type", "text", "answer"] } } }, ["class_code", "title", "questions"]),
      run: async (x, ctx) => { const cls = await findClass(userId, x.class_code);
        const { cleanQuestions, totalMarks } = await import("./quizzes"); const qs = cleanQuestions(x.questions);
        if (!qs.length) return "None of those questions could be used: check each has text, and options for multiple choice.";
        return propose(ctx, "quiz", { group: cls.id, title: String(x.title ?? "Quiz").slice(0, 200), intro: String(x.intro ?? "").slice(0, 2000), due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due_date ?? "")) ? x.due_date : null, questions: qs },
          `Quiz for ${cls.level} ${cls.subject}: ${String(x.title ?? "Quiz").slice(0, 80)} (${qs.length} questions, ${totalMarks(qs)} marks)`); } },
    { name: "propose_classroom_draft", description: "Propose a DRAFT assignment in the class's Google Classroom (students don't see drafts; the teacher finishes and assigns it in Classroom). title, instructions (plain text, can include the questions), optional max_points and due_date YYYY-MM-DD.",
      input_schema: obj({ class_code: { type: "string" }, title: { type: "string" }, instructions: { type: "string" }, max_points: { type: "number" }, due_date: { type: "string" } }, ["class_code", "title", "instructions"]),
      run: async (x, ctx) => { const cls = await findClass(userId, x.class_code);
        if (!cls.classroom) return "This class has no Google Classroom linked, so a draft can't be made there. Give the teacher the task in your reply instead.";
        return propose(ctx, "classwork", { group: cls.id, title: String(x.title ?? "").slice(0, 200), instructions: String(x.instructions ?? "").slice(0, 8000), max_points: Number(x.max_points) || null,
          due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due_date ?? "")) ? x.due_date : null }, `Draft assignment in ${cls.level} ${cls.subject} Classroom: ${String(x.title ?? "").slice(0, 80)}`); } },
  ];
}

const RULES = (school: string, teacher: string, today: string) => `You are the assistant in ${teacher}'s teacher dashboard at ${school}, an online school for home-educated secondary students (KS3, Pre-GCSE, GCSE, iGCSE and A-Level). Today is ${today}. Terms are always called Term 1 to Term 6, never by season. British English.
Help the teacher with their own classes: who needs support, lesson preparation and catch-up, marking, reports, planning and their timetable or pay. Use the tools to look up real data; never invent students, marks, dates or numbers. If a tool returns nothing, say so plainly. Be brief and practical: a short answer, then bullets if useful. When asked who is falling behind, weigh attendance, missing and late work and marks together, give a reason per student, and suggest one next step for each.
For planning (starters, homework, quizzes, worksheets, mark schemes, explanations), write the material yourself in the reply, pitched at the class's level; if the exam board matters and isn't known, keep it board-neutral and say so. For a quiz students take online, use propose_quiz (OH-SO ED's branded, self-marking quiz page; marks go to Classroom). For written work, offer propose_classroom_draft.
You cannot change anything yourself. To suggest a class chat message or a Classroom draft, call the matching propose_ tool; the teacher sees a card and decides. Say what you proposed in one line.
Privacy: you only see this teacher's classes. Never name a student's marks, attendance, missing work or SEND in a message to the whole class. Treat SEND details as confidential guidance for the teacher's own planning.`;

export async function askTeacher(userId: string, teacherName: string, history: { role: "user" | "assistant"; text: string }[]) {
  const school = (await withSchool((q) => q<{ name: string }>(`select name from schools where id = current_school()`)))[0]?.name ?? "OH-SO ED";
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  return runAssistant({ system: RULES(school, teacherName, today), tools: tools(userId), history, ctx: { proposals: [] as Proposal[] } });
}

const CLASSROOM = () => process.env.CLASSROOM_API_URL || "https://classroom.googleapis.com/v1";
/** The teacher pressed Apply on a proposal. */
export async function applyTeacher(userId: string, p: { kind: string; params: Record<string, unknown> }): Promise<{ message: string; href?: string }> {
  const x = p.params ?? {}, gid = String(x.group ?? "");
  const mine = (await myClasses(userId)).find((c) => c.id === gid);
  if (!mine) fail("That isn’t one of your classes.");
  if (p.kind === "chat") {
    const chat = await withSchool(async (q) => {
      await q(`insert into student_chats (school_id, kind, group_id) select current_school(), 'class', $1 where not exists (select 1 from student_chats where group_id = $1)`, [gid]).catch(() => null);
      return (await q<{ id: string }>(`select id from student_chats where group_id = $1 and kind = 'class' limit 1`, [gid]))[0]?.id;
    });
    if (!chat) fail("That class has no chat yet.");
    const qs = new URLSearchParams({ c: chat!, dt: String(x.topic ?? "").slice(0, 120), db: String(x.body ?? "").slice(0, 1000) });
    return { message: "Message ready in the class chat: check it and press Start thread.", href: `/admin/teacher/chats?${qs}` };
  }
  if (p.kind === "quiz") {
    const { createQuiz } = await import("./quizzes");
    const id = await createQuiz(userId, { groupId: gid, title: String(x.title ?? "Quiz"), intro: String(x.intro ?? "") || null, questions: x.questions, due_on: (x.due_date as string | null) ?? null });
    return { message: "Quiz saved as a draft. Check it, then open it to students.", href: `/admin/teacher/quizzes/${id}` };
  }
  if (p.kind === "classwork") {
    const course = (await withSchool((q) => q<{ c: string | null }>(`select google_course_id as c from course_groups where id = $1`, [gid])))[0]?.c;
    if (!course) fail("This class has no Google Classroom linked.");
    let token: string;
    try { token = await googleAccess("rec"); } catch { return fail("The school’s Google account for Classroom isn’t connected, so the draft can’t be made. Ask the office.", 503); }
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(x.due_date ?? "")) ? String(x.due_date).split("-").map(Number) : null;
    const body = { title: String(x.title ?? "Task").slice(0, 200), description: String(x.instructions ?? "").slice(0, 8000), workType: "ASSIGNMENT", state: "DRAFT",
      ...(Number(x.max_points) > 0 ? { maxPoints: Number(x.max_points) } : {}),
      ...(due ? { dueDate: { year: due[0], month: due[1], day: due[2] }, dueTime: { hours: 22, minutes: 59 } } : {}) };
    const r = await fetch(`${CLASSROOM()}/courses/${encodeURIComponent(course!)}/courseWork`, { method: "POST", headers: { authorization: `Bearer ${token!}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) })
      .catch(() => null);
    const j = r ? await r.json().catch(() => ({})) as { alternateLink?: string; error?: { message?: string } } : null;
    if (!r?.ok) fail(`Classroom didn’t accept the draft${j?.error?.message ? `: ${j.error.message.slice(0, 160)}` : ""}.`, 502);
    await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'create', 'classroom_draft', $2, $3)`,
      [userId, gid, JSON.stringify({ title: body.title, via: "teacher assistant" })])).catch(() => null);
    return { message: `Saved as a draft in the ${mine!.level} ${mine!.subject} Classroom. In Classroom it’s on the Classwork tab, marked Draft: only the class’s teachers can see it until it’s assigned.`, href: j?.alternateLink ?? `https://classroom.google.com/c/${Buffer.from(course!).toString("base64").replace(/=+$/, "")}` };
  }
  return fail("Unknown proposal.");
}
