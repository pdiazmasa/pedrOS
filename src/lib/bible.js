/** Plan de lecturas de la Biblia y registro de lo leído. */
import plan from '../bible/plan.json'
import { supabase } from '../supabaseClient'

const readingById = new Map(plan.readings.map((r) => [r.id, r]))
const bookById = new Map(plan.books.map((b) => [b.id, b]))

export const TOTAL = plan.readings.length
export const getReading = (id) => readingById.get(id)
export const getBook = (id) => bookById.get(id)
/** La presentación del libro solo se enseña en su primera lectura. */
export const isFirstOfBook = (reading) => plan.readings.find((r) => r.book === reading.book) === reading
export const nextUnread = (done) => plan.order.find((id) => !done.has(id)) ?? null

/** Grupos → libros → lecturas. */
export const GROUPS = plan.groups.map((name) => {
  const books = plan.books
    .filter((b) => b.group === name)
    .map((b) => ({ ...b, readings: plan.readings.filter((r) => r.book === b.id) }))
  return { name, books, readings: books.flatMap((b) => b.readings) }
})

const cache = new Map()

/** Versículos de una lectura: [[capítulo, versículo, texto], …] */
export async function loadText(reading) {
  if (!cache.has(reading.book)) {
    const response = await fetch(`/bible/${reading.book}.json`)
    if (!response.ok) throw new Error(`Texto no disponible (${response.status})`)
    cache.set(reading.book, await response.json())
  }
  return cache.get(reading.book)[reading.id]
}

/** Map: id de lectura → fecha en que se leyó. */
export async function loadDone() {
  const { data, error } = await supabase.from('bible_readings').select('reading_id, read_on')
  if (error) throw error
  return new Map(data.map((row) => [row.reading_id, row.read_on]))
}

export async function markRead(id, date) {
  const { data: { session } } = await supabase.auth.getSession()
  const { error } = await supabase
    .from('bible_readings')
    .upsert({ user_id: session.user.id, reading_id: id, read_on: date }, { onConflict: 'user_id,reading_id' })
  if (error) throw error
}

export async function markUnread(id) {
  const { error } = await supabase.from('bible_readings').delete().eq('reading_id', id)
  if (error) throw error
}
