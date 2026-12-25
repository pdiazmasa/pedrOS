-- Lo que comes: una fila por comida. Los totales del día se calculan sumando.
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  name text not null check (char_length(name) between 1 and 80),
  kcal integer not null check (kcal between 0 and 10000),
  protein_g integer not null default 0 check (protein_g between 0 and 1000),
  created_at timestamptz not null default now()
);
create index meals_user_date on public.meals (user_id, log_date);
alter table public.meals enable row level security;
create policy meals_own on public.meals for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
