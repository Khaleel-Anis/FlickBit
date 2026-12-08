-- v0.9: guest-owned server-authoritative screenings. Apply after 001.
begin;
create table if not exists public.screening_sessions (
  id uuid primary key,
  player_hash text not null check (length(player_hash)=64),
  mode text not null check (mode in ('daily','free')),
  screening_date date not null,
  request_id uuid not null,
  revision integer not null default 0 check (revision>=0),
  state jsonb not null check (jsonb_typeof(state)='object'),
  created_at timestamptz not null default now(),
  unique (player_hash, request_id)
);
create unique index if not exists screening_one_daily on public.screening_sessions(player_hash,screening_date) where mode='daily';
create index if not exists screening_recent_free on public.screening_sessions(player_hash,created_at desc) where mode='free';
alter table public.screening_sessions enable row level security;
revoke all on public.screening_sessions from public, anon, authenticated, service_role;
grant select, insert, update on public.screening_sessions to service_role;
commit;
