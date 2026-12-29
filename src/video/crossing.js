/**
 * Transiciones de cine: los dos planos entran en la gráfica y se mezclan como luz, no como color de pantalla.
 * Las de cámara promedian muchas posiciones entre un instante y el siguiente: es el desenfoque de movimiento de verdad.
 * `clip.transition`: { type, duration, dir?, amount? }. Los tipos y sus direcciones están en model.js.
 */
import { smooth } from './smooth'

const KINDS = ['pan', 'push', 'roll', 'warp', 'shake', 'dissolve', 'flash', 'leak', 'filmburn', 'luma', 'defocus', 'slip', 'softwipe', 'sweep', 'ink', 'slices', 'glass', 'melt']
export const isCrossing = (type) => type === 'morph' || KINDS.includes(type)
const WAYS = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1], in: [1, 0], out: [-1, 0] } // hacia dónde se va la imagen

const SHADER = `#version 300 es
precision highp float; in vec2 p; out vec4 o; uniform sampler2D a, b; uniform int kind; uniform float f, k; uniform vec2 size, dir;
const float PI = 3.14159265;
float rnd(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 v) { vec2 i = floor(v), u = fract(v); u = u * u * (3. - 2. * u); return mix(mix(rnd(i), rnd(i + vec2(1, 0)), u.x), mix(rnd(i + vec2(0, 1)), rnd(i + 1.), u.x), u.y); }
float fbm(vec2 v) { float s = 0., w = .5; for (int i = 0; i < 5; i++) { s += w * noise(v); v = v * 2.03 + 17.; w *= .5; } return s; }
vec4 lin(vec4 c) { return vec4(pow(c.rgb, vec3(2.2)), c.a); }
vec4 A(vec2 q) { return lin(texture(a, q)); }
vec4 B(vec2 q) { return lin(texture(b, q)); }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// Arranca y frena despacio, y va muy rápido en el centro, que es donde se cambia de plano.
float cam(float t) { return t < .5 ? 16. * t * t * t * t * t : 1. - pow(2. - 2. * t, 5.) / 2.; }
float hill(float t) { return 1. - abs(2. * t - 1.); }
vec2 zoom(vec2 q, float z) { return (q - .5) / z + .5; }
vec2 turn(vec2 q, float g) { vec2 r = vec2(size.x / size.y, 1.); vec2 d = (q - .5) * r; return vec2(d.x * cos(g) - d.y * sin(g), d.x * sin(g) + d.y * cos(g)) / r + .5; }
// La luz que se pasa de blanco se reparte entre los tres colores, como en la película.
vec3 spill(vec3 c) { vec3 over = max(c - 1., 0.); return min(c + dot(over, vec3(.333)) * .6, 1.); }
void main() {
  vec2 q = p; float wide = size.x / size.y; vec2 px = p * size;
  float grit = fract(52.9829189 * fract(dot(px, vec2(.06711056, .00583715)))); vec4 c = vec4(0);
  if (kind <= 4) {
    const int N = 40; float open = kind == 4 ? .1 : .075;
    for (int i = 0; i < N; i++) {
      float t = clamp(f + ((float(i) + grit) / float(N) - .5) * open, 0., 1.); bool first = t < .5; float s = cam(t), r = first ? s : s - 1.; vec2 w = q;
      if (kind == 0) w = q + dir * r * 2. * k;
      else if (kind == 1) w = zoom(q, exp(r * 1.7 * k * dir.x));
      else if (kind == 2) w = zoom(turn(q, r * PI * k * dir.x), 1. + .3 * sin(PI * s));
      else if (kind == 3) { vec2 d = (q - .5) * vec2(wide, 1.); w = .5 + (q - .5) * (1. + dot(d, d) * 1.5 * k * hill(s) * dir.x) / (exp(r * 1.1 * k * dir.x) * (1. + .5 * k * hill(s))); }
      else { float h = pow(hill(t), 1.5) * k; vec2 d = vec2(noise(vec2(t * 26., 3.)), noise(vec2(t * 26., 9.))) - .5; w = zoom(turn(q, (noise(vec2(t * 20., 21.)) - .5) * .16 * h), 1. + .16 * h) + d * .22 * h; }
      c += first ? A(w) : B(w);
    }
    c /= float(N);
  }
  else if (kind == 5) c = mix(A(q), B(q), f * f * (3. - 2. * f));
  else if (kind == 6) {
    float h = pow(hill(f), 2.) * k; bool first = f < .5; vec4 g = vec4(0); c = first ? A(q) : B(q);
    for (int i = 0; i < 40; i++) { float n = float(i) * 2.39996, d = sqrt((float(i) + grit) / 40.); vec2 w = q + vec2(cos(n) / wide, sin(n)) * d * .09; vec4 v = first ? A(w) : B(w); g += v * smoothstep(.15, .8, luma(v.rgb)) * (1. - d) * (1. - d) * 4.; }
    c.rgb = spill(c.rgb * (1. + 14. * h * h) + g.rgb / 40. * 9. * h + vec3(1., .93, .8) * pow(h, 4.) * .9 * c.a);
  }
  else if (kind == 7) {
    float e = pow(sin(PI * f), .8) * k; c = mix(A(q), B(q), smoothstep(.32, .68, f)); vec2 d = vec2(q.x * wide, q.y); vec3 l = vec3(0);
    float x = mix(-.35, 1.35, f) * wide, veil = .55 + .9 * fbm(vec2(d.x * 1.6 - f * 2., d.y * .7 + 4.));
    l += vec3(1., .28, .04) * exp(-pow((d.x - x + .35 * (d.y - .5)) / (.34 * wide), 2.)) * 1.5;
    l += vec3(1., .62, .22) * exp(-pow((d.x - x * .9 - .12 - .1 * sin(d.y * 2. + f * 3.)) / (.16 * wide), 2.)) * .85;
    l += vec3(.85, .06, .28) * exp(-dot(d - vec2(wide * (1.1 - f), .15), d - vec2(wide * (1.1 - f), .15)) / .22) * .8;
    c.rgb = spill(c.rgb + l * veil * e * c.a);
  }
  else if (kind == 8) {
    vec2 v = vec2(q.x * wide, q.y); float n = noise(v * 1.5 + vec2(f * .6, 7.)) * .62 + noise(v * 3.4 + 31. - f) * .26 + fbm(v * 9.) * .12; n = smoothstep(.12, .88, n);
    float edge = f * 1.5 - .25 - n, m = smoothstep(-.02, .02, edge), h = hill(f);
    float hot = exp(-pow(edge / .05, 2.)), glow = exp(-pow(edge / (.24 * k), 2.)); c = mix(A(q), B(q), m); float on = smoothstep(0., .25, h);
    c.rgb = spill(c.rgb * (1. - .5 * glow * on * (1. - m)) + (vec3(1., .22, .03) * glow * .75 + vec3(1., .6, .22) * hot * 1.1) * on * c.a);
    c.rgb *= 1. + .12 * on * (rnd(vec2(floor(f * 24.), 5.)) - .5);
  }
  else if (kind == 9) { vec4 x = A(q); float l = 0., s = .8; for (int i = 0; i < 16; i++) { float n = float(i) * 2.39996, d = sqrt((float(i) + grit) / 16.) * .012; l += pow(luma(A(q + vec2(cos(n) / wide, sin(n)) * d).rgb), 1. / 2.2) / 16.; } float m = smoothstep(0., 1., clamp((f * (1. + s) - (dir.x > 0. ? 1. - l : l)) / s, 0., 1.)); c = mix(x, B(q), m); }
  else if (kind == 10) {
    float r = pow(sin(PI * f), 1.4) * .05 * k, m = smoothstep(.3, .7, f), total = 0.;
    for (int i = 0; i < 72; i++) { float n = float(i) * 2.39996 + grit * 6.283, d = sqrt((float(i) + .5) / 72.); vec2 w = q + vec2(cos(n) / wide, sin(n)) * d * r; vec4 v = mix(A(w), B(w), m); float g = 1. + 9. * pow(luma(v.rgb), 3.) * smoothstep(0., .01, r); c += v * g; total += g; }
    c /= total;
  }
  else if (kind == 11) {
    float h = hill(f), gap = .06; const int N = 20;
    for (int i = 0; i < N; i++) {
      float t = clamp(f + ((float(i) + grit) / float(N) - .5) * .05, 0., 1.), y = q.y + dir.y * cam(t) * (1. + gap) * 4., n = floor(y / (1. + gap)), u = y - n * (1. + gap);
      vec2 w = vec2(q.x + (noise(vec2(t * 30., 2.)) - .5) * .02 * k * h, u); vec4 v = abs(n) < 2. ? A(w) : B(w); c += u > 1. ? vec4(.012, .008, .005, 1) : v; }
    c /= float(N); c.rgb = spill(c.rgb * (1. + h * k * .7 * rnd(vec2(floor(f * 30.), 3.))) + vec3(1., .5, .15) * h * h * k * .12 * c.a);
  }
  else if (kind == 12 || kind == 13) {
    float s = kind == 12 ? .3 * k : .12, x = dot(q - .5, -dir) + .5, at = mix(-s, 1. + s, f * f * (3. - 2. * f)); c = mix(B(q), A(q), smoothstep(at - s, at + s, x));
    if (kind == 13) { float d = x - at, e = smoothstep(0., .15, hill(f)); vec3 l = vec3(1., .86, .62) * exp(-pow(d / .035, 2.)) * 2.2 + vec3(1., .55, .2) * exp(-abs(d) / .13) * .75; c.rgb = spill(c.rgb + l * k * e * c.a); }
  }
  else if (kind == 14) {
    vec2 d = vec2((q.x - .5) * wide, q.y - .5); vec2 v = d * 2.4; float n = fbm(v + 2.2 * vec2(fbm(v + 3.), fbm(v + 11.))); float r = length(d) / length(vec2(wide, 1.) * .5);
    float s = .05, x = n * .75 + r * .55, m = 1. - smoothstep(-s, s, x - mix(-.1, 1.4, f)); vec4 u = A(q); float wet = smoothstep(.22, 0., x - mix(-.1, 1.4, f)) * k; u.rgb *= 1. - .75 * min(1., wet); c = mix(u, B(q), m);
  }
  else if (kind == 15) {
    bool tall = abs(dir.y) > .5; float n = tall && wide < 1. ? 5. : 7., i = floor((tall ? q.x : q.y) * n), side = mod(i, 2.) * 2. - 1.; vec2 way = (tall ? vec2(0, 1) : vec2(1, 0)) * side * (dir.x + dir.y); const int N = 24;
    for (int j = 0; j < N; j++) { float t = clamp(f + ((float(j) + grit) / float(N) - .5) * .05, 0., 1.), s = cam(clamp(t * 1.3 - .3 * i / (n - 1.), 0., 1.)); vec2 w = q + way * s; float g = tall ? w.y : w.x; c += g >= 0. && g <= 1. ? A(w) : B(w - way); }
    c /= float(N);
  }
  else if (kind == 16) {
    float n = wide < 1. ? 9. : 16., u = fract(q.x * n) - .5, h = pow(sin(PI * f), 2.) * k; vec2 w = q + vec2(-u * h * .22, 0); float m = smoothstep(.0, 1., clamp(f * 1.6 - .6 * (floor(q.x * n) + .5) / n, 0., 1.)); float s = .006 * h;
    for (int i = 0; i < 12; i++) { vec2 v = w + vec2((float(i) + grit - 6.) * s * .45, 0); vec4 x = mix(A(v), B(v), m); c += vec4(mix(A(v + vec2(s, 0)), B(v + vec2(s, 0)), m).r, x.g, mix(A(v - vec2(s, 0)), B(v - vec2(s, 0)), m).b, x.a); }
    c /= 12.; c.rgb = spill(c.rgb * (1. - .35 * h * smoothstep(.25, .5, abs(u))) + vec3(1) * h * .1 * smoothstep(.08, .0, abs(u + .3)) * c.a);
  }
  else {
    vec2 v = vec2(q.x * wide, q.y) * 1.7; vec2 bend = vec2(noise(v + 5. + f), noise(v + 23. - f)); vec2 flow = vec2(noise(v + bend * 1.4 + f * .7), noise(v + bend.yx * 1.4 + 9. - f * .7)) - .5; float s = f * f * (3. - 2. * f);
    c = mix(A(q + flow * s * .5 * k), B(q - flow * (1. - s) * .5 * k), smoothstep(.3, .7, f + flow.x * .35 * hill(f)));
  }
  o = vec4(pow(max(c.rgb, 0.), vec3(1. / 2.2)), c.a);
}`

let gpu = null
let tried = false
function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  add(gl.FRAGMENT_SHADER, SHADER)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('Transiciones:', gl.getProgramInfoLog(program), gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join()); return null }
  gl.useProgram(program)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  ;['a', 'b'].forEach((name, i) => {
    gl.uniform1i(gl.getUniformLocation(program, name), i)
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    // En espejo: al mover la imagen, por el borde entra su propia continuación y no un hueco negro.
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
  })
  return { canvas, gl, at: Object.fromEntries(['kind', 'f', 'k', 'size', 'dir'].map((name) => [name, gl.getUniformLocation(program, name)])) }
}
function ready() {
  if (gpu?.gl.isContextLost()) { gpu = null; tried = false }
  if (gpu || tried) return gpu
  tried = true
  return (gpu = start())
}
/** Para exportar: mejor avisar que sacar otra transición. */
export function requireCrossings(project) {
  if (project.clips.some((c) => KINDS.includes(c.transition?.type)) && !ready()) throw new Error('Este ordenador no puede hacer las transiciones de cine. Cámbialas por «Fundir».')
}

const pages = [] // un par por nivel: un subproyecto puede tener su transición dentro de otra
let depth = 0
/** Dibuja el paso de un plano a otro. `paint(ctx, n)`: pinta en ctx el que sale (0) o el que entra (1). Devuelve false si no se puede. */
export function drawCrossing(ctx, W, H, { type, dir, amount = 1 }, p, id, paint) {
  if (type !== 'morph' && !ready()) return false
  const pair = (pages[depth] ??= [0, 1].map(() => new OffscreenCanvas(1, 1).getContext('2d')))
  depth++
  try {
    pair.forEach((page, n) => {
      if (page.canvas.width !== W || page.canvas.height !== H) Object.assign(page.canvas, { width: W, height: H }); else page.clearRect(0, 0, W, H)
      page.save()
      paint(page, n)
      page.restore()
    })
  } finally { depth-- }
  const [a, b] = pair.map((page) => page.canvas)
  if (type === 'morph') { drawMorph(ctx, W, H, a, b, p, id); return true }
  const { canvas, gl, at } = gpu
  if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H })
  gl.viewport(0, 0, W, H)
  ;[a, b].forEach((image, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image) })
  gl.uniform1i(at.kind, KINDS.indexOf(type))
  gl.uniform1f(at.f, p)
  gl.uniform1f(at.k, amount)
  gl.uniform2f(at.size, W, H)
  gl.uniform2f(at.dir, ...(WAYS[dir] ?? [1, 0]))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  ctx.save()
  ctx.globalCompositeOperation = 'copy'
  ctx.drawImage(canvas, 0, 0, W, H)
  ctx.restore()
  return true
}

let turns = 0
/** Corte fluido: la misma persona en dos tomas parecidas. Se inventan las imágenes que las unen; si no se parecen, se funden. */
function drawMorph(ctx, W, H, a, b, p, id) {
  const from = ++turns // los dos planos avanzan: cada imagen se mide de nuevo
  const picture = (canvas, at) => ({ at, media: 'morph', width: W, height: H, draw: (target, ...box) => target.drawImage(canvas, ...box) })
  const next = picture(b, from + 0.4)
  const start = { ...picture(a, from), next }
  const f = Math.min(0.97, Math.max(0, p))
  const made = smooth(start, { id: `morph-${id}`, smooth: 'flow', apart: 0.05 }, from + f * 0.4, 0, W)
  if (made !== start && made.at !== next.at) { made.draw(ctx, 0, 0, W, H); return }
  ctx.drawImage(a, 0, 0)
  ctx.globalAlpha = p * p * (3 - 2 * p)
  ctx.drawImage(b, 0, 0)
  ctx.globalAlpha = 1
}
