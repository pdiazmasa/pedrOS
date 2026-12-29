/** Galería de efectos y música de dominio público (CC0). Los archivos están en la rama «galeria» del repositorio y se bajan al usarlos. */
import { disk, DiskFile } from './disk'

const BASE = 'https://raw.githubusercontent.com/pdiazmasa/pedrOS/galeria/'
let lists = null
/** { efectos: [{ f, n, g, d }], musica: [{ f, n, g, d, bpm, pulso, fuerza }] }: archivo, nombre, grupo y duración. */
export function gallery() {
  lists ??= Promise.all(['efectos', 'musica'].map(async (name) => {
    const answer = await fetch(`${BASE}${name}.json`)
    if (!answer.ok) throw new Error('La galería no está disponible ahora.')
    return [name, await answer.json()]
  })).then(Object.fromEntries)
  lists.catch(() => { lists = null })
  return lists
}
export const urlOf = (item) => BASE + item.f

const simple = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const looksLike = (item, query) => simple(query).split(/\s+/).every((w) => simple(`${item.n} ${item.g}`).includes(w))

/** Baja uno a la carpeta del proyecto. Devuelve el archivo, listo para importar. */
export async function takeSound(item, folder) {
  const answer = await fetch(urlOf(item))
  if (!answer.ok) throw new Error('No se ha podido bajar el sonido.')
  const extension = item.f.split('.').pop()
  const file = `${item.bpm ? 'Música' : 'Efecto'} - ${item.n.replace(/[\\/:*?"<>|]/g, ' ').trim()}.${extension}`
  const data = new Uint8Array(await answer.arrayBuffer())
  return disk ? new DiskFile(await disk.saveFile(folder, file, data)) : new File([data], file, { type: extension === 'mp3' ? 'audio/mpeg' : 'audio/mp4' })
}

/* ── Oír ── */
let player = null
let playing = null
const listeners = new Set()
export const onHearing = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export const hearing = () => playing
const tell = (f) => { playing = f; for (const l of listeners) l() }
/** Lo pone a sonar, o lo para si ya sonaba. */
export function hear(item) {
  player ??= Object.assign(new Audio(), { onended: () => tell(null) })
  if (playing === item.f) { player.pause(); tell(null); return }
  player.src = urlOf(item)
  tell(item.f)
  player.play().catch(() => tell(null))
}
export function hush() { player?.pause(); if (playing) tell(null) }
