create table if not exists settings (
  id smallint primary key default 1 check (id = 1),
  model text not null
);

create table if not exists projects (
  id text primary key,
  name text not null,
  thesis text not null,
  logo text,
  slot integer not null,
  sort_order integer not null,
  created_at timestamptz not null,
  archived boolean not null default false
);

create table if not exists days (
  date date primary key,
  phase text not null check (phase in ('center', 'plan', 'brief', 'today', 'review', 'reveal', 'closed')),
  started_at timestamptz not null,
  closed_at timestamptz,
  project_order text[] not null default '{}',
  cursor_pos integer not null default 0,
  skipped boolean not null default false,
  score_delta double precision,
  score_headline text,
  score_rationale text,
  score_source text check (score_source in ('claude', 'local')),
  score_model text,
  score_at timestamptz
);

create table if not exists project_days (
  date date not null references days (date) on delete cascade,
  project_id text not null references projects (id),
  working boolean,
  urgency smallint,
  difficulty smallint,
  morning text not null default '',
  night text not null default '',
  planning smallint,
  alignment smallint,
  satisfaction smallint,
  read_yesterday boolean not null default false,
  primary key (date, project_id)
);

create table if not exists tasks (
  date date not null references days (date) on delete cascade,
  id text not null,
  sort_order integer not null,
  project_id text not null references projects (id),
  title text not null,
  difficulty smallint not null,
  done boolean not null default false,
  created_on date not null,
  fate text check (fate in ('carry', 'drop')),
  primary key (date, id)
);

create table if not exists backlog (
  id text primary key,
  sort_order integer not null,
  project_id text not null references projects (id),
  title text not null,
  difficulty smallint not null,
  created_on date not null
);
