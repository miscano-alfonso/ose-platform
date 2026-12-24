import "server-only";
import { withSchool } from "./db";

// Payment schedules: one instalment per term for each active course place.
// Price per term = the whole course's price (both years of a 2-year course) less the family's course-count discount,
// split evenly over every term of the course — the same way TechSaga charged, so existing families see no change.
// Terms already paid in TechSaga (from the import note "TechSaga terms paid: 110000") are marked paid.
export type ScheduleReport = { places: number; instalments: number; markedPaid: number; skipped: number };

export async function buildSchedules(actorId: string, onlyEnrolment?: string): Promise<ScheduleReport> {
  const rep: ScheduleReport = { places: 0, instalments: 0, markedPaid: 0, skipped: 0 };
  await withSchool(async (q) => {
    const rows = await q<{ id: string; student_id: string; year_id: string; plan_id: string; term_count: number; level_id: string; course_years: number; note: string | null; agreed: number | null }>(`
      select e.id, e.student_id, g.academic_year_id as year_id, pp.id as plan_id, pp.term_count, pp.level_id, pp.course_years, e.admin_note as note, e.course_total_pence as agreed
      from enrolments e join course_groups g on g.id = e.group_id join price_plans pp on pp.id = g.price_plan_id
      where e.status = 'active' and not e.is_taster and not exists (select 1 from instalments i where i.enrolment_id = e.id)
        and ($1::uuid is null or e.id = $1::uuid)`, [onlyEnrolment ?? null]);
    for (const e of rows) {
      // 28 Nov (Alfonso): the whole family's courses this year decide the discount (3 = 10%, 5 = 15%), every child's added up
      const count = (await q<{ n: number }>(`select count(*)::int as n from enrolments x join course_groups g on g.id = x.group_id join students s2 on s2.id = x.student_id
        where s2.parent_id = (select parent_id from students where id = $1) and g.academic_year_id = $2 and x.status in ('pending','active') and not x.is_taster`, [e.student_id, e.year_id]))[0].n;
      const pct = Number((await q<{ p: string | null }>(`select max(percent_off)::text as p from bundle_discounts
        where academic_year_id = $1 and (level_id is null or level_id = $2) and min_courses <= $3::int`, [e.year_id, e.level_id, count]))[0].p ?? 0);
      // the whole course: every year's plan for this level and course length
      // the whole course; a year-2 class is priced from the course's first-year plan where there is one
      const first = (await q<{ id: string }>(`select coalesce((select p1.id from price_plans p1 join price_plans pp on pp.id = $1 where p1.academic_year_id = pp.academic_year_id
          and p1.level_id = pp.level_id and p1.course_years = pp.course_years and p1.year_of_course = 1 and p1.lessons_per_week = pp.lessons_per_week limit 1), $1) as id`, [e.plan_id]))[0].id;
      const course = (await q<{ total: number; terms: number }>(`select total_pence as total, terms from course_price($1)`, [first]))[0];
      // the whole-course price the family agreed when they booked (or the current price, for a new booking)
      const courseTotal = e.agreed ?? course.total;
      const perTerm = Math.round((courseTotal * (1 - pct / 100)) / course.terms);
      const list = Math.round((courseTotal * e.term_count) / course.terms);
      const terms = await q<{ id: string; number: number; bills_on: string }>(`select id, number, bills_on::text from terms
        where academic_year_id = $1 and number <= $2::int order by number`, [e.year_id, e.term_count]);
      if (!terms.length) { rep.skipped++; continue; }
      const paid = /TechSaga terms paid: ([01]{6})/.exec(e.note ?? "")?.[1] ?? "";
      for (const t of terms) {
        const isPaid = paid[t.number - 1] === "1";
        await q(`insert into instalments (school_id, enrolment_id, term_id, due_on, amount_pence, status, paid_at)
          values (current_school(), $1, $2, $3::date, $4::int, $5::text::instalment_status, case when $5::text = 'paid' then $3::date::timestamptz end)`,
          [e.id, t.id, t.bills_on, perTerm, isPaid ? "paid" : "scheduled"]);
        rep.instalments++; if (isPaid) rep.markedPaid++;
      }
      await q(`update enrolments set list_price_pence = $2::int, discount_pence = $2::int - $3::int where id = $1`, [e.id, list, perTerm * e.term_count]);
      rep.places++;
    }
    if (!onlyEnrolment) await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'build', 'payment_schedules', $2)`,
      [actorId, JSON.stringify(rep)]);
  });
  return rep;
}

export type TermTotal = { number: number; name: string; bills_on: string; due: number; paid: number; scheduled: number; failed: number; places: number };
export type FamilyPay = { id: string; name: string; email: string; kids: string | null; places: number; unscheduled: number; paid: number; total: number;
  next_on: string | null; next_due: number; overdue: number; techsaga_next: number | null;
  overdue_terms: { n: number; due_on: string }[]; stripe_waiting: number;
  grid: { n: number; amount: number; status: string }[] };

export async function getPayments(): Promise<{ year: string | null; terms: TermTotal[]; families: FamilyPay[]; unscheduled: number }> {
  return withSchool(async (q) => {
    const year = (await q<{ id: string; label: string }>(`select id, label from academic_years where current_date between starts_on and ends_on
      union all (select id, label from academic_years where starts_on > current_date order by starts_on limit 1) limit 1`))[0];
    if (!year) return { year: null, terms: [], families: [], unscheduled: 0 };
    const terms = await q<TermTotal>(`select t.number, t.name, t.bills_on::text,
        coalesce(sum(i.amount_pence) filter (where i.status not in ('cancelled','waived')), 0)::int as due,
        coalesce(sum(i.amount_pence - i.refunded_pence) filter (where i.status in ('paid','part_refunded')), 0)::int as paid,
        coalesce(sum(i.amount_pence) filter (where i.status = 'scheduled'), 0)::int as scheduled,
        coalesce(sum(i.amount_pence) filter (where i.status = 'failed'), 0)::int as failed,
        count(i.id) filter (where i.status not in ('cancelled','waived'))::int as places
      from terms t left join instalments i on i.term_id = t.id where t.academic_year_id = $1 group by t.id order by t.number`, [year.id]);
    const families = await q<FamilyPay>(`
      with x as (select s.parent_id, i.* , e.id as eid from instalments i join enrolments e on e.id = i.enrolment_id join students s on s.id = e.student_id
                 join terms t on t.id = i.term_id where t.academic_year_id = $1),
           nxt as (select parent_id, min(due_on) filter (where status = 'scheduled' and due_on >= current_date) as d from x group by parent_id)
      select p.id, p.first_name || ' ' || p.last_name as name, p.email::text,
        (select string_agg(s.first_name || ' ' || s.last_name, ' ') from students s where s.parent_id = p.id) as kids,
        (select count(*)::int from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.status = 'active' and not e.is_taster) as places,
        (select count(*)::int from enrolments e join students s on s.id = e.student_id where s.parent_id = p.id and e.status = 'active' and not e.is_taster
           and not exists (select 1 from instalments i where i.enrolment_id = e.id)) as unscheduled,
        coalesce((select sum(amount_pence - refunded_pence) from x where x.parent_id = p.id and status in ('paid','part_refunded')), 0)::int as paid,
        coalesce((select sum(amount_pence) from x where x.parent_id = p.id and status not in ('cancelled','waived')), 0)::int as total,
        nxt.d::text as next_on,
        coalesce((select sum(amount_pence) from x where x.parent_id = p.id and status = 'scheduled' and due_on = nxt.d), 0)::int as next_due,
        coalesce((select sum(amount_pence) from x where x.parent_id = p.id and status in ('scheduled','failed') and due_on < current_date), 0)::int as overdue,
        coalesce((select json_agg(distinct jsonb_build_object('n', t.number, 'due_on', x.due_on::text)) from x join terms t on t.id = x.term_id
          where x.parent_id = p.id and x.status in ('scheduled','failed') and x.due_on < current_date), '[]') as overdue_terms,
        (select count(*)::int from stripe_charges c where c.parent_id = p.id and c.matched_at is null and not c.ignored and c.status = 'succeeded') as stripe_waiting,
        coalesce((select json_agg(json_build_object('n', t.number, 'amount', g.amount, 'status', g.status) order by t.number)
          from terms t cross join lateral (select coalesce(sum(x.amount_pence) filter (where x.status not in ('cancelled','waived')), 0)::int as amount,
              case when count(*) = 0 then 'none' when bool_and(x.status in ('paid','part_refunded','cancelled','waived','refunded')) then
                case when bool_and(x.status in ('cancelled','waived')) then 'waived' else 'paid' end
                when bool_or(x.status = 'failed') then 'failed' when bool_or(x.status in ('paid','part_refunded')) then 'part' else 'scheduled' end as status
            from x where x.parent_id = p.id and x.term_id = t.id) g where t.academic_year_id = $1), '[]') as grid,
        (replace(substring(p.admin_note from 'next due £([0-9,]+\.[0-9]{2})'), ',', '')::numeric * 100)::int as techsaga_next
      from parents p left join nxt on nxt.parent_id = p.id
      where exists (select 1 from students s join enrolments e on e.student_id = s.id where s.parent_id = p.id)
      order by p.last_name, p.first_name`, [year.id]);
    return { year: year.label, terms, families, unscheduled: families.reduce((n, f) => n + f.unscheduled, 0) };
  });
}

/** Admin fix-ups for one family's term: mark it paid (e.g. TechSaga took it), waive it, or put it back to be charged. */
export async function setFamilyTerm(actorId: string, parentId: string, termNumber: number, to: "paid" | "waived" | "scheduled") {
  await withSchool(async (q) => {
    const from = to === "scheduled" ? ["paid", "waived", "failed"] : ["scheduled", "failed"];
    const rows = await q<{ id: string }>(`update instalments i set status = $4::text::instalment_status,
        paid_at = case when $4::text = 'paid' then now() else null end
      from enrolments e, students s, terms t, academic_years y
      where e.id = i.enrolment_id and s.id = e.student_id and t.id = i.term_id and y.id = t.academic_year_id
        and s.parent_id = $1 and t.number = $2::int and current_date <= y.ends_on and i.status::text = any($3::text[])
        and i.stripe_payment_intent_id is null
      returning i.id`, [parentId, termNumber, from, to]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'set_term', 'parent', $2, $3)`,
      [actorId, parentId, JSON.stringify({ term: termNumber, to, instalments: rows.length })]);
  });
}

/** 26 Nov: one course's term on its own (the family page's per-term menu): paid, due again, or not charged. Payments taken
 *  through Stripe aren't changed here. */
export async function setInstalment(actorId: string, id: string, to: "paid" | "waived" | "scheduled"): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return "That payment wasn’t found.";
  return withSchool(async (q) => {
    const r = await q<{ id: string }>(`update instalments set status = $2::text::instalment_status, paid_at = case when $2::text = 'paid' then coalesce(paid_at, now()) else null end
      where id = $1 and stripe_payment_intent_id is null and status in ('scheduled', 'failed', 'paid', 'waived', 'cancelled') returning id`, [id, to]);
    if (!r.length) return "That payment can’t be changed here (it was taken through Stripe).";
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'set_instalment', 'instalment', $2, $3)`, [actorId, id, JSON.stringify({ to })]);
    return null;
  });
}
/** 24 Dec (Alfonso: Mia had attended History all term before she was added): the class's lessons already taught are
 *  worked out again from their Meet joins, so a child added late gets the attendance they actually had. */
export async function recountPast(q: Parameters<Parameters<typeof withSchool>[0]>[0], enrolmentId: string) {
  const { recompute } = await import("./meet");
  const evs = await q<{ id: string }>(`select e.id from lesson_events e join enrolments x on x.group_id = e.group_id where x.id = $1 and e.lesson_date >= x.enrolled_at::date and e.lesson_date <= current_date order by e.lesson_date`, [enrolmentId]);
  for (const e of evs) await recompute(q as never, e.id).catch(() => null);
  return evs.length;
}
/** 26 Nov: correct when a child joined a course (e.g. the old system had the wrong start). */
export async function setJoined(actorId: string, enrolmentId: string, on: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(enrolmentId) || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return "Give a date.";
  return withSchool(async (q) => {
    const r = await q<{ id: string }>(`update enrolments set enrolled_at = $2::date where id = $1 returning id`, [enrolmentId, on]);
    if (!r.length) return "That course wasn’t found.";
    await recountPast(q, enrolmentId);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'set_joined', 'enrolment', $2, $3)`, [actorId, enrolmentId, JSON.stringify({ on })]);
    return null;
  });
}

export type InstRow = { id: string; parent_id: string; family: string; student: string; course: string; term: number; due_on: string; amount: number };
/** The prototype's Payments cards: failed payments to chase, and what's charged in the next 60 days. */
export async function getPaymentLists(): Promise<{ failed: InstRow[]; upcoming: InstRow[]; upcomingCount: number }> {
  return withSchool(async (q) => {
    const sel = `select i.id, p.id as parent_id, p.first_name || ' ' || p.last_name as family, s.first_name as student, l.name || ' ' || coalesce(sj.short_name, sj.name) as course,
        t.number as term, i.due_on::text, i.amount_pence as amount
      from instalments i join enrolments e on e.id = i.enrolment_id join students s on s.id = e.student_id join parents p on p.id = s.parent_id
      join course_groups g on g.id = e.group_id join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id join terms t on t.id = i.term_id`;
    const failed = await q<InstRow>(`${sel} where i.status = 'failed' order by i.due_on, p.last_name`);
    const upcoming = await q<InstRow>(`${sel} where i.status = 'scheduled' and i.due_on > current_date and i.due_on <= current_date + 60 and e.status = 'active'
      order by i.due_on, p.last_name, s.first_name`);
    return { failed, upcoming: upcoming.slice(0, 12), upcomingCount: upcoming.length };
  });
}

// ---------- 28 Nov (Alfonso): family discount check ----------
// The course-count discount (3 courses 10%, 5 courses 15%) is for the whole family, but places set up before 28 Nov
// were priced on each child's own count. This finds places whose discount changes when the family's courses are added
// up, and the payments still to come for them. Updating changes only scheduled payments not yet due; paid, failed and
// processing ones are left alone. The new amount keeps any agreed price: current × (1 − new%) ÷ (1 − old%).
export type DiscountLine = { enrolment_id: string; child: string; cls: string; oldPct: number; newPct: number; upcoming: number; nowPerTerm: number; newPerTerm: number; own: number };
export type DiscountFamily = { parent_id: string; name: string; email: string; familyCourses: number; kids: { first: string; n: number }[]; lines: DiscountLine[]; nowPerTerm: number; newPerTerm: number; upcomingTotalNow: number; upcomingTotalNew: number };

export async function familyDiscountCheck(onlyParent?: string): Promise<DiscountFamily[]> {
  return withSchool(async (q) => {
    const rows = await q<{ enrolment_id: string; parent_id: string; name: string; email: string; child: string; cls: string; own: number; fam: number; year_id: string; level_id: string;
      upcoming: number; now_total: number }>(`
      with live as (select x.id, x.student_id, g.academic_year_id from enrolments x join course_groups g on g.id = x.group_id where x.status in ('pending', 'active') and not x.is_taster)
      select e.id as enrolment_id, p.id as parent_id, p.first_name || ' ' || p.last_name as name, p.email::text as email, s.first_name || ' ' || s.last_name as child,
        l.name || ' ' || coalesce(sj.short_name, sj.name) as cls, g.academic_year_id as year_id, g.level_id,
        (select count(*) from live where live.student_id = s.id and live.academic_year_id = g.academic_year_id)::int as own,
        (select count(*) from live join students s2 on s2.id = live.student_id where s2.parent_id = p.id and live.academic_year_id = g.academic_year_id)::int as fam,
        count(i.id)::int as upcoming, sum(i.amount_pence)::int as now_total
      from enrolments e join students s on s.id = e.student_id join parents p on p.id = s.parent_id join course_groups g on g.id = e.group_id
        join levels l on l.id = g.level_id join subjects sj on sj.id = g.subject_id
        join instalments i on i.enrolment_id = e.id and i.status = 'scheduled' and i.due_on >= current_date
      where e.status = 'active' and not e.is_taster and ($1::uuid is null or p.id = $1::uuid)
      group by e.id, p.id, s.id, l.name, sj.name, sj.short_name, g.academic_year_id, g.level_id`, [onlyParent ?? null]);
    const tiers = await q<{ year: string; level: string | null; min: number; pct: number }>(`select academic_year_id as year, level_id as level, min_courses as min, percent_off::float as pct from bundle_discounts`);
    const pctFor = (year: string, level: string, n: number) => Math.max(0, ...tiers.filter((t) => t.year === year && (!t.level || t.level === level) && t.min <= n).map((t) => t.pct));
    const fams = new Map<string, DiscountFamily>();
    for (const r of rows) {
      const oldPct = pctFor(r.year_id, r.level_id, r.own), newPct = pctFor(r.year_id, r.level_id, r.fam);
      if (oldPct === newPct || !r.upcoming) continue;
      const nowPer = Math.round(r.now_total / r.upcoming), newPer = Math.round(nowPer * (1 - newPct / 100) / (1 - oldPct / 100));
      const f = fams.get(r.parent_id) ?? { parent_id: r.parent_id, name: r.name, email: r.email, familyCourses: r.fam, kids: [], lines: [], nowPerTerm: 0, newPerTerm: 0, upcomingTotalNow: 0, upcomingTotalNew: 0 };
      f.lines.push({ enrolment_id: r.enrolment_id, child: r.child, cls: r.cls, oldPct, newPct, upcoming: r.upcoming, nowPerTerm: nowPer, newPerTerm: newPer, own: r.own });
      f.nowPerTerm += nowPer; f.newPerTerm += newPer; f.upcomingTotalNow += r.now_total; f.upcomingTotalNew += newPer * r.upcoming;
      f.familyCourses = Math.max(f.familyCourses, r.fam);
      fams.set(r.parent_id, f);
    }
    // each child's courses this year, for the "why"
    if (fams.size) {
      const kids = await q<{ parent_id: string; first: string; n: number }>(`select s.parent_id, s.first_name as first, count(*)::int as n from enrolments x join students s on s.id = x.student_id
        join course_groups g on g.id = x.group_id join academic_years y on y.id = g.academic_year_id
        where s.parent_id = any($1::uuid[]) and x.status in ('pending', 'active') and not x.is_taster and y.ends_on >= current_date group by s.parent_id, s.id, s.first_name order by s.first_name`, [[...fams.keys()]]);
      for (const k of kids) fams.get(k.parent_id)?.kids.push({ first: k.first, n: k.n });
    }
    return [...fams.values()].sort((a, b) => (a.upcomingTotalNew - a.upcomingTotalNow) - (b.upcomingTotalNew - b.upcomingTotalNow) || a.name.localeCompare(b.name));
  });
}

/** Moves a family's scheduled, not-yet-due payments to the family discount. Returns how many payments changed. */
export async function applyFamilyDiscount(actorId: string, parentId: string): Promise<number> {
  const [fam] = await familyDiscountCheck(parentId);
  if (!fam) return 0;
  return withSchool(async (q) => {
    let n = 0;
    for (const l of fam.lines) {
      const r = await q(`update instalments set amount_pence = round(amount_pence * (1 - $2::numeric / 100) / (1 - $3::numeric / 100))::int
        where enrolment_id = $1 and status = 'scheduled' and due_on >= current_date returning id`, [l.enrolment_id, l.newPct, l.oldPct]);
      n += r.length;
      await q(`update enrolments e set discount_pence = greatest(0, e.list_price_pence - (select coalesce(sum(amount_pence), 0) from instalments i where i.enrolment_id = e.id
        and i.status not in ('cancelled', 'waived'))) where e.id = $1`, [l.enrolment_id]);
    }
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'family_discount', 'parent', $2, $3)`,
      [actorId, parentId, JSON.stringify({ lines: fam.lines.map((l) => ({ e: l.enrolment_id, from: l.oldPct, to: l.newPct, per: [l.nowPerTerm, l.newPerTerm], terms: l.upcoming })) })]);
    return n;
  });
}

/** 24 Dec (Alfonso): re-price a family's courses for the course-count discount they have now (e.g. after a course was added,
 *  or courses added one by one priced before the discount applied). Changes the terms from `fromTerm` on: those still to
 *  pay, and with `includePaid` also terms marked paid here (never ones taken through Stripe). Nothing is charged or emailed. */
export async function repriceFamily(actorId: string, parentId: string, fromTerm: number, includePaid: boolean, onlyEnrolment?: string): Promise<{ changed: number; error?: string }> {
  if (!/^[0-9a-f-]{36}$/.test(parentId)) return { changed: 0, error: "That family wasn’t found." };
  return withSchool(async (q) => {
    const rows = await q<{ id: string; year_id: string; plan_id: string; term_count: number; level_id: string; agreed: number | null }>(`
      select e.id, g.academic_year_id as year_id, pp.id as plan_id, pp.term_count, pp.level_id, e.course_total_pence as agreed
      from enrolments e join students s on s.id = e.student_id join course_groups g on g.id = e.group_id join price_plans pp on pp.id = g.price_plan_id
      join academic_years y on y.id = g.academic_year_id
      where s.parent_id = $1 and e.status = 'active' and not e.is_taster and y.ends_on >= current_date and ($2::uuid is null or e.id = $2::uuid)`, [parentId, onlyEnrolment ?? null]);
    let changed = 0;
    for (const e of rows) {
      const count = (await q<{ n: number }>(`select count(*)::int as n from enrolments x join course_groups g on g.id = x.group_id join students s2 on s2.id = x.student_id
        where s2.parent_id = $1 and g.academic_year_id = $2 and x.status in ('pending','active') and not x.is_taster`, [parentId, e.year_id]))[0].n;
      const pct = Number((await q<{ p: string | null }>(`select max(percent_off)::text as p from bundle_discounts
        where academic_year_id = $1 and (level_id is null or level_id = $2) and min_courses <= $3::int`, [e.year_id, e.level_id, count]))[0].p ?? 0);
      const first = (await q<{ id: string }>(`select coalesce((select p1.id from price_plans p1 join price_plans pp on pp.id = $1 where p1.academic_year_id = pp.academic_year_id
          and p1.level_id = pp.level_id and p1.course_years = pp.course_years and p1.year_of_course = 1 and p1.lessons_per_week = pp.lessons_per_week limit 1), $1) as id`, [e.plan_id]))[0].id;
      const course = (await q<{ total: number; terms: number }>(`select total_pence as total, terms from course_price($1)`, [first]))[0];
      const perTerm = Math.round(((e.agreed ?? course.total) * (1 - pct / 100)) / course.terms);
      const r = await q<{ id: string }>(`update instalments i set amount_pence = $2::int from terms t where t.id = i.term_id and i.enrolment_id = $1 and t.number >= $3::int
          and i.amount_pence <> $2::int and i.refunded_pence = 0 and i.stripe_payment_intent_id is null
          and (i.status = 'scheduled' or ($4::boolean and i.status in ('paid', 'waived'))) returning i.id`, [e.id, perTerm, fromTerm, includePaid]);
      changed += r.length;
      const list = Math.round(((e.agreed ?? course.total) * e.term_count) / course.terms);
      await q(`update enrolments set list_price_pence = $2::int, discount_pence = greatest(0, $2::int - $3::int) where id = $1`, [e.id, list, perTerm * e.term_count]);
    }
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'reprice_family', 'parent', $2, $3)`,
      [actorId, parentId, JSON.stringify({ fromTerm, includePaid, changed, onlyEnrolment })]);
    return { changed };
  });
}

/** 24 Dec (Alfonso): set the whole-course price a family agreed for one course (before the family discount), then
 *  re-price all its terms from Term 1, including terms marked paid here (never ones taken through Stripe). Nothing is charged or emailed. */
export async function setAgreedPrice(actorId: string, enrolmentId: string, pence: number): Promise<{ changed: number; error?: string; family?: string }> {
  if (!/^[0-9a-f-]{36}$/.test(enrolmentId)) return { changed: 0, error: "That course wasn’t found." };
  if (!Number.isInteger(pence) || pence < 100 || pence > 1000000) return { changed: 0, error: "Enter the course price in pounds, e.g. 977.45." };
  const fam = await withSchool(async (q) => {
    const [r] = await q<{ parent_id: string; was: number | null }>(`update enrolments e set course_total_pence = $2::int from students s where s.id = e.student_id and e.id = $1
      returning s.parent_id, (select course_total_pence from enrolments where id = $1) as was`, [enrolmentId, pence]);
    if (r) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'agreed_price', 'enrolment', $2, $3)`,
      [actorId, enrolmentId, JSON.stringify({ was: r.was, now: pence })]);
    return r?.parent_id ?? null;
  });
  if (!fam) return { changed: 0, error: "That course wasn’t found." };
  const r = await repriceFamily(actorId, fam, 1, true, enrolmentId);
  return { ...r, family: fam };
}
