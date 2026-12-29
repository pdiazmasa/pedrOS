/**
 * El sonido de una transición, hecho a su medida: dura lo mismo, suena más fuerte justo en el cambio de plano y se mueve hacia donde va la imagen.
 * Es ruido filtrado, como los «whoosh» de estudio, así que no hay que buscar uno que encaje ni pagar por él.
 */
const RATE = 48000
const TAIL = 0.45 // s que tarda en apagarse después
/** air: el soplido { from, to: tono en Hz al empezar y en lo más fuerte; sharp: lo cerrado del filtro; peak: lo puntiagudo }. sub: golpe grave. ticks: chasquidos. shine: brillo. */
const KINDS = {
  fast: { air: { from: 260, to: 2600, sharp: 0.8, peak: 2.4 }, sub: 0.35 },
  deep: { air: { from: 140, to: 1300, sharp: 0.7, peak: 2 }, sub: 0.7 },
  hit: { air: { from: 300, to: 1800, sharp: 0.6, peak: 5 }, sub: 1 },
  flash: { air: { from: 900, to: 5200, sharp: 0.5, peak: 6 }, sub: 0.45, ticks: 1 },
  fire: { air: { from: 180, to: 900, sharp: 0.5, peak: 1.1 }, crackle: 0.9 },
  film: { air: { from: 400, to: 1500, sharp: 0.6, peak: 1.6 }, ticks: 14 },
  soft: { air: { from: 500, to: 3200, sharp: 0.9, peak: 1.4 }, gain: 0.6 },
  shine: { air: { from: 900, to: 5000, sharp: 0.9, peak: 1.8 }, shine: 0.5, gain: 0.7 },
  water: { air: { from: 120, to: 700, sharp: 1.2, peak: 1.3 }, wobble: 1 },
  digital: { air: { from: 600, to: 2400, sharp: 0.4, peak: 2 }, chop: 1, ticks: 9 },
}
const SOUND = {
  pan: 'fast', whip: 'fast', slide: 'fast', right: 'fast', up: 'fast', down: 'fast', swap: 'fast', slices: 'fast', push: 'deep', roll: 'deep', warp: 'deep', zoom: 'deep', pull: 'deep', spin: 'deep',
  shake: 'hit', flash: 'flash', white: 'flash', strobe: 'digital', glitch: 'digital', pixel: 'digital', colors: 'digital', filmburn: 'fire', burn: 'fire', slip: 'film',
  leak: 'soft', defocus: 'soft', softwipe: 'soft', blur: 'soft', wipe: 'soft', circle: 'soft', diagonal: 'soft', doors: 'soft', iris: 'soft', clock: 'soft', blinds: 'soft', squares: 'soft',
  sweep: 'shine', glass: 'shine', ink: 'water', melt: 'water',
}
/** Los fundidos y el corte fluido van en silencio: ahí un ruido solo llamaría la atención. */
export const canSound = (type) => Object.hasOwn(SOUND, type)

/** Devuelve { left, right, peak }: el sonido y el segundo en que cae el cambio de plano. */
export function whoosh({ type, duration, dir, amount = 1 }) {
  const { air, sub = 0, ticks = 0, crackle = 0, shine = 0, wobble = 0, chop = 0, gain = 1 } = KINDS[SOUND[type]] ?? KINDS.fast
  const length = Math.max(0.35, duration)
  const peak = length / 2
  const n = Math.round((length + TAIL) * RATE)
  const [left, right] = [new Float32Array(n), new Float32Array(n)]
  let seed = 7
  const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return seed / 2147483648 }
  // Hacia un lado: empieza en el de donde viene. Sin dirección, se abre por los dos en el centro.
  const way = { left: -1, right: 1 }[dir] ?? 0
  const state = [[0, 0], [0, 0]] // filtro de cada oído
  let [low, spark] = [0, 0]
  const clicks = Array.from({ length: ticks }, (_, i) => (ticks === 1 ? peak : peak * 2 * ((i + 0.5) / ticks)))
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    const x = (t - peak) / (t < peak ? peak : peak + TAIL * 0.5) // -1 al empezar, 0 en el cambio, y después se apaga más despacio
    const swell = Math.max(0, 1 - Math.abs(x)) ** air.peak
    const near = Math.exp(-((x / 0.4) ** 2))
    const tone = air.from * (air.to / air.from) ** near * (1 + 0.35 * wobble * Math.sin(t * 23 + 2 * Math.sin(t * 9)))
    const cut = 2 * Math.sin((Math.PI * Math.min(tone, RATE / 7)) / RATE)
    const gate = chop ? 0.35 + 0.65 * (Math.sin(Math.floor(t * 28) * 12.9898) > -0.2) : 1
    const pan = way * Math.max(-1, Math.min(1, x * 1.4))
    const sides = [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)]
    // Lo grave: un seno que cae de tono, como un golpe de aire.
    low = sub && t > peak - 0.05 ? sub * Math.exp(-(t - peak + 0.05) * 7) * Math.min(1, (t - peak + 0.05) * 60) * Math.sin(2 * Math.PI * (46 * (t - peak) + 9 * (1 - Math.exp(-(t - peak + 0.05) * 14)))) : 0
    spark = spark * 0.93 + (crackle && Math.abs(noise()) > 0.9992 ? crackle * noise() * 3 : 0)
    let click = 0
    for (const at of clicks) if (t >= at && t < at + 0.02) click += noise() * Math.exp(-(t - at) * 420) * (ticks === 1 ? 0.9 : 0.4)
    const bell = shine ? shine * 0.16 * near * [2093, 3136, 4186, 6272].reduce((sum, f, k) => sum + Math.sin(2 * Math.PI * f * t + k) * Math.sin(t * (5 + k * 3)) ** 2, 0) : 0
    ;[left, right].forEach((out, ear) => {
      const s = state[ear]
      const high = noise() - s[0] - air.sharp * s[1]
      s[1] += cut * high
      s[0] += cut * s[1]
      out[i] = (s[1] * swell * gate * 1.15 * sides[ear] * 1.41 + low + spark * swell ** 0.5 + click + bell * sides[ear] * 1.41) * gain
    })
  }
  // Siempre al mismo volumen, y sin chasquido al empezar ni al acabar.
  let top = 0
  for (const out of [left, right]) for (const v of out) if (Math.abs(v) > top) top = Math.abs(v)
  const level = (0.7 * Math.min(1.25, 0.6 + 0.4 * amount)) / (top || 1)
  const edge = RATE * 0.008
  for (const out of [left, right]) for (let i = 0; i < n; i++) out[i] *= level * Math.min(1, i / edge, (n - 1 - i) / edge)
  return { left, right, peak }
}

/** Un .wav de 16 bits. */
export function toWav({ left, right }) {
  const view = new DataView(new ArrayBuffer(44 + left.length * 4))
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, 36 + left.length * 4, true); text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true)
  text(36, 'data'); view.setUint32(40, left.length * 4, true)
  for (let i = 0; i < left.length; i++) { view.setInt16(44 + i * 4, left[i] * 32767, true); view.setInt16(46 + i * 4, right[i] * 32767, true) }
  return new Uint8Array(view.buffer)
}
