-- 30 Nov (Alfonso: "yes" to all four quiz ideas):
--  1. one question at a time (like slides), the teacher's choice per quiz (on by default);
--  4. quiz marks count in reports: the report's average (and so the suggested Progress band) includes the class's quizzes
--     done in the round's dates. A quiz that also sent its mark to Classroom is counted once (the quiz, not the Classroom copy).
alter table quizzes add column if not exists one_at_a_time boolean not null default true;

create or replace view report_lines with (security_invoker = true) as
  select r.id, r.school_id, r.cycle_id, r.student_id, r.group_id, l.name as level, sj.name as subject,
         m.avg_pct, m.marked,
         coalesce(r.progress_override, progress_score(r.school_id, m.avg_pct)) as progress,
         r.effort, r.working_grade, r.predicted_grade, r.comment, r.status
  from report_entries r
  join report_cycles c on c.id = r.cycle_id
  left join terms t on t.id = c.term_id
  join course_groups g on g.id = r.group_id
  join levels l on l.id = g.level_id
  join subjects sj on sj.id = g.subject_id
  left join lateral (
    select round(avg(x.pct), 1) as avg_pct, count(*)::int as marked from (
      select cs.points / cw.max_points * 100 as pct
      from classroom_submissions cs join classroom_coursework cw on cw.id = cs.coursework_id
      where cw.group_id = r.group_id and cs.student_id = r.student_id and cs.state = 'returned'
        and cs.points is not null and cw.max_points is not null and cs.graded_at::date between c.marks_from and c.marks_to
        and not outside_round(cw.title, t.number)
        and not exists (select 1 from quizzes z where z.coursework_id = cw.coursework_id)
      union all
      select a.score / a.max_score * 100
      from quiz_attempts a join quizzes z on z.id = a.quiz_id
      where z.group_id = r.group_id and a.student_id = r.student_id and a.max_score > 0
        and (a.submitted_at at time zone 'Europe/London')::date between c.marks_from and c.marks_to
        and not outside_round(z.title, t.number)
    ) x
  ) m on true;
