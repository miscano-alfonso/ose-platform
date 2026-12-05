import "server-only";
import { withSchool } from "./db";

// Marking turnaround (6 Nov): handed-in work should be marked and returned in Google Classroom within 7 days of the work's
// due date (work set without a due date: 7 days from when it was handed in). It stops counting when the teacher returns the
// work. Teachers see a countdown on their dashboard, and from 2 days left a dashboard notification and (with the automation
// on) a daily email.
export const TURNAROUND_DAYS = 7;
export const REMIND_DAYS = 2;
/** 27 Nov: work still to mark: not resolved by the teacher, and not from an earlier term (db/111). Alias c = classroom_coursework. */
const LIVE_SQL = `c.resolved_at is null and not coursework_earlier_term(c.title, coalesce(c.due_at, c.created_at))`;

export type MarkItem = { cw: string; title: string; link: string | null; gid: string; cls: string; teacherUserId: string | null; teacher: string | null; teacherEmail: string | null;
  toMark: number; late: number; empty: number; deadline: string; daysLeft: number; names: string[];
  lateList: { n: string; d: number | null }[] };   // 5 Dec: who handed in late, and how many days after the due date   // empty: handed in with nothing attached (27 Nov)   // daysLeft: whole days, negative once past

/** Handed-in work waiting to be returned, one row per piece of work, soonest deadline first. Only this teacher's classes when given. */
type Q = <T = Record<string, unknown>>(s: string, p?: unknown[]) => Promise<T[]>;
export async function markingQueue(teacherUserId: string | null = null, qq?: Q): Promise<MarkItem[]> {
  const run = (q: Q) => q<Omit<MarkItem, "daysLeft">>(`select c.id as cw, c.title, c.link, g.id as gid, l.name || ' ' || coalesce(sj.short_name, sj.name) as cls,
      t.user_id as "teacherUserId", u.name as teacher, u.email::text as "teacherEmail",
      count(*)::int as "toMark", count(*) filter (where s.late)::int as late, count(*) filter (where s.content = 'none')::int as empty, min(coalesce(c.due_at, s.turned_in_at) + make_interval(days => $2))::text as deadline,
      array_agg(st.first_name || ' ' || st.last_name order by s.turned_in_at nulls last) as names,
      coalesce(json_agg(json_build_object('n', st.first_name || ' ' || st.last_name,
        'd', case when c.due_at is not null and s.turned_in_at is not null then greatest(1, ceil(extract(epoch from (s.turned_in_at - c.due_at)) / 86400))::int end)
        order by s.turned_in_at) filter (where s.late), '[]'::json) as "lateList"
    from classroom_submissions s join classroom_coursework c on c.id = s.coursework_id join course_groups g on g.id = c.group_id
      join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id join students st on st.id = s.student_id
      left join teachers t on t.id = g.teacher_id left join users u on u.id = t.user_id
    where s.state = 'turned_in' and s.late_dismissed_at is null and coalesce(c.due_at, s.turned_in_at) is not null and ($1::uuid is null or t.user_id = $1)
      and ${LIVE_SQL}
      and exists (select 1 from enrolments e where e.group_id = g.id and e.student_id = s.student_id and e.status in ('active', 'pending'))
    group by c.id, c.title, c.link, g.id, l.name, coalesce(sj.short_name, sj.name), t.user_id, u.name, u.email
    order by min(coalesce(c.due_at, s.turned_in_at)), c.title`, [teacherUserId, TURNAROUND_DAYS]);
  const rows = await (qq ? run(qq) : withSchool(run)).catch(() => [] as Omit<MarkItem, "daysLeft">[]);
  // whole days in London time, so a deadline tomorrow evening reads "Due tomorrow", not "2 days left"
  const day = (t: number) => Date.parse(new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/London" }) + "T00:00:00Z");
  const today = day(Date.now());
  return rows.map((r) => { const passed = Date.parse(r.deadline) < Date.now(), d = Math.round((day(Date.parse(r.deadline)) - today) / 864e5);
    return { ...r, daysLeft: passed ? Math.min(-1, d) : d }; });
}

/** Whole days until the marking deadline (London dates): "5 days left", "Due tomorrow", "Due today", "3 days overdue". */
export function countdown(daysLeft: number): string {
  if (daysLeft < 0) { const d = -daysLeft; return `${d} day${d === 1 ? "" : "s"} overdue`; }
  return daysLeft === 0 ? "Due today" : daysLeft === 1 ? "Due tomorrow" : `${daysLeft} days left`;
}
export const tone = (daysLeft: number) => daysLeft < 0 ? "bad" : daysLeft <= REMIND_DAYS ? "warn" : "ok";

/** The Marking page (25 Nov): every handed-in piece of work still to be returned, one row per student's hand-in,
 *  for this teacher's classes, with the link to that hand-in in Classroom. The countdown is the piece of work's. */
export type MarkSub = { sid: string; cw: string; title: string; cwLink: string | null; link: string | null; gid: string; cls: string; code: string;
  student: string; late: boolean; turnedIn: string | null; due: string | null };
export async function markingSubmissions(teacherUserId: string): Promise<MarkSub[]> {
  return withSchool((q) => q<MarkSub>(`select s.id as sid, c.id as cw, c.title, c.link as "cwLink", s.link, g.id as gid, l.name || ' ' || coalesce(sj.short_name, sj.name) as cls, g.code,
      st.first_name || ' ' || st.last_name as student, coalesce(s.late, false) as late, s.turned_in_at::text as "turnedIn", c.due_at::text as due
    from classroom_submissions s join classroom_coursework c on c.id = s.coursework_id join course_groups g on g.id = c.group_id
      join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id join students st on st.id = s.student_id
      join teachers t on t.id = g.teacher_id
    where s.state = 'turned_in' and s.late_dismissed_at is null and t.user_id = $1
      and ${LIVE_SQL}
      and exists (select 1 from enrolments e where e.group_id = g.id and e.student_id = s.student_id and e.status in ('active', 'pending'))
    order by s.turned_in_at nulls last, st.last_name`, [teacherUserId])).catch(() => []);
}

/** 26 Nov: everyone booked on the class for each piece of work, with where they are: handed in (to mark), marked
 *  (returned), or not handed in. For the Marking page's "2/6 handed in" and its full list of students. */
export type RosterRow = { cw: string; sid: string | null; studentId: string; student: string; state: "to_mark" | "marked" | "sent_back" | "not_in" | "late_skipped"; late: boolean; daysLate: number | null; turnedIn: string | null; link: string | null; pct: number | null;
  content: "files" | "answer" | "template_only" | "none" | null; photo: string | null };
export async function markingRoster(cwIds: string[]): Promise<RosterRow[]> {
  if (!cwIds.length) return [];
  return withSchool((q) => q<RosterRow>(`select c.id as cw, s.id as sid, st.id as "studentId", st.first_name || ' ' || st.last_name as student,
      case when s.state = 'turned_in' and s.late_dismissed_at is not null then 'late_skipped' when s.state = 'turned_in' then 'to_mark' when s.state = 'returned' and s.points is null and c.max_points is not null then 'sent_back'
        when s.state = 'returned' then 'marked' else 'not_in' end as state,
      coalesce(s.late, false) as late, s.turned_in_at::text as "turnedIn", s.link, s.content, s.photo_check as photo,
      case when s.late and c.due_at is not null and s.turned_in_at is not null then greatest(1, ceil(extract(epoch from (s.turned_in_at - c.due_at)) / 86400))::int end as "daysLate",
      case when s.points is not null and c.max_points > 0 then round(s.points / c.max_points * 100)::int end as pct
    from classroom_coursework c join enrolments e on e.group_id = c.group_id and e.status in ('active', 'pending') and not e.is_taster
      join students st on st.id = e.student_id
      left join classroom_submissions s on s.coursework_id = c.id and s.student_id = st.id
    where c.id = any($1::uuid[])
    order by c.id, case when s.state = 'turned_in' then 0 when s.state = 'returned' and s.points is null and c.max_points is not null then 2 when s.state = 'returned' then 1 else 3 end, st.first_name, st.last_name`, [cwIds])).catch(() => []);
}

/** 26 Nov: for My day: how many on the class have handed each piece in (handed in or returned), out of everyone booked. */
export async function markingCounts(cwIds: string[]): Promise<Map<string, { handed: number; total: number }>> {
  if (!cwIds.length) return new Map();
  const rows = await withSchool((q) => q<{ cw: string; handed: number; total: number }>(`select c.id as cw,
      count(*) filter (where s.state = 'turned_in' or (s.state = 'returned' and (s.points is not null or c.max_points is null)))::int as handed, count(*)::int as total
    from classroom_coursework c join enrolments e on e.group_id = c.group_id and e.status in ('active', 'pending') and not e.is_taster
      left join classroom_submissions s on s.coursework_id = c.id and s.student_id = e.student_id
    where c.id = any($1::uuid[]) group by c.id`, [cwIds])).catch(() => []);
  return new Map(rows.map((r) => [r.cw, { handed: r.handed, total: r.total }]));
}

/** 27 Nov (Alfonso): the Marking page's Archived list: handed-in work still not marked that is from an earlier term, or
 *  that the teacher resolved (chose not to mark). */
export type ArchItem = { cw: string; title: string; cls: string; toMark: number; due: string | null; resolvedAt: string | null; note: string | null; lateSkipped: number; live: boolean };
export async function markingArchive(teacherUserId: string): Promise<ArchItem[]> {
  return withSchool((q) => q<ArchItem>(`select c.id as cw, c.title, l.name || ' ' || coalesce(sj.short_name, sj.name) as cls,
      count(s.id) filter (where s.state = 'turned_in')::int as "toMark", c.due_at::text as due, c.resolved_at::text as "resolvedAt", c.resolved_note as note,
      count(s.id) filter (where s.state = 'turned_in' and s.late_dismissed_at is not null)::int as "lateSkipped", (${LIVE_SQL}) as live
    from classroom_coursework c join course_groups g on g.id = c.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      join teachers t on t.id = g.teacher_id left join classroom_submissions s on s.coursework_id = c.id
    where t.user_id = $1
    group by c.id, l.name, sj.short_name, sj.name
    -- 5 Dec: also work whose late hand-ins the teacher chose not to mark (so they can be put back)
    having (c.resolved_at is not null or coursework_earlier_term(c.title, coalesce(c.due_at, c.created_at))) and (c.resolved_at is not null or count(s.id) filter (where s.state = 'turned_in') > 0)
      or count(s.id) filter (where s.state = 'turned_in' and s.late_dismissed_at is not null) > 0
    order by coalesce(c.resolved_at, c.due_at) desc nulls last limit 200`, [teacherUserId])).catch(() => []);
}
/** Resolve a piece of work (won't be marked), or put it back on the list. Only the class's teacher (or an admin). */
export async function resolveWork(userId: string, cwId: string, on: boolean, note: string | null): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(cwId)) return "That piece of work wasn’t found.";
  const r = await withSchool((q) => q(`update classroom_coursework c set resolved_at = case when $3 then now() end, resolved_by = case when $3 then $2::uuid end,
      resolved_note = case when $3 then nullif($4, '') end
    where c.id = $1 and exists (select 1 from course_groups g join teachers t on t.id = g.teacher_id where g.id = c.group_id and t.user_id = $2
      union all select 1 from users u where u.id = $2 and u.role = 'school_admin') returning c.id`, [cwId, userId, on, (note ?? "").trim().slice(0, 200)]));
  return r.length ? null : "That piece of work isn’t in one of your classes.";
}

/** 27 Nov (Alfonso: "admin needs an overview of all markings, so we can keep tabs"): every teacher's marking in one
 *  place, for the admin home's Marking box and Admin → Marking. Per teacher: hand-ins to mark, pieces overdue or due
 *  within 2 days, late hand-ins, and how much they've marked in the last 30 days (and how much of it on time). */
export type TeacherMarking = { userId: string; name: string; toMark: number; pieces: number; overdue: number; soon: number; late: number; worst: number | null;
  marked30: number; onTime30: number; resolved: number; items: MarkItem[] };
export type ResolvedItem = { cw: string; title: string; cls: string; teacher: string | null; at: string; note: string | null; toMark: number };
export async function markingOverview(): Promise<{ teachers: TeacherMarking[]; queue: MarkItem[]; resolved: ResolvedItem[] }> {
  const [queue, staff, recent] = await Promise.all([
    markingQueue(null),
    withSchool((q) => q<{ userId: string; name: string; marked30: number; onTime30: number; resolved: number }>(`select u.id as "userId", u.name,
        (select count(*)::int from classroom_submissions s join classroom_coursework c on c.id = s.coursework_id join course_groups g on g.id = c.group_id
          where g.teacher_id = t.id and s.state = 'returned' and s.graded_at > now() - interval '30 days') as marked30,
        (select count(*)::int from classroom_submissions s join classroom_coursework c on c.id = s.coursework_id join course_groups g on g.id = c.group_id
          where g.teacher_id = t.id and s.state = 'returned' and s.graded_at > now() - interval '30 days'
            and s.graded_at <= coalesce(c.due_at, s.turned_in_at, s.graded_at) + make_interval(days => $1)) as "onTime30",
        (select count(*)::int from classroom_coursework c join course_groups g on g.id = c.group_id where g.teacher_id = t.id and c.resolved_at > now() - interval '60 days') as resolved
      from teachers t join users u on u.id = t.user_id
      where t.archived_at is null and u.disabled_at is null and exists (select 1 from course_groups g where g.teacher_id = t.id and g.status <> 'closed')
      order by u.name`, [TURNAROUND_DAYS])).catch(() => []),
    withSchool((q) => q<ResolvedItem>(`select c.id as cw, c.title, l.name || ' ' || coalesce(sj.short_name, sj.name) as cls, u.name as teacher, c.resolved_at::text as at, c.resolved_note as note,
        (select count(*)::int from classroom_submissions s where s.coursework_id = c.id and s.state = 'turned_in') as "toMark"
      from classroom_coursework c join course_groups g on g.id = c.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
        left join teachers t on t.id = g.teacher_id left join users u on u.id = t.user_id
      where c.resolved_at > now() - interval '60 days' order by c.resolved_at desc limit 50`)).catch(() => []),
  ]);
  const byUser = new Map<string, MarkItem[]>();
  for (const m of queue) if (m.teacherUserId) byUser.set(m.teacherUserId, [...(byUser.get(m.teacherUserId) ?? []), m]);
  const known = new Set(staff.map((s) => s.userId));
  // a class whose teacher has left (or none set) still shows, under "No teacher"
  const extra = queue.filter((m) => !m.teacherUserId || !known.has(m.teacherUserId));
  const rows = [...staff, ...(extra.length ? [{ userId: "", name: "No teacher set", marked30: 0, onTime30: 0, resolved: 0 }] : [])].map((s) => {
    const items = s.userId ? byUser.get(s.userId) ?? [] : extra;
    // 5 Dec (Alfonso): overdue / due soon count students' hand-ins (the work to mark), not pieces of work
    const overdue = items.filter((m) => m.daysLeft < 0).reduce((a, m) => a + m.toMark, 0);
    return { ...s, items, pieces: items.length, toMark: items.reduce((a, m) => a + m.toMark, 0), overdue, late: items.reduce((a, m) => a + m.late, 0),
      soon: items.filter((m) => m.daysLeft >= 0 && m.daysLeft <= REMIND_DAYS).reduce((a, m) => a + m.toMark, 0), worst: items.length ? Math.min(...items.map((m) => m.daysLeft)) : null };
  });
  // most behind first: overdue pieces (oldest first), then due soon, then most to mark
  rows.sort((a, b) => b.overdue - a.overdue || (a.worst ?? 99) - (b.worst ?? 99) || b.soon - a.soon || b.toMark - a.toMark || a.name.localeCompare(b.name));
  return { teachers: rows, queue, resolved: recent };
}

/** The admin menu's Marking badge: students' hand-ins past their marking deadline, across the school (5 Dec: hand-ins, not pieces). */
export async function overdueMarkingCount(): Promise<number> {
  const r = await withSchool((q) => q<{ n: number }>(`select coalesce(sum(x.k), 0)::int as n from (select c.id, count(*) as k from classroom_submissions s join classroom_coursework c on c.id = s.coursework_id
      where s.state = 'turned_in' and s.late_dismissed_at is null and ${LIVE_SQL} and coalesce(c.due_at, s.turned_in_at) is not null
        and exists (select 1 from enrolments e where e.group_id = c.group_id and e.student_id = s.student_id and e.status in ('active', 'pending'))
      group by c.id having min(coalesce(c.due_at, s.turned_in_at)) + make_interval(days => $1) < now()) x`, [TURNAROUND_DAYS])).catch(() => [{ n: 0 }]);
  return r[0]?.n ?? 0;
}

/** 5 Dec (Alfonso): a late hand-in the teacher (or an admin) won't mark, or put back on the list. `ids`: hand-ins
 *  (classroom_submissions), or every late hand-in of a piece of work with `cw`. Only late, handed-in work; only the class's
 *  teacher or an admin. Returns how many changed. */
export async function setLateNotMarked(userId: string, on: boolean, ref: { ids?: string[]; cw?: string }): Promise<number> {
  const ids = (ref.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/.test(x)), cw = ref.cw && /^[0-9a-f-]{36}$/.test(ref.cw) ? ref.cw : null;
  if (!ids.length && !cw) return 0;
  const r = await withSchool((q) => q(`update classroom_submissions s set late_dismissed_at = case when $3 then now() end, late_dismissed_by = case when $3 then $4::uuid end
    from classroom_coursework c join course_groups g on g.id = c.group_id
    where c.id = s.coursework_id and s.state = 'turned_in' and coalesce(s.late, false)
      and (s.id = any($1::uuid[]) or c.id = $2::uuid) and (s.late_dismissed_at is null) = $3
      and (exists (select 1 from teachers t where t.id = g.teacher_id and t.user_id = $4) or exists (select 1 from users u where u.id = $4 and u.role = 'school_admin'))
    returning s.id`, [ids, cw, on, userId])).catch(() => []);
  return r.length;
}
