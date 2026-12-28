/** Lo que Claude puede hacer en Editator. Las peticiones llegan del complemento (desktop/claude) a través del programa. */
import { CanvasSink } from 'mediabunny'
import { disk } from './disk'
import { importFiles, PEAKS, picture, preview, waveform } from './library'
import { ADJUST, FILTERS } from './look'
import { loadLuts, LOGS } from './lut'
import {
  addMedia, addText, CAPTIONS, captionText, clearCaptions, cutSilences, detachAudio, durationOf, find, FORMATS, frameSize, freeze, layout, layoutOverlays, lengthOf, moveClip,
  placeCaptions, remove, removeCaption, split, styleCaptions, tidy, toClip, toggleMarker, toOverlay, TRANSITIONS, update, updateClips, writeCaption,
} from './model'
import { framesAt } from './player'
import { drawFrame, loadFonts } from './render'

export const canConnect = () => (disk?.version ?? 0) >= 3

/* ── Quién contesta: la lista de proyectos o el editor, lo que esté abierto ── */
let handlers = null
let listening = false
export function serve(next) {
  if (!canConnect()) return () => {}
  handlers = next
  if (!listening) {
    listening = true
    disk.onRequest(async ({ id, name, args }) => {
      try {
        // Al cambiar de página hay un momento sin nadie que conteste.
        for (let i = 0; !handlers && i < 150; i++) await new Promise((resolve) => setTimeout(resolve, 100))
        if (!handlers) throw new Error('Pide al usuario que abra la lista de Proyectos en Editator.')
        if (!Object.hasOwn(handlers, name)) throw new Error('No hay ningún proyecto abierto. Usa ver_montaje para ver la lista y abrir_proyecto.')
        await disk.answer(id, await handlers[name](args))
      } catch (e) {
        await disk.answer(id, null, e.message || 'Ha fallado.')
      }
    })
  }
  return () => { if (handlers === next) handlers = null }
}

/* ── Leer ── */
const r2 = (n) => Math.round(n * 100) / 100

const GUIDE = `Tiempos en segundos. inicio/fin: posición en el montaje. in/out: trozo del archivo original.
Los clips van seguidos y sin huecos; audio, textos y capas (vídeo o imagen encima) van por tiempo («at»). El montaje dura lo que los clips.
Operaciones para «editar» (en orden):
- {op:"anadir", archivo, tiempo?, posicion?, capa?, valores?}  Vídeo: entra entre clips en «posicion» (0 = primero; por defecto, al final) o encima si capa:true. Imagen: encima desde «tiempo» (con capa:false, como un clip más). Audio: en «tiempo».
- {op:"texto", valores:{text, at, duration, x, y, size, style, color, anim}}
- {op:"cambiar", id, valores}  Un valor null quita ese ajuste. Campos:
  · clips: in, out, hold (solo congelados y fotos: segundos), volume 0-2, speed 0.1-8, zoom 1-4, x e y -1..1 (encuadre), fit "cover"|"contain"|"blur", flip, turn 0|90|180|270, color, filter, lut, transition {type, duration} (con el clip anterior)
  · audio: at, in, out, volume, speed, fadeIn, fade (salida), duck (baja cuando se habla; necesita subtítulos)
  · textos: text, at, duration, x e y 0..1 (centro), size 0.03-0.25, style "outline"|"box"|"plain", color "#rrggbb", anim "fade"|"up"|"pop"|"type"
  · capas: at, duration (imagen) o in/out/speed/volume (vídeo), x e y 0..1 (centro), track (0 = la de abajo), size 0.02-16 (ancho respecto al fotograma), opacity 0-1, soft (aparece y se va suave), flip, turn, color, filter, lut
- {op:"borrar", id}
- {op:"cortar", tiempo, id?}  Sin id corta el clip que hay ahí.
- {op:"mover", id, posicion}  Cambia el orden de un clip. Lo demás se mueve cambiando «at».
- {op:"congelar", tiempo, segundos?}
- {op:"quitar_silencios", id}
- {op:"separar_audio", id}
- {op:"poner_encima", id} / {op:"pasar_a_clip", id}
- {op:"color_a_todos", valores:{color, filter, lut}}
- {op:"marcador", tiempo, id?}  Pone o quita un marcador en la línea de tiempo o en un elemento.
- {op:"borrar_subtitulos"}  Los quita todos.
- {op:"formato", valor:"${Object.keys(FORMATS).join('"|"')}"}
- {op:"subtitulo", id, texto}  Corrige; con texto vacío lo borra.
- {op:"estilo_subtitulos", valores:{style, size 0.03-0.15, y 0-1, highlight}}
color: {${ADJUST.map((a) => a.id).join(', ')}} de -1 a 1. filter: {id: ${FILTERS.map((f) => f.id).join('|')}, amount 0-1}. lut: {id: ${LOGS.map((l) => l.id).join('|')} o el id de un archivo lut, amount 0-1}.
transition.type: ${TRANSITIONS.slice(1).map((t) => t.id).join('|')}.
Cortar, congelar y quitar silencios crean elementos con ids nuevos: míralos en la respuesta antes de cambiarlos.
En vídeo vertical deja libre el 15 % de arriba y el 20 % de abajo, que las redes tapan con sus botones.`

/** El montaje, resumido. `files`: archivos disponibles [{ id, kind, file }]. */
export function describe(project, name, files) {
  const title = (item) => project.media[item.media]?.name
  const rest = ({ id, media, ...values }) => ({ id, archivo: title({ media }), ...values })  
  const known = new Map(files.map((f) => [f.id, { id: f.id, nombre: f.file.name, tipo: f.kind }]))
  for (const [id, m] of Object.entries(project.media)) known.set(id, { id, nombre: m.name, tipo: m.kind, ...(m.duration && { duracion: r2(m.duration) }), ...(m.width && { tamano: `${m.width}×${m.height}` }), importado: true })
  return {
    proyecto: { nombre: name, formato: project.format, fps: project.fps ?? 30, duracion: r2(durationOf(project)) },
    clips: layout(project).map(({ clip, start, end }) => ({ inicio: r2(start), fin: r2(end), ...rest(clip) })),
    capas: project.overlays.map((o) => ({ fin: r2(o.at + lengthOf(o)), ...rest(o) })),
    audio: project.audio.map((a) => ({ fin: r2(a.at + lengthOf(a)), ...rest(a) })),
    textos: project.texts,
    marcadores: project.markers,
    subtitulos: project.captions?.items.length
      ? { ...project.captions, items: placeCaptions(project).map((c) => ({ id: c.id, inicio: r2(c.at), fin: r2(c.end), texto: c.words.map((w) => w.w).join(' ') })) }
      : null,
    archivos: [...known.values()],
  }
}
export const guide = () => GUIDE

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

/** Hoja con varios fotogramas y su segundo: { image (JPEG en base64), tiempos }. Sin `file`, los del montaje. */
export async function sheet(project, times, file) {
  let total = durationOf(project)
  let source = null
  if (file) {
    const image = file.kind === 'image' && (await picture(file.id))
    if (image) source = { width: image.width, height: image.height, draw: async (ctx, box) => ctx.drawImage(image, ...box) }
    else {
      const video = file.kind === 'video' && (await preview(file.id, 'video'))?.video
      if (!video) throw new Error('Ese archivo no tiene imagen o no está en este ordenador.')
      total = await video.computeDuration()
      const sink = new CanvasSink(video, { poolSize: 1 })
      source = { width: video.displayWidth, height: video.displayHeight, draw: async (ctx, box, t) => { const frame = await sink.getCanvas(t); if (frame) ctx.drawImage(frame.canvas, ...box) } }
    }
  } else {
    if (!total) throw new Error('El montaje está vacío.')
    await Promise.all([loadFonts(), loadLuts(project)])
    const size = frameSize(project.format, 720)
    const canvas = new OffscreenCanvas(size.width, size.height)
    const context = canvas.getContext('2d', { alpha: false })
    const places = layout(project)
    const captions = placeCaptions(project, places)
    const layers = [...places, ...layoutOverlays(project)]
    source = { ...size, draw: async (ctx, box, t) => {
      drawFrame(context, size.width, size.height, project, t, await framesAt(project, layers, t), places, captions)
      ctx.drawImage(canvas, ...box)
    } }
  }
  const last = Math.max(0, total - 0.04)
  const wanted = (times?.length ? times : Array.from({ length: file?.kind === 'image' ? 1 : 9 }, (_, i) => ((i + 0.5) * total) / 9)).slice(0, 16)
  const list = wanted.map((t) => Math.max(0, Math.min(last, Number(t) || 0)))
  const scale = (list.length === 1 ? 900 : 420) / Math.max(source.width, source.height)
  const [w, h] = [Math.round(source.width * scale), Math.round(source.height * scale)]
  const columns = Math.min(list.length, w > h ? 3 : 5)
  const out = new OffscreenCanvas(columns * (w + 6) - 6, Math.ceil(list.length / columns) * (h + 26))
  const ctx = out.getContext('2d', { alpha: false })
  ctx.fillStyle = '#222'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.font = '600 16px sans-serif'
  for (const [i, t] of list.entries()) {
    const [x, y] = [(i % columns) * (w + 6), Math.floor(i / columns) * (h + 26)]
    await source.draw(ctx, [x, y + 22, w, h], t)
    ctx.fillStyle = '#fff'
    ctx.fillText(clock(t), x + 4, y + 17)
  }
  const bytes = new Uint8Array(await (await out.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { image: btoa(text), tiempos: list.map(r2) }
}

/* ── Editar ── */
const number = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max
const one = (...options) => (v) => options.includes(v)
const bool = (v) => typeof v === 'boolean'
const hex = (v) => /^#[0-9a-f]{6}$/i.test(v)
const shape = (fields, needed = []) => (v) => v && typeof v === 'object' && needed.every((k) => k in v) && Object.entries(v).every(([k, x]) => Object.hasOwn(fields, k) && fields[k](x))
const time = number(0, 36000)

const COLOR = shape(Object.fromEntries(ADJUST.map((a) => [a.id, number(-1, 1)])))
const FILTER = shape({ id: one(...FILTERS.map((f) => f.id)), amount: number(0, 1) }, ['id', 'amount'])
const PLACE = { flip: bool, turn: one(0, 90, 180, 270), color: COLOR, filter: FILTER, lut: shape({ id: (v) => typeof v === 'string', amount: number(0, 1) }, ['id']) }
const FIELDS = {
  clips: { ...PLACE, in: time, out: time, hold: number(0.1, 600), volume: number(0, 2), speed: number(0.1, 8), zoom: number(1, 4), x: number(-1, 1), y: number(-1, 1), fit: one('cover', 'contain', 'blur'), transition: shape({ type: one(...TRANSITIONS.slice(1).map((t) => t.id)), duration: number(0.1, 5) }, ['type', 'duration']) },
  audio: { at: time, in: time, out: time, volume: number(0, 2), speed: number(0.1, 8), fadeIn: number(0, 30), fade: number(0, 30), duck: bool },
  texts: { text: (v) => typeof v === 'string' && v.length <= 500, at: time, duration: number(0.1, 3600), x: number(0, 1), y: number(0, 1), size: number(0.02, 0.5), style: one('outline', 'box', 'plain'), color: hex, anim: one('fade', 'up', 'pop', 'type') },
  overlays: { ...PLACE, at: time, in: time, out: time, duration: number(0.1, 3600), volume: number(0, 2), speed: number(0.1, 8), x: number(-0.5, 1.5), y: number(-0.5, 1.5), size: number(0.02, 16), track: (v) => Number.isInteger(v) && v >= 0 && v < 20, opacity: number(0, 1), soft: bool },
}
const CAPTION = { style: one('outline', 'box', 'plain'), size: number(0.03, 0.15), y: number(0, 1), highlight: bool }
const REQUIRED = { clips: ['in', 'out', 'zoom', 'x', 'y'], audio: ['at', 'in', 'out'], texts: ['text', 'at', 'duration', 'x', 'y', 'size', 'style', 'color'], overlays: ['at', 'x', 'y', 'size'] }

/** Repasa los valores antes de guardarlos. `null` quita el ajuste. */
function clean(fields, values, required = []) {
  if (!values || typeof values !== 'object') throw new Error('faltan «valores»')
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    if (!Object.hasOwn(fields, key)) throw new Error(`«${key}» no se puede cambiar aquí; vale: ${Object.keys(fields).join(', ')}`)
    if (value === null) {
      if (required.includes(key)) throw new Error(`«${key}» no se puede quitar`)
      return [key, undefined]
    }
    if (!fields[key](value)) throw new Error(`valor no válido en «${key}»`)
    return [key, value]
  }))
}

const need = (project, id, list) => {
  const found = find(project, id)
  if (!found) throw new Error(`no existe «${id}»`)
  if (list && found.list !== list) throw new Error('esa operación no vale para ese elemento')
  return found
}
const when = (value, fallback) => {
  if (value === undefined && fallback !== undefined) return fallback
  if (!time(value)) throw new Error('falta «tiempo» o no es válido')
  return value
}

/** Trae al proyecto un archivo de la carpeta que aún no se ha importado. */
async function bring(project, id, files) {
  if (typeof id !== 'string') throw new Error('falta «archivo»')
  if (project.media[id]) return { id, ...project.media[id] }
  const file = files.find((f) => f.id === id)
  if (!file) throw new Error(`no hay ningún archivo «${id}»`)
  return (await importFiles([{ file: file.file }]))[0]
}
/** Una LUT puede ser un archivo sin importar todavía. */
async function withLut(project, values, files) {
  const id = values?.lut?.id
  if (!id || LOGS.some((l) => l.id === id) || project.media[id]) return project
  const { id: key, ...media } = await bring(project, id, files)
  if (media.kind !== 'lut') throw new Error('ese archivo no es una LUT')
  return { ...project, media: { ...project.media, [key]: media } }
}

const OPS = {
  async anadir(project, { archivo, tiempo, posicion, capa, valores }, files) {
    const item = await bring(project, archivo, files)
    if (item.kind === 'lut') throw new Error('una LUT se pone con «cambiar» en un clip')
    const before = new Set(['clips', 'audio', 'overlays'].flatMap((l) => project[l].map((i) => i.id)))
    let next = addMedia(project, [item], { time: when(tiempo, 0), index: posicion })
    let added = ['clips', 'audio', 'overlays'].flatMap((l) => next[l]).find((i) => !before.has(i.id))
    if (item.kind === 'video' && capa) next = update(toOverlay(next, added.id), added.id, { at: when(tiempo, 0) })
    if (item.kind === 'image' && capa === false && next.overlays.includes(added)) {
      next = toClip({ ...next, overlays: next.overlays.map((o) => (o.id === added.id ? { ...o, duration: 3 } : o)) }, added.id)
      if (posicion !== undefined) next = moveClip(next, added.id, posicion)
    }
    if (!valores) return next
    added = need(next, added.id)
    return update(await withLut(next, valores, files), added.item.id, clean(FIELDS[added.list], valores, REQUIRED[added.list]))
  },
  texto(project, { valores }) {
    const [next, id] = addText(project, 0)
    return update(next, id, clean(FIELDS.texts, valores, REQUIRED.texts))
  },
  async cambiar(project, { id, valores }, files) {
    const { list, item } = need(project, id)
    const values = clean(FIELDS[list], valores, REQUIRED[list])
    if (values.hold && !item.hold) throw new Error('«hold» solo vale para fotos y congelados; usa «congelar»')
    if ('hold' in values && !values.hold) throw new Error('«hold» no se puede quitar')
    if ('duration' in values && item.duration === undefined) throw new Error('un vídeo encima se acorta con in/out')
    if (values.fit === 'cover') values.fit = undefined
    return update(await withLut(project, values, files), id, values)
  },
  borrar: (project, { id }) => remove(project, need(project, id).item.id),
  cortar: (project, { tiempo, id }) => split(project, when(tiempo), id && need(project, id).item.id),
  mover(project, { id, posicion }) {
    need(project, id, 'clips')
    if (!Number.isInteger(posicion)) throw new Error('falta «posicion»')
    return moveClip(project, id, posicion)
  },
  congelar: (project, { tiempo, segundos = 2 }) => freeze(project, when(tiempo), number(0.1, 60)(segundos) ? segundos : 2),
  async quitar_silencios(project, { id }) {
    const { item } = need(project, id, 'clips')
    if (item.hold) throw new Error('ese clip no tiene sonido')
    return cutSilences(project, id, await waveform(item.media, 'video'), PEAKS)
  },
  separar_audio: (project, { id }) => detachAudio(project, need(project, id, 'clips').item.id),
  poner_encima: (project, { id }) => toOverlay(project, need(project, id, 'clips').item.id),
  pasar_a_clip: (project, { id }) => toClip(project, need(project, id, 'overlays').item.id),
  async color_a_todos(project, { valores }, files) {
    const { color, filter, lut } = PLACE
    return updateClips(await withLut(project, valores, files), clean({ color, filter, lut }, valores))
  },
  marcador: (project, { tiempo, id }) => toggleMarker(project, when(tiempo), id && need(project, id).item.id),
  borrar_subtitulos: (project) => clearCaptions(project),
  formato(project, { valor }) {
    if (!Object.hasOwn(FORMATS, valor)) throw new Error('formato no válido')
    return { ...project, format: valor }
  },
  subtitulo(project, { id, texto }) {
    const item = project.captions?.items.find((i) => i.id === id)
    if (!item) throw new Error(`no existe el subtítulo «${id}»`)
    const text = String(texto ?? '')
    return text === captionText(item) ? project : text.trim() ? writeCaption(project, id, text) : removeCaption(project, id)
  },
  estilo_subtitulos: (project, { valores }) => styleCaptions({ ...project, captions: { ...CAPTIONS, ...project.captions } }, clean(CAPTION, valores, Object.keys(CAPTION))),
}

/** Aplica las operaciones en orden. Si una falla, no cambia nada y dice cuál. */
export async function operate(project, operations, files) {
  if (!Array.isArray(operations) || !operations.length) throw new Error('Faltan las operaciones.')
  let next = project
  for (const [i, operation] of operations.entries()) {
    try {
      if (!Object.hasOwn(OPS, operation?.op)) throw new Error(`no existe; valen: ${Object.keys(OPS).join(', ')}`)
      next = await OPS[operation.op](next, operation, files)
    } catch (e) {
      throw new Error(`Operación ${i + 1} (${operation?.op}): ${e.message}. No se ha cambiado nada.`)
    }
  }
  return tidy(next)
}
