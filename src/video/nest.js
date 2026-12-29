/**
 * Subproyectos: un montaje dentro de otro. En `media` son { kind: 'nest', name, duration, width, height, fps, project },
 * y `project` es un proyecto normal pero sin `media`: todos comparten los archivos del de fuera.
 */
import { clamp, compact, durationOf, emptyProject, find, FORMATS, frameSize, layout, layoutOverlays, lengthOf, LISTS, placeCaptions, removeAll, settle, slice, sourceAt } from './model'

const round = (n) => Math.round(n * 1000) / 1000
const MIN = 0.2
export const isNest = (project, item) => project.media[item?.media]?.kind === 'nest'

const views = new WeakMap() // proyecto de dentro → el mismo con sus archivos
/** El proyecto que hay dentro de `id`, listo para usarlo como cualquier otro. */
export function innerOf(project, id) {
  const { project: inner } = project.media[id]
  const known = views.get(inner)
  if (known?.media === project.media) return known
  const view = { ...inner, media: project.media }
  views.set(inner, view)
  return view
}
/** El proyecto y todos los que lleva dentro, a cualquier profundidad. */
export function deep(project, seen = new Set()) {
  const inside = [...project.clips, ...project.overlays].filter((i) => isNest(project, i) && !seen.has(i.media) && seen.add(i.media))
  return [project, ...inside.flatMap((i) => deep(innerOf(project, i.media), seen))]
}
/** Todo lo de dentro en un solo montón: para preparar letras, colores, recortes… No sirve para dibujar. */
export function gather(project) {
  const all = deep(project)
  if (all.length === 1) return project
  return { ...project, ...Object.fromEntries(['clips', 'overlays', 'texts', 'effects'].map((l) => [l, all.flatMap((p) => p[l])])), fonts: all.map((p) => p.captionStyle?.font) }
}

const plans = new WeakMap()
/** Lo que hace falta para dibujar un montaje: { project, places, layers, captions }. Dentro de otro, sin fondo. */
export function planOf(project) {
  if (!plans.has(project)) plans.set(project, { project: { ...project, background: '#0000' }, places: layout(project), layers: [...layout(project), ...layoutOverlays(project)], captions: placeCaptions(project) })
  return plans.get(project)
}

/** Guarda en `project` los cambios hechos dentro de `id`, y ajusta lo que dura donde se usa. */
export function putInner(project, id, next) {
  const { media, ...inner } = next
  const old = media[id]
  const duration = Math.max(MIN, round(durationOf(next)))
  let out = { ...project, media: { ...media, [id]: { ...old, project: inner, duration, fps: inner.fps ?? old.fps, ...frameSize(inner.format, inner.short ?? 1080) } } }
  if (duration === old.duration) return out
  const fit = (i) => {
    if (i.media !== id || i.hold) return i
    const end = Math.abs(i.out - old.duration) < 0.03 ? duration : Math.min(i.out, duration) // si se usaba entero, sigue entero
    return { ...i, in: round(clamp(i.in, 0, end - MIN)), out: end }
  }
  const resized = (p) => settle({ ...p, clips: p.clips.map(fit), overlays: p.overlays.map(fit) }, p)
  out = resized(out)
  for (const [key, m] of Object.entries(out.media)) if (key !== id && m.kind === 'nest' && [...m.project.clips, ...m.project.overlays].some((i) => i.media === id)) out = putInner(out, key, resized(innerOf(out, key)))
  return out
}

/** Lo que se ve en el segundo `t` del montaje `inner`: { id, kind, time } de un archivo, o null. Primero la pista base; si no hay, lo de más arriba. */
export function shotAt(inner, media, t) {
  const inTime = ({ start, end }) => t >= start - 0.001 && t < end
  const place = layout(inner).findLast(inTime) ?? layoutOverlays(inner).toReversed().find(inTime)
  const info = place && media[place.clip.media]
  if (!info) return null
  const time = info.kind === 'image' ? 0 : sourceAt(place, t)
  return info.kind === 'nest' ? shotAt(info.project, media, time) : { id: place.clip.media, kind: info.kind, time }
}

const newId = () => crypto.randomUUID().slice(0, 8)
const nameOf = (project) => { const taken = new Set(Object.values(project.media).map((m) => m.name)); let n = 1; while (taken.has(`Subproyecto ${n}`)) n++; return `Subproyecto ${n}` }
/** Mete los elementos `ids` en un subproyecto que ocupa su sitio. Devuelve [proyecto, id del elemento nuevo]. */
export function nest(project, ids, name = nameOf(project)) {
  const found = ids.map((id) => find(project, id)).filter(Boolean)
  if (!found.length) return [project, null]
  const inside = new Set(ids)
  const start = Math.min(...found.map((f) => f.item.at))
  const end = Math.max(...found.map((f) => f.item.at + lengthOf(f.item)))
  const places = layout(project)
  const { media, ...rest } = project
  const inner = { ...rest, markers: [], tracks: {}, background: undefined }
  for (const list of LISTS) inner[list] = project[list].filter((i) => inside.has(i.id)).map((i) => ({ ...i, at: round(i.at - start) }))
  // Una transición con algo que se queda fuera ya no tiene con qué mezclarse.
  inner.clips = inner.clips.map((c) => { const i = places.findIndex((p) => p.clip.id === c.id); return c.transition && !inside.has(places[i - 1]?.clip.id) ? { ...c, transition: undefined } : c })
  const id = `nest-${newId()}`
  const packed = compact(settle({ ...inner, media }, null))
  const { media: gone, ...clean } = packed // eslint-disable-line no-unused-vars
  const duration = Math.max(MIN, round(end - start))
  const entry = { kind: 'nest', name, duration, fps: project.fps, ...frameSize(project.format, project.short ?? 1080), project: clean }
  let left = compact(removeAll(project, ids))
  const filmed = found.some((f) => f.list === 'clips')
  // En la pista base si había clips y su sitio está libre; si no, encima.
  const base = filmed && !layout(left).some((p) => p.start < end - 0.02 && p.end > start + 0.02)
  const key = newId()
  let track = Math.min(...found.filter((f) => f.list === 'overlays').map((f) => f.item.track ?? 0), Math.max(-1, ...left.overlays.map((o) => o.track ?? 0)) + 1)
  if (filmed && !base) {
    // Con vídeo base dentro va debajo de lo demás: si no, taparía lo que ese vídeo tenía encima.
    track = 0
    if (left.overlays.some((o) => !o.track && o.at < end && o.at + lengthOf(o) > start)) {
      const tracks = Object.fromEntries(Object.entries(left.tracks ?? {}).map(([k, v]) => [k.replace(/^overlays-(\d+)$/, (_, n) => `overlays-${Number(n) + 1}`), v]))
      left = { ...left, tracks, overlays: left.overlays.map((o) => ({ ...o, track: (o.track ?? 0) + 1 })) }
    }
  }
  const common = { id: key, media: id, at: round(start), in: 0, out: duration, volume: 1 }
  const next = { ...left, media: { ...media, [id]: entry } }
  if (base) next.clips = [...next.clips, { ...common, zoom: 1, x: 0, y: 0 }]
  else next.overlays = [...next.overlays, { ...common, x: 0.5, y: 0.5, size: 1, track }]
  return [settle(next, left), key]
}

/**
 * Un vídeo con el sonido grabado aparte: la imagen del vídeo, callada, y los audios en su sitio exacto.
 * `mics`: [{ item (archivo), offset, from, to }] (ver match.js). Donde no llega ningún audio se deja el de la cámara.
 * Devuelve [proyecto, id del subproyecto]; dura lo mismo que el vídeo.
 */
export function pairNest(project, video, mics) {
  const { id, ...media } = video
  const total = media.duration
  const covered = mics.map((m) => [Math.max(0, m.from), Math.min(total, m.to)]).sort((a, b) => a[0] - b[0])
  const holes = []
  let at = 0
  for (const [a, b] of covered) { if (a - at > 1) holes.push([at, a]); at = Math.max(at, b) }
  if (total - at > 1) holes.push([at, total])
  const cuts = [...new Set([0, total, ...holes.flat()])].sort((a, b) => a - b)
  const clips = cuts.slice(1).map((end, i) => ({ id: newId(), media: id, at: round(cuts[i]), in: round(cuts[i]), out: round(end), volume: holes.some(([a]) => a === cuts[i]) ? 1 : 0, zoom: 1, x: 0, y: 0 }))
  const audio = mics.map((m, i) => ({ id: newId(), media: m.item.id, at: round(Math.max(0, m.from)), track: i, in: round(Math.max(0, m.from) + m.offset), out: round(Math.min(total, m.to) + m.offset), volume: 1 }))
  const shape = media.width / media.height
  const format = Object.keys(FORMATS).reduce((best, f) => (Math.abs(Math.log(FORMATS[f][0] / FORMATS[f][1] / shape)) < Math.abs(Math.log(FORMATS[best][0] / FORMATS[best][1] / shape)) ? f : best))
  const short = Math.min(2160, media.width, media.height)
  const { media: none, ...blank } = emptyProject(format) // eslint-disable-line no-unused-vars
  const key = `nest-${newId()}`
  const files = Object.fromEntries([[id, media], ...mics.map(({ item: { id: a, ...m } }) => [a, m])])
  const name = media.name.replace(/\.[^.]+$/, '')
  const entry = { kind: 'nest', name, duration: total, fps: media.fps, ...frameSize(format, short), project: { ...blank, fps: clamp(Math.round(media.fps) || 30, 24, 60), short, clips, audio } }
  return [{ ...project, fps: project.fps ?? entry.project.fps, media: { ...files, ...project.media, [key]: entry } }, key]
}

/** Saca lo que hay dentro de un subproyecto y lo deja en el montaje. Devuelve [proyecto, ids]. */
export function unnest(project, id) {
  const { item } = find(project, id) ?? {}
  if (!isNest(project, item)) return [project, []]
  const inner = slice(innerOf(project, item.media), item.in, item.hold ? item.in + item.hold : item.out)
  const out = removeAll(project, [id])
  const ids = []
  const next = { ...out }
  for (const list of LISTS) {
    // Encima de lo que ya hay, en el mismo orden que tenía dentro.
    const lift = list === 'overlays' ? item.track ?? 0 : 0
    next[list] = [...out[list], ...inner[list].map((i) => { const key = newId(); ids.push(key); return { ...i, id: key, group: undefined, at: round(i.at + item.at), ...(list !== 'clips' && { track: (i.track ?? 0) + lift }) } })]
  }
  return [settle(next, out), ids]
}
/** Todo en un solo nivel, para programas que no entienden de subproyectos. */
export function flatten(project) {
  let next = project
  for (let n = 0; n < 200; n++) {
    const found = [...next.clips, ...next.overlays].find((i) => isNest(next, i))
    if (!found) return next
    ;[next] = unnest(next, found.id)
  }
  return next
}
/** Una copia propia de lo de dentro, para que al duplicar un subproyecto se pueda cambiar uno sin el otro. */
export function ownNest(project, id) {
  const { item } = find(project, id) ?? {}
  if (!isNest(project, item)) return project
  const key = `nest-${newId()}`
  const swap = (i) => (i.id === id ? { ...i, media: key, matte: undefined, person: undefined } : i)
  return { ...project, media: { ...project.media, [key]: { ...project.media[item.media] } }, clips: project.clips.map(swap), overlays: project.overlays.map(swap) }
}
