-- 6 Dec 2026 (Alfonso: "can we have ability to override a particular rate for a course a teacher is paid"): a class can
-- have its own pay per lesson. It wins over everything else (the teacher's own rate, the level's rate and "Taught as a
-- 1:1"). It applies to every lesson of the class not yet in an approved pay run. Empty = the usual rules.
alter table course_groups add column if not exists pay_rate_pence integer check (pay_rate_pence is null or pay_rate_pence >= 0);

create or replace function lesson_pay_pence(p_group uuid, p_teacher uuid, p_date date) returns integer
language sql stable as $$
  select case when g.pay_rate_pence is not null then g.pay_rate_pence
    when g.pay_as_one then coalesce(
      (select r.teacher_pay_pence from tutoring_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.valid_from <= p_date
        order by (r.minutes = 45) desc, r.valid_from desc, (r.audience = 'enrolled') desc limit 1), std.rate)
    else std.rate end
  from course_groups g
  cross join lateral (select coalesce(
    (select r.rate_pence from pay_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.teacher_id = p_teacher and r.valid_from <= p_date order by r.valid_from desc limit 1),
    (select r.rate_pence from pay_rates r where r.school_id = g.school_id and r.level_id = g.level_id and r.teacher_id is null and r.valid_from <= p_date order by r.valid_from desc limit 1)) as rate) std
  where g.id = p_group
$$;
