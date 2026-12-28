/** Movimiento entre dos fotogramas: hacia dónde va cada punto (Lucas-Kanade por niveles) y cómo se ha movido la cámara. */
const RADIUS = 3
const REACH = 5 // puntos que se buscan a cada lado en el nivel más pequeño

/** Luz de una imagen RGBA, de 0 a 1, reducida a la mitad varias veces: [grande, …, pequeña]. */
export function pyramid(rgba, width, height, levels = 4) {
  let light = new Float32Array(width * height)
  for (let i = 0, j = 0; i < light.length; i++, j += 4) light[i] = (rgba[j] * 0.299 + rgba[j + 1] * 0.587 + rgba[j + 2] * 0.114) / 255
  const out = [{ w: width, h: height, light }]
  while (out.length < levels) {
    const { w: W, light: big } = out.at(-1)
    const [w, h] = [W >> 1, out.at(-1).h >> 1]
    light = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * W + 2 * x; light[y * w + x] = (big[i] + big[i + 1] + big[i + W] + big[i + W + 1]) / 4 }
    out.push({ w, h, light })
  }
  return out
}

/** Media de cada punto con sus vecinos; tarda lo mismo sea cual sea el radio. */
function blur(src, w, h, r, out, line) {
  const n = 2 * r + 1
  for (let y = 0; y < h; y++) {
    const row = y * w
    let sum = src[row] * r
    for (let x = 0; x < r; x++) sum += src[row + Math.min(x, w - 1)]
    for (let x = 0; x < w; x++) { sum += src[row + Math.min(x + r, w - 1)]; line[row + x] = sum / n; sum -= src[row + Math.max(x - r, 0)] }
  }
  for (let x = 0; x < w; x++) {
    let sum = line[x] * r
    for (let y = 0; y < r; y++) sum += line[Math.min(y, h - 1) * w + x]
    for (let y = 0; y < h; y++) { sum += line[Math.min(y + r, h - 1) * w + x]; out[y * w + x] = sum / n; sum -= line[Math.max(y - r, 0) * w + x] }
  }
  return out
}

/** Desplazamiento general en el nivel pequeño, probando todos. */
function start({ w, h, light: a }, { light: b }) {
  let best = [0, 0]
  let least = Infinity
  for (let v = -REACH; v <= REACH; v++) for (let u = -REACH; u <= REACH; u++) {
    let sum = 0
    let count = 0
    for (let y = Math.max(0, -v); y < Math.min(h, h - v); y++) for (let x = Math.max(0, -u); x < Math.min(w, w - u); x++) { sum += Math.abs(a[y * w + x] - b[(y + v) * w + x + u]); count++ }
    const cost = sum / count + (Math.abs(u) + Math.abs(v)) * 1e-4
    if (cost < least) { least = cost; best = [u, v] }
  }
  return best
}

/** Para cada punto de `a`, cuánto se ha movido en `b`, en puntos: { w, h, u, v, error }. `a` y `b`: pirámides. `error` alto: no se parecen. */
export function flowBetween(a, b, passes = 3) {
  let u = null
  let v = null
  let error = 0
  for (let level = a.length - 1; level >= 0; level--) {
    const { w, h, light: A } = a[level]
    const B = b[level].light
    const size = w * h
    const last = a[level + 1]
    const [U, V] = [new Float32Array(size), new Float32Array(size)]
    if (!last) { const [x, y] = start(a[level], b[level]); U.fill(x); V.fill(y) } else {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = Math.min(y >> 1, last.h - 1) * last.w + Math.min(x >> 1, last.w - 1); U[y * w + x] = u[i] * 2; V[y * w + x] = v[i] * 2 }
    }
    const [gx, gy, xx, xy, yy, xt, yt, line, tmp] = Array.from({ length: 9 }, () => new Float32Array(size))
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x
      gx[i] = (A[x < w - 1 ? i + 1 : i] - A[x ? i - 1 : i]) / 2
      gy[i] = (A[y < h - 1 ? i + w : i] - A[y ? i - w : i]) / 2
    }
    const product = (p, q, out) => { for (let i = 0; i < size; i++) tmp[i] = p[i] * q[i]; blur(tmp, w, h, RADIUS, out, line) }
    product(gx, gx, xx); product(gx, gy, xy); product(gy, gy, yy)
    const diff = new Float32Array(size)
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x
        const [px, py] = [x + U[i], y + V[i]]
        if (px < 0 || py < 0 || px > w - 1 || py > h - 1) { diff[i] = 0; continue }
        const [x0, y0] = [Math.min(px | 0, w - 2), Math.min(py | 0, h - 2)]
        const [fx, fy] = [px - x0, py - y0]
        const j = y0 * w + x0
        diff[i] = (B[j] * (1 - fx) + B[j + 1] * fx) * (1 - fy) + (B[j + w] * (1 - fx) + B[j + w + 1] * fx) * fy - A[i]
      }
      if (!level && pass === passes - 1) error = diff.reduce((sum, d) => sum + Math.abs(d), 0) / size
      product(gx, diff, xt); product(gy, diff, yt)
      for (let i = 0; i < size; i++) {
        // Donde no hay dibujo (un cielo liso) no se puede medir y se queda lo del nivel anterior.
        const [p, q] = [xx[i] + 2e-5, yy[i] + 2e-5]
        const det = p * q - xy[i] * xy[i]
        U[i] -= Math.max(-2, Math.min(2, (q * xt[i] - xy[i] * yt[i]) / det))
        V[i] -= Math.max(-2, Math.min(2, (p * yt[i] - xy[i] * xt[i]) / det))
      }
      blur(U, w, h, 1, U, line); blur(V, w, h, 1, V, line)
    }
    u = U
    v = V
  }
  return { w: a[0].w, h: a[0].h, u, v, error }
}

/** Cómo se ha movido la cámara: { x, y, angle } en partes del ancho y radianes, desde el centro. Lo que se mueve por su cuenta (gente, coches) se descarta. */
export function cameraOf({ w, h, u, v }, { light }) {
  const points = []
  for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) {
    const i = y * w + x
    const edge = Math.abs(light[i + 1] - light[i - 1]) + Math.abs(light[i + w] - light[i - w])
    if (edge > 0.03) points.push([x - w / 2, y - h / 2, u[i], v[i]])
  }
  if (points.length < 40) return { x: 0, y: 0, angle: 0 }
  const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1]
  let [x, y, angle] = [middle(points.map((p) => p[2])), middle(points.map((p) => p[3])), 0]
  let limit = 1.5
  for (let pass = 0; pass < 6; pass++) {
    const near = points.filter(([px, py, pu, pv]) => Math.hypot(pu - x + angle * py, pv - y - angle * px) < limit)
    if (near.length < 30) break
    const n = near.length
    const [mx, my, mu, mv] = [0, 1, 2, 3].map((k) => near.reduce((s, p) => s + p[k], 0) / n)
    let [top, bottom] = [0, 0]
    for (const [px, py, pu, pv] of near) { const [a, b] = [px - mx, py - my]; top += a * (pv - mv) - b * (pu - mu); bottom += a * a + b * b }
    angle = top / bottom
    x = mu + angle * my
    y = mv - angle * mx
    limit = Math.max(0.35, limit * 0.6)
  }
  return { x: x / w, y: y / w, angle }
}
