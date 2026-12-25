-- Compras y ventas de Trade Republic: con ellas se calcula el valor diario.
create table if not exists public.finance_trades (
  user_id uuid not null references auth.users (id) on delete cascade,
  external_id text not null,
  date date not null,
  isin text not null,
  name text not null,
  shares numeric not null,
  amount numeric(12, 2) not null,
  primary key (user_id, external_id)
);
alter table public.finance_trades enable row level security;
revoke all on public.finance_trades from anon, authenticated;
grant select on public.finance_trades to authenticated;
grant all on public.finance_trades to service_role;
create policy finance_trades_own on public.finance_trades for select to authenticated using (auth.uid() = user_id);
