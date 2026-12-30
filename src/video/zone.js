/**
 * Zonas tapadas: un efecto de tipo `zone` que desenfoca, pixela o cubre solo un trozo de la imagen (una cara, una matrícula).
 * { x, y: centro; size: ancho, en partes del fotograma; tall: alto entre ancho; angle; shape: 'oval' | 'box'; look: 'blur' | 'pixel' | 'solid'; amount; fill: color con que se cubre }
 */
import { framesAt } from './player'
import { drawFrame } from './render'
import { frameOf } from './frame'
import { keyTime, resolve } from './keys'
import { intoBox, noMask, outOfBox } from './mask'
import { find, FORMATS, frameSize, layout, layoutOverlays, placeOf, trim, update } from './model'

/** Lleva las posiciones encontradas a claves, sin las que no hacen falta. `spots`: [[t, x, y, size], …]. */
function keysFrom(spots) {
  const kept = [0, spots.length - 1]
  // Ramer-Douglas-Peucker: solo queda una clave donde la recta entre sus vecinas se aparta más de un pelo.
  const visit = (a, b) => {
    let [far, at] = [0, -1]
    for (let i = a + 1; i < b; i++) {
      const f = (spots[i][0] - spots[a][0]) / (spots[b][0] - spots[a][0])
      const off = Math.max(...[1, 2, 3].map((k) => Math.abs(spots[i][k] - (spots[a][k] + (spots[b][k] - spots[a][k]) * f))))
      if (off > far) { far = off; at = i }
    }
    if (far > 0.003) { kept.push(at); visit(a, at); visit(at, b) }
  }
  visit(0, spots.length - 1)
  const list = [...new Set(kept)].sort((a, b) => a - b).map((i) => spots[i]).filter(([t], i, all) => !i || t - all[i - 1][0] > 0.005)
  const r = (n) => Math.round(n * 1000) / 1000
  return { x: list.map(([t, x]) => [r(t), r(x)]), y: list.map(([t,, y]) => [r(t), r(y)]), size: list.map(([t,,, s]) => [r(t), r(s)]) }
}

const GRID = 22 // puntos por lado con que se compara
const RATE = 10 // veces por segundo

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

/** Busca `model` cerca de donde estaba. Devuelve { x, y, w, score }. */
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

/** Sigue lo que hay bajo `item` ({ x, y, size, tall, at, duration }) desde `time`, hacia delante y hacia atrás. Devuelve { spots: [[segundos, x, y, ancho]], lost }. */
async function follow(project, item, time, onProgress) {
  const { width: W, height: H } = frameSize(project.format, 270)
  // Sin efectos ni letras: hay que ver lo que se va a tapar.
  const plain = { ...project, texts: [], captions: [], effects: [] }
  const places = layout(plain)
  const layers = [...places, ...layoutOverlays(plain)]
  const context = new OffscreenCanvas(W, H).getContext('2d', { alpha: false, willReadFrequently: true })
  const cache = new Map()
  async function pictureAt(t) {
    drawFrame(context, W, H, plain, t, await framesAt(plain, layers, t, false, cache, 270), places, [])
    const { data } = context.getImageData(0, 0, W, H)
    const light = new Float32Array(W * H)
    for (let i = 0; i < light.length; i++) light[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
    return { light, W, H }
  }
  const ratio = item.tall ?? 1
  const begin = Math.min(item.at + item.duration - 0.05, Math.max(item.at, time))
  const start = { x: item.x * W, y: item.y * H, w: item.size * W }
  const first = patch(await pictureAt(begin), start.x, start.y, start.w, start.w * ratio)
  if (!first) throw new Error('Ahí no hay nada que seguir: es todo liso. Pon la zona encima de la cara o de la matrícula.')
  const total = item.duration
  const spots = [[begin, start]]
  let lost = null
  let done = 0
  for (const way of [1, -1]) {
    let last = start
    let speed = [0, 0]
    let recent = first
    let weak = 0
    for (let t = begin + way / RATE; way > 0 ? t < item.at + total : t > item.at - 1 / RATE; t += way / RATE) {
      const at = Math.max(item.at, Math.min(item.at + total - 0.02, t))
      const picture = await pictureAt(at)
      const guess = { ...last, x: last.x + speed[0], y: last.y + speed[1] }
      const found = search(picture, [first, recent], guess, ratio, Math.max(W * 0.045, last.w * 0.35))
      weak = found.score < 0.5 ? weak + 1 : 0
      if (weak > 4 || found.x < -last.w / 2 || found.y < -last.w / 2 || found.x > W + last.w / 2 || found.y > H + last.w / 2) { if (way > 0) lost = at; else lost ??= at; while (weak-- > 1) if (way > 0) spots.pop(); else spots.shift(); break }
      if (!weak) {
        speed = [(found.x - last.x) * 0.6, (found.y - last.y) * 0.6]
        last = found
        if (found.score > 0.75) recent = patch(picture, found.x, found.y, found.w, found.w * ratio) ?? recent
      }
      if (way > 0) spots.push([at, last]); else spots.unshift([at, last])
      onProgress?.(Math.min(1, ++done / (total * RATE)))
    }
  }
  const list = spots.map(([t, { x, y, w }]) => [t - item.at, x / W, y / H, w / W])
  // Media con los de al lado: sin temblores.
  return { lost, spots: list.map(([t], i) => { const near = list.slice(Math.max(0, i - 1), i + 2); return [t, ...[1, 2, 3].map((k) => near.reduce((n, s) => n + s[k], 0) / near.length)] }) }
}

/**
 * Hace que la zona siga lo que hay ahora debajo de ella.
 * Devuelve [proyecto, segundo en que se ha perdido, o null].
 */
export async function followZone(project, id, time, onProgress) {
  const { item } = find(project, id)
  const { spots, lost } = await follow(project, item, time, onProgress)
  if (spots.length < 2) return [project, lost]
  // Algo de margen: mejor tapar de más.
  return [update(project, id, { keys: { ...item.keys, ...keysFrom(spots.map(([t, x, y, w]) => [t, x, y, w * 1.06])) } }), lost]
}

/** Un texto, un dibujo o una capa que se mueve con algo de la imagen, y que solo dura mientras se ve. `spot`: { x, y, size, tall }, lo que se sigue, en `time`. `grow`: también crece cuando se acerca. */
export async function followSpot(project, id, spot, time, grow, onProgress) {
  const place = placeOf(project, id)
  const { list } = find(project, id)
  const at = Math.min(place.end - 0.05, Math.max(place.start, time))
  const alone = { ...project, [list]: project[list].filter((i) => i.id !== id) }
  const { spots, lost } = await follow(alone, { tall: 1, ...spot, at: place.start, duration: place.end - place.start }, at, onProgress)
  if (spots.length < 2) return [project, lost]
  const now = resolve(place.clip, keyTime(place, at))
  const from = spots.reduce((best, s) => (Math.abs(place.start + s[0] - at) < Math.abs(place.start + best[0] - at) ? s : best))
  const moved = spots.map(([t, x, y, w]) => [keyTime(place, place.start + t), now.x + x - from[1], now.y + y - from[2], now.size * (w / from[3])]).sort((a, b) => a[0] - b[0])
  const { x, y, size } = keysFrom(moved)
  let next = update(project, id, { keys: { ...place.clip.keys, x, y, ...(grow && { size }) } })
  // Solo dura mientras se ve lo que sigue: suelto en mitad de la imagen no pinta nada.
  const [begin, end] = [place.start + spots[0][0], place.start + spots.at(-1)[0]]
  if (place.end - end > 0.25) next = trim(next, id, 'out', end + 0.1 - place.end)
  if (begin - place.start > 0.25) next = trim(next, id, 'in', begin - 0.1 - place.start)
  return [next, lost]
}

/** Lo mismo con la máscara de un clip o una capa. */
export async function followMask(project, id, time, onProgress) {
  const place = placeOf(project, id)
  const { clip } = place
  const [a, b] = FORMATS[project.format]
  const ratio = a / b
  const at = Math.min(place.end - 0.05, Math.max(place.start, time))
  // Solo se mira este elemento, entero y sin su máscara.
  const { list } = find(project, id)
  const alone = { ...project, clips: [], overlays: [], [list]: [{ ...noMask(clip), transition: undefined, enter: undefined, exit: undefined, loop: undefined, opacity: 1, blend: undefined }] }
  const now = resolve(clip, keyTime(place, at))
  const box = frameOf(alone, id, at)
  const center = outOfBox({ x: now.maskX ?? 0.5, y: now.maskY ?? 0.5 }, box, ratio)
  const { spots, lost } = await follow(alone, { ...center, size: now.maskSize * box.w, tall: now.maskTall ?? 1, at: place.start, duration: place.end - place.start }, at, onProgress)
  if (spots.length < 2) return [project, lost]
  const inside = spots.map(([t, x, y, w]) => { const when = place.start + t; const there = frameOf(alone, id, Math.min(place.end, when)) ?? box; const p = intoBox({ x, y }, there, ratio); return [keyTime(place, when), p.x, p.y, w / there.w] }).sort((p, q) => p[0] - q[0])
  const { x, y, size } = keysFrom(inside)
  return [update(project, id, { keys: { ...clip.keys, maskX: x, maskY: y, maskSize: size } }), lost]
}
