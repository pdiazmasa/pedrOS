/** Con varias personas en el plano, quién habla: la que más mueve la boca respecto al resto de su cara. */
const SIZE = 48 // puntos de lado con que se mira cada cara
const NEAR = 0.6 // caras de distancia para dar por la misma persona
const HOLD = 1.2 // s que alguien tiene que llevar hablando para cambiar de encuadre

/** Junta las caras de cada momento por personas: [[{ i, x, y, w }], …]. `faces`: [[segundo, [caras]], …]. */
function people(faces) {
  const all = []
  faces.forEach(([, list], i) => {
    const free = new Set(list)
    const near = all.flatMap((p) => list.map((f) => { const last = p.at(-1); return [Math.hypot(f.x - last.x, f.y - last.y) / Math.max(f.w, last.w) + (i - last.i) * 0.05, p, f] })).sort((a, b) => a[0] - b[0])
    const taken = new Set()
    for (const [far, p, f] of near) if (far < NEAR && free.has(f) && !taken.has(p)) { p.push({ i, ...f }); free.delete(f); taken.add(p) }
    for (const f of free) all.push([{ i, ...f }])
  })
  return all
}

let page = null
/** La cara en gris y siempre al mismo tamaño. */
function faceOf(canvas, { x, y, w, h }) {
  page ??= new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })
  const [W, H] = [canvas.width, canvas.height]
  page.drawImage(canvas, (x - w / 2) * W, (y - h / 2) * H, w * W, h * H, 0, 0, SIZE, SIZE)
  const { data } = page.getImageData(0, 0, SIZE, SIZE)
  const light = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < light.length; i++) light[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11
  return light
}
/** Cuánto cambian unas filas entre dos caras, probando a moverlas un poco: así no cuenta mover la cabeza. */
function change(a, b, [top, low]) {
  let least = Infinity
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    let sum = 0
    for (let y = top; y < low; y++) for (let x = 12; x < 36; x++) sum += Math.abs(a[y * SIZE + x] - b[(y + dy) * SIZE + x + dx])
    least = Math.min(least, sum)
  }
  return least / ((low - top) * 24)
}

/**
 * `faces`: [[segundo, [{ x, y, w, h }]], …]. `frameAt(segundo)`: su fotograma. `speaking(segundo)`: si se oye hablar.
 * Devuelve la cara en la que fijarse en cada momento ([segundo, cara o null]) o null si no hay más que una persona.
 */
export async function whoTalks(faces, frameAt, speaking = () => true) {
  const step = faces[1]?.[0] - faces[0]?.[0] || 0.25
  const seen = faces.filter(([, list]) => list.length).length
  const crowd = people(faces).filter((p) => p.length >= Math.max(3, seen * 0.15)).sort((a, b) => b.length - a.length).slice(0, 4)
  if (crowd.length < 2) return null
  const moves = crowd.map(() => new Float32Array(faces.length))
  for (const [i, [t]] of faces.entries()) {
    const here = crowd.map((p) => p.find((f) => f.i === i))
    if (here.filter(Boolean).length < 2 || !speaking(t)) continue
    const before = await frameAt(t)
    if (!before) continue
    const old = here.map((f) => f && faceOf(before, f))
    const after = await frameAt(t + 0.12)
    if (!after) continue
    here.forEach((f, k) => {
      if (!f) return
      const now = faceOf(after, f)
      // La boca, contra los ojos y la frente: lo que se mueve en las dos partes es la cabeza o la cámara.
      moves[k][i] = Math.max(0, change(old[k], now, [30, 45]) - change(old[k], now, [8, 24]) * 0.8)
    })
  }
  const width = Math.max(1, Math.round(HOLD / step))
  const about = moves.map((m) => m.map((_, i) => { let sum = 0; for (let k = -width; k <= width; k++) sum += (m[i + k] ?? 0) * (1 - Math.abs(k) / (width + 1)); return sum }))
  const total = moves.map((m) => m.reduce((a, b) => a + b, 0))
  let now = total.indexOf(Math.max(...total))
  let since = 0
  const chosen = []
  for (let i = 0; i < faces.length; i++) {
    const best = about.reduce((top, m, k) => (m[i] > about[top][i] ? k : top), now)
    // Solo se cambia si otro habla claramente más durante un rato: un encuadre que salta cansa.
    since = best !== now && about[best][i] > about[now][i] * 1.5 + 0.5 ? since + 1 : 0
    // Al confirmarlo, el cambio se pone donde empezó.
    if (since * step >= HOLD * 0.5) { now = best; chosen.fill(now, i - since + 1); since = 0 }
    chosen.push(now)
  }
  return faces.map(([t], i) => [t, crowd[chosen[i]].reduce((near, f) => (!near || Math.abs(f.i - i) < Math.abs(near.i - i) ? f : near), null), chosen[i]])
}
