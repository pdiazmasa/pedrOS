/**
 * Qué tomas entran en un vídeo de viajes. Medido con vídeos terminados de verdad: lo que decide no es lo nítida que está una toma,
 * sino que haya una de cada momento y ninguna repetida. Se quita la que más se parece a otra, hasta quedarse con las que hacen falta.
 */
import { isMade } from './disk'
import { notesOf } from './library'
import { FORMATS } from './model'
import { far, limitOf } from './similar'
import { sortFiles } from './tasks'

const HOUR = 3600000
const SAME = 0.65 // por debajo, son el mismo momento

/**
 * `files`: archivos ya analizados. `count`: cuántas caben (sin él, una de cada momento). `keep` y `drop`: ids que entran y que no, pase lo que pase.
 * Devuelve { chosen: [archivo] en orden de grabación, left: [{ file, why }] }.
 */
export async function chooseTakes(files, format, { count, photos = false, keep = [], drop = [] } = {}) {
  const [w, h] = FORMATS[format]
  const left = []
  const list = []
  const wanted = files.filter((f) => keep.includes(f.id) || (!drop.includes(f.id) && !isMade(f.file) && (f.kind === 'video' || (photos && f.kind === 'image'))))
  for (const file of await sortFiles(wanted, 'fecha')) {
    const notes = (await notesOf(file.id)) ?? {}
    const turned = file.kind === 'video' && notes.width && w !== h && (notes.width > notes.height) !== (w > h)
    const why = keep.includes(file.id) ? null : !notes.signs?.length ? 'sin analizar' : turned ? (w > h ? 'es vertical' : 'es horizontal') : file.kind === 'video' && notes.duration < 1 ? 'dura menos de 1 s' : null
    if (why) left.push({ file, why }); else list.push({ file, notes })
  }
  // Lo mismo grabado seguido se parece más que lo mismo grabado otro día.
  const apart = (a, b, i, j) => {
    if (!a.notes.signs?.length || !b.notes.signs?.length) return Infinity
    const time = a.notes.when && b.notes.when ? Math.abs(a.notes.when - b.notes.when) / HOUR : Math.abs(i - j) / 20
    return (far(a.notes.signs, b.notes.signs) / limitOf(a.notes, b.notes)) * (0.6 + 0.4 * Math.min(1, time))
  }
  const pairs = []
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) pairs.push([apart(list[i], list[j], i, j), i, j])
  pairs.sort((a, b) => a[0] - b[0])
  const gone = new Set()
  for (const [distance, i, j] of pairs) {
    if (distance >= SAME && !(count && list.length - gone.size > count)) break
    if (gone.has(i) || gone.has(j)) continue
    // Se queda la primera, que es la que suele enseñar el sitio.
    const out = !keep.includes(list[j].file.id) ? j : !keep.includes(list[i].file.id) ? i : null
    if (out === null) continue
    gone.add(out)
    left.push({ file: list[out].file, why: `como «${list[out === j ? i : j].file.file.name}»` })
  }
  return { chosen: list.filter((_, i) => !gone.has(i)).map((t) => t.file), left }
}

/** Las que se quedan fuera, en pocas palabras. */
export const whyLeft = (left) => left.slice(0, 60).map(({ file, why }) => `${file.file.name}: ${why}`)
