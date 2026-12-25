-- Libros por leer y leídos.
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  author text,
  release_year integer,
  cover_url text,
  external_id text,
  status text not null default 'watchlist' check (status in ('watchlist', 'seen')),
  rating_stars smallint not null default 0 check (rating_stars between 0 and 5),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists books_user on public.books (user_id, created_at desc);
alter table public.books enable row level security;
revoke all on public.books from anon;
grant select, insert, update, delete on public.books to authenticated;
grant all on public.books to service_role;
drop policy if exists books_own on public.books;
create policy books_own on public.books for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
