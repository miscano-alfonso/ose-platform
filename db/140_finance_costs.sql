-- 29 Nov (Alfonso): Finance → Accounts. A page for the accountant: income, teacher costs, other costs, profit and
-- estimated Corporation Tax by month across the company's financial year. Teacher pay and income come from what the
-- site already records; everything else the company pays for (software, card fees, insurance, the accountant...) is
-- entered here by hand, once or as a monthly cost.
create table if not exists finance_costs (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references schools(id) on delete cascade,
  spent_on     date not null,
  category     text not null,
  description  text not null,
  amount_pence integer not null check (amount_pence >= 0),
  repeats      text not null default 'once' check (repeats in ('once', 'monthly')),
  ends_on      date,
  created_by   uuid references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists finance_costs_school on finance_costs (school_id, spent_on);
grant select, insert, update, delete on finance_costs to app_user;
alter table finance_costs enable row level security;
drop policy if exists school_isolation on finance_costs;
create policy school_isolation on finance_costs to app_user using (school_id = current_school()) with check (school_id = current_school());
