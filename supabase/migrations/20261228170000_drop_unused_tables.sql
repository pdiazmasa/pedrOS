-- Tablas de módulos que ya no existen. Sin cascade: si algo dependiera de ellas, fallaría en vez de borrarlo.
drop table public.contact_trello_cards, public.contact_events, public.events, public.contacts,
  public.trellos_cards, public.trellos_columns, public.trellos_boards, public.calendars, public.notes,
  public.vault_entries, public.vault_folders, public.vault_master,
  public.finance_transactions, public.finance_category_rules, public.finance_history,
  public.gym_logs, public.gym_exercises,
  backup.finance_movements_20261225, backup.finance_transactions_20261225;
drop function public.set_updated_at();
drop function public.set_updated_at_gym();
