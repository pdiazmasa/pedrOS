/**
 * Zonas tapadas: un efecto de tipo `zone` que desenfoca, pixela o cubre solo un trozo de la imagen (una cara, una matrícula).
 * { x, y: centro; size: ancho, en partes del fotograma; tall: alto entre ancho; angle; shape: 'oval' | 'box'; look: 'blur' | 'pixel' | 'solid'; amount; fill: color con que se cubre }
 */
import { framesAt } from './player'
import { drawFrame } from './render'
import { frameOf } from './frame'
import { keyTime, resolve } from './keys'
import { intoBox, noMask, outOfBox } from './mask'
import { chase } from './track'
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
    return { light, rgb: data, W, H }
  }
  const ratio = item.tall ?? 1
  const begin = Math.min(item.at + item.duration - 0.05, Math.max(item.at, time))
  const start = { x: item.x * W, y: item.y * H, w: item.size * W }
  const { spots, lost } = await chase(pictureAt, start, ratio, [item.at, item.at + item.duration], begin, onProgress)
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
