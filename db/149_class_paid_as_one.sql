-- 6 Dec 2026 (Alfonso: "this class is taught as a 1:1 because there is only one student ... it will be the 1:1 rate"):
-- a class can be marked "Taught as a 1:1". Its teacher is then paid the 1:1 rate for the class's level (1:1 tutoring
-- setup, "Teacher is paid", the 45-minute rate) for each lesson instead of the level's lesson rate. One function holds the
-- rule so the pay run, Payroll, My pay and Accounts all agree.
alter table course_groups add column if not exists pay_as_one boolean not null default false;

create or replace function lesson_pay_pence(p_group uuid, p_teacher uuid, p_date date) returns integer
language sql stable as $$
  select case when g.pay_as_one then coalesce(
      (select r.teacher_pay_pence from tutoring_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.valid_from <= p_date
        order by (r.minutes = 45) desc, r.valid_from desc, (r.audience = 'enrolled') desc limit 1), std.rate)
    else std.rate end
  from course_groups g
  cross join lateral (select coalesce(
    (select r.rate_pence from pay_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.teacher_id = p_teacher and r.valid_from <= p_date order by r.valid_from desc limit 1),
    (select r.rate_pence from pay_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.teacher_id is null and r.valid_from <= p_date order by r.valid_from desc limit 1)) as rate) std
  where g.id = p_group
$$;

create or replace view teacher_term_pay with (security_invoker = true) as
  select e.school_id, e.term_id, e.teacher_id, l.name as level, count(*)::int as lessons,
         sum(lesson_pay_pence(e.group_id, e.teacher_id, e.lesson_date))::int as pay_pence
  from lesson_events e
  join course_groups g on g.id = e.group_id
  join levels l on l.id = g.level_id
  where e.status <> 'cancelled' and e.teacher_id is not null
  group by e.school_id, e.term_id, e.teacher_id, l.name;
