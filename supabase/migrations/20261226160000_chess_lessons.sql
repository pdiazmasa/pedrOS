-- Lecciones de ajedrez hechas. El contenido va en la app (src/chess/lessons.js).
create table public.chess_lessons (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lesson integer not null check (lesson > 0),
  done_on date not null,
  primary key (user_id, lesson)
);
alter table public.chess_lessons enable row level security;
grant select, insert, update, delete on public.chess_lessons to authenticated;
grant all on public.chess_lessons to service_role;
create policy chess_lessons_own on public.chess_lessons for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
