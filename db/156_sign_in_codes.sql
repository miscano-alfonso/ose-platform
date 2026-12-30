-- 30 Dec (Alfonso: "can we use the code, and not the emailed link"): parents, students and teachers sign in with a 6-digit
-- code emailed to them. A code works once, for 10 minutes, and is dropped after 5 wrong tries. Only a keyed hash is kept.
create table if not exists sign_in_codes (
  id          uuid primary key,
  school_id   uuid not null references schools(id) on delete cascade,
  email       citext not null,
  kind        text not null check (kind in ('family', 'staff')),
  parent_id   uuid references parents(id) on delete cascade,
  student_id  uuid references students(id) on delete cascade,
  user_id     uuid references users(id) on delete cascade,
  code_hash   text not null,
  attempts    integer not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index if not exists sign_in_codes_email on sign_in_codes (school_id, email, kind, created_at desc);
grant select, insert, update, delete on sign_in_codes to app_user;
alter table sign_in_codes enable row level security;
drop policy if exists school_isolation on sign_in_codes;
create policy school_isolation on sign_in_codes to app_user using (school_id = current_school()) with check (school_id = current_school());
