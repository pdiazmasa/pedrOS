/** Cámara lenta fluida: crea las imágenes que faltan entre dos fotogramas. */
import { flowBetween, pyramid } from './motion'

export const SMOOTH = [{ id: 'none', label: 'Ninguno' }, { id: 'mix', label: 'Mezcla' }, { id: 'flow', label: 'Flujo óptico' }]
const WIDTH = 192
let gpu = null

function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  add(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec2 p; out vec4 o; uniform sampler2D a, b, go, back; uniform float f;
    void main() {
      vec2 g = texture(go, p).xy, r = texture(back, p).xy;
      vec3 x = texture(a, p - (1. - f) * f * g + f * f * r).rgb, y = texture(b, p + (1. - f) * (1. - f) * g - f * (1. - f) * r).rgb;
      // Donde las dos no coinciden (algo tapa o se descubre), manda la más cercana en vez de verse doble.
      float apart = smoothstep(.08, .3, distance(x, y));
      o = vec4(mix(x, y, mix(f, smoothstep(.35, .65, f), apart)), 1); }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('Flujo óptico:', gl.getProgramInfoLog(program)); return null }
  gl.useProgram(program)
  const textures = ['a', 'b', 'go', 'back'].map((name, i) => {
    gl.uniform1i(gl.getUniformLocation(program, name), i)
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
    return texture
  })
  return { canvas, gl, textures, f: gl.getUniformLocation(program, 'f'), input: new OffscreenCanvas(1, 1) }
}

/** Para exportar: mejor avisar que sacar otra cosa. */
export function requireSmooth(project) {
  if ([...project.clips, ...project.overlays].some((c) => c.smooth === 'flow') && !(gpu?.gl ? gpu : (gpu = start()))) throw new Error('Este ordenador no puede hacer flujo óptico. Elige «Mezcla».')
}

let tiny = null
function read(frame) {
  const height = Math.max(64, Math.round((WIDTH * frame.height) / frame.width / 8) * 8)
  tiny ??= new OffscreenCanvas(WIDTH, height).getContext('2d', { alpha: false, willReadFrequently: true })
  if (tiny.canvas.height !== height) tiny.canvas.height = height
  frame.draw(tiny, 0, 0, WIDTH, height)
  return pyramid(tiny.getImageData(0, 0, WIDTH, height).data, WIDTH, height)
}

const pairs = new Map() // clip → { at, next, a, b, go, back }
/** Movimiento entre el fotograma y el siguiente; se mide una vez por pareja. */
function pairOf({ id, apart = 0.12 }, frame) {
  const old = pairs.get(id)
  if (old && old.media === frame.media && old.at === frame.at && old.next === frame.next.at) return old
  const a = old?.next === frame.at && old.media === frame.media ? old.b : read(frame)
  const b = read(frame.next)
  const pack = ({ w, h, u, v }) => { const out = new Float32Array(w * h * 2); for (let i = 0; i < u.length; i++) { out[2 * i] = u[i] / w; out[2 * i + 1] = v[i] / h } return { w, h, data: out } }
  const go = flowBetween(a, b)
  const pair = { media: frame.media, at: frame.at, next: frame.next.at, a, b, cut: go.error > apart, go: pack(go), back: pack(flowBetween(b, a)) }
  pairs.delete(id)
  pairs.set(id, pair)
  if (pairs.size > 4) pairs.delete(pairs.keys().next().value)
  return pair
}

/** Cuánto se ha avanzado, de 0 a 1, hacia el fotograma siguiente. 0 si no hay que inventar nada. */
export function between({ at, next }, { smooth: mode }, time, step) {
  if (!mode || !next || at === undefined) return 0
  const gap = next.at - at
  const f = (time - at) / gap
  return gap <= 0 || gap > 0.5 || step > gap * 0.9 || f < 0.03 ? 0 : Math.min(1, f)
}
/**
 * La imagen que tocaría en `time` (segundo del original), entre `frame` y `frame.next`.
 * `step`: segundos del original que pasan de una imagen a otra del montaje. Si hay fotogramas de sobra, no se inventa ninguno.
 */
export function smooth(frame, clip, time, step, width) {
  const { smooth: mode } = clip
  const { next } = frame
  const f = between(frame, clip, time, step)
  if (!f) return frame
  if (f > 0.97) return { ...next, next: undefined }
  const at = frame.at + f * (next.at - frame.at)
  const scale = Math.min(1, width / frame.width)
  const [w, h] = [Math.max(2, Math.round(frame.width * scale)), Math.max(2, Math.round(frame.height * scale))]
  const flow = mode === 'flow'
  if (!gpu || gpu.gl?.isContextLost()) gpu = start() ?? { input: new OffscreenCanvas(1, 1) }
  const { gl, canvas, input, textures } = gpu
  if (input.width !== w || input.height !== h) { input.width = w; input.height = h }
  const context = input.getContext('2d', { alpha: false })
  if (!flow || !gl) {
    frame.draw(context, 0, 0, w, h)
    context.globalAlpha = f
    next.draw(context, 0, 0, w, h)
    context.globalAlpha = 1
    return { width: w, height: h, at, draw: (ctx, ...box) => ctx.drawImage(input, ...box) }
  }
  const pair = pairOf(clip, frame)
  if (pair.cut) return f < 0.5 ? frame : { ...next, next: undefined }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  gl.viewport(0, 0, w, h)
  ;[frame, next].forEach((picture, i) => {
    picture.draw(context, 0, 0, w, h)
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, textures[i])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input)
  })
  ;[pair.go, pair.back].forEach((field, i) => {
    gl.activeTexture(gl.TEXTURE2 + i)
    gl.bindTexture(gl.TEXTURE_2D, textures[2 + i])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, field.w, field.h, 0, gl.RG, gl.FLOAT, field.data)
  })
  gl.uniform1f(gpu.f, f)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return { width: w, height: h, at, draw: (ctx, ...box) => ctx.drawImage(canvas, ...box) }
}

/** El mismo montaje con flujo óptico en todos los vídeos que lo necesiten. */
export const smoothAll = (project) => { const all = (list) => list.map((c) => ({ ...c, smooth: 'flow' })); return { ...project, clips: all(project.clips), overlays: all(project.overlays) } }
