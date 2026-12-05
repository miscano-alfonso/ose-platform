-- 5 Dec 2026 (Alfonso: "give rights to teachers and admin to dismiss assignments that have been handed in late. The student's
-- work is also labelled not marked because it was late"): a late hand-in the teacher (or an admin) won't mark. It leaves the
-- marking list, the counts and the reminders; the student and parent see "Not marked: handed in late". Classroom's sync
-- never touches these columns, so it stays dismissed (and can be put back).
alter table classroom_submissions add column if not exists late_dismissed_at timestamptz;
alter table classroom_submissions add column if not exists late_dismissed_by uuid references users(id) on delete set null;

create or replace view student_assignments with (security_invoker = true) as
 SELECT s.id, s.school_id, s.student_id, c.group_id, c.title, c.due_at, c.link, c.max_points, s.points, s.state, s.late, s.turned_in_at,
    CASE
      WHEN s.state = 'turned_in'::submission_state OR (s.state = 'returned'::submission_state AND (s.points IS NOT NULL OR c.max_points IS NULL)) THEN 'submitted'::text
      WHEN c.due_at IS NOT NULL AND c.due_at < now() THEN 'overdue'::text
      ELSE 'due'::text
    END AS parent_status,
    c.one_course_id, s.link AS submission_link, c.description, c.materials, c.posted_at,
    (s.state = 'returned'::submission_state AND s.points IS NULL AND c.max_points IS NOT NULL) AS sent_back,
    s.content, s.photo_check,
    (s.state = 'turned_in'::submission_state AND s.late_dismissed_at IS NOT NULL) AS not_marked_late
   FROM classroom_submissions s JOIN classroom_coursework c ON c.id = s.coursework_id;
