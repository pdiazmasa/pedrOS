/** Freno de picos: lo que pasaría del techo baja unos milisegundos antes y vuelve despacio, en vez de romper el sonido. */
const TOP = 0.89 // -1 dB
const BLOCK = 64
const AHEAD = 4 // bloques que se adelanta
const BACK = 0.12 // s que tarda en volver

/** `channels`: [Float32Array, …], se cambian ahí mismo. Devuelve cuántos dB ha tenido que bajar en el peor momento. */
export function limit(channels, rate) {
  const length = channels[0]?.length ?? 0
  const blocks = Math.ceil(length / BLOCK)
  const need = new Float32Array(blocks).fill(1)
  let worst = 1
  for (let b = 0; b < blocks; b++) {
    let peak = 0
    for (const data of channels) for (let i = b * BLOCK, end = Math.min(length, i + BLOCK); i < end; i++) { const v = data[i] < 0 ? -data[i] : data[i]; if (v > peak) peak = v }
    if (peak > TOP) { need[b] = TOP / peak; if (need[b] < worst) worst = need[b] }
  }
  if (worst === 1) return 0
  const back = 1 - Math.exp(-BLOCK / rate / BACK)
  let now = 1 // ganancia al empezar el bloque
  for (let b = 0; b < blocks; b++) {
    let least = 1
    for (let k = Math.max(0, b - 1); k <= Math.min(blocks - 1, b + AHEAD); k++) if (need[k] < least) least = need[k]
    const next = least < now ? now + (least - now) * 0.6 : Math.min(least, now + (1 - now) * back)
    // Si aún no ha bajado bastante, este bloque manda.
    const [from, to] = [Math.min(now, need[b]), Math.min(next, need[b])]
    if (from < 1 || to < 1) for (const data of channels) for (let i = b * BLOCK, n = 0, end = Math.min(length, i + BLOCK); i < end; i++, n++) data[i] *= from + ((to - from) * n) / BLOCK
    now = to
  }
  return Math.round(-200 * Math.log10(worst)) / 10
}
