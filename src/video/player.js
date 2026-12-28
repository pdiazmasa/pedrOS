/** Reproduce el montaje: el sonido marca el tiempo y la imagen lo sigue. */
import { AudioBufferSink, CanvasSink, EncodedPacketSink } from 'mediabunny'
import { hold, touch } from './background'
import { picture, preview } from './library'
import { loadLuts } from './lut'
import { durationOf, frameSize, layout, layoutOverlays, placeCaptions, soundtrack, sourceAt } from './model'
import { drawFrame, placeClip } from './render'

const AHEAD = 1 // s de antelación con que se abre el clip siguiente
const DUCK = 0.25 // volumen de la música mientras se habla
const QUEUE = 8 // fotogramas listos por clip
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const drawable = (canvas) => ({ width: canvas.width, height: canvas.height, image: canvas instanceof ImageBitmap, draw: (ctx, ...box) => ctx.drawImage(canvas, ...box) })
const PREVIEW = 720 // lado corto de la vista previa
/** Fotogramas ya reducidos al tamaño en que se ven: en 4K cada uno ocuparía 33 MB. */
function sinkOf(video, poolSize, project, clip) {
  const { width: W, height: H } = frameSize(project.format, PREVIEW)
  const { width, height } = project.media[clip.media]
  const shown = clip.size ? clip.size * W * (clip.turn % 180 ? width / height : 1) : placeClip(clip, width, height, W, H)[clip.turn % 180 ? 'h' : 'w']
  return new CanvasSink(video, { poolSize, width: Math.max(16, Math.round(Math.min(width, shown))) })
}

/** Fotogramas de un instante: { id del clip → imagen }. `layers`: clips y capas, colocados. `rough`: vale el fotograma clave más próximo, mucho más rápido. */
export async function framesAt(project, layers, time, rough = false) {
  const frames = new Map()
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
      const frame = await sinkOf(source.video, 1, project, place.clip).getCanvas(at)
      if (frame) frames.set(place.clip.id, drawable(frame.canvas))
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
    for await (const frame of sinkOf(source.video, QUEUE + 3, this.project, clip).canvases(from, clip.out)) {
      if (this.closed) return
      this.queue.push(frame)
      this.onFrame?.()
      if (this.queue.length >= QUEUE) await new Promise((resolve) => { this.wake = resolve })
    }
  }

  at(time) {
    while (this.queue.length && (this.queue[0].timestamp <= time + 0.001 || !this.current)) this.current = this.queue.shift().canvas
    if (this.queue.length < QUEUE) { this.wake?.(); this.wake = null }
    return this.current
  }

  close() { this.closed = true; this.wake?.() }
}

/** Programa un sonido en `context`. `origin`: instante del contexto que equivale al segundo 0 del montaje. */
export async function scheduleSound(context, output, source, sound, origin, from = 0, live = null) {
  const { speed } = sound
  const end = sound.at + (sound.out - sound.in) / speed
  if (!source?.audio || end <= from) return
  const gain = context.createGain()
  const first = Math.max(from, sound.at)
  if (sound.dips?.length) {
    // La música baja un poco antes de la voz y vuelve despacio.
    const dip = context.createGain()
    const points = sound.dips.flatMap(({ at, end: until }) => [[at - 0.3, 1], [at, DUCK], [until, DUCK], [until + 0.6, 1]])
    const before = points.findLastIndex(([t]) => t <= first)
    const [a, b] = [points[before], points[before + 1]]
    dip.gain.setValueAtTime(a && b ? a[1] + ((b[1] - a[1]) * (first - a[0])) / (b[0] - a[0]) : 1, Math.max(0, origin + first))
    for (const [t, value] of points.slice(before + 1)) dip.gain.linearRampToValueAtTime(value, Math.max(0, origin + t))
    gain.connect(dip)
    dip.connect(output)
  } else gain.connect(output)
  const level = (t) => sound.volume * Math.min(1, sound.fadeIn ? Math.max(0, (t - sound.at) / sound.fadeIn) : 1, sound.fadeOut ? Math.max(0, (end - t) / sound.fadeOut) : 1)
  const when = (t) => Math.max(0, origin + t)
  gain.gain.setValueAtTime(level(first), when(first))
  for (const t of [sound.at + sound.fadeIn, end - sound.fadeOut, end]) if (t > first) gain.gain.linearRampToValueAtTime(level(t), when(t))

  const start = sound.in + (first - sound.at) * speed
  for await (const { buffer, timestamp } of new AudioBufferSink(source.audio).buffers(start, sound.out)) {
    if (live?.stopped) return
    const skip = Math.max(0, start - timestamp)
    const length = Math.min(buffer.duration, sound.out - timestamp) - skip
    if (length <= 0) continue
    let at = origin + sound.at + (timestamp + skip - sound.in) / speed
    let offset = skip
    const late = context.currentTime - at
    if (live && late > 0) { offset += late * speed; at = context.currentTime }
    if (offset - skip < length) {
      const node = context.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = speed
      node.connect(gain)
      node.start(at, offset, length - (offset - skip))
      if (live) { live.nodes.add(node); node.onended = () => live.nodes.delete(node) }
    }
    while (live && !live.stopped && at > context.currentTime + 2) await wait(100)
  }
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
    this.still = 0
  }

  setProject(project) {
    this.project = project
    this.places = layout(project)
    this.layers = [...this.places, ...layoutOverlays(project)]
    loadLuts(project).then((fresh) => { if (fresh && !this.playing && this.project === project) this.seek(this.time) }).catch((e) => this.onProblem?.(e.message))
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
    try {
      while (this.again && !this.playing && !this.closed) {
        this.again = false
        // Al final del todo se ve el último fotograma, no negro.
        const now = Math.min(this.time, Math.max(0, this.duration - 0.03))
        const frames = await framesAt(this.project, this.layers, now, this.rough)
        if (!this.again && !this.playing) this.draw(now, frames)
      }
    } finally {
      this.seeking = false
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
        const canvas = this.readers.get(clip.id)?.at(sourceAt(place, time))
        if (canvas) frames.set(clip.id, drawable(canvas))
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
