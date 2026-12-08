-- FlickBit v0.8: immutable daily questions plus independently inserted movie candidates.
begin;
create table if not exists public.daily_challenges (
  challenge_date date not null,
  question_version text not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) = 7),
  created_at timestamptz not null default now(),
  primary key (challenge_date, question_version)
);
create table if not exists public.validated_answers (
  challenge_date date not null,
  question_version text not null,
  question_id text not null,
  movie_id bigint not null check (movie_id > 0),
  movie jsonb not null check (jsonb_typeof(movie) = 'object'),
  created_at timestamptz not null default now(),
  primary key (challenge_date, question_version, question_id, movie_id),
  foreign key (challenge_date, question_version) references public.daily_challenges (challenge_date, question_version) on delete cascade
);
alter table public.daily_challenges enable row level security;
alter table public.validated_answers enable row level security;
revoke all on public.daily_challenges, public.validated_answers from public, anon, authenticated, service_role;
grant select, insert on public.daily_challenges, public.validated_answers to service_role;
commit;
