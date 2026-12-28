-- Proyectos del editor de vídeo. Los vídeos no se suben: aquí solo va la edición (y, por ahora, las medidas de la prueba).
create table public.video_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index video_projects_user on public.video_projects (user_id, updated_at desc);
alter table public.video_projects enable row level security;
grant select, insert, update, delete on public.video_projects to authenticated;
grant all on public.video_projects to service_role;
create policy video_projects_own on public.video_projects for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
