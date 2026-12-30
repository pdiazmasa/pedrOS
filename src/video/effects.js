/** Efectos sobre la imagen ya montada. Un solo programa en la gráfica; cada efecto es un caso. */
import { cssFilter, FILTERS, lookOf, tint } from './look'
import { resolve } from './keys'
import { applyLut } from './lut'
import { requireCrossings } from './crossing'

export const EFFECTS = [
  { id: 'tremble', label: 'Sacudida' }, { id: 'pulse', label: 'Golpe de zoom' }, { id: 'glitch', label: 'Interferencia' }, { id: 'rgb', label: 'Colores separados' }, { id: 'vhs', label: 'Cinta VHS' },
  { id: 'grain', label: 'Grano' }, { id: 'old', label: 'Película antigua' }, { id: 'vignette', label: 'Viñeta' }, { id: 'glow', label: 'Resplandor' }, { id: 'blur', label: 'Desenfoque' }, { id: 'rush', label: 'Velocidad' },
  { id: 'pixel', label: 'Píxeles' }, { id: 'mirror', label: 'Espejo' }, { id: 'kaleido', label: 'Caleidoscopio' }, { id: 'flash', label: 'Destellos' }, { id: 'bars', label: 'Barras de cine' },
]
export const effectLabel = ({ type, filter, look }) => (type === 'adjust' ? 'Ajuste' : type === 'zone' ? (look === 'lens' ? 'Lupa' : 'Zona tapada') : type === 'filter' ? FILTERS.find((f) => f.id === filter?.id)?.label ?? 'Filtro' : EFFECTS.find((e) => e.id === type)?.label ?? 'Efecto')

const SHADER = `#version 300 es
precision highp float; in vec2 p; out vec4 o; uniform sampler2D image; uniform int kind; uniform float k, t; uniform vec2 size;
float rnd(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 at(vec2 q) { return texture(image, q).rgb; }
vec2 zoom(vec2 q, float z) { return (q - .5) / z + .5; }
void main() {
  vec2 q = p; vec3 c; float wide = size.x / size.y; float beat = floor(t * 24.);
  if (kind == 0) { vec2 d = vec2(rnd(vec2(beat, 1.)), rnd(vec2(beat, 2.))) - .5; c = at(zoom(q, 1. + .06 * k) + d * .045 * k); }
  else if (kind == 1) { float b = pow(1. - fract(t * 2.), 3.); c = at(zoom(q, 1. + .25 * k * b)); }
  else if (kind == 2) {
    float on = t < 0. ? 1. : step(.45, rnd(vec2(floor(t * 9.), 7.))); float band = floor(q.y * 18.);
    float shift = (rnd(vec2(band, beat)) - .5) * step(.7, rnd(vec2(band, beat + 3.))) * .16 * k * on; q.x += shift; float s = .012 * k * on;
    c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s, 0)).b); }
  else if (kind == 3) { float s = .012 * k * (1. + .5 * sin(t * 5.)); c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s, 0)).b); }
  else if (kind == 4) {
    q.x += (.0025 * sin(q.y * 40. + t * 6.) + .02 * smoothstep(.97, 1., sin(q.y * 3. - t * 1.7))) * k; float s = .004 * k;
    c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s * 2., 0)).b); c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), .25 * k); c *= 1. - .16 * k * (.5 + .5 * sin(q.y * 700.)); c += (rnd(vec2(floor(q.x * 320.), floor(q.y * 240.)) + beat) - .5) * .13 * k; }
  else if (kind == 5) { c = at(q); c += (rnd(floor(q * vec2(540. * wide, 540.)) + beat) - .5) * .28 * k; }
  else if (kind == 6) {
    q += (vec2(rnd(vec2(beat, 5.)), rnd(vec2(beat, 6.))) - .5) * .005 * k; c = at(q); float g = dot(c, vec3(.3, .59, .11)); c = mix(c, g * vec3(1.12, .96, .74), k);
    c += (rnd(floor(q * vec2(480. * wide, 480.)) + beat) - .5) * .2 * k; c *= 1. - .12 * k * rnd(vec2(beat, 9.)); float line = rnd(vec2(floor(t * 5.), 11.)); c += .25 * k * step(abs(q.x - line), .0012) * step(.5, rnd(vec2(floor(t * 5.), 13.)));
    c *= 1. - k * .8 * smoothstep(.35, .85, length((p - .5) * vec2(1., 1.))); }
  else if (kind == 7) { c = at(q) * (1. - k * smoothstep(.3, .8, length(q - .5))); }
  else if (kind == 8 || kind == 9) {
    vec3 sum = vec3(0); float total = 0.; float r = kind == 8 ? .035 : .03 * k;
    for (int i = 0; i < 48; i++) { float a = float(i) * 2.39996; float d = sqrt((float(i) + .5) / 48.); vec3 v = at(q + vec2(cos(a) / wide, sin(a)) * d * r); if (kind == 8) v = max(v - .45, 0.) * 1.8; float w = 1. - d * .6; sum += v * w; total += w; }
    c = kind == 8 ? 1. - (1. - at(q)) * (1. - sum / total * k) : sum / total; }
  else if (kind == 10) { vec3 sum = vec3(0); for (int i = 0; i < 20; i++) sum += at(zoom(q, 1. + .3 * k * float(i) / 20.)); c = sum / 20.; }
  else if (kind == 11) { float n = mix(260., 24., sqrt(k)); vec2 g = vec2(n * wide, n); c = at((floor(q * g) + .5) / g); }
  else if (kind == 12) { q.x = q.x > .5 ? 1. - q.x : q.x; c = mix(at(p), at(q), step(.01, k)); }
  else if (kind == 13) { vec2 d = (q - .5) * vec2(wide, 1.); float a = atan(d.y, d.x) + t * .3; float s = 6.28318 / 6.; a = abs(mod(a, s) - s / 2.); vec2 e = vec2(cos(a), sin(a)) * length(d); c = mix(at(p), at(abs(fract((vec2(e.x / wide, e.y) + .5) * .5) * 2. - 1.)), k); }
  else if (kind == 14) { c = mix(at(q), vec3(1), k * pow(1. - fract(t * 2.), 4.)); }
  else { float h = k * .5 * max(0., 1. - wide / 2.39); if (wide < 1.) h = .12 * k; c = at(q) * step(h, q.y) * step(q.y, 1. - h); }
  o = vec4(c, 1); }`

let gpu = null
function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  add(gl.FRAGMENT_SHADER, SHADER)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('Efectos:', gl.getProgramInfoLog(program), gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join()); return null }
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  const at = (name) => gl.getUniformLocation(program, name)
  return { canvas, gl, kind: at('kind'), k: at('k'), t: at('t'), size: at('size') }
}
let tried = false
function ready() {
  if (gpu?.gl.isContextLost()) gpu = null
  else if (gpu || tried) return gpu
  tried = true
  return (gpu = start())
}
/** Para exportar: mejor avisar que sacar el vídeo sin sus efectos. */
export function requireEffects(project) {
  requireCrossings(project)
  if ((project.effects.some((e) => !['adjust', 'filter', 'zone'].includes(e.type)) || project.clips.some((c) => ['glitch', 'pixel', 'colors'].includes(c.transition?.type))) && !ready()) throw new Error('Este ordenador no puede aplicar efectos.')
}

/** Pasa por el efecto lo que hay dibujado en `ctx`. */
export function drawEffect(ctx, W, H, type, amount, time) {
  const kind = EFFECTS.findIndex((e) => e.id === type)
  if (kind < 0 || amount <= 0 || !ready()) return
  const { canvas, gl } = gpu
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
  gl.viewport(0, 0, W, H)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas)
  gl.uniform1i(gpu.kind, kind)
  gl.uniform1f(gpu.k, amount)
  gl.uniform1f(gpu.t, time)
  gl.uniform2f(gpu.size, W, H)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.drawImage(canvas, 0, 0)
  ctx.restore()
}

const tiny = new OffscreenCanvas(1, 1).getContext('2d')
/** Desenfoca, pixela o cubre un trozo de la imagen (zone.js). Se reduce de verdad: no se puede recuperar lo de debajo. */
function drawZone(ctx, W, H, { x, y, size, tall = 1, angle = 0, shape, look, amount = 0.7, fill = '#000000' }) {
  const [w, h] = [size * W, size * W * tall]
  const [cx, cy] = [x * W, y * H]
  const turn = (angle * Math.PI) / 180
  // Caja recta que contiene la zona girada, con margen para que el borde no se aclare.
  const bw = Math.abs(w * Math.cos(turn)) + Math.abs(h * Math.sin(turn)) + 4
  const bh = Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn)) + 4
  if (look === 'lens') { drawLens(ctx, W, H, { cx, cy, w, h, turn, shape, amount, fill }); return }
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(turn)
  ctx.beginPath()
  if (shape === 'box') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.06)
  else ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
  ctx.clip()
  ctx.rotate(-turn)
  if (look === 'solid') { ctx.fillStyle = fill; ctx.fillRect(-bw / 2, -bh / 2, bw, bh) } else {
    const cells = Math.max(3, Math.round(22 - amount * 18))
    const [tw, th] = [cells, Math.max(2, Math.round((cells * bh) / bw))]
    tiny.canvas.width = tw
    tiny.canvas.height = th
    tiny.imageSmoothingQuality = 'high'
    tiny.drawImage(ctx.canvas, cx - bw / 2, cy - bh / 2, bw, bh, 0, 0, tw, th)
    ctx.imageSmoothingEnabled = look !== 'pixel'
    if (look !== 'pixel') { ctx.imageSmoothingQuality = 'high'; ctx.filter = `blur(${bw / tw / 2}px)`; ctx.drawImage(tiny.canvas, -bw * 0.55, -bh * 0.55, bw * 1.1, bh * 1.1); ctx.filter = 'none' }
    else ctx.drawImage(tiny.canvas, -bw / 2, -bh / 2, bw, bh)
  }
  ctx.restore()
}

/** Una lupa: lo de debajo, más grande, con su borde y su sombra. */
function drawLens(ctx, W, H, { cx, cy, w, h, turn, shape, amount, fill }) {
  const zoom = 1 + amount * 2.5
  const outline = () => { ctx.beginPath(); if (shape === 'box') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.08); else ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2) }
  const line = Math.max(2, Math.min(W, H) * 0.006)
  // Una copia: se dibuja sobre el mismo lienzo del que se lee.
  const [sw, sh] = [Math.max(w, h) * 1.5 / zoom, Math.max(w, h) * 1.5 / zoom]
  tiny.canvas.width = Math.max(2, Math.round(sw))
  tiny.canvas.height = Math.max(2, Math.round(sh))
  tiny.drawImage(ctx.canvas, cx - sw / 2, cy - sh / 2, sw, sh, 0, 0, tiny.canvas.width, tiny.canvas.height)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(turn)
  ctx.save()
  Object.assign(ctx, { shadowColor: 'rgba(0,0,0,.55)', shadowBlur: line * 5, shadowOffsetY: line, fillStyle: '#000' })
  outline()
  ctx.fill()
  ctx.restore()
  ctx.save()
  outline()
  ctx.clip()
  ctx.rotate(-turn)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tiny.canvas, (-sw / 2) * zoom, (-sh / 2) * zoom, sw * zoom, sh * zoom)
  ctx.restore()
  outline()
  ctx.lineWidth = line
  ctx.strokeStyle = fill
  ctx.stroke()
  ctx.restore()
}

/** Un efecto o una capa de ajuste, `time` segundos después de empezar. */
export function drawLayer(ctx, W, H, item, time) {
  if (item.type === 'zone') { drawZone(ctx, W, H, resolve(item, time)); return }
  const amount = item.amount ?? 1
  if (item.type !== 'adjust' && item.type !== 'filter') { drawEffect(ctx, W, H, item.type, amount, time * (item.speed ?? 1)); return }
  const look = lookOf(item)
  if ((!look && !item.lut && !item.grade) || !amount) return
  const graded = applyLut({ width: W, height: H, draw: (target, ...box) => target.drawImage(ctx.canvas, ...box) }, item, W, H, look)
  ctx.save()
  ctx.globalAlpha = amount
  if (look) ctx.filter = cssFilter(look)
  graded.draw(ctx, 0, 0, W, H)
  ctx.filter = 'none'
  if (look) tint(ctx, look, 0, 0, W, H)
  ctx.restore()
}
