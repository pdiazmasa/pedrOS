/**
 * Proyecto de vídeo: una lista de instrucciones, sin vídeos dentro. Es lo que se guarda en `video_projects.data`
 * y lo que también puede editar la IA. Tiempos en segundos.
 *
 * format: '9:16' | '16:9' | '1:1' | '4:5'
 * fps: fotogramas por segundo al exportar
 * markers: [s]   Marcadores de la línea de tiempo. Un clip, audio o capa puede tener los suyos (`markers`, segundos del original).
 * tracks: { 'clips' | 'captions' | 'texts-0' | 'overlays-1' | 'audio-0'…: { hidden?, muted?, locked? } }
 * media:  { [id]: { name, size, modified, kind: 'video' | 'audio' | 'image' | 'lut', duration, width, height, fps } }
 * clips:  [{ id, media, in, out, volume, zoom, x, y, fit?: 'contain' | 'blur', transition?: { type, duration },
 *           speed?, hold?, flip?: true, turn?: 90 | 180 | 270, color?, filter?: { id, amount }, lut?: { id, amount } }]
 *         `speed`: 2 = el doble de rápido. `hold`: imagen congelada en `in` durante esos segundos.  `color` y `filter`: ver look.js.
 *         `lut`: 'vlog', 'slog3' o el id de un archivo .cube. Una foto es un clip con `hold`.
 * overlays: [{ id, media, at, x, y, size, opacity?, soft?: true, …}]   Encima del vídeo: con `duration` si es imagen; con `in`, `out`, `speed?`
 *         y `volume` si es vídeo. `x`/`y`: centro, de 0 a 1. `size`: ancho, de 0 a 1 del fotograma. Admiten flip, turn, color, filter y lut.
 *         Van seguidos. `in`/`out`: trozo del original. `transition`: cómo entra este clip desde el anterior (se solapan).
 *         `x`/`y`: encuadre de -1 a 1 dentro de lo que sobra.
 * audio:  [{ id, media, at, in, out, volume, fade, fadeIn?, speed?, duck?: true }]   `at`: segundo del montaje en que empieza.
 *         `fade`/`fadeIn`: segundos de fundido al final y al principio. `duck`: baja cuando hay subtítulos (voz).
 * texts:  [{ id, text, at, duration, x, y, size, style: 'outline' | 'box' | 'plain', color?, anim?: 'fade' | 'up' | 'pop' | 'type' }]   `x`/`y`: centro, de 0 a 1. `size`: parte del lado corto.
 * captions?: { style, size, y, highlight, items: [{ id, media, words: [{ w, in, out }] }] }
 *         Subtítulos. Los tiempos son del archivo original, no del montaje: al cortar o mover un clip, lo siguen.
 */
export const FORMATS = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] }
export const TRANSITIONS = [{ id: 'none', label: 'Nada' }, { id: 'fade', label: 'Fundir' }, { id: 'black', label: 'Negro' }, { id: 'white', label: 'Destello' }, { id: 'slide', label: 'Deslizar' }, { id: 'up', label: 'Subir' }, { id: 'wipe', label: 'Barrido' }, { id: 'zoom', label: 'Zoom' }, { id: 'blur', label: 'Desenfoque' }, { id: 'circle', label: 'Círculo' }]
export const MIN = 0.2 // lo más corto que puede ser un trozo
export const TRANSITION = 0.5

export const emptyProject = (format = '9:16') => ({ format, fps: null, media: {}, clips: [], audio: [], texts: [], overlays: [], markers: [], tracks: {} })
export const newId = () => crypto.randomUUID().slice(0, 8)
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
const round = (n) => Math.round(n * 1000) / 1000

/** Lado corto → tamaño del fotograma, en pares. */
export function frameSize(format, short) {
  const [w, h] = FORMATS[format] ?? FORMATS['9:16']
  const scale = short / Math.min(w, h)
  return { width: Math.round((w * scale) / 2) * 2, height: Math.round((h * scale) / 2) * 2 }
}

export const speedOf = (item) => item.speed ?? 1
/** Segundos que ocupa en el montaje. */
export const lengthOf = (item) => item.duration ?? item.hold ?? (item.out - item.in) / speedOf(item)
/** Segundo del original que se ve en `time`. */
export const sourceAt = ({ clip, start }, time) => (clip.hold ? clip.in : clip.in + (time - start) * speedOf(clip))

/** Dónde cae cada clip en el montaje. `overlap`: segundos que comparte con el anterior. */
export function layout(project) {
  let time = 0
  let previous = null
  return project.clips.map((clip) => {
    const length = lengthOf(clip)
    const wanted = previous && clip.transition ? clip.transition.duration : 0
    const overlap = previous ? Math.min(wanted, length / 2, previous / 2) : 0
    const start = time - overlap
    time = start + length
    previous = length
    return { clip, start, end: time, overlap }
  })
}

export const clipsEnd = (project) => layout(project).at(-1)?.end ?? 0
/** Dura lo que el vídeo; sin vídeo, lo que el resto. */
export const durationOf = (project) => clipsEnd(project) || Math.max(0, ...[...project.audio, ...project.texts, ...project.overlays].map((i) => i.at + lengthOf(i)))

const LISTS = ['clips', 'audio', 'texts', 'overlays']
export function find(project, id) {
  for (const list of LISTS) {
    const index = project[list].findIndex((i) => i.id === id)
    if (index >= 0) return { list, index, item: project[list][index] }
  }
  return null
}

/* ── Pistas. Cada texto, capa y audio está en una (`track`, desde 0); en una pista no hay dos cosas a la vez. ── */
export const TIMED = ['texts', 'overlays', 'audio']
/** Clave de una pista en `project.tracks`: { [clave]: { hidden?, muted?, locked? } }. */
export const trackKey = (list, track = 0) => (TIMED.includes(list) ? `${list}-${track}` : list)
export const trackState = (project, list, track) => project.tracks?.[trackKey(list, track)] ?? {}
export const setTrack = (project, list, track, values) => ({ ...project, tracks: { ...project.tracks, [trackKey(list, track)]: { ...trackState(project, list, track), ...values } } })
export const tracksOf = (project, list) => Math.max(0, ...project[list].map((i) => (i.track ?? 0) + 1))

/** Lo que ha cambiado respecto a `before` y pisa a otra cosa de su pista pasa a la siguiente libre. */
export function settle(project, before) {
  let next = project
  for (const list of TIMED) {
    if (project[list] === before?.[list]) continue
    const same = new Set(before?.[list])
    const busy = []
    const placed = new Map()
    for (const item of [...project[list].filter((i) => same.has(i)), ...project[list].filter((i) => !same.has(i))]) {
      const end = item.at + lengthOf(item)
      let track = item.track ?? 0
      while (busy.some((b) => b.track === track && item.at < b.end - 0.002 && end > b.at + 0.002)) track++
      busy.push({ track, at: item.at, end })
      placed.set(item, track === item.track ? item : { ...item, track })
    }
    if ([...placed].some(([a, b]) => a !== b)) next = { ...next, [list]: project[list].map((i) => placed.get(i)) }
  }
  return next
}

/** Quita las pistas que se han quedado vacías entre otras. */
export function compact(project) {
  let next = project
  for (const list of TIMED) {
    const used = [...new Set(project[list].map((i) => i.track ?? 0))].sort((a, b) => a - b)
    if (used.every((t, i) => t === i)) continue
    const tracks = Object.fromEntries(Object.entries(next.tracks ?? {}).filter(([key]) => !key.startsWith(`${list}-`)))
    used.forEach((t, i) => { const state = project.tracks?.[trackKey(list, t)]; if (state) tracks[trackKey(list, i)] = state })
    next = { ...next, tracks, [list]: project[list].map((i) => ({ ...i, track: used.indexOf(i.track ?? 0) })) }
  }
  return next
}

/** Lista de capas en orden de dibujo: las pistas de arriba tapan a las de abajo. */
const stacked = (project, list) => project[list].filter((i) => !trackState(project, list, i.track).hidden).sort((a, b) => (a.track ?? 0) - (b.track ?? 0))
export const shownTexts = (project) => stacked(project, 'texts')

/* ── Marcadores: en la línea de tiempo (`project.markers`, segundos) o en un clip (`item.markers`, segundos del original) ── */
/** Pone un marcador, o lo quita si ya hay uno en ese punto. */
export function toggleMarker(project, time, id) {
  const flip = (list = [], at) => (list.some((m) => Math.abs(m - at) < 0.05) ? list.filter((m) => Math.abs(m - at) >= 0.05) : [...list, round(at)].sort((a, b) => a - b))
  const place = id && placeOf(project, id)
  if (place && place.clip.in !== undefined && !place.clip.hold && time >= place.start && time <= place.end) return update(project, id, { markers: flip(place.clip.markers, sourceAt(place, time)) })
  return { ...project, markers: flip(project.markers, time) }
}
/** Dónde está un elemento: { clip, start, end }. */
export function placeOf(project, id) {
  const found = find(project, id)
  if (!found) return null
  return found.list === 'clips' ? layout(project)[found.index] : { clip: found.item, start: found.item.at, end: found.item.at + lengthOf(found.item) }
}
/** Marcadores de un clip en segundos del montaje. */
export const markersOf = ({ clip, start, end }) => (clip.markers ?? []).map((m) => start + (m - clip.in) / speedOf(clip)).filter((t) => t >= start - 0.001 && t <= end + 0.001)

export function update(project, id, values) {
  const found = find(project, id)
  if (!found) return project
  return { ...project, [found.list]: project[found.list].map((i) => (i.id === id ? { ...i, ...values } : i)) }
}

export function remove(project, id) {
  const found = find(project, id)
  if (!found) return project
  return { ...project, [found.list]: project[found.list].filter((i) => i.id !== id) }
}

/** Borra varios elementos a la vez, subtítulos incluidos. */
export function removeAll(project, ids) {
  const keep = (i) => !ids.includes(i.id)
  const next = { ...project }
  for (const list of LISTS) if (!project[list].every(keep)) next[list] = project[list].filter(keep)
  if (project.captions && !project.captions.items.every(keep)) next.captions = { ...project.captions, items: project.captions.items.filter(keep) }
  if (next.captions && !next.captions.items.length) delete next.captions
  return next
}

/** Archivos que salen en el montaje: { [id]: … }. En `media` puede haber más, importados y sin usar. */
export function usedMedia(project) {
  const used = new Set([...project.clips, ...project.audio, ...project.overlays].flatMap((i) => [i.media, i.lut?.id]))
  return Object.fromEntries(Object.entries(project.media).filter(([id]) => used.has(id)))
}
/** Quita del montaje y de la lista los archivos `ids`. */
export function dropMedia(project, ids) {
  const keep = (i) => !ids.includes(i.media)
  const clean = (i) => (ids.includes(i.lut?.id) ? { ...i, lut: undefined } : i)
  return {
    ...project,
    clips: project.clips.filter(keep).map(clean), audio: project.audio.filter(keep), overlays: project.overlays.filter(keep).map(clean),
    media: Object.fromEntries(Object.entries(project.media).filter(([id]) => !ids.includes(id))),
  }
}
export const importMedia = (project, items) => ({ ...project, media: { ...project.media, ...Object.fromEntries(items.map(({ id, ...media }) => [id, media])) } })

/** `index`: posición entre los clips que no se mueven. */
export const moveClip = (project, id, index) => moveClips(project, [id], index)
export function moveClips(project, ids, index) {
  const rest = project.clips.filter((c) => !ids.includes(c.id))
  rest.splice(clamp(index, 0, rest.length), 0, ...project.clips.filter((c) => ids.includes(c.id)))
  return { ...project, clips: rest }
}

/** Cambia el inicio (`edge` = 'in') o el final de un elemento `delta` segundos. */
export function trim(project, id, edge, delta) {
  const found = find(project, id)
  if (!found) return project
  const { list, item } = found
  if (item.duration !== undefined) {
    if (edge === 'out') return update(project, id, { duration: round(Math.max(MIN, item.duration + delta)) })
    const move = clamp(delta, -item.at, item.duration - MIN)
    return update(project, id, { at: round(item.at + move), duration: round(item.duration - move) })
  }
  if (item.hold) return update(project, id, { hold: round(Math.max(MIN, item.hold + (edge === 'out' ? delta : -delta))) })
  const total = project.media[item.media]?.duration ?? item.out
  const speed = speedOf(item)
  const least = MIN * speed
  if (edge === 'out') return update(project, id, { out: round(clamp(item.out + delta * speed, item.in + least, total)) })
  const move = clamp(delta * speed, list !== 'clips' ? Math.max(-item.in, -item.at * speed) : -item.in, item.out - item.in - least)
  return update(project, id, { in: round(item.in + move), ...(list !== 'clips' && { at: round(item.at + move / speed) }) })
}

/** Parte en dos lo elegido o, si no, el clip que hay en `time`. */
export function split(project, time, id) {
  const chosen = id && find(project, id)
  if (chosen && chosen.list !== 'clips') {
    const { list, item } = chosen
    const offset = time - item.at
    if (offset < MIN || lengthOf(item) - offset < MIN) return project
    const [a, b] = item.duration !== undefined
      ? [{ ...item, duration: round(offset) }, { ...item, id: newId(), at: round(time), duration: round(item.duration - offset) }]
      : [{ ...item, out: round(item.in + offset * speedOf(item)), fade: 0 }, { ...item, id: newId(), at: round(time), in: round(item.in + offset * speedOf(item)), fadeIn: 0 }]
    return { ...project, [list]: project[list].flatMap((i) => (i.id === item.id ? [a, b] : [i])) }
  }
  const spot = layout(project).findLast((l) => time > l.start && time < l.end)
  if (!spot) return project
  if (time - spot.start < MIN || spot.end - time < MIN) return project
  const { clip } = spot
  const at = round(sourceAt(spot, time))
  const second = { ...clip, id: newId(), ...(clip.hold ? { hold: round(spot.end - time) } : { in: at }) }
  delete second.transition
  return { ...project, clips: project.clips.flatMap((c) => (c === clip ? [{ ...c, ...(c.hold ? { hold: round(time - spot.start) } : { out: at }) }, second] : [c])) }
}

/** Corta en `time` y quita lo que queda a la izquierda ('in') o a la derecha ('out') de cada elemento de `ids` (o del clip que hay ahí). */
export function cutSide(project, time, side, ids = []) {
  const under = layout(project).findLast((l) => time > l.start && time < l.end)?.clip.id
  let next = project
  for (const id of ids.length ? ids : under ? [under] : []) {
    const place = placeOf(next, id)
    if (!place || time <= place.start || time >= place.end) continue
    next = trim(next, id, side, side === 'in' ? time - place.start : time - place.end)
  }
  return next
}

/** Congela el fotograma de `time` durante `seconds`, partiendo el clip. */
export function freeze(project, time, seconds = 2) {
  const spot = layout(project).findLast((l) => time >= l.start && time < l.end)
  if (!spot || spot.clip.hold) return project
  const { clip } = spot
  const at = round(sourceAt(spot, time))
  const { transition, ...rest } = clip
  const least = MIN * speedOf(clip)
  const pieces = [
    ...(at - clip.in >= least ? [{ ...rest, out: at }] : []),
    { ...rest, id: newId(), in: at, out: at, hold: seconds },
    ...(clip.out - at >= least ? [{ ...rest, id: newId(), in: at }] : []),
  ]
  if (transition) pieces[0] = { ...pieces[0], transition }
  return { ...project, clips: project.clips.flatMap((c) => (c === clip ? pieces : [c])) }
}

/** Pone una copia de `item` (de la lista `list`): los clips, tras el que hay en `time`; lo demás, en `time`. */
export function paste(project, list, item, time) {
  const copy = { ...item, id: newId() }
  if (list !== 'clips') return [{ ...project, [list]: [...project[list], { ...copy, at: round(time) }] }, copy.id]
  const index = layout(project).findLastIndex((p) => time >= p.start) + 1
  return [{ ...project, clips: project.clips.toSpliced(index, 0, copy) }, copy.id]
}
export function duplicate(project, id) {
  const { list, index, item } = find(project, id)
  return paste(project, list, item, list === 'clips' ? layout(project)[index].start : item.at + lengthOf(item))
}

/** Pasa el sonido de un clip a la pista de audio, para moverlo por separado. */
export function detachAudio(project, id) {
  const spot = layout(project).find((p) => p.clip.id === id)
  if (!spot || spot.clip.hold) return project
  const { media, in: from, out, volume, speed } = spot.clip
  const audio = { id: newId(), media, at: round(spot.start), in: from, out, volume: volume || 1, fade: 0, ...(speed && { speed }) }
  return { ...update(project, id, { volume: 0 }), audio: [...project.audio, audio] }
}

/** Quita los silencios de un clip. `peaks`: volumen del original, `rate` valores por segundo. */
export function cutSilences(project, id, peaks, rate) {
  const { item } = find(project, id)
  const from = Math.floor(item.in * rate)
  const levels = Array.from({ length: Math.ceil(item.out * rate) - from }, (_, i) => peaks[from + i] ?? 0)
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)] ?? 0
  const limit = Math.max(0.015, loud * 0.12)
  const [gap, margin] = [0.5 * rate, 0.12 * rate]
  const parts = [] // trozos con sonido, en posiciones de `levels`
  levels.forEach((level, i) => {
    if (level < limit) return
    if (parts.length && i - parts.at(-1)[1] < gap) parts.at(-1)[1] = i
    else parts.push([i, i])
  })
  const kept = parts
    .map(([a, b]) => [Math.max(item.in, item.in + (a - margin) / rate), Math.min(item.out, item.in + (b + 1 + margin) / rate)])
    .filter(([a, b]) => b - a >= MIN * speedOf(item) && b - a > 0.3)
  if (!kept.length || (kept.length === 1 && kept[0][1] - kept[0][0] > item.out - item.in - 0.3)) return project
  const { transition, ...rest } = item
  const pieces = kept.map(([a, b], i) => ({ ...rest, id: i ? newId() : item.id, in: round(a), out: round(b) }))
  if (transition) pieces[0].transition = transition
  return { ...project, clips: project.clips.flatMap((c) => (c.id === id ? pieces : [c])) }
}

export const updateClips = (project, values) => ({ ...project, clips: project.clips.map((c) => ({ ...c, ...values })) })

/** Ancho con que una capa llena el fotograma (o, con `inside`, cabe entera). */
function coverSize(project, { width, height }, turn, inside) {
  const [W, H] = FORMATS[project.format]
  const ratio = (H / W) * (turn % 180 ? height / width : width / height)
  return inside ? Math.min(1, ratio) : Math.max(1, ratio)
}

/** `index`: entre qué clips van los vídeos; por defecto, al final. `over`: van encima, en `time`. `main`: también las fotos entran entre los clips. */
export function addMedia(project, items, { time = 0, index = project.clips.length, track, over = false, main = false } = {}) {
  const next = { ...project, media: { ...project.media }, clips: [...project.clips], audio: [...project.audio], overlays: [...project.overlays] }
  let at = time
  let place = index
  for (const { id, ...media } of items) {
    next.media[id] = media
    if (media.kind === 'video' && over) {
      next.overlays.push({ id: newId(), media: id, at: round(at), track, in: 0, out: round(media.duration), volume: 1, x: 0.5, y: 0.5, size: round(coverSize(project, media)) })
    } else if (media.kind === 'video') {
      next.clips.splice(place++, 0, { id: newId(), media: id, in: 0, out: round(media.duration), volume: 1, zoom: 1, x: 0, y: 0 })
      next.fps ??= clamp(Math.round(media.fps) || 30, 24, 60)
    } else if (media.kind === 'image') {
      // Encima del vídeo hasta el final (un logo); sin vídeo, es una foto del montaje.
      const rest = clipsEnd(project) - at
      if (rest > MIN && !main) next.overlays.push({ id: newId(), media: id, at: round(at), track, duration: round(rest), x: 0.5, y: 0.5, size: 0.3 })
      else next.clips.splice(place++, 0, { id: newId(), media: id, in: 0, out: 0, hold: 3, volume: 0, zoom: 1, x: 0, y: 0 })
    } else if (media.kind === 'audio') {
      next.audio.push({ id: newId(), media: id, at: round(at), track, in: 0, out: round(media.duration), volume: 1, fade: media.duration > 20 ? 1.5 : 0 })
      at += media.duration
    }
  }
  return next
}

export const addText = (project, time, style = 'outline') => {
  const text = { id: newId(), text: 'Texto', at: round(time), duration: 3, x: 0.5, y: 0.5, size: 0.09, style }
  return [{ ...project, texts: [...project.texts, text] }, text.id]
}

/** Capas como si fueran clips colocados, para leerlas y dibujarlas igual. */
export const layoutOverlays = (project) => stacked(project, 'overlays').map((item) => ({ clip: item.duration !== undefined ? { ...item, in: 0, out: 0, hold: item.duration } : item, start: item.at, end: item.at + lengthOf(item), overlap: 0 }))

/** Pasa un clip a la capa de encima. Con `at` ocupa lo mismo que ocupaba; sin él, la mitad. */
export function toOverlay(project, id, at, track) {
  const place = layout(project).find((p) => p.clip.id === id)
  if (!place) return project
  const { hold, zoom, x, y, fit, transition, in: from, out, ...rest } = place.clip // eslint-disable-line no-unused-vars
  const image = project.media[rest.media].kind === 'image'
  const full = coverSize(project, project.media[rest.media], rest.turn, fit) * (zoom ?? 1)
  const overlay = { ...rest, at: round(at ?? place.start), track, x: 0.5, y: 0.5, size: at === undefined ? 0.5 : round(full), ...(image ? { duration: hold } : { in: from, out: hold ? round(from + hold) : out }) }
  return { ...project, clips: project.clips.filter((c) => c.id !== id), overlays: [...project.overlays, overlay] }
}
export function toClip(project, id, index = layout(project).findLastIndex((p) => project.overlays.find((o) => o.id === id)?.at >= (p.start + p.end) / 2) + 1) {
  const item = project.overlays.find((o) => o.id === id)
  if (!item) return project
  const { at, size, opacity, soft, duration, track, ...rest } = item // eslint-disable-line no-unused-vars
  const clip = { volume: 1, ...rest, zoom: 1, x: 0, y: 0, ...(duration !== undefined && { in: 0, out: 0, hold: duration, volume: 0 }) }
  return { ...project, clips: project.clips.toSpliced(index, 0, clip), overlays: project.overlays.filter((o) => o.id !== id) }
}

/** Pone una transición en el clip elegido o, si no, en el corte más cercano a `time`. */
export function setTransition(project, type, time, id) {
  const cuts = layout(project).slice(1)
  if (!cuts.length) return project
  const chosen = cuts.find((c) => c.clip.id === id) ?? cuts.reduce((a, b) => (Math.abs(b.start - time) < Math.abs(a.start - time) ? b : a))
  return update(project, chosen.clip.id, { transition: { type, duration: chosen.clip.transition?.duration ?? TRANSITION } })
}

/* ── Subtítulos ── */
export const CAPTIONS = { style: 'outline', size: 0.065, y: 0.8, highlight: false, items: [] }
const HOLD = 0.4 // s que aguanta en pantalla tras la última palabra
const PAUSE = 0.7 // un silencio así empieza otro subtítulo

/** Subtítulos en su sitio del montaje: [{ id, key, at, end, words: [{ w, at, end }] }]. */
export function placeCaptions(project, places = layout(project)) {
  const list = []
  for (const place of places) {
    const { clip, start } = place
    if (clip.hold) continue
    const speed = speedOf(clip)
    for (const item of project.captions?.items ?? []) {
      if (item.media !== clip.media) continue
      const words = item.words
        .filter((w) => (w.in + w.out) / 2 >= clip.in && (w.in + w.out) / 2 < clip.out)
        .map((w) => ({ w: w.w, at: start + (Math.max(w.in, clip.in) - clip.in) / speed, end: start + (Math.min(w.out, clip.out) - clip.in) / speed }))
      if (words.length) list.push({ id: item.id, key: `${clip.id}-${item.id}`, at: words[0].at, end: words.at(-1).end, words })
    }
  }
  list.sort((a, b) => a.at - b.at)
  return list.map((c, i) => ({ ...c, end: Math.max(c.at + 0.1, Math.min(c.end + HOLD, list[i + 1]?.at ?? Infinity)) }))
}

/** `words`: palabras con tiempos del montaje. Las reparte en subtítulos cortos. */
export function buildCaptions(project, words) {
  const places = layout(project)
  const [w, h] = FORMATS[project.format]
  const limit = w < h ? 26 : 42
  const items = []
  let last = null // { place, end, length }
  for (const { w: text, in: from, out: to } of words) {
    const place = places.findLast((p) => (from + to) / 2 >= p.start && (from + to) / 2 < p.end)
    if (!place || place.clip.hold) continue
    const word = { w: text, in: round(sourceAt(place, from)), out: round(sourceAt(place, Math.max(to, from + 0.05))) }
    const follows = last && last.place === place && from - last.end < PAUSE && last.length + text.length < limit && !/[.?!…]$/.test(items.at(-1).words.at(-1).w)
    if (follows) {
      items.at(-1).words.push(word)
      last = { place, end: to, length: last.length + text.length + 1 }
    } else {
      items.push({ id: newId(), media: place.clip.media, words: [word] })
      last = { place, end: to, length: text.length }
    }
  }
  return { ...project, captions: { ...CAPTIONS, ...project.captions, items } }
}

export const captionText = (item) => item.words.map((w) => w.w).join(' ')
export const styleCaptions = (project, values) => ({ ...project, captions: { ...project.captions, ...values } })
export const removeCaption = (project, id) => styleCaptions(project, { items: project.captions.items.filter((i) => i.id !== id) })
export const clearCaptions = ({ captions, ...project }) => project // eslint-disable-line no-unused-vars
/** Corrige un subtítulo. Con las mismas palabras conserva sus tiempos; si no, las reparte por longitud. */
export function writeCaption(project, id, text) {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return removeCaption(project, id)
  return styleCaptions(project, {
    items: project.captions.items.map((item) => {
      if (item.id !== id) return item
      if (parts.length === item.words.length) return { ...item, words: item.words.map((word, i) => ({ ...word, w: parts[i] })) }
      const from = item.words[0].in
      const total = parts.reduce((sum, p) => sum + p.length, 0)
      let at = from
      const words = parts.map((part) => {
        const start = at
        at += ((item.words.at(-1).out - from) * part.length) / total
        return { w: part, in: round(start), out: round(at) }
      })
      return { ...item, words }
    }),
  })
}

/** Todo lo que suena, en segundos del montaje: { media, at, in, out, volume, speed, fadeIn, fadeOut, dips? }. */
export function soundtrack(project) {
  const end = durationOf(project)
  const places = layout(project)
  // Tramos con voz, para bajar la música: se juntan los que van seguidos.
  const dips = []
  for (const { at, end: until } of project.audio.some((a) => a.duck) ? placeCaptions(project, places) : []) {
    if (dips.length && at - dips.at(-1).end < 1.2) dips.at(-1).end = until
    else dips.push({ at, end: until })
  }
  const clips = places.map(({ clip, start, overlap }, i) => ({
    media: clip.media, at: start, in: clip.in, out: clip.out, volume: clip.volume ?? 1, speed: speedOf(clip), fadeIn: overlap, fadeOut: places[i + 1]?.overlap ?? 0,
  }))
  const audio = project.audio.filter((a) => a.at < end && !trackState(project, 'audio', a.track).muted).map((a) => {
    const speed = speedOf(a)
    const out = Math.min(a.out, a.in + (end - a.at) * speed)
    const half = (out - a.in) / speed / 2
    return { media: a.media, at: a.at, in: a.in, out, volume: a.volume ?? 1, speed, fadeIn: Math.min(a.fadeIn ?? 0, half), fadeOut: Math.min(a.fade ?? 0, half), dips: a.duck ? dips : null }
  })
  const over = project.overlays.filter((o) => o.duration === undefined && o.at < end && !trackState(project, 'overlays', o.track).muted).map((o) => {
    const speed = speedOf(o)
    const soft = o.soft ? 0.3 : 0
    return { media: o.media, at: o.at, in: o.in, out: Math.min(o.out, o.in + (end - o.at) * speed), volume: o.volume ?? 1, speed, fadeIn: soft, fadeOut: soft }
  })
  return [...(trackState(project, 'clips').muted ? [] : clips), ...audio, ...over].filter((s) => s.volume > 0 && s.out > s.in)
}

/** Completa y repasa un proyecto que viene de fuera (la nube, otro ordenador o Claude): nada fuera de rango. */
export function tidy(raw) {
  const project = { ...emptyProject(), ...raw }
  const number = (value, fallback, min = -Infinity, max = Infinity) => (Number.isFinite(value) ? clamp(value, min, max) : fallback)
  const common = (i) => ({
    ...i, id: i.id ?? newId(),
    ...(i.speed !== undefined && { speed: number(i.speed, 1, 0.1, 8) }),
    ...(i.volume !== undefined && { volume: number(i.volume, 1, 0, 2) }),
  })
  const known = (i) => Boolean(project.media[i.media])
  const cut = (i) => {
    const total = project.media[i.media].duration ?? 0
    const from = number(i.in, 0, 0, Math.max(0, total - MIN))
    return { ...i, in: from, out: number(i.out, total, Math.min(total, from + MIN), total) }
  }
  return settle({
    ...project,
    markers: (Array.isArray(project.markers) ? project.markers : []).filter(Number.isFinite),
    tracks: project.tracks ?? {},
    format: FORMATS[project.format] ? project.format : '9:16',
    clips: project.clips.filter(known).map(common).map((i) => {
      const image = project.media[i.media].kind === 'image'
      if (image || i.hold) return { ...i, in: number(i.in, 0, 0), out: number(i.in, 0, 0), hold: number(i.hold, 3, MIN, 600) }
      return cut(i)
    }),
    audio: project.audio.filter(known).map(common).map((i) => ({ ...cut(i), at: number(i.at, 0, 0) })),
    overlays: project.overlays.filter(known).map(common).map((i) => ({
      ...(project.media[i.media].kind === 'image' ? { ...i, duration: number(i.duration, 3, MIN) } : cut(i)),
      at: number(i.at, 0, 0), x: number(i.x, 0.5, -0.5, 1.5), y: number(i.y, 0.5, -0.5, 1.5), size: number(i.size, 0.3, 0.02, 16),
    })),
    texts: project.texts.map((i) => ({ ...i, id: i.id ?? newId(), text: String(i.text ?? ''), at: number(i.at, 0, 0), duration: number(i.duration, 3, MIN), x: number(i.x, 0.5, 0, 1), y: number(i.y, 0.5, 0, 1), size: number(i.size, 0.09, 0.02, 0.5), style: i.style ?? 'outline' })),
  })
}
