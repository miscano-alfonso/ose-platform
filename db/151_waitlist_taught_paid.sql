-- 6 Dec 2026: as 150, but a lesson of a waiting-list class that was actually taught (Meet joined) is still paid
-- (Rachel's invoice for Term 1 has 1 KS3 lesson from a class that then went on the waiting list). Same rule as RUNNING.
create or replace view teacher_term_pay with (security_invoker = true) as
  select e.school_id, e.term_id, e.teacher_id, l.name as level, count(*)::int as lessons,
         sum(lesson_pay_pence(e.group_id, e.teacher_id, e.lesson_date))::int as pay_pence
  from lesson_events e
  join course_groups g on g.id = e.group_id
  join levels l on l.id = g.level_id
  where e.status <> 'cancelled' and e.teacher_id is not null
    and (e.status = 'taught' or not (g.status = 'waitlist' and not coalesce(g.trial, false)))
  group by e.school_id, e.term_id, e.teacher_id, l.name;
