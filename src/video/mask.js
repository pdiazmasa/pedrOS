/**
 * Máscaras: de un clip o una capa solo se ve lo que queda dentro de una forma. Van en el propio elemento, medidas en su caja, así que lo
 * acompañan si se mueve o se gira: `mask` (forma), `maskX` y `maskY` (centro), `maskSize` (ancho), `maskTall` (alto entre ancho), `maskAngle`,
 * `maskRound` (esquinas), `maskSoft` (borde difuminado) y `maskInvert`. Las que son números admiten fotogramas clave.
 */
import { SHAPES } from './shapes'

const FAR = 20 // veces la caja: para las que no tienen fin
const shape = (id) => SHAPES.find((s) => s.id === id)
export const MASKS = [
  { id: 'rect', label: 'Rectángulo' }, { id: 'circle', label: 'Círculo' },
  { id: 'side', label: 'Un lado', path: (p, w) => p.rect(-FAR * w, 0, 2 * FAR * w, FAR * w), endless: true },
  { id: 'band', label: 'Banda', path: (p, w, h) => p.rect(-FAR * w, -h / 2, 2 * FAR * w, h), endless: true },
  ...['heart', 'star', 'triangle', 'diamond', 'hexagon', 'half', 'burst', 'arrow', 'bubble'].map((id) => ({ id, label: shape(id).label })),
]
const known = new Map(MASKS.map((m) => [m.id, m]))
export const MASK_KEYS = ['maskX', 'maskY', 'maskSize', 'maskTall', 'maskAngle', 'maskSoft']
const FIELDS = ['mask', ...MASK_KEYS, 'maskRound', 'maskInvert']

/** Valores de una máscara nueva para una caja de esa proporción (alto entre ancho). */
export const newMask = (id, ratio = 1) => ({ mask: id, maskX: 0.5, maskY: 0.5, maskSize: id === 'rect' || id === 'band' ? 0.6 : 0.6 * Math.min(1, ratio), maskTall: id === 'rect' || id === 'band' ? ratio : shape(id)?.tall ?? 1, maskAngle: 0 })
export const noMask = (item) => { const next = { ...item }; for (const f of FIELDS) delete next[f]; if (next.keys) { next.keys = Object.fromEntries(Object.entries(next.keys).filter(([k]) => !MASK_KEYS.includes(k))); if (!Object.keys(next.keys).length) delete next.keys } return next }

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
