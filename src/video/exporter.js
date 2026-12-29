/** Exporta el montaje desde los originales, fotograma a fotograma. */
import { AudioBufferSource, CanvasSink, CanvasSource, MovOutputFormat, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny'
import { full, picture } from './library'
import { framesBackwards } from './backwards'
import { requireCutout } from './cutout'
import { requireLuts } from './lut'
import { AAC, ensureAac, pickEncoder } from './media'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt, usedMedia } from './model'
import { requireEffects } from './effects'
import { loadFonts } from './fonts'
import { drawable } from './player'
import { scheduleSound } from './sound'
import { gather, innerOf, planOf } from './nest'
import { drawFrame, paintInner, widthOf } from './render'
import { requireSmooth, smoothAll } from './smooth'
import { loadPaths } from './steady'

const RATE = 48000

/** Megabits por segundo recomendados. HEVC necesita menos para verse igual. */
export const bitrateFor = (project, { short, fps, quality = 1, codec }) => { const { width, height } = frameSize(project.format, short); return Math.round(width * height * fps * (codec === 'hevc' ? 0.1 : 0.15) * quality) }

const framed = (sample, media, next) => ({ at: sample.timestamp, media, next, width: sample.displayWidth, height: sample.displayHeight, draw: (ctx, ...box) => sample.draw(ctx, ...box) })
/** Para crear imágenes intermedias: cada fotograma con el que le sigue. */
async function* pairsAt(sink, times, media) {
  const samples = sink.samples((times = [...times])[0])
  let now = (await samples.next()).value
  let next = now && (await samples.next()).value
  try {
    for (const time of times) {
      while (next && next.timestamp <= time + 1e-4) { now.close(); now = next; next = (await samples.next()).value }
      yield now && framed(now, media, next && framed(next))
    }
  } finally {
    now?.close()
    next?.close()
    await samples.return()
  }
}
async function* singlesAt(sink, times, media) {
  let now = null
  try {
    for await (const sample of sink.samplesAtTimestamps(times)) { if (sample) { now?.close(); now = sample } yield now && framed(now, media) }
  } finally { now?.close() }
}

/** Con partes transparentes: la lectura normal las perdería. */
async function* clearAt(video, times, media) {
  for await (const frame of new CanvasSink(video, { alpha: true, poolSize: 2 }).canvasesAtTimestamps(times)) yield frame && drawable(frame.canvas, frame.timestamp, undefined, media, true)
}

async function* reversedAt(video, times, clip, media, width) {
  times = [...times]
  const frames = framesBackwards(video, Math.round(Math.min(media.width, Math.max(16, width))), times[0], clip.in, media.fps)
  let now = (await frames.next()).value
  try {
    for (const time of times) {
      while (now.timestamp > time + 1e-4) { const { value } = await frames.next(); if (!value) break; now = value }
      yield now && drawable(now.canvas, now.timestamp, undefined, clip.media)
    }
  } finally { await frames.return() }
}

/** Fotogramas de un instante a tamaño completo. `opened`: los archivos que se abren, para cerrarlos al acabar. */
async function stillFrames(project, layers, time, short, opened) {
  const frames = new Map()
  for (const place of layers) {
    if (time < place.start || time >= place.end) continue
    const { media, id } = place.clip
    const { kind, name, alpha } = project.media[media]
    if (kind === 'nest') {
      const plan = planOf(innerOf(project, media))
      const { width, height } = frameSize(plan.project.format, short)
      const canvas = new OffscreenCanvas(width, height)
      const at = sourceAt(place, time)
      paintInner(canvas, plan, at, await stillFrames(plan.project, plan.layers, at, short, opened), width, height)
      frames.set(id, drawable(canvas, at, undefined, undefined, true))
      continue
    }
    if (kind === 'image') { const image = await picture(media); if (image) frames.set(id, drawable(image)); continue }
    const source = await full(media, 'video')
    if (!source) throw new Error(`Falta el archivo ${name}.`)
    opened.push(source)
    const frame = await new CanvasSink(source.video, { alpha: Boolean(alpha) }).getCanvas(sourceAt(place, time))
    if (frame) frames.set(id, drawable(frame.canvas, frame.timestamp, undefined, media, alpha))
  }
  return frames
}
/** Un fotograma del montaje, a tamaño completo, en PNG. */
export async function exportStill(project, time) {
  const short = project.short ?? 1080
  const { width, height } = frameSize(project.format, short)
  const canvas = new OffscreenCanvas(width, height)
  const places = layout(project)
  const opened = []
  const everything = gather(project)
  try {
    await Promise.all([loadFonts(everything), requireLuts(everything), requireCutout(everything), loadPaths(everything, new AbortController().signal)])
    const frames = await stillFrames(project, [...places, ...layoutOverlays(project)], time, short, opened)
    drawFrame(canvas.getContext('2d', { alpha: false }), width, height, project, time, frames, places)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    for (const { input } of opened) input.dispose()
  }
}

/**
 * Da en orden los fotogramas de un montaje. `clock(n)`: segundo del montaje en el fotograma n (dentro de un subproyecto va a su ritmo).
 * `sources`: { opened, images }. Se pide con `take(n)`, siempre hacia delante.
 */
function follow({ project, layers }, { short, total, clock, sources }) {
  const { opened, images } = sources
  const { width, height } = frameSize(project.format, short)
  const readers = new Map() // id de clip → fotogramas en orden, o el subproyecto
  function start(place, first) {
    const { clip } = place
    if (project.media[clip.media].kind === 'nest') {
      const plan = planOf(innerOf(project, clip.media))
      const size = frameSize(plan.project.format, short)
      const canvas = new OffscreenCanvas(size.width, size.height)
      const inside = follow(plan, { short, total, clock: (n) => sourceAt(place, clock(n)), sources })
      return {
        async next(n) { const at = sourceAt(place, clock(n)); paintInner(canvas, plan, at, await inside.take(n), size.width, size.height); return { value: drawable(canvas, at, undefined, undefined, true) } },
        return: () => inside.close(),
      }
    }
    const times = (function* times() {
      for (let n = first; n < total && clock(n) < place.end; n++) yield Math.min(sourceAt(place, clock(n)), clip.out)
    })()
    const { video: track } = opened.get(clip.media)
    const media = project.media[clip.media]
    if (media.alpha) return clearAt(track, times, clip.media)
    if (clip.reverse) return reversedAt(track, times, clip, media, widthOf(clip, media, width, height))
    return (clip.smooth && !clip.hold ? pairsAt : singlesAt)(new VideoSampleSink(track), times, clip.media)
  }
  return {
    async take(n) {
      const time = clock(n)
      const frames = new Map()
      for (const place of layers) {
        const { clip } = place
        const inside = time >= place.start && time < place.end
        if (images.has(clip.media)) {
          if (inside) frames.set(clip.id, images.get(clip.media))
        } else if (inside) {
          if (!readers.has(clip.id)) readers.set(clip.id, start(place, n))
          const { value } = await readers.get(clip.id).next(n)
          if (value) frames.set(clip.id, value)
        } else if (readers.has(clip.id)) {
          await readers.get(clip.id).return()
          readers.delete(clip.id)
        }
      }
      return frames
    },
    async close() { for (const reader of readers.values()) await reader.return().catch(() => {}) },
  }
}

/** `quality`: 1 es la tasa de bits recomendada. `format`: 'mp4' o 'mov'. */
export async function exportVideo(project, { short, fps = project.fps ?? 30, quality = 1, codec: wanted = 'hevc', format = 'mp4', flow = false, target, onProgress, signal }) {
  project = { ...(flow ? smoothAll(project) : project), fps }
  const { width, height } = frameSize(project.format, short)
  const duration = durationOf(project)
  const total = Math.max(1, Math.round(duration * fps))
  const places = layout(project)
  const captions = placeCaptions(project)
  const stop = () => { if (signal.aborted) throw new DOMException('', 'AbortError') }

  const everything = gather(project)
  const opened = new Map()
  const images = new Map()
  for (const [id, { kind, name }] of Object.entries(usedMedia(project))) {
    if (kind === 'lut') continue
    if (kind === 'image') {
      const image = await picture(id)
      if (!image) throw new Error(`Falta el archivo ${name}.`)
      images.set(id, drawable(image))
      continue
    }
    const source = await full(id, kind)
    if (!source) throw new Error(`Falta el archivo ${name}.`)
    opened.set(id, source)
  }
  await loadFonts(everything)
  await requireLuts(everything)
  await requireCutout(everything)
  requireSmooth(everything)
  requireEffects(everything)
  await loadPaths(everything, signal)
  await ensureAac()

  // El sonido se mezcla entero antes: ocupa poco y así no puede desajustarse.
  const sounds = soundtrack(project)
  let mixed = null
  if (sounds.length) {
    const context = new OfflineAudioContext(2, Math.ceil(duration * RATE), RATE)
    for (const sound of sounds) { stop(); await scheduleSound(context, context.destination, opened.get(sound.media), sound, 0) }
    mixed = await context.startRendering()
  }
  stop()

  const { codec } = await pickEncoder({ width, height, bitrate: bitrateFor(project, { short, fps, quality, codec: wanted }), frameRate: fps }, wanted)
  const bitrate = bitrateFor(project, { short, fps, quality, codec })
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  const output = new Output({ format: new (format === 'mov' ? MovOutputFormat : Mp4OutputFormat)({ fastStart: false }), target })
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
  output.addVideoTrack(video, { frameRate: fps })
  const audio = mixed && new AudioBufferSource(AAC)
  if (audio) output.addAudioTrack(audio)

  const reader = follow({ project, layers: [...places, ...layoutOverlays(project)] }, { short, total, clock: (n) => n / fps, sources: { opened, images } })
  try {
    await output.start()
    const sound = audio ? audio.add(mixed).then(() => audio.close()) : null
    sound?.catch(() => {}) // el fallo se recoge abajo
    for (let i = 0; i < total; i++) {
      stop()
      const time = i / fps
      const frames = await reader.take(i)
      drawFrame(context, width, height, project, time, frames, places, captions)
      await video.add(time, 1 / fps)
      if (i % 10 === 0) onProgress(i / total)
    }
    video.close()
    await sound
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => {})
    throw e
  } finally {
    await reader.close()
    for (const { input } of opened.values()) input.dispose()
  }
}
