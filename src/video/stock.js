/**
 * Vídeos y fotos de stock (Pexels y Pixabay). Los busca la función «stock» de Supabase, que es quien tiene las claves.
 * Lo que se baja queda en la carpeta del proyecto con su autor en el nombre: de ahí salen los créditos.
 */
import { supabase } from '../supabaseClient'
import { disk, DiskFile } from './disk'
import { usedMedia } from './model'

const SAY = {
  'no-key': 'Falta conectar Pexels o Pixabay: es gratis y se hace en Medios, «Stock».',
  'bad-key': 'La clave de Pexels o Pixabay no vale. Revísala en Medios, «Stock».',
  limit: 'El banco de vídeos no admite más búsquedas por ahora. Prueba dentro de un rato.', auth: 'Hay que volver a entrar en pedrOS.',
}
const fail = (code) => Object.assign(new Error(SAY[code] ?? 'El banco de vídeos no contesta. Revisa la conexión.'), { code })
/** Dónde se pega la clave. */
export const KEYS = `https://supabase.com/dashboard/project/${/^https:\/\/([a-z0-9]+)\./.exec(import.meta.env.VITE_SUPABASE_URL ?? '')?.[1] ?? '_'}/functions/secrets`
export const HOME = 'https://www.pexels.com/es-es/api/'

/* ── Buscar ── */
const KEY = 'editeitor-stock'
const DAY = 86400000
const KEPT = 25
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? [] } catch { return [] } }
const known = new Map() // todo lo encontrado, por id
/** `shape`: 'portrait', 'landscape' o nada. Cada búsqueda se guarda un día: es lo que piden los bancos. */
export async function searchStock({ query, kind = 'video', shape = '', page = 1, lang = 'es' }) {
  const name = JSON.stringify([query.trim().toLowerCase(), kind, shape, page, lang])
  const fresh = read().filter((e) => Date.now() - e.at < DAY)
  let items = fresh.find((e) => e.name === name)?.items
  if (!items) {
    const { data, error } = await supabase.functions.invoke('stock', { body: { query, kind, shape, page, lang } })
    if (error) console.error('Stock:', error)
    if (!data?.items) throw fail(data?.code)
    items = data.items
    try { localStorage.setItem(KEY, JSON.stringify([{ name, at: Date.now(), items }, ...fresh].slice(0, KEPT))) } catch { localStorage.removeItem(KEY) }
  }
  for (const item of items) known.set(item.id, item)
  return items
}
export function stockOf(id) {
  if (!known.has(id)) for (const { items } of read()) for (const item of items) if (!known.has(item.id)) known.set(item.id, item)
  return known.get(id)
}

/* ── Bajar ── */
/** Baja un archivo; si el banco no deja hacerlo desde aquí, a través de la función. */
async function load(url, signal, say) {
  const direct = await fetch(url, { signal }).catch((e) => { if (signal?.aborted) throw e; return null })
  if (direct?.ok) {
    const total = Number(direct.headers.get('content-length')) || 0
    const parts = []
    let size = 0
    for (const reader = direct.body.getReader(); ;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      size += value.length
      if (total) say?.(size / total)
    }
    return new Blob(parts)
  }
  const { data, error } = await supabase.functions.invoke('stock', { body: { url }, signal })
  signal?.throwIfAborted()
  if (error || !(data instanceof Blob)) { console.error('Stock:', error); throw new Error('No se ha podido bajar. Prueba con otro.') }
  return data
}
/** El más ligero que llene el fotograma; si ninguno llega, el más grande. */
function fileFor({ files }, short) {
  const side = (f) => Math.min(f.width, f.height)
  const sorted = [...files].sort((a, b) => side(a) - side(b) || (a.fps ?? 0) - (b.fps ?? 0))
  return sorted.find((f) => side(f) >= Math.max(1080, short) * 0.98) ?? sorted.at(-1)
}
const safe = (text, n) => text.replace(/[\\/:*?"<>|()·]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim()
/** «Stock - lluvia en la ciudad - Ana Ruiz (Pexels 123).mp4» */
const nameOf = (item) => `Stock - ${safe(item.title, 50) || 'sin título'} - ${safe(item.author, 40) || 'anónimo'} ${stockTag(item)}`
/** Lo que lo identifica dentro del nombre. */
export const stockTag = (item) => `(${item.source} ${item.id.split('-').pop()})`
const MADE = /^Stock - (.*) - (.*) \((Pexels|Pixabay) (\d+)\)/
export const isStock = (name) => MADE.test(name ?? '')
/** Lo baja a la carpeta del proyecto. Devuelve el archivo, listo para importar. */
export async function takeStock(item, folder, { short = 1080, signal, say } = {}) {
  const blob = await load(fileFor(item, short).url, signal, say)
  const photo = item.kind === 'image'
  const name = `${nameOf(item)}.${photo ? 'jpg' : 'mp4'}`
  return disk ? new DiskFile(await disk.saveFile(folder, name, new Uint8Array(await blob.arrayBuffer()))) : new File([blob], name, { type: photo ? 'image/jpeg' : 'video/mp4' })
}
/** Su miniatura, para dibujarla en un lienzo. */
export const pictureOf = async (url) => createImageBitmap(await load(url))

/** Texto con los autores de lo que se ha usado, o ''. */
export function creditsOf(project) {
  const found = Object.values(usedMedia(project, true)).flatMap(({ name }) => { const made = MADE.exec(name ?? ''); return made ? [`${made[2]} (${made[3]})`] : [] })
  return found.length ? `Imágenes de archivo: ${[...new Set(found)].join(', ')}` : ''
}

/* ── Para Pedrito ── */
let last = []
export const keepLast = (items) => { last = items }
const EACH = 12
/** Lo último que se ha buscado, numerado: { canvas, ids, paginas }. De cada vídeo, hasta tres momentos. */
export async function stockSheet(page = 1) {
  const list = last.slice((page - 1) * EACH, page * EACH)
  if (!list.length) throw new Error('Antes hay que buscar: {op:"stock", buscar}.')
  const [w, h, columns] = [384, 240, 4]
  const canvas = new OffscreenCanvas(columns * (w + 6) - 6, Math.ceil(list.length / columns) * (h + 24))
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#222'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = '600 15px sans-serif'
  await Promise.all(list.map(async (item, i) => {
    const [x, y] = [(i % columns) * (w + 6), Math.floor(i / columns) * (h + 24)]
    const shots = (await Promise.all((item.frames.length > 1 ? item.frames : [item.thumb]).map((url) => pictureOf(url).catch(() => null)))).filter(Boolean)
    const each = w / Math.max(1, shots.length)
    shots.forEach((shot, n) => {
      const k = Math.min((each - 2) / shot.width, h / shot.height)
      ctx.drawImage(shot, x + n * each, y + 20, shot.width * k, shot.height * k)
      shot.close()
    })
    ctx.fillStyle = '#fff'
    ctx.fillText(`${(page - 1) * EACH + i + 1} · ${item.duration ? `${item.duration} s` : 'foto'}${shots.length ? '' : ' (sin imagen)'}`, x + 3, y + 15, w - 6)
  }))
  return { canvas, ids: list.map((i) => i.id), paginas: Math.ceil(last.length / EACH) }
}
