-- 30 Nov (Alfonso: "can the assistant have a chat history?"): each person's Assistant conversations, so they can reopen and
-- carry one on. Only the person who had the chat sees it (the site checks user_id; the school's RLS keeps schools apart).
create table if not exists assistant_chats (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  area        text not null check (area in ('admin', 'teacher')),
  title       text not null,
  messages    jsonb not null default '[]',
  proposals   jsonb not null default '[]',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists assistant_chats_user on assistant_chats (user_id, area, updated_at desc);
grant select, insert, update, delete on assistant_chats to app_user;
alter table assistant_chats enable row level security;
drop policy if exists school_isolation on assistant_chats;
create policy school_isolation on assistant_chats to app_user using (school_id = current_school()) with check (school_id = current_school());
