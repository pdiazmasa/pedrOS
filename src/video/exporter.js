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
import { drawFrame, widthOf } from './render'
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

/** Un fotograma del montaje, a tamaño completo, en PNG. */
export async function exportStill(project, time) {
  const { width, height } = frameSize(project.format, project.short ?? 1080)
  const canvas = new OffscreenCanvas(width, height)
  const places = layout(project)
  const opened = []
  const frames = new Map()
  try {
    await Promise.all([loadFonts(project), requireLuts(project), requireCutout(project), loadPaths(project, new AbortController().signal)])
    for (const place of [...places, ...layoutOverlays(project)]) {
      if (time < place.start || time >= place.end) continue
      const { kind, name } = project.media[place.clip.media]
      if (kind === 'image') { const image = await picture(place.clip.media); if (image) frames.set(place.clip.id, drawable(image)); continue }
      const source = await full(place.clip.media, 'video')
      if (!source) throw new Error(`Falta el archivo ${name}.`)
      opened.push(source)
      const frame = await new CanvasSink(source.video, { alpha: Boolean(project.media[place.clip.media].alpha) }).getCanvas(sourceAt(place, time))
      if (frame) frames.set(place.clip.id, drawable(frame.canvas, frame.timestamp, undefined, place.clip.media, project.media[place.clip.media].alpha))
    }
    drawFrame(canvas.getContext('2d', { alpha: false }), width, height, project, time, frames, places)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    for (const { input } of opened) input.dispose()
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

  const layers = [...places, ...layoutOverlays(project)]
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
  await loadFonts(project)
  await requireLuts(project)
  await requireCutout(project)
  requireSmooth(project)
  requireEffects(project)
  await loadPaths(project, signal)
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

  const readers = new Map() // id de clip → fotogramas en orden
  try {
    await output.start()
    const sound = audio ? audio.add(mixed).then(() => audio.close()) : null
    sound?.catch(() => {}) // el fallo se recoge abajo
    for (let i = 0; i < total; i++) {
      stop()
      const time = i / fps
      const frames = new Map()
      for (const place of layers) {
        const { clip } = place
        const inside = time >= place.start && time < place.end
        if (images.has(clip.media)) {
          if (inside) frames.set(clip.id, images.get(clip.media))
        } else if (inside) {
          if (!readers.has(clip.id)) {
            const first = i
            const times = (function* times() {
              for (let n = first; n / fps < place.end; n++) yield Math.min(sourceAt(place, n / fps), clip.out)
            })()
            const { video: track } = opened.get(clip.media)
            readers.set(clip.id, project.media[clip.media].alpha ? clearAt(track, times, clip.media) : clip.reverse ? reversedAt(track, times, clip, project.media[clip.media], widthOf(clip, project.media[clip.media], width, height)) : (clip.smooth && !clip.hold ? pairsAt : singlesAt)(new VideoSampleSink(track), times, clip.media))
          }
          const { value } = await readers.get(clip.id).next()
          if (value) frames.set(clip.id, value)
        } else if (readers.has(clip.id)) {
          await readers.get(clip.id).return()
          readers.delete(clip.id)
        }
      }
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
    for (const reader of readers.values()) await reader.return().catch(() => {})
    for (const { input } of opened.values()) input.dispose()
  }
}
