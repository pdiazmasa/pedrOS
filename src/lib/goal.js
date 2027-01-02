/** Objetivo de peso. Se guarda en tu cuenta, así que sale en todos tus dispositivos. */
import { supabase } from '../supabaseClient'
import { addDays, fromISO, toISO } from './dates'

export const MAX_RATE = 0.01 // más del 1 % del peso por semana es demasiado rápido

export const daysBetween = (from, to) => Math.round((fromISO(to) - fromISO(from)) / 86400000)
export const weeklyRate = (from, to, start, end) => ((from - to) / Math.max(1, daysBetween(start, end))) * 7

/** { goal: { name, weight, date, from: { weight, date } } | null } */
export async function loadGoal() {
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  return { goal: data.user.user_metadata?.weight_goal ?? null }
}

export async function saveGoal(goal) {
  const { error } = await supabase.auth.updateUser({ data: { weight_goal: goal } })
  if (error) throw error
}

/** De dónde parte el objetivo: el primer peso apuntado desde que lo pusiste. `points`: [{ date, weight }] en orden. */
export const startOf = (goal, points) => points.find((p) => p.date >= goal.from.date) ?? goal.from

/** Peso al que llegarías en `date` siguiendo como en las últimas 4 semanas, o null si aún hay pocos datos. */
export function projectWeight(points, date, today = toISO()) {
  const recent = points.filter((p) => p.date >= addDays(today, -28))
  if (recent.length < 5 || daysBetween(recent[0].date, recent.at(-1).date) < 14) return null
  const xs = recent.map((p) => daysBetween(recent[0].date, p.date))
  const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length
  const [mx, my] = [mean(xs), mean(recent.map((p) => p.weight))]
  const slope = xs.reduce((sum, x, i) => sum + (x - mx) * (recent[i].weight - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
  return my + slope * (daysBetween(recent[0].date, date) - mx)
}
