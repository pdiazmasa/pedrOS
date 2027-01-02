/** Efectos sobre la imagen ya montada, en la gráfica. El catálogo está en fx.js; cada efecto se prepara la primera vez que se usa. */
import { cssFilter, FILTERS, lookOf, tint } from './look'
import { resolve } from './keys'
import { applyLut } from './lut'
import { requireCrossings } from './crossing'
import { EFFECTS, HEAD, TAIL } from './fx'

const known = new Map(EFFECTS.map((e) => [e.id, e]))
/** Los colores de un efecto, de oscuro a claro, o undefined si no se eligen. */
export const inksOf = ({ type, inks }) => inks ?? known.get(type)?.inks
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
export const effectName = (id) => known.get(id)?.label ?? 'Efecto'
export const effectLabel = ({ type, filter, look }) => (type === 'adjust' ? 'Ajuste' : type === 'zone' ? (look === 'lens' ? 'Lupa' : 'Zona tapada') : type === 'filter' ? FILTERS.find((f) => f.id === filter?.id)?.label ?? 'Filtro' : effectName(type))

let gpu = null
let tried = false
function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true })
  if (!gl) return null
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  return { canvas, gl, programs: new Map() }
}
function ready() {
  if (gpu?.gl.isContextLost()) gpu = null
  else if (gpu || tried) return gpu
  tried = true
  return (gpu = start())
}
/** Empieza a preparar el programa de un efecto. En Windows puede tardar décimas de segundo: se hace por detrás. */
function begin(id) {
  const { gl, programs } = gpu
  if (programs.has(id)) return programs.get(id)
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  add(gl.FRAGMENT_SHADER, HEAD + known.get(id).glsl + TAIL)
  gl.linkProgram(program)
  const made = { program, state: 'pending' }
  programs.set(id, made)
  return made
}
/** El programa de un efecto, esperando si hace falta, o null si la gráfica no puede con él. */
function programOf(id) {
  if (!ready()) return null
  const { gl } = gpu
  const made = begin(id)
  if (made.state === 'pending') {
    const { program } = made
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) Object.assign(made, { state: 'ready' }, Object.fromEntries(['k', 't', 'size', 'inks', 'many'].map((name) => [name, gl.getUniformLocation(program, name)])))
    else {
      made.state = 'failed'
      if (!gl.isContextLost()) console.error('Efecto:', id, gl.getProgramInfoLog(program), gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join())
    }
  }
  return made.state === 'ready' ? made : null
}
/** Deja preparado un efecto sin parar nada. */
export async function warmEffect(id) {
  if (!known.get(id)?.glsl || !ready()) return
  const { gl } = gpu
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const made = begin(id)
  while (parallel && made.state === 'pending' && !gl.isContextLost() && !gl.getProgramParameter(made.program, parallel.COMPLETION_STATUS_KHR)) await new Promise((resolve) => setTimeout(resolve, 15))
  programOf(id)
}
/** Los efectos que usa un montaje. */
const usedIn = (project) => new Set([
  ...project.effects.map((e) => e.type), ...[...project.clips, ...project.overlays].flatMap((c) => (c.fx ?? []).map((f) => f.type)),
  ...project.clips.map((c) => c.transition?.type).filter((t) => ['glitch', 'pixel', 'colors'].includes(t)).map((t) => (t === 'colors' ? 'rgb' : t)),
])
export const warmEffects = (project) => { for (const id of usedIn(project)) warmEffect(id) }
/** Para exportar: mejor avisar que sacar el vídeo sin sus efectos. */
export function requireEffects(project) {
  requireCrossings(project)
  for (const id of usedIn(project)) if (known.get(id)?.glsl && !programOf(id)) throw new Error(`Este ordenador no puede aplicar el efecto «${effectName(id)}».`)
}

/** En qué orden se aplican: los letreros de una cámara, siempre encima de lo demás. */
export const inOrder = (fx) => fx.toSorted((a, b) => Boolean(known.get(a.type)?.draw) - Boolean(known.get(b.type)?.draw))

/** Pasa por el efecto lo que hay dibujado en `ctx`. */
export function drawEffect(ctx, W, H, type, amount, time, inks) {
  const effect = known.get(type)
  if (!effect || amount <= 0) return
  const made = effect.glsl && programOf(type)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  if (made) {
    const { canvas, gl } = gpu
    // Solo crece: así, un efecto en una capa pequeña y otro en todo el vídeo no la rehacen en cada fotograma.
    if (canvas.width < W || canvas.height < H) { canvas.width = Math.max(canvas.width, W); canvas.height = Math.max(canvas.height, H) }
    gl.viewport(0, 0, W, H)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas)
    gl.useProgram(made.program)
    gl.uniform1f(made.k, amount)
    gl.uniform1f(made.t, time)
    gl.uniform2f(made.size, W, H)
    const colors = effect.inks && (inks ?? effect.inks)
    if (colors) { gl.uniform3fv(made.inks, colors.flatMap(parts)); gl.uniform1i(made.many, colors.length) }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    ctx.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H)
  }
  effect.draw?.(ctx, W, H, Math.min(1, amount), Math.max(0, time))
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
  if (item.type !== 'adjust' && item.type !== 'filter') { drawEffect(ctx, W, H, item.type, amount, time * (item.speed ?? 1), item.inks); return }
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
