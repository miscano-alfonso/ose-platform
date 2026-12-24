import "server-only";
import { wordsOk, MIN_WORDS, MAX_WORDS } from "./report-words";
import { withSchool } from "./db";

// Termly reports: one entry per student per class. Teachers write them; an admin approves and publishes.
const YEAR_SQL = `(select id from academic_years where ends_on >= current_date order by starts_on limit 1)`;
export type Cycle = { id: string; name: string; term: string | null; assess_prev: boolean; assess_this: boolean; term_no: number | null; marks_from: string; marks_to: string; comments_due: string; publish_on: string; status: string; opens_on?: string; submit_opens?: string | null; due_set?: string;
  total: number; todo: number; draft: number; submitted: number; returned: number; approved: number };
export type ClassProgress = { group_id: string; code: string; name: string; teacher: string | null; total: number; done: number; submitted: number; approved: number };
export type ReviewEntry = { id: string; student: string; class: string; teacher: string | null; progress: number | null; avg_pct: string | null; effort: number | null;
  working_grade: number | null; predicted_grade: number | null; comment: string | null; status: string; review_note: string | null };

const counts = `count(e.id)::int as total, count(e.id) filter (where e.status = 'todo')::int as todo, count(e.id) filter (where e.status = 'draft')::int as draft,
  count(e.id) filter (where e.status = 'submitted')::int as submitted, count(e.id) filter (where e.status = 'returned')::int as returned,
  count(e.id) filter (where e.status = 'approved')::int as approved`;

export async function getCycles(): Promise<{ cycles: Cycle[]; terms: { id: string; name: string; starts_on: string; ends_on: string }[] }> {
  return withSchool(async (q) => ({
    cycles: await q<Cycle>(`select c.id, c.name, t.name as term, c.marks_from::text, c.marks_to::text, (${DEADLINE_SQL})::text as comments_due, c.publish_on::text, c.assess_prev, c.assess_this, (select tn.number from terms tn where tn.id = c.term_id) as term_no, c.status::text, ${counts}
      from report_cycles c left join terms t on t.id = c.term_id left join report_entries e on e.cycle_id = c.id
      where c.academic_year_id = ${YEAR_SQL} group by c.id, t.name order by c.publish_on`),
    terms: await q(`select id, name, starts_on::text, ends_on::text from terms where academic_year_id = ${YEAR_SQL} order by number`),
  }));
}

export async function createCycle(actorId: string, d: { name: string; termId: string | null; from: string; to: string; due: string; publish: string; prev?: boolean; cur?: boolean }): Promise<string | null> {
  try {
    await withSchool(async (q) => {
      await q(`insert into report_cycles (school_id, academic_year_id, term_id, name, marks_from, marks_to, comments_due, publish_on, assess_prev, assess_this)
        values (current_school(), ${YEAR_SQL}, $1::uuid, $2, $3::date, $4::date, $5::date, $6::date, $7, $8)`, [d.termId, d.name, d.from, d.to, d.due, d.publish, !!d.prev, d.cur ?? !d.prev]);
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'create', 'report_cycle', $2)`, [actorId, JSON.stringify(d)]);
    });
    return null;
  } catch (e) { return (e as { code?: string }).code === "23505" ? "There’s already a report with that name this year." : "Couldn’t create that report."; }
}

/** One entry for every student in every class (taught classes only); safe to run again for late joiners (and it clears unwritten
 *  reports for children who have left a class). */
export async function createEntries(actorId: string | null, cycleId: string): Promise<{ added: number; removed: number }> {
  return withSchool(async (q) => {
    // 28 Nov: a child who has rejoined a class while the round is open gets back the report that was archived when they left
    const back = await q(`with b as (delete from report_entries_archive a using report_cycles c where a.cycle_id = c.id and c.id = $1 and c.status <> 'published'
        and exists (select 1 from enrolments e where e.student_id = a.student_id and e.group_id = a.group_id and e.status = 'active' and not e.is_taster)
        and not exists (select 1 from report_entries r where r.cycle_id = a.cycle_id and r.student_id = a.student_id and r.group_id = a.group_id) returning a.*)
      insert into report_entries (id, school_id, cycle_id, student_id, group_id, teacher_id, progress_override, effort, working_grade, predicted_grade, comment, status, review_note, submitted_at, approved_at, approved_by, no_assessment)
        select id, school_id, cycle_id, student_id, group_id, teacher_id, progress_override, effort, working_grade, predicted_grade, comment, status, review_note, submitted_at, approved_at, approved_by, no_assessment from b
      on conflict do nothing returning id`, [cycleId]);
    const r = await q(`insert into report_entries (school_id, cycle_id, student_id, group_id, teacher_id)
      select current_school(), c.id, e.student_id, g.id, g.teacher_id from report_cycles c
      join course_groups g on g.academic_year_id = c.academic_year_id join enrolments e on e.group_id = g.id
      left join terms t on t.id = c.term_id left join price_plans pp on pp.id = g.price_plan_id left join levels l on l.id = g.level_id
      where c.id = $1 and e.status = 'active' and not e.is_taster
        -- 26 Nov (Alfonso): no Terms 5–6 report for a GCSE's exam year (it only has 5 terms)
        and not (coalesce(t.number, 0) >= 5 and (pp.term_count < t.number
          or (l.name ilike '%GCSE%' and l.name not ilike 'Pre-%' and pp.year_of_course >= pp.course_years)))
      on conflict (cycle_id, student_id, group_id) do nothing returning id`, [cycleId]);
    // 26 Nov: a child who has left the class since (course cancelled or swapped): their report goes, if nothing has been written yet
    const gone = await q(`delete from report_entries r using report_cycles c where r.cycle_id = c.id and c.id = $1 and c.status <> 'published'
        and r.status = 'todo' and r.comment is null and r.effort is null
        and not exists (select 1 from enrolments e where e.student_id = r.student_id and e.group_id = r.group_id and e.status = 'active' and not e.is_taster) returning r.id`, [cycleId]);
    // 28 Nov (Alfonso): one the teacher had started is archived instead (kept, out of the round), and comes back if they rejoin
    const archived = await q(`with a as (delete from report_entries r using report_cycles c where r.cycle_id = c.id and c.id = $1 and c.status <> 'published'
        and not exists (select 1 from enrolments e where e.student_id = r.student_id and e.group_id = r.group_id and e.status = 'active' and not e.is_taster) returning r.*)
      insert into report_entries_archive (id, school_id, cycle_id, student_id, group_id, teacher_id, progress_override, effort, working_grade, predicted_grade, comment, status, review_note, submitted_at, approved_at, approved_by, no_assessment)
        select id, school_id, cycle_id, student_id, group_id, teacher_id, progress_override, effort, working_grade, predicted_grade, comment, status, review_note, submitted_at, approved_at, approved_by, no_assessment from a returning id`, [cycleId]);
    if (actorId || r.length || gone.length || archived.length || back.length) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'entries', 'report_cycle', $2, $3)`,
      [actorId, cycleId, JSON.stringify({ added: r.length, removed: gone.length, archived: archived.length, restored: back.length, auto: !actorId })]);
    return { added: r.length, removed: gone.length };
  });
}

/** 28 Nov (Alfonso): report rounds keep up with the classes by themselves. For every round that has started and isn't
 *  published: a child who has joined a class since gets a report for their teacher to write, and a child who has left
 *  loses theirs (deleted if nothing was written yet, otherwise archived, and brought back if they rejoin). Runs when the Reports page or a teacher's dashboard opens, and from
 *  the regular job. */
export async function syncReportEntries(): Promise<void> {
  const open = await withSchool((q) => q<{ id: string }>(`select c.id from report_cycles c where c.status <> 'published' and exists (select 1 from report_entries e where e.cycle_id = c.id)`)).catch(() => []);
  for (const c of open) await createEntries(null, c.id).catch((e) => console.error("report entries", e));
}

export async function getCycle(cycleId: string) {
  await syncReportEntries();
  return withSchool(async (q) => {
    const cycle = (await q<Cycle>(`select c.id, c.name, null as term, c.marks_from::text, c.marks_to::text, (${DEADLINE_SQL})::text as comments_due, c.publish_on::text, c.assess_prev, c.assess_this, (select tn.number from terms tn where tn.id = c.term_id) as term_no, c.status::text, (${OPENS_SQL})::text as opens_on, c.submit_opens::text as submit_opens, c.comments_due::text as due_set, ${counts}
      from report_cycles c left join report_entries e on e.cycle_id = c.id where c.id = $1 group by c.id`, [cycleId]))[0];
    if (!cycle) return null;
    const classes = await q<ClassProgress>(`select g.id as group_id, g.code, l.name || ' ' || sj.name as name, u.name as teacher, count(e.id)::int as total,
        count(e.id) filter (where e.status in ('submitted','approved'))::int as done, count(e.id) filter (where e.status = 'submitted')::int as submitted,
        count(e.id) filter (where e.status = 'approved')::int as approved
      from report_entries e join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      left join teachers t on t.id = e.teacher_id left join users u on u.id = t.user_id where e.cycle_id = $1
      group by g.id, l.sort_order, l.name, sj.name, u.name order by l.sort_order, sj.name`, [cycleId]);
    const review = await q<ReviewEntry>(`select e.id, s.first_name || ' ' || s.last_name as student, rl.level || ' ' || rl.subject as class, u.name as teacher,
        rl.progress, rl.avg_pct::text, e.effort, e.working_grade, e.predicted_grade, e.comment, e.status::text, e.review_note
      from report_entries e join report_lines rl on rl.id = e.id join students s on s.id = e.student_id
      left join teachers t on t.id = e.teacher_id left join users u on u.id = t.user_id
      where e.cycle_id = $1 and e.status = 'submitted' order by rl.level, rl.subject, s.first_name`, [cycleId]);
    return { cycle, classes, review };
  });
}

export async function reviewEntry(actorId: string, id: string, approve: boolean, note: string | null): Promise<void> {
  await withSchool(async (q) => {
    if (approve) await q(`update report_entries set status = 'approved', approved_at = now(), approved_by = $2, review_note = null where id = $1 and status = 'submitted'`, [id, actorId]);
    else await q(`update report_entries set status = 'returned', review_note = $2 where id = $1 and status = 'submitted'`, [id, note || "Please have another look."]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, $2, 'report_entry', $3, $4)`,
      [actorId, approve ? "approve" : "return", id, JSON.stringify({ note })]);
  });
}

export async function approveAllSubmitted(actorId: string, cycleId: string): Promise<number> {
  return withSchool(async (q) => {
    const r = await q(`update report_entries set status = 'approved', approved_at = now(), approved_by = $2, review_note = null where cycle_id = $1 and status = 'submitted' returning id`, [cycleId, actorId]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'approve_all', 'report_cycle', $2, $3)`, [actorId, cycleId, JSON.stringify({ n: r.length })]);
    return r.length;
  });
}

export async function publishCycle(actorId: string, cycleId: string): Promise<string | null> {
  return withSchool(async (q) => {
    const left = (await q<{ n: number }>(`select count(*)::int as n from report_entries where cycle_id = $1 and status <> 'approved'`, [cycleId]))[0].n;
    if (left) return `${left} report${left === 1 ? " isn’t" : "s aren’t"} approved yet.`;
    await q(`update report_cycles set status = 'published', published_at = now() where id = $1`, [cycleId]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'publish', 'report_cycle', $2)`, [actorId, cycleId]);
    return null;
  });
}

// ---------- writing (teachers, or an admin for any class) ----------
export type WriteRow = { id: string; student: string; avg_pct: string | null; marked: number | null; auto_progress: number | null; progress_override: number | null;
  effort: number | null; working_grade: number | null; predicted_grade: number | null; comment: string | null; status: string; review_note: string | null;
  assess: string; assess_pct: number | null; assess_title: string | null; no_assessment: string | null; assess_parts: { label: string; state: string; pct: number | null; title: string | null; link: string | null }[];
  marks?: { pct: number; at: string; term: boolean; assess: boolean }[] };

/** 26 Nov (Alfonso, changed later that day): teachers can write and save drafts any time, but can only submit reports to the
 *  office in the term's last week: from its Monday (Term 2 ends Fri 11 Dec → submitting opens Mon 7 Dec). Uses report_cycles c. */
export const OPENS_SQL = `coalesce(c.submit_opens, date_trunc('week', coalesce((select t.ends_on from terms t where t.id = c.term_id), c.marks_to))::date)`;   // 27 Nov: or the date the office set
/** 27 Nov (Alfonso: "why would comments be due with a submit date days after?"): teachers can only submit in the last week,
 *  so the deadline teachers see is never before that week: the round's date if it falls in or after it, otherwise that
 *  week's Friday. */
export const DEADLINE_SQL = `greatest(c.comments_due, (${OPENS_SQL}) + case when c.submit_opens is null then 4 else 0 end)`;
export async function getWriteSheet(cycleId: string, groupId: string) {
  return withSchool(async (q) => {
    const head = (await q<{ cycle: string; status: string; comments_due: string; opens_on: string; code: string; name: string; gcse: boolean; teacher_user: string | null }>(`
      select c.name as cycle, c.status::text, (${DEADLINE_SQL})::text as comments_due, (${OPENS_SQL})::text as opens_on, g.code, l.name || ' ' || sj.name as name,
        (l.name ilike '%GCSE%' and l.name not ilike 'Pre-%' and pp.year_of_course >= pp.course_years) as gcse, t.user_id as teacher_user
      from report_cycles c, course_groups g join price_plans pp on pp.id = g.price_plan_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id left join teachers t on t.id = g.teacher_id
      where c.id = $1 and g.id = $2`, [cycleId, groupId]))[0];
    if (!head) return null;
    const rows = await q<WriteRow>(`select e.id, s.first_name || ' ' || s.last_name as student, rl.avg_pct::text, rl.marked,
        progress_score(e.school_id, rl.avg_pct) as auto_progress, e.progress_override, e.effort, e.working_grade, e.predicted_grade, e.comment, e.status::text, e.review_note,
        a.state as assess, a.pct::float as assess_pct, a.title as assess_title, e.no_assessment,
        coalesce((select json_agg(json_build_object('label', p.label, 'state', p.state, 'pct', p.pct::float, 'title', p.title, 'link', p.link) order by p.term_no) from report_assessment_parts(e.id) p), '[]') as assess_parts,
        -- every marked piece in this class this school year up to the report window's end, for suggested grades
        coalesce((select json_agg(json_build_object('pct', round(cs.points / cw.max_points * 100, 1), 'at', coalesce(cw.due_at, cs.graded_at)::date::text,
            'term', cs.graded_at::date between c.marks_from and c.marks_to and not outside_round(cw.title, (select t.number from terms t where t.id = c.term_id)), 'assess', exists (select 1 from report_assessment_parts(e.id) p where p.title = cw.title)) order by coalesce(cw.due_at, cs.graded_at))
          from classroom_submissions cs join classroom_coursework cw on cw.id = cs.coursework_id
          where cw.group_id = e.group_id and cs.student_id = e.student_id and cs.state = 'returned' and cs.points is not null and cw.max_points is not null
            and cs.graded_at::date <= c.marks_to and cs.graded_at::date >= c.marks_to - 330
            and not exists (select 1 from quizzes z where z.coursework_id = cw.coursework_id)), '[]')::jsonb
        -- 30 Nov: and the class's online quizzes (counted once even when the mark also went to Classroom)
        || coalesce((select json_agg(json_build_object('pct', round(a.score / a.max_score * 100, 1), 'at', a.submitted_at::date::text,
            'term', a.submitted_at::date between c.marks_from and c.marks_to, 'assess', false) order by a.submitted_at)
          from quiz_attempts a join quizzes z on z.id = a.quiz_id where z.group_id = e.group_id and a.student_id = e.student_id and a.max_score > 0
            and a.submitted_at::date <= c.marks_to and a.submitted_at::date >= c.marks_to - 330), '[]')::jsonb as marks
      from report_entries e join report_cycles c on c.id = e.cycle_id join report_lines rl on rl.id = e.id join students s on s.id = e.student_id cross join lateral report_assessment(e.id) a
      where e.cycle_id = $1 and e.group_id = $2 order by s.first_name, s.last_name`, [cycleId, groupId]);
    return { head, rows };
  });
}

export type WriteInput = { id: string; progress: number | null; effort: number | null; working: number | null; predicted: number | null; comment: string; noAssessment?: string };
export async function saveWriteSheet(actor: { id: string; role: string }, cycleId: string, groupId: string, rows: WriteInput[], submit: boolean): Promise<string | null> {
  return withSchool(async (q) => {
    const ok = (await q<{ ok: boolean }>(`select ($3 = 'school_admin' or exists (select 1 from course_groups g join teachers t on t.id = g.teacher_id where g.id = $1 and t.user_id = $2))
      and exists (select 1 from report_cycles c where c.id = $4 and c.status <> 'published') as ok`, [groupId, actor.id, actor.role, cycleId]))[0]?.ok;
    if (!ok) return "You can’t edit these reports.";
    // 26 Nov: teachers submit only in the report term's last week (saving drafts works any time; the office can submit any time)
    let held = "";
    if (actor.role !== "school_admin" && submit) {
      const [o] = await q<{ open: boolean; opens: string }>(`select current_date >= (${OPENS_SQL}) as open, (${OPENS_SQL})::text as opens from report_cycles c where c.id = $1`, [cycleId]);
      if (o && !o.open) { submit = false; held = `Saved as drafts. Submitting to the office opens on ${new Date(o.opens + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, the last week of term.`; }
    }
    const problems: string[] = []; let waiting = 0;
    for (const r of rows) {
      // the round's assessment must be marked in Classroom first, unless Classroom isn't connected or the teacher says why there isn't one
      const [a] = await q<{ state: string }>(`select state from report_assessment($1)`, [r.id]);
      const assessOk = !a || a.state === "marked" || a.state === "unknown" || (r.noAssessment ?? "").trim().length >= 3;
      if (submit && !assessOk) waiting++;
      const ready = r.effort != null && wordsOk(r.comment) && assessOk;
      const status = submit && ready ? "submitted" : (r.effort != null || r.comment.trim()) ? "draft" : "todo";
      if (submit && !ready && (r.effort != null || r.comment.trim())) problems.push("x");
      await q(`update report_entries set progress_override = $2::smallint, effort = $3::smallint, working_grade = $4::smallint, predicted_grade = $5::smallint, comment = nullif($6, ''),
          status = case when status = 'approved' then status else $7::text::report_entry_status end, submitted_at = case when $7 = 'submitted' then now() else submitted_at end
        where id = $1 and cycle_id = $8 and group_id = $9 and status <> 'approved'`,
        [r.id, r.progress, r.effort, r.working, r.predicted, r.comment.trim().slice(0, 2000), status, cycleId, groupId]);
      if (r.noAssessment !== undefined) await q(`update report_entries set no_assessment = nullif($2, '') where id = $1 and cycle_id = $3`, [r.id, r.noAssessment.trim().slice(0, 200), cycleId]);
    }
    if (held) return held;
    if (!problems.length) return null;
    return `${problems.length} report${problems.length === 1 ? " was" : "s were"} saved as a draft: each needs an Effort score, a comment of ${MIN_WORDS}–${MAX_WORDS} words${waiting ? `, and the assessment marked in Classroom (or a reason there isn’t one: ${waiting} waiting)` : ""}.`;
  });
}

export async function teacherReportClasses(userId: string) {
  return withSchool((q) => q<{ cycle_id: string; cycle: string; comments_due: string; opens_on: string; group_id: string; name: string; code: string; total: number; done: number }>(`
    select c.id as cycle_id, c.name as cycle, (${DEADLINE_SQL})::text as comments_due, (${OPENS_SQL})::text as opens_on, g.id as group_id, l.name || ' ' || sj.name as name, g.code,
      count(e.id)::int as total, count(e.id) filter (where e.status in ('submitted','approved'))::int as done
    from report_entries e join report_cycles c on c.id = e.cycle_id join course_groups g on g.id = e.group_id join teachers t on t.id = g.teacher_id
    join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
    where t.user_id = $1 and c.status <> 'published' group by c.id, g.id, l.sort_order, l.name, sj.name order by c.comments_due, l.sort_order, sj.name`, [userId]));
}

// ---------- the prototype's Reports view: grading key, previews, by teacher, past reports, reminders ----------
export type Band = { score: number; label: string; min_pct: number };
export async function gradeBands(): Promise<Band[]> {
  return withSchool((q) => q<Band>(`select score, label, min_pct::float as min_pct from grade_bands order by score desc`));
}
export async function saveBand(actorId: string, score: number, min: number): Promise<string | null> {
  if (!(score >= 2 && score <= 5) || !(min >= 1 && min <= 99)) return "Enter a percentage between 1 and 99.";
  return withSchool(async (q) => {
    const bands = await q<Band>(`select score, label, min_pct::float as min_pct from grade_bands order by score`);
    const lower = bands.find((b) => b.score === score - 1), higher = bands.find((b) => b.score === score + 1);
    if ((lower && min <= lower.min_pct) || (higher && min >= higher.min_pct)) return "Each band must start above the one below it and below the one above it.";
    await q(`update grade_bands set min_pct = $2 where score = $1`, [score, min]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'band', 'grade_bands', null, $2)`, [actorId, JSON.stringify({ score, min })]);
    return null;
  });
}
export async function cycleStudents(cycleId: string) {
  return withSchool((q) => q<{ id: string; name: string; level: string; subjects: number; approved: number }>(`select s.id, s.first_name || ' ' || s.last_name as name,
      string_agg(distinct rl.level, ', ') as level, count(*)::int as subjects, count(*) filter (where rl.status = 'approved')::int as approved
    from report_lines rl join students s on s.id = rl.student_id where rl.cycle_id = $1 group by s.id order by s.first_name, s.last_name`, [cycleId]));
}
export type TeacherTally = { tid: string; teacher: string; classes: number; total: number; done: number; approved: number; submitted: number; draft: number; todo: number; returned: number; left: number };
/** Each teacher's reports in a round: done (submitted or approved) and left to do (not started, in draft or sent back).
 *  24 Dec (Alfonso): shown on Reports › By teacher. */
export async function byTeacher(cycleId: string) {
  return withSchool((q) => q<TeacherTally>(`select coalesce(t.id::text, 'none') as tid, coalesce(u.name, 'No teacher') as teacher, count(distinct e.group_id)::int as classes, count(*)::int as total,
      count(*) filter (where e.status in ('submitted','approved'))::int as done,
      count(*) filter (where e.status = 'approved')::int as approved, count(*) filter (where e.status = 'submitted')::int as submitted,
      count(*) filter (where e.status = 'draft')::int as draft, count(*) filter (where e.status = 'todo')::int as todo,
      count(*) filter (where e.status = 'returned')::int as returned, count(*) filter (where e.status in ('todo','draft','returned'))::int as left
    from report_entries e left join teachers t on t.id = e.teacher_id left join users u on u.id = t.user_id where e.cycle_id = $1
    group by t.id, u.name order by count(*) filter (where e.status in ('todo','draft','returned')) desc, u.name`, [cycleId]));
}
export type TeacherEntry = { student: string; class: string; code: string; group_id: string; status: string };
/** One teacher's reports in a round, student by student (Reports › By teacher › the side panel, 24 Dec). tid "none" = no teacher. */
export async function teacherEntries(cycleId: string, tid: string) {
  if (tid !== "none" && !/^[0-9a-f-]{36}$/.test(tid)) return [];
  return withSchool((q) => q<TeacherEntry>(`select s.first_name || ' ' || s.last_name as student, l.name || ' ' || coalesce(sj.short_name, sj.name) as class, g.code, g.id as group_id, e.status::text as status
    from report_entries e join students s on s.id = e.student_id join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
    where e.cycle_id = $1 and (case when $2 = 'none' then e.teacher_id is null else e.teacher_id::text = $2 end)
    order by case e.status::text when 'returned' then 0 when 'todo' then 1 when 'draft' then 2 when 'submitted' then 3 else 4 end, g.code, s.first_name, s.last_name`, [cycleId, tid]));
}
export type ReportLine = { subject: string; level: string; teacher: string | null; progress: number | null; effort: number | null; working_grade: number | null; predicted_grade: number | null; comment: string | null; status: string };
export async function studentReport(cycleId: string, studentId: string) {
  return withSchool(async (q) => {
    const head = (await q<{ cycle: string; publish_on: string; student: string; school: string }>(`select c.name as cycle, c.publish_on::text, s.first_name || ' ' || s.last_name as student, sc.name as school
      from report_cycles c, students s, schools sc where c.id = $1 and s.id = $2 and sc.id = current_school()`, [cycleId, studentId]))[0];
    if (!head) return null;
    const lines = await q<ReportLine>(`select rl.subject, rl.level, u.name as teacher, rl.progress, rl.effort, rl.working_grade, rl.predicted_grade, rl.comment, rl.status::text
      from report_lines rl join report_entries e on e.id = rl.id left join teachers t on t.id = e.teacher_id left join users u on u.id = t.user_id
      where rl.cycle_id = $1 and rl.student_id = $2 order by rl.subject`, [cycleId, studentId]);
    const bands = await q<{ score: number; label: string }>(`select score, label from grade_bands order by score desc`);
    return { ...head, lines, bands };
  });
}
/** Email each teacher who still has comments to write in this report round. */
export async function remindTeachers(actorId: string, cycleId: string): Promise<{ sent: number; error?: string }> {
  const { sendHtml } = await import("./email");
  const rows = await withSchool((q) => q<{ name: string; email: string; left: number; due: string; cycle: string }>(`select u.name, u.email::text, count(*)::int as left,
      (${DEADLINE_SQL})::text as due, c.name as cycle from report_entries e join report_cycles c on c.id = e.cycle_id join teachers t on t.id = e.teacher_id join users u on u.id = t.user_id
    where e.cycle_id = $1 and e.status in ('todo','draft','returned') group by u.name, u.email, c.comments_due, c.term_id, c.marks_to, c.name`, [cycleId]));
  let sent = 0, error: string | undefined;
  for (const r of rows) {
    const due = new Date(r.due + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const res = await sendHtml(`${r.cycle}: ${r.left} comment${r.left === 1 ? "" : "s"} to write by ${due}`, `<p>Hello ${r.name.split(" ")[0]},</p><p>You have ${r.left} report comment${r.left === 1 ? "" : "s"} still to write for the ${r.cycle}. They’re due by ${due}.</p><p>Sign in and open <b>Reports to write</b> to finish them.</p>`, [r.email], "report-reminder");
    if (res.ok) sent++; else error = res.error;
  }
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'remind', 'report_cycle', $2, $3)`, [actorId, cycleId, JSON.stringify({ sent })]));
  return { sent, error };
}

/** 27 Nov (Alfonso): which term's assessment a round uses: the previous term's, this term's, or both (at least one). */
/** 27 Nov (Alfonso): change a round's dates: marks from / to, when teachers can start submitting (blank = the last week of
 *  term), the date they submit by, and when reports go to parents. */
export async function setCycleDates(actorId: string, cycleId: string, d: { from: string; to: string; opens: string; due: string; publish: string }): Promise<string | null> {
  const ok = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x);
  if (![d.from, d.to, d.due, d.publish].every(ok) || (d.opens && !ok(d.opens))) return "Choose every date.";
  if (d.from > d.to) return "Marks from must be before marks to.";
  if (d.opens && d.opens > d.due) return "Submitting can’t open after the submit-by date.";
  if (d.due > d.publish) return "Reports can’t go to parents before teachers have submitted them.";
  const r = await withSchool(async (q) => {
    const u = await q(`update report_cycles set marks_from = $2, marks_to = $3, submit_opens = nullif($4, '')::date, comments_due = $5, publish_on = $6
      where id = $1 and status <> 'published' returning id`, [cycleId, d.from, d.to, d.opens, d.due, d.publish]);
    if (u.length) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'update', 'report_cycle', $2, $3)`, [actorId, cycleId, JSON.stringify(d)]);
    return u.length;
  });
  return r ? null : "That report round can’t be changed now.";
}
export async function setAssessTerms(actorId: string, cycleId: string, prev: boolean, cur: boolean): Promise<string | null> {
  if (!prev && !cur) return "Choose at least one assessment.";
  const r = await withSchool(async (q) => {
    const u = await q(`update report_cycles set assess_prev = $2, assess_this = $3 where id = $1 and status <> 'published' returning id`, [cycleId, prev, cur]);
    if (u.length) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'update', 'report_cycle', $2, $3)`, [actorId, cycleId, JSON.stringify({ assess_prev: prev, assess_this: cur })]);
    return u.length;
  });
  return r ? null : "That report round can’t be changed now.";
}

/** 28 Nov: Reports → Approved: every approved report in a round (what parents will see), by class. */
export async function approvedEntries(cycleId: string): Promise<(ReviewEntry & { student_id: string; approved_at: string | null })[]> {
  return withSchool((q) => q(`select e.id, e.student_id, s.first_name || ' ' || s.last_name as student, rl.level || ' ' || rl.subject as class, u.name as teacher,
      rl.progress, rl.avg_pct::text, e.effort, e.working_grade, e.predicted_grade, e.comment, e.status::text, e.review_note, e.approved_at::text
    from report_entries e join report_lines rl on rl.id = e.id join students s on s.id = e.student_id
    left join teachers t on t.id = e.teacher_id left join users u on u.id = t.user_id
    where e.cycle_id = $1 and e.status = 'approved' order by rl.level, rl.subject, s.first_name`, [cycleId]));
}
