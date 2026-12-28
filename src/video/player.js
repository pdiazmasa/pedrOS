/** Reproduce el montaje: el sonido marca el tiempo y la imagen lo sigue. */
import { CanvasSink, EncodedPacketSink } from 'mediabunny'
import { framesBackwards } from './backwards'
import { hold, touch } from './background'
import { picture, preview } from './library'
import { loadLuts } from './lut'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt } from './model'
import { fontsOf, loadFonts } from './fonts'
import { loadCutout } from './cutout'
import { drawFrame, widthOf } from './render'
import { scheduleSound } from './sound'
import { loadPaths } from './steady'

const AHEAD = 1 // s de antelación con que se abre el clip siguiente
const QUEUE = 8 // fotogramas listos por clip
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** `at`: segundo del original. `next`: el fotograma siguiente, si se sabe. */
export const drawable = (canvas, at, next, media) => ({ at, next, media, width: canvas.width, height: canvas.height, image: canvas instanceof ImageBitmap, draw: (ctx, ...box) => ctx.drawImage(canvas, ...box) })
const PREVIEW = 720 // lado corto de la vista previa
/** Fotogramas ya reducidos al tamaño en que se ven: en 4K cada uno ocuparía 33 MB. */
function sinkOf(video, poolSize, project, clip) {
  const { width: W, height: H } = frameSize(project.format, PREVIEW)
  const { width } = project.media[clip.media]
  const shown = widthOf(clip, project.media[clip.media], W, H)
  const wanted = Math.max(16, Math.round(Math.min(width, shown)))
  return Object.assign(new CanvasSink(video, { poolSize, width: wanted }), { wanted })
}

/** Fotogramas de un instante: { id del clip → imagen }. `layers`: clips y capas, colocados. `rough`: vale el fotograma clave más próximo, mucho más rápido. `cache`: fotogramas de la última vez, por si siguen valiendo. */
export async function framesAt(project, layers, time, rough = false, cache = new Map()) {
  const frames = new Map()
  const old = new Map(cache)
  cache.clear()
  for (const place of layers) {
    if (time < place.start || time >= place.end) continue
    try {
      if (project.media[place.clip.media]?.kind === 'image') {
        const image = await picture(place.clip.media)
        if (image) frames.set(place.clip.id, drawable(image))
        continue
      }
      const source = await preview(place.clip.media, 'video')
      if (!source?.video) continue
      let at = sourceAt(place, time)
      if (rough) at = (await new EncodedPacketSink(source.video).getKeyPacket(at, { metadataOnly: true }))?.timestamp ?? at
      const sink = sinkOf(source.video, 1, project, place.clip)
      const key = `${place.clip.media}|${Math.round(at * 1000)}`
      const known = old.get(key)
      // Mientras no haga falta más detalle, sirve el que ya está leído.
      const both = Boolean(place.clip.smooth && !place.clip.hold && !rough)
      let frame = known && known.source === source && known.width >= sink.wanted && (known.both || !both) ? known : null
      if (!frame) {
        const read = []
        if (both) for await (const one of sinkOf(source.video, 2, project, place.clip).canvases(at)) { read.push(one); if (read.length === 2) break }
        else read.push(await sink.getCanvas(at))
        frame = { source, width: sink.wanted, both, canvas: read[0]?.canvas, at: read[0]?.timestamp, next: read[1] && drawable(read[1].canvas, read[1].timestamp) }
      }
      if (!frame.canvas) continue
      cache.set(key, frame)
      frames.set(place.clip.id, drawable(frame.canvas, frame.at, frame.next, place.clip.media))
    } catch (e) {
      console.error('Fotograma:', e)
    }
  }
  return frames
}

/** Lee un clip seguido y da el fotograma que toca en cada momento. */
class Reader {
  constructor(clip, from, project) {
    this.project = project
    this.media = clip.media
    this.queue = []
    this.current = null
    this.closed = false
    this.wake = null
    this.fill(clip, from).catch((e) => { if (!this.closed) console.error('Lectura:', e) })
  }

  async fill(clip, from) {
    if (this.project.media[clip.media]?.kind === 'image') {
      const canvas = await picture(clip.media)
      if (canvas) this.queue.push({ canvas, timestamp: 0 })
      return
    }
    const source = await preview(clip.media, 'video')
    if (!source?.video || this.closed) return
    if (clip.hold) {
      const frame = await sinkOf(source.video, 1, this.project, clip).getCanvas(clip.in)
      if (frame) this.queue.push(frame)
      return
    }
    this.back = Boolean(clip.reverse)
    const sink = sinkOf(source.video, QUEUE + 3, this.project, clip)
    for await (const frame of this.back ? framesBackwards(source.video, sink.wanted, from, clip.in, this.project.media[clip.media].fps) : sink.canvases(from, clip.out)) {
      if (this.closed) return
      this.queue.push(frame)
      this.onFrame?.()
      if (this.queue.length >= QUEUE) await new Promise((resolve) => { this.wake = resolve })
    }
  }

  at(time) {
    // Hacia atrás, el que toca es el primero que empieza antes de `time`.
    const due = () => (this.back ? this.current?.timestamp > time + 0.001 : this.queue[0].timestamp <= time + 0.001)
    while (this.queue.length && (!this.current || due())) this.current = this.queue.shift()
    if (this.queue.length < QUEUE) { this.wake?.(); this.wake = null }
    const [next] = this.queue
    return this.current && drawable(this.current.canvas, this.current.timestamp, next && drawable(next.canvas, next.timestamp), this.media)
  }

  close() { this.closed = true; this.wake?.() }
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
    this.still = 0
  }

  setProject(project) {
    this.project = project
    this.places = layout(project)
    this.layers = [...this.places, ...layoutOverlays(project)]
    for (const load of [loadLuts, loadPaths, loadCutout]) load(project).then((fresh) => { if (fresh && !this.playing && !this.closed) this.seek(this.time) }).catch((e) => this.onProblem?.(e.message))
    const fonts = fontsOf(project).join()
    if (fonts !== this.fonts) { this.fonts = fonts; loadFonts(project).then(() => { if (!this.playing) this.seek(this.time) }) }
    this.captions = placeCaptions(project, this.places)
    this.duration = durationOf(project)
    const { width, height } = frameSize(project.format, PREVIEW)
    if (this.canvas.width !== width || this.canvas.height !== height) Object.assign(this.canvas, { width, height })
    if (this.playing) this.play(this.time)
    else this.seek(Math.min(this.time, this.duration))
  }

  draw(time, frames) { drawFrame(this.context, this.canvas.width, this.canvas.height, this.project, time, frames, this.places, this.captions) }

  /** Instante quieto. Si se piden muchos seguidos, solo se dibuja el último. `rough`: mientras se arrastra; al parar se afina. */
  async seek(time, rough = false) {
    touch()
    if (this.playing) { this.play(time); return }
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
        const frames = await framesAt(this.project, this.layers, now, this.rough, this.cache)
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

  async play(from = this.time) {
    this.halt()
    if (!this.duration) return
    const start = from >= this.duration - 0.05 ? 0 : Math.max(0, from)
    this.time = start
    this.playing = true
    this.release ??= hold()
    this.onState(true)
    this.audio ??= new AudioContext({ latencyHint: 'playback' })
    const run = (this.run = { stopped: false, nodes: new Set() })
    if (this.audio.state !== 'running') await this.audio.resume()
    this.open(start)
    // Se espera al primer fotograma para que no arranque en negro.
    const limit = performance.now() + 1500
    while (!run.stopped && performance.now() < limit && this.places.some((p) => start >= p.start && start < p.end && !this.readers.get(p.clip.id)?.queue.length)) await wait(10)
    if (run.stopped) return
    const origin = this.audio.currentTime + 0.08 - start
    for (const sound of soundtrack(this.project)) {
      const kind = this.project.media[sound.media]?.kind
      const lead = async () => {
        while (!run.stopped && sound.at > this.time + 3) await wait(250)
        if (!run.stopped) await scheduleSound(this.audio, this.audio.destination, await preview(sound.media, kind), sound, origin, Math.max(start, 0), run)
      }
      lead().catch((e) => { if (!run.stopped) console.error('Sonido:', e) })
    }
    const step = () => {
      if (run.stopped) return
      const time = Math.max(start, this.audio.currentTime - origin)
      if (time >= this.duration) {
        this.pause()
        this.seek(this.duration)
        return
      }
      this.time = time
      this.open(time)
      const frames = new Map()
      for (const place of this.layers) {
        const { clip } = place
        if (time < place.start || time >= place.end) continue
        const frame = this.readers.get(clip.id)?.at(sourceAt(place, time))
        if (frame) frames.set(clip.id, frame)
      }
      this.draw(time, frames)
      this.onTime(time)
      this.frame = requestAnimationFrame(step)
    }
    step()
  }

  /** Abre los clips que tocan o están a punto, y cierra los que ya han pasado. */
  open(time) {
    for (const place of this.layers) {
      const { clip, start, end } = place
      const near = time < end && time >= start - AHEAD
      const reader = this.readers.get(clip.id)
      if (near && !reader) this.readers.set(clip.id, new Reader(clip, sourceAt(place, Math.max(time, start)), this.project))
      else if (!near && reader) { reader.close(); this.readers.delete(clip.id) }
    }
  }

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
    this.release?.()
    this.release = null
    this.halt()
    this.onState(false)
  }

  close() { this.closed = true; clearTimeout(this.settle); this.pause(); this.halt(); this.audio?.close() }
}
