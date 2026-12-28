/** Efectos de sonido hechos aquí mismo, sin descargar nada y libres de derechos. Cada uno es una receta con el sintetizador del navegador. */
const RATE = 48000

/* Piezas */
const tone = (c, type, from, to, at, length, level, out) => {
  const o = new OscillatorNode(c, { type, frequency: from })
  const g = new GainNode(c, { gain: 0 })
  o.frequency.setValueAtTime(from, at)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(level, at + Math.min(0.012, length / 4))
  g.gain.exponentialRampToValueAtTime(0.0001, at + length)
  o.connect(g).connect(out)
  o.start(at)
  o.stop(at + length + 0.02)
}
let noiseBuffer = null
function noise(c, at, length, out, { type = 'bandpass', from = 1000, to = from, q = 1, level = 0.5, attack = 0.01, shape = 'exponential' }) {
  noiseBuffer ??= (() => { const b = new AudioBuffer({ length: RATE * 4, sampleRate: RATE }); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b })()
  const s = new AudioBufferSourceNode(c, { buffer: noiseBuffer })
  const f = new BiquadFilterNode(c, { type, frequency: from, Q: q })
  const g = new GainNode(c, { gain: 0 })
  f.frequency.setValueAtTime(from, at)
  f.frequency.exponentialRampToValueAtTime(to, at + length)
  g.gain.setValueAtTime(0.0001, at)
  g.gain[`${shape}RampToValueAtTime`](level, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + length)
  s.connect(f).connect(g).connect(out)
  s.start(at, Math.random())
  s.stop(at + length + 0.02)
}
const chord = (c, list, at, length, level, out, type = 'sine') => list.forEach((f) => tone(c, type, f, f, at, length, level, out))

export const SOUNDS = [
  { id: 'whoosh', group: 'Transiciones', label: 'Barrido', length: 0.7, make: (c, o) => noise(c, 0, 0.65, o, { from: 350, to: 3800, q: 0.9, level: 0.9, attack: 0.32 }) },
  { id: 'whoosh-fast', group: 'Transiciones', label: 'Barrido rápido', length: 0.35, make: (c, o) => noise(c, 0, 0.32, o, { from: 700, to: 5200, q: 0.8, level: 0.9, attack: 0.12 }) },
  { id: 'whoosh-deep', group: 'Transiciones', label: 'Barrido grave', length: 1.1, make: (c, o) => { noise(c, 0, 1.05, o, { type: 'lowpass', from: 160, to: 1500, level: 1, attack: 0.5 }); tone(c, 'sine', 60, 110, 0, 1, 0.35, o) } },
  { id: 'whip', group: 'Transiciones', label: 'Latigazo', length: 0.3, make: (c, o) => { noise(c, 0, 0.16, o, { from: 1800, to: 7500, q: 1.4, level: 0.7, attack: 0.1 }); noise(c, 0.14, 0.09, o, { type: 'highpass', from: 3000, level: 1, attack: 0.002 }) } },
  { id: 'riser', group: 'Transiciones', label: 'Subida', length: 2.6, make: (c, o) => { noise(c, 0, 2.5, o, { from: 300, to: 7000, q: 1.2, level: 0.55, attack: 2.4 }); tone(c, 'sawtooth', 110, 880, 0, 2.5, 0.12, o) } },
  { id: 'reverse', group: 'Transiciones', label: 'Aspirado', length: 1, make: (c, o) => noise(c, 0, 1, o, { type: 'highpass', from: 900, to: 5000, level: 0.7, attack: 0.94 }) },
  { id: 'boom', group: 'Impactos', label: 'Golpe grave', length: 1.6, make: (c, o) => { tone(c, 'sine', 140, 32, 0, 1.5, 1, o); noise(c, 0, 0.12, o, { type: 'lowpass', from: 1200, level: 0.7, attack: 0.002 }) } },
  { id: 'hit', group: 'Impactos', label: 'Impacto', length: 0.8, make: (c, o) => { tone(c, 'triangle', 200, 45, 0, 0.5, 0.9, o); noise(c, 0, 0.4, o, { type: 'lowpass', from: 3500, to: 300, level: 0.8, attack: 0.002 }) } },
  { id: 'braam', group: 'Impactos', label: 'Tráiler', length: 2.6, make: (c, o) => { const f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 300 }); f.frequency.exponentialRampToValueAtTime(1600, 0.35); f.frequency.exponentialRampToValueAtTime(200, 2.4); f.connect(o); chord(c, [55, 55.4, 82.4, 110.6], 0, 2.5, 0.35, f, 'sawtooth') } },
  { id: 'kick', group: 'Impactos', label: 'Bombo', length: 0.4, make: (c, o) => tone(c, 'sine', 170, 45, 0, 0.36, 1, o) },
  { id: 'heartbeat', group: 'Impactos', label: 'Latido', length: 1, make: (c, o) => { tone(c, 'sine', 90, 42, 0, 0.22, 1, o); tone(c, 'sine', 78, 38, 0.27, 0.25, 0.75, o) } },
  { id: 'pop', group: 'Interfaz', label: 'Pop', length: 0.12, make: (c, o) => tone(c, 'sine', 320, 980, 0, 0.09, 0.8, o) },
  { id: 'bubble', group: 'Interfaz', label: 'Burbuja', length: 0.25, make: (c, o) => { tone(c, 'sine', 260, 900, 0, 0.1, 0.6, o); tone(c, 'sine', 420, 1400, 0.08, 0.1, 0.5, o) } },
  { id: 'click', group: 'Interfaz', label: 'Clic', length: 0.08, make: (c, o) => { noise(c, 0, 0.02, o, { type: 'highpass', from: 2500, level: 0.9, attack: 0.001 }); tone(c, 'square', 1900, 900, 0, 0.02, 0.2, o) } },
  { id: 'typing', group: 'Interfaz', label: 'Teclado', length: 1.4, make: (c, o) => { for (let t = 0, i = 0; t < 1.3; i++) { noise(c, t, 0.035, o, { from: 1700 + (i * 613) % 1500, q: 1.6, level: 0.7, attack: 0.001 }); t += 0.09 + ((i * 37) % 70) / 1000 } } },
  { id: 'notify', group: 'Interfaz', label: 'Aviso', length: 0.7, make: (c, o) => { tone(c, 'sine', 880, 880, 0, 0.25, 0.4, o); tone(c, 'sine', 1318, 1318, 0.12, 0.5, 0.4, o) } },
  { id: 'success', group: 'Interfaz', label: 'Correcto', length: 0.9, make: (c, o) => [523, 659, 784, 1047].forEach((f, i) => tone(c, 'triangle', f, f, i * 0.09, 0.45, 0.32, o)) },
  { id: 'error', group: 'Interfaz', label: 'Error', length: 0.5, make: (c, o) => { tone(c, 'square', 220, 210, 0, 0.18, 0.22, o); tone(c, 'square', 165, 155, 0.2, 0.26, 0.22, o) } },
  { id: 'ding', group: 'Interfaz', label: 'Campana', length: 1.6, make: (c, o) => [[1568, 0.4], [3136, 0.16], [4390, 0.1], [6270, 0.05]].forEach(([f, l]) => tone(c, 'sine', f, f, 0, 1.5, l, o)) },
  { id: 'shutter', group: 'Cámara', label: 'Disparo de foto', length: 0.28, make: (c, o) => { noise(c, 0, 0.05, o, { from: 2600, q: 0.8, level: 1, attack: 0.001 }); noise(c, 0.11, 0.07, o, { from: 1700, q: 0.8, level: 0.8, attack: 0.001 }) } },
  { id: 'focus', group: 'Cámara', label: 'Enfoque', length: 0.3, make: (c, o) => { tone(c, 'sine', 2400, 2400, 0, 0.06, 0.35, o); tone(c, 'sine', 2400, 2400, 0.12, 0.06, 0.35, o) } },
  { id: 'film', group: 'Cámara', label: 'Proyector', length: 2, make: (c, o) => { for (let t = 0; t < 1.95; t += 1 / 18) noise(c, t, 0.03, o, { from: 1100, q: 1.2, level: 0.4, attack: 0.002 }) } },
  { id: 'glitch', group: 'Digital', label: 'Interferencia', length: 0.5, make: (c, o) => { for (let i = 0; i < 9; i++) (i % 2 ? tone(c, 'square', 200 + (i * 733) % 2400, 120 + (i * 419) % 1800, i * 0.05, 0.045, 0.28, o) : noise(c, i * 0.05, 0.04, o, { from: 900 + (i * 991) % 5000, q: 4, level: 0.8, attack: 0.001 })) } },
  { id: 'static', group: 'Digital', label: 'Estática', length: 0.8, make: (c, o) => noise(c, 0, 0.78, o, { type: 'highpass', from: 1800, level: 0.35, attack: 0.02 }) },
  { id: 'laser', group: 'Digital', label: 'Láser', length: 0.35, make: (c, o) => tone(c, 'sawtooth', 2600, 180, 0, 0.32, 0.35, o) },
  { id: 'powerdown', group: 'Digital', label: 'Apagado', length: 1.2, make: (c, o) => { tone(c, 'sawtooth', 620, 40, 0, 1.15, 0.28, o); tone(c, 'sine', 310, 30, 0, 1.15, 0.4, o) } },
  { id: 'coin', group: 'Digital', label: 'Moneda', length: 0.5, make: (c, o) => { tone(c, 'square', 988, 988, 0, 0.08, 0.2, o); tone(c, 'square', 1319, 1319, 0.08, 0.38, 0.2, o) } },
  { id: 'suspense', group: 'Ambiente', label: 'Suspense', length: 4, make: (c, o) => { chord(c, [65.4, 69.3, 98], 0, 3.9, 0.22, o, 'triangle'); noise(c, 0, 3.9, o, { type: 'lowpass', from: 220, level: 0.35, attack: 1.8 }) } },
  { id: 'rain', group: 'Ambiente', label: 'Lluvia', length: 6, make: (c, o) => { for (let i = 0; i < 2; i++) noise(c, i * 3, 3.2, o, { type: 'highpass', from: 1200, level: 0.28, attack: 0.3 }); for (let t = 0.1, i = 0; t < 5.8; i++) { noise(c, t, 0.02, o, { from: 3000 + (i * 777) % 4000, q: 6, level: 0.5, attack: 0.001 }); t += 0.03 + ((i * 53) % 60) / 1000 } } },
  { id: 'wind', group: 'Ambiente', label: 'Viento', length: 5, make: (c, o) => { noise(c, 0, 2.8, o, { from: 260, to: 620, q: 2.2, level: 0.9, attack: 1.3 }); noise(c, 2, 2.9, o, { from: 520, to: 240, q: 2.2, level: 0.9, attack: 1 }) } },
]

const made = new Map()
/** Crea un sonido: { data, rate, duration }, a un volumen parejo. */
export function makeSound(id) {
  if (!made.has(id)) {
    const { length, make } = SOUNDS.find((s) => s.id === id)
    made.set(id, (async () => {
      const context = new OfflineAudioContext(1, Math.ceil(length * RATE), RATE)
      make(context, context.destination)
      const data = (await context.startRendering()).getChannelData(0)
      const top = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0.001)
      for (let i = 0; i < data.length; i++) data[i] *= 0.8 / top
      return { data, rate: RATE, duration: length }
    })())
  }
  return made.get(id)
}
let speaker = null
/** Lo hace sonar, para oírlo antes de ponerlo. */
export async function hearSound(id) {
  const { data, rate } = await makeSound(id)
  speaker ??= new AudioContext()
  await speaker.resume()
  const buffer = new AudioBuffer({ length: data.length, sampleRate: rate })
  buffer.copyToChannel(data, 0)
  const node = new AudioBufferSourceNode(speaker, { buffer })
  node.connect(speaker.destination)
  node.start()
}
