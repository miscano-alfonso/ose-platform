-- 3 Dec 2026 (Alfonso): whiteboards. Teachers (signed in) keep boards in subject folders and their own folders; guests
-- (no account) make boards tied to their browser, deleted 30 days after the last change. Any board can be shared by a
-- "can view" and/or "can edit" link that the owner switches on and off. A board's content is one JSON document.
create table if not exists wb_folders (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  owner_user_id uuid references users(id) on delete cascade,
  owner_guest   text,
  name          text not null check (length(name) between 1 and 80),
  created_at    timestamptz not null default now(),
  check ((owner_user_id is null) <> (owner_guest is null))
);
create index if not exists wb_folders_owner on wb_folders (school_id, owner_user_id, owner_guest);

create table if not exists whiteboards (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  owner_user_id uuid references users(id) on delete cascade,
  owner_guest   text,
  folder_id     uuid references wb_folders(id) on delete set null,
  subject_id    uuid references subjects(id) on delete set null,
  title         text not null default 'Untitled board' check (length(title) between 1 and 120),
  data          jsonb not null default '{"els":[],"frames":[]}',
  version       integer not null default 1,
  view_token    text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  edit_token    text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  view_on       boolean not null default false,
  edit_on       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check ((owner_user_id is null) <> (owner_guest is null))
);
create index if not exists whiteboards_owner on whiteboards (school_id, owner_user_id, owner_guest, updated_at desc);

grant select, insert, update, delete on wb_folders, whiteboards to app_user;
alter table wb_folders enable row level security;
alter table whiteboards enable row level security;
drop policy if exists school_isolation on wb_folders;
create policy school_isolation on wb_folders to app_user using (school_id = current_school()) with check (school_id = current_school());
drop policy if exists school_isolation on whiteboards;
create policy school_isolation on whiteboards to app_user using (school_id = current_school()) with check (school_id = current_school());
