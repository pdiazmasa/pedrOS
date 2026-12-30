/** Recursos de Pedro, medidos en sus proyectos: partir una toma en golpes que saltan hacia delante y abrir ventanas a otra toma. */
import { CanvasSink } from 'mediabunny'
import { notesOf, preview } from './library'
import { find, FORMATS, lengthOf, newId, slip, splitAt } from './model'
import { clean } from './pick'
import { sourceFrom } from './speed'

const JUMPS = [3.5, 5, 2.5, 7] // s que puede saltar entre trozo y trozo, del más suyo al menos
const CLEAR = 13 // de 255: cuánto tiene que cambiar la imagen para que se note el salto
const LEAST = 0.8 // s: con menos, no parece un corte sino un fallo
const r3 = (n) => Math.round(n * 1000) / 1000

/** Cuánto cambia la imagen entre los trozos, mirada en pequeño: lo que menos cambia entre dos seguidos. */
async function changeOf(id, times) {
  const video = (await preview(id, 'video'))?.video
  if (!video) return Infinity
  const [w, h] = [18, 18]
  const context = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })
  const seen = []
  for await (const frame of new CanvasSink(video, { width: w, height: h, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps(times)) {
    if (!frame) continue
    context.drawImage(frame.canvas, 0, 0)
    seen.push(context.getImageData(0, 0, w, h).data)
  }
  const apart = seen.slice(1).map((b, i) => { const a = seen[i]; let sum = 0; for (let k = 0; k < a.length; k += 4) sum += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); return sum / (w * h * 3) })
  return Math.min(...apart)
}
/** Los saltos posibles, el que más se nota primero: [{ starts, change }]. */
async function choose(item, media, parts, bad) {
  const options = []
  for (const jump of JUMPS) {
    const starts = startsOf(item, media, parts, bad, jump)
    if (!starts || options.some((o) => Math.abs(o.starts.at(-1) - starts.at(-1)) < 0.3)) continue
    const half = (item.out - item.in) / parts / 2
    options.push({ starts, change: await changeOf(item.media, starts.map((s) => s + half)) })
    if (options.at(-1).change > CLEAR * 1.6) break
  }
  return options.sort((a, b) => b.change - a.change)
}
/** Dónde empezaría cada trozo en el original, o null si la toma no da para tanto. */
function startsOf(item, media, parts, bad, wanted = JUMPS[2]) {
  const piece = (item.out - item.in) / parts
  const [from, to] = clean([[0, media.duration]], bad).find(([a, b]) => item.in >= a - 0.05 && item.in < b) ?? [0, media.duration]
  const room = to - from - piece
  const jump = Math.min(wanted, room / (parts - 1))
  if (jump < piece + LEAST) return null
  const first = Math.max(from, Math.min(item.in, to - piece - jump * (parts - 1)))
  return Array.from({ length: parts }, (_, i) => first + i * jump)
}
/** Si un clip se puede partir en golpes. */
export async function canBurst(project, id, parts = 2) {
  const { list, item } = find(project, id) ?? {}
  const media = project.media[item?.media]
  return list === 'clips' && media?.kind === 'video' && !item.hold && !item.curve && !item.reverse && !item.matte && Boolean(startsOf(item, media, parts, (await notesOf(item.media))?.bad))
}
/** La misma toma en trozos iguales y seguidos; cada uno, unos segundos más adelante. Lo que ocupa no cambia. */
export async function burst(project, id, parts = 2, least = 0) {
  if (!(await canBurst(project, id, parts))) throw new Error('esa toma es corta para partirla en golpes: hace falta que siga pasando algo más adelante')
  const { item } = find(project, id)
  const [best] = await choose(item, project.media[item.media], parts, (await notesOf(item.media))?.bad)
  if (best.change < least) return null
  const { starts } = best
  const length = lengthOf(item)
  const before = new Set(project.clips.map((c) => c.id))
  let next = splitAt(project, id, Array.from({ length: parts - 1 }, (_, i) => sourceFrom(item, (length * (i + 1)) / parts)))
  const made = [id, ...next.clips.filter((c) => !before.has(c.id)).sort((a, b) => a.at - b.at).map((c) => c.id)]
  made.forEach((key, i) => { next = slip(next, key, starts[i] - find(next, key).item.in) })
  return next
}
/**
 * Reparte golpes por un tramo montado: uno de cada cinco planos, más o menos, nunca seguidos ni el primero ni el último.
 * `ups`: segundos donde la canción sube; ahí, de cuatro en cuatro. Devuelve [proyecto, segundos donde los ha puesto].
 */
export async function sprinkle(project, ids, ups = []) {
  const spots = []
  let next = project
  const placed = ids.map((id) => find(project, id).item)
  const count = Math.round(placed.length / 5)
  let last = -2
  for (let k = 0; k < count; k++) {
    const wanted = Math.round(((k + 0.6) * placed.length) / count)
    const up = placed.findIndex((c, i) => i > last + 1 && i < placed.length - 1 && i <= wanted + 2 && ups.some((u) => Math.abs(u - c.at) < 0.15))
    for (const i of [up, wanted, wanted + 1, wanted - 1, wanted + 2]) {
      if (i <= last + 1 || i < 1 || i >= placed.length - 1) continue
      const long = lengthOf(placed[i])
      const parts = i === up && long >= 1.1 && (await canBurst(next, placed[i].id, 4)) ? 4 : 2
      if (long / parts < 0.25 || !(await canBurst(next, placed[i].id, parts))) continue
      const done = await burst(next, placed[i].id, parts, CLEAR)
      if (!done) continue
      next = done
      spots.push(r3(placed[i].at))
      last = i
      break
    }
  }
  return [next, spots]
}

/** Dónde va cada ventana, en partes de la pantalla: [izquierda, arriba, derecha, abajo]. */
const WINDOWS = {
  2: [[[0.03, 0.05, 0.42, 0.95], [0.54, 0.6, 0.97, 0.87]], [[0.58, 0.05, 0.97, 0.95], [0.03, 0.14, 0.46, 0.4]]],
  3: [[[0.03, 0.12, 0.46, 0.8], [0.52, 0.12, 0.74, 0.3], [0.62, 0.38, 0.97, 0.9]], [[0.54, 0.2, 0.97, 0.88], [0.26, 0.7, 0.48, 0.88], [0.03, 0.1, 0.38, 0.62]]],
}
/**
 * Sobre lo que hay debajo, otra toma vista a trozos por 2 o 3 ventanas: detrás de todas corre la misma imagen.
 * `wait`: segundos entre que se abre una y la siguiente.
 */
export function openWindows(project, media, { at, duration, from = 0, count = 2, wait = 0, turn = 0 }) {
  const { kind, width, height } = project.media[media]
  const [a, b] = FORMATS[project.format]
  // Llena la pantalla: `size` es el ancho en anchos de pantalla, y su alto en altos de pantalla sale de la proporción.
  const size = Math.max(1, (b * width) / (a * height))
  const tall = (size * a * height) / (b * width)
  const windows = WINDOWS[count][turn % 2]
  const track = Math.max(-1, ...project.overlays.filter((o) => o.at < at + duration && o.at + lengthOf(o) > at).map((o) => o.track ?? 0)) + 1
  const made = windows.map(([l, t, r, d], i) => {
    const late = r3(i * wait)
    const [w, h] = [(r - l) / size, (d - t) / tall]
    return {
      id: newId(), media, at: r3(at + late), track: track + i, x: 0.5, y: 0.5, size: r3(size),
      ...(kind === 'image' ? { duration: r3(duration - late) } : { in: r3(from + late), out: r3(from + duration), volume: 0 }),
      mask: 'rect', maskX: r3(0.5 + ((l + r) / 2 - 0.5) / size), maskY: r3(0.5 + ((t + d) / 2 - 0.5) / tall), maskSize: r3(w), maskTall: r3((h * height) / (w * width)), maskAngle: 0, maskRound: 0,
    }
  })
  return { ...project, overlays: [...project.overlays, ...made] }
}
export const turnOf = (project) => project.overlays.filter((o) => o.mask === 'rect' && (o.track ?? 0) > 0).length
