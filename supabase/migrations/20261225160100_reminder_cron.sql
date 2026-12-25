-- Aviso diario a las 23:00 de Madrid. Ejecutar después de desplegar la función daily-reminder.
-- El cron va en UTC: se lanza a las 21:00 y a las 22:00, y la condición deja pasar solo
-- la que cae a las 23:00 en Madrid, tanto en verano como en invierno.
-- La clave de Authorization es la pública (anon); la que autoriza es x-cron-secret.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('daily-reminder', '0 21,22 * * *', $job$
  select net.http_post(
    url := 'https://telurhrguwrlqgtoawqu.supabase.co/functions/v1/daily-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlbHVyaHJndXdybHFndG9hd3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM1OTE3NzAsImV4cCI6MjA4OTE2Nzc3MH0.5-Lv-ONWTEW9vF6K_wh5IBreTmYs2ceQcGApwgo4xgo', 'x-cron-secret', (select cron_secret from public.push_config where id = 1)),
    body := '{"action":"send"}'::jsonb
  )
  where extract(hour from now() at time zone 'Europe/Madrid') = 23
    and (now() at time zone 'Europe/Madrid')::date >= '2027-01-01' -- el primer aviso, el 1 de enero
$job$);
