/** Comidas: guardarlas, repetirlas y calcularlas con una foto o una frase. */
import { supabase } from '../supabaseClient'
import { addDays } from './dates'
import { fetchAll, unwrap, userId } from './db'
import { shrink } from './photos'

const POWDER = 'Proteína en polvo'
const PURITY = 0.86 // 86 g de proteína por cada 100 g de polvo
const SCOOP = 30 // g
const MAX_DOSE = 60 // g de una vez

/** Una toma de polvo. Las calorías siguen las de la última que guardaste, por si las corriges. */
function powder(meals, grams) {
  const last = meals.findLast((m) => m.name === POWDER && m.protein_g > 0)
  const perGram = last ? last.kcal / last.protein_g : 115 / 26
  const protein = Math.round(grams * PURITY)
  return { name: POWDER, kcal: Math.round(protein * perGram), protein_g: protein }
}

/** El polvo que cubre la proteína que falta, de 5 en 5 g: { grams, meal }, o null si no compensa. */
export function powderFor(meals, missing) {
  const grams = Math.min(MAX_DOSE, Math.round(missing / PURITY / 5) * 5)
  return grams >= 10 ? { grams, meal: powder(meals, grams) } : null
}

const ERRORS = {
  'no-key': 'Falta poner la clave GEMINI_API_KEY en Supabase.',
  'bad-key': 'Google no acepta la clave GEMINI_API_KEY. Revísala en Supabase.',
  'no-food': 'No veo comida. Apúntalo a mano.',
  failed: 'Google no ha contestado. Apúntalo a mano.',
}
export const mealError = (meal) => (meal.status === 'failed' ? ERRORS[meal.error] ?? ERRORS.failed : '')

const FIELDS = 'id, log_date, name, kcal, protein_g, status, detail, error'

/** Comidas y pesos de los últimos 60 días hasta `date`. */
export async function loadFood(date) {
  const from = addDays(date, -60)
  const [meals, weights] = await Promise.all([
    fetchAll(() => supabase.from('meals').select(FIELDS).gte('log_date', from).lte('log_date', date).order('created_at').order('id')),
    unwrap(supabase.from('daily_log').select('log_date, weight_kg').not('weight_kg', 'is', null).gte('log_date', from).lte('log_date', date).order('log_date')),
  ])
  return { meals, weights: weights.map((w) => ({ date: w.log_date, weight: Number(w.weight_kg) })) }
}

export async function saveMeal({ id, log_date, name, kcal, protein_g }) {
  // Lo que guardas a mano manda sobre un cálculo que siguiera en marcha.
  const row = { log_date, name, kcal, protein_g, status: 'done', error: null, detail: '', margin: 1 }
  const query = id ? supabase.from('meals').update(row).eq('id', id) : supabase.from('meals').insert({ user_id: await userId(), ...row })
  return unwrap(query.select(FIELDS).single())
}

export const deleteMeal = (id) => unwrap(supabase.from('meals').delete().eq('id', id))

/** Un cazo de proteína en polvo y lo que más repites, con los últimos valores que guardaste. */
export function usualMeals(meals) {
  const byName = new Map()
  for (const { name, kcal, protein_g, status } of meals) {
    if (name === POWDER || status !== 'done') continue
    const key = name.toLowerCase()
    byName.set(key, { name, kcal, protein_g, count: (byName.get(key)?.count ?? 0) + 1 })
  }
  const repeated = [...byName.values()].filter((m) => m.count > 1).sort((a, b) => b.count - a.count).slice(0, 5)
  return [powder(meals, SCOOP), ...repeated]
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

/** Prepara la foto para enviarla: pequeña y sin datos ocultos. */
export const preparePhoto = async (file) => toBase64(await shrink(file, 1024))

/**
 * Pide el cálculo y devuelve la comida enseguida, en estado `pending`: el servidor la completa solo.
 * `request`: { log_date, image?, text? } para una nueva o { meal_id, text } para corregir.
 */
export async function requestMeal(request) {
  const { data, error } = await supabase.functions.invoke('food-estimate', { body: request })
  if (error) console.error('Cálculo:', error)
  if (!data?.meal) throw new Error(ERRORS[data?.code] ?? 'No se ha podido enviar. Revisa la conexión.')
  return data.meal
}
