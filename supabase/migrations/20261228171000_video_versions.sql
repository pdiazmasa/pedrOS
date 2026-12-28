-- `rev` sube con cada cambio: así el editor sabe si alguien (tú en otro dispositivo, o la IA) lo ha tocado.
alter table public.video_projects add column rev integer not null default 1;

-- Versiones anteriores, para poder volver atrás. Una cada 10 minutos como mucho, y las 30 últimas.
create table public.video_versions (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.video_projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rev integer not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index video_versions_project on public.video_versions (project_id, id desc);
create index video_versions_user on public.video_versions (user_id);
alter table public.video_versions enable row level security;
grant select on public.video_versions to authenticated;
grant all on public.video_versions to service_role;
create policy video_versions_own on public.video_versions for select to authenticated using ((select auth.uid()) = user_id);

create function public.video_project_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.data is distinct from old.data then
    new.rev := old.rev + 1;
    -- Los cambios de la IA (sin sesión) guardan siempre la versión anterior.
    if auth.uid() is null or not exists (select 1 from public.video_versions where project_id = old.id and created_at > now() - interval '10 minutes') then
      insert into public.video_versions (project_id, user_id, rev, data) values (old.id, old.user_id, old.rev, old.data);
      delete from public.video_versions where project_id = old.id and id not in (select id from public.video_versions where project_id = old.id order by id desc limit 30);
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.video_project_changed() from public, anon, authenticated;
create trigger video_projects_changed before update on public.video_projects for each row execute function public.video_project_changed();

-- El editor se entera al momento de los cambios hechos desde fuera.
alter publication supabase_realtime add table public.video_projects;
