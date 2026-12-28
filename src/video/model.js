/**
 * Proyecto de vídeo: una lista de instrucciones, sin vídeos dentro. Es lo que se guarda en `video_projects.data`
 * y lo que también puede editar la IA. Tiempos en segundos.
 *
 * format: '9:16' | '16:9' | '1:1' | '4:5'
 * fps: fotogramas por segundo al exportar
 * media:  { [id]: { name, size, modified, kind: 'video' | 'audio', duration, width, height, fps } }
 * clips:  [{ id, media, in, out, volume, zoom, x, y, fit?: 'contain', transition?: { type, duration } }]
 *         Van seguidos. `in`/`out`: trozo del original. `transition`: cómo entra este clip desde el anterior (se solapan).
 *         `x`/`y`: encuadre de -1 a 1 dentro de lo que sobra.
 * audio:  [{ id, media, at, in, out, volume, fade }]   `at`: segundo del montaje en que empieza. `fade`: segundos de fundido al final.
 * texts:  [{ id, text, at, duration, x, y, size, style: 'outline' | 'box' | 'plain' }]   `x`/`y`: centro, de 0 a 1. `size`: parte del lado corto.
 * captions?: { style, size, y, highlight, items: [{ id, media, words: [{ w, in, out }] }] }
 *         Subtítulos. Los tiempos son del archivo original, no del montaje: al cortar o mover un clip, lo siguen.
 */
export const FORMATS = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] }
export const TRANSITIONS = [{ id: 'none', label: 'Nada' }, { id: 'fade', label: 'Fundir' }, { id: 'black', label: 'Negro' }, { id: 'slide', label: 'Deslizar' }, { id: 'zoom', label: 'Zoom' }]
export const MIN = 0.2 // lo más corto que puede ser un trozo
export const TRANSITION = 0.5

export const emptyProject = (format = '9:16') => ({ format, fps: null, media: {}, clips: [], audio: [], texts: [] })
export const newId = () => crypto.randomUUID().slice(0, 8)
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
const round = (n) => Math.round(n * 1000) / 1000

/** Lado corto → tamaño del fotograma, en pares. */
export function frameSize(format, short) {
  const [w, h] = FORMATS[format] ?? FORMATS['9:16']
  const scale = short / Math.min(w, h)
  return { width: Math.round((w * scale) / 2) * 2, height: Math.round((h * scale) / 2) * 2 }
}

/** Dónde cae cada clip en el montaje. `overlap`: segundos que comparte con el anterior. */
export function layout(project) {
  let time = 0
  let previous = null
  return project.clips.map((clip) => {
    const length = clip.out - clip.in
    const wanted = previous && clip.transition ? clip.transition.duration : 0
    const overlap = previous ? Math.min(wanted, length / 2, previous / 2) : 0
    const start = time - overlap
    time = start + length
    previous = length
    return { clip, start, end: time, overlap }
  })
}

export const clipsEnd = (project) => layout(project).at(-1)?.end ?? 0
export const lengthOf = (item) => item.duration ?? item.out - item.in
/** Dura lo que el vídeo; sin vídeo, lo que el resto. */
export const durationOf = (project) => clipsEnd(project) || Math.max(0, ...[...project.audio, ...project.texts].map((i) => i.at + lengthOf(i)))

const LISTS = ['clips', 'audio', 'texts']
export function find(project, id) {
  for (const list of LISTS) {
    const index = project[list].findIndex((i) => i.id === id)
    if (index >= 0) return { list, index, item: project[list][index] }
  }
  return null
}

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

/** Archivos que salen en el montaje: { [id]: … }. En `media` puede haber más, importados y sin usar. */
export function usedMedia(project) {
  const used = new Set([...project.clips, ...project.audio].map((i) => i.media))
  return Object.fromEntries(Object.entries(project.media).filter(([id]) => used.has(id)))
}
export const importMedia = (project, items) => ({ ...project, media: { ...project.media, ...Object.fromEntries(items.map(({ id, ...media }) => [id, media])) } })

export function moveClip(project, id, index) {
  const clip = project.clips.find((c) => c.id === id)
  const rest = project.clips.filter((c) => c.id !== id)
  rest.splice(clamp(index, 0, rest.length), 0, clip)
  return { ...project, clips: rest }
}

/** Cambia el inicio (`edge` = 'in') o el final de un elemento `delta` segundos. */
export function trim(project, id, edge, delta) {
  const found = find(project, id)
  if (!found) return project
  const { list, item } = found
  if (list === 'texts') {
    if (edge === 'out') return update(project, id, { duration: round(Math.max(MIN, item.duration + delta)) })
    const move = clamp(delta, -item.at, item.duration - MIN)
    return update(project, id, { at: round(item.at + move), duration: round(item.duration - move) })
  }
  const total = project.media[item.media]?.duration ?? item.out
  if (edge === 'out') return update(project, id, { out: round(clamp(item.out + delta, item.in + MIN, total)) })
  const move = clamp(delta, list === 'audio' ? Math.max(-item.in, -item.at) : -item.in, item.out - item.in - MIN)
  return update(project, id, { in: round(item.in + move), ...(list === 'audio' && { at: round(item.at + move) }) })
}

/** Parte en dos lo elegido o, si no, el clip que hay en `time`. */
export function split(project, time, id) {
  const chosen = id && find(project, id)
  if (chosen && chosen.list !== 'clips') {
    const { list, item } = chosen
    const offset = time - item.at
    if (offset < MIN || lengthOf(item) - offset < MIN) return project
    const [a, b] = list === 'texts'
      ? [{ ...item, duration: round(offset) }, { ...item, id: newId(), at: round(time), duration: round(item.duration - offset) }]
      : [{ ...item, out: round(item.in + offset), fade: 0 }, { ...item, id: newId(), at: round(time), in: round(item.in + offset) }]
    return { ...project, [list]: project[list].flatMap((i) => (i.id === item.id ? [a, b] : [i])) }
  }
  const spot = layout(project).findLast((l) => time > l.start && time < l.end)
  if (!spot) return project
  const at = spot.clip.in + time - spot.start
  if (at - spot.clip.in < MIN || spot.clip.out - at < MIN) return project
  const second = { ...spot.clip, id: newId(), in: round(at) }
  delete second.transition
  return { ...project, clips: project.clips.flatMap((c) => (c.id === spot.clip.id ? [{ ...c, out: round(at) }, second] : [c])) }
}

/** `index`: entre qué clips van los vídeos; por defecto, al final. */
export function addMedia(project, items, time, index = project.clips.length) {
  const next = { ...project, media: { ...project.media }, clips: [...project.clips], audio: [...project.audio] }
  let at = time
  let place = index
  for (const { id, ...media } of items) {
    next.media[id] = media
    if (media.kind === 'video') {
      next.clips.splice(place++, 0, { id: newId(), media: id, in: 0, out: round(media.duration), volume: 1, zoom: 1, x: 0, y: 0 })
      next.fps ??= clamp(Math.round(media.fps) || 30, 24, 60)
    } else {
      next.audio.push({ id: newId(), media: id, at: round(at), in: 0, out: round(media.duration), volume: 1, fade: media.duration > 20 ? 1.5 : 0 })
      at += media.duration
    }
  }
  return next
}

export const addText = (project, time, style = 'outline') => {
  const text = { id: newId(), text: 'Texto', at: round(time), duration: 3, x: 0.5, y: 0.5, size: 0.09, style }
  return [{ ...project, texts: [...project.texts, text] }, text.id]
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
  for (const { clip, start } of places) {
    for (const item of project.captions?.items ?? []) {
      if (item.media !== clip.media) continue
      const words = item.words
        .filter((w) => (w.in + w.out) / 2 >= clip.in && (w.in + w.out) / 2 < clip.out)
        .map((w) => ({ w: w.w, at: start + Math.max(w.in, clip.in) - clip.in, end: start + Math.min(w.out, clip.out) - clip.in }))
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
    if (!place) continue
    const shift = place.clip.in - place.start
    const word = { w: text, in: round(from + shift), out: round(Math.max(to, from + 0.05) + shift) }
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

/** Todo lo que suena, en segundos del montaje: { media, at, in, out, volume, fadeIn, fadeOut }. */
export function soundtrack(project) {
  const end = durationOf(project)
  const places = layout(project)
  const clips = places.map(({ clip, start, overlap }, i) => ({
    media: clip.media, at: start, in: clip.in, out: clip.out, volume: clip.volume ?? 1, fadeIn: overlap, fadeOut: places[i + 1]?.overlap ?? 0,
  }))
  const audio = project.audio.filter((a) => a.at < end).map((a) => {
    const out = Math.min(a.out, a.in + end - a.at)
    return { media: a.media, at: a.at, in: a.in, out, volume: a.volume ?? 1, fadeIn: 0, fadeOut: Math.min(a.fade ?? 0, (out - a.in) / 2) }
  })
  return [...clips, ...audio].filter((s) => s.volume > 0 && s.out > s.in)
}
