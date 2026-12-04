create table if not exists notes (
  id text primary key,
  project_id text references projects (id),
  task_id text,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null
);
