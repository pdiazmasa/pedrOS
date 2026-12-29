/**
 * Máscaras: de un clip o una capa solo se ve lo que queda dentro de una forma. Van en el propio elemento, medidas en su caja, así que lo
 * acompañan si se mueve o se gira: `mask` (forma), `maskX` y `maskY` (centro), `maskSize` (ancho), `maskTall` (alto entre ancho), `maskAngle`,
 * `maskRound` (esquinas), `maskSoft` (borde difuminado) y `maskInvert`. Las que son números admiten fotogramas clave.
 * La de pincel (`free`) lleva `maskStrokes`: [{ erase?, fill?, size, points }] medidos en anchos de la máscara desde su centro, así que lo pintado se mueve,
 * crece y se sigue como cualquier otra forma. `maskBase`: su alto entre ancho cuando se pintó.
 */
import { SHAPES } from './shapes'

const FAR = 20 // veces la caja: para las que no tienen fin
const shape = (id) => SHAPES.find((s) => s.id === id)
export const MASKS = [
  { id: 'rect', label: 'Rectángulo' }, { id: 'circle', label: 'Círculo' },
  { id: 'side', label: 'Un lado', path: (p, w) => p.rect(-FAR * w, 0, 2 * FAR * w, FAR * w), endless: true },
  { id: 'band', label: 'Banda', path: (p, w, h) => p.rect(-FAR * w, -h / 2, 2 * FAR * w, h), endless: true },
  { id: 'free', label: 'Pincel' },
  ...['heart', 'star', 'triangle', 'diamond', 'hexagon', 'half', 'burst', 'arrow', 'bubble'].map((id) => ({ id, label: shape(id).label })),
]
const known = new Map(MASKS.map((m) => [m.id, m]))
export const MASK_KEYS = ['maskX', 'maskY', 'maskSize', 'maskTall', 'maskAngle', 'maskSoft']
const FIELDS = ['mask', ...MASK_KEYS, 'maskRound', 'maskInvert', 'maskStrokes', 'maskBase']

/** Valores de una máscara nueva para una caja de esa proporción (alto entre ancho). */
export const newMask = (id, ratio = 1) => (id === 'free' ? { mask: id, maskX: 0.5, maskY: 0.5, maskSize: 1, maskTall: ratio, maskBase: ratio, maskAngle: 0, maskStrokes: [] } : { mask: id, maskX: 0.5, maskY: 0.5, maskSize: id === 'rect' || id === 'band' ? 0.6 : 0.6 * Math.min(1, ratio), maskTall: id === 'rect' || id === 'band' ? ratio : shape(id)?.tall ?? 1, maskAngle: 0 })
export const noMask = (item) => { const next = { ...item }; for (const f of FIELDS) delete next[f]; if (next.keys) { next.keys = Object.fromEntries(Object.entries(next.keys).filter(([k]) => !MASK_KEYS.includes(k))); if (!Object.keys(next.keys).length) delete next.keys } return next }

/* ── Pincel ── */
/** Sin nada pintado no tapa nada: si no, al elegir el pincel desaparecería la imagen. */
export const isMasked = (item) => Boolean(item.mask) && (item.mask !== 'free' || Boolean(item.maskStrokes?.length))
/** Lo pintado, con el centro de la caja en el origen. El color y el desenfoque los pone quien llama. */
export function drawFree(ctx, item, { w, h }) {
  const width = Math.max(0.0001, item.maskSize ?? 1) * w
  const tall = (item.maskTall ?? 1) / (item.maskBase ?? item.maskTall ?? 1)
  ctx.save()
  ctx.translate(((item.maskX ?? 0.5) - 0.5) * w, ((item.maskY ?? 0.5) - 0.5) * h)
  ctx.rotate(((item.maskAngle ?? 0) * Math.PI) / 180)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const { erase, fill, size, points } of item.maskStrokes ?? []) {
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
    ctx.beginPath()
    points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * width, y * tall * width))
    if (fill) { ctx.closePath(); ctx.fill(); continue }
    if (points.length === 1) ctx.lineTo(points[0][0] * width + 0.01, points[0][1] * tall * width)
    ctx.lineWidth = size * width
    ctx.stroke()
  }
  ctx.restore()
}
const spin = (x, y, degrees) => { const a = (degrees * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] }
const r4 = (n) => Math.round(n * 1e4) / 1e4
/** Añade un trazo con los puntos en partes de la caja, de 0 a 1, y el grosor en anchos de ella. `ratio`: alto entre ancho de la caja. */
export function addStroke(item, { points, size, ...rest }, ratio) {
  const wide = item.maskSize ?? 1
  const tall = (item.maskTall ?? 1) / (item.maskBase ?? item.maskTall ?? 1)
  const inside = points.map(([x, y]) => { const [a, b] = spin(x - (item.maskX ?? 0.5), (y - (item.maskY ?? 0.5)) * ratio, -(item.maskAngle ?? 0)); return [r4(a / wide), r4(b / wide / tall)] })
  return [...(item.maskStrokes ?? []), { ...rest, size: r4(size / wide), points: inside }]
}
/** Ajusta el centro y el tamaño de la máscara a lo pintado, sin moverlo: así se gira, se estira y se sigue desde donde toca. */
export function fitStrokes(item, ratio) {
  const kept = (item.maskStrokes ?? []).filter((s) => !s.erase)
  if (!kept.length || MASK_KEYS.some((k) => item.keys?.[k])) return {}
  const edges = kept.flatMap(({ points, size, fill }) => points.map(([x, y]) => [x, y, fill ? 0 : size / 2]))
  const [left, top] = [0, 1].map((k) => Math.min(...edges.map((p) => p[k] - p[2])))
  const [right, bottom] = [0, 1].map((k) => Math.max(...edges.map((p) => p[k] + p[2])))
  const [wide, high] = [Math.max(0.005, right - left), Math.max(0.005, bottom - top)]
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2]
  const tall = (item.maskTall ?? 1) / (item.maskBase ?? item.maskTall ?? 1)
  const [dx, dy] = spin(cx * item.maskSize, cy * item.maskSize * tall, item.maskAngle ?? 0)
  return {
    maskX: r4(item.maskX + dx), maskY: r4(item.maskY + dy / ratio), maskSize: r4(item.maskSize * wide), maskTall: r4((high * tall) / wide), maskBase: r4(high / wide),
    maskStrokes: item.maskStrokes.map((s) => ({ ...s, size: r4(s.size / wide), points: s.points.map(([x, y]) => [r4((x - cx) / wide), r4((y - cy) / wide)]) })),
  }
}

/** El contorno, con el centro de la caja en el origen. */
export function maskPath(item, { w, h }) {
  const width = Math.max(0, item.maskSize ?? 0.6) * w
  const tall = width * (item.maskTall ?? 1)
  const { path } = known.get(item.mask) ?? {}
  const flat = new Path2D()
  ;(path ?? shape(item.mask)?.path ?? shape('rect').path)(flat, width, tall, item.maskRound ?? 0)
  const out = new Path2D()
  out.addPath(flat, new DOMMatrix().translate(((item.maskX ?? 0.5) - 0.5) * w, ((item.maskY ?? 0.5) - 0.5) * h).rotate(item.maskAngle ?? 0))
  return out
}
/** Lo de fuera, para verlo del revés. */
export function outside(path, { w, h }) {
  const out = new Path2D()
  out.rect(-FAR * w, -FAR * h, 2 * FAR * w, 2 * FAR * h)
  out.addPath(path)
  return out
}

/** De un punto del vídeo a la caja del elemento, en partes de ella. `box`: { x, y, w, h, angle } en partes del vídeo; `ratio`: ancho entre alto del vídeo. */
export function intoBox({ x, y }, box, ratio) {
  const a = (-(box.angle ?? 0) * Math.PI) / 180
  const [dx, dy] = [(x - box.x) * ratio, y - box.y]
  return { x: 0.5 + (dx * Math.cos(a) - dy * Math.sin(a)) / (box.w * ratio), y: 0.5 + (dx * Math.sin(a) + dy * Math.cos(a)) / box.h }
}
/** Y al revés. */
export function outOfBox({ x, y }, box, ratio) {
  const a = ((box.angle ?? 0) * Math.PI) / 180
  const [dx, dy] = [(x - 0.5) * box.w * ratio, (y - 0.5) * box.h]
  return { x: box.x + (dx * Math.cos(a) - dy * Math.sin(a)) / ratio, y: box.y + dx * Math.sin(a) + dy * Math.cos(a) }
}

/** Entradas ya hechas. `from`, `to`: segundos entre los que ocurre, en el tiempo de las claves. */
export const REVEALS = [
  { id: 'slide', label: 'Descubrir', values: { mask: 'side', maskX: 0.5, maskY: 0.5, maskAngle: -90, maskSize: 1, maskTall: 1 }, keys: (a, b) => ({ maskX: [[a, 1.02], [b, -0.02]] }) },
  { id: 'open', label: 'Abrir', values: { mask: 'rect', maskX: 0.5, maskY: 0.5, maskAngle: 0 }, keys: (a, b) => ({ maskSize: [[a, 0], [b, 1.02]] }) },
  { id: 'iris', label: 'Círculo', values: { mask: 'circle', maskX: 0.5, maskY: 0.5, maskAngle: 0, maskTall: 1 }, keys: (a, b, ratio) => ({ maskSize: [[a, 0], [b, Math.hypot(1, ratio) * 1.02]] }) },
]
