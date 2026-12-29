/**
 * Formas: un texto sin letras y con `shape`. `size`: ancho, en partes del lado corto del vídeo; `tall`: alto partido por ancho;
 * `hollow`: sin relleno; `round`: esquinas del rectángulo, de 0 a 0.5.
 */
import { newDoodle } from './doodles'

const poly = (...points) => (ctx, w, h) => { points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * w, y * h)); ctx.closePath() }
const around = (count, inner = 0) => {
  const steps = inner ? count * 2 : count
  const raw = Array.from({ length: steps }, (_, i) => { const a = (i / steps) * 2 * Math.PI - Math.PI / 2; const r = inner && i % 2 ? inner : 1; return [Math.cos(a) * r, Math.sin(a) * r] })
  // Que llene su caja.
  const [xs, ys] = [raw.map((p) => p[0]), raw.map((p) => p[1])]
  const [l, t] = [Math.min(...xs), Math.min(...ys)]
  const [w, h] = [Math.max(...xs) - l, Math.max(...ys) - t]
  return poly(...raw.map(([x, y]) => [(x - l) / w - 0.5, (y - t) / h - 0.5]))
}
/** Flecha hacia la derecha. La punta conserva su forma aunque se alargue. */
function arrow(ctx, w, h, both) {
  const [head, half] = [Math.min(h * 0.8, w * (both ? 0.45 : 0.6)), h * 0.17]
  const right = [[w / 2 - head, -half], [w / 2 - head, -h / 2], [w / 2, 0], [w / 2 - head, h / 2], [w / 2 - head, half]]
  const left = both ? right.toReversed().map(([x, y]) => [-x, y]) : [[-w / 2, half], [-w / 2, -half]]
  ;[...right, ...left].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y))
  ctx.closePath()
}
const PLUS = [[-0.17, -0.5], [0.17, -0.5], [0.17, -0.17], [0.5, -0.17], [0.5, 0.17], [0.17, 0.17], [0.17, 0.5], [-0.17, 0.5], [-0.17, 0.17], [-0.5, 0.17], [-0.5, -0.17], [-0.17, -0.17]]
const curve = (count, f) => Array.from({ length: count + 1 }, (_, i) => f(i / count))

/** `path`: el contorno, dentro de una caja de w × h centrada en el origen. `lines`: trazos sueltos, de -0.5 a 0.5, que solo llevan borde. */
export const SHAPES = [
  { id: 'rect', label: 'Rectángulo', tall: 0.6, path: (ctx, w, h, round = 0) => ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * round) },
  { id: 'circle', label: 'Círculo', path: (ctx, w, h) => ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 2 * Math.PI) },
  { id: 'triangle', label: 'Triángulo', tall: 0.87, path: poly([0, -0.5], [0.5, 0.5], [-0.5, 0.5]) },
  { id: 'corner', label: 'Triángulo recto', path: poly([-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]) },
  { id: 'diamond', label: 'Rombo', path: poly([0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]) },
  { id: 'slant', label: 'Paralelogramo', tall: 0.45, path: poly([-0.3, -0.5], [0.5, -0.5], [0.3, 0.5], [-0.5, 0.5]) },
  { id: 'pentagon', label: 'Pentágono', path: around(5) },
  { id: 'hexagon', label: 'Hexágono', tall: 1.15, path: around(6) },
  { id: 'half', label: 'Semicírculo', tall: 0.5, path: (ctx, w, h) => { ctx.ellipse(0, h / 2, w / 2, h, 0, Math.PI, 2 * Math.PI); ctx.closePath() } },
  { id: 'star', label: 'Estrella', path: around(5, 0.45) },
  { id: 'burst', label: 'Estallido', path: around(14, 0.76) },
  { id: 'heart', label: 'Corazón', tall: 0.9, path: (ctx, w, h) => { ctx.moveTo(0, h * 0.5); ctx.bezierCurveTo(-w * 0.2, h * 0.32, -w * 0.5, h * 0.1, -w * 0.5, -h * 0.2); ctx.bezierCurveTo(-w * 0.5, -h * 0.6, -w * 0.1, -h * 0.6, 0, -h * 0.26); ctx.bezierCurveTo(w * 0.1, -h * 0.6, w * 0.5, -h * 0.6, w * 0.5, -h * 0.2); ctx.bezierCurveTo(w * 0.5, h * 0.1, w * 0.2, h * 0.32, 0, h * 0.5); ctx.closePath() } },
  { id: 'arrow', label: 'Flecha', tall: 0.45, path: (ctx, w, h) => arrow(ctx, w, h, false) },
  { id: 'arrows', label: 'Flecha doble', tall: 0.38, path: (ctx, w, h) => arrow(ctx, w, h, true) },
  { id: 'chevron', label: 'Galón', tall: 1.2, path: poly([-0.5, -0.5], [0.05, -0.5], [0.5, 0], [0.05, 0.5], [-0.5, 0.5], [-0.05, 0]) },
  { id: 'line', label: 'Línea', size: 0.6, tall: 0.03, path: (ctx, w, h) => ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2) },
  { id: 'plus', label: 'Más', path: poly(...PLUS) },
  { id: 'cross', label: 'Aspa', path: (ctx, w, h) => { const k = Math.SQRT1_2 / 0.67; poly(...PLUS.map(([x, y]) => [(x - y) * k * 0.707, (x + y) * k * 0.707]))(ctx, w, h) } },
  { id: 'tick', label: 'Correcto', tall: 0.8, path: poly([-0.5, 0.05], [-0.33, -0.16], [-0.12, 0.09], [0.33, -0.5], [0.5, -0.3], [-0.11, 0.5]) },
  { id: 'bubble', label: 'Bocadillo', tall: 0.75, path: (ctx, w, h) => {
    const [l, t, r, b] = [-w / 2, -h / 2, w / 2, h * 0.28]
    const c = Math.min(w, h) * 0.18
    ctx.moveTo(l + c, t); ctx.arcTo(r, t, r, b, c); ctx.arcTo(r, b, l, b, c); ctx.lineTo(-w * 0.08, b); ctx.lineTo(-w * 0.26, h / 2); ctx.lineTo(-w * 0.27, b); ctx.arcTo(l, b, l, t, c); ctx.arcTo(l, t, r, t, c); ctx.closePath()
  } },
  // A mano: para señalar algo del vídeo.
  { id: 'ring', label: 'Rodear', tall: 0.7, lines: [curve(80, (t) => { const a = -2 + t * 7.1; const r = 0.44 + 0.06 * t + 0.012 * Math.sin(a * 3); return [Math.cos(a) * r, Math.sin(a) * r * (1 - 0.05 * t)] })] },
  { id: 'under', label: 'Subrayar', size: 0.5, tall: 0.12, lines: [curve(24, (t) => [t - 0.5, -0.3 + 0.18 * Math.sin(t * 3)]), curve(24, (t) => [0.46 - t * 0.8, 0.45 - 0.3 * Math.sin(t * 2.4)])] },
  { id: 'wave', label: 'Onda', size: 0.5, tall: 0.12, lines: [curve(120, (t) => [t - 0.5, 0.5 * Math.sin(t * 8 * Math.PI)])] },
  { id: 'curl', label: 'Flecha curva', tall: 0.75, lines: [curve(40, (t) => [-0.5 + 0.86 * t, 0.5 - 1.05 * Math.sin(t * 2.5) + 0.38 * t]), [[0.02, 0.1], [0.36, 0.25], [0.5, -0.2]]] },
  { id: 'corners', label: 'Encuadre', tall: 0.65, lines: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [[x * 0.5, y * 0.24], [x * 0.5, y * 0.5], [x * 0.3, y * 0.5]]) },
]
const known = new Map([...SHAPES, { id: 'doodle', label: 'Dibujo', path: () => {} }].map((s) => [s.id, s]))
export const shapeOf = (id) => known.get(id) ?? SHAPES[0]
export const BORDER = { color: '#ffffff', width: 0.012 }

/** Valores de una forma nueva. `kind`: su id, con «:hollow» detrás si es solo el contorno. */
export function newShape(kind) {
  if (kind.startsWith('doodle:')) return newDoodle(kind.slice(7))
  const [id, hollow] = kind.split(':')
  const { size = 0.35, tall = 1, lines } = shapeOf(id)
  return { text: '', shape: id, size, tall, color: '#ffffff', ...((hollow || lines) && { hollow: true, stroke: lines ? { ...BORDER, color: '#ff3b30' } : BORDER }) }
}

/** La dibuja centrada en el origen. `side`: lado corto del vídeo; `part`: cuánto se ha dibujado ya, de 0 a 1. */
export function drawShape(ctx, side, item, part = 1) {
  if (part <= 0) return
  const { path, lines } = shapeOf(item.shape)
  const edge = lines || item.hollow ? (item.stroke ?? BORDER) : item.stroke
  const thick = (edge?.width ?? 0) * side
  const width = item.size * side
  // El borde va por dentro: la forma no crece al ponerlo.
  const [w, h] = [Math.max(1, width - thick), Math.max(1, width * (item.tall ?? 1) - thick)]
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (item.shadow) {
    ctx.shadowColor = item.shadow.color
    ctx.shadowBlur = item.shadow.blur * side * 0.12 * ctx.getTransform().a
    ctx.shadowOffsetY = side * 0.004
  }
  if (lines) {
    const total = lines.reduce((sum, l) => sum + l.length - 1, 0)
    let left = total * part
    ctx.beginPath()
    for (const line of lines) {
      if (left <= 0) break
      const last = Math.min(line.length - 1, left)
      line.slice(0, Math.floor(last) + 1).forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * w, y * h))
      const rest = last - Math.floor(last)
      if (rest) { const [a, b] = [line[Math.floor(last)], line[Math.floor(last) + 1]]; ctx.lineTo((a[0] + (b[0] - a[0]) * rest) * w, (a[1] + (b[1] - a[1]) * rest) * h) }
      left -= line.length - 1
    }
  } else {
    if (part < 1) { ctx.beginPath(); ctx.rect(-width, -side * 40, width * (0.5 + part), side * 80); ctx.clip() }
    ctx.beginPath()
    path(ctx, w, h, item.round)
    if (!item.hollow) {
      ctx.fillStyle = item.color ?? '#ffffff'
      if (item.gradient) { const paint = ctx.createLinearGradient(0, -h / 2, 0, h / 2); paint.addColorStop(0, item.color ?? '#ffffff'); paint.addColorStop(1, item.gradient); ctx.fillStyle = paint }
      ctx.fill()
      ctx.shadowColor = 'transparent'
    }
  }
  if (thick) { ctx.strokeStyle = edge.color; ctx.lineWidth = thick; ctx.stroke() }
}
