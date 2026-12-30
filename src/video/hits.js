/** Jugar con la música más allá de los cortes: dónde están sus golpes y qué hacer con un elemento en cada uno. */
import { hearMusic } from './beats'
import { keyTime } from './keys'
import { preview } from './library'
import { find, lengthOf, placeOf, update } from './model'
import { sourceFrom } from './speed'

const r3 = (n) => Math.round(n * 1000) / 1000
/** Las canciones del montaje, en orden: los audios largos que no sean un efecto ni una voz. Una canción puede estar en varios trozos. */
const songs = (project) => project.audio.filter((a) => lengthOf(a) > 6 && !/^(Efecto|Voz|Transición) - /.test(project.media[a.media]?.name ?? '')).sort((a, b) => a.at - b.at)
/** La más larga. */
export const mainMusic = (project) => [...songs(project)].sort((a, b) => lengthOf(b) - lengthOf(a))[0] ?? null

export const WHEN = [{ id: 'fuertes', label: 'Fuertes' }, { id: 'tresillo', label: 'Tresillo' }, { id: 'pulso', label: 'Pulso' }, { id: 'compas', label: 'Compás' }]
/**
 * Golpes de la música entre dos segundos del montaje, en segundos del montaje:
 * sube y baja (donde la canción gana o pierde fuerza), fuertes [{ at, force }] (el bombo y el bajo entran de golpe), pulso, compas (el primero de cada cuatro) y tresillo
 * (desde cada golpe fuerte que abre compás: 0, 3/4 y 1 1/2 de pulso, a contratiempo).
 */
export async function hitTimes(project, from = 0, to = Infinity) {
  const list = songs(project)
  if (!list.length) throw new Error('No hay ninguna canción en el montaje.')
  const all = []
  for (const [i, music] of list.entries()) {
    // Donde se cruzan dos trozos manda el que entra.
    const end = Math.min(music.at + lengthOf(music), list[i + 1] ? Math.max(list[i + 1].at, music.at) : Infinity)
    if (end <= from || music.at >= to) continue
    const found = await hitsOf(project, music, Math.max(from, music.at) - 0.02, Math.min(to, end) + 0.02)
    if (found) all.push(found)
  }
  if (!all.length) throw new Error('No encuentro un ritmo claro en la canción.')
  const join = (key) => all.flatMap((h) => h[key])
  return {
    cancion: all[0].cancion, ...(all.length > 1 && { trozos: all.map((h) => h.cancion) }), dura_un_golpe: all[0].dura_un_golpe,
    ...Object.fromEntries(['sube', 'baja', 'fuertes', 'pulso', 'compas', 'tresillo'].map((k) => [k, join(k)])),
  }
}
async function hitsOf(project, music, low, high) {
  const heard = await hearMusic(await preview(music.media, project.media[music.media].kind))
  if (heard.beats.length < 4) return null
  const speed = sourceFrom(music, 1) - sourceFrom(music, 0) || 1
  const place = (t) => r3(music.at + (t - music.in) / speed)
  const within = (list) => list.map(place).filter((t) => t >= low && t <= high)
  const bars = heard.beats.filter((_, i) => i % 4 === heard.bar)
  const beat = 60 / heard.bpm
  const strong = heard.hits.filter((h) => h.force >= 0.55 && bars.some((b) => Math.abs(b - h.at) < 0.05))
  return {
    cancion: music.id, dura_un_golpe: r3(beat / speed),
    sube: within(heard.turns.filter((t) => t.up).map((t) => t.at)), baja: within(heard.turns.filter((t) => !t.up).map((t) => t.at)),
    fuertes: heard.hits.map((h) => ({ at: place(h.at), force: Math.round(h.force * 100) / 100 })).filter((h) => h.at >= low && h.at <= high),
    pulso: within(heard.beats), compas: within(bars),
    tresillo: [...new Set(within(strong.flatMap((h) => [h.at, h.at + beat * 0.75, h.at + beat * 1.5])))].sort((a, b) => a - b),
  }
}
/** Los segundos de `when` que caen dentro de un elemento. */
export async function hitsIn(project, id, when) {
  const place = placeOf(project, id)
  const all = await hitTimes(project, place.start, place.end - 0.05)
  const list = when === 'fuertes' ? all.fuertes.map((h) => h.at) : all[when]
  if (!list?.length) throw new Error('No hay golpes de esos mientras se ve este elemento.')
  return list
}

export const PUNCHES = [{ id: 'crecer', label: 'Crecer' }, { id: 'latido', label: 'Latido' }, { id: 'sacudida', label: 'Sacudida' }]
export const punchProp = (list, effect) => (effect === 'sacudida' ? 'angle' : list === 'clips' ? 'zoom' : 'size')
/**
 * Hace algo con un elemento en cada uno de esos segundos: crecer (un escalón de tamaño que se queda), latido (crece y vuelve) o sacudida (un giro corto).
 * `force`: cuánto crece en cada golpe (1.2 = un 20 %) o, en la sacudida, los grados.
 */
export function punch(project, id, times, effect = 'crecer', force) {
  const found = find(project, id)
  if (!found || !['clips', 'overlays', 'texts'].includes(found.list)) throw new Error('vale para clips, capas, textos y formas')
  const { list, item } = found
  const place = placeOf(project, id)
  const prop = punchProp(list, effect)
  const hits = [...new Set(times.map(r3))].filter((t) => t >= place.start - 0.01 && t < place.end - 0.03).sort((a, b) => a - b)
  if (!hits.length) throw new Error('ninguno de esos golpes cae mientras se ve ese elemento')
  const rest = prop === 'angle' ? item.angle ?? 0 : item[prop] ?? 1
  const much = force ?? { crecer: 1.2, latido: list === 'clips' ? 1.07 : 1.15, sacudida: 4 }[effect]
  const keys = [[place.start, rest]]
  let now = rest
  hits.forEach((t, i) => {
    const next = hits[i + 1] ?? Infinity
    if (t - 0.02 > keys.at(-1)[0]) keys.push([t - 0.02, now])
    if (effect === 'crecer') { now *= much; keys.push([t, now]); return }
    const shape = effect === 'latido' ? [[0, rest * much], [0.09, rest * (1 + (much - 1) * 0.45)], [0.28, rest]] : [[0, rest + much], [0.07, rest - much * 0.6], [0.14, rest + much * 0.3], [0.22, rest]]
    for (const [after, value] of shape) if (t + after < next - 0.03 && t + after <= place.end) keys.push([t + after, value])
    now = keys.at(-1)[1]
  })
  // Antes de empezar no hay nada que mover: si el primer golpe cae en el arranque, sobra la clave de reposo.
  const list2 = keys.filter(([t], i) => !keys.slice(i + 1).some(([u]) => Math.abs(u - t) < 0.002))
  return update(project, id, { keys: { ...item.keys, [prop]: list2.map(([t, v]) => [r3(keyTime(place, t)), Math.round(v * 1e4) / 1e4]).sort((a, b) => a[0] - b[0]) } })
}
/** Quita lo que haya puesto `punch`. */
export function calmDown(project, id, props = ['size', 'zoom', 'angle']) {
  const keys = Object.fromEntries(Object.entries(find(project, id).item.keys ?? {}).filter(([k]) => !props.includes(k)))
  return update(project, id, { keys: Object.keys(keys).length ? keys : undefined })
}
