/** Estabilización: se mide una vez cómo se movió la cámara y cada fotograma se dibuja corregido. */
import { CanvasSink } from 'mediabunny'
import { useSyncExternalStore } from 'react'
import { pause } from './background'
import { full, pathsOf, preview, proxyReady, wholeCopy, writePaths } from './library'

/** `smooth`: segundos en que se reparte el movimiento. `most`: lo máximo que se amplía. */
export const LEVELS = [
  { id: 'low', label: 'Poco recorte', smooth: 0.25, most: 1.08 },
  { id: 'mid', label: 'Recomendado', smooth: 0.6, most: 1.18 },
  { id: 'high', label: 'Más estable', smooth: 1.4, most: 1.35 },
]
const MARGIN = 1 // s que se miden de más a cada lado, para que el recorrido no empiece de golpe
const WIDTH = 192

/* ── Medir ── */
const known = new Map() // archivo → [{ from, to, t, x, y, a }]  Recorridos medidos; `t`: segundo de cada fotograma
const state = new Map() // archivo → de 0 a 1, o Error
const listeners = new Set()
const tell = (id, value) => { if (value === null) state.delete(id); else state.set(id, value); listeners.forEach((f) => f()) }
/** Por dónde va la medición de un archivo: de 0 a 1, un Error o undefined. */
export const useSteadyState = (id) => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => state.get(id))

const rangeOf = (clip) => known.get(clip.media)?.find((r) => r.from <= clip.in + 0.05 && r.to >= clip.out - 0.05)
const wants = (project) => [...project.clips, ...project.overlays].filter((c) => c.stable && !c.hold && project.media[c.media]?.kind === 'video')

async function measure(id, from, to, signal) {
  if (!signal) await proxyReady(id, () => exporting > 0) // primero el proxy: los dos a la vez se estorban
  const light = await wholeCopy(id)
  const source = light ? await preview(id, 'video') : await full(id, 'video')
  if (!source?.video) throw new Error('El vídeo no está en este ordenador.')
  const worker = new Worker(new URL('./motion.worker.js', import.meta.url), { type: 'module' })
  try {
    const { video } = source
    const height = Math.max(64, Math.round((WIDTH * video.displayHeight) / video.displayWidth / 8) * 8)
    const context = new OffscreenCanvas(WIDTH, height).getContext('2d', { alpha: false, willReadFrequently: true })
    const [t, x, y, a] = [[], [], [], []]
    const waiting = [] // fotogramas enviados que aún no han vuelto
    let failed = null
    worker.onerror = (e) => { failed = new Error(e.message || 'No se ha podido medir el movimiento.'); waiting.splice(0).forEach((done) => done()) }
    worker.onmessage = ({ data: step }) => {
      x.push((x.at(-1) ?? 0) + step.x)
      y.push((y.at(-1) ?? 0) + step.y)
      a.push((a.at(-1) ?? 0) + step.angle)
      waiting.shift()?.()
    }
    const sent = []
    for await (const { canvas, timestamp } of new CanvasSink(video, { width: WIDTH, height, fit: 'fill', poolSize: 1 }).canvases(Math.max(0, from), to)) {
      if (signal?.aborted) throw new DOMException('', 'AbortError')
      context.drawImage(canvas, 0, 0)
      const { buffer } = context.getImageData(0, 0, WIDTH, height).data
      t.push(timestamp)
      sent.push(new Promise((done) => waiting.push(done)))
      worker.postMessage({ rgba: buffer, width: WIDTH, height }, [buffer])
      if (sent.length > 3) await sent.shift()
      if (failed) throw failed
      if (t.length % 5 === 0) { tell(id, Math.min(1, (timestamp - from) / (to - from))); await pause(() => exporting > 0); await new Promise((r) => setTimeout(r)) }
    }
    await Promise.all(sent)
    if (failed) throw failed
    if (t.length < 2) throw new Error('No se ha podido leer el vídeo.')
    return { from: from <= 0 ? -1 : from, to, t: Float64Array.from(t), x: Float32Array.from(x), y: Float32Array.from(y), a: Float32Array.from(a) }
  } finally {
    worker.terminate()
    if (!light) source.input.dispose()
  }
}

const EXTRA = 3 // s de más que se miden para no repetir al alargar un poco el clip
let chain = Promise.resolve()
let latest = null
let exporting = 0 // exportaciones que esperan a que se termine de medir
/** Mide lo que falte de los clips estabilizados. Devuelve si hay algo nuevo. Al editar solo cuenta la última versión; al exportar (con `signal`), todas. */
export function loadPaths(project, signal) {
  if (signal) exporting++
  else latest = project
  const old = () => !signal && latest !== project
  const next = chain.then(async () => {
    let fresh = false
    const clips = wants(project)
    if (!signal && clips.some((c) => known.has(c.media) && !rangeOf(c))) await new Promise((r) => setTimeout(r, 500)) // por si se está recortando
    for (const clip of clips) {
      if (old()) return fresh
      const id = clip.media
      if (!known.has(id)) { known.set(id, (await pathsOf(id)) ?? []); fresh = true }
      if (rangeOf(clip)) continue
      tell(id, 0)
      try {
        const range = await measure(id, clip.in - MARGIN - EXTRA, clip.out + MARGIN + EXTRA, signal)
        // Al final del archivo puede haber menos vídeo del que se pide.
        const list = [...known.get(id).filter((r) => r.from < range.from || r.to > range.to), range]
        known.set(id, list)
        await writePaths(id, list).catch((e) => console.warn('No se recordará la estabilización:', e))
        fresh = true
        tell(id, null)
      } catch (e) {
        tell(id, e.name === 'AbortError' ? null : e)
        throw e
      }
    }
    return fresh
  }).finally(() => { if (signal) exporting-- })
  chain = next.catch(() => {})
  return next
}

/* ── Corregir ── */
/** Media ponderada en el tiempo; `radius` en segundos. */
function soften(t, values, radius) {
  const out = new Float32Array(values.length)
  let first = 0
  for (let i = 0; i < t.length; i++) {
    while (t[first] < t[i] - radius * 2.5) first++
    let [sum, total] = [0, 0]
    // En los extremos se usa el mismo tiempo a los dos lados: si no, el recorrido se tuerce al empezar y al acabar.
    const reach = Math.min(radius * 2.5, t[i] - t[0] + 1e-6, t.at(-1) - t[i] + 1e-6)
    for (let j = first; j < t.length && t[j] <= t[i] + reach; j++) {
      if (t[j] < t[i] - reach) continue
      const weight = Math.exp(-((t[j] - t[i]) ** 2) / (2 * radius * radius))
      sum += values[j] * weight
      total += weight
    }
    out[i] = sum / total
  }
  return out
}

const plans = new WeakMap() // recorrido → Map(clip y nivel → corrección)
/** Corrección de un trozo: { x, y, a, zoom }. */
export function planOf(range, from, to, { smooth, most }, ratio) {
  const { t } = range
  const [x, y, a] = [range.x, range.y, range.a].map((v) => soften(t, v, smooth).map((s, i) => s - v[i]))
  // Cuánto hay que ampliar para que no asomen los bordes.
  const need = t.map((_, i) => 2 * Math.max(Math.abs(x[i]), Math.abs(y[i]) * ratio) + Math.abs(a[i]) * Math.max(ratio, 1 / ratio))
  // Si no cabe en lo máximo, se corrige menos en ese momento, entrando y saliendo poco a poco.
  const limit = 1 - 1 / most // al ampliar también crece lo que se mueve
  if (need.some((n) => n > limit)) {
    const REACH = 0.4
    const room = Float32Array.from(need, (n) => Math.min(1, limit / Math.max(n, 1e-6)))
    const least = room.map((_, i) => { let m = 1; for (let j = i; j >= 0 && t[i] - t[j] <= REACH; j--) m = Math.min(m, room[j]); for (let j = i; j < t.length && t[j] - t[i] <= REACH; j++) m = Math.min(m, room[j]); return m })
    const gain = soften(t, least, REACH / 2.5)
    for (let i = 0; i < t.length; i++) { const g = Math.min(gain[i], room[i]); x[i] *= g; y[i] *= g; a[i] *= g; need[i] *= g }
  }
  let zoom = 1
  for (let i = 0; i < t.length; i++) if (t[i] >= from - 0.1 && t[i] <= to + 0.1) zoom = Math.max(zoom, 1 / (1 - need[i]))
  return { t, x, y, a, zoom: zoom + 0.004 }
}

/** El fotograma ya corregido. `frame.at`: su segundo en el original. */
export function steady(frame, clip) {
  const level = clip.stable && frame.at !== undefined && LEVELS.find((l) => l.id === clip.stable)
  const range = level && rangeOf(clip)
  if (!range) return frame
  if (!plans.has(range)) plans.set(range, new Map())
  const cache = plans.get(range)
  const key = `${clip.in}|${clip.out}|${level.id}`
  if (!cache.has(key)) { if (cache.size > 20) cache.clear(); cache.set(key, planOf(range, clip.in, clip.out, level, frame.width / frame.height)) }
  const { t, x, y, a, zoom } = cache.get(key)
  let [low, high] = [0, t.length - 1]
  while (high - low > 1) { const mid = (low + high) >> 1; if (t[mid] <= frame.at + 1e-4) low = mid; else high = mid }
  const f = Math.max(0, Math.min(1, (frame.at - t[low]) / (t[high] - t[low])))
  const at = (v) => v[low] * (1 - f) + v[high] * f
  return {
    ...frame,
    draw(ctx, left, top, w, h) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, w, h)
      ctx.clip()
      ctx.translate(left + w / 2 + at(x) * w * zoom, top + h / 2 + at(y) * w * zoom)
      ctx.rotate(at(a))
      ctx.scale(zoom, zoom)
      frame.draw(ctx, -w / 2, -h / 2, w, h)
      ctx.restore()
    },
  }
}
