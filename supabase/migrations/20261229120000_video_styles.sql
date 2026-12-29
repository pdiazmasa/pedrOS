-- Cómo edita el usuario, por estilos: la guía que lee Pedrito antes de montar y lo que va aprendiendo de sus retoques.
create table public.video_styles (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[a-z]{2,20}$'),
  guide text not null default '' check (length(guide) <= 20000),
  lessons jsonb not null default '[]' check (jsonb_typeof(lessons) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.video_styles enable row level security;
revoke all on public.video_styles from anon;
grant select, insert, update, delete on public.video_styles to authenticated;
grant all on public.video_styles to service_role;
create policy video_styles_own on public.video_styles for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
