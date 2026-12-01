alter table projects add column if not exists description text not null default '';
alter table projects drop column if exists logo;
