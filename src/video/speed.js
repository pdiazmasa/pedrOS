/**
 * Velocidad de un elemento: constante (`speed`) o en curva (`curve`: [[segundo del original, velocidad], …]).
 * Entre dos puntos de la curva la velocidad cambia en línea recta.
 */
export const [SLOWEST, FASTEST] = [0.1, 10]
export const speedOf = (item) => item.speed ?? 1

/** Velocidad en el segundo `s` del original. */
export function speedAt(item, s) {
  const { curve } = item
  if (!curve) return speedOf(item)
  if (s <= curve[0][0]) return curve[0][1]
  for (let i = 1; i < curve.length; i++) {
    const [[s0, v0], [s1, v1]] = [curve[i - 1], curve[i]]
    if (s <= s1) return s1 > s0 ? v0 + ((v1 - v0) * (s - s0)) / (s1 - s0) : v1
  }
  return curve.at(-1)[1]
}

const mirrors = new WeakMap()
/** Un elemento con `reverse` suena y se ve del final al principio. Es lo mismo que leer hacia delante su reflejo: el segundo `s` pasa a ser `in + out - s`. */
export function mirror(item) {
  if (!mirrors.has(item)) {
    const turn = (list) => list?.map(([s, v]) => [item.in + item.out - s, v]).reverse()
    mirrors.set(item, { ...item, reverse: undefined, curve: turn(item.curve), ...(item.keys && { keys: Object.fromEntries(Object.entries(item.keys).map(([k, list]) => [k, turn(list)])) }) })
  }
  return mirrors.get(item)
}

const cache = new WeakMap()
/** La curva entre `in` y `out`, en tramos: { s0, s1, v0, v1, t0, t1 } (s: original; t: montaje). */
function pieces(item) {
  if (cache.has(item)) return cache.get(item)
  const stops = [item.in, ...item.curve.map(([s]) => s).filter((s) => s > item.in && s < item.out), item.out]
  let t = 0
  const list = stops.slice(1).map((s1, i) => {
    const s0 = stops[i]
    const [v0, v1] = [speedAt(item, s0), speedAt(item, s1)]
    const t0 = t
    t += Math.abs(v1 - v0) < 1e-6 ? (s1 - s0) / v0 : ((s1 - s0) * Math.log(v1 / v0)) / (v1 - v0)
    return { s0, s1, v0, v1, t0, t1: t }
  })
  cache.set(item, list)
  return list
}

/** Segundos que ocupa en el montaje. */
export const lengthOf = (item) => item.duration ?? item.hold ?? (item.curve ? pieces(item).at(-1).t1 : (item.out - item.in) / speedOf(item))

/** Segundo del original que toca `offset` segundos después de empezar (también antes de empezar o después de acabar). */
export function sourceFrom(item, offset) {
  if (item.reverse) return item.in + item.out - sourceFrom(mirror(item), offset)
  if (!item.curve) return item.in + offset * speedOf(item)
  const list = pieces(item)
  if (offset <= 0) return item.in + offset * list[0].v0
  const piece = list.find((p) => offset <= p.t1)
  if (!piece) return item.out + (offset - list.at(-1).t1) * list.at(-1).v1
  const { s0, s1, v0, v1, t0 } = piece
  const k = (v1 - v0) / (s1 - s0)
  return Math.abs(k) < 1e-6 ? s0 + (offset - t0) * v0 : s0 + (v0 / k) * (Math.exp(k * (offset - t0)) - 1)
}

/** Lo contrario: cuántos segundos después de empezar suena o se ve el segundo `s` del original. */
export function offsetOf(item, s) {
  if (item.reverse) return offsetOf(mirror(item), item.in + item.out - s)
  if (!item.curve) return (s - item.in) / speedOf(item)
  const list = pieces(item)
  if (s <= item.in) return (s - item.in) / list[0].v0
  const piece = list.find((p) => s <= p.s1)
  if (!piece) return list.at(-1).t1 + (s - item.out) / list.at(-1).v1
  const { s0, s1, v0, v1, t0 } = piece
  const v = v0 + ((v1 - v0) * (s - s0)) / (s1 - s0)
  return t0 + (Math.abs(v1 - v0) < 1e-6 ? (s - s0) / v0 : ((s1 - s0) * Math.log(v / v0)) / (v1 - v0))
}

/** Curvas de partida: [parte del clip de 0 a 1, velocidad]. */
export const CURVES = [
  { id: 'free', label: 'Libre', points: [[0, 1], [0.25, 1], [0.5, 1], [0.75, 1], [1, 1]] },
  { id: 'ramp', label: 'Rampa', points: [[0, 1], [0.35, 1], [0.5, 4], [0.65, 1], [1, 1]] },
  { id: 'hero', label: 'Héroe', points: [[0, 5], [0.3, 5], [0.45, 0.5], [0.6, 0.5], [0.75, 5], [1, 5]] },
  { id: 'bullet', label: 'Bala', points: [[0, 5], [0.38, 5], [0.42, 0.4], [0.7, 0.4], [0.76, 3], [1, 3]] },
  { id: 'jump', label: 'Salto', points: [[0, 1], [0.4, 1], [0.48, 6], [0.52, 6], [0.6, 1], [1, 1]] },
  { id: 'in', label: 'Entrada rápida', points: [[0, 6], [0.35, 1.5], [0.6, 1], [1, 1]] },
  { id: 'out', label: 'Salida rápida', points: [[0, 1], [0.4, 1], [0.65, 1.5], [1, 6]] },
]
export const toCurve = (item, points) => points.map(([p, v]) => [item.in + p * (item.out - item.in), v])
export const toPoints = (item) => {
  const span = item.out - item.in
  const inside = item.curve.filter(([s]) => s > item.in + 0.001 && s < item.out - 0.001).map(([s, v]) => [(s - item.in) / span, v])
  return [[0, speedAt(item, item.in)], ...inside, [1, speedAt(item, item.out)]]
}
