import { isCrossing } from './crossing'
import { convertKeys, keyTime, resolve, setValues, shiftKeys, toggleKeys } from './keys'
import { FASTEST, lengthOf, offsetOf, SLOWEST, sourceFrom, speedOf, toCurve, toPoints } from './speed'

export { lengthOf, speedOf } from './speed'

/**
 * Proyecto de vídeo: una lista de instrucciones, sin vídeos dentro. Es lo que se guarda en `video_projects.data`
 * y lo que también puede editar la IA. Tiempos en segundos.
 *
 * v: 3 (ver `upgrade`)   format: uno de FORMATS   fps, short: fotogramas por segundo y lado corto al exportar
 * markers: [s]   Marcadores de la línea de tiempo. Un clip, audio o capa puede tener los suyos (`markers`, segundos del original).
 * tracks: { 'clips' | 'captions-0' | 'texts-0' | 'overlays-1' | 'audio-0'…: { hidden?, muted?, locked? } }
 *         Un subproyecto es un archivo más, con `kind: 'nest'` y otro proyecto dentro (nest.js).
 * media:  { [id]: { name, size, modified, kind: 'video' | 'audio' | 'image' | 'lut', duration, width, height, fps } }
 * clips:  [{ id, media, at, in, out, volume, zoom, x, y, fit?: 'contain' | 'blur', transition?: { type, duration },
 *           speed? | curve? (speed.js), pitch?, hold?, angle?, opacity?, flip?: true, turn?: 90 | 180 | 270, color?, filter?, lut?: { id, amount },
 *           chroma?: { color, range, soft }, cutout?: true, matte?, person? (matte.js), brush?: [{ erase, size, points }] (cutout.js), stable?: 'low' | 'mid' | 'high' (steady.js),
 *           smooth?: 'mix' | 'flow' (smooth.js), enter?, exit? (animate.js), keys? (keys.js), fadeIn?, fade?, gain?, denoise? }]
 *         `speed`: 2 = el doble de rápido. `hold`: imagen congelada en `in` durante esos segundos.  `color` y `filter`: ver look.js.
 *         `lut`: 'vlog', 'slog3' o el id de un archivo .cube. Una foto es un clip con `hold`.
 * overlays: [{ id, media, at, x, y, size, …}]   Encima del vídeo: con `duration` si es imagen; con `in`, `out`, `speed?`
 *         y `volume` si es vídeo. `x`/`y`: centro, de 0 a 1. `size`: ancho, de 0 a 1 del fotograma. Admiten flip, turn, color, filter y lut.
 *         Los clips van en la pista de abajo, cada uno en su `at` y con los huecos que se quieran. `in`/`out`: trozo del original. `transition`: cómo entra este clip desde el anterior (se solapan).
 *         `x`/`y`: cuánto se aparta del centro, en partes del fotograma. `gain`: volumen para normalizar. `pitch`: el tono cambia con la velocidad.
 * audio:  [{ id, media, at, in, out, volume, fade, fadeIn?, speed?, duck?: true }]   `at`: segundo del montaje en que empieza.
 *         `fade`/`fadeIn`: segundos de fundido al final y al principio. `duck`: baja donde se habla (`voicesOf`).
 *         Con `shape` es una forma (shapes.js) en vez de letras.
 * texts:  [{ id, text, at, duration, x, y, size, color, gradient? (segundo color), bend? (curva, de -1 a 1), font?, bold?: false, italic?, stroke?: { color, width }, box?: { color, opacity },
 *           shadow?: { color, blur }, align?, spacing?, line?, angle?, opacity?, enter?, exit?, keys? }]   `x`/`y`: centro, de 0 a 1. `size`: parte del lado corto.
 * effects: [{ id, type, at, duration, amount?, speed?, color?, filter?, lut? }]   Efecto (effects.js), capa de ajuste (`type: 'adjust'`) o zona tapada (`type: 'zone'`, ver zone.js) sobre todo lo de abajo.
 * background?: color del fondo.   Cualquier elemento puede llevar `group`: los del mismo grupo se eligen y se mueven juntos.
 * Otros ajustes de clips y capas: reverse?: true, crop?: { l, t, r, b } (partes que se quitan de cada lado), blend? (solo capas), loop?: { type, speed } (animate.js),
 *         ease?: true (claves suaves). Textos: behind?: true (detrás de las personas).
 * captions: [{ id, at, duration, words: [{ w, in, out }] }]   Subtítulos: van por su cuenta, como los textos. `in`/`out`: segundos desde que empieza el subtítulo.
 * captionStyle: { style, size, y, highlight: false | true (color) | 'box' (caja), font?, color?, accent?, back?, upper?, bare? (sin puntos, comas ni exclamaciones), only? (palabra a palabra) }   Aspecto de todos los subtítulos.
 */
export const FORMATS = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5], '3:4': [3, 4], '4:3': [4, 3], '21:9': [21, 9], '2:1': [2, 1] }
/** `dirs`: hacia dónde puede ir. `time`: lo que suele durar. Las tres primeras secciones se hacen en crossing.js. */
const AROUND = ['left', 'right', 'up', 'down']
export const TRANSITIONS = [
  { id: 'none', label: 'Nada' },
  ...[['pan', 'Barrido de cámara', AROUND], ['push', 'Zoom continuo', ['in', 'out']], ['roll', 'Giro continuo', ['right', 'left']], ['warp', 'Zoom de lente', ['in', 'out']], ['shake', 'Golpe de cámara', null, 0.4]].map(([id, label, dirs, time = 0.6]) => ({ id, label, dirs, time, group: 'Cámara' })),
  ...[['dissolve', 'Fundido de cine', null, 1], ['morph', 'Corte fluido', null, 0.3], ['leak', 'Fuga de luz', null, 1], ['filmburn', 'Película quemada', null, 1], ['flash', 'Fogonazo', null, 0.5], ['luma', 'Fundido por luces', ['in', 'out'], 1], ['defocus', 'Desenfoque de lente', null, 0.9], ['slip', 'Salto de película', ['up', 'down'], 0.5]].map(([id, label, dirs, time]) => ({ id, label, dirs, time, group: 'Cine' })),
  ...[['softwipe', 'Barrido suave', AROUND], ['sweep', 'Barrido de luz', AROUND], ['ink', 'Tinta', null, 1.2], ['slices', 'Franjas', ['up', 'down', 'left', 'right'], 0.7], ['glass', 'Cristal'], ['melt', 'Líquido']].map(([id, label, dirs, time = 0.8]) => ({ id, label, dirs, time, group: 'Con estilo' })),
  ...Object.entries({ fade: 'Fundir', black: 'Negro', white: 'Destello', blur: 'Desenfoque', zoom: 'Zoom', pull: 'Alejar', whip: 'Latigazo', spin: 'Giro', slide: 'Deslizar', right: 'Deslizar al revés', up: 'Subir', down: 'Bajar', swap: 'Empujar', wipe: 'Barrido', circle: 'Círculo', doors: 'Puertas', clock: 'Reloj', blinds: 'Persianas', iris: 'Diafragma', diagonal: 'Diagonal', squares: 'Cuadros', glitch: 'Interferencia', pixel: 'Píxeles', colors: 'Colores separados', burn: 'Quemado', strobe: 'Parpadeo' }).map(([id, label]) => ({ id, label, group: 'Básicas' })),
]
export const transitionOf = (id) => TRANSITIONS.find((t) => t.id === id)
/** Una transición nueva de ese tipo. Conserva lo que ya se había ajustado y le sirve. */
export function newTransition(type, old) {
  const { dirs, time = TRANSITION } = transitionOf(type)
  return { type, duration: old?.duration ?? time, ...(dirs && { dir: dirs.includes(old?.dir) ? old.dir : dirs[0] }), ...(old?.amount && isCrossing(type) && { amount: old.amount }) }
}
export const BLENDS = [['', 'Normal'], ['screen', 'Trama'], ['multiply', 'Multiplicar'], ['overlay', 'Superponer'], ['soft-light', 'Luz suave'], ['hard-light', 'Luz fuerte'], ['lighten', 'Aclarar'], ['darken', 'Oscurecer'], ['color-dodge', 'Sobreexponer'], ['color-burn', 'Subexponer'], ['difference', 'Diferencia'], ['luminosity', 'Luminosidad']]
const MIN = 0.08 // lo más corto que puede ser un trozo
export const TRANSITION = 0.5

export const CAPTIONS = { style: 'outline', size: 0.065, y: 0.8, highlight: false }
export const emptyProject = (format = '9:16') => ({ v: 3, format, fps: null, media: {}, clips: [], audio: [], texts: [], overlays: [], effects: [], captions: [], captionStyle: CAPTIONS, markers: [], tracks: {} })
export const newId = () => crypto.randomUUID().slice(0, 8)
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
export const round = (n) => Math.round(n * 1000) / 1000
/** Ancho entre alto de un formato. */
export const formatRatio = (format) => { const [w, h] = FORMATS[format] ?? FORMATS['9:16']; return w / h }

/** Lado corto → tamaño del fotograma, en pares. */
/** El formato que más se parece a esa proporción (ancho entre alto). */
export const formatNear = (ratio) => Object.keys(FORMATS).reduce((best, f) => { const off = (k) => Math.abs(Math.log(FORMATS[k][0] / FORMATS[k][1] / ratio)); return off(f) < off(best) ? f : best })
export function frameSize(format, short) {
  const [w, h] = FORMATS[format] ?? FORMATS['9:16']
  const scale = short / Math.min(w, h)
  return { width: Math.round((w * scale) / 2) * 2, height: Math.round((h * scale) / 2) * 2 }
}

/** Segundo del original que se ve en `time`. */
/** Stop motion: el tiempo avanza a saltos, `item.stop` por segundo. */
export const stepped = ({ stop }, time) => (stop ? Math.floor(time * stop + 0.001) / stop : time)
export const sourceAt = ({ clip, start }, time) => (clip.hold ? clip.in : sourceFrom(clip, stepped(clip, time - start)))

/** Lo que se solapan dos clips con transición: como mucho, medio clip. */
const overlapOf = (clip, previous) => (previous && clip.transition ? Math.min(clip.transition.duration, lengthOf(clip) / 2, lengthOf(previous) / 2) : 0)
/** Entre dos clips pegados puede quedar menos de un fotograma por los redondeos: ese hueco saldría en negro. */
const upTo = (end, next) => (next && next.at > end && next.at - end < 0.02 ? next.at : end)
/** Los clips con su sitio en el montaje, en orden. `overlap`: segundos que comparte con el anterior. */
export function layout(project) {
  return project.clips.map((clip, i) => {
    const previous = project.clips[i - 1]
    const start = clip.at ?? 0
    return { clip, start, end: upTo(start + lengthOf(clip), project.clips[i + 1]), overlap: previous && clip.transition ? clamp(previous.at + lengthOf(previous) - start, 0, lengthOf(clip) / 2) : 0 }
  })
}
/** Clips que empiezan justo donde acaba el anterior. */
export const joined = (places, i) => i > 0 && places[i].start - places[i - 1].end < 0.02

/**
 * Deja los clips ordenados y sin pisarse. Los que han cambiado respecto a `before` van donde se han puesto: si caen
 * sobre la primera mitad de otro, delante; si no, detrás. Los siguientes solo se corren si hace falta.
 */
function settleClips(clips, before) {
  const same = new Set(before)
  const still = before ? clips.filter((c) => same.has(c)) : clips
  const list = [...still].sort((a, b) => a.at - b.at)
  for (const clip of before ? clips.filter((c) => !same.has(c)).sort((a, b) => a.at - b.at) : []) {
    const under = list.find((o) => clip.at > o.at + 0.001 && clip.at < o.at + lengthOf(o) - 0.001 && !clip.transition)
    const index = under ? list.indexOf(under) + (clip.at < under.at + lengthOf(under) / 2 ? 0 : 1) : list.findIndex((o) => o.at >= clip.at - 0.001)
    list.splice(index < 0 ? list.length : index, 0, under && clip.at < under.at + lengthOf(under) / 2 ? { ...clip, at: under.at } : clip)
  }
  let previous = null
  return list.map((clip) => {
    const least = previous ? previous.at + lengthOf(previous) - overlapOf(clip, previous) : 0
    const placed = clip.at < least - 0.0005 ? { ...clip, at: round(least) } : clip
    previous = placed
    return placed
  })
}

/** Quita los huecos entre clips. */
export function closeGaps(project) {
  let previous = null
  return { ...project, clips: project.clips.map((clip) => { previous = { ...clip, at: previous ? round(previous.at + lengthOf(previous) - overlapOf(clip, previous)) : 0 }; return previous }) }
}
/** Deja `gap` segundos en negro antes de un clip: lo que empieza ahí o después se corre entero. */
export function openGap(project, id, gap) {
  const { start } = placeOf(project, id)
  // Un letrero o un subtítulo que acababa justo después no se queda sobre el negro.
  const move = (item) => (item.at >= start - 0.02 ? { ...item, at: round(item.at + gap) } : item.duration && item.at + item.duration > start && item.at + item.duration < start + gap && start - item.at >= 0.3 ? { ...item, duration: round(start - item.at) } : item)
  const clips = project.clips.map((c) => (c.id === id ? { ...move({ ...c, at: Math.max(c.at, start) }), transition: undefined } : move(c)))
  // Un filtro o un efecto que cogía los dos planos los sigue cogiendo.
  const stretch = (item) => (item.at < start - 0.02 && item.at + item.duration > start + 0.02 ? { ...item, duration: round(item.duration + gap) } : move(item))
  return { ...project, ...Object.fromEntries(['overlays', 'texts', 'captions', 'audio'].map((list) => [list, project[list].map(move)])), effects: project.effects.map(stretch), clips, ...(project.markers && { markers: project.markers.map((m) => (m >= start - 0.02 ? round(m + gap) : m)) }) }
}
/** Capítulo: negro y un rótulo enorme que sigue un poco sobre el plano que viene. `small`: la hora, debajo. Devuelve [proyecto, ids]. */
export function addChapter(project, id, title, { small, gap = 2.5, over = 2, look } = {}) {
  const { start } = placeOf(project, id)
  const [w, h] = FORMATS[project.format]
  const duration = gap + over
  const words = String(title).trim().toLocaleUpperCase('es')
  // Anton: cada letra ocupa unas 0,46 veces su alto.
  const size = round(Math.min(0.42, (0.78 * w) / Math.min(w, h) / Math.max(3, words.length) / 0.46))
  const style = { color: '#ffffff', stroke: undefined, font: 'Anton', ...look }
  const y = small ? 0.43 : 0.5
  let [next, big] = addText(openGap(project, id, gap), start, { ...style, text: words, duration, size, y })
  const ids = [big]
  if (small) {
    const [with2, key] = addText(next, start, { ...style, text: String(small), duration, size: round(size * 0.3), y: round(y + (size * 0.72 * Math.min(w, h)) / h) })
    next = with2; ids.push(key)
  }
  return [next, ids]
}
/** Corre `by` segundos los clips que van seguidos a partir de la posición `index`. */
function shiftRun(clips, index, by) {
  const next = [...clips]
  for (let i = index; i < clips.length; i++) {
    if (i > index && clips[i].at - (clips[i - 1].at + lengthOf(clips[i - 1])) > 0.02) break
    next[i] = { ...clips[i], at: round(clips[i].at + by) }
  }
  return next
}

export const clipsEnd = (project) => Math.max(0, ...layout(project).map((p) => p.end))
/** Dura hasta lo último que se ve; si no hay imagen, hasta que acabe el sonido. */
export function durationOf(project) {
  const end = (list) => Math.max(0, ...list.map((i) => i.at + lengthOf(i)))
  return end([...project.clips, ...project.overlays, ...project.texts]) || end(project.audio)
}

export const LISTS = ['clips', 'audio', 'texts', 'overlays', 'effects', 'captions']
export function find(project, id) {
  for (const list of LISTS) {
    const index = project[list].findIndex((i) => i.id === id)
    if (index >= 0) return { list, index, item: project[list][index] }
  }
  return null
}

/* ── Pistas. Cada texto, capa y audio está en una (`track`, desde 0); en una pista no hay dos cosas a la vez. ── */
export const TIMED = ['captions', 'texts', 'effects', 'overlays', 'audio']
/** Clave de una pista en `project.tracks`: { [clave]: { hidden?, muted?, locked? } }. */
const trackKey = (list, track = 0) => (TIMED.includes(list) ? `${list}-${track}` : list)
export const trackState = (project, list, track) => project.tracks?.[trackKey(list, track)] ?? {}
export const setTrack = (project, list, track, values) => ({ ...project, tracks: { ...project.tracks, [trackKey(list, track)]: { ...trackState(project, list, track), ...values } } })
export const tracksOf = (project, list) => Math.max(0, ...project[list].map((i) => (i.track ?? 0) + 1))

/** Lo que ha cambiado respecto a `before` y pisa a otra cosa de su pista pasa a la siguiente libre. */
export function settle(project, before) {
  let next = project
  if (project.clips !== before?.clips) {
    const clips = settleClips(project.clips, before?.clips)
    if (clips.length !== project.clips.length || clips.some((c, i) => c !== project.clips[i])) next = { ...next, clips }
  }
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
export const shownCaptions = (project) => stacked(project, 'captions')
export const shownTexts = (project) => stacked(project, 'texts')
export const shownEffects = (project) => stacked(project, 'effects')

/* ── Marcadores: en la línea de tiempo (`project.markers`, segundos) o en un clip (`item.markers`, segundos del original) ── */
/** Pone un marcador, o lo quita si ya hay uno en ese punto. */
export function toggleMarker(project, time, id) {
  const flip = (list = [], at) => (list.some((m) => Math.abs(m - at) < 0.05) ? list.filter((m) => Math.abs(m - at) >= 0.05) : [...list, round(at)].sort((a, b) => a - b))
  const place = id && placeOf(project, id)
  if (place && place.clip.in !== undefined && !place.clip.hold && time >= place.start && time <= place.end) return update(project, id, { markers: flip(place.clip.markers, sourceAt(place, time)) })
  return { ...project, markers: flip(project.markers, time) }
}
/** Solo lo que hay entre dos segundos del montaje, empezando en 0. */
export function slice(project, from, to) {
  let next = project
  for (const list of LISTS) {
    for (const { id } of project[list]) {
      const place = placeOf(next, id)
      if (place.end <= from + 0.02 || place.start >= to - 0.02) { next = remove(next, id); continue }
      if (place.end > to) next = trim(next, id, 'out', to - place.end)
      if (place.start < from) next = trim(next, id, 'in', from - place.start)
    }
  }
  const shift = (i) => ({ ...i, at: round(Math.max(0, i.at - from)) })
  return { ...next, ...Object.fromEntries(LISTS.map((l) => [l, next[l].map(shift)])) }
}
/** Elementos nuevos o distintos entre dos versiones, en orden de tiempo. */
export function changedIds(before, after) {
  return LISTS.flatMap((list) => { const old = new Set(before[list]); return after[list].filter((i) => !old.has(i)) }).sort((a, b) => a.at - b.at).map((i) => i.id)
}
/** Dónde está un elemento: { clip, start, end }. */
export function placeOf(project, id) {
  const found = find(project, id)
  if (!found) return null
  return found.list === 'clips' ? layout(project)[found.index] : { clip: found.item, start: found.item.at, end: found.item.at + lengthOf(found.item), overlap: 0 }
}
/** Marcadores de un clip en segundos del montaje. */
export const markersOf = ({ clip, start, end }) => (clip.markers ?? []).map((m) => start + offsetOf(clip, m)).filter((t) => t >= start - 0.001 && t <= end + 0.001)

export function update(project, id, values) {
  const found = find(project, id)
  if (!found) return project
  return { ...project, [found.list]: project[found.list].map((i) => (i.id === id ? { ...i, ...values } : i)) }
}

export const replace = (project, item) => { const { list } = find(project, item.id); return { ...project, [list]: project[list].map((i) => (i.id === item.id ? item : i)) } }
/** Cambia valores en el segundo `time` del montaje: si tienen fotogramas clave, guarda ahí uno. */
export function setAt(project, id, values, time) {
  const place = placeOf(project, id)
  return place ? replace(project, setValues(find(project, id).item, values, keyTime(place, time))) : project
}
/** Pone o quita un fotograma clave en `time`. */
export function toggleKey(project, id, props, time) {
  const place = placeOf(project, id)
  return place ? replace(project, toggleKeys(find(project, id).item, props, keyTime(place, time))) : project
}

export function remove(project, id) {
  const found = find(project, id)
  if (!found) return project
  return { ...project, [found.list]: project[found.list].filter((i) => i.id !== id) }
}

/** Borra varios elementos a la vez. */
export function removeAll(project, ids) {
  const keep = (i) => !ids.includes(i.id)
  const next = { ...project }
  for (const list of LISTS) if (!project[list].every(keep)) next[list] = project[list].filter(keep)
  return next
}

/** Borra y arrima: los clips que venían detrás ocupan el sitio de los que se quitan. */
export function rippleDelete(project, ids) {
  const places = layout(project)
  const rest = places.filter((p) => !ids.includes(p.clip.id))
  // El hueco que deja cada uno, sin contar lo que pisaba de sus vecinos por una transición.
  const gone = places.filter((p) => ids.includes(p.clip.id)).map((p) => ({
    start: Math.max(p.start, ...rest.filter((r) => r.start < p.start && r.end > p.start).map((r) => r.end)),
    end: Math.min(p.end, ...rest.filter((r) => r.start > p.start && r.start < p.end).map((r) => r.start)),
  }))
  const next = compact(removeAll(project, ids))
  if (!gone.length) return next
  const shift = (at) => gone.reduce((sum, p) => (p.end <= at + 0.02 ? sum + Math.max(0, p.end - p.start) : sum), 0)
  return { ...next, clips: next.clips.map((c) => { const by = shift(c.at); return by ? { ...c, at: round(c.at - by) } : c }) }
}

/** Archivos que salen en el montaje: { [id]: … }. En `media` puede haber más, importados y sin usar. */
/** `cameras`: también las cámaras de un multicámara que ahora no se ven. */
export function usedMedia(project, cameras = false) {
  const used = new Set()
  const look = (p) => {
    for (const id of [...p.clips, ...p.audio, ...p.overlays, ...p.effects].flatMap((i) => [i.media, i.lut?.id, i.person?.lut?.id])) {
      if (!id || used.has(id)) continue
      used.add(id)
      const media = project.media[id]
      if (media?.kind === 'nest') look(media.project) // y los de sus subproyectos
      if (cameras && media?.angle) look({ clips: Object.entries(project.media).filter(([, m]) => m.angle?.set === media.angle.set).map(([key]) => ({ media: key })), audio: [], overlays: [], effects: [] })
    }
  }
  look(project)
  return Object.fromEntries(Object.entries(project.media).filter(([id, m]) => used.has(id) && m.kind !== 'nest'))
}
/** Quita del montaje y de la lista los archivos `ids`, también dentro de los subproyectos. */
export function dropMedia(whole, ids) {
  const nests = Object.entries(whole.media).filter(([, m]) => m.kind === 'nest').map(([id, m]) => { const { media, ...inner } = dropMedia({ ...m.project, media: {} }, ids); return [id, { ...m, project: inner }] }) // eslint-disable-line no-unused-vars
  const project = nests.length ? { ...whole, media: { ...whole.media, ...Object.fromEntries(nests) } } : whole
  const keep = (i) => !ids.includes(i.media)
  const clean = (i) => (ids.includes(i.lut?.id) || ids.includes(i.person?.lut?.id) ? { ...i, ...(ids.includes(i.lut?.id) && { lut: undefined }), ...(ids.includes(i.person?.lut?.id) && { person: { ...i.person, lut: undefined } }) } : i)
  return {
    ...project,
    clips: project.clips.filter(keep).map(clean), audio: project.audio.filter(keep), overlays: project.overlays.filter(keep).map(clean), effects: project.effects.map(clean),
    media: Object.fromEntries(Object.entries(project.media).filter(([id]) => !ids.includes(id))),
  }
}
export const importMedia = (project, items) => ({ ...project, media: { ...project.media, ...Object.fromEntries(items.map(({ id, ...media }) => [id, media])) } })

/** Pone un clip en la posición `index` y los deja todos seguidos. */
export function moveClip(project, id, index) {
  const rest = project.clips.filter((c) => c.id !== id)
  return closeGaps({ ...project, clips: rest.toSpliced(clamp(index, 0, rest.length), 0, project.clips.find((c) => c.id === id)) })
}

/** Corre `by` segundos las palabras de un subtítulo dentro de él. */
const shiftWords = (item, by) => (item.words ? { ...item, words: item.words.map((w) => ({ ...w, in: round(w.in + by), out: round(w.out + by) })) } : item)

/** Cambia el inicio (`edge` = 'in') o el final de un elemento `delta` segundos. */
/** Cambia qué trozo del original se ve, sin mover el elemento ni su duración. `delta`: segundos del montaje. */
export function slip(project, id, delta) {
  const { item } = find(project, id) ?? {}
  if (!item || item.in === undefined || item.hold || item.curve || item.duration !== undefined) return project
  const total = project.media[item.media]?.duration ?? item.out
  const move = clamp(delta * speedOf(item) * (item.reverse ? -1 : 1), -item.in, total - item.out)
  return update(project, id, { in: round(item.in + move), out: round(item.out + move) })
}
export function trim(project, id, edge, delta) {
  const found = find(project, id)
  if (!found) return project
  const { list, item } = found
  if (item.duration !== undefined) {
    if (edge === 'out') return update(project, id, { duration: round(Math.max(MIN, item.duration + delta)) })
    const move = clamp(delta, -item.at, item.duration - MIN)
    return replace(project, { ...shiftWords(shiftKeys(item, -move), -move), at: round(item.at + move), duration: round(item.duration - move) })
  }
  // Un clip no puede pasar por encima de sus vecinos.
  const [before, after] = list === 'clips' ? [project.clips[found.index - 1], project.clips[found.index + 1]] : []
  const floor = before ? before.at + lengthOf(before) - overlapOf(item, before) : 0
  const ceiling = after ? after.at + overlapOf(after, item) - item.at : Infinity
  const length = lengthOf(item)
  if (item.hold) {
    if (edge === 'out') return update(project, id, { hold: round(clamp(length + delta, MIN, ceiling)) })
    const move = clamp(delta, floor - item.at, length - MIN)
    return replace(project, { ...shiftKeys(item, -move), at: round(item.at + move), hold: round(length - move) })
  }
  const total = project.media[item.media]?.duration ?? item.out
  if (item.reverse) {
    if (edge === 'out') return update(project, id, { in: round(clamp(sourceFrom(item, clamp(length + delta, MIN, Math.max(MIN, ceiling))), 0, item.out)) })
    const move = clamp(delta, Math.max(offsetOf(item, total), floor - item.at), length - MIN)
    return update(project, id, { out: round(Math.min(total, sourceFrom(item, move))), at: round(item.at + move) })
  }
  if (edge === 'out') return update(project, id, { out: round(clamp(sourceFrom(item, clamp(length + delta, MIN, Math.max(MIN, ceiling))), item.in, total)) })
  const move = clamp(delta, Math.max(offsetOf(item, 0), floor - item.at), length - MIN)
  return update(project, id, { in: round(Math.max(0, sourceFrom(item, move))), at: round(item.at + move) })
}

/** Mueve el corte entre un clip y el de antes: uno se alarga lo que se acorta el otro, y lo demás no se mueve. */
export function roll(project, id, delta) {
  const index = project.clips.findIndex((c) => c.id === id)
  const [left, right] = [project.clips[index - 1], project.clips[index]]
  if (!left || !right || !delta || Math.abs(left.at + lengthOf(left) - overlapOf(right, left) - right.at) > 0.05) return project
  const item = (p, one) => p.clips.find((c) => c.id === one)
  const [first, second] = delta > 0 ? [[id, 'in'], [left.id, 'out']] : [[left.id, 'out'], [id, 'in']]
  // Cuánto se ha movido de verdad ese borde: puede acabarse la toma.
  const gone = (p, [one, edge]) => (edge === 'in' ? item(p, one).at - right.at : lengthOf(item(p, one)) - lengthOf(left))
  const run = (by) => { const half = trim(project, ...first, by); const moved = gone(half, first); return [trim(half, ...second, moved), moved] }
  const [next, moved] = run(delta)
  const real = gone(next, second)
  return Math.abs(real - moved) < 0.002 ? next : run(real)[0]
}

/** Los dos trozos que quedan al cortar en el segundo `s` del original: lo que se ve antes y lo de después. */
const halves = (item, s) => (item.reverse ? [{ in: s }, { out: s }] : [{ out: s }, { in: s }])

/** Parte en dos lo elegido o, si no, el clip que hay en `time`. */
export function split(project, time, id) {
  const chosen = id && find(project, id)
  if (chosen && chosen.list !== 'clips') {
    const { list, item } = chosen
    const offset = time - item.at
    if (offset < MIN || lengthOf(item) - offset < MIN) return project
    const at = round(sourceFrom(item, offset))
    const [a, b] = item.duration !== undefined
      ? [{ ...item, duration: round(offset) }, { ...shiftKeys(item, -offset), id: newId(), at: round(time), duration: round(item.duration - offset) }]
      : [{ ...item, ...halves(item, at)[0] }, { ...item, id: newId(), at: round(time), ...halves(item, at)[1] }]
    // En el corte no hay ni fundido ni animación.
    for (const key of ['fade', 'exit']) delete a[key]
    for (const key of ['fadeIn', 'enter']) delete b[key]
    if (item.words) {
      const [first, last] = [item.words.filter((w) => (w.in + w.out) / 2 < offset), item.words.filter((w) => (w.in + w.out) / 2 >= offset)]
      if (!first.length || !last.length) return project
      a.words = first
      b.words = shiftWords({ words: last }, -offset).words
    }
    return { ...project, [list]: project[list].flatMap((i) => (i.id === item.id ? [a, b] : [i])) }
  }
  const spot = layout(project).findLast((l) => time > l.start && time < l.end)
  if (!spot) return project
  if (time - spot.start < MIN || spot.end - time < MIN) return project
  const { clip } = spot
  const at = round(sourceAt({ ...spot, clip: { ...spot.clip, stop: undefined } }, time))
  const first = { ...clip, ...(clip.hold ? { hold: round(time - spot.start) } : halves(clip, at)[0]) }
  const second = { ...shiftKeys(clip, spot.start - time), id: newId(), at: round(time), ...(clip.hold ? { hold: round(spot.end - time) } : halves(clip, at)[1]) }
  for (const key of ['fade', 'exit']) delete first[key]
  for (const key of ['transition', 'fadeIn', 'enter']) delete second[key]
  return { ...project, clips: project.clips.flatMap((c) => (c === clip ? [first, second] : [c])) }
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
/** `inside`: lo congelado ocupa el sitio de lo que seguía y nada se mueve. */
export function freeze(project, time, seconds = 2, inside = false) {
  const spot = layout(project).findLast((l) => time >= l.start && time < l.end)
  if (!spot || spot.clip.hold) return project
  const { clip } = spot
  const at = round(sourceAt(spot, time))
  const { transition, ...rest } = clip
  const still = { ...resolve(rest, at), id: newId(), in: at, out: at, hold: seconds }
  for (const key of ['keys', 'curve', 'speed', 'enter', 'exit', 'reverse', 'loop']) delete still[key]
  const least = MIN * speedOf(clip)
  const from = round(time)
  if (inside) seconds = Math.min(seconds, round(spot.end - from))
  const [before, after] = clip.reverse ? [clip.out - at, at - clip.in] : [at - clip.in, clip.out - at]
  const pieces = [
    ...(before >= least ? [{ ...rest, ...halves(clip, at)[0] }] : []),
    { ...still, at: from },
    ...(after >= least ? [{ ...rest, id: newId(), ...halves(clip, at)[1], at: round(from + seconds) }] : []),
  ]
  if (transition) pieces[0] = { ...pieces[0], transition }
  const index = project.clips.indexOf(clip)
  if (inside) {
    const made = { ...project, clips: [...project.clips.slice(0, index), ...pieces, ...project.clips.slice(index + 1)] }
    const tail = after >= least && pieces.at(-1)
    if (!tail) return made
    return spot.end - from - seconds < MIN ? { ...made, clips: made.clips.filter((c) => c !== tail).map((c) => (c.id === still.id ? { ...c, hold: round(spot.end - from) } : c)) } : trim(made, tail.id, 'out', -seconds)
  }
  // Lo que va detrás y pegado deja sitio.
  return { ...project, clips: [...project.clips.slice(0, index), ...pieces, ...shiftRun(project.clips, index, seconds).slice(index + 1)] }
}

/** Pone una copia de `item` (de la lista `list`) en `time`. */
export function paste(project, list, item, time) {
  const { transition, group, ...rest } = item // eslint-disable-line no-unused-vars
  const copy = { ...rest, id: newId(), at: round(time) }
  return [{ ...project, [list]: [...project[list], copy] }, copy.id]
}
export function duplicate(project, id) {
  const { list, item } = find(project, id)
  return paste(project, list, item, item.at + lengthOf(item))
}

/** Pasa el sonido de un clip a la pista de audio, para moverlo por separado. */
export function detachAudio(project, id) {
  const spot = layout(project).find((p) => p.clip.id === id)
  if (!spot || spot.clip.hold) return project
  const { media, in: from, out, volume, speed, curve, pitch, gain, denoise, fade, fadeIn, keys, reverse } = spot.clip
  const { volume: heard, ...left } = keys ?? {}
  const audio = { id: newId(), media, at: round(spot.start), in: from, out, volume: volume || 1, speed, curve, pitch, gain, denoise, fade, fadeIn, reverse, keys: heard && { volume: heard } }
  return { ...update(project, id, { volume: 0, keys: Object.keys(left).length ? left : undefined }), audio: [...project.audio, audio] }
}

/** Quita los silencios de un clip. `peaks`: volumen del original, `rate` valores por segundo. */
export function cutSilences(project, id, peaks, rate) {
  const { item } = find(project, id)
  if (item.reverse) return project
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
  if (kept.length === 1 && kept[0][1] - kept[0][0] > item.out - item.in - 0.3) return project
  return keepParts(project, id, kept)
}

export const updateClips = (project, values) => ({ ...project, clips: project.clips.map((c) => ({ ...c, ...values })) })

/** Ancho y alto de lo que queda tras recortar los lados. */
export const croppedSize = ({ crop }, { width, height }) => (crop ? { width: width * (1 - crop.l - crop.r), height: height * (1 - crop.t - crop.b) } : { width, height })
/** Ancho con que una capa llena el fotograma (o, con `inside`, cabe entera). */
export function coverSize(project, { width, height }, turn, inside) {
  const [W, H] = FORMATS[project.format]
  const ratio = (H / W) * (turn % 180 ? height / width : width / height)
  return inside && inside !== 'cover' ? Math.min(1, ratio) : Math.max(1, ratio)
}

/** `main`: los vídeos y las fotos van a la pista de abajo en `time`; `over`: encima. Si no, los vídeos van al final (o delante del clip `index`) y las fotos, encima. */
export function addMedia(project, items, { time = 0, index, track, over = false, main = false } = {}) {
  const next = { ...project, media: { ...project.media }, clips: [...project.clips], audio: [...project.audio], overlays: [...project.overlays] }
  let at = time
  let end = main ? time : project.clips[index]?.at ?? clipsEnd(project)
  // `take`: { in, out, hold }, si solo se quiere un trozo.
  for (const { id, take = {}, ...media } of items) {
    next.media[id] = media
    if (media.kind === 'video' && over) {
      next.overlays.push({ id: newId(), media: id, at: round(at), track, in: 0, out: round(media.duration), volume: 1, x: 0.5, y: 0.5, size: round(coverSize(project, media)), ...take })
    } else if (media.kind === 'video') {
      const clip = { id: newId(), media: id, at: round(end), in: 0, out: round(media.duration), volume: 1, zoom: 1, x: 0, y: 0, ...take }
      next.clips.push(clip)
      end += lengthOf(clip)
      next.fps ??= clamp(Math.round(media.fps) || 30, 24, 60)
    } else if (media.kind === 'image') {
      // Encima del vídeo hasta el final (un logo); sin vídeo, es una foto del montaje.
      const rest = clipsEnd(project) - at
      if (rest > MIN && !main) next.overlays.push({ id: newId(), media: id, at: round(at), track, duration: round(rest), x: 0.5, y: 0.5, size: 0.3 })
      else { next.clips.push({ id: newId(), media: id, at: round(end), in: 0, out: 0, hold: take.hold ?? 3, volume: 0, zoom: 1, x: 0, y: 0 }); end += take.hold ?? 3 }
    } else if (media.kind === 'audio') {
      next.audio.push({ id: newId(), media: id, at: round(at), track, in: 0, out: round(media.duration), volume: 1, ...(media.duration > 20 && { fade: 1.5 }), ...take })
      at += take.out ? take.out - take.in : media.duration
    }
  }
  return next
}

/** `style`: valores de un estilo de fonts.js. */
export const addText = (project, time, style = { color: '#ffffff', stroke: { color: '#000000', width: 0.16 } }) => {
  const text = { id: newId(), text: 'Texto', at: round(time), duration: 3, x: 0.5, y: 0.5, size: 0.09, ...style }
  return [{ ...project, texts: [...project.texts, text] }, text.id]
}

/** Pone un efecto (fx.js) o un filtro dentro de un clip o una capa. */
export function dress(project, id, kind, look) {
  const { item } = find(project, id)
  if (kind === 'filter') return update(project, id, { filter: { id: look, amount: 1 } })
  return item.fx?.some((f) => f.type === look) ? project : update(project, id, { fx: [...(item.fx ?? []), { type: look }] })
}
/** Lo devuelve al centro, recto y, si es del montaje, a su tamaño. */
export function resetPlace(project, id, time) {
  const over = find(project, id).item.size !== undefined
  return setAt(project, id, over ? { x: 0.5, y: 0.5, angle: 0 } : { x: 0, y: 0, angle: 0, zoom: 1 }, time)
}

/** Una pegatina es un texto con un dibujo dentro; `sticker` la distingue. */
export const STICKER = { size: 0.25, color: '#ffffff', sticker: true }
export const isSticker = (item) => Boolean(item.sticker) || (item.text !== undefined && item.size >= 0.2 && !item.stroke && /^\p{Extended_Pictographic}/u.test(item.text) && [...new Intl.Segmenter().segment(item.text)].length === 1)

/** Una zona recién puesta: del tamaño de una cara, algo por encima del centro. */
export const LENS = { x: 0.5, y: 0.5, size: 0.35, tall: 1, shape: 'oval', look: 'lens', amount: 0.4, fill: '#ffffff' }
export const ZONE = { x: 0.5, y: 0.4, size: 0.18, tall: 1.25, shape: 'oval', look: 'blur', amount: 0.8 }
/** Añade un efecto, una capa de ajuste o una zona tapada en `time`. */
export const addEffect = (project, type, time, values = type === 'zone' ? ZONE : {}) => {
  if (type === 'lens') return addEffect(project, 'zone', time, LENS)
  const effect = { id: newId(), type, at: round(time), duration: 3, ...values }
  return [{ ...project, effects: [...project.effects, effect] }, effect.id]
}

/* ── Grupos: lo que se elige y se mueve junto ── */
/** `ids` y todo lo que va en grupo con ellos. */
export function withGroups(project, ids) {
  const all = LISTS.flatMap((l) => project[l])
  const groups = new Set(all.filter((i) => i.group && ids.includes(i.id)).map((i) => i.group))
  return groups.size ? [...new Set([...ids, ...all.filter((i) => groups.has(i.group)).map((i) => i.id)])] : ids
}
export function setGroup(project, ids, on) {
  const group = on ? newId() : undefined
  return { ...project, ...Object.fromEntries(LISTS.map((l) => [l, project[l].some((i) => ids.includes(i.id)) ? project[l].map((i) => (ids.includes(i.id) ? { ...i, group } : i)) : project[l]])) }
}

/* ── Copiar el aspecto de un elemento a otros ── */
const LOOK = {
  picture: ['color', 'filter', 'lut', 'grade', 'fx', 'opacity', 'enter', 'exit', 'loop', 'flip', 'chroma', 'cutout', 'stable', 'smooth', 'round', 'border', 'shade'],
  sound: ['volume', 'gain', 'denoise', 'fadeIn', 'fade', 'studio', 'eq'],
  texts: ['size', 'color', 'font', 'bold', 'italic', 'stroke', 'box', 'shadow', 'align', 'spacing', 'line', 'opacity', 'enter', 'exit', 'loop', 'behind', 'hollow', 'round'],
}
const looks = (list) => (list === 'texts' ? LOOK.texts : list === 'audio' ? LOOK.sound : list === 'effects' ? ['color', 'filter', 'lut', 'grade', 'amount'] : [...LOOK.picture, ...LOOK.sound])
/** Solo el aspecto de un elemento, para guardarlo. */
export const lookOfItem = ({ list, item }) => Object.fromEntries([...looks(list), ...(list === 'texts' ? ['gradient', 'bend', 'text'] : [])].filter((k) => item[k] !== undefined).map((k) => [k, item[k]]))
/** `source`: { list, item }. A cada uno solo le llega lo que admite. */
export function pasteLook(project, source, ids) {
  return ids.reduce((next, id) => {
    const found = find(next, id)
    if (!found) return next
    const both = (found.list === 'texts') === (source.list === 'texts') ? looks(found.list).filter((k) => looks(source.list).includes(k)) : ['opacity', 'enter', 'exit', 'loop']
    return update(next, id, Object.fromEntries(both.map((k) => [k, source.item[k]])))
  }, project)
}

/** Cambia el archivo de un clip o una capa y conserva todo lo demás. `media`: { id, kind, duration… }. */
export function swapMedia(project, id, { id: key, ...media }) {
  const { item } = find(project, id)
  const next = { ...project, media: { ...project.media, [key]: media } }
  const values = { media: key, markers: undefined, brush: undefined, matte: undefined, person: undefined }
  if (media.kind === 'video' && !item.hold) { const length = Math.min(item.out - item.in, media.duration); Object.assign(values, { in: 0, out: round(length), curve: undefined, gain: undefined }) }
  return update(next, id, values)
}

/** Corta un clip en los segundos `cuts` del original. */
/**
 * Deja solo los trozos `kept` ([[inicio, fin]], segundos del original) de un clip, una capa o un audio, y los pega.
 * `zoom`: acerca un poco uno de cada dos trozos, para que el salto se note menos.
 */
export function keepParts(project, id, kept, { zoom } = {}) {
  const { list, item } = find(project, id)
  if (!kept.length) return project
  const { transition, markers, ...rest } = item
  let { at } = item
  const soft = 0.012 // s de fundido en cada corte, para que no haga clic
  const pieces = kept.map(([a, b], i) => {
    const piece = {
      ...rest, id: i ? newId() : item.id, in: round(a), out: round(b), at: round(at), ...(markers && { markers: markers.filter((m) => m >= a && m <= b) }),
      ...(i && { fadeIn: soft }), ...(i < kept.length - 1 && { fade: soft }), ...(i % 2 && zoom && list === 'clips' && { zoom: round((item.zoom ?? 1) * zoom) }),
    }
    at += lengthOf(piece)
    return piece
  })
  if (list !== 'clips') return { ...project, [list]: project[list].flatMap((i) => (i.id === id ? pieces : [i])) }
  if (transition) pieces[0].transition = transition
  const index = project.clips.indexOf(item)
  return { ...project, clips: [...project.clips.slice(0, index), ...pieces, ...shiftRun(project.clips, index, at - item.at - lengthOf(item)).slice(index + 1)] }
}
export function splitAt(project, id, cuts) {
  const place = placeOf(project, id)
  // Del último al primero: el trozo de delante conserva su id.
  return cuts.map((s) => place.start + offsetOf(place.clip, s)).sort((a, b) => b - a).reduce((next, time) => split(next, time, id), project)
}

/** Capas como si fueran clips colocados, para leerlas y dibujarlas igual. */
export const layoutOverlays = (project) => stacked(project, 'overlays').map((item) => ({ clip: item.duration !== undefined ? { ...item, in: 0, out: 0, hold: item.duration } : item, start: item.at, end: upTo(item.at + lengthOf(item), project.overlays.find((o) => (o.track ?? 0) === (item.track ?? 0) && o.at > item.at && Math.abs(o.at - item.at - lengthOf(item)) < 0.02)), overlap: 0 }))

/** Pasa un clip a la capa de encima. Con `at` ocupa lo mismo que ocupaba; sin él, la mitad. */
export function toOverlay(project, id, at, track) {
  const place = layout(project).find((p) => p.clip.id === id)
  if (!place) return project
  const { hold, zoom = 1, x = 0, y = 0, fit, transition, in: from, out, ...rest } = place.clip // eslint-disable-line no-unused-vars
  const image = project.media[rest.media].kind === 'image'
  const full = coverSize(project, croppedSize(rest, project.media[rest.media]), rest.turn, fit)
  const same = at !== undefined
  const overlay = {
    ...convertKeys(rest, { zoom: ['size', (v) => v * full], x: ['x', (v) => v + 0.5], y: ['y', (v) => v + 0.5] }),
    at: round(at ?? place.start), track, x: same ? x + 0.5 : 0.5, y: same ? y + 0.5 : 0.5, size: same ? round(full * zoom) : 0.5,
    ...(image ? { duration: hold } : { in: from, out: hold ? round(from + hold) : out }),
  }
  return { ...project, clips: project.clips.filter((c) => c.id !== id), overlays: [...project.overlays, overlay] }
}
/** Lo recortado con precisión, en una capa aparte encima del clip entero. Devuelve [proyecto, id de la capa]. */
export function splitMatte(project, id) {
  const { list, item } = find(project, id)
  if (!item.matte) return [project, null]
  const top = list === 'clips' ? toOverlay(project, id, layout(project).find((p) => p.clip.id === id).start).overlays.find((o) => o.id === id) : item
  const { person, fadeIn, fade, ...rest } = top // eslint-disable-line no-unused-vars
  const layer = { ...rest, ...person, id: newId(), volume: 0, group: undefined, track: Math.max(-1, ...project.overlays.map((o) => o.track ?? 0)) + 1 }
  const plain = update(project, id, { matte: undefined, person: undefined })
  return [{ ...plain, overlays: [...plain.overlays, layer] }, layer.id]
}
export function toClip(project, id, time) {
  const item = project.overlays.find((o) => o.id === id)
  if (!item) return project
  const { size, duration, track, keys, ...rest } = item // eslint-disable-line no-unused-vars
  const clip = { volume: 1, ...rest, zoom: 1, x: 0, y: 0, ...(keys?.opacity && { keys: { opacity: keys.opacity } }), ...(duration !== undefined && { in: 0, out: 0, hold: duration, volume: 0 }), at: round(time ?? item.at) }
  return { ...project, clips: [...project.clips, clip], overlays: project.overlays.filter((o) => o.id !== id) }
}

const isNested = (project, item) => project.media[item.media]?.kind === 'nest' // no tiene más que lo que se ve
/**
 * Pone, cambia o quita (null) la transición de un clip, sin mover el corte: sale de alargar los dos planos, mitad y mitad.
 * Si a las tomas no les queda material, lo que falte se consigue adelantando lo que va detrás.
 * `more`: lo que se ha alargado cada uno, para devolverlo al quitarla.
 */
export function putTransition(project, id, transition) {
  const index = project.clips.findIndex((c) => c.id === id)
  const places = layout(project)
  if (index < 1 || (!joined(places, index) && !places[index].overlap)) return project
  const old = project.clips[index].transition
  const before = project.clips[index - 1].id
  const one = (p, which) => p.clips.find((c) => c.id === which)
  const give = (p, now) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, transition: now } : c)) })
  let next = project
  if (old?.more) {
    const [a, b] = old.more
    next = trim(trim(next, before, 'out', -Math.min(a, lengthOf(one(next, before)) - MIN)), id, 'in', Math.min(b, lengthOf(one(next, id)) - MIN))
  }
  let more
  if (transition) {
    next = give(next, { ...transition, more: undefined })
    const [left, right] = [one(next, before), one(next, id)]
    // Hasta dónde llega el recorte de cada uno: más allá se vería entero.
    const spare = ({ matte, in: from, out: to }, way) => (matte && !matte.photo ? Math.max(0, way ? matte.to - to : from - matte.from) : Infinity)
    const want = Math.min(transition.duration, lengthOf(left) / 1.5, lengthOf(right) / 1.5) // se solapan, como mucho, hasta la mitad
    const tail = (by) => { next = trim(next, before, 'out', Math.min(by, spare(one(next, before), true))) }
    const grown = () => [round(lengthOf(one(next, before)) - lengthOf(left)), round(lengthOf(one(next, id)) - lengthOf(right))]
    if (!isNested(project, left)) tail(want / 2)
    if (!isNested(project, right)) next = trim(next, id, 'in', -Math.min(want - grown()[0], spare(right, false)))
    if (!isNested(project, left) && grown()[0] + grown()[1] < want - 0.002) tail(want - grown()[0] - grown()[1])
    const extra = grown()[0] + grown()[1] - overlapOf(one(next, id), one(next, before))
    if (extra > 0.002) next = trim(next, id, 'in', Math.min(extra, grown()[1]))
    more = grown()
  }
  next = give(next, transition ? { ...transition, more } : undefined)
  const [left, right] = [one(next, before), one(next, id)]
  const start = left.at + lengthOf(left) - overlapOf(right, left)
  return { ...next, clips: shiftRun(next.clips, index, round(start - right.at)), ...(!transition && next.audio.some((a) => a.joint === id) && { audio: next.audio.filter((a) => a.joint !== id) }) }
}
/** Rampa en el corte: acelera hasta `top` al acabar el plano anterior y frena desde ahí al empezar este. Lo de alrededor se junta solo. */
export function rampJoint(project, id, top = 5) {
  const index = project.clips.findIndex((c) => c.id === id)
  const places = layout(project)
  const stuck = (i) => i > 0 && i < places.length && (joined(places, i) || Boolean(places[i].overlap))
  if (!stuck(index)) return project
  const follows = stuck(index + 1)
  let { clips } = project
  for (const n of [index - 1, index]) {
    const clip = clips[n]
    if (clip.hold) continue
    const part = Math.min(0.45, 0.9 / lengthOf(clip)) // menos de un segundo de cada plano
    const speed = speedOf(clip)
    // Si ya tenía una curva, la otra punta se queda como estaba.
    const points = clip.curve ? toPoints(clip) : [[0, speed], [1, speed]]
    const curve = n < index ? [...points.filter(([p]) => p < 1 - part), [1 - part, 1], [1, top]] : [[0, top], [part, 1], ...points.filter(([p]) => p > part)]
    const next = { ...clip, speed: undefined, curve: toCurve(clip, curve) }
    clips = clips.with(n, next)
    if (n < index || follows) clips = shiftRun(clips, n + 1, round(lengthOf(next) - lengthOf(clip)))
  }
  return { ...project, clips }
}
/** Uniones donde cabe una transición: [{ id del clip que entra, time, on }]. */
export const jointsOf = (project) => { const places = layout(project); return places.filter((p, i) => joined(places, i) || p.overlap).map((p) => ({ id: p.clip.id, time: p.start + p.overlap / 2, on: Boolean(p.clip.transition) })) }
/** Pone una transición en el clip elegido o, si no, en la unión más cercana a `time`. */
export function setTransition(project, type, time, id) {
  const places = layout(project)
  const cuts = places.filter((p, i) => joined(places, i) || p.overlap)
  if (!cuts.length) return project
  const chosen = cuts.find((c) => c.clip.id === id) ?? cuts.reduce((a, b) => (Math.abs(b.start - time) < Math.abs(a.start - time) ? b : a))
  return putTransition(project, chosen.clip.id, newTransition(type))
}

/* ── Subtítulos ── */
const HOLD = 0.4 // s que aguanta en pantalla tras la última palabra
const PAUSE = 0.7 // un silencio así empieza otro subtítulo

/** Subtítulos que se ven, con segundos del montaje: [{ id, at, end, words: [{ w, at, end }] }]. */
export const placeCaptions = (project) => shownCaptions(project).map(({ id, at, duration, words }) => ({ id, at, end: at + duration, words: words.map((w) => ({ w: w.w, at: at + w.in, end: at + w.out })) })).sort((a, b) => a.at - b.at)

const letters = (words) => words.reduce((sum, w) => sum + w.w.length + 1, -1)
// Con estas no acaba un subtítulo: van con lo que sigue.
const LINKS = /^(y|o|e|u|a|de|del|al|el|la|los|las|un|una|unos|unas|en|con|por|para|que|se|me|te|le|lo|mi|tu|su|sin|si|no|es|muy|más|como|porque|pero|the|an|of|to|in|on|for|and|or|my|your)$/i
/** Parte una frase larga en trozos parecidos, mejor en una coma o una pausa y nunca detrás de una palabra de enlace. */
function halve(words, limit) {
  if (letters(words) <= limit || words.length < 2) return [words]
  const parts = Math.ceil(letters(words) / limit)
  const aim = letters(words) / parts
  let best = null
  for (let i = 1; i < words.length; i++) {
    const head = letters(words.slice(0, i))
    const end = words[i - 1]
    const cost = Math.abs(head - aim) / aim + (head > limit ? 3 : 0) + (LINKS.test(end.w) ? 0.5 : 0) - (/[,;:]$/.test(end.w) ? 0.35 : 0) - Math.min(0.3, Math.max(0, words[i].in - end.out))
    if (!best || cost < best.cost) best = { i, cost }
  }
  return [...halve(words.slice(0, best.i), limit), ...halve(words.slice(best.i), limit)]
}
/** Reparte en subtítulos cortos las palabras, con segundos del montaje. Sustituye a los que hubiera. */
export function buildCaptions(project, words) {
  const [w, h] = FORMATS[project.format]
  const limit = w < h ? 26 : 42
  const phrases = []
  for (const word of words) {
    const last = phrases.at(-1)
    if (last && !word.fresh && word.in - last.at(-1).out < PAUSE && !/[.?!…]$/.test(last.at(-1).w)) last.push(word)
    else phrases.push([word])
  }
  const groups = phrases.flatMap((phrase) => halve(phrase, limit))
  const captions = groups.map((group, i) => {
    const at = round(group[0].in)
    const end = Math.max(group.at(-1).out, at + MIN)
    const next = groups[i + 1]?.[0].in ?? Infinity
    return { id: newId(), at, track: 0, duration: round(Math.max(MIN, Math.min(end + HOLD, next) - at)), words: group.map((x) => ({ w: x.w, in: round(Math.max(0, x.in - at)), out: round(Math.max(x.out, x.in + 0.05) - at) })) }
  })
  return { ...project, captions }
}
/** Palabras de cada archivo (`wordsOf(id)`, segundos del original) → segundos del montaje, según los clips que hay ahora. `fresh`: antes de ella se ha quitado algo, así que empieza otro subtítulo. */
export function placeWords(project, wordsOf) {
  let last = null // la última palabra puesta: { media, i, out }
  return layout(project).flatMap(({ clip, start }) => (clip.hold || clip.reverse ? [] : (wordsOf(clip.media) ?? []).flatMap((w, i) => {
    if ((w.in + w.out) / 2 < clip.in || (w.in + w.out) / 2 >= clip.out) return []
    const follows = last?.media === clip.media && i === last.i + 1 && w.in - last.out < PAUSE
    last = { media: clip.media, i, out: w.out }
    return [{ w: w.w, in: start + offsetOf(clip, Math.max(w.in, clip.in)), out: start + offsetOf(clip, Math.min(w.out, clip.out)), ...(!follows && { fresh: true }) }]
  }))).sort((a, b) => a.in - b.in)
}

/** Añade subtítulos de palabras sueltas sin quitar los que hay. */
export const addCaptions = (project, words) => ({ ...project, captions: [...project.captions, ...buildCaptions(project, words).captions] })
export const captionText = (item) => item.words.map((w) => w.w).join(' ')
export const styleCaptions = (project, values) => ({ ...project, captionStyle: { ...project.captionStyle, ...values } })
export const clearCaptions = (project) => ({ ...project, captions: [] })
/** Un subtítulo escrito a mano en `time`. */
export const addCaption = (project, time, text = 'Subtítulo') => {
  const caption = { id: newId(), at: round(time), duration: 2, words: [{ w: text, in: 0, out: 2 }] }
  return [{ ...project, captions: [...project.captions, caption] }, caption.id]
}
/** Corrige un subtítulo. Con las mismas palabras conserva sus tiempos; si no, las reparte por longitud. */
export function writeCaption(project, id, text) {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return remove(project, id)
  const { words, duration } = find(project, id).item
  if (parts.length === words.length) return update(project, id, { words: words.map((word, i) => ({ ...word, w: parts[i] })) })
  const from = words[0].in
  const until = Math.min(duration, Math.max(words.at(-1).out, from + 0.1))
  const total = parts.reduce((sum, p) => sum + p.length, 0)
  let at = from
  return update(project, id, { words: parts.map((part) => { const start = at; at += ((until - from) * part.length) / total; return { w: part, in: round(start), out: round(at) } }) })
}

/** Si en un archivo se habla: lo dice su transcripción (`markVoices`, tasks.js) o que es una locución hecha aquí. */
const speaks = (project, item) => { const media = project.media[item.media]; return item.volume !== 0 && (media?.talk || /^Voz\b/.test(media?.name ?? '')) }
/** Dónde se habla en el montaje: { at, end } en orden. Los subtítulos y, sin ellos, los trozos de los archivos en que hay voz. */
export const voicesOf = (project, places = layout(project)) => [
  ...placeCaptions(project), ...project.audio.filter((a) => !a.duck && speaks(project, a)).map((a) => ({ at: a.at, end: a.at + lengthOf(a) })),
  ...(project.captions.length ? [] : places.filter(({ clip }) => !clip.hold && speaks(project, clip)).map(({ start, end }) => ({ at: start, end }))),
].sort((a, b) => a.at - b.at)

/** Todo lo que suena, en segundos del montaje: { media, at, in, out, volume, speed, fadeIn, fadeOut, dips? }. */
export function soundtrack(project) {
  const end = durationOf(project)
  const places = layout(project)
  // Tramos con voz, para bajar la música: se juntan los que van seguidos.
  const dips = []
  for (const { at, end: until } of project.audio.some((a) => a.duck) ? voicesOf(project, places) : []) {
    if (dips.length && at - dips.at(-1).end < 1.2) dips.at(-1).end = Math.max(until, dips.at(-1).end)
    else dips.push({ at, end: until })
  }
  /** Con lo que hace falta para que suene: lo del elemento, más dónde empieza y los fundidos. */
  const sound = ({ media, in: from, out, volume = 1, speed, curve, pitch, gain, denoise, studio, eq, keys, reverse, fadeIn = 0, fade = 0 }, at, extra) => {
    const base = { media, at, in: from, out, volume, studio, eq, speed, curve, pitch, gain, denoise, reverse, keys: keys?.volume && { volume: keys.volume } }
    if (at + lengthOf(base) > end) base[reverse ? 'in' : 'out'] = sourceFrom({ ...base }, end - at)
    const half = lengthOf({ ...base }) / 2
    return { ...base, fadeIn: Math.min(fadeIn, half), fadeOut: Math.min(fade, half), ...extra }
  }
  /** El volumen de su pista. */
  const tuned = (list, track) => { const level = trackState(project, list, track).volume ?? 1; return level === 1 ? {} : { level } }
  const clips = places.flatMap(({ clip, start, overlap }, i) => (clip.hold ? [] : [sound(clip, start, { fadeIn: Math.max(overlap, clip.fadeIn ?? 0), fadeOut: Math.max(places[i + 1]?.overlap ?? 0, clip.fade ?? 0), ...tuned('clips') })]))
  const audio = project.audio.filter((a) => a.at < end && !trackState(project, 'audio', a.track).muted).map((a) => sound(a, a.at, { dips: a.duck ? dips : null, ...tuned('audio', a.track) }))
  const over = project.overlays.filter((o) => o.duration === undefined && o.at < end && !trackState(project, 'overlays', o.track).muted).map((o) => sound(o, o.at, tuned('overlays', o.track)))
  const all = [...(trackState(project, 'clips').muted ? [] : clips), ...audio, ...over].filter((s) => (s.volume > 0 || s.keys) && s.level !== 0 && s.out > s.in)
  return all.flatMap((s) => (project.media[s.media]?.kind === 'nest' ? soundsInside(project, s) : [s]))
}
/** Lo que suena dentro de un subproyecto, ya colocado en el montaje de fuera. */
function soundsInside(project, nest) {
  const rate = nest.speed ?? 1
  const outside = (t) => round(nest.at + (t - nest.in) / rate)
  return soundtrack({ ...project.media[nest.media].project, media: project.media }).flatMap((s) => {
    const [start, end] = [s.at, s.at + lengthOf(s)]
    const [a, b] = [Math.max(start, nest.in), Math.min(end, nest.out)]
    if (b - a < 0.02) return []
    const [from, to] = [sourceFrom(s, a - start), sourceFrom(s, b - start)]
    return [{
      ...s, at: outside(a), in: Math.min(from, to), out: Math.max(from, to), volume: s.volume * nest.volume * (nest.gain ?? 1), level: (s.level ?? 1) * (nest.level ?? 1), denoise: s.denoise || nest.denoise, studio: s.studio ?? nest.studio, eq: s.eq ?? nest.eq,
      ...(rate !== 1 && { speed: s.curve ? undefined : (s.speed ?? 1) * rate, curve: s.curve?.map(([t, v]) => [t, v * rate]), pitch: s.pitch || nest.pitch }),
      fadeIn: Math.max(a === start ? s.fadeIn / rate : 0, a - nest.in < 0.02 ? nest.fadeIn : 0), fadeOut: Math.max(b === end ? s.fadeOut / rate : 0, nest.out - b < 0.02 ? nest.fadeOut : 0),
      dips: s.dips?.map((d) => ({ at: outside(d.at), end: outside(d.end) })) ?? null,
    }]
  })
}

/** Antes los clips iban siempre seguidos, sin decir dónde empezaban. */
function spaced(clips) {
  let previous = null
  return clips.map((clip) => { previous = { ...clip, at: previous ? round(previous.at + lengthOf(previous) - overlapOf(clip, previous)) : 0 }; return previous })
}
/** Los subtítulos iban por segundos del original y seguían a los clips. Ahora son elementos sueltos. */
function freeCaptions(project) {
  if (project.v >= 3) return project
  const { items = [], ...style } = Array.isArray(project.captions) ? {} : project.captions ?? {}
  const list = []
  for (const { clip, start } of layout(project)) {
    if (clip.hold || clip.reverse) continue
    for (const item of items) {
      if (item.media !== clip.media) continue
      const words = item.words.filter((w) => (w.in + w.out) / 2 >= clip.in && (w.in + w.out) / 2 < clip.out).map((w) => ({ w: w.w, in: start + offsetOf(clip, Math.max(w.in, clip.in)), out: start + offsetOf(clip, Math.min(w.out, clip.out)) }))
      if (words.length) list.push(words)
    }
  }
  list.sort((a, b) => a[0].in - b[0].in)
  const captions = list.map((words, i) => {
    const at = round(words[0].in)
    return { id: newId(), at, track: 0, duration: round(Math.max(MIN, Math.min(words.at(-1).out + HOLD, list[i + 1]?.[0].in ?? Infinity) - at)), words: words.map((w) => ({ w: w.w, in: round(w.in - at), out: round(w.out - at) })) }
  })
  const { captions: state, ...tracks } = project.tracks ?? {}
  return { ...project, v: 3, captions, captionStyle: { ...CAPTIONS, ...style }, tracks: state ? { ...tracks, 'captions-0': state } : tracks }
}

/** Proyectos de versiones anteriores. */
const upgrade = (project) => freeCaptions(separate(project))
function separate(project) {
  if (project.v >= 2) return project
  const [W, H] = FORMATS[project.format] ?? FORMATS['9:16']
  return {
    ...project,
    v: 2,
    // El encuadre era una parte de lo que sobraba; ahora es cuánto se aparta del centro.
    clips: spaced(project.clips).map((clip) => {
      const media = project.media[clip.media]
      if (!media?.width || (!clip.x && !clip.y)) return clip
      const wide = coverSize(project, media, clip.turn, clip.fit) * (clip.zoom ?? 1)
      const tall = (wide * W * (clip.turn % 180 ? media.width / media.height : media.height / media.width)) / H
      return { ...clip, x: round((-(clip.x ?? 0) * (wide - 1)) / 2), y: round((-(clip.y ?? 0) * (tall - 1)) / 2) }
    }),
    overlays: project.overlays.map(({ soft, ...o }) => (soft ? { ...o, enter: { type: 'fade', duration: 0.3 }, exit: { type: 'fade', duration: 0.3 } } : o)),
    texts: project.texts.map(({ style, anim, ...t }) => ({
      ...t,
      ...(style === 'outline' && { stroke: { color: '#000000', width: 0.16 } }),
      ...(style === 'box' && { box: { color: '#000000', opacity: 0.72 } }),
      ...(anim && { enter: { type: anim, duration: anim === 'type' ? round(Math.min(t.duration * 0.6, t.text.length * 0.06)) : 0.35 } }),
      ...(anim && anim !== 'type' && { exit: { type: anim === 'pop' ? 'pop' : 'fade', duration: 0.35 } }),
    })),
  }
}

/** Completa y repasa un proyecto que viene de fuera (la nube, otro ordenador o Claude): nada fuera de rango. */
export function tidy(raw) {
  const project = upgrade({ ...emptyProject(), v: undefined, ...raw })
  // Lo de dentro de los subproyectos se repasa igual.
  for (const [id, m] of Object.entries(project.media)) {
    if (m.kind !== 'nest') continue
    const { media, ...inner } = tidy({ ...m.project, media: Object.fromEntries(Object.entries(project.media).map(([key, value]) => [key, value.kind === 'nest' ? { ...value, kind: 'video', project: undefined } : value])) }) // eslint-disable-line no-unused-vars
    project.media = { ...project.media, [id]: { ...m, project: inner } }
  }
  const number = (value, fallback, min = -Infinity, max = Infinity) => (Number.isFinite(value) ? clamp(value, min, max) : fallback)
  const common = (i) => ({
    ...i, id: i.id ?? newId(),
    ...(i.speed !== undefined && { speed: number(i.speed, 1, SLOWEST, FASTEST) }),
    curve: Array.isArray(i.curve) && i.curve.length > 1 && i.curve.every((c) => Number.isFinite(c?.[0]) && c[1] >= SLOWEST && c[1] <= FASTEST) ? [...i.curve].sort((a, b) => a[0] - b[0]) : undefined,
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
    clips: project.clips.filter(known).map(common).map((i) => ({ ...i, at: number(i.at, 0, 0) })).map((i) => {
      const image = project.media[i.media].kind === 'image'
      if (image || i.hold) return { ...i, in: number(i.in, 0, 0), out: number(i.in, 0, 0), hold: number(i.hold, 3, MIN, 600) }
      return cut(i)
    }),
    audio: project.audio.filter(known).map(common).map((i) => ({ ...cut(i), at: number(i.at, 0, 0) })),
    overlays: project.overlays.filter(known).map(common).map((i) => ({
      ...(project.media[i.media].kind === 'image' ? { ...i, duration: number(i.duration, 3, MIN) } : cut(i)),
      at: number(i.at, 0, 0), x: number(i.x, 0.5, -0.5, 1.5), y: number(i.y, 0.5, -0.5, 1.5), size: number(i.size, 0.3, 0.02, 16),
    })),
    captions: project.captions.filter((i) => i?.words?.length).map((i) => ({ ...i, id: i.id ?? newId(), at: number(i.at, 0, 0), duration: number(i.duration, 2, MIN) })),
    captionStyle: { ...CAPTIONS, ...project.captionStyle },
    effects: (project.effects ?? []).filter((i) => i?.type).map((i) => ({ ...i, id: i.id ?? newId(), at: number(i.at, 0, 0), duration: number(i.duration, 3, MIN), ...(i.amount !== undefined && { amount: number(i.amount, 1, 0, 1) }) })),
    texts: project.texts.map((i) => ({ ...i, id: i.id ?? newId(), text: String(i.text ?? ''), at: number(i.at, 0, 0), duration: number(i.duration, 3, MIN), x: number(i.x, 0.5, 0, 1), y: number(i.y, 0.5, 0, 1), size: number(i.size, 0.09, 0.02, i.shape ? 4 : 1.5) })),
  })
}
