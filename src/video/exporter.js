/** Exporta el montaje desde los originales, fotograma a fotograma. */
import { AudioBufferSource, BufferTarget, CanvasSink, CanvasSource, MovOutputFormat, Mp4OutputFormat, Output, VideoSampleSink, WavOutputFormat } from 'mediabunny'
import { full, picture } from './library'
import { framesBackwards } from './backwards'
import { requireCutout } from './cutout'
import { requireLuts } from './lut'
import { MatteReader, photoMatte, requireMattes } from './matte'
import { AAC, ensureAac, pickEncoder } from './media'
import { limit } from './limiter'
import { durationOf, lengthOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt, usedMedia } from './model'
import { requireEffects } from './effects'
import { loadFonts } from './fonts'
import { drawable, withMatte } from './player'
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

/** Los mismos fotogramas, cada uno con su recorte. */
function cutAt(read, clip) {
  const mattes = new MatteReader(clip, Infinity, clip.reverse ? 12 : 3, clip.reverse)
  return {
    async next() {
      const found = await read.next()
      if (found.value) { withMatte(found.value, await mattes.get(found.value.at)); if (found.value.next) withMatte(found.value.next, await mattes.get(found.value.next.at)) }
      return found
    },
    return: () => { mattes.close(); return read.return() },
  }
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
    if (kind === 'image') { const image = await picture(media); if (image) frames.set(id, withMatte(drawable(image), await photoMatte(place.clip))); continue }
    const source = await full(media, 'video')
    if (!source) throw new Error(`Falta el archivo ${name}.`)
    opened.push(source)
    const frame = await new CanvasSink(source.video, { alpha: Boolean(alpha) }).getCanvas(sourceAt(place, time))
    const cut = place.clip.matte && new MatteReader(place.clip)
    if (frame) frames.set(id, withMatte(drawable(frame.canvas, frame.timestamp, undefined, media, alpha), cut && await cut.get(frame.timestamp)))
    cut?.close()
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
    await Promise.all([loadFonts(everything), requireLuts(everything), requireCutout(everything), requireMattes(everything), loadPaths(everything, new AbortController().signal)])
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
    const read = media.alpha ? clearAt(track, times, clip.media)
      : clip.reverse ? reversedAt(track, times, clip, media, widthOf(clip, media, width, height))
        : (clip.smooth && !clip.hold ? pairsAt : singlesAt)(new VideoSampleSink(track), times, clip.media)
    return clip.matte ? cutAt(read, clip) : read
  }
  return {
    async take(n) {
      const time = clock(n)
      const frames = new Map()
      for (const place of layers) {
        const { clip } = place
        const inside = time >= place.start && time < place.end
        if (images.has(clip.media)) {
          if (inside) frames.set(clip.id, clip.matte ? withMatte({ ...images.get(clip.media) }, await photoMatte(clip)) : images.get(clip.media))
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

/** Abre los originales del proyecto. `kinds`: solo esos tipos. */
async function openAll(project, kinds = null) {
  const opened = new Map()
  const images = new Map()
  for (const [id, { kind, name }] of Object.entries(usedMedia(project))) {
    if (kind === 'lut' || (kinds && !kinds.includes(kind))) continue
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
  return { opened, images }
}
async function prepareLook(everything, signal) {
  await loadFonts(everything)
  await requireLuts(everything)
  await requireCutout(everything)
  await requireMattes(everything)
  requireSmooth(everything)
  requireEffects(everything)
  await loadPaths(everything, signal)
}
const stopper = (signal) => () => { if (signal.aborted) throw new DOMException('', 'AbortError') }
/** Todo el sonido junto, o null si no hay: ocupa poco y así no puede desajustarse. */
async function mix(project, opened, stop, raw = false) {
  const sounds = soundtrack(project)
  if (!sounds.length) return null
  const context = new OfflineAudioContext(2, Math.ceil(durationOf(project) * RATE), RATE)
  for (const sound of sounds) { stop(); await scheduleSound(context, context.destination, opened.get(sound.media), sound, 0) }
  const made = await context.startRendering()
  made.squeezed = raw ? 0 : limit(Array.from({ length: made.numberOfChannels }, (_, c) => made.getChannelData(c)), RATE)
  return made
}

const level = (sum, n) => (n && sum / n > 1e-10 ? Math.round(100 * Math.log10(sum / n)) / 10 : -99) // dB
/** Mide la mezcla: volumen general, picos, y de cada sonido suelto, cuánto destaca sobre lo que suena debajo. */
export async function hearMix(project, signal = new AbortController().signal) {
  const { opened } = await openAll(project, ['video', 'audio'])
  const stop = stopper(signal)
  try {
    const whole = await mix(project, opened, stop)
    if (!whole) throw new Error('el montaje no tiene sonido')
    const short = project.audio.filter((a) => lengthOf(a) <= 6)
    const [all, rest] = short.length ? [await mix(project, opened, stop, true), await mix({ ...project, audio: project.audio.filter((a) => !short.includes(a)) }, opened, stop, true)] : []
    const power = (buffer, from, to) => {
      let sum = 0
      const [a, b] = [Math.max(0, Math.floor(from * RATE)), Math.min(buffer?.length ?? 0, Math.ceil(to * RATE))]
      for (let c = 0; c < (buffer?.numberOfChannels ?? 0); c++) { const data = buffer.getChannelData(c); for (let i = a; i < b; i += 4) sum += data[i] * data[i] }
      return [sum, Math.max(0, Math.ceil((b - a) / 4)) * (buffer?.numberOfChannels ?? 1)]
    }
    const sounds = short.map((a) => {
      // La décima en que más se nota.
      const tenths = Array.from({ length: Math.max(1, Math.min(10, Math.floor(lengthOf(a) * 10))) }, (_, k) => a.at + k / 10)
      const gain = Math.max(...tenths.map((t) => Math.max(level(...power(all, t, t + 0.1)), -50) - Math.max(level(...power(rest, t, t + 0.1)), -50)))
      return { id: a.id, sonido: project.media[a.media].name, en: Math.round(a.at * 100) / 100, volumen: a.volume ?? 1, destaca: Math.round(gain * 10) / 10 }
    })
    const seconds = Array.from({ length: Math.ceil(whole.duration) }, (_, s) => Math.round(level(...power(whole, s, s + 1))))
    return {
      volumen_medio: level(...power(whole, 0, whole.duration)), frena: whole.squeezed, cada_segundo: seconds, efectos: sounds,
      nota: 'En dB. Lo ideal es un volumen_medio de -17 a -13 y la canción a 1. Los picos los frena el editor solo al exportar: no bajes nada por ellos salvo que «frena» pase de 6. «destaca» es cuánto sube el volumen al sonar cada efecto: menos de 0,5 no se oye, de 2 a 5 acompaña, más de 8 tapa la canción. {op:"mezclar"} los deja todos en su sitio.',
    }
  } finally {
    for (const { input } of opened.values()) input.dispose()
  }
}

/** El volumen que necesita cada efecto corto para destacar `lift` dB sobre lo que suena debajo: [[id, volumen], …]. */
export async function balance(project, lift, signal = new AbortController().signal) {
  const { opened } = await openAll(project, ['video', 'audio'])
  const stop = stopper(signal)
  try {
    const short = project.audio.filter((a) => lengthOf(a) <= 6 && !a.keys?.volume && (a.volume ?? 1) > 0)
    if (!short.length) throw new Error('no hay efectos de sonido que equilibrar')
    const mine = new Set(short.map((a) => a.id))
    const under = await mix({ ...project, audio: project.audio.filter((a) => !mine.has(a.id)) }, opened, stop, true)
    return await Promise.all(short.map(async (a) => {
      const volume = a.volume ?? 1
      const alone = await mix({ ...project, clips: [], overlays: [], captions: [], texts: [{ at: 0, duration: lengthOf(a) + 0.1 }], audio: [{ ...a, at: 0, duck: undefined }] }, opened, stop, true)
      const loud = (buffer, from) => {
        const size = Math.floor(0.1 * RATE)
        const data = buffer?.getChannelData(0)
        const list = []
        for (let k = 0; k < Math.min(10, Math.ceil((lengthOf(a) * RATE) / size)); k++) { let sum = 0; for (let i = Math.floor(from * RATE) + k * size, end = Math.min(data?.length ?? 0, i + size); i < end; i += 2) sum += data[i] * data[i]; list.push(sum / (size / 2)) }
        return list
      }
      const [own, base] = [loud(alone, 0), loud(under, a.at)]
      const top = Math.max(...own)
      if (!(top > 1e-9)) return [a.id, volume]
      // Manda la décima en la que más sobresaldría: entre golpe y golpe la canción deja huecos. En silencio, que tampoco grite.
      const need = Math.min(...own.flatMap((v, k) => (v > top * 0.1 ? [(Math.max(base[k], 1e-4) * (10 ** (lift / 10) - 1)) / v] : [])))
      return [a.id, Math.round(Math.min(2, Math.max(0.03, volume * Math.sqrt(need))) * 100) / 100]
    }))
  } finally {
    for (const { input } of opened.values()) input.dispose()
  }
}

/** Solo el sonido, en 'm4a' o 'wav'. Devuelve los bytes. */
export async function exportSound(project, { format, signal }) {
  const { opened } = await openAll(project, ['video', 'audio'])
  try {
    const mixed = await mix(project, opened, stopper(signal))
    if (!mixed) throw new Error('El montaje no tiene sonido.')
    if (format === 'm4a') await ensureAac()
    const output = new Output({ format: format === 'wav' ? new WavOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
    const audio = new AudioBufferSource(format === 'wav' ? { codec: 'pcm-s16' } : AAC)
    output.addAudioTrack(audio)
    await output.start()
    await audio.add(mixed)
    audio.close()
    await output.finalize()
    return new Uint8Array(output.target.buffer)
  } finally {
    for (const { input } of opened.values()) input.dispose()
  }
}

/** GIF que se repite, sin sonido. Devuelve los bytes. */
export async function exportGif(project, { short = 360, fps = 12, onProgress, signal }) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const stop = stopper(signal)
  const { width, height } = frameSize(project.format, short)
  const total = Math.max(1, Math.round(durationOf(project) * fps))
  if (total > 1200) throw new Error('Es demasiado largo para un GIF. Marca una franja más corta.')
  const places = layout(project)
  const captions = placeCaptions(project)
  await prepareLook(gather(project), signal)
  const { opened, images } = await openAll(project)
  const reader = follow({ project, layers: [...places, ...layoutOverlays(project)] }, { short, total, clock: (n) => n / fps, sources: { opened, images } })
  const context = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true })
  const gif = GIFEncoder()
  try {
    for (let i = 0; i < total; i++) {
      stop()
      drawFrame(context, width, height, project, i / fps, await reader.take(i), places, captions)
      const { data } = context.getImageData(0, 0, width, height)
      const palette = quantize(data, 256)
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: 1000 / fps })
      if (i % 5 === 0) onProgress(i / total)
    }
    gif.finish()
    return gif.bytes()
  } finally {
    await reader.close()
    for (const { input } of opened.values()) input.dispose()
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
  const stop = stopper(signal)
  await prepareLook(gather(project), signal)
  const { opened, images } = await openAll(project)
  await ensureAac()
  const mixed = await mix(project, opened, stop)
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
