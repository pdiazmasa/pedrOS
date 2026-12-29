/** Imán del visor: bordes y centros que coinciden. Todo en partes del fotograma; un marco es { x, y, w, h, angle } con x e y en su centro. */
import { frameOf } from './frame'
import { FORMATS } from './model'

export const NEAR = 7 // px de pantalla a los que se nota

/** Lo que ocupa un marco, contando su giro. `ratio`: ancho del fotograma partido por su alto. */
function outline({ x, y, w, h, angle = 0 }, ratio) {
  if (!angle) return { x, y, w, h }
  const [c, s] = [Math.abs(Math.cos((angle * Math.PI) / 180)), Math.abs(Math.sin((angle * Math.PI) / 180))]
  return { x, y, w: w * c + (h * s) / ratio, h: h * c + w * s * ratio }
}

/** A qué se puede pegar `id`: los bordes y el centro del vídeo y de lo que se ve a la vez. Devuelve { box, x, y }, con { centers, edges } en cada eje. */
export function targetsFor(project, id, time) {
  const [a, b] = FORMATS[project.format]
  const ratio = a / b
  const boxes = ['clips', 'overlays', 'texts', 'effects'].flatMap((list) => project[list].filter((i) => i.id !== id).map((i) => frameOf(project, i.id, time))).filter(Boolean).map((f) => outline(f, ratio))
  const all = [{ x: 0.5, y: 0.5, w: 1, h: 1 }, ...boxes]
  // Centro con centro y borde con borde. Los bordes, además, con la mitad del vídeo: para partir la pantalla en dos.
  const axis = (at, size) => ({ centers: all.map((o) => o[at]), edges: [0.5, ...all.flatMap((o) => [o[at] - o[size] / 2, o[at] + o[size] / 2])] })
  return { box: outline(frameOf(project, id, time), ratio), x: axis('x', 'w'), y: axis('y', 'h') }
}

/** Mueve `box` [dx, dy] y lo pega a lo más cercano. `reach`: a qué distancia, en cada eje. Devuelve { dx, dy, lines: { x, y } }. */
export function snapMove({ box, x, y }, [dx, dy], reach) {
  const one = (center, size, targets, delta, limit) => {
    let best = null
    for (const [own, list] of [[center, targets.centers], [center - size / 2, targets.edges], [center + size / 2, targets.edges]]) for (const t of list) { const gap = t - own - delta; if (Math.abs(gap) < Math.min(limit, best ? Math.abs(best.gap) : Infinity)) best = { gap, line: t } }
    return best ? [delta + best.gap, best.line] : [delta, null]
  }
  const [nx, lx] = one(box.x, box.w, x, dx, reach[0])
  const [ny, ly] = one(box.y, box.h, y, dy, reach[1])
  return { dx: nx, dy: ny, lines: { x: lx, y: ly } }
}

/** Crece `box` desde su centro por `factor` y lo pega al borde más cercano. `axes`: qué lados cuentan. Devuelve { factor, lines }. */
export function snapScale({ box, x, y }, factor, view, axes = 'xy') {
  let best = null
  const one = (axis, center, size, targets, pixels) => {
    for (const t of targets.edges) {
      const wanted = Math.abs(t - center) / (size / 2)
      const gap = Math.abs(wanted - factor) * (size / 2) * pixels
      if (wanted > 0.02 && gap < Math.min(NEAR, best?.gap ?? Infinity)) best = { gap, factor: wanted, lines: { x: null, y: null, [axis]: t } }
    }
  }
  if (axes.includes('x')) one('x', box.x, box.w, x, view.width)
  if (axes.includes('y')) one('y', box.y, box.h, y, view.height)
  if (!best) return { factor, lines: { x: null, y: null } }
  // Si al pegarse por un lado también coincide el otro, se enseñan los dos.
  const same = (center, size, targets) => targets.edges.find((t) => Math.abs(Math.abs(t - center) - (size / 2) * best.factor) < 0.001) ?? null
  return { factor: best.factor, lines: { x: best.lines.x ?? (axes.includes('x') ? same(box.x, box.w, x) : null), y: best.lines.y ?? (axes.includes('y') ? same(box.y, box.h, y) : null) } }
}
