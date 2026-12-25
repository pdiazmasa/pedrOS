-- Gimnasio nuevo, seguimiento diario y aviso de las 23:00.
-- No borra nada: gym_logs y gym_exercises se conservan como copia del módulo anterior.

create table if not exists public.gym_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_date date not null,
  kind text not null check (kind in ('strength', 'cardio')),
  routine text check (routine in ('push', 'pull', 'legs')),
  distance_km numeric(6, 2) check (distance_km > 0),
  duration_s integer check (duration_s > 0),
  created_at timestamptz not null default now(),
  unique (user_id, session_date, kind),
  check (kind = 'strength' or (distance_km is not null and duration_s is not null))
);

create table if not exists public.gym_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null references public.gym_sessions (id) on delete cascade,
  exercise text not null,
  set_index integer not null check (set_index > 0),
  weight_kg numeric(6, 2) not null check (weight_kg >= 0),
  reps integer not null check (reps between 1 and 100),
  created_at timestamptz not null default now(),
  unique (session_id, exercise, set_index)
);

create table if not exists public.gym_routines (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine text not null check (routine in ('push', 'pull', 'legs')),
  exercises text[] not null,
  primary key (user_id, routine)
);

create table if not exists public.daily_log (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date date not null,
  weight_kg numeric(5, 2) check (weight_kg between 20 and 400),
  kcal_in integer check (kcal_in between 0 and 20000),
  kcal_out integer check (kcal_out between 0 and 20000),
  went_gym boolean,
  primary key (user_id, log_date)
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Claves del aviso. Sin políticas ni permisos: solo la función daily-reminder puede leerla.
create table if not exists public.push_config (
  id integer primary key check (id = 1),
  vapid_public text,
  vapid_private text,
  cron_secret text not null
);

alter table public.gym_sessions enable row level security;
alter table public.gym_sets enable row level security;
alter table public.gym_routines enable row level security;
alter table public.daily_log enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
grant select, insert, update, delete on public.gym_sessions, public.gym_sets, public.gym_routines, public.daily_log, public.push_subscriptions to authenticated;
grant all on public.gym_sessions, public.gym_sets, public.gym_routines, public.daily_log, public.push_subscriptions, public.push_config to service_role;

create policy gym_sessions_own on public.gym_sessions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy gym_sets_own on public.gym_sets for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id and exists (select 1 from public.gym_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy gym_routines_own on public.gym_routines for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy daily_log_own on public.daily_log for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into public.push_config (id, cron_secret)
values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

-- Historial anterior: cada marca pasa a ser una serie.
with map (old_name, exercise, day) as (
  values
    ('Press banca (barra)', 'press-banca', 'push'),
    ('Press banca (mancuerna)', 'press-banca-mancuernas', 'push'),
    ('Press inclinado (barra)', 'press-inclinado', 'push'),
    ('Press inclinado (mancuerna)', 'press-inclinado-mancuernas', 'push'),
    ('Press declinado (barra)', 'press-declinado', 'push'),
    ('Press declinado (mancuerna)', 'press-declinado', 'push'),
    ('Press convergente (máquina)', 'press-maquina', 'push'),
    ('Press horizontal (máquina)', 'press-maquina', 'push'),
    ('Press inclinado (máquina)', 'press-maquina', 'push'),
    ('Contractora / Mariposa (máquina)', 'contractora', 'push'),
    ('Contractora de pecho (máquina)', 'contractora', 'push'),
    ('Aperturas planas (mancuerna)', 'aperturas', 'push'),
    ('Aperturas inclinadas (mancuerna)', 'aperturas', 'push'),
    ('Aperturas declinadas (mancuerna)', 'aperturas', 'push'),
    ('Cruce de poleas alto', 'cruce-poleas', 'push'),
    ('Cruce de poleas medio', 'cruce-poleas', 'push'),
    ('Cruce de poleas bajo', 'cruce-poleas', 'push'),
    ('Cruce unilateral (polea)', 'cruce-poleas', 'push'),
    ('Press militar (barra)', 'press-militar', 'push'),
    ('Press militar (mancuerna)', 'press-militar-mancuernas', 'push'),
    ('Press Arnold (mancuerna)', 'press-militar-mancuernas', 'push'),
    ('Elevaciones laterales (mancuerna)', 'elevaciones-laterales', 'push'),
    ('Elevaciones laterales inclinadas', 'elevaciones-laterales', 'push'),
    ('Elevaciones laterales (polea)', 'elevaciones-laterales-polea', 'push'),
    ('Elevaciones frontales (mancuerna)', 'elevaciones-frontales', 'push'),
    ('Elevaciones frontales (barra)', 'elevaciones-frontales', 'push'),
    ('Fondos en paralelas', 'fondos', 'push'),
    ('Fondos asistidos (máquina)', 'fondos-asistidos', 'push'),
    ('Fondos asistidos tríceps (máquina)', 'fondos-asistidos', 'push'),
    ('Jalón tríceps cuerda', 'triceps-cuerda', 'push'),
    ('Jalón tríceps cuerda (polea)', 'triceps-cuerda', 'push'),
    ('Jalón tríceps (barra recta)', 'triceps-barra', 'push'),
    ('Jalón tríceps (polea)', 'triceps-barra', 'push'),
    ('Jalón tríceps unilateral', 'triceps-unilateral', 'push'),
    ('Extensión tríceps unilateral (polea arriba)', 'triceps-unilateral', 'push'),
    ('Patada de tríceps (polea)', 'triceps-unilateral', 'push'),
    ('Patada de tríceps (mancuerna)', 'triceps-unilateral', 'push'),
    ('Extensión de tríceps por encima (mancuerna)', 'triceps-tras-nuca', 'push'),
    ('Extensión de tríceps por encima (polea)', 'triceps-tras-nuca', 'push'),
    ('Press francés (barra Z)', 'press-frances', 'push'),
    ('Press francés (mancuerna)', 'press-frances', 'push'),
    ('Jalón al pecho (polea)', 'jalon-pecho', 'pull'),
    ('Jalón tras nuca', 'jalon-pecho', 'pull'),
    ('Jalón agarre supino', 'jalon-pecho', 'pull'),
    ('Jalón agarre estrecho (polea)', 'jalon-estrecho', 'pull'),
    ('Jalón agarre estrecho', 'jalon-estrecho', 'pull'),
    ('Jalón unilateral (polea)', 'jalon-unilateral', 'pull'),
    ('Remo con barra', 'remo-barra', 'pull'),
    ('Remo T-bar', 'remo-barra', 'pull'),
    ('Remo unilateral (mancuerna)', 'remo-mancuerna', 'pull'),
    ('Remo sentado (polea)', 'remo-polea', 'pull'),
    ('Remo agarre estrecho (polea)', 'remo-polea', 'pull'),
    ('Remo en máquina', 'remo-maquina', 'pull'),
    ('Remo Hammer (máquina)', 'remo-maquina', 'pull'),
    ('Remo pecho apoyado (máquina)', 'remo-maquina', 'pull'),
    ('Pullover en polea', 'pullover', 'pull'),
    ('Pulldown brazos rectos (polea)', 'pullover', 'pull'),
    ('Pullover (máquina)', 'pullover', 'pull'),
    ('Pullover (mancuerna)', 'pullover', 'pull'),
    ('Face pull', 'face-pull', 'pull'),
    ('Face pull (polea)', 'face-pull', 'pull'),
    ('Pájaros (mancuerna)', 'pajaros', 'pull'),
    ('Reverse fly (polea)', 'pajaros', 'pull'),
    ('Remo al mentón (barra)', 'remo-menton', 'pull'),
    ('Remo al mentón (polea)', 'remo-menton', 'pull'),
    ('Curl bíceps (barra)', 'curl-barra', 'pull'),
    ('Curl bíceps (barra recta)', 'curl-barra', 'pull'),
    ('Curl bíceps (barra Z)', 'curl-barra', 'pull'),
    ('Curl alterno (mancuerna)', 'curl-mancuernas', 'pull'),
    ('Curl inclinado (mancuerna)', 'curl-mancuernas', 'pull'),
    ('Curl concentrado (mancuerna)', 'curl-mancuernas', 'pull'),
    ('Curl concentrado', 'curl-mancuernas', 'pull'),
    ('Curl spider', 'curl-mancuernas', 'pull'),
    ('Curl martillo (mancuerna)', 'curl-martillo', 'pull'),
    ('Curl martillo', 'curl-martillo', 'pull'),
    ('Curl predicador (barra Z)', 'curl-predicador', 'pull'),
    ('Curl predicador (barra)', 'curl-predicador', 'pull'),
    ('Curl predicador (máquina)', 'curl-predicador', 'pull'),
    ('Curl en polea baja', 'curl-polea', 'pull'),
    ('Curl en polea alta', 'curl-polea', 'pull'),
    ('Curl unilateral en polea', 'curl-polea', 'pull'),
    ('Curl de muñeca (barra)', 'antebrazo', 'pull'),
    ('Curl inverso (barra)', 'antebrazo', 'pull'),
    ('Curl inverso (mancuerna)', 'antebrazo', 'pull'),
    ('Sentadilla (barra)', 'sentadilla', 'legs'),
    ('Sentadilla frontal (barra)', 'sentadilla-frontal', 'legs'),
    ('Sentadilla frontal', 'sentadilla-frontal', 'legs'),
    ('Sentadilla Hack (máquina)', 'hack', 'legs'),
    ('Sissy squat', 'hack', 'legs'),
    ('Prensa inclinada (máquina)', 'prensa', 'legs'),
    ('Prensa inclinada', 'prensa', 'legs'),
    ('Prensa horizontal', 'prensa', 'legs'),
    ('Prensa horizontal (máquina)', 'prensa', 'legs'),
    ('Extensión de cuádriceps', 'extension-cuadriceps', 'legs'),
    ('Extensión de cuádriceps (máquina)', 'extension-cuadriceps', 'legs'),
    ('Zancadas (mancuerna)', 'zancadas', 'legs'),
    ('Zancadas', 'zancadas', 'legs'),
    ('Zancadas caminando', 'zancadas', 'legs'),
    ('Step-up (mancuerna)', 'zancadas', 'legs'),
    ('Step-up', 'zancadas', 'legs'),
    ('Split búlgaro (mancuerna)', 'bulgara', 'legs'),
    ('Split búlgaro', 'bulgara', 'legs'),
    ('Aductores (máquina)', 'aductores', 'legs'),
    ('Peso muerto rumano (barra)', 'peso-muerto-rumano', 'legs'),
    ('Peso muerto rumano (mancuerna)', 'peso-muerto-rumano', 'legs'),
    ('Buenos días', 'peso-muerto-rumano', 'legs'),
    ('Buenos días (barra)', 'peso-muerto-rumano', 'legs'),
    ('Curl femoral tumbado (máquina)', 'curl-femoral', 'legs'),
    ('Curl femoral sentado (máquina)', 'curl-femoral', 'legs'),
    ('Curl femoral tumbado', 'curl-femoral', 'legs'),
    ('Curl femoral sentado', 'curl-femoral', 'legs'),
    ('Curl femoral unilateral', 'curl-femoral', 'legs'),
    ('Hip thrust (barra)', 'hip-thrust', 'legs'),
    ('Hip thrust (máquina)', 'hip-thrust', 'legs'),
    ('Patada de glúteo (polea)', 'hip-thrust', 'legs'),
    ('Patada de glúteo (máquina)', 'hip-thrust', 'legs'),
    ('Abductores (máquina)', 'abductores', 'legs'),
    ('Elevación de gemelos de pie (máquina)', 'gemelos', 'legs'),
    ('Elevación de gemelos sentado (máquina)', 'gemelos', 'legs'),
    ('Gemelos de pie', 'gemelos', 'legs'),
    ('Gemelos sentado', 'gemelos', 'legs'),
    ('Gemelos en prensa', 'gemelos', 'legs')
), old as (
  select l.user_id, l.workout_date, l.weight_kg, l.reps, m.exercise, m.day
  from public.gym_logs l
  join public.gym_exercises e on e.id = l.exercise_id
  join map m on m.old_name = e.name
), new_sessions as (
  insert into public.gym_sessions (user_id, session_date, kind, routine)
  select user_id, workout_date, 'strength', mode() within group (order by day)
  from old group by user_id, workout_date
  on conflict (user_id, session_date, kind) do nothing
  returning id, user_id, session_date
)
insert into public.gym_sets (user_id, session_id, exercise, set_index, weight_kg, reps)
select o.user_id, s.id, o.exercise,
  row_number() over (partition by s.id, o.exercise order by o.weight_kg, o.reps),
  o.weight_kg, o.reps
from old o
join new_sessions s on s.user_id = o.user_id and s.session_date = o.workout_date;

-- Biblia: lecturas completadas.
create table if not exists public.bible_readings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reading_id text not null,
  read_on date not null,
  primary key (user_id, reading_id)
);
alter table public.bible_readings enable row level security;
grant select, insert, update, delete on public.bible_readings to authenticated;
grant all on public.bible_readings to service_role;
create policy bible_readings_own on public.bible_readings for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
