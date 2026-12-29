/**
 * Dibujos a mano animados, para acompañar lo que se cuenta: un texto con `shape: 'doodle'` y `doodle`. `text`: lo que lleva escrito, si lleva algo.
 * Se dibujan al vuelo, sin archivos. Cada uno entra, se mueve y se va solo, dure lo que dure el elemento.
 * El estilo es del proyecto (`project.drawing`), para que todos los de un vídeo sean de la misma mano. Con `parts` es un dibujo inventado para ese vídeo.
 * Unidades: el ancho del dibujo es 1, el centro es el (0, 0) y hacia abajo es positivo. Colores: main, ink, paper y accent.
 */
const EDGE = 0.012 // grosor de la línea oscura
const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = (p) => 1 - (1 - clamp(p)) ** 3
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }
/** Aparece pasándose un poco de tamaño. */
const pop = (t, delay = 0, time = 0.42) => { const p = clamp((t - delay) / time); return p ? Math.max(0, 1 + 2.9 * (p - 1) ** 3 + 1.9 * (p - 1) ** 2) : 0 }
const arc = (n, r, from = 0, to = 2 * Math.PI, ry = r) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (n - (Math.abs(to - from) > 6.28 ? 0 : 1)); return [Math.cos(a) * r, Math.sin(a) * ry] })
const between = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n))

/**
 * Estilos: cómo se dibuja todo. `kind`: ink (borde oscuro), chalk (tiza), neon, cut (papel recortado), flat (sin bordes).
 * `beat`: veces por segundo que se redibuja la línea; `steps`: imágenes por segundo del movimiento (sin él, fluido).
 */
export const LOOKS = [
  { id: 'rotulador', label: 'Rotulador', kind: 'ink', edge: 1, shake: 1, beat: 8, font: 'Permanent Marker', main: '#f2b33d', ink: '#4a0e1a', paper: '#fdf3dc', accent: '#d9293b' },
  { id: 'comic', label: 'Cómic', kind: 'ink', edge: 1.9, shake: 0, beat: 0, font: 'Bangers', drop: true, main: '#ffd60a', ink: '#111111', paper: '#ffffff', accent: '#ff3b30' },
  { id: 'recorte', label: 'Papel recortado', kind: 'cut', edge: 1.7, shake: 0.7, beat: 4, steps: 8, font: 'Lilita One', main: '#ff7a45', ink: '#22333b', paper: '#f4ead5', accent: '#2a9d8f' },
  { id: 'tiza', label: 'Tiza', kind: 'chalk', edge: 0, shake: 1.3, beat: 6, font: 'Londrina Solid', main: '#ffffff', ink: '#ffffff', paper: '#ffffff', accent: '#ffd166' },
  { id: 'neon', label: 'Neón', kind: 'neon', edge: 0, shake: 0, beat: 0, font: 'Righteous', main: '#ff2d95', ink: '#7df9ff', paper: '#7df9ff', accent: '#ffe55c' },
  { id: 'plano', label: 'Limpio', kind: 'flat', edge: 0, shake: 0, beat: 0, font: 'Poppins', main: '#4f7cff', ink: '#14213d', paper: '#ffffff', accent: '#ff5d73' },
]
export const lookOf = (id) => LOOKS.find((l) => l.id === id) ?? LOOKS[0]
const DYES = ['main', 'ink', 'paper', 'accent']
/** El estilo completo: el del proyecto (`project.drawing`: { look, main?, ink?, paper?, accent?, font? }) y, encima, los colores propios del dibujo. */
export function styleFor(drawing, inks) {
  const { look, ...own } = drawing ?? {}
  return { ...lookOf(look), ...Object.fromEntries(Object.entries({ ...own, ...inks }).filter(([, v]) => v)) }
}

/** Lápiz: dibuja las piezas en el estilo que toque. En algunos, la línea tiembla como si se dibujara otra vez varias veces por segundo. */
function pencil(ctx, t, c) {
  const beat = c.beat ? Math.floor(t * c.beat) % 4 : 0
  let seed = 0
  const shaky = (points, much) => { const s = ++seed * 31 + beat * 997; const k = much * c.shake; return k ? points.map(([x, y], i) => [x + (hash(s + i * 2) - 0.5) * k, y + (hash(s + i * 2 + 1) - 0.5) * k]) : points }
  const dye = (color) => (DYES.includes(color) ? c[color] : color)
  const zoom = () => { const m = ctx.getTransform(); return Math.hypot(m.a, m.b) }
  function trace(points, closed, soft) {
    ctx.beginPath()
    const n = points.length
    if (!soft || n < 3) { points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); if (closed) ctx.closePath(); return }
    const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    ctx.moveTo(...(closed ? middle(points[n - 1], points[0]) : points[0]))
    for (let i = 0; i < n - (closed ? 0 : 1); i++) ctx.quadraticCurveTo(...points[i], ...middle(points[i], points[(i + 1) % n]))
    if (closed) ctx.closePath(); else ctx.lineTo(...points[n - 1])
  }
  const stroke = (color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke() }
  const glow = (color, size) => { ctx.shadowColor = color; ctx.shadowBlur = size * zoom() }
  const plain = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0 }
  const under = (width) => { ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 0.022 * zoom(); ctx.shadowOffsetY = 0.012 * zoom(); stroke('#ffffff', width); plain() }
  return {
    /** Figura cerrada. `fill`: main, ink, paper, accent, un color o null; `rim`: borde del color principal por dentro del oscuro; `edge`: grosor del oscuro. */
    blob(points, { fill = 'main', rim = 0, soft = false, edge = EDGE, shake = 0.008 } = {}) {
      const color = fill && dye(fill)
      trace(shaky(points, shake), true, soft)
      if (c.kind === 'chalk' || c.kind === 'neon') {
        if (fill && c.kind === 'chalk') { ctx.save(); const all = ctx.globalAlpha; if (edge) { ctx.globalAlpha = all * 0.42; ctx.fillStyle = '#16211c'; ctx.fill() } ctx.globalAlpha = all * 0.2; ctx.fillStyle = color; ctx.fill(); ctx.restore() }
        if (!edge && !rim) { if (c.kind === 'neon' && fill) { ctx.save(); ctx.globalAlpha *= 0.55; ctx.fillStyle = color; ctx.fill(); ctx.restore() } return }
        const line = rim ? dye('main') : color ?? dye('main')
        if (c.kind === 'neon') { ctx.save(); ctx.globalAlpha *= 0.35; ctx.fillStyle = '#000000'; ctx.fill(); ctx.restore(); glow(line, edge * 4); stroke(line, edge * 1.5); plain(); stroke('#ffffff', edge * 0.45) } else { glow('rgba(0,0,0,0.65)', 0.02); stroke(line, edge * 1.5); plain(); trace(shaky(points, shake * 1.6), true, soft); ctx.save(); ctx.globalAlpha *= 0.6; stroke(line, edge * 0.7); ctx.restore() }
        return
      }
      if (c.kind === 'cut' && edge) under((rim + edge * c.edge) * 2)
      if (c.kind === 'ink' && edge) { if (c.drop) { ctx.save(); ctx.translate(edge * 1.6, edge * 2.2); trace(points, true, soft); stroke(c.ink, (rim + edge * c.edge) * 2); ctx.fillStyle = c.ink; ctx.fill(); ctx.restore(); trace(points, true, soft) } stroke(c.ink, (rim + edge * c.edge) * 2) }
      if (rim) stroke(c.main, rim * 2)
      if (fill) { ctx.fillStyle = color; ctx.fill() }
    },
    /** Trazo. `part`: cuánto se ha dibujado ya. */
    line(points, { color = 'main', width = 0.03, edge = EDGE, soft = true, part = 1, shake = 0.006 } = {}) {
      if (part <= 0) return
      const cut = (list) => list.slice(0, Math.max(2, Math.ceil(list.length * clamp(part))))
      trace(cut(shaky(points, shake)), false, soft)
      const tone = dye(color)
      if (c.kind === 'neon') { glow(tone, width * 1.6); stroke(tone, width * 0.6); plain(); stroke('#ffffff', width * 0.2); return }
      if (c.kind === 'chalk') { glow('rgba(0,0,0,0.65)', 0.02); stroke(tone, width * 0.6); plain(); trace(cut(shaky(points, shake * 2)), false, soft); ctx.save(); ctx.globalAlpha *= 0.55; stroke(tone, width * 0.4); ctx.restore(); return }
      if (edge && c.kind === 'cut') under(width + edge * c.edge * 2)
      if (edge && c.kind === 'ink') stroke(c.ink, width + edge * c.edge * 2)
      stroke(tone, width)
    },
    write(text, size, { color = 'main', edge = size * 0.16, most = Infinity } = {}) {
      if (!text) return
      ctx.font = `700 100px "${c.font}", "Permanent Marker", cursive`
      const k = Math.min(size, most / (ctx.measureText(text).width / 100)) / 100
      ctx.save()
      ctx.scale(k, k)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const wide = (edge / size) * 100
      if (edge && c.kind === 'cut') { ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 8 * zoom(); ctx.shadowOffsetY = 4 * zoom(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = wide * 1.2; ctx.strokeText(text, 0, 0); plain() }
      if (edge && c.kind === 'ink') { ctx.strokeStyle = c.ink; ctx.lineWidth = wide * (c.drop ? 1.3 : 1); if (c.drop) ctx.strokeText(text, 5, 7); ctx.strokeText(text, 0, 0) }
      if (c.kind === 'neon') glow(dye(color), 14)
      if (c.kind === 'chalk') { ctx.strokeStyle = 'rgba(22,33,28,0.6)'; ctx.lineWidth = wide || 12; ctx.strokeText(text, 0, 0) }
      ctx.fillStyle = dye(color)
      ctx.fillText(text, 0, 0)
      ctx.restore()
    },
    at(x, y, scale, angle, draw) {
      if (scale <= 0) return
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.scale(scale, scale)
      draw()
      ctx.restore()
    },
    dot(x, y, r, color = 'ink') { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = dye(color); ctx.fill() },
    ctx, c,
  }
}

/* ── Dibujos inventados para un vídeo ── */
/** De una ruta SVG (M L H V C S Q T A Z, también en minúscula) a listas de puntos: [{ points, closed }]. */
export function pointsOf(path) {
  const tokens = String(path).match(/[MLHVCSQTAZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? []
  const out = []
  let [x, y, sx, sy, hx, hy] = [0, 0, 0, 0, null, null] // punto actual, principio del trazo y tirador anterior
  let [i, command, last] = [0, '', '']
  const next = () => { const n = Number(tokens[i++]); if (!Number.isFinite(n)) throw new Error('la ruta no se entiende'); return n }
  const push = (px, py) => { out.at(-1).points.push([px, py]); x = px; y = py }
  const curve = (f, n = 10) => { for (let k = 1; k <= n; k++) { const [px, py] = f(k / n); out.at(-1).points.push([px, py]) } [x, y] = out.at(-1).points.at(-1) }
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i]) && !/e/i.test(tokens[i])) command = tokens[i++]
    const low = command === command.toLowerCase()
    const [ox, oy] = low ? [x, y] : [0, 0]
    const kind = command.toUpperCase()
    if (kind !== 'M' && !out.length) throw new Error('la ruta tiene que empezar con M')
    if (kind === 'M') { x = ox + next(); y = oy + next(); out.push({ points: [[x, y]], closed: false }); [sx, sy] = [x, y]; command = low ? 'l' : 'L' }
    else if (kind === 'L') push(ox + next(), oy + next())
    else if (kind === 'H') push(ox + next(), y)
    else if (kind === 'V') push(x, oy + next())
    else if (kind === 'Z') { out.at(-1).closed = true; [x, y] = [sx, sy]; if (i < tokens.length && !/m/i.test(tokens[i])) out.push({ points: [[x, y]], closed: false }) }
    else if (kind === 'C' || kind === 'S') {
      const [x0, y0] = [x, y]
      const [ax, ay] = kind === 'C' ? [ox + next(), oy + next()] : /[CS]/.test(last) ? [2 * x - hx, 2 * y - hy] : [x, y]
      const [bx, by, ex, ey] = [ox + next(), oy + next(), ox + next(), oy + next()]
      curve((u) => { const v = 1 - u; return [v ** 3 * x0 + 3 * v * v * u * ax + 3 * v * u * u * bx + u ** 3 * ex, v ** 3 * y0 + 3 * v * v * u * ay + 3 * v * u * u * by + u ** 3 * ey] })
      ;[hx, hy] = [bx, by]
    } else if (kind === 'Q' || kind === 'T') {
      const [x0, y0] = [x, y]
      const [ax, ay] = kind === 'Q' ? [ox + next(), oy + next()] : /[QT]/.test(last) ? [2 * x - hx, 2 * y - hy] : [x, y]
      const [ex, ey] = [ox + next(), oy + next()]
      curve((u) => { const v = 1 - u; return [v * v * x0 + 2 * v * u * ax + u * u * ex, v * v * y0 + 2 * v * u * ay + u * u * ey] })
      ;[hx, hy] = [ax, ay]
    } else if (kind === 'A') {
      let [rx, ry] = [Math.abs(next()), Math.abs(next())]
      const [tilt, large, sweep] = [next() * (Math.PI / 180), next(), next()]
      const [ex, ey] = [ox + next(), oy + next()]
      const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)]
      const [mx, my] = [(cos * (x - ex) + sin * (y - ey)) / 2, (-sin * (x - ex) + cos * (y - ey)) / 2]
      if (!rx || !ry || (!mx && !my)) push(ex, ey)
      else {
        const grow = Math.max(1, Math.sqrt((mx / rx) ** 2 + (my / ry) ** 2))
        rx *= grow; ry *= grow
        const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 / ((rx * my) ** 2 + (ry * mx) ** 2) - 1))
        const [qx, qy] = [(k * rx * my) / ry, (-k * ry * mx) / rx]
        const [cx, cy] = [cos * qx - sin * qy + (x + ex) / 2, sin * qx + cos * qy + (y + ey) / 2]
        const from = Math.atan2((my - qy) / ry, (mx - qx) / rx)
        let turn = Math.atan2((-my - qy) / ry, (-mx - qx) / rx) - from
        if (sweep && turn < 0) turn += 2 * Math.PI
        if (!sweep && turn > 0) turn -= 2 * Math.PI
        curve((u) => { const a = from + turn * u; return [cx + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin, cy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos] }, Math.max(6, Math.ceil(Math.abs(turn) * 5)))
      }
    } else throw new Error('la ruta no se entiende')
    last = kind
  }
  return out.filter((l) => l.points.length > 1)
}
export const MOVES = ['quieto', 'balanceo', 'flota', 'late', 'gira', 'tiembla', 'sube', 'parpadea', 'crece', 'cruza', 'llega']
const shapes = new WeakMap() // pieza → sus puntos
/**
 * Dibuja las piezas de `item.parts` sobre un lienzo de 100 de ancho y 100 × tall de alto. Cada una: ruta (SVG) o circulo [x, y, r] o texto y pos [x, y];
 * color, trazo (grosor: solo línea), mover, eje [x, y], espera (s), vel, letra (tamaño), trazar (se dibuja sola).
 */
function drawParts(p, t, last, item) {
  const high = (item.tall ?? 1) * 100
  for (const part of item.parts ?? []) {
    const begun = t - (part.espera ?? 0)
    if (begun <= 0) continue
    if (!shapes.has(part)) {
      const lines = part.ruta ? pointsOf(part.ruta) : part.circulo ? [{ points: arc(18, part.circulo[2]).map(([x, y]) => [x + part.circulo[0], y + part.circulo[1]]), closed: true, soft: true }] : []
      const all = lines.flatMap((l) => l.points)
      const [xs, ys] = [all.map((q) => q[0]), all.map((q) => q[1])]
      shapes.set(part, { lines, middle: part.eje ?? part.pos ?? (all.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [50, high / 2]) })
    }
    const { lines, middle: [mx, my] } = shapes.get(part)
    const speed = part.vel ?? 1
    const w = begun * speed
    let [dx, dy, scale, angle, alpha] = [0, 0, part.trazar ? 1 : pop(begun), 0, 1]
    switch (part.mover) {
      case 'balanceo': angle = Math.sin(w * 3) * 0.16; break
      case 'flota': dy = Math.sin(w * 2.4) * 2.4; break
      case 'late': scale *= 1 + 0.12 * Math.max(0, Math.sin(w * 6)) ** 2; break
      case 'gira': angle = w * 2; break
      case 'tiembla': angle = Math.sin(w * 45) * 0.06; break
      case 'sube': { const u = (w * 0.45) % 1; dy = -u * 40; alpha = Math.sin(u * Math.PI); break }
      case 'parpadea': alpha = Math.sin(w * 7) > -0.2 ? 1 : 0.15; break
      case 'crece': scale = ease(begun / Math.max(0.3, (last - (part.espera ?? 0)) * 0.7)); break
      case 'cruza': dx = (ease(begun / Math.max(0.4, last * 0.75)) - 0.5) * 100; break
      case 'llega': dx = (mx < 50 ? -1 : 1) * (1 - ease(begun * speed / 1.3)) * 60; dy = -Math.abs(Math.sin(begun * speed * 9)) * 2 * clamp(1.3 - begun * speed); scale = 1; alpha = clamp(begun * 5); break
      default:
    }
    p.ctx.save()
    p.ctx.globalAlpha *= alpha
    p.at((mx + dx - 50) / 100, (my + dy - high / 2) / 100, scale, angle, () => {
      if (part.texto !== undefined) p.write(part.usar && item.text ? item.text : part.texto, (part.letra ?? 16) / 100, { color: part.color ?? 'main', most: (part.ancho ?? 100) / 100 })
      for (const { points, closed, soft } of lines) {
        const local = points.map(([x, y]) => [(x - mx) / 100, (y - my) / 100])
        if (closed && !part.trazo) p.blob(local, { fill: part.color === 'none' ? null : part.color ?? 'main', soft })
        else p.line(closed ? [...local, local[0]] : local, { color: part.color ?? 'main', width: (part.trazo ?? 3) / 100, soft: false, part: part.trazar ? begun / (part.trazar === true ? 0.6 : part.trazar) : 1 })
      }
    })
    p.ctx.restore()
  }
}

/* ── Piezas que se repiten ── */
const SPARK = [0, 1, 2, 3].flatMap((i) => { const a = (i * Math.PI) / 2 - Math.PI / 2; return [[Math.cos(a), Math.sin(a)], [Math.cos(a + 0.5) * 0.45, Math.sin(a + 0.5) * 0.45], [Math.cos(a + 1.07) * 0.45, Math.sin(a + 1.07) * 0.45]] })
const spark = (p, r, k = 1) => p.blob(SPARK.map(([x, y]) => [x * r, y * r]), { edge: Math.min(EDGE, r * 0.16) * k, shake: r * 0.08 })
const HEART = between(26, (u) => { const a = u * 2 * Math.PI; return [0.53 * Math.sin(a) ** 3, -(0.42 * Math.cos(a) - 0.16 * Math.cos(2 * a) - 0.06 * Math.cos(3 * a) - 0.03 * Math.cos(4 * a))] }).slice(0, -1)
const SUITS = [
  HEART,
  [[0, -0.55], [0.36, 0], [0, 0.55], [-0.36, 0]],
  [...HEART.map(([x, y]) => [x * 0.95, -y * 0.8 - 0.08]).slice(1), [-0.05, 0.3], [-0.2, 0.55], [0.2, 0.55], [0.05, 0.3]],
]
function suit(p, kind, r) {
  const e = { edge: 0.05, shake: 0.03 }
  p.at(0, 0, r, 0, () => {
    if (kind === 0) p.blob(HEART, { ...e, soft: true })
    else if (kind === 1) p.blob(SUITS[1], e)
    else {
      p.blob([[-0.05, 0.1], [0.05, 0.1], [0.2, 0.55], [-0.2, 0.55]], e)
      if (kind === 2) p.blob(HEART.map(([x, y]) => [x * 0.95, -y * 0.8 - 0.08]), { ...e, soft: true })
      else for (const [x, y] of [[-0.25, 0.1], [0.25, 0.1], [0, -0.27]]) p.at(x, y, 1, 0, () => p.blob(arc(10, 0.25), { ...e, soft: true }))
    }
  })
}
const person = (p, k) => { p.blob([[-0.5, 0.75], [-0.46, 0.2], [-0.2, 0.02], [0.2, 0.02], [0.46, 0.2], [0.5, 0.75]].map(([x, y]) => [x * k, y * k])); p.at(0, -0.24 * k, 1, 0, () => p.blob(arc(12, 0.27 * k), { soft: true })) }
const clockFace = (p, r) => {
  for (const s of [-1, 1]) p.at(s * r * 0.62, -r * 0.95, 1, s * 0.5, () => p.blob(arc(10, r * 0.34, 0, 2 * Math.PI, r * 0.25), { soft: true }))
  p.blob(arc(20, r), { fill: 'paper', rim: r * 0.09, soft: true })
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; p.line([[Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82], [Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9]], { color: 'ink', width: r * 0.05, edge: 0, soft: false }) }
}
const hand = (p, angle, length, width) => p.line([[0, 0], [Math.sin(angle) * length, -Math.cos(angle) * length]], { color: 'ink', width, edge: 0, soft: false, shake: 0.004 })
const caption = (p, text, y, t, delay = 0.25, size = 0.2) => p.at(0, y, pop(t, delay), -0.05, () => p.write(text, size, { most: 1 }))

/**
 * { id, label, group, size: ancho en partes del lado corto, tall: alto partido por ancho, last: segundos que suele durar, text?: lo escrito, hint?: qué se puede escribir }
 */
export const DOODLES = [
  // Magia
  { id: 'estrellas', label: 'Estrellitas', group: 'Magia', size: 0.7, tall: 0.62, last: 3, draw(p, t) {
    [[-0.38, -0.2, 0.1], [0.3, -0.16, 0.07], [-0.35, 0.22, 0.05], [0.28, 0.24, 0.055], [0.02, -0.24, 0.045], [0.42, 0.06, 0.04]].forEach(([x, y, r], i) => p.at(x, y, pop(t, i * 0.12) * (0.8 + 0.22 * Math.sin(t * 4 + i * 2)), Math.sin(t * 1.6 + i) * 0.35, () => spark(p, r)))
  } },
  { id: 'varita', label: 'Varita', group: 'Magia', size: 0.5, tall: 1.05, last: 3, draw(p, t) {
    const swing = Math.sin(t * 3.4) * 0.4
    const tip = (time) => { const a = Math.sin(time * 3.4) * 0.4 + 0.25; return [0.1 + Math.sin(a) * 0.62, 0.42 - Math.cos(a) * 0.62] }
    for (let i = 7; i > 0; i--) { const [x, y] = tip(t - i * 0.075); p.at(x, y - 0.03, clamp(t * 4 - i * 0.3) * (1 - i / 9), i, () => spark(p, 0.075)) }
    p.at(0.1, 0.42, pop(t), swing + 0.25, () => {
      p.blob([[-0.045, 0.06], [0.045, 0.06], [0.036, -0.62], [-0.036, -0.62]], { fill: 'ink', rim: 0.013 })
      p.blob([[-0.037, -0.46], [0.037, -0.46], [0.035, -0.62], [-0.035, -0.62]], { fill: '#ffffff', edge: 0 })
    })
    p.at(...tip(t), pop(t, 0.2) * (0.85 + 0.2 * Math.sin(t * 11)), t * 2, () => spark(p, 0.11))
  } },
  { id: 'cartas', label: 'Palos de la baraja', group: 'Magia', size: 1.2, tall: 0.45, last: 3, draw(p, t, last) {
    for (let i = 0; i < 9; i++) {
      const u = (t / last) * 1.9 - i * 0.105
      if (u <= 0 || u >= 1) continue
      p.at(u - 0.5, 0.16 - Math.sin(u * Math.PI) * 0.3 + (i % 2) * 0.03, Math.min(1, u * 8, (1 - u) * 8), Math.sin(t * 3 + i) * 0.3, () => suit(p, i % 4, 0.085 + 0.03 * hash(i)))
    }
  } },
  { id: 'confeti', label: 'Estallido mágico', group: 'Magia', size: 0.9, tall: 0.75, last: 1.6, draw(p, t, last) {
    const go = ease(t / (last * 0.8))
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI; const r = 0.1 + go * 0.36; p.at(Math.cos(a) * r, Math.sin(a) * r * 0.82, Math.min(1, t * 8) * (1 - go ** 4 * 0.8), t * 3 + i, () => (i % 3 ? spark(p, 0.036) : suit(p, i % 4, 0.075))) }
  } },
  { id: 'destello', label: 'Destello', group: 'Magia', size: 0.35, tall: 1, last: 1.5, draw(p, t) {
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; const [r, far] = [0.24 + 0.04 * Math.sin(t * 9), i % 2 ? 0.4 : 0.47]; p.line([[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * far, Math.sin(a) * far]], { width: 0.028, part: 1, soft: false, shake: 0.012, edge: 0.012 * Math.min(1, t * 5) }) }
    for (const [i, a] of [0.7, 2.6, 5].entries()) p.at(Math.cos(a) * 0.38, Math.sin(a) * 0.38, pop(t, 0.1 + i * 0.08), t, () => spark(p, 0.06))
  } },
  { id: 'chistera', label: 'Chistera', group: 'Magia', size: 0.35, tall: 1.15, last: 3, draw(p, t) {
    for (let i = 0; i < 6; i++) { const u = (t * 0.55 + i / 6) % 1; if (t > 0.35) p.at((hash(i) - 0.5) * 0.7 * u, 0 - u * 0.52, Math.sin(u * Math.PI), u * 3 + i, () => (i % 2 ? spark(p, 0.07) : suit(p, i % 4, 0.14))) }
    p.at(0, 0.34, pop(t), Math.sin(t * 5) * 0.03, () => {
      p.blob([[-0.25, 0.1], [-0.29, -0.3], [0.29, -0.3], [0.25, 0.1]], { fill: 'ink', rim: 0.016 })
      p.blob([[-0.258, 0.03], [-0.27, -0.07], [0.27, -0.07], [0.258, 0.03]], { fill: 'accent', edge: 0 })
      p.at(0, -0.3, 1, 0, () => p.blob(arc(16, 0.29, 0, 2 * Math.PI, 0.05), { fill: 'ink', rim: 0.014, soft: true }))
      p.at(0, 0.12, 1, 0, () => p.blob(arc(16, 0.43, 0, 2 * Math.PI, 0.075), { fill: 'ink', rim: 0.016, soft: true }))
    })
  } },
  // Contar algo
  { id: 'reloj', label: 'Reloj', group: 'Para explicar', size: 0.24, tall: 1.12, last: 3, text: '', hint: 'La hora a la que llega, por ejemplo 10:20', draw(p, t, last, text) {
    const [h, m] = /^(\d{1,2})[:.](\d{2})$/.exec(text.trim())?.slice(1).map(Number) ?? [10, 10]
    const end = h * 60 + m
    const now = end - (1 - ease(t / Math.min(1.6, last * 0.6))) * 200
    p.at(0, 0.06, pop(t), Math.sin(t * 30) * 0.05 * clamp(1.4 - Math.abs(t - 1.8) * 3), () => { clockFace(p, 0.41); hand(p, (now / 720) * 2 * Math.PI, 0.2, 0.045); hand(p, (now / 60) * 2 * Math.PI, 0.3, 0.03); p.dot(0, 0, 0.03) })
  } },
  { id: 'despertador', label: 'Despertador', group: 'Para explicar', size: 0.34, tall: 0.95, last: 2.5, draw(p, t) {
    const ring = t > 0.5 ? Math.sin(t * 55) * 0.09 : 0
    if (t > 0.5) for (let i = 0; i < 9; i++) { const a = (i / 9) * 2 * Math.PI + 0.2; const r = 0.36 + 0.03 * Math.sin(t * 25 + i); p.line([[Math.cos(a) * r, 0.05 + Math.sin(a) * r], [Math.cos(a) * (r + 0.09), 0.05 + Math.sin(a) * (r + 0.09)]], { width: 0.022, soft: false }) }
    p.at(0, 0.05, pop(t), ring, () => { clockFace(p, 0.25); hand(p, 3.67, 0.12, 0.028); hand(p, 0, 0.19, 0.02); p.dot(0, 0, 0.02) })
  } },
  { id: 'calendario', label: 'Calendario', group: 'Para explicar', size: 0.32, tall: 1.05, last: 3.5, text: '¡HOY!', hint: 'Lo que se escribe encima', draw(p, t, last, text) {
    p.at(0, 0, pop(t), -0.02, () => {
      p.blob([[-0.43, -0.36], [0.43, -0.38], [0.45, 0.46], [-0.42, 0.45]], { fill: 'paper', rim: 0.012 })
      p.blob([[-0.43, -0.36], [0.43, -0.38], [0.435, -0.16], [-0.43, -0.14]], { fill: 'ink', edge: 0 })
      for (const x of [-0.22, 0.2]) p.line([[x, -0.5], [x, -0.3]], { width: 0.045, soft: false })
      for (let i = 0; i < 12; i++) p.line([[-0.3 + (i % 4) * 0.19, -0.03 + Math.floor(i / 4) * 0.17], [-0.25 + (i % 4) * 0.19, -0.03 + Math.floor(i / 4) * 0.17]], { color: 'ink', width: 0.016, edge: 0, soft: false })
      p.line(between(50, (u) => { const a = -2 + u * 7; const r = 1 + u * 0.06; return [Math.cos(a) * 0.32 * r, 0.14 + Math.sin(a) * 0.21 * r] }), { color: 'accent', width: 0.036, edge: 0, part: (t - 0.45) / 0.6 })
    })
    p.at(0, 0.14, pop(t, 1), -0.08, () => p.write(text, 0.24, { most: 0.72 }))
  } },
  { id: 'lista', label: 'Lista de tareas', group: 'Para explicar', size: 0.36, tall: 1.1, last: 4, text: 'RECADOS', hint: 'El título de la lista', draw(p, t, last, text) {
    p.at(0, 0, pop(t), 0.03, () => {
      p.blob([[-0.44, -0.5], [0.33, -0.53], [0.45, -0.42], [0.47, 0.46], [0.38, 0.53], [-0.42, 0.53]], { fill: 'paper' })
      p.at(0, -0.34, 1, -0.05, () => p.write(text, 0.18, { color: 'ink', edge: 0, most: 0.74 }))
      const gap = Math.min(0.55, Math.max(0.2, (last - 1.2) / 3))
      ;[-0.1, 0.13, 0.36].forEach((y, i) => {
        p.blob([[-0.36, y - 0.065], [-0.23, y - 0.065], [-0.23, y + 0.065], [-0.36, y + 0.065]], { fill: '#ffffff' })
        p.line(between(12, (u) => [-0.13 + u * 0.5, y + 0.012 * Math.sin(u * 9 + i)]), { color: 'ink', width: 0.022, edge: 0 })
        p.line([[-0.35, y - 0.02], [-0.32, y + 0.012], [-0.29, y + 0.045], [-0.25, y - 0.03], [-0.19, y - 0.11]], { width: 0.034, soft: false, part: (t - 0.6 - i * gap) / 0.18 })
      })
    })
  } },
  { id: 'idea', label: 'Bombilla', group: 'Para explicar', size: 0.26, tall: 1.2, last: 2.5, draw(p, t) {
    const on = t > 0.55
    if (on) for (let i = 0; i < 8; i++) { const a = Math.PI * 0.8 + (i / 7) * Math.PI * 1.4; const r = 0.42 + 0.025 * Math.sin(t * 12 + i); p.line([[Math.cos(a) * r, -0.1 + Math.sin(a) * r], [Math.cos(a) * (r + 0.1), -0.1 + Math.sin(a) * (r + 0.1)]], { width: 0.03, soft: false, part: 1 }) }
    p.at(0, 0, pop(t) * (on ? 1 + 0.08 * Math.max(0, 1 - (t - 0.55) * 4) : 1), Math.sin(t * 4) * 0.04, () => {
      p.blob([[-0.1, 0.48], [0.1, 0.48], [0.12, 0.22], [-0.12, 0.22]], { fill: 'ink', rim: 0.014 })
      p.blob([...arc(18, 0.31, Math.PI * 0.72, Math.PI * 2.28).map(([x, y]) => [x, y - 0.1]), [0.13, 0.26], [-0.13, 0.26]], { fill: on ? 'main' : 'paper', rim: on ? 0 : 0.014 })
      p.line([[-0.08, 0.2], [-0.1, -0.05], [-0.04, 0.02], [0, -0.06], [0.04, 0.02], [0.1, -0.05], [0.08, 0.2]], { color: on ? 'paper' : 'ink', width: 0.022, edge: 0, soft: false })
    })
  } },
  { id: 'lupa', label: 'Lupa', group: 'Para explicar', size: 0.36, tall: 1.05, last: 3, text: 'BÚSCALO', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    const [x, y] = [Math.sin(t * 1.7) * 0.09, Math.sin(t * 2.6) * 0.05 - 0.14]
    p.at(x, y, pop(t), 0, () => {
      p.line([[0.17, 0.17], [0.38, 0.38]], { width: 0.075, soft: false })
      p.blob(arc(18, 0.23), { fill: 'paper', rim: 0.035, soft: true })
      p.at(0, 0, pop(t, 0.8), t, () => spark(p, 0.11))
    })
    caption(p, text, 0.42, t, 0.3)
  } },
  { id: 'arena', label: 'Reloj de arena', group: 'Para explicar', size: 0.32, tall: 1.2, last: 3.5, text: 'SIN PRISA', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    const gone = clamp(t / last)
    p.at(0, -0.13, pop(t), Math.sin(t * 2) * 0.03, () => {
      const glass = [[-0.21, -0.38], [0.21, -0.38], [0.17, -0.16], [0.045, 0], [0.17, 0.16], [0.21, 0.38], [-0.21, 0.38], [-0.17, 0.16], [-0.045, 0], [-0.17, -0.16]]
      p.blob(glass, { fill: 'paper', rim: 0.018 })
      const top = -0.32 + gone * 0.26
      const wide = (y) => 0.2 * clamp(Math.abs(y) / 0.36) + 0.01
      p.blob([[-wide(top), top], [wide(top), top], [0.02, -0.02], [-0.02, -0.02]], { edge: 0, shake: 0.004 })
      const low = 0.36 - gone * 0.24
      p.blob([[-0.19, 0.37], [0.19, 0.37], [0.1, (low + 0.37) / 2], [0, low], [-0.1, (low + 0.37) / 2]], { edge: 0, shake: 0.004 })
      if (gone < 0.97) p.line([[0, 0], [0, 0.35]], { width: 0.014, edge: 0, soft: false })
      for (const y of [-0.4, 0.4]) p.line([[-0.27, y], [0.27, y]], { width: 0.045, soft: false })
    })
    caption(p, text, 0.5, t, 0.3)
  } },
  { id: 'nube', label: 'Nube con lluvia', group: 'Para explicar', size: 0.5, tall: 1.05, last: 3.5, text: '¿LLOVERÁ?', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    for (let i = 0; i < 14; i++) { const u = (t * 0.9 + hash(i * 3)) % 1; const x = -0.33 + (i % 7) * 0.11 - u * 0.05; if (t > 0.35) p.line([[x, 0.02 + u * 0.3], [x - 0.012, 0.07 + u * 0.3]], { color: '#ffffff', width: 0.014, edge: 0.007 * Math.sin(u * Math.PI), soft: false }) }
    p.at(Math.sin(t * 1.3) * 0.015, -0.24, pop(t), 0, () => {
      p.blob([[-0.44, 0.1], [-0.47, -0.02], [-0.37, -0.1], [-0.33, -0.2], [-0.2, -0.22], [-0.12, -0.31], [0.05, -0.33], [0.16, -0.24], [0.3, -0.2], [0.35, -0.1], [0.46, -0.03], [0.45, 0.1], [0.32, 0.16], [0.18, 0.14], [0.02, 0.19], [-0.15, 0.15], [-0.32, 0.17]], { fill: 'paper', rim: 0.013, soft: true })
      const blink = t % 2.4 > 2.28 ? 0.15 : 1
      for (const x of [-0.07, 0.07]) p.at(x, -0.03, 1, 0, () => { p.ctx.scale(1, blink); p.dot(0, 0, 0.02) })
    })
    caption(p, text, 0.44, t, 0.4, 0.17)
  } },
  { id: 'camino', label: 'De un sitio a otro', group: 'Para explicar', size: 1.3, tall: 0.24, last: 4, text: '¡A COMER!', hint: 'Lo que pone al llegar', draw(p, t, last, text) {
    const road = (u) => [-0.38 + u * 0.76, -0.03 - Math.abs(Math.sin(u * 3 * Math.PI)) * 0.045]
    const go = ease((t - 0.5) / Math.max(0.6, last - 1.6)) * 0.94
    p.at(-0.45, -0.02, pop(t), 0, () => { p.blob([[-0.035, 0.035], [-0.035, -0.012], [0, -0.05], [0.035, -0.012], [0.035, 0.035]], { fill: 'paper', rim: 0.004, edge: 0.004, shake: 0.003 }); p.blob([[-0.011, 0.035], [-0.011, 0.005], [0.011, 0.005], [0.011, 0.035]], { edge: 0.003, shake: 0.002 }) })
    p.at(0.45, -0.02, pop(t, 0.2), 0, () => { p.blob(arc(14, 0.034), { fill: 'paper', rim: 0.007, edge: 0.004, soft: true, shake: 0.003 }); p.blob(arc(12, 0.016), { edge: 0.003, soft: true, shake: 0.002 }) })
    for (let i = 0; i < 26; i++) { const u = i / 26; if (u < go) p.line([road(u), road(u + 0.02)], { width: 0.006, edge: 0.003, soft: false, shake: 0.002 }) }
    const [x, y] = road(go)
    p.at(x, y - 0.018, pop(t, 0.35), Math.sin(t * 14) * 0.05 * (go < 0.93 ? 1 : 0), () => {
      p.blob([[-0.036, 0.008], [-0.034, -0.01], [-0.018, -0.013], [-0.01, -0.03], [0.014, -0.03], [0.022, -0.012], [0.036, -0.008], [0.036, 0.008]], { edge: 0.004, shake: 0.002 })
      for (const w of [-0.02, 0.02]) p.dot(w, 0.01, 0.0085)
    })
    p.at(0.4, 0.075, pop(t, Math.max(0.8, last - 1.15)), -0.05, () => p.write(text, 0.05, { most: 0.2 }))
  } },
  { id: 'preguntas', label: 'Interrogantes', group: 'Para explicar', size: 0.75, tall: 0.5, last: 3, draw(p, t) {
    [[-0.4, 0.08], [-0.24, -0.04], [-0.03, -0.12], [0.18, 0], [0.38, -0.1], [-0.12, 0.16], [0.3, 0.17]].forEach(([x, y], i) => p.at(x, y + Math.sin(t * 2.4 + i * 1.7) * 0.018, pop(t, i * 0.14), Math.sin(t * 2 + i) * 0.2, () => p.write('?', 0.15)))
  } },
  { id: 'bocadillo', label: 'Bocadillo', group: 'Para explicar', size: 0.32, tall: 0.75, last: 2.5, text: 'JAJA', hint: 'Lo que dice', draw(p, t, last, text) {
    p.at(0, 0, pop(t), Math.sin(t * 3) * 0.03, () => {
      p.blob([...arc(22, 0.46, 2.35, 8.0, 0.27).map(([x, y]) => [x, y - 0.06]), [-0.33, 0.34]], { fill: 'paper', rim: 0.016 })
      p.at(0, -0.06, 1, 0, () => p.write(text, 0.24, { color: 'ink', edge: 0, most: 0.72 }))
    })
  } },
  { id: 'termometro', label: 'Medidor', group: 'Para explicar', size: 0.24, tall: 1.9, last: 3.5, text: 'ADRENALINA', hint: 'Lo que mide', draw(p, t, last, text) {
    const fill = ease((t - 0.4) / Math.min(1.8, last * 0.6))
    p.at(0.18 + (fill > 0.97 ? Math.sin(t * 60) * 0.012 : 0), 0.06, pop(t), 0.02, () => {
      p.blob([[-0.13, 0.76], [-0.13, -0.6], [-0.08, -0.68], [0.08, -0.68], [0.13, -0.6], [0.13, 0.76], [0.08, 0.83], [-0.08, 0.83]], { fill: 'ink', rim: 0.035 })
      const top = 0.76 - fill * 1.34
      p.blob([[-0.085, 0.76], [-0.085, top], [0.085, top], [0.085, 0.76]], { fill: 'accent', edge: 0 })
      for (let i = 0; i < 6; i++) p.line([[0.2, 0.62 - i * 0.23], [0.28, 0.62 - i * 0.23]], { width: 0.026, soft: false })
    })
    p.at(-0.2, 0.1, pop(t, 0.2), -Math.PI / 2, () => p.write(text, 0.2, { most: 1.4 }))
    p.at(0.18, -0.82, pop(t, 0.4 + Math.min(1.8, last * 0.6)), -0.08, () => p.write('MAX', 0.24))
  } },
  // Señalar
  { id: 'rodeo', label: 'Rodear', group: 'Para señalar', size: 0.6, tall: 0.65, last: 2.5, draw(p, t) {
    for (const [k, r] of [[0, 0.46], [1, 0.43]]) p.line(between(70, (u) => { const a = -2.2 + u * 6.7; return [Math.cos(a) * (r + 0.02 * Math.sin(a * 3)), Math.sin(a) * (r + 0.015 * Math.cos(a * 2)) * 0.62] }), { width: 0.013, edge: 0.007, part: (t - k * 0.12) / 0.55 })
  } },
  { id: 'subrayado', label: 'Subrayar', group: 'Para señalar', size: 0.8, tall: 0.09, last: 2.5, draw(p, t) {
    p.line(between(60, (u) => [-0.48 + u * 0.96, -0.012 + 0.009 * Math.sin(u * 17)]), { width: 0.011, edge: 0.006, part: t / 0.4 })
    p.line(between(60, (u) => [-0.4 + u * 0.86, 0.018 - 0.008 * Math.sin(u * 15)]), { width: 0.011, edge: 0.006, part: (t - 0.3) / 0.35 })
  } },
  { id: 'flecha', label: 'Flecha', group: 'Para señalar', size: 0.36, tall: 0.75, last: 2.5, draw(p, t) {
    const nudge = t > 0.6 ? Math.sin(t * 7) * 0.025 : 0
    p.at(nudge, nudge * 0.6, 1, 0, () => {
      p.line(between(30, (u) => [-0.42 + u * 0.8, 0.2 - Math.sin(u * 2.6) * 0.45 + u * 0.28]), { width: 0.05, part: t / 0.35 })
      if (t > 0.3) p.line([[0.12, 0.2], [0.25, 0.235], [0.39, 0.265], [0.38, 0.12], [0.37, -0.03]], { width: 0.05, soft: false, part: (t - 0.3) / 0.2 })
    })
  } },
  { id: 'ojo', label: '¡Ojo!', group: 'Para señalar', size: 0.32, tall: 0.95, last: 2.2, text: '¡OJO!', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    p.at(0, -0.12, pop(t), Math.sin(t * 22) * 0.05 * clamp(1.2 - t), () => { p.blob([[0, -0.32], [0.35, 0.28], [-0.35, 0.28]], { rim: 0.02 }); p.line([[0, -0.12], [0, 0.07]], { color: 'ink', width: 0.06, edge: 0, soft: false }); p.dot(0, 0.18, 0.035) })
    caption(p, text, 0.38, t, 0.2, 0.22)
  } },
  // Celebrar y sentir
  { id: 'trofeo', label: 'Trofeo', group: 'Para celebrar', size: 0.34, tall: 0.95, last: 3, draw(p, t) {
    p.at(0, 0.02, pop(t), Math.sin(t * 3) * 0.04, () => {
      for (const s of [-1, 1]) p.line([[s * 0.2, -0.28], [s * 0.38, -0.25], [s * 0.36, -0.05], [s * 0.2, 0]], { width: 0.045, soft: false })
      p.line([[0, 0.12], [0, 0.32]], { width: 0.05, soft: false })
      p.blob([[-0.24, -0.38], [0.24, -0.38], [0.21, -0.02], [0.06, 0.16], [-0.06, 0.16], [-0.21, -0.02]])
      p.blob([[-0.17, 0.32], [0.17, 0.32], [0.17, 0.42], [-0.17, 0.42]], { fill: 'ink', rim: 0.025 })
    })
    ;[[-0.42, -0.36], [0.44, -0.32], [0.38, 0.3]].forEach(([x, y], i) => p.at(x, y, pop(t, 0.35 + i * 0.12) * (0.85 + 0.2 * Math.sin(t * 6 + i * 2)), t + i, () => spark(p, 0.065)))
  } },
  { id: 'aplauso', label: 'Aplausos', group: 'Para celebrar', size: 0.42, tall: 0.75, last: 2.5, text: '¡BRAVO!', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    const clap = Math.abs(Math.sin(t * 9))
    for (const s of [-1, 1]) p.at(s * (0.04 + clap * 0.07), -0.12, pop(t), s * (0.12 + clap * 0.2), () => p.blob([[-0.06, 0.18], [-0.09, 0], [-0.06, -0.18], [0, -0.23], [0.06, -0.18], [0.09, 0], [0.06, 0.18]], { fill: 'paper', rim: 0.012, soft: true }))
    if (clap < 0.35 && t > 0.3) for (const a of [-2.3, -1.57, -0.84]) p.line([[Math.cos(a) * 0.27, -0.12 + Math.sin(a) * 0.24], [Math.cos(a) * 0.34, -0.12 + Math.sin(a) * 0.3]], { width: 0.02, soft: false })
    caption(p, text, 0.24, t, 0.25)
  } },
  { id: 'corazones', label: 'Corazones', group: 'Para celebrar', size: 0.4, tall: 1.1, last: 3, draw(p, t) {
    for (let i = 0; i < 7; i++) { const u = t * 0.5 - i * 0.13; if (u > 0 && u < 1) p.at((hash(i + 5) - 0.5) * 0.7 + Math.sin(t * 2.5 + i) * 0.05, 0.45 - u * 0.95, Math.min(1, u * 7, (1 - u) * 5), Math.sin(t * 2 + i) * 0.25, () => { p.ctx.scale(0.24, 0.24); p.blob(HEART, { fill: i % 3 ? 'main' : 'accent', soft: true, edge: 0.06, shake: 0.03 }) }) }
  } },
  { id: 'gente', label: 'Tu gente', group: 'Para celebrar', size: 0.42, tall: 1, last: 3.5, text: 'RODÉATE BIEN', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    ;[[-0.26, 0.05, 0.19, 0.15], [0.26, 0.05, 0.19, 0.3], [0, 0, 0.25, 0]].forEach(([x, y, k, wait]) => p.at(x, y - Math.abs(Math.sin(t * 4 + wait * 9)) * 0.015, pop(t, wait), 0, () => person(p, k)))
    ;[[-0.12, -0.33], [0.13, -0.3], [0.01, -0.41]].forEach(([x, y], i) => p.at(x, y + Math.sin(t * 3 + i) * 0.012, pop(t, 0.5 + i * 0.12) * (1 + 0.08 * Math.sin(t * 8 + i)), 0, () => { p.ctx.scale(0.13, 0.13); p.blob(HEART, { soft: true, edge: 0.09, shake: 0.03 }) }))
    caption(p, text, 0.38, t, 0.35, 0.15)
  } },
  { id: 'nervios', label: 'Mariposas', group: 'Para celebrar', size: 0.4, tall: 0.95, last: 3, text: 'NERVIOS', hint: 'Lo que pone debajo', draw(p, t, last, text) {
    ;[[-0.24, -0.25, 0], [0.2, -0.2, 1], [-0.03, 0.05, 2]].forEach(([x, y, i]) => p.at(x + Math.sin(t * 2.2 + i * 2) * 0.05, y + Math.sin(t * 3.1 + i) * 0.04, pop(t, i * 0.15), Math.sin(t * 2 + i) * 0.25, () => {
      const open = 0.35 + 0.65 * Math.abs(Math.sin(t * 9 + i))
      for (const s of [-1, 1]) { p.at(s * 0.075 * open, -0.03, 1, s * 0.3, () => { p.ctx.scale(open, 1); p.blob(arc(12, 0.085), { soft: true }) }); p.at(s * 0.05 * open, 0.065, 1, 0, () => { p.ctx.scale(open, 1); p.blob(arc(10, 0.05), { fill: 'paper', soft: true }) }) }
      p.line([[0, -0.06], [0, 0.09]], { color: 'ink', width: 0.026, edge: 0, soft: false })
    }))
    caption(p, text, 0.38, t, 0.4)
  } },
  // Redes
  { id: 'suscribete', label: 'Suscríbete', group: 'Redes', size: 0.62, tall: 0.45, last: 3.5, text: 'SUSCRÍBETE', hint: 'Lo que pone en el botón', draw(p, t, last, text) {
    const press = t > 1.15 && t < 1.32 ? 0.92 : 1
    const done = t >= 1.32
    p.at(-0.09, -0.04, pop(t) * press, -0.03, () => {
      p.blob([[-0.33, -0.1], [-0.3, -0.13], [0.3, -0.13], [0.34, -0.1], [0.34, 0.1], [0.3, 0.13], [-0.3, 0.13], [-0.34, 0.1]], { fill: done ? 'accent' : 'ink', rim: 0.016, edge: 0.008 })
      p.write(text, 0.115, { color: 'paper', most: 0.6, edge: 0 })
    })
    p.at(0.38, -0.05, pop(t, 0.3), done ? Math.sin(t * 24) * 0.35 * clamp(2.6 - t) : 0, () => { p.blob([[-0.075, 0.06], [-0.06, 0.02], [-0.052, -0.06], [0, -0.1], [0.052, -0.06], [0.06, 0.02], [0.075, 0.06]], { edge: 0.008 }); p.at(0, 0.08, 1, 0, () => p.blob(arc(9, 0.02), { edge: 0.007, soft: true })) })
    const come = ease((t - 0.5) / 0.6)
    if (t > 0.5) p.at(0.25 - come * 0.23, 0.32 - come * 0.24, press, 0, () => p.blob([[0, 0], [0, 0.115], [0.027, 0.09], [0.047, 0.13], [0.066, 0.12], [0.046, 0.082], [0.082, 0.078]], { fill: '#ffffff', edge: 0.008, shake: 0.002 }))
  } },
  { id: 'megusta', label: 'Me gusta', group: 'Redes', size: 0.26, tall: 1, last: 2.2, draw(p, t) {
    const hit = t > 0.7 ? 1 + 0.25 * Math.max(0, 1 - (t - 0.7) * 5) : 1
    if (t > 0.7 && t < 1.3) for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI; const r = 0.36 + (t - 0.7) * 0.2; p.line([[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * (r + 0.06), Math.sin(a) * (r + 0.06)]], { width: 0.03, soft: false }) }
    p.at(0, 0, pop(t) * hit, 0, () => { p.ctx.scale(0.62, 0.62); p.blob(HEART, { fill: t > 0.7 ? 'accent' : 'paper', rim: 0.03, edge: 0.022, soft: true, shake: 0.02 }) })
  } },
]
const known = new Map(DOODLES.map((d) => [d.id, d]))
const OWN = { id: 'propio', label: 'Dibujo propio', size: 0.35, tall: 1, last: 3 }
export const doodleOf = (item) => (item.parts ? { ...OWN, label: item.name ?? OWN.label } : known.get(item.doodle) ?? DOODLES[0])
/** Valores de un dibujo nuevo. */
export function newDoodle(id) {
  const { size, tall, last, text = '' } = known.get(id) ?? DOODLES[0]
  return { text, shape: 'doodle', doodle: id, size, tall, duration: last, color: '#ffffff' }
}
/** Lo dibuja centrado en el origen. `side`: lado corto del vídeo; `time`: segundos desde que aparece. */
export function drawDoodle(ctx, side, item, time) {
  const style = styleFor(item.drawing, item.inks)
  const last = item.duration
  const t = style.steps ? Math.floor(time * style.steps) / style.steps + 0.02 : time
  const leaving = ease((last - time) / Math.min(0.25, last / 4))
  if (leaving <= 0) return
  const size = item.size * side * leaving
  ctx.save()
  ctx.scale(size, size)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const p = pencil(ctx, t, style)
  if (item.parts) drawParts(p, t, last, item)
  else doodleOf(item).draw(p, t, last, String(item.text ?? '').slice(0, 40))
  ctx.restore()
}

/* ── Para no repetir: con qué estilo se hicieron los últimos vídeos ── */
const PAST = 'editator-estilos-dibujos'
const past = () => { try { return JSON.parse(localStorage.getItem(PAST)) ?? [] } catch { return [] } }
export function noteLook(project, name, drawing) {
  try { localStorage.setItem(PAST, JSON.stringify([...past().filter((p) => p.id !== project), { ...past().find((p) => p.id === project), id: project, name, ...drawing }].slice(-8))) } catch { /* sin espacio */ }
}
/** Cómo es el título con el que empieza un vídeo, en pocas palabras. */
export function openingOf({ texts }) {
  const first = texts.filter((t) => !t.shape && t.at < 6).sort((a, b) => b.size - a.size)[0]
  if (!first) return undefined
  const how = first.window ? 'letras con el vídeo dentro' : first.behind ? 'letras por detrás de algo' : first.angle ? 'letras giradas' : 'letras'
  return [how, first.font, first.window ? null : first.color].filter(Boolean).join(' · ')
}
export const otherOpenings = (project) => past().filter((p) => p.id !== project && p.title).map((p) => `${p.name}: ${p.title}`)
export const otherLooks = (project) => past().filter((p) => p.id !== project && p.look).map(({ name, look, main, ink }) => [name, look, main, ink].filter(Boolean).join(' · '))
