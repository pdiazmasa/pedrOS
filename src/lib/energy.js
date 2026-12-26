/** Cuánto gastas y cuánto te toca comer. Solo cálculos, sin red. */
import { addDays, fromISO } from './dates'

const PER_KG = 31 // kcal al día por kilo: persona que se mueve y entrena varios días por semana
const KCAL_PER_KG = 7700 // energía de un kilo de peso
const DEFICIT = 500
const WINDOW = 28
const MIN_DAYS = 14
const PROTEIN_PER_KG = 1.8

const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length
const dayNumber = (iso) => Math.round(fromISO(iso) / 86400000)

export const totals = (meals) => meals.reduce((sum, m) => ({ kcal: sum.kcal + m.kcal, protein: sum.protein + m.protein_g }), { kcal: 0, protein: 0 })

/** Aún sin calcular: ese día no se sabe cuánto has comido. */
export const unknown = (meal) => meal.status !== 'done' && !meal.kcal

/**
 * Empieza con la fórmula y, cuando hay al menos 14 días apuntados y pesos suficientes,
 * la corrige con lo que has comido y cómo ha cambiado tu peso. `weights`: [{ date, weight }] por fecha.
 */
export function estimateSpend(weights, meals, date) {
  const from = addDays(date, -WINDOW)
  const recent = weights.filter((w) => w.date >= from && w.date <= date)
  const lastWeek = recent.filter((w) => w.date > addDays(date, -7))
  const weight = lastWeek.length ? mean(lastWeek.map((w) => w.weight)) : weights.findLast((w) => w.date <= date)?.weight
  if (!weight) return null

  const formula = weight * PER_KG
  const result = { weight, spend: Math.round(formula / 10) * 10, measured: false }

  const incomplete = new Set(meals.filter(unknown).map((m) => m.log_date))
  const byDay = new Map()
  for (const m of meals) if (m.log_date >= from && m.log_date < date && !incomplete.has(m.log_date)) byDay.set(m.log_date, (byDay.get(m.log_date) ?? 0) + m.kcal)
  // Un día con menos de la mitad de lo que gastas casi seguro que está a medio apuntar.
  const full = [...byDay.values()].filter((kcal) => kcal >= formula / 2)
  if (full.length < MIN_DAYS || recent.length < 7) return result
  const xs = recent.map((w) => dayNumber(w.date))
  if (xs.at(-1) - xs[0] < MIN_DAYS) return result

  const [mx, my] = [mean(xs), mean(recent.map((w) => w.weight))]
  const perDay = xs.reduce((sum, x, i) => sum + (x - mx) * (recent[i].weight - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
  const measured = mean(full) - perDay * KCAL_PER_KG
  // Cuantos más días apuntados, más cuenta lo medido. Y nunca se aleja más de un 25 % de la fórmula.
  const mixed = formula + (measured - formula) * Math.min(1, full.length / WINDOW)
  const spend = Math.min(formula * 1.25, Math.max(formula * 0.75, mixed))
  return { weight, spend: Math.round(spend / 10) * 10, measured: true }
}

/** Lo que toca comer: 500 kcal menos de lo que gastas, o lo mismo si ya has llegado a tu objetivo. */
export function dailyTarget({ weight, spend }, goal) {
  const losing = !goal || weight > goal.weight
  return {
    kcal: Math.round((losing ? spend - DEFICIT : spend) / 50) * 50,
    protein: Math.round((weight * PROTEIN_PER_KG) / 10) * 10,
  }
}
