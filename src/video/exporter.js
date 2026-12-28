/** Exporta el montaje desde los originales, fotograma a fotograma. */
import { AudioBufferSource, CanvasSource, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny'
import { full } from './library'
import { ensureAac, pickEncoder } from './media'
import { durationOf, frameSize, layout, placeCaptions, soundtrack, sourceAt, usedMedia } from './model'
import { scheduleSound } from './player'
import { drawFrame, loadFonts } from './render'

const RATE = 48000

export async function exportVideo(project, { short, target, onProgress, signal }) {
  const { width, height } = frameSize(project.format, short)
  const fps = project.fps ?? 30
  const duration = durationOf(project)
  const total = Math.max(1, Math.round(duration * fps))
  const places = layout(project)
  const captions = placeCaptions(project, places)
  const bitrate = Math.round(width * height * fps * 0.15)
  const stop = () => { if (signal.aborted) throw new DOMException('', 'AbortError') }

  const opened = new Map()
  for (const [id, { kind, name }] of Object.entries(usedMedia(project))) {
    const source = await full(id, kind)
    if (!source) throw new Error(`Falta el archivo ${name}.`)
    opened.set(id, source)
  }
  await loadFonts()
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

  const { codec } = await pickEncoder({ width, height, bitrate, frameRate: fps })
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target })
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
  output.addVideoTrack(video, { frameRate: fps })
  const audio = mixed && new AudioBufferSource({ codec: 'aac', bitrate: 256000 })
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
      for (const place of places) {
        const { clip } = place
        const inside = time >= place.start && time < place.end
        if (inside) {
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
      const frames = new Map([...samples].map(([id, sample]) => [id, { width: sample.displayWidth, height: sample.displayHeight, draw: (ctx, ...box) => sample.draw(ctx, ...box) }]))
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
