-- 30 Nov (Alfonso: "yes" to OH-SO ED's own quiz page). A teacher's quiz for one class, in OH-SO ED's look (the subject's
-- roundel and colour). It marks itself. Published, it becomes an assignment in the class's Google Classroom with a link to
-- the quiz, and each student's mark is sent to the Classroom gradebook. One attempt per student (the teacher can reset it).
-- questions: [{ id, type: 'choice'|'multi'|'short'|'number', text, options?: [text], answer, marks, explain? }]
--   choice: answer = option index; multi: answer = [indexes]; short: answer = [accepted answers]; number: answer = { value, within }
create table if not exists quizzes (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  group_id      uuid not null references course_groups(id) on delete cascade,
  title         text not null,
  intro         text,
  questions     jsonb not null default '[]',
  status        text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  show_answers  boolean not null default true,
  due_on        date,
  coursework_id text,
  classroom_link text,
  classroom_state text,
  created_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  opened_at     timestamptz
);
create index if not exists quizzes_group on quizzes (group_id);
create table if not exists quiz_attempts (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  quiz_id       uuid not null references quizzes(id) on delete cascade,
  student_id    uuid not null references students(id) on delete cascade,
  answers       jsonb not null default '{}',
  marks         jsonb not null default '{}',
  score         numeric not null default 0,
  max_score     numeric not null default 0,
  submitted_at  timestamptz not null default now(),
  synced_at     timestamptz,
  sync_error    text,
  unique (quiz_id, student_id)
);
grant select, insert, update, delete on quizzes, quiz_attempts to app_user;
alter table quizzes enable row level security;
alter table quiz_attempts enable row level security;
drop policy if exists school_isolation on quizzes;
create policy school_isolation on quizzes to app_user using (school_id = current_school()) with check (school_id = current_school());
drop policy if exists school_isolation on quiz_attempts;
create policy school_isolation on quiz_attempts to app_user using (school_id = current_school()) with check (school_id = current_school());
