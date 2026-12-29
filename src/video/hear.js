/** Comparar sonidos: solo cálculo, para que pueda ir fuera de la ventana (match.worker.js). */
export const RATE = 8000
const HOP = 160 // 50 valores por segundo
const SIZE = 512
const EDGES = [120, 250, 450, 750, 1200, 1900, 3000] // Hz
const BANDS = EDGES.length - 1
const SURE = 8.5 // a partir de aquí la coincidencia no es casualidad
const CLEAR = 7 // o de aquí, si además destaca mucho sobre los demás audios

/** Transformada de Fourier en el sitio; `n`, potencia de 2. */
const plans = new Map()
function plan(n) {
  if (!plans.has(n)) {
    const cos = new Float64Array(n / 2)
    const sin = new Float64Array(n / 2)
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n) }
    plans.set(n, { cos, sin })
  }
  return plans.get(n)
}
export function fft(re, im, back = false) {
  const n = re.length
  const { cos, sin } = plan(n)
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = n / size
    const half = size >> 1
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * step]
        const s = back ? sin[k * step] : -sin[k * step]
        const [a, b] = [start + k, start + k + half]
        const x = re[b] * c - im[b] * s
        const y = re[b] * s + im[b] * c
        re[b] = re[a] - x; im[b] = im[a] - y
        re[a] += x; im[a] += y
      }
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}

/** Subidas de energía por banda: una lista de 50 valores por segundo para cada una. */
export function print(samples) {
  const frames = Math.max(1, Math.floor((samples.length - SIZE) / HOP))
  const bands = Array.from({ length: BANDS }, () => new Float32Array(frames))
  const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
  const re = new Float64Array(SIZE)
  const im = new Float64Array(SIZE)
  const bins = EDGES.map((f) => Math.round((f * SIZE) / RATE))
  const last = new Float64Array(BANDS)
  for (let f = 0; f < frames; f++) {
    // Dos trozos a la vez, uno en cada parte, costaría lo mismo, pero así se entiende.
    for (let i = 0; i < SIZE; i++) { re[i] = samples[f * HOP + i] * window[i]; im[i] = 0 }
    fft(re, im)
    for (let b = 0; b < BANDS; b++) {
      let sum = 0
      for (let k = bins[b]; k < bins[b + 1]; k++) sum += re[k] * re[k] + im[k] * im[k]
      const level = Math.log(1e-4 + sum)
      bands[b][f] = f ? level - last[b] : 0
      last[b] = level
    }
  }
  // Cada banda pesa lo mismo.
  for (const band of bands) {
    let power = 0
    for (const v of band) power += v * v
    const scale = 1 / (Math.sqrt(power / frames) + 1e-6)
    for (let i = 0; i < frames; i++) band[i] = Math.max(-3, Math.min(3, band[i] * scale))
  }
  return bands
}

function spectrum(sound, n) {
  if (!sound.spectra.has(n)) {
    if (sound.spectra.size > 1) sound.spectra.clear()
    sound.spectra.set(n, sound.bands.map((band) => { const re = new Float64Array(n); re.set(band); const im = new Float64Array(n); fft(re, im); return [Float32Array.from(re), Float32Array.from(im)] }))
  }
  return sound.spectra.get(n)
}

export const soundFrom = (samples) => ({ samples, bands: print(samples), duration: samples.length / RATE, spectra: new Map() })

/**
 * Mejor encaje de dos sonidos: { offset, score }. `offset`: segundo de `b` que suena cuando empieza `a`.
 * `room`: valores del más largo con que se va a comparar; con el mismo tamaño para todos, cada sonido se transforma una sola vez.
 */
export function align(a, b, { room = 0, fine = true } = {}) {
  const [la, lb] = [a.bands[0].length, b.bands[0].length]
  const n = 2 ** Math.ceil(Math.log2(la + Math.max(lb, room)))
  const [x, y] = [spectrum(a, n), spectrum(b, n)]
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let band = 0; band < BANDS; band++) {
    const [ar, ai] = x[band]
    const [br, bi] = y[band]
    for (let i = 0; i < n; i++) { re[i] += br[i] * ar[i] + bi[i] * ai[i]; im[i] += bi[i] * ar[i] - br[i] * ai[i] }
  }
  fft(re, im, true)
  // Se mide contra lo normal para lo que se solapan: con poco solape, un valor alto puede ser casualidad.
  let best = { score: -Infinity, lag: 0 }
  const least = Math.min(la, lb, 100) // 2 s
  for (let lag = -(la - 1); lag < lb; lag++) {
    const overlap = Math.min(la, lb - lag) - Math.max(0, -lag)
    if (overlap < least) continue
    const score = re[(lag + n) % n] / Math.sqrt(overlap * BANDS)
    if (score > best.score) best = { score, lag }
  }
  const offset = (best.lag * HOP) / RATE
  return { offset: fine ? refine(a.samples, b.samples, offset) : offset, score: best.score }
}

/** Afina el encaje comparando la forma de la voz de milisegundo en milisegundo, donde más se oye. */
function refine(a, b, offset) {
  const step = 8 // 1 ms
  const span = RATE * 6
  const from = Math.max(0, Math.round(-offset * RATE))
  const to = Math.min(a.length, b.length - Math.round(offset * RATE))
  if (to - from < RATE) return offset
  // El trozo con más sonido.
  let start = from
  let loud = -1
  for (let s = from; s < Math.max(from + 1, to - span); s += RATE) { let sum = 0; for (let i = s; i < Math.min(to, s + span); i += 16) sum += Math.abs(a[i]); if (sum > loud) { loud = sum; start = s } }
  const length = Math.floor(Math.min(span, to - start) / step)
  const envelope = (data, at) => {
    const out = new Float32Array(length + 200)
    for (let i = 0; i < out.length; i++) { let sum = 0; for (let k = 0; k < step * 4; k++) sum += Math.abs(data[at + (i - 100) * step + k] ?? 0); out[i] = Math.log(1e-4 + sum) }
    for (let i = out.length - 1; i > 0; i--) out[i] -= out[i - 1]
    return out
  }
  const x = envelope(a, start)
  const y = envelope(b, start + Math.round(offset * RATE))
  let best = 0
  let most = -Infinity
  for (let lag = -40; lag <= 40; lag++) {
    let sum = 0
    for (let i = 100; i < 100 + length; i++) sum += x[i] * y[i + lag]
    if (sum > most) { most = sum; best = lag }
  }
  return offset + best / 1000
}


const r = (n, k) => Math.round(n * k) / k
/** Los audios (`mics`: [[id, sonido]]) que suenan en un vídeo: [{ audio, offset, score, from, to }]. */
export function pick(sound, mics) {
  const room = Math.max(0, ...mics.map(([, m]) => m.bands[0].length))
  const options = []
  for (const [audio, mic] of mics) {
    const { offset, score } = align(sound, mic, { room, fine: false })
    const cover = Math.min(sound.duration, mic.duration - offset) - Math.max(0, -offset)
    if (cover > 0.5) options.push({ audio, mic, offset, score })
  }
  options.sort((p, q) => q.score - p.score)
  // El mejor y, si no llega a cubrirlo entero, otros que encajen en lo que queda.
  const second = options[1]?.score ?? 0
  const kept = []
  for (const o of options) {
    if (!(o.score >= SURE || (o === options[0] && o.score >= CLEAR && o.score > second * 1.35))) continue
    const offset = r(refine(sound.samples, o.mic.samples, o.offset), 1000)
    const [from, to] = [Math.max(0, -offset), Math.min(sound.duration, o.mic.duration - offset)]
    if (kept.every((k) => from >= k.to - 0.5 || to <= k.from + 0.5)) kept.push({ audio: o.audio, offset, score: r(o.score, 10), from, to })
  }
  return kept
}
