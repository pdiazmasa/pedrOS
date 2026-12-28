/** Ritmo de una canción: dónde cae cada golpe, en segundos. */
import { AudioBufferSink } from 'mediabunny'

const RATE = 100 // valores por segundo

/** Cuánto crece la energía en cada centésima de segundo, sobre todo en los graves (bombo y bajo). */
async function onsets(track) {
  const energy = [] // [graves, todo]
  let low = 0
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
    const data = buffer.getChannelData(0)
    const smooth = 1 - Math.exp((-2 * Math.PI * 150) / buffer.sampleRate)
    for (let i = 0; i < data.length; i++) {
      const slot = Math.floor((timestamp + i / buffer.sampleRate) * RATE)
      if (slot < 0) continue
      low += smooth * (data[i] - low)
      const cell = (energy[slot] ??= [0, 0])
      cell[0] += low * low
      cell[1] += data[i] * data[i]
    }
  }
  const level = (k) => energy.map((c) => Math.log1p(1000 * (c?.[k] ?? 0)))
  const [bass, all] = [level(0), level(1)]
  const rise = bass.map((_, i) => (i ? Math.max(0, bass[i] - bass[i - 1]) + 0.5 * Math.max(0, all[i] - all[i - 1]) : 0))
  // Se quita lo que es normal en ese tramo, para que destaquen los golpes.
  return rise.map((v, i) => { let sum = 0; let n = 0; for (let j = Math.max(0, i - 40); j < Math.min(rise.length, i + 40); j += 2) { sum += rise[j]; n++ } return Math.max(0, v - sum / n) })
}

/** Golpes a partir de los picos: primero el tempo y luego el mejor recorrido que lo sigue (Ellis, 2007). */
export function track(peaks) {
  if (peaks.length < RATE * 2) return []
  const top = Math.max(...peaks.slice(0, 60000)) || 1
  const p = peaks.map((v) => v / top)
  let period = 50
  let most = 0
  for (let lag = Math.round((60 / 190) * RATE); lag <= Math.round((60 / 60) * RATE); lag++) {
    let sum = 0
    for (let i = lag; i < p.length; i++) sum += p[i] * (p[i - lag] + p[i - lag + 1] * 0.5 + p[i - lag - 1] * 0.5 || 0)
    // Entre un tempo y su doble, se prefiere el más natural (unos 120 golpes por minuto).
    const score = sum * Math.exp(-0.5 * (Math.log2(lag / 50) / 0.9) ** 2)
    if (score > most) { most = score; period = lag }
  }
  if (!most) return []
  const best = new Float32Array(p.length)
  const from = new Int32Array(p.length).fill(-1)
  for (let i = 0; i < p.length; i++) {
    let gain = 0
    for (let j = Math.max(0, i - 2 * period); j <= i - Math.round(period / 2); j++) {
      const score = best[j] - 6 * Math.log((i - j) / period) ** 2 * 0.2
      if (score > gain) { gain = score; from[i] = j }
    }
    best[i] = p[i] + gain
  }
  let i = best.length - 1
  for (let j = Math.max(0, best.length - 2 * period); j < best.length; j++) if (best[j] > best[i]) i = j
  const beats = []
  while (i >= 0) { beats.push(i / RATE); i = from[i] }
  return beats.reverse()
}

export async function findBeats(media) {
  if (!media?.audio) throw new Error('No tiene sonido.')
  const beats = track(await onsets(media.audio))
  if (beats.length < 4) throw new Error('No encuentro un ritmo claro.')
  return beats.map((t) => Math.round(t * 1000) / 1000)
}
