/** Reproduce el montaje: el sonido marca el tiempo y la imagen lo sigue. */
import { warmEffects } from './effects'
import { CanvasSink, EncodedPacketSink } from 'mediabunny'
import { framesBackwards } from './backwards'
import { hold, touch } from './background'
import { picture, preview } from './library'
import { loadLuts } from './lut'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt } from './model'
import { fontsOf, loadFonts } from './fonts'
import { loadCutout } from './cutout'
import { loadMattes, MatteReader, onMattes, photoMatte } from './matte'
import { gather, innerOf, planOf } from './nest'
import { drawFrame, paintInner, widthOf } from './render'
import { meterOn } from './meter'
import { scheduleSound } from './sound'
import { loadPaths } from './steady'
import { viewSize } from './view'

const AHEAD = 1 // s de antelación con que se abre el clip siguiente
const QUEUE = 8 // fotogramas listos por clip
const LATE = 0.35 // s de retraso a partir de los que se salta
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** `at`: segundo del original. `next`: el fotograma siguiente, si se sabe. */
/** `clear`: tiene partes transparentes. */
export const withMatte = (frame, matte) => { if (frame && matte) frame.matte = matte; return frame }
export const drawable = (canvas, at, next, media, clear = false) => ({ at, next, media, width: canvas.width, height: canvas.height, image: clear || canvas instanceof ImageBitmap, draw: (ctx, ...box) => ctx.drawImage(canvas, ...box) })
/** Fotogramas ya reducidos al tamaño en que se ven: en 4K cada uno ocuparía 33 MB. */
function sinkOf(video, poolSize, project, clip, short) {
  const { width: W, height: H } = frameSize(project.format, short)
  const { width, alpha = false } = project.media[clip.media]
  const shown = widthOf(clip, project.media[clip.media], W, H)
  const wanted = Math.max(16, Math.round(Math.min(width, shown)))
  return Object.assign(new CanvasSink(video, { poolSize, width: wanted, alpha }), { wanted })
}

/** Fotogramas de un instante: { id del clip → imagen }. `layers`: clips y capas, colocados. `rough`: vale el fotograma clave más próximo, mucho más rápido. `cache`: fotogramas de la última vez, por si siguen valiendo. */
export async function framesAt(project, layers, time, rough = false, cache = new Map(), short = 720) {
  const frames = new Map()
  const old = new Map(cache)
  cache.clear()
  for (const place of layers) {
    if (time < place.start || time >= place.end) continue
    try {
      if (project.media[place.clip.media]?.kind === 'nest') {
        const plan = planOf(innerOf(project, place.clip.media))
        const key = `nest|${place.clip.id}`
        const own = old.get(key) ?? { frames: new Map(), canvas: new OffscreenCanvas(1, 1) }
        cache.set(key, own)
        const at = sourceAt(place, time)
        const { width, height } = frameSize(plan.project.format, short)
        paintInner(own.canvas, plan, at, await framesAt(plan.project, plan.layers, at, rough, own.frames, short), width, height)
        frames.set(place.clip.id, drawable(own.canvas, at, undefined, undefined, true))
        continue
      }
      if (project.media[place.clip.media]?.kind === 'image') {
        const image = await picture(place.clip.media)
        if (image) frames.set(place.clip.id, withMatte(drawable(image), await photoMatte(place.clip)))
        continue
      }
      const source = await preview(place.clip.media, 'video')
      if (!source?.video) continue
      let at = sourceAt(place, time)
      if (rough) at = (await new EncodedPacketSink(source.video).getKeyPacket(at, { metadataOnly: true }))?.timestamp ?? at
      const sink = sinkOf(source.video, 1, project, place.clip, short)
      const key = `${place.clip.media}|${Math.round(at * 1000)}`
      const known = old.get(key)
      // Mientras no haga falta más detalle, sirve el que ya está leído.
      const both = Boolean(place.clip.smooth && !place.clip.hold && !rough)
      let frame = known && known.source === source && known.width >= sink.wanted && (known.both || !both) ? known : null
      if (!frame) {
        const read = []
        if (both) for await (const one of sinkOf(source.video, 2, project, place.clip, short).canvases(at)) { read.push(one); if (read.length === 2) break }
        else read.push(await sink.getCanvas(at))
        frame = { source, width: sink.wanted, both, canvas: read[0]?.canvas, at: read[0]?.timestamp, next: read[1] && drawable(read[1].canvas, read[1].timestamp) }
      }
      if (!frame.canvas) continue
      if (place.clip.matte && frame.cut !== place.clip.matte.id) {
        const reader = new MatteReader(place.clip, sink.wanted)
        Object.assign(frame, { cut: reader.info ? place.clip.matte.id : null, matte: await reader.get(frame.at) })
        if (frame.next) withMatte(frame.next, await reader.get(frame.next.at))
        reader.close()
      }
      cache.set(key, frame)
      frames.set(place.clip.id, withMatte(drawable(frame.canvas, frame.at, frame.next, place.clip.media, project.media[place.clip.media].alpha), place.clip.matte && frame.matte))
    } catch (e) {
      console.error('Fotograma:', e)
      window.dispatchEvent(new Event('archivo-ilegible'))
    }
  }
  return frames
}

/** Lee un clip seguido y da el fotograma que toca en cada momento. */
class Reader {
  constructor(clip, from, project, short) {
    this.short = short
    this.project = project
    this.media = clip.media
    this.queue = []
    this.current = null
    this.closed = false
    this.wake = null
    this.fill(clip, from).catch((e) => { if (!this.closed) { console.error('Lectura:', e); window.dispatchEvent(new Event('archivo-ilegible')) } })
  }

  async fill(clip, from) {
    if (this.project.media[clip.media]?.kind === 'image') {
      const canvas = await picture(clip.media)
      if (canvas) this.queue.push({ canvas, timestamp: 0, matte: await photoMatte(clip) })
      return
    }
    const source = await preview(clip.media, 'video')
    if (!source?.video || this.closed) return
    if (clip.hold) {
      const frame = await sinkOf(source.video, 1, this.project, clip, this.short).getCanvas(clip.in)
      if (frame && clip.matte) { this.mattes = new MatteReader(clip); frame.matte = await this.mattes.get(frame.timestamp) }
      if (frame) this.queue.push(frame)
      return
    }
    this.back = Boolean(clip.reverse)
    const sink = sinkOf(source.video, QUEUE + 3, this.project, clip, this.short)
    if (clip.matte) this.mattes = new MatteReader(clip, sink.wanted, QUEUE + 4, this.back)
    let start = from
    while (start !== null) {
      const at = start
      start = null
      for await (const frame of this.back ? framesBackwards(source.video, sink.wanted, at, clip.in, this.project.media[clip.media].fps) : sink.canvases(at, clip.out)) {
        if (this.closed) return
        // Si no da abasto, salta hasta donde va el sonido en vez de quedarse cada vez más atrás.
        if (!this.back && this.wanted - frame.timestamp > LATE) { start = Math.min(this.wanted + 0.2, clip.out - 0.02); this.skips = (this.skips ?? 0) + 1; break }
        if (this.mattes) frame.matte = await this.mattes.get(frame.timestamp)
        this.queue.push(frame)
        if (this.queue.length >= QUEUE) await new Promise((resolve) => { this.wake = resolve })
      }
      if (start !== null && start <= at) return
    }
  }

  at(time) {
    this.wanted = time
    // Hacia atrás, el que toca es el primero que empieza antes de `time`.
    const due = () => (this.back ? this.current?.timestamp > time + 0.001 : this.queue[0].timestamp <= time + 0.001)
    while (this.queue.length && (!this.current || due())) this.current = this.queue.shift()
    if (this.queue.length < QUEUE) { this.wake?.(); this.wake = null }
    const [next] = this.queue
    return this.current && withMatte(drawable(this.current.canvas, this.current.timestamp, next && withMatte(drawable(next.canvas, next.timestamp), next.matte), this.media, this.project.media[this.media]?.alpha), this.current.matte)
  }

  ready() { return this.queue.length > 0 || Boolean(this.current) }

  close() { this.closed = true; this.mattes?.close(); this.wake?.() }
}

/** Abre los clips que tocan o están a punto, y cierra los que ya han pasado. */
function openReaders(readers, layers, time, project, short) {
  for (const place of layers) {
    const { clip, start, end } = place
    const near = time < end && time >= start - AHEAD
    const reader = readers.get(clip.id)
    const from = () => sourceAt(place, Math.max(time, start))
    if (near && !reader) readers.set(clip.id, project.media[clip.media]?.kind === 'nest' ? new NestReader(clip, from(), project, short) : new Reader(clip, from(), project, short))
    else if (!near && reader) { reader.close(); readers.delete(clip.id) }
  }
}
/** Los fotogramas que tocan en `time`. */
function takeFrames(readers, layers, time) {
  const frames = new Map()
  for (const place of layers) {
    if (time < place.start || time >= place.end) continue
    const frame = readers.get(place.clip.id)?.at(sourceAt(place, time))
    if (frame) frames.set(place.clip.id, frame)
  }
  return frames
}
const allReady = (readers, layers, time) => layers.every((p) => time < p.start || time >= p.end || readers.get(p.clip.id)?.ready(sourceAt(p, time)))

/** Un subproyecto en marcha: lee sus clips y da el montaje de dentro ya dibujado. */
class NestReader {
  constructor(clip, from, project, short) {
    this.plan = planOf(innerOf(project, clip.media))
    this.short = short
    this.readers = new Map()
    this.canvas = new OffscreenCanvas(1, 1)
    openReaders(this.readers, this.plan.layers, from, this.plan.project, short)
  }

  ready(time) { return allReady(this.readers, this.plan.layers, time) }

  at(time) {
    const { project, layers } = this.plan
    openReaders(this.readers, layers, time, project, this.short)
    const { width, height } = frameSize(project.format, this.short)
    paintInner(this.canvas, this.plan, time, takeFrames(this.readers, layers, time), width, height)
    return drawable(this.canvas, time, undefined, undefined, true)
  }

  close() { for (const reader of this.readers.values()) reader.close(); this.readers.clear() }
}

export class Player {
  constructor(canvas, onTime, onState) {
    this.canvas = canvas
    this.context = canvas.getContext('2d', { alpha: false })
    this.onTime = onTime
    this.onState = onState
    this.time = 0
    this.playing = false
    this.readers = new Map()
    this.cache = new Map() // fotogramas del instante quieto
    this.short = viewSize()
    this.forget = onMattes((made) => { if (made && this.project && !this.playing) this.seek(this.time) })
  }

  setProject(project) {
    this.project = project
    this.places = layout(project)
    this.layers = [...this.places, ...layoutOverlays(project)]
    const everything = gather(project)
    warmEffects(project)
    for (const load of [loadLuts, loadPaths, loadCutout, loadMattes]) load(everything).then((fresh) => { if (fresh && !this.playing && !this.closed) this.seek(this.time) }).catch((e) => this.onProblem?.(e.message))
    const fonts = fontsOf(everything).join()
    if (fonts !== this.fonts) { this.fonts = fonts; loadFonts(everything).then(() => { if (!this.playing) this.seek(this.time) }) }
    this.captions = placeCaptions(project)
    this.duration = durationOf(project)
    const { width, height } = frameSize(project.format, this.short)
    if (this.canvas.width !== width || this.canvas.height !== height) Object.assign(this.canvas, { width, height })
    if (this.playing) this.play(this.time, this.silent, this.rate)
    else this.seek(Math.min(this.time, this.duration))
  }

  /** Cambia la resolución de la vista previa. */
  resize(short) {
    this.short = short
    if (!this.project) return
    const size = frameSize(this.project.format, short)
    if (this.canvas.width === size.width && this.canvas.height === size.height) return
    Object.assign(this.canvas, size)
    this.cache.clear()
    if (!this.playing) this.seek(this.time)
  }

  draw(time, frames) { drawFrame(this.context, this.canvas.width, this.canvas.height, this.project, time, frames, this.places, this.captions) }

  /** Instante quieto. Si se piden muchos seguidos, solo se dibuja el último. `rough`: mientras se arrastra; al parar se afina. */
  async seek(time, rough = false) {
    touch()
    if (this.playing) { this.play(time, this.silent, this.rate); return }
    clearTimeout(this.settle)
    this.rough = rough
    if (rough) this.settle = setTimeout(() => this.seek(this.time), 160)
    this.time = Math.max(0, Math.min(time, this.duration))
    this.onTime(this.time)
    this.again = true
    if (this.seeking) return
    this.seeking = true
    const release = hold() // primero, lo que se está mirando
    try {
      while (this.again && !this.playing && !this.closed) {
        this.again = false
        // Al final del todo se ve el último fotograma, no negro.
        const now = Math.min(this.time, Math.max(0, this.duration - 0.03))
        const frames = await framesAt(this.project, this.layers, now, this.rough, this.cache, this.short)
        if (!this.again && !this.playing) {
          this.draw(now, frames)
          if (frames.size) this.drawn = true // ya hay algo que enseñar en la portada
        }
      }
    } finally {
      this.seeking = false
      release()
    }
  }

  /** `silent`: sin sonido, para grabar la voz por encima. */
  async play(from = this.time, silent = this.silent, rate = 1) {
    this.silent = silent
    this.rate = rate
    this.halt()
    if (!this.duration) return
    const start = from >= this.duration - 0.05 ? 0 : Math.max(0, from)
    this.time = start
    this.playing = true
    this.release ??= hold()
    this.onState(true)
    if (!this.audio) {
      this.audio = new AudioContext({ latencyHint: 'playback' })
      this.out = meterOn(this.audio)
    }
    const run = (this.run = { stopped: false, nodes: new Set() })
    if (this.audio.state !== 'running') await this.audio.resume()
    this.open(start)
    // Se espera al primer fotograma para que no arranque en negro.
    const limit = performance.now() + 1500
    while (!run.stopped && performance.now() < limit && !allReady(this.readers, this.places, start)) await wait(10)
    if (run.stopped) return
    const origin = this.audio.currentTime + 0.08 - start
    for (const sound of silent || rate !== 1 ? [] : soundtrack(this.project)) {
      const kind = this.project.media[sound.media]?.kind
      const lead = async () => {
        while (!run.stopped && sound.at > this.time + 3) await wait(Math.min(4000, (sound.at - this.time - 2.8) * 1000))
        if (!run.stopped) await scheduleSound(this.audio, this.out, await preview(sound.media, kind), sound, origin, Math.max(start, 0), run)
      }
      lead().catch((e) => { if (!run.stopped) console.error('Sonido:', e) })
    }
    let [count, since] = [0, performance.now()]
    const step = () => {
      if (run.stopped) return
      // En automático, si no llega a las imágenes por segundo que tocan, baja la resolución hasta que pares.
      if (++count === 40) {
        const now = performance.now()
        const fps = 40000 / (now - since)
        if (this.auto && fps < Math.min(this.project.fps ?? 30, 60) * 0.7 && this.short > 360) this.resize(this.short > 540 ? 540 : 360)
        ;[count, since] = [0, now]
      }
      const time = Math.max(start, start + (this.audio.currentTime - origin - start) * rate)
      if (time >= this.duration) {
        this.pause()
        this.seek(this.duration)
        return
      }
      this.time = time
      this.open(time)
      this.draw(time, takeFrames(this.readers, this.layers, time))
      this.onTime(time)
      this.frame = requestAnimationFrame(step)
    }
    step()
  }

  open(time) { openReaders(this.readers, this.layers, time, this.project, this.short) }

  halt() {
    if (this.run) {
      this.run.stopped = true
      for (const node of this.run.nodes) { try { node.stop() } catch { /* ya había terminado */ } }
    }
    cancelAnimationFrame(this.frame)
    for (const reader of this.readers.values()) reader.close()
    this.readers.clear()
  }

  pause() {
    if (!this.playing) return
    this.playing = false
    this.silent = false
    this.release?.()
    this.release = null
    this.halt()
    this.onState(false)
    if (this.auto && this.short !== viewSize()) this.resize(viewSize())
  }

  close() { this.closed = true; this.forget(); clearTimeout(this.settle); this.pause(); this.halt(); this.audio?.close() }
}
