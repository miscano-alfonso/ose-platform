-- 6 Dec 2026 (Alfonso: "why are you including this course when it is not running, on the website it has waitlist"):
-- a class on the waiting list (not a trial) isn't running, so its lessons are never paid, even ones still dated from
-- before it went on the list. Same rule as RUNNING in src/lib/payroll.ts.
create or replace view teacher_term_pay with (security_invoker = true) as
  select e.school_id, e.term_id, e.teacher_id, l.name as level, count(*)::int as lessons,
         sum(lesson_pay_pence(e.group_id, e.teacher_id, e.lesson_date))::int as pay_pence
  from lesson_events e
  join course_groups g on g.id = e.group_id
  join levels l on l.id = g.level_id
  where e.status <> 'cancelled' and e.teacher_id is not null and not (g.status = 'waitlist' and not coalesce(g.trial, false))
  group by e.school_id, e.term_id, e.teacher_id, l.name;
