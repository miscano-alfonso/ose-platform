-- 2 Dec 2026 (Alfonso: "if a class is on the waiting list, then the lesson time should be valid, but not show up in the
-- timetable"): a class whose status is Waiting list keeps its lesson times, but no lesson dates are made for it until it
-- opens. Trial classes (tasters are booked into their lessons) still get their dates.
create or replace function generate_lesson_events(p_term uuid) returns integer language plpgsql as $function$
declare n integer;
begin
  insert into lesson_events (school_id, slot_id, group_id, term_id, lesson_date, teacher_id)
  select s.school_id, s.id, s.group_id, t.id, d::date, s.teacher_id
  from terms t
  join lesson_slots s on s.academic_year_id = t.academic_year_id and s.one_off_on is null
  join course_groups g on g.id = s.group_id and g.status <> 'hidden' and not (g.status = 'waitlist' and not coalesce(g.trial, false))
  join price_plans p on p.id = g.price_plan_id and t.number <= p.term_count     -- a 5-term course has no term-6 lessons
  cross join generate_series(t.starts_on, t.ends_on, interval '1 day') d
  where t.id = p_term
    and extract(isodow from d) = s.weekday
    and not exists (select 1 from holidays h where h.school_id = t.school_id and d::date between h.starts_on and h.ends_on)
  on conflict (slot_id, lesson_date) do nothing;
  get diagnostics n = row_count;
  return n;
end $function$;
