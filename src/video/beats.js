/** Ritmo de una canción: dónde cae cada golpe, en segundos, y dónde gana y pierde fuerza. */
import { AudioBufferSink } from 'mediabunny'
import { fft } from './hear'

const RATE = 100 // valores por segundo
const SIZE = 1024
const BANDS = 40

/** Escucha una canción a trozos y anota, cada centésima de segundo, cuánto sonido nuevo entra (en todas las bandas) y lo fuerte que suena. */
export class Listener {
  constructor(rate) {
    this.skip = Math.max(1, Math.round(rate / 22050)) // con la mitad de muestras sobra
    this.rate = rate / this.skip
    this.window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
    const edge = (k) => Math.round(((30 * 300 ** (k / BANDS)) * SIZE) / this.rate) // de 30 a 9.000 Hz, como oye el oído
    this.edges = Array.from({ length: BANDS + 1 }, (_, k) => Math.max(k + 1, edge(k)))
    this.past = [new Float64Array(BANDS), new Float64Array(BANDS)]
    this.held = new Float32Array(SIZE * 64)
    this.count = SIZE / 2 // la primera ventana se centra en el segundo 0
    this.first = 0 // muestra que hay al principio de `held`
    this.sum = 0
    this.n = 0
    this.rises = []
    this.levels = []
    this.lows = [] // lo que suena por debajo de 300 Hz: bombo y bajo
    this.bass = Math.round((300 * SIZE) / this.rate)
  }

  push(samples) {
    for (let i = 0; i < samples.length; i++) {
      this.sum += samples[i]
      if (++this.n < this.skip) continue
      if (this.count === this.held.length) this.drain()
      this.held[this.count++] = this.sum / this.skip
      this.sum = 0
      this.n = 0
    }
  }

  drain() {
    const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)]
    let from = 0
    for (;;) {
      from = Math.round((this.rises.length * this.rate) / RATE) - this.first
      if (from + SIZE > this.count) break
      let power = 0
      for (let i = 0; i < SIZE; i++) { const v = this.held[from + i]; power += v * v; re[i] = v * this.window[i]; im[i] = 0 }
      fft(re, im)
      let low = 0
      for (let b = 1; b <= this.bass; b++) low += re[b] * re[b] + im[b] * im[b]
      this.lows.push(Math.sqrt(low))
      let rise = 0
      const now = new Float64Array(BANDS)
      const old = this.past[this.rises.length % 2] // hace dos centésimas
      for (let k = 0; k < BANDS; k++) {
        let sum = 0
        for (let b = this.edges[k]; b < this.edges[k + 1]; b++) sum += re[b] * re[b] + im[b] * im[b]
        now[k] = Math.log1p(10 * sum)
        rise += Math.max(0, now[k] - old[k])
      }
      this.past[this.rises.length % 2] = now
      this.rises.push(rise)
      this.levels.push(power / SIZE)
    }
    from = Math.max(0, Math.min(from, this.count))
    this.held.copyWithin(0, from, this.count)
    this.count -= from
    this.first += from
  }

  end() { this.drain(); return { rises: this.rises, levels: this.levels, lows: this.lows } }
}

/** Quita lo que es normal en ese tramo, para que destaquen los golpes, y lo deja con altura media 1. */
function standing(rises) {
  const total = new Float64Array(rises.length + 1)
  rises.forEach((v, i) => { total[i + 1] = total[i] + v })
  const out = rises.map((v, i) => { const [a, b] = [Math.max(0, i - 40), Math.min(rises.length, i + 41)]; return Math.max(0, v - (total[b] - total[a]) / (b - a)) })
  const size = Math.sqrt(out.reduce((s, v) => s + v * v, 0) / out.length) || 1
  return Float64Array.from(out, (v) => Math.min(6, v / size))
}

/** Cada cuántas centésimas hay un golpe. Entre un tempo y su doble, se prefiere el más natural (unos 120 por minuto). */
function periodOf(p) {
  const alike = (lag) => { let sum = 0; for (let i = lag; i < p.length; i++) sum += p[i] * p[i - lag]; return sum / Math.max(1, p.length - lag) }
  const known = Array.from({ length: 4 * RATE + 8 }, (_, lag) => (lag < 20 ? 0 : alike(lag)))
  const near = (lag) => Math.max(known[Math.floor(lag)], known[Math.ceil(lag)], known[Math.round(lag) + 1] ?? 0, known[Math.round(lag) - 1] ?? 0)
  let [most, period] = [0, 50]
  for (let lag = 30; lag <= 100; lag++) {
    const score = (near(lag) + 0.5 * near(lag * 2) + 0.5 * near(lag * 4)) * Math.exp(-0.5 * (Math.log2(lag / 50) / 0.9) ** 2)
    if (score > most) { most = score; period = lag }
  }
  return most ? period : 0
}

/** El mejor recorrido por los picos sin apartarse del tempo (Ellis, 2007). Sirve también para música que acelera o frena. */
function walk(p, period) {
  const best = new Float64Array(p.length)
  const from = new Int32Array(p.length).fill(-1)
  const cost = Array.from({ length: 2 * period + 1 }, (_, gap) => 150 * Math.log(gap / period) ** 2)
  for (let i = 0; i < p.length; i++) {
    let gain = 0
    for (let gap = Math.round(period / 2); gap <= Math.min(i, 2 * period); gap++) {
      const score = best[i - gap] - cost[gap]
      if (score > gain) { gain = score; from[i] = i - gap }
    }
    best[i] = p[i] + gain
  }
  let i = best.length - 1
  for (let j = Math.max(0, best.length - 2 * period); j < best.length; j++) if (best[j] > best[i]) i = j
  const beats = []
  while (i >= 0) { beats.push(i); i = from[i] }
  return beats.reverse()
}

/** Casi toda la música grabada va a un tempo exacto: la rejilla que mejor encaja en la canción entera, { period, start }. */
function gridOf(p, period) {
  const soft = p.map((v, i) => v + 0.6 * ((p[i - 1] ?? 0) + (p[i + 1] ?? 0)))
  const step = Math.min(0.02, 40 / p.length) // que al final de la canción no se note
  let best = { score: -1 }
  for (let one = period * 0.96; one <= period * 1.04; one += step) {
    const bins = new Float64Array(Math.ceil(one))
    for (let i = 0; i < soft.length; i++) bins[Math.floor(i - Math.floor(i / one) * one)] += soft[i]
    for (let k = 0; k < bins.length; k++) if (bins[k] > best.score) best = { score: bins[k], period: one, start: k + 0.5 }
  }
  return best
}

/** Golpes, en segundos, a partir de lo que ha anotado `Listener`. */
export function track(rises) {
  if (rises.length < RATE * 2) return []
  const p = standing(rises)
  const period = periodOf(p)
  if (!period) return []
  const free = walk(p, period)
  const { period: one, start } = gridOf(p, period)
  const off = (i) => Math.abs(((i - start + one / 2) % one + one) % one - one / 2)
  if (free.filter((i) => off(i) <= 6).length < free.length * 0.75) return free.map((i) => i / RATE)
  const out = []
  for (let i = start + Math.ceil((free[0] - start) / one - 0.2) * one; i <= free.at(-1) + one / 4; i += one) if (i >= 0) out.push(i / RATE)
  return out
}

/** En qué golpe empieza el compás (0-3): el que entra con más fuerza. */
function barOf(beats, rises) {
  const force = [0, 1, 2, 3].map((k) => {
    let [sum, n] = [0, 0]
    for (let i = k; i < beats.length; i += 4, n++) { const at = Math.round(beats[i] * RATE); let top = 0; for (let j = Math.max(0, at - 3); j <= at + 3; j++) top = Math.max(top, rises[j] ?? 0); sum += top }
    return sum / Math.max(1, n)
  })
  return force.indexOf(Math.max(...force))
}
/**
 * Golpes fuertes: donde el bombo y el bajo entran de repente después de un hueco. Son los que se notan en el cuerpo, estén o no en el pulso.
 * [{ at, force }], la fuerza de 0 a 1.
 */
export function hitsOf(rises, lows, beats) {
  const sorted = [...lows].sort((a, b) => a - b)
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 1
  const mean = (a, b) => { let sum = 0; for (let i = Math.max(0, a); i < Math.min(lows.length, b); i++) sum += lows[i]; return sum / Math.max(1, b - a) }
  const beat = beats.length > 1 ? (beats.at(-1) - beats[0]) / (beats.length - 1) : 0
  const found = []
  for (let i = 3; i < rises.length - 12; i++) {
    let top = true
    for (let j = Math.max(0, i - 8); j <= i + 8 && top; j++) top = !(rises[j] > rises[i])
    if (!top) continue
    const [before, after] = [mean(i - 10, i - 2), mean(i + 1, i + 11)]
    const jump = Math.log2((after + loud * 0.02) / (before + loud * 0.02))
    if (after < loud * 0.3 || jump < 1.6) continue
    // Al sitio exacto: la semicorchea más cercana.
    let at = i / RATE
    if (beat) { const from = beats.reduce((best, b) => (Math.abs(b - at) < Math.abs(best - at) ? b : best)); const near = from + (Math.round((at - from) / (beat / 4)) * beat) / 4; if (Math.abs(near - at) < 0.045) at = near }
    found.push({ at: Math.round(at * 1000) / 1000, force: Math.min(1, (jump / 5) * 0.5 + (after / loud) * 0.5) })
  }
  return found.filter((h, i) => !found.some((o, j) => j !== i && Math.abs(o.at - h.at) < 0.2 && (o.force > h.force || (o.force === h.force && j < i))))
}
/** Dónde sube o baja de golpe la canción: lo que suena en los 6 segundos de después contra los 6 de antes. */
function turnsOf(levels, beats, bar) {
  const mean = (a, b) => { const part = levels.slice(Math.max(0, a), b); return part.reduce((x, y) => x + y, 0) / Math.max(1, part.length) }
  const change = levels.map((_, s) => (s < 3 || s > levels.length - 4 ? 0 : Math.log2((mean(s, s + 6) + 0.03) / (mean(s - 6, s) + 0.03))))
  const strong = beats.filter((_, i) => i % 4 === bar)
  const out = []
  change.forEach((v, s) => {
    if (Math.abs(v) < 0.45 || change.slice(Math.max(0, s - 6), s + 7).some((w) => Math.abs(w) > Math.abs(v)) || out.at(-1)?.s > s - 6) return
    out.push({ s, up: v > 0, at: strong.reduce((best, b) => (Math.abs(b - s) < Math.abs(best - s) ? b : best), Infinity) })
  })
  return out.filter((t) => Number.isFinite(t.at)).map(({ up, at }) => ({ up, at }))
}

const known = new WeakMap()
/** { beats, bar, steady, turns, hits, end }: los golpes, cuál es el primero de cada compás, si el tempo es fijo, dónde sube y baja, y cuándo deja de sonar. */
export async function hearMusic(media) {
  if (!media?.audio) throw new Error('No tiene sonido.')
  if (!known.has(media.audio)) known.set(media.audio, (async () => {
    let listener = null
    for await (const { buffer } of new AudioBufferSink(media.audio).buffers()) { listener ??= new Listener(buffer.sampleRate); listener.push(buffer.getChannelData(0)) }
    const { rises, levels, lows } = listener?.end() ?? { rises: [], levels: [], lows: [] }
    const seconds = Array.from({ length: Math.ceil(levels.length / RATE) }, (_, s) => { const part = levels.slice(s * RATE, (s + 1) * RATE); return Math.sqrt(part.reduce((a, b) => a + b, 0) / part.length) })
    const top = Math.max(...seconds) || 1
    const beats = track(rises).map((t) => Math.round(t * 1000) / 1000)
    const bar = barOf(beats, rises)
    const gaps = beats.slice(1).map((t, i) => t - beats[i])
    const usual = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length)
    const loud = seconds.map((v) => v / top)
    return { beats, bar, bpm: usual && 60 / usual, steady: gaps.length > 8 && gaps.every((g) => Math.abs(g - usual) < 0.01), turns: turnsOf(loud, beats, bar), hits: hitsOf(rises, lows, beats), end: loud.findLastIndex((v) => v > 0.2) + 1 }
  })())
  try { return await known.get(media.audio) } catch (e) { known.delete(media.audio); throw e }
}
export async function findBeats(media) {
  const { beats } = await hearMusic(media)
  if (beats.length < 4) throw new Error('No encuentro un ritmo claro.')
  return beats
}
/** Un golpe de cada `every`, contando desde el primero de un compás; con 0.5, también los medios. `every` puede ser una función del segundo. */
export function marksOf({ beats, bar }, every) {
  const out = []
  for (let i = 0; i < beats.length;) {
    const n = typeof every === 'function' ? every(beats[i]) : every
    if (n >= 1 && (i - bar) % Math.min(4, Math.round(n)) !== 0) { i++; continue }
    out.push(beats[i])
    if (n < 1 && i + 1 < beats.length) out.push(Math.round((beats[i] + beats[i + 1]) * 500) / 1000)
    i += Math.max(1, Math.round(n))
  }
  return out
}
