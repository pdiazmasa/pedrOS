/** Exporta el montaje desde los originales, fotograma a fotograma. */
import { AudioBufferSource, CanvasSource, MovOutputFormat, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny'
import { full, picture } from './library'
import { requireCutout } from './cutout'
import { requireLuts } from './lut'
import { AAC, ensureAac, pickEncoder } from './media'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt, usedMedia } from './model'
import { loadFonts } from './fonts'
import { drawable } from './player'
import { scheduleSound } from './sound'
import { drawFrame } from './render'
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

/** `quality`: 1 es la tasa de bits recomendada. `format`: 'mp4' o 'mov'. */
export async function exportVideo(project, { short, fps = project.fps ?? 30, quality = 1, codec: wanted = 'hevc', format = 'mp4', flow = false, target, onProgress, signal }) {
  project = { ...(flow ? smoothAll(project) : project), fps }
  const { width, height } = frameSize(project.format, short)
  const duration = durationOf(project)
  const total = Math.max(1, Math.round(duration * fps))
  const places = layout(project)
  const captions = placeCaptions(project, places)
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
            readers.set(clip.id, (clip.smooth && !clip.hold ? pairsAt : singlesAt)(new VideoSampleSink(opened.get(clip.media).video), times, clip.media))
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
