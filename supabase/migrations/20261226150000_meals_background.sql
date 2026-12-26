-- Las comidas se calculan en el servidor: puedes salir de la app mientras tanto.
alter table public.meals
  add column status text not null default 'done' check (status in ('pending', 'done', 'failed')),
  add column detail text not null default '',
  add column error text,
  add column margin numeric not null default 1,
  add column note text,                       -- lo que escribiste, por si hay que reintentar
  add column attempts integer not null default 0,
  add column requested_at timestamptz,
  add column next_try_at timestamptz;
create index meals_pending on public.meals (next_try_at) where status = 'pending';

-- La foto solo existe mientras se calcula. Sin políticas: solo entra la función food-estimate.
create table public.meal_photos (
  meal_id uuid primary key references public.meals (id) on delete cascade,
  data text not null
);
alter table public.meal_photos enable row level security;

-- En cuanto la comida deja de estar pendiente (calculada, fallida o apuntada a mano), la foto se borra.
create function public.drop_meal_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.meal_photos where meal_id = new.id;
  return null;
end $$;
revoke execute on function public.drop_meal_photo() from public, anon, authenticated;
create trigger meals_drop_photo after update of status on public.meals
  for each row when (old.status = 'pending' and new.status <> 'pending') execute function public.drop_meal_photo();

-- Cada 5 minutos, solo si hay algo pendiente.
select cron.schedule('food-retry', '*/5 * * * *', (
  select replace(split_part(replace(command, '"action":"night"', '"action":"retry"'), 'where extract(hour', 1), '/functions/v1/daily-reminder', '/functions/v1/food-estimate')
    || 'where exists (select 1 from public.meals where status = ''pending'' and next_try_at <= now())'
  from cron.job where jobname = 'daily-reminder'
));
