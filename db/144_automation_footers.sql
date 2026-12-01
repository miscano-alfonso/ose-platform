-- 1 Dec (Alfonso: "footer options to tick ... this is an automated email, please let us know if information is wrong"):
-- lines the school can tick to add to the end of each automatic email.
alter table automations add column if not exists footer text[] not null default '{}';
