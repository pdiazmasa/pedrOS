/** Exporta el montaje desde los originales, fotograma a fotograma. */
import { AudioBufferSource, CanvasSource, MovOutputFormat, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny'
import { full, picture } from './library'
import { requireLuts } from './lut'
import { AAC, ensureAac, pickEncoder } from './media'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt, usedMedia } from './model'
import { loadFonts } from './fonts'
import { drawable } from './player'
import { scheduleSound } from './sound'
import { drawFrame } from './render'

const RATE = 48000

/** Megabits por segundo recomendados. HEVC necesita menos para verse igual. */
export const bitrateFor = (project, { short, fps, quality = 1, codec }) => { const { width, height } = frameSize(project.format, short); return Math.round(width * height * fps * (codec === 'hevc' ? 0.1 : 0.15) * quality) }

/** `quality`: 1 es la tasa de bits recomendada. `format`: 'mp4' o 'mov'. */
export async function exportVideo(project, { short, fps = project.fps ?? 30, quality = 1, codec: wanted = 'hevc', format = 'mp4', target, onProgress, signal }) {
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
  const samples = new Map()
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
            readers.set(clip.id, new VideoSampleSink(opened.get(clip.media).video).samplesAtTimestamps(times))
          }
          const { value } = await readers.get(clip.id).next()
          if (value) { samples.get(clip.id)?.close(); samples.set(clip.id, value) }
        } else if (samples.has(clip.id)) {
          samples.get(clip.id).close()
          samples.delete(clip.id)
          await readers.get(clip.id).return()
        }
      }
      for (const [id, sample] of samples) frames.set(id, { width: sample.displayWidth, height: sample.displayHeight, draw: (ctx, ...box) => sample.draw(ctx, ...box) })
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
    for (const sample of samples.values()) sample.close()
    for (const reader of readers.values()) reader.return().catch(() => {})
    for (const { input } of opened.values()) input.dispose()
  }
}
