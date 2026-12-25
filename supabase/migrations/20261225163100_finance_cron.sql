-- Finanzas cada mañana. Ejecutar después de desplegar la función finance-sync.
select cron.schedule('finance-sync', '40 6 * * *', $job$
  select net.http_post(
    url := 'https://telurhrguwrlqgtoawqu.supabase.co/functions/v1/finance-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlbHVyaHJndXdybHFndG9hd3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM1OTE3NzAsImV4cCI6MjA4OTE2Nzc3MH0.5-Lv-ONWTEW9vF6K_wh5IBreTmYs2ceQcGApwgo4xgo', 'x-cron-secret', (select cron_secret from public.push_config where id = 1)),
    body := '{"action":"sync"}'::jsonb
  )
$job$);
