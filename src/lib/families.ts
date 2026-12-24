import "server-only";
import { withSchool } from "./db";

// Admin → Families, as in the prototype: a searchable list with a payment state and next payment per family,
// a family page (the prototype's drawer) with each child's courses and termly payments, cancelling with notice,
// swapping a course, and the parent-to-parent contact log.
const YEAR_SQL = `(select id from academic_years where ends_on >= current_date order by starts_on limit 1)`;

export type FamState = "failed" | "overdue" | "unscheduled" | "check" | "paid" | "none";
export type FamilyListRow = { id: string; name: string; email: string; children: { first: string; level: string; send: string | null; needs: string[] | null; details: string | null }[]; courses: number;
  state: FamState; next_on: string | null; next_due: number; checks: number; last_name: string;
  /** the family's most recent course booking (and their first, to see how long they've been with the school) */
  latest_on: string | null; latest_course: string | null; latest_child: string | null; first_on: string | null };

export async function familyList(): Promise<FamilyListRow[]> {
  return withSchool((q) => q<FamilyListRow>(`
    with i as (select s.parent_id, i.* from instalments i join enrolments e on e.id = i.enrolment_id join students s on s.id = e.student_id
               join terms t on t.id = i.term_id where t.academic_year_id = ${YEAR_SQL}),
         nxt as (select parent_id, min(due_on) as d from i where status = 'scheduled' and due_on >= current_date group by parent_id)
    select p.id, p.first_name || ' ' || p.last_name as name, p.last_name, p.email::text,
      lb.on_ as latest_on, lb.course as latest_course, lb.child as latest_child,
      (select min(e.enrolled_at)::date::text from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and not e.is_taster) as first_on,
      coalesce((select json_agg(json_build_object('first', s.first_name, 'level',
          coalesce((select string_agg(distinct l.name, ', ') from enrolments e join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id
            where e.student_id = s.id and e.status = 'active' and not e.is_taster), ''),
          'send', (select ss.has_send from student_support ss where ss.student_id = s.id),
          'needs', (select ss.needs from student_support ss where ss.student_id = s.id),
          'details', (select ss.details from student_support ss where ss.student_id = s.id)) order by s.first_name) from students s where s.parent_id = p.id), '[]') as children,
      (select count(*)::int from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.status = 'active' and not e.is_taster) as courses,
      case when exists (select 1 from i where i.parent_id = p.id and i.status = 'failed') then 'failed'
           when exists (select 1 from i where i.parent_id = p.id and i.status = 'scheduled' and i.due_on < current_date) then 'overdue'
           when exists (select 1 from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.status = 'active' and not e.is_taster
                        and not exists (select 1 from instalments x where x.enrolment_id = e.id)) then 'unscheduled'
           when exists (select 1 from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.needs_check) then 'check'
           when exists (select 1 from i where i.parent_id = p.id) then 'paid' else 'none' end as state,
      nxt.d::text as next_on, coalesce((select sum(amount_pence) from i where i.parent_id = p.id and i.status = 'scheduled' and i.due_on = nxt.d), 0)::int as next_due,
      (select count(*)::int from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.needs_check) as checks
    from parents p left join nxt on nxt.parent_id = p.id
    left join lateral (select e.enrolled_at::date::text as on_, l.name || ' ' || coalesce(sj.short_name, sj.name) as course, s.first_name as child
      from enrolments e join students s on s.id = e.student_id join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      where s.parent_id = p.id and not e.is_taster order by e.enrolled_at desc limit 1) lb on true
    order by p.last_name, p.first_name`));
}

export type Cell = { id: string; status: string; amount: number; refunded: number; due_on: string; paid_on?: string | null } | null;
export type Course = { id: string; group_id: string; subject: string; level: string; code: string; colour: string; status: string; needs_check: boolean; note: string | null;
  enrolled_on: string; notice_terms: number | null; notice_given_on: string | null; end_reason: string | null; list: number; discount: number; net: number; agreed?: number | null; cpl: number | null; year_of?: number | null; years_of?: number | null; later_list?: number; cells: Cell[] };
export type Child = { id: string; first: string; last: string; email: string | null; dob: string | null; year_group: number | null; level: string;
  send: string | null; send_details: string | null; adjustments: string | null; share: boolean | null; att: number | null; files?: { id: string; name: string }[]; needs?: string[] | null; ehcp?: boolean | null; courses: Course[] };
export type FamilyDetail = {
  id: string; first: string; last: string; email: string; phone: string | null; heard: string | null; address: string | null; marketing: boolean; contact: boolean;
  since: string; note: string | null; guardian: { name: string; email: string; relationship: string; invoices: boolean; reports: boolean; marketing: string } | null;
  invoiceTo: string[]; paid: number; toPay: number; failed: number; terms: { id: string; number: number; name: string }[]; yearLabel?: string | null; children: Child[];
  agreed: { version: string; at: string } | null;
};

export async function familyDetail(id: string): Promise<FamilyDetail | null> {
  return withSchool(async (q) => {
    const p = (await q<{ id: string; first: string; last: string; email: string; phone: string | null; heard: string | null; address: string | null; marketing: boolean;
      contact: boolean; since: string; note: string | null }>(`select id, first_name as first, last_name as last, email::text, phone, heard_about as heard, address,
        marketing_opt_in as marketing, accepts_contact_requests as contact, created_at::date::text as since, admin_note as note from parents where id = $1`, [id]))[0];
    if (!p) return null;
    const g = (await q<{ name: string; email: string; relationship: string; invoices: boolean; reports: boolean; marketing: string }>(`select first_name || ' ' || last_name as name,
        email::text, relationship, receives_invoices as invoices, receives_reports as reports,
        case when marketing_confirmed_at is not null then 'yes' when marketing_requested then 'awaiting confirmation' else 'no' end as marketing
      from guardians where parent_id = $1`, [id]))[0] ?? null;
    const invoiceTo = (await q<{ s: string }>(`select name || ' (' || email || ')' as s from invoice_recipients($1)`, [id])).map((r) => r.s);
    const terms = await q<{ id: string; number: number; name: string }>(`select id, number, name from terms where academic_year_id = ${YEAR_SQL} order by number`);
    const yearLabel = (await q<{ label: string }>(`select label from academic_years where id = ${YEAR_SQL}`))[0]?.label ?? null;   // 27 Nov: "2026/27" over the terms
    const [tot] = await q<{ paid: number; topay: number; failed: number }>(`select
        coalesce(sum(i.amount_pence - i.refunded_pence) filter (where i.status in ('paid','part_refunded')), 0)::int as paid,
        coalesce(sum(i.amount_pence) filter (where i.status in ('scheduled','processing')), 0)::int as topay,
        coalesce(sum(i.amount_pence) filter (where i.status = 'failed'), 0)::int as failed
      from instalments i join enrolments e on e.id = i.enrolment_id join students s on s.id = e.student_id join terms t on t.id = i.term_id
      where s.parent_id = $1 and t.academic_year_id = ${YEAR_SQL}`, [id]);
    const kids = await q<Omit<Child, "courses">>(`select s.id, s.first_name as first, s.last_name as last, s.email::text, s.date_of_birth::text as dob, s.year_group,
        coalesce((select string_agg(distinct l.name, ', ') from enrolments e join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id
          where e.student_id = s.id and e.status = 'active' and not e.is_taster), '') as level,
        ss.has_send as send, ss.details as send_details, ss.adjustments, ss.share_with_teachers as share, ss.needs, ss.has_ehcp as ehcp,
        (select a.attendance_pct from student_term_attendance a where a.student_id = s.id and a.term_id = (select id from terms where current_date between starts_on and ends_on limit 1)) as att
      , coalesce((select json_agg(json_build_object('id', f.id, 'name', f.name) order by f.created_at) from student_files f where f.student_id = s.id), '[]') as files
      from students s left join student_support ss on ss.student_id = s.id where s.parent_id = $1 order by s.first_name`, [id]);
    const courses = await q<Omit<Course, "cells"> & { student_id: string; cells: Record<string, NonNullable<Cell>> }>(`select e.id, e.student_id, g.id as group_id, coalesce(sj.short_name, sj.name) as subject, l.name as level, g.code,
        coalesce(sj.colour, '#8494c2') as colour, e.status::text, e.needs_check, e.admin_note as note, e.enrolled_at::date::text as enrolled_on,
        coalesce(e.notice_terms, l.notice_terms) as notice_terms, e.notice_given_on::text, e.end_reason, e.list_price_pence as list, e.discount_pence as discount, e.course_total_pence as agreed,
        (select pp.cost_per_lesson_pence from price_plans pp where pp.id = g.price_plan_id) as cpl,
        (select pp.year_of_course from price_plans pp where pp.id = g.price_plan_id) as year_of, (select pp.course_years from price_plans pp where pp.id = g.price_plan_id) as years_of,
        -- 27 Nov (Alfonso): a 2-year course's later year(s), at their own plan's price with this year's discount, for the whole-course total
        (select coalesce(sum(p2.total_pence), 0)::int from price_plans pp join price_plans p2 on p2.academic_year_id = pp.academic_year_id and p2.level_id = pp.level_id
           and p2.course_years = pp.course_years and p2.year_of_course > pp.year_of_course where pp.id = g.price_plan_id) as later_list,
        coalesce((select sum(i.amount_pence) from instalments i where i.enrolment_id = e.id and i.status not in ('cancelled','waived')), 0)::int as net,
        coalesce((select json_object_agg(i.term_id, json_build_object('id', i.id, 'status', i.status, 'amount', i.amount_pence, 'refunded', i.refunded_pence, 'due_on', i.due_on, 'paid_on', (i.paid_at at time zone 'Europe/London')::date))
          from instalments i where i.enrolment_id = e.id), '{}') as cells
      from enrolments e join students s on s.id = e.student_id join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      where s.parent_id = $1 and not e.is_taster and g.academic_year_id = ${YEAR_SQL}
      order by e.status <> 'active', l.sort_order, sj.name`, [id]);
    const children: Child[] = kids.map((k) => ({ ...k, courses: courses.filter((c) => c.student_id === k.id).map(({ student_id: _s, cells, ...c }) => ({ ...c, cells: terms.map((t) => cells[t.id] ?? null) })) }));
    const agreed = (await q<{ version: string; at: string }>(`select d.version, a.accepted_at::text as at from terms_acceptances a join terms_documents d on d.id = a.terms_id
      where a.parent_id = $1 order by a.accepted_at limit 1`, [id]))[0] ?? null;
    return { ...p, guardian: g, invoiceTo, paid: tot.paid, toPay: tot.topay, failed: tot.failed, terms, yearLabel, children, agreed };
  });
}

/** What cancelling would do, before the admin confirms: the notice runs for the next N full terms. */
export async function cancelPreview(enrolmentId: string) {
  return withSchool(async (q) => {
    const e = (await q<{ n: number; first_lesson: string | null; joined: boolean; status: string; notice_given_on: string | null }>(`select coalesce(e.notice_terms, l.notice_terms)::int as n,
        (select min(lesson_date)::text from lesson_events ev where ev.group_id = e.group_id) as first_lesson,
        exists (select 1 from classroom_memberships m where m.group_id = e.group_id and m.student_id = e.student_id and m.state = 'joined') as joined, e.status::text, e.notice_given_on::text
      from enrolments e join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id where e.id = $1`, [enrolmentId]))[0];
    if (!e) return null;
    const today = new Date().toISOString().slice(0, 10);
    const cooling = !!e.first_lesson && today <= new Date(Date.parse(e.first_lesson) + 14 * 864e5).toISOString().slice(0, 10) && !e.joined;
    const rows = await q<{ name: string; starts_on: string; status: string; amount: number }>(`select t.name, t.starts_on::text, i.status::text, i.amount_pence as amount
      from instalments i join terms t on t.id = i.term_id where i.enrolment_id = $1 order by t.starts_on`, [enrolmentId]);
    const future = rows.filter((r) => r.starts_on > today);
    const last = future[Math.max(0, e.n - 1)] ?? future[future.length - 1] ?? null;
    return { notice: e.n, cooling, lastTerm: cooling ? null : last?.name ?? null,
      stillDue: cooling ? 0 : rows.filter((r) => r.status === "scheduled" && (!last || r.starts_on <= last.starts_on)).reduce((a, r) => a + r.amount, 0),
      notCharged: cooling ? rows.filter((r) => r.status === "scheduled").reduce((a, r) => a + r.amount, 0) : rows.filter((r) => r.status === "scheduled" && last && r.starts_on > last.starts_on).reduce((a, r) => a + r.amount, 0),
      refund: cooling ? rows.filter((r) => r.status === "paid").reduce((a, r) => a + r.amount, 0) : 0, status: e.status, given: e.notice_given_on };
  });
}

/** Cancel with notice (the database works out the terms), or waive the notice: nothing more is charged. */
export async function cancelCourse(actorId: string, enrolmentId: string, waive: boolean, reason: string | null): Promise<string | null> {
  try {
    return await withSchool(async (q) => {
      await q(`select * from cancel_enrolment($1, current_date, $2)`, [enrolmentId, reason || (waive ? "Cancelled by the office, notice waived" : null)]);
      if (waive) {
        await q(`update instalments set status = 'cancelled' where enrolment_id = $1 and status = 'scheduled'`, [enrolmentId]);
        await q(`update enrolments set status = 'cancelled', ended_at = now(), last_billed_term_id = null where id = $1`, [enrolmentId]);
      }
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'cancel', 'enrolment', $2, $3)`,
        [actorId, enrolmentId, JSON.stringify({ waive, reason })]);
      return null;
    });
  } catch (e) { const m = (e as Error).message; return m.includes("already") ? "Notice was already given for this course." : m.includes("only an active") ? "Only an active course can be cancelled." : "Couldn’t cancel the course."; }
}

/** 26 Nov (Alfonso): the office adds a course a child is booked on but that's missing here (e.g. Heidi Brandish: signed up to
 *  KS3 English Language and Literature, only Literature came over from TechSaga). The place gets its termly payments like any
 *  other; "already paid in full" marks them all paid (paid outside the platform). Nothing is emailed or charged. */
export async function addCourseOptions(studentId: string) {
  return withSchool((q) => q<{ id: string; name: string; places: number | null }>(`select g.id, l.name || ' ' || coalesce(sj.short_name, sj.name) || ' (' || g.code || ')' as name,
      (select a.places_left from course_group_availability a where a.group_id = g.id)::int as places
    from course_groups g join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id join academic_years y on y.id = g.academic_year_id
    where y.ends_on >= current_date and g.status <> 'closed'
      and not exists (select 1 from enrolments x where x.student_id = $1 and x.group_id = g.id and x.status in ('pending','active'))
    order by l.sort_order, sj.name, g.code`, [studentId]).catch(() => []));
}
export async function addCourse(actorId: string, studentId: string, groupId: string, joined: string | null, paidInFull: boolean, note: string | null, paidTerms?: string, fromTerm = 1): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(studentId) || !/^[0-9a-f-]{36}$/.test(groupId)) return "Choose the class.";
  try {
    const id = await withSchool(async (q) => {
      if ((await q(`select 1 from enrolments where student_id = $1 and group_id = $2 and status in ('pending','active')`, [studentId, groupId])).length) throw new Error("already");
      // a class whose capacity is worked out automatically grows by one rather than refusing a child who is already in it
      if ((await q<{ full: boolean }>(`select group_is_full($1) as full`, [groupId]))[0]?.full) await q(`update course_groups set capacity = coalesce(capacity, 0) + 1 where id = $1 and capacity_mode = 'auto'`, [groupId]);
      // 24 Dec: or only some terms already paid (e.g. paid outside the platform): "111000" = terms 1 to 3
      const some = !paidInFull && paidTerms && /^[01]{6}$/.test(paidTerms) && paidTerms.includes("1") ? paidTerms : null;
      const memo = [note, "Added by the office", paidInFull ? "TechSaga terms paid: 111111" : some ? `TechSaga terms paid: ${some}` : null].filter(Boolean).join(" · ");
      const [e] = await q<{ id: string }>(`insert into enrolments (school_id, student_id, group_id, status, list_price_pence, allow_clash, enrolled_at, admin_note, source, course_total_pence)
        select current_school(), $1, g.id, 'active', pp.total_pence, true, coalesce($2::date, now()), $3, 'office',
          -- 24 Dec: the price the rest of the class agreed (e.g. imported from TechSaga), else today's price
          coalesce((select x.course_total_pence from enrolments x where x.group_id = g.id and x.status in ('active','pending') and x.course_total_pence is not null
            group by x.course_total_pence order by count(*) desc, x.course_total_pence desc limit 1), (select total_pence from course_price(pp.id)))
        from course_groups g join price_plans pp on pp.id = g.price_plan_id where g.id = $4 returning id`, [studentId, joined, memo, groupId]);
      if (!e) throw new Error("nogroup");
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'add_course', 'enrolment', $2, $3)`,
        [actorId, e.id, JSON.stringify({ group: groupId, paidInFull, joined })]);
      return e.id;
    });
    const { buildSchedules } = await import("./payments");
    await buildSchedules(actorId, id);
    // 24 Dec: a child who joins part-way through the year isn't charged for the terms before they joined
    if (fromTerm > 1) await withSchool((q) => q(`update instalments i set status = 'waived' from terms t where t.id = i.term_id and i.enrolment_id = $1 and t.number < $2::int and i.status = 'scheduled'`, [id, fromTerm]));
    // lessons the child already attended (Meet joins) count once they're on the class
    const { recountPast } = await import("./payments");
    await withSchool((q) => recountPast(q, id)).catch(() => null);
    return null;
  } catch (e) {
    const m = (e as Error).message;
    return m === "already" ? "That child is already booked on that class." : m.includes("full") ? "That class is full." : m.includes("year") ? "That class isn’t in a year the child can be booked on." : "Couldn’t add the course.";
  }
}

/** 26 Nov: a course already cancelled with notice can be ended now after all (the rest of the notice waived): its
 *  payments still to come aren't charged and the child leaves the class today, as "Cancel now, waive the notice" does. */
export async function waiveNotice(actorId: string, enrolmentId: string): Promise<string | null> {
  try {
    return await withSchool(async (q) => {
      const r = await q(`update enrolments set status = 'cancelled', ended_at = now(), last_billed_term_id = null where id = $1 and status = 'active' and notice_given_on is not null returning id`, [enrolmentId]);
      if (!r.length) return "Only a course with notice given can be ended this way.";
      await q(`update instalments set status = 'cancelled' where enrolment_id = $1 and status = 'scheduled'`, [enrolmentId]);
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'waive_notice', 'enrolment', $2, '{}'::jsonb)`, [actorId, enrolmentId]);
      return null;
    });
  } catch { return "Couldn’t end the course."; }
}

export type SwapOpt = { id: string; name: string; slots: string | null; places: number | null; full?: boolean };
/** Classes a course can be swapped to. Parents: same level, open, with a place. Admin (8 Dec): any class this year at any
 *  level, including full or closed ones (not on the waiting list or hidden), same level first. */
export async function swapOptions(enrolmentId: string, admin = false) {
  const where = admin
    ? `g.academic_year_id = cur.academic_year_id and g.id <> cur.id and g.status in ('open','priority','closed')`
    : `g.academic_year_id = cur.academic_year_id and g.level_id = cur.level_id and g.id <> cur.id and g.status in ('open','priority') and not group_is_full(g.id)`;
  return withSchool((q) => q<SwapOpt>(`select g.id, l.name || ' ' || coalesce(sj.short_name, sj.name) || ' (' || g.code || ')' as name,
      (select string_agg(case s.weekday when 1 then 'Mon' when 2 then 'Tue' when 3 then 'Wed' when 4 then 'Thu' when 5 then 'Fri' when 6 then 'Sat' else 'Sun' end || ' ' || to_char(s.starts_at,'HH24:MI'), ', ' order by s.weekday) from lesson_slots s where s.group_id = g.id and s.one_off_on is null) as slots,
      (select a.places_left from course_group_availability a where a.group_id = g.id)::int as places, group_is_full(g.id) as full
    from enrolments e join course_groups cur on cur.id = e.group_id join course_groups g on ${where}
    join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
    where e.id = $1 and not exists (select 1 from enrolments x where x.student_id = e.student_id and x.group_id = g.id and x.status in ('pending','active'))
    order by (g.level_id = cur.level_id) desc, l.sort_order, sj.name, g.code`, [enrolmentId]).catch(() => [] as SwapOpt[]));
}
export async function swapCourse(actorId: string, enrolmentId: string, toGroup: string, start: "current" | "next"): Promise<string | null> {
  // the office: any class this year, full or closed too (db/153 p_admin)
  try {
    return await withSchool(async (q) => {
      const r = await q<{ starts_term: string; pay_now_pence: number; refund_now_pence: number }>(`select * from swap_course($1, $2, $3, current_date, true)`, [enrolmentId, toGroup, start]);
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'swap', 'enrolment', $2, $3)`,
        [actorId, enrolmentId, JSON.stringify({ to: toGroup, start, ...r[0] })]);
      return null;
    });
  } catch (e) {
    const m = (e as Error).message;
    return m.includes("clash") ? "That class clashes with another of the child’s classes." : m.includes("full") ? "That class is full." : m.includes("last week") ? "In the last week of term a swap starts next term." :
      m.includes("notice") ? "This course already has a cancellation notice." : m.includes("not taking") ? "That class isn’t taking bookings." : "Couldn’t swap the course.";
  }
}

export type ContactReq = { id: string; sent: string; from_name: string; from_child: string; to_name: string; to_child: string; class: string; status: string; revoked_by: string | null };
export async function contactLog(): Promise<{ rows: ContactReq[]; accepting: number; total: number }> {
  return withSchool(async (q) => ({
    rows: await q<ContactReq>(`select r.id, r.created_at::date::text as sent, fp.first_name || ' ' || fp.last_name as from_name, fs.first_name as from_child,
        tp.first_name || ' ' || tp.last_name as to_name, ts.first_name as to_child, l.name || ' ' || coalesce(sj.short_name, sj.name) as class, r.status::text, r.revoked_by
      from contact_requests r join parents fp on fp.id = r.from_parent_id join parents tp on tp.id = r.to_parent_id join students fs on fs.id = r.from_student_id
      join students ts on ts.id = r.to_student_id join course_groups g on g.id = r.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
      order by r.created_at desc limit 50`),
    ...(await q<{ accepting: number; total: number }>(`select count(*) filter (where accepts_contact_requests)::int as accepting, count(*)::int as total from parents`))[0],
  }));
}
export async function stopContact(actorId: string, id: string) {
  await withSchool(async (q) => {
    await q(`update contact_requests set status = 'revoked', revoked_by = 'admin', responded_at = coalesce(responded_at, now()) where id = $1 and status in ('pending','accepted')`, [id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'revoke', 'contact_request', $2, '{}')`, [actorId, id]);
  });
}

/** The office records or updates a student's SEND details (31 Oct): for families who joined before registration asked,
 *  or after a conversation with the parent. "no" clears it. Shared with teachers only when ticked. */
export async function saveStudentSend(actorId: string, studentId: string, d: { has: "yes" | "no" | "discuss"; needs: string[]; details: string; adjustments: string; share: boolean; ehcp: boolean }): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(studentId)) return "That student wasn’t found.";
  if (d.has === "yes" && d.details.trim().length < 3) return "Add a short description of the student’s needs.";
  return withSchool(async (q) => {
    if (d.has === "no") await q(`delete from student_support where student_id = $1`, [studentId]);
    else await q(`insert into student_support (student_id, school_id, has_send, details, adjustments, share_with_teachers, has_ehcp, needs, consent_at)
        select id, school_id, $2, nullif($3, ''), nullif($4, ''), $5, $6, $7::text[], now() from students where id = $1
      on conflict (student_id) do update set has_send = excluded.has_send, details = excluded.details, adjustments = excluded.adjustments,
        share_with_teachers = excluded.share_with_teachers, has_ehcp = excluded.has_ehcp, needs = excluded.needs, updated_at = now()`,
      [studentId, d.has, d.details.trim().slice(0, 2000), d.adjustments.trim().slice(0, 2000), d.share, d.ehcp, d.needs.slice(0, 12)]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'send', 'student', $2, $3)`,
      [actorId, studentId, JSON.stringify({ has: d.has, needs: d.needs, share: d.share })]);
    return null;
  });
}

/** 24 Dec (Alfonso): the office adds a family that booked outside this site (e.g. in TechSaga): the parent and one child.
 *  An existing parent with the same email is reused. Nothing is emailed. Courses are then added with "Add a course". */
export async function addFamily(actorId: string, f: { pFirst: string; pLast: string; email: string; phone: string | null; cFirst: string; cLast: string; cEmail: string | null }): Promise<{ id?: string; error?: string }> {
  if (!f.pFirst || !f.pLast || !f.cFirst || !f.cLast) return { error: "Give the parent's and the child's first and last names." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return { error: "Give the parent's email address." };
  if (f.cEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.cEmail)) return { error: "The child's Google account doesn't look like an email address." };
  try {
    return await withSchool(async (q) => {
      const p = (await q<{ id: string }>(`insert into parents (school_id, first_name, last_name, email, phone) values (current_school(), $1, $2, $3, $4)
        on conflict (school_id, email) do update set phone = coalesce(parents.phone, excluded.phone) returning id`, [f.pFirst, f.pLast, f.email.toLowerCase(), f.phone]))[0];
      let st = (await q<{ id: string }>(`select id from students where parent_id = $1 and lower(first_name) = lower($2) and lower(last_name) = lower($3)`, [p.id, f.cFirst, f.cLast]))[0];
      if (!st) {
        const em = f.cEmail && f.cEmail.toLowerCase() !== f.email.toLowerCase() && !(await q(`select 1 from students where lower(email::text) = lower($1)`, [f.cEmail])).length ? f.cEmail.toLowerCase() : null;
        st = (await q<{ id: string }>(`insert into students (school_id, parent_id, first_name, last_name, email, google_account_confirmed) values (current_school(), $1, $2, $3, $4::citext, $4::citext is not null) returning id`,
          [p.id, f.cFirst, f.cLast, em]))[0];
      }
      await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'add_family', 'parent', $2, $3)`, [actorId, p.id, JSON.stringify({ child: st.id })]);
      return { id: p.id };
    });
  } catch { return { error: "Couldn’t add the family." }; }
}

/** 24 Dec (Alfonso): edit a family's details on its page: the parent's name, email and phone, and each child's name and
 *  Google account. The parent signs in with the new email from now on (their sign-in account follows). A child's past
 *  lessons are recounted from the Meet joins already synced, so a corrected Google account shows in attendance. Nothing is emailed. */
export type DetailsEdit = { pFirst: string; pLast: string; email: string; phone: string | null; kids: { id: string; first: string; last: string; email: string | null }[] };
export async function updateFamilyDetails(actorId: string, parentId: string, d: DetailsEdit): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(parentId)) return "That family wasn’t found.";
  if (!d.pFirst || !d.pLast) return "Give the parent’s first and last names.";
  if (!EMAIL_RE.test(d.email)) return "The parent’s email doesn’t look like an email address.";
  for (const k of d.kids) {
    if (!k.first || !k.last) return "Give each child’s first and last names.";
    if (k.email && !EMAIL_RE.test(k.email)) return `${k.first}’s Google account doesn’t look like an email address.`;
  }
  const email = d.email.toLowerCase();
  try {
    const recount: string[] = [];
    const err = await withSchool(async (q) => {
      const [p] = await q<{ email: string; user_id: string | null; first: string; last: string; phone: string | null }>(`select email::text, user_id, first_name as first, last_name as last, phone from parents where id = $1`, [parentId]);
      if (!p) return "That family wasn’t found.";
      if (email !== p.email.toLowerCase() && (await q(`select 1 from parents where email = $1 and id <> $2`, [email, parentId])).length) return "Another family already uses that email.";
      const changes: Record<string, [unknown, unknown]> = {};
      if (p.first !== d.pFirst || p.last !== d.pLast) changes.name = [`${p.first} ${p.last}`, `${d.pFirst} ${d.pLast}`];
      if (p.email.toLowerCase() !== email) changes.email = [p.email, email];
      if ((p.phone ?? null) !== d.phone) changes.phone = [p.phone, d.phone];
      await q(`update parents set first_name = $2, last_name = $3, email = $4, phone = $5 where id = $1`, [parentId, d.pFirst, d.pLast, email, d.phone]);
      if (p.user_id) await q(`update users set email = $2, name = $3 where id = $1 and not exists (select 1 from users u2 where u2.email = $2 and u2.id <> $1 and u2.school_id = users.school_id)`,
        [p.user_id, email, `${d.pFirst} ${d.pLast}`]);
      for (const k of d.kids) {
        const [s0] = await q<{ first: string; last: string; email: string | null }>(`select first_name as first, last_name as last, email::text from students where id = $1 and parent_id = $2`, [k.id, parentId]);
        if (!s0) continue;
        const em = k.email ? k.email.toLowerCase() : null;
        if (em && em !== (s0.email ?? "").toLowerCase() && (await q(`select 1 from students where lower(email::text) = $1 and id <> $2`, [em, k.id])).length) return `${k.first}’s Google account is already used by another child.`;
        if (s0.first !== k.first || s0.last !== k.last) changes[`child ${k.id}`] = [`${s0.first} ${s0.last}`, `${k.first} ${k.last}`];
        const emailChanged = (s0.email ?? "").toLowerCase() !== (em ?? "");
        if (emailChanged) { changes[`child email ${k.id}`] = [s0.email, em]; recount.push(k.id); }
        await q(`update students set first_name = $2, last_name = $3, email = $4::citext${emailChanged ? ", google_account_confirmed = $4::citext is not null" : ""} where id = $1`, [k.id, k.first, k.last, em]);
      }
      if (Object.keys(changes).length) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'edit_details', 'parent', $2, $3)`,
        [actorId, parentId, JSON.stringify(changes)]);
      return null;
    });
    if (err) return err;
    if (recount.length) {
      const { recountPast } = await import("./payments");
      await withSchool(async (q) => {
        const ens = await q<{ id: string }>(`select id from enrolments where student_id = any($1::uuid[]) and status in ('active','pending')`, [recount]);
        for (const e of ens) await recountPast(q, e.id).catch(() => 0);
      }).catch(() => null);
    }
    return null;
  } catch { return "Couldn’t save the details."; }
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
