/** Lecciones de ajedrez (una idea y tres ejercicios) y registro de las hechas. */
import { LESSONS } from '../chess/lessons'
import { supabase } from '../supabaseClient'
import { unwrap, userId } from './db'

export const TOTAL = LESSONS.length
export const getLesson = (number) => LESSONS[number - 1]

/** Map: número de lección → fecha en que se hizo. */
export async function loadLessons() {
  const rows = await unwrap(supabase.from('chess_lessons').select('lesson, done_on'))
  return new Map(rows.map((row) => [row.lesson, row.done_on]))
}

export const nextLesson = (done) => LESSONS.findIndex((_, i) => !done.has(i + 1)) + 1 || null
/** La de hoy si ya la has hecho; si no, la siguiente. Null si están todas. */
export const lessonFor = (done, today) => [...done].findLast(([, on]) => on === today)?.[0] ?? nextLesson(done)

export async function saveLesson(lesson, done_on) {
  await unwrap(supabase.from('chess_lessons').upsert({ user_id: await userId(), lesson, done_on }, { onConflict: 'user_id,lesson' }))
}
