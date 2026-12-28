/** Lee y programa el sonido: volumen, fundidos, velocidad (con o sin cambio de tono) y reducción de ruido. */
import { AudioBufferSink } from 'mediabunny'
import { valueAt } from './keys'
import { lengthOf, mirror, offsetOf, sourceFrom, speedAt } from './speed'

const DUCK = 0.25 // volumen de la música mientras se habla
const AHEAD = 2 // s que se programan por delante al reproducir
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/* ── Lectura: trozos seguidos de { data: [canal…], rate, at (segundo del original) } ── */
async function* read(track, from, to) {
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, to)) {
    yield { data: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), rate: buffer.sampleRate, at: timestamp }
  }
}

let denoiser = null
const loadDenoiser = () => (denoiser ??= import('@shiguredo/rnnoise-wasm').then(({ Rnnoise }) => Rnnoise.load()))
/** Quita el ruido de fondo y deja la voz. */
async function* denoise(chunks) {
  const engine = await loadDenoiser()
  const size = engine.frameSize
  let states = null
  let rest = null
  let base = null // { at, rate }
  let done = 0
  const process = (data, length) => data.map((channel, c) => {
    const out = new Float32Array(length)
    const frame = new Float32Array(size)
    for (let i = 0; i < length; i += size) {
      for (let n = 0; n < size; n++) frame[n] = (channel[i + n] ?? 0) * 32768
      states[c].processFrame(frame)
      out.set(frame.subarray(0, Math.min(size, length - i)).map((v) => v / 32768), i)
    }
    return out
  })
  try {
    for await (const { data, rate, at } of chunks) {
      states ??= data.map(() => engine.createDenoiseState())
      base ??= { at, rate }
      const all = rest ? data.map((d, c) => { const j = new Float32Array(rest[c].length + d.length); j.set(rest[c]); j.set(d, rest[c].length); return j }) : data
      const length = Math.floor(all[0].length / size) * size
      rest = all.map((d) => d.slice(length))
      if (!length) continue
      yield { data: process(all, length), rate, at: base.at + done / rate }
      done += length
    }
    if (rest?.[0].length) yield { data: process(rest, rest[0].length), rate: base.rate, at: base.at + done / base.rate }
  } finally {
    states?.forEach((s) => s.destroy())
  }
}

/** Del final al principio, segundo a segundo. `from` y `to`, en segundos del reflejo (ver `mirror`). */
async function* backwards(track, total, from, to) {
  for (let at = from; at < to - 0.001; at++) {
    const end = total - at
    const start = Math.max(0, total - Math.min(to, at + 1))
    let out = null
    let rate = 0
    for await (const chunk of read(track, start, end)) {
      if (!out) { rate = chunk.rate; out = chunk.data.map(() => new Float32Array(Math.max(1, Math.round((end - start) * rate)))) }
      const shift = Math.round((chunk.at - start) * rate)
      chunk.data.forEach((data, c) => { for (let i = Math.max(0, -shift); i < data.length && i + shift < out[c].length; i++) out[c][i + shift] = data[i] })
    }
    if (out) { out.forEach((data) => data.reverse()); yield { data: out, rate, at } }
  }
}

const source = (track, sound, from) => {
  if (sound.total) return backwards(track, sound.total, Math.max(sound.in, from), sound.out)
  // Un poco antes, para que la reducción de ruido llegue ya ajustada.
  const chunks = read(track, Math.max(0, from - (sound.denoise ? 0.4 : 0)), sound.out)
  return sound.denoise ? denoise(chunks) : chunks
}

/* ── Cambiar la velocidad sin cambiar el tono (WSOLA): se solapan trozos que encajan entre sí ── */
const [FRAME, HOP, SEARCH] = [2048, 1024, 480]
const fade = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME))

/** Trozos ya en tiempo del montaje: { data, rate, offset (s desde que empieza el sonido) }. */
async function* stretch(chunks, sound, first) {
  const total = lengthOf(sound)
  let input = null // canales
  let base = 0 // muestra que ocupa input[0]
  let filled = 0
  let rate = 0
  let ended = false
  const iterator = chunks[Symbol.asyncIterator]()
  /** Lee hasta tener la muestra `until`. */
  async function need(until) {
    while (!ended && (!input || base + filled < until)) {
      const { value, done } = await iterator.next()
      if (done) { ended = true; break }
      if (!input) { rate = value.rate; base = Math.round(value.at * rate); input = value.data.map(() => new Float32Array(1 << 17)) }
      const start = Math.max(0, Math.round(value.at * value.rate) - base)
      const length = value.data[0].length
      if (start + length > input[0].length) input = input.map((c) => { const more = new Float32Array(Math.max(c.length * 2, start + length)); more.set(c.subarray(0, filled)); return more })
      input.forEach((c, i) => c.set(value.data[i] ?? value.data[0], start))
      filled = Math.max(filled, start + length)
    }
  }
  try {
    await need(0)
    if (!input) return
    const sample = (c, i) => input[c][i - base] ?? 0
    let previous = null // posición natural del trozo siguiente
    let tail = input.map(() => new Float32Array(HOP))
    for (let k = 0; first + (k * HOP) / rate < total; k++) {
      const offset = first + (k * HOP) / rate
      const ideal = Math.round(sourceFrom(sound, offset) * rate)
      await need(ideal + FRAME + SEARCH)
      let best = ideal
      if (previous !== null) {
        let most = -Infinity
        for (let d = -SEARCH; d <= SEARCH; d += 8) {
          let match = 0
          let power = 1e-6
          for (let i = 0; i < HOP; i += 8) { const v = sample(0, ideal + d + i); match += v * sample(0, previous + i); power += v * v }
          const score = match / Math.sqrt(power)
          if (score > most) { most = score; best = ideal + d }
        }
      }
      previous = best + HOP
      const out = input.map((_, c) => {
        const data = new Float32Array(HOP)
        const next = new Float32Array(HOP)
        for (let i = 0; i < HOP; i++) {
          // El primer trozo no tiene con qué solaparse.
          data[i] = tail[c][i] + sample(c, best + i) * (k ? fade[i] : 1)
          next[i] = sample(c, best + HOP + i) * fade[HOP + i]
        }
        tail[c] = next
        return data
      })
      yield { data: out, rate, offset }
      // Lo ya usado se suelta.
      const old = Math.min(previous, ideal) - SEARCH * 2 - FRAME - base
      if (old > 1 << 16 && old < filled) {
        for (const c of input) c.copyWithin(0, old, filled)
        base += old
        filled -= old
      }
    }
  } finally {
    await iterator.return?.()
  }
}
/** Junta trozos pequeños en otros de un cuarto de segundo, para no crear miles de nodos. */
async function* gather(chunks) {
  let list = []
  const join = () => ({ ...list[0], data: list[0].data.map((_, c) => { const all = new Float32Array(list.reduce((n, l) => n + l.data[0].length, 0)); let at = 0; for (const l of list) { all.set(l.data[c], at); at += l.data[c].length } return all }) })
  for await (const chunk of chunks) {
    list.push(chunk)
    if (list.length === 12) { yield join(); list = [] }
  }
  if (list.length) yield join()
}

/** Volumen a lo largo del tiempo. */
function shape(gain, sound, origin, first, end) {
  const when = (t) => Math.max(0, origin + t)
  const level = (t) => {
    const volume = sound.keys?.volume ? valueAt(sound, 'volume', sourceFrom(sound, t - sound.at)) : sound.volume
    return volume * (sound.gain ?? 1) * Math.min(1, sound.fadeIn ? Math.max(0, (t - sound.at) / sound.fadeIn) : 1, sound.fadeOut ? Math.max(0, (end - t) / sound.fadeOut) : 1)
  }
  const points = [sound.at + (sound.fadeIn ?? 0), end - (sound.fadeOut ?? 0), end]
  if (sound.keys?.volume) for (const [t] of sound.keys.volume) { const at = sound.at + offsetOf(sound, t); points.push(at); for (let i = 1; i < 10; i++) points.push(at + i * 0.1, at - i * 0.1) }
  gain.gain.setValueAtTime(level(first), when(first))
  for (const t of points.filter((p) => p > first && p <= end).sort((a, b) => a - b)) gain.gain.linearRampToValueAtTime(level(t), when(t))
}

/* ── Efectos de voz ── */
export const VOICES = [
  { id: 'deep', label: 'Grave', tone: 0.8 }, { id: 'high', label: 'Aguda', tone: 1.25 }, { id: 'chipmunk', label: 'Ardilla', tone: 1.7 }, { id: 'monster', label: 'Monstruo', tone: 0.6 },
  { id: 'robot', label: 'Robot' }, { id: 'phone', label: 'Teléfono' }, { id: 'echo', label: 'Eco' }, { id: 'hall', label: 'Sala grande' },
]
/** Pone el efecto entre `input` y `output`. */
function dress(context, input, output, voice, live) {
  const link = (...nodes) => nodes.reduce((a, b) => { a.connect(b); return b })
  const filter = (type, frequency) => new BiquadFilterNode(context, { type, frequency })
  if (voice === 'phone') link(input, filter('highpass', 450), filter('highpass', 450), filter('lowpass', 3000), filter('lowpass', 3000), new GainNode(context, { gain: 1.5 }), output)
  else if (voice === 'robot') {
    // La voz se multiplica por un tono grave.
    const ring = new GainNode(context, { gain: 0 })
    const tone = new OscillatorNode(context, { type: 'square', frequency: 55 })
    tone.connect(ring.gain)
    tone.start()
    live?.nodes.add(tone)
    link(input, ring, filter('lowpass', 5000), output)
  } else if (voice === 'echo') {
    const delay = new DelayNode(context, { delayTime: 0.28 })
    const back = new GainNode(context, { gain: 0.42 })
    input.connect(output)
    link(input, delay, back, delay)
    link(delay, new GainNode(context, { gain: 0.6 }), output)
  } else if (voice === 'hall') {
    const { sampleRate: rate } = context
    const room = context.createBuffer(2, Math.round(rate * 2.2), rate)
    for (let c = 0; c < 2; c++) { const data = room.getChannelData(c); for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3 }
    link(input, new GainNode(context, { gain: 0.75 }), output)
    link(input, new ConvolverNode(context, { buffer: room }), new GainNode(context, { gain: 0.5 }), output)
  } else input.connect(output)
}

/** Programa un sonido en `context`. `origin`: instante del contexto que equivale al segundo 0 del montaje. */
export async function scheduleSound(context, output, media, sound, origin, from = 0, live = null) {
  if (sound.reverse) sound = { ...mirror(sound), total: sound.in + sound.out }
  const end = sound.at + lengthOf(sound)
  if (!media?.audio || end <= from) return
  if (sound.voice) { const input = context.createGain(); dress(context, input, output, sound.voice, live); output = input }
  const tone = VOICES.find((v) => v.id === sound.voice)?.tone ?? 1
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
  shape(gain, sound, origin, first, end)

  /** Suena `data` en el segundo `at` del montaje, a `rate` veces su velocidad. */
  function play({ data, rate }, at, skip, length, speed) {
    let start = origin + at
    let offset = skip
    const late = context.currentTime - start
    if (live && late > 0) { offset += late * speed; start = context.currentTime }
    if (offset - skip >= length) return
    const buffer = context.createBuffer(data.length, data[0].length, rate)
    data.forEach((d, c) => buffer.copyToChannel(d, c))
    const node = context.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = speed
    node.connect(gain)
    node.start(Math.max(0, start), offset, length - (offset - skip))
    if (live) { live.nodes.add(node); node.onended = () => live.nodes.delete(node) }
  }
  const pace = async (at) => { while (live && !live.stopped && origin + at > context.currentTime + AHEAD) await wait(100) }

  const start = sourceFrom(sound, first - sound.at)
  const steady = tone === 1 && !sound.curve && (sound.speed ?? 1) === 1
  if (steady || (sound.pitch && tone === 1)) {
    for await (const chunk of source(media.audio, sound, start)) {
      if (live?.stopped) return
      const skip = Math.max(0, start - chunk.at)
      const length = Math.min(chunk.data[0].length / chunk.rate, sound.out - chunk.at) - skip
      if (length <= 0) continue
      const at = sound.at + offsetOf(sound, chunk.at + skip)
      play(chunk, at, skip, length, speedAt(sound, chunk.at + skip + length / 2))
      await pace(at)
    }
    return
  }
  // Para cambiar el tono se alarga `tone` veces y luego suena ese tanto más deprisa.
  const long = tone === 1 ? sound : { ...sound, curve: sound.curve?.map(([s, v]) => [s, v / tone]), speed: sound.curve ? undefined : (sound.speed ?? 1) / tone }
  for await (const chunk of gather(stretch(source(media.audio, sound, Math.max(0, start - 0.05)), long, (first - sound.at) * tone))) {
    if (live?.stopped) return
    const at = chunk.offset / tone
    const length = Math.min(chunk.data[0].length / chunk.rate, (end - sound.at - at) * tone)
    if (length > 0) play(chunk, sound.at + at, 0, length, tone)
    await pace(sound.at + at)
  }
}

/* ── Normalizar: lo fuerte que se oye, según la norma de la televisión (BS.1770), sin contar los silencios ── */
const TARGET = -16 // LUFS, lo habitual en redes
/** Cuánto hay que subir o bajar el trozo entre `from` y `to` para que se oiga a un volumen normal. */
export async function normalizeGain(media, from, to) {
  if (!media?.audio) throw new Error('No tiene sonido.')
  const blocks = []
  let peak = 0
  let filters = null
  let sum = 0
  let count = 0
  for await (const { data, rate } of read(media.audio, from, to)) {
    filters ??= data.map(() => [[1.53512486, -2.69169619, 1.19839281, -1.69065929, 0.73248077], [1, -2, 1, -1.99004745, 0.99007225]].map((k) => ({ k, z: [0, 0] })))
    const size = Math.round(rate * 0.4)
    for (let i = 0; i < data[0].length; i++) {
      for (let c = 0; c < data.length; c++) {
        let v = data[c][i]
        peak = Math.max(peak, Math.abs(v))
        for (const { k, z } of filters[c]) { const y = k[0] * v + z[0]; z[0] = k[1] * v - k[3] * y + z[1]; z[1] = k[2] * v - k[4] * y; v = y }
        sum += v * v
      }
      if (++count === size) { blocks.push(sum / size); sum = 0; count = 0 }
    }
  }
  if (count > 1000) blocks.push(sum / count)
  const loud = (list) => -0.691 + 10 * Math.log10(list.reduce((a, b) => a + b, 0) / list.length + 1e-12)
  const heard = blocks.filter((b) => -0.691 + 10 * Math.log10(b + 1e-12) > -70)
  if (!heard.length) throw new Error('Está en silencio.')
  const limit = loud(heard) - 10
  const gain = 10 ** ((TARGET - loud(heard.filter((b) => -0.691 + 10 * Math.log10(b + 1e-12) > limit))) / 20)
  // Sin pasarse: el punto más alto no puede distorsionar.
  return Math.round(Math.min(gain, 0.97 / Math.max(peak, 1e-4), 20) * 1000) / 1000
}
