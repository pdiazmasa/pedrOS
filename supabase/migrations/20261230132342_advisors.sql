-- Avisos de Supabase: funciones con ruta fija, nadie puede llamar por la API a la que bloquea registros, y permisos que se calculan una vez por consulta.
alter function public.block_new_signups() set search_path = '';
alter function public.set_media_items_updated_at() set search_path = '';
alter function public.set_updated_at_media() set search_path = '';
alter function public.normalize_media_title() set search_path = '';
revoke execute on function public.block_new_signups() from public, anon, authenticated;

-- Era idéntica a media_items_own.
drop policy if exists media_items_owner_all on public.media_items;

alter policy own_chronopath on public.chronopath_data using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy media_items_own on public.media_items using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy own_investments on public.finance_investments using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy own_movements on public.finance_movements using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy own_subscriptions on public.finance_subscriptions using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy gym_sessions_own on public.gym_sessions using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy gym_sets_own on public.gym_sets using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.gym_sessions s where s.id = gym_sets.session_id and s.user_id = (select auth.uid())));
alter policy gym_routines_own on public.gym_routines using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy daily_log_own on public.daily_log using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy push_subscriptions_own on public.push_subscriptions using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy bible_readings_own on public.bible_readings using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy finance_settings_own on public.finance_settings using ((select auth.uid()) = user_id);
alter policy finance_trades_own on public.finance_trades using ((select auth.uid()) = user_id);
alter policy books_own on public.books using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
