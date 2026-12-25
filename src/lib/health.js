/** Acceso a los datos de entrenamiento, peso y calorías. RLS limita cada consulta al usuario. */
import { supabase } from '../supabaseClient'

import { fetchAll, unwrap, userId } from './db'
import { addDays } from './dates'

export async function loadGym() {
  const [sessions, sets, routines] = await Promise.all([
    fetchAll(() => supabase.from('gym_sessions').select('*').order('session_date').order('id')),
    fetchAll(() => supabase.from('gym_sets').select('*').order('created_at').order('id')),
    unwrap(supabase.from('gym_routines').select('routine, exercises')),
  ])
  return { sessions, sets, routines: Object.fromEntries(routines.map((r) => [r.routine, r.exercises])) }
}

export async function saveSession(session) {
  return unwrap(
    supabase
      .from('gym_sessions')
      .upsert({ user_id: await userId(), ...session }, { onConflict: 'user_id,session_date,kind' })
      .select()
      .single()
  )
}

export const deleteSession = (id) => unwrap(supabase.from('gym_sessions').delete().eq('id', id))

export async function saveSet(set) {
  return unwrap(
    supabase
      .from('gym_sets')
      .upsert({ user_id: await userId(), ...set }, { onConflict: 'session_id,exercise,set_index' })
      .select()
      .single()
  )
}

export const deleteSet = (id) => unwrap(supabase.from('gym_sets').delete().eq('id', id))

export async function saveRoutine(routine, exercises) {
  return unwrap(
    supabase
      .from('gym_routines')
      .upsert({ user_id: await userId(), routine, exercises }, { onConflict: 'user_id,routine' })
  )
}

export const loadDays = () => fetchAll(() => supabase.from('daily_log').select('*').order('log_date'))

/** Guarda solo los campos indicados; el resto del día no se toca. */
export async function saveDay(date, fields) {
  return unwrap(
    supabase
      .from('daily_log')
      .upsert({ user_id: await userId(), log_date: date, ...fields }, { onConflict: 'user_id,log_date' })
      .select()
      .single()
  )
}

/** Lo de un día y los entrenos recientes, para la pantalla de Hoy. */
export async function loadDay(date) {
  const [days, sessions, lastWeight] = await Promise.all([
    unwrap(supabase.from('daily_log').select('*').eq('log_date', date)),
    unwrap(supabase.from('gym_sessions').select('*, gym_sets(id)').gte('session_date', addDays(date, -60)).order('session_date')),
    unwrap(supabase.from('daily_log').select('weight_kg').not('weight_kg', 'is', null).lt('log_date', date).order('log_date', { ascending: false }).limit(1)),
  ])
  return { day: days[0] ?? null, sessions, lastWeight: lastWeight[0]?.weight_kg ?? null }
}
