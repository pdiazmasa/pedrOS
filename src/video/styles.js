/**
 * Cómo edita el usuario. Cada estilo tiene una guía escrita y unas lecciones: lo que se ha visto al comparar
 * lo que montó Pedrito con lo que dejó él. Se guardan en su cuenta (tabla video_styles) y una copia en este ordenador.
 */
import { supabase } from '../supabaseClient'
import { unwrap } from '../lib/db'
import { keepStyles, storedStyles } from './library'
import { SHOWY } from './showy'

export const STYLES = [
  { id: 'vlog', label: 'Vlog', folder: /m[aá]gico\s*man/i },
  { id: 'personal', label: 'Personal', folder: /v[ií]deos personales/i },
  { id: 'profesional', label: 'Profesional', folder: /conca/i },
  { id: 'espectacular', label: 'Espectacular', guide: SHOWY },
]
const MOST = 40 // lecciones por estilo
const FIRM = 2 // veces que se ha visto para darla por segura
const empty = (id) => ({ id, guide: STYLES.find((s) => s.id === id).guide ?? '', lessons: [] })

/** Todos los estilos. Sin conexión, los últimos que se leyeron. */
export async function loadStyles() {
  let rows
  try {
    rows = await unwrap(supabase.from('video_styles').select('id, guide, lessons'))
    keepStyles(rows).catch(() => {})
  } catch (e) {
    rows = await storedStyles()
    if (!rows) throw e
  }
  return STYLES.map(({ id }) => rows.find((r) => r.id === id) ?? empty(id))
}
export async function saveStyle({ id, guide, lessons }) {
  await unwrap(supabase.from('video_styles').upsert({ id, guide: guide.slice(0, 20000), lessons, updated_at: new Date().toISOString() }, { onConflict: 'user_id,id' }))
  await keepStyles(await unwrap(supabase.from('video_styles').select('id, guide, lessons')))
}

/** El estilo de un proyecto: el elegido o, si no, el de la carpeta donde está. */
export const styleOfProject = (project, folder) => project.style ?? STYLES.find((s) => s.folder?.test(folder ?? ''))?.id ?? null

/** Apunta lecciones: las que repiten una ya vista (`id`) la refuerzan. Devuelve el estilo como queda. */
export function addLessons(style, news, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  let lessons = [...style.lessons]
  for (const { id, texto } of news) {
    const text = String(texto ?? '').trim().slice(0, 300)
    const old = lessons.find((l) => (id ? l.id === id : l.text.toLowerCase() === text.toLowerCase()))
    if (old) lessons = lessons.map((l) => (l === old ? { ...l, ...(text && { text }), times: l.times + 1, last: day } : l))
    else if (text) lessons.push({ id: crypto.randomUUID().slice(0, 6), text, times: 1, last: day })
  }
  // Si no caben, se van las que menos se han visto y más tiempo llevan.
  if (lessons.length > MOST) lessons = lessons.sort((a, b) => b.times - a.times || b.last.localeCompare(a.last)).slice(0, MOST)
  return { ...style, lessons }
}

/** Para Pedrito. */
export function guideFor(style) {
  const line = (l) => ({ id: l.id, texto: l.text, veces: l.times })
  const [sure, seen] = [style.lessons.filter((l) => l.times >= FIRM), style.lessons.filter((l) => l.times < FIRM)]
  return { estilo: style.id, guia: style.guide || 'Todavía no hay guía de este estilo.', ...(sure.length && { reglas_de_sus_retoques: sure.map(line) }), ...(seen.length && { vistas_una_vez: seen.map(line) }) }
}
