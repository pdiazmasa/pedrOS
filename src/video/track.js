/** Seguir algo por la imagen comparando su dibujo. Aguanta que alguien se cruce por delante: espera, lo busca cada vez más lejos y sigue. */
const GRID = 22 // puntos por lado con que se compara
export const RATE = 10 // veces por segundo

/** Luz de los puntos de una caja, sin su media y con tamaño 1. null si es todo liso. */
function patch({ light, W, H }, cx, cy, w, h) {
  const out = new Float32Array(GRID * GRID)
  let sum = 0
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const x = Math.min(W - 1, Math.max(0, Math.round(cx + ((i + 0.5) / GRID - 0.5) * w)))
    const y = Math.min(H - 1, Math.max(0, Math.round(cy + ((j + 0.5) / GRID - 0.5) * h)))
    sum += out[j * GRID + i] = light[y * W + x]
  }
  const mean = sum / out.length
  let power = 0
  for (let k = 0; k < out.length; k++) { out[k] -= mean; power += out[k] * out[k] }
  if (power < out.length * 4) return null
  const scale = 1 / Math.sqrt(power)
  for (let k = 0; k < out.length; k++) out[k] *= scale
  return out
}
const alike = (a, b) => { if (!a || !b) return -1; let sum = 0; for (let k = 0; k < a.length; k++) sum += a[k] * b[k]; return sum }

/** Busca lo que se parezca a alguno de `models` cerca de donde estaba. Devuelve { x, y, w, score }. */
function search(picture, models, last, ratio, reach) {
  let best = { ...last, score: -1 }
  const test = (x, y, w) => {
    const seen = patch(picture, x, y, w, w * ratio)
    const score = Math.max(...models.map((m) => alike(m, seen))) - (Math.abs(Math.log(w / last.w)) * 0.3 + (Math.hypot(x - last.x, y - last.y) / picture.W) * 0.25)
    if (score > best.score) best = { x, y, w, score }
  }
  const step = Math.max(2, last.w / 14)
  for (let y = last.y - reach; y <= last.y + reach; y += step) for (let x = last.x - reach; x <= last.x + reach; x += step) test(x, y, last.w)
  for (let fine = step / 2; fine >= 0.5; fine /= 2) {
    const { x, y, w } = best
    for (const dy of [-fine, 0, fine]) for (const dx of [-fine, 0, fine]) for (const k of [0.96, 1, 1.04]) test(x + dx, y + dy, w * k)
  }
  return best
}


const SEEN = 0.5 // parecido con el que se da por visto mientras no se pierde…
const AGAIN = 0.6 // … y el que hace falta para darlo por encontrado después de estar tapado
const WAIT = 2.2 // s que se le espera si algo lo tapa

/** Qué colores tiene la parte de dentro de una caja: 64 casillas. */
function tones({ light, rgb, W, H }, cx, cy, w, h) {
  const out = new Float32Array(64)
  if (!rgb) return null
  let n = 0
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const [u, v] = [(i + 0.5) / GRID - 0.5, (j + 0.5) / GRID - 0.5]
    const [x, y] = [Math.round(cx + u * w), Math.round(cy + v * h)]
    if (x < 0 || y < 0 || x >= W || y >= H) continue
    const k = (y * W + x) * 4
    const weight = 1 - Math.min(1, u * u * 4 + v * v * 4) * 0.8
    // Repartido entre casillas vecinas de claridad, para que un poco más de luz no lo cambie todo.
    const level = Math.min(2.999, (light[y * W + x] / 256) * 4 - 0.5)
    const low = Math.max(0, Math.floor(level))
    const part = Math.max(0, Math.min(1, level - low))
    const sum = rgb[k] + rgb[k + 1] + rgb[k + 2] + 24
    const tone = Math.min(3, Math.floor(((rgb[k] + 8) / sum - 0.2) * 15)) * 4 + Math.min(3, Math.floor(((rgb[k + 2] + 8) / sum - 0.2) * 15))
    const cell = Math.max(0, tone)
    out[low * 16 + cell] += weight * (1 - part)
    out[Math.min(3, low + 1) * 16 + cell] += weight * part
    n += weight
  }
  if (!n) return null
  for (let i = 0; i < 64; i++) out[i] = Math.sqrt(out[i] / n)
  return out
}
const sameTones = (a, b) => { if (!a || !b) return 1; let sum = 0; for (let i = 0; i < 64; i++) sum += a[i] * b[i]; return sum }

/**
 * `pictureAt(segundo)`: { light, rgb (RGBA), W, H }. `start`: { x, y, w } en puntos, en el segundo `begin`. Va hacia delante y hacia atrás dentro de `[from, to]`.
 * Devuelve { spots: [[segundo, { x, y, w }]], lost: segundo en que se ha perdido del todo, o null }.
 */
export async function chase(pictureAt, start, ratio, [from, to], begin, onProgress, log) {
  const opening = await pictureAt(begin)
  const first = patch(opening, start.x, start.y, start.w, start.w * ratio)
  if (!first) throw new Error('Ahí no hay nada que seguir: es todo liso. Pon la zona encima de la cara o de la matrícula.')
  const spots = [[begin, start]]
  let lost = null
  let done = 0
  for (const way of [1, -1]) {
    let last = start
    let speed = [0, 0]
    let recent = first
    // Cómo se ha visto hasta ahora: al volver a salir puede parecerse a cualquiera de esos momentos.
    const looks = [first]
    const colors = [tones(opening, start.x, start.y, start.w, start.w * ratio)]
    let hidden = 0
    let steady = 0
    for (let t = begin + way / RATE; way > 0 ? t < to : t > from - 1 / RATE; t += way / RATE) {
      const at = Math.max(from, Math.min(to - 0.02, t))
      const picture = await pictureAt(at)
      const { W, H } = picture
      const guess = { ...last, x: last.x + speed[0] * (hidden + 1), y: last.y + speed[1] * (hidden + 1) }
      const found = search(picture, hidden ? [...looks, recent] : [first, recent], guess, ratio, Math.min(W * 0.35, Math.max(W * 0.045, last.w * 0.35) * (1 + hidden * 0.3)))
      const now = tones(picture, found.x, found.y, found.w, found.w * ratio)
      const color = Math.max(...colors.map((c) => sameTones(c, now)))
      // Cuanto más lejos aparece de donde se le esperaba, más seguro tiene que ser.
      const away = Math.hypot(found.x - guess.x, found.y - guess.y) / W
      const seen = hidden > 1 ? found.score >= AGAIN + away * 0.9 && color >= 0.85 + away * 0.3 : found.score >= SEEN && color >= 0.72
      log?.(at, found.score, color, seen, hidden)
      onProgress?.(Math.min(1, ++done / ((to - from) * RATE)))
      const { x, y } = seen ? found : guess
      const out = x < -last.w / 2 || y < (-last.w * ratio) / 2 || x > W + last.w / 2 || y > H + (last.w * ratio) / 2
      if (!seen || out) {
        if (++hidden > (out ? 0.4 : WAIT) * RATE) break
        speed = speed.map((v) => v * 0.8)
        continue
      }
      // Lo que ha estado tapado se une en línea recta.
      const steps = hidden + 1
      const batch = Array.from({ length: hidden }, (_, i) => { const k = (i + 1) / steps; return [at - (way * (hidden - i)) / RATE, { x: last.x + (found.x - last.x) * k, y: last.y + (found.y - last.y) * k, w: last.w + (found.w - last.w) * k }] })
      for (const spot of [...batch, [at, found]]) if (way > 0) spots.push(spot); else spots.unshift(spot)
      speed = [((found.x - last.x) / steps) * 0.6, ((found.y - last.y) / steps) * 0.6]
      last = found
      hidden = 0
      if (found.score > 0.75 && color > 0.85) {
        recent = patch(picture, found.x, found.y, found.w, found.w * ratio) ?? recent
        if (++steady % 4 === 0) { looks.push(recent); colors.push(now); if (looks.length > 7) { looks.splice(1, 1); colors.splice(1, 1) } }
      }
    }
    if (hidden) lost = way > 0 ? spots.at(-1)[0] : lost ?? spots[0][0]
  }
  return { spots, lost }
}
