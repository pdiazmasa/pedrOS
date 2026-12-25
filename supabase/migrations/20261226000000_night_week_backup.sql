-- Aviso de la noche con lo que falta, resumen del domingo y copia de seguridad semanal.
-- Ejecutar después de desplegar las funciones daily-reminder y backup.
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;
-- Sin políticas: a este almacén solo entra la función backup.

-- El aviso diario ya existía: solo cambia lo que pide.
select cron.alter_job(jobid, command := replace(command, '"action":"send"', '"action":"night"')) from cron.job where jobname = 'daily-reminder';

-- Domingos a las 21:00 de Madrid, desde el 7 de enero (el cron va en UTC).
select cron.schedule('weekly-summary', '0 19,20 * * 0', (
  select replace(replace(command, '"action":"night"', '"action":"week"'), ') = 23', ') = 21') from cron.job where jobname = 'daily-reminder'
));

-- Domingos de madrugada.
select cron.schedule('weekly-backup', '15 3 * * 0', (
  select replace(split_part(replace(command, '"action":"night"', '"action":"save"'), 'where extract(hour', 1), '/functions/v1/daily-reminder', '/functions/v1/backup')
  from cron.job where jobname = 'daily-reminder'
));

-- Pueden tardar más de los 5 segundos que espera por defecto.
select cron.alter_job(jobid, command := replace(command, '::jsonb', '::jsonb, timeout_milliseconds := 60000'))
from cron.job where jobname in ('daily-reminder', 'weekly-summary', 'weekly-backup');
