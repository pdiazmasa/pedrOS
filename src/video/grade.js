/**
 * Color fino de un clip (`grade`), todo calculado en una tabla que aplica la gráfica (lut.js):
 * - `curves`: { m, r, g, b }: [[entrada, salida], …] de 0 a 1.
 * - `wheels`: { low, mid, high }: [x, y, luz]. x e y, hacia qué color se tira (de -1 a 1, dentro del círculo).
 * - `hues`: { red, orange, … }: [tono, saturación, luz], de -1 a 1: cambia solo ese color.
 */
export const HUES = [['red', 'Rojo', 0], ['orange', 'Naranja', 30], ['yellow', 'Amarillo', 60], ['green', 'Verde', 120], ['cyan', 'Cian', 180], ['blue', 'Azul', 225], ['purple', 'Morado', 275], ['pink', 'Rosa', 325]].map(([id, label, at]) => ({ id, label, at }))
export const WHEELS = [['low', 'Sombras'], ['mid', 'Medios'], ['high', 'Luces']]
export const CHANNELS = [['m', 'Todo', '#ffffff'], ['r', 'Rojo', '#ff453a'], ['g', 'Verde', '#30d158'], ['b', 'Azul', '#0a84ff']]
export const STRAIGHT = [[0, 0], [1, 1]]
const clamp = (v) => Math.min(1, Math.max(0, v))

/** Curva suave que pasa por los puntos y nunca se pasa de ellos (Fritsch-Carlson). */
export function curveOf(points) {
  const list = [...points].sort((a, b) => a[0] - b[0])
  if (list.length < 2) return (x) => x
  const slopes = list.slice(1).map(([x, y], i) => (y - list[i][1]) / Math.max(1e-4, x - list[i][0]))
  const tangent = list.map((_, i) => (i === 0 ? slopes[0] : i === list.length - 1 ? slopes.at(-1) : slopes[i - 1] * slopes[i] <= 0 ? 0 : (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i])))
  return (x) => {
    if (x <= list[0][0]) return list[0][1]
    if (x >= list.at(-1)[0]) return list.at(-1)[1]
    const i = list.findIndex(([at]) => at > x) - 1
    const [[x0, y0], [x1, y1]] = [list[i], list[i + 1]]
    const h = x1 - x0
    const t = (x - x0) / h
    return clamp((1 + 2 * t) * (1 - t) ** 2 * y0 + t * (1 - t) ** 2 * h * tangent[i] + t * t * (3 - 2 * t) * y1 + t * t * (t - 1) * h * tangent[i + 1])
  }
}
const isStraight = (points) => !points || points.every(([x, y]) => Math.abs(x - y) < 0.002)

/** Dirección en la rueda → cuánto se suma a cada canal. */
const push = ([x, y]) => [0, 120, 240].map((a) => { const t = (a * Math.PI) / 180; return x * Math.cos(t) + y * Math.sin(t) })

/** `grade` sin lo que no cambia nada, o undefined. */
export function tidyGrade({ curves = {}, wheels = {}, hues = {} } = {}) {
  const keep = (object, used) => { const left = Object.entries(object).filter(([, v]) => v && used(v)); return left.length ? Object.fromEntries(left) : undefined }
  const next = { curves: keep(curves, (v) => !isStraight(v)), wheels: keep(wheels, (v) => v.some((n) => Math.abs(n) > 0.002)), hues: keep(hues, (v) => v.some((n) => Math.abs(n) > 0.002)) }
  return next.curves || next.wheels || next.hues ? Object.fromEntries(Object.entries(next).filter(([, v]) => v)) : undefined
}

const SIZE = 33
/** La tabla de `grade`. `base(r, g, b)`: color de partida, con su LUT ya puesta. */
export function gradeTable(grade, base) {
  const data = new Float32Array(SIZE ** 3 * 3)
  const curves = Object.fromEntries(CHANNELS.map(([c]) => [c, isStraight(grade.curves?.[c]) ? null : curveOf(grade.curves[c])]))
  const wheel = Object.fromEntries(WHEELS.map(([w]) => { const v = grade.wheels?.[w]; return [w, v ? push(v).map((c) => c * 0.22 + v[2] * 0.35) : null] }))
  const hues = grade.hues ? HUES.map(({ id, at }) => ({ at, change: grade.hues[id] })) : null
  const color = [0, 0, 0]
  let i = 0
  for (let b = 0; b < SIZE; b++) for (let g = 0; g < SIZE; g++) for (let r = 0; r < SIZE; r++) {
    base(r / (SIZE - 1), g / (SIZE - 1), b / (SIZE - 1), color)
    if (hues) turnHue(color, hues)
    for (let c = 0; c < 3; c++) {
      let v = color[c]
      if (wheel.low) v += wheel.low[c] * (1 - v) ** 2
      if (wheel.high) v *= 1 + wheel.high[c] * (0.35 + 0.65 * v)
      if (wheel.mid) v = clamp(v) ** (2 ** (-wheel.mid[c] * 2.2))
      v = clamp(v)
      if (curves.m) v = curves.m(v)
      const own = curves['rgb'[c]]
      data[i++] = own ? own(v) : v
    }
  }
  return { size: SIZE, data }
}

/** Cambia el tono, la fuerza y la luz de los colores que caen cerca de cada uno. Los grises no se tocan. */
function turnHue(color, hues) {
  const [r, g, b] = color
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d < 0.004) return
  const h = ((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360
  // Entre dos colores vecinos se reparte según lo cerca que esté de cada uno.
  let n = hues.findIndex(({ at }) => at > h)
  if (n < 0) n = hues.length
  const [before, after] = [hues[n - 1], hues[n % hues.length]]
  const span = (after.at - before.at + 360) % 360
  const t = ((h - before.at + 360) % 360) / span
  const k = t * t * (3 - 2 * t)
  const [turn, sat, light] = [0, 1, 2].map((i) => (before.change?.[i] ?? 0) * (1 - k) + (after.change?.[i] ?? 0) * k)
  if (!turn && !sat && !light) return
  const much = Math.min(1, d * 5) // lo casi gris, poco
  const hue = (((h + turn * 40 * much) % 360) + 360) % 360
  const strong = d * Math.max(0, 1 + sat * much * (sat > 0 ? 1.2 : 1))
  const middle = clamp((max + min) / 2 + light * 0.3 * much)
  const s = Math.min(strong, 2 * Math.min(middle, 1 - middle) + 0.0001)
  const x = s * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = middle - s / 2
  const [R, G, B] = hue < 60 ? [s, x, 0] : hue < 120 ? [x, s, 0] : hue < 180 ? [0, s, x] : hue < 240 ? [0, x, s] : hue < 300 ? [x, 0, s] : [s, 0, x]
  color[0] = R + m; color[1] = G + m; color[2] = B + m
}

/** Curvas que llevan los colores de unos puntos a los de otros. `from` y `to`: [r…, g…, b…] ordenados, de 0 a 1. */
export function matchCurves(from, to, amount = 0.9) {
  const at = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))]
  return Object.fromEntries(['r', 'g', 'b'].map((c, i) => {
    const points = [[0, 0]]
    for (const q of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      const x = at(from[i], q)
      const y = x + (at(to[i], q) - x) * amount
      const [px, py] = points.at(-1)
      if (x - px > 0.04 && x < 0.97) points.push([Math.round(x * 1000) / 1000, Math.round(Math.max(py, clamp(y)) * 1000) / 1000])
    }
    points.push([1, Math.max(points.at(-1)[1], 1 - Math.max(0, (points.at(-1)[0] - points.at(-1)[1]) * 0.6))])
    return [c, points]
  }))
}
