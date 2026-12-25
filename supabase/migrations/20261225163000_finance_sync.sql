-- Finanzas automáticas: Indexa cada mañana y CSV de Trade Republic.
alter table public.finance_investments add column if not exists source text;
alter table public.finance_transactions add column if not exists external_id text;
create unique index if not exists finance_transactions_external on public.finance_transactions (user_id, external_id) where external_id is not null;

-- Dueño de las conexiones y clave con la que el atajo del iPhone manda el CSV.
create table if not exists public.finance_settings (
  id integer primary key check (id = 1),
  user_id uuid not null references auth.users (id) on delete cascade,
  import_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
alter table public.finance_settings enable row level security;
revoke all on public.finance_settings from anon, authenticated;
grant select on public.finance_settings to authenticated;
grant all on public.finance_settings to service_role;
create policy finance_settings_own on public.finance_settings for select to authenticated using (auth.uid() = user_id);
insert into public.finance_settings (id, user_id) select 1, id from auth.users order by created_at limit 1 on conflict (id) do nothing;
