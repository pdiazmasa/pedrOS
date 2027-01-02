/**
 * Catálogo de efectos: { id, label, group, glsl?, draw? }.
 * `glsl`: calcula el color `c` a partir de `p` (punto, de 0 a 1, con el cero arriba), `k` (intensidad), `t` (segundos), `wide` (ancho entre alto) y `beat` (cambia 24 veces por segundo).
 * `inks`: sus colores de fábrica, de oscuro a claro (de 2 a 4). Se cambian en cada efecto; dentro, `ink(n)`, `blend(claridad)` y `many`, cuántos son.
 * `draw(ctx, W, H, k, t)`: lo que se dibuja encima (letreros, marcas).
 */
export const HEAD = `#version 300 es
precision highp float; in vec2 p; out vec4 o; uniform sampler2D image; uniform float k, t; uniform vec2 size; uniform vec3 inks[4]; uniform int many;
vec3 ink(int i) { return inks[min(i, many - 1)]; }
vec3 blend(float g) { float s = clamp(g, 0., 1.) * float(many - 1); int i = int(floor(s)); return mix(ink(i), ink(i + 1), s - float(i)); }
const float TAU = 6.2831853;
float rnd(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 at(vec2 q) { return texture(image, q).rgb; }
vec2 zoom(vec2 q, float z) { return (q - .5) / z + .5; }
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
vec3 screen(vec3 a, vec3 b) { return 1. - (1. - a) * (1. - clamp(b, 0., 1.)); }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
vec3 hue(float h) { return clamp(abs(mod(h * 6. + vec3(0, 4, 2), 6.) - 3.) - 1., 0., 1.); }
float noise(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + 1.), f.x), f.y); }
float cloud(vec2 v) { return noise(v) * .5 + noise(v * 2.03 + 7.) * .27 + noise(v * 4.1 + 3.) * .15 + noise(v * 8.2) * .08; }
vec3 soften(vec2 q, float r) { float wide = size.x / size.y; vec3 sum = vec3(0); float total = 0.; for (int i = 0; i < 40; i++) { float a = float(i) * 2.39996, d = sqrt((float(i) + .5) / 40.), w = 1. - d * .6; sum += at(q + vec2(cos(a) / wide, sin(a)) * d * r) * w; total += w; } return sum / total; }
float edge(vec2 q, float s) { vec2 e = vec2(s / size.x * size.y, s); float a = lum(at(q - e)), b = lum(at(q + vec2(0, -e.y))), c = lum(at(q + vec2(e.x, -e.y))), d = lum(at(q - vec2(e.x, 0))), f = lum(at(q + vec2(e.x, 0))), g = lum(at(q + vec2(-e.x, e.y))), h = lum(at(q + vec2(0, e.y))), i = lum(at(q + e)); return length(vec2(c + 2. * f + i - a - 2. * d - g, g + 2. * h + i - a - 2. * b - c)); }
void main() { vec2 q = p; vec3 c; float wide = size.x / size.y; float beat = floor(t * 24.);
`
export const TAIL = '\no = vec4(c, 1); }'

/* ── Letreros de cámara ── */
const MONO = 'Consolas, "SF Mono", Menlo, monospace'
const two = (n) => String(Math.floor(n)).padStart(2, '0')
const clockText = (t, frames) => `${two(t / 3600)}:${two((t / 60) % 60)}:${two(t % 60)}${frames ? `:${two((t % 1) * 25)}` : ''}`
/** Prepara el lápiz. `u` es una centésima del lado corto. */
function pen(ctx, W, H, k, size = 4, color = '#fff') {
  const u = Math.min(W, H) / 100
  Object.assign(ctx, { globalAlpha: k, fillStyle: color, strokeStyle: color, lineWidth: u * 0.45, lineCap: 'butt', lineJoin: 'miter', textBaseline: 'middle', textAlign: 'left', font: `600 ${size * u}px ${MONO}`, shadowColor: 'rgba(0,0,0,.55)', shadowBlur: u * 0.8 })
  return u
}
function corners(ctx, x, y, w, h, arm) {
  ctx.beginPath()
  for (const [cx, sx] of [[x, 1], [x + w, -1]]) for (const [cy, sy] of [[y, 1], [y + h, -1]]) { ctx.moveTo(cx + sx * arm, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * arm) }
  ctx.stroke()
}
function battery(ctx, x, y, u, part = 0.7) {
  ctx.strokeRect(x, y - u * 1.6, u * 7, u * 3.2)
  ctx.fillRect(x + u * 7.3, y - u * 0.7, u * 0.7, u * 1.4)
  ctx.fillRect(x + u * 0.7, y - u * 0.9, u * 5.6 * part, u * 1.8)
}
function recording(ctx, x, y, u, t, text = 'REC') {
  const { fillStyle } = ctx
  if (t % 1 < 0.6) { ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(x + u * 1.6, y, u * 1.6, 0, 7); ctx.fill() }
  ctx.fillStyle = fillStyle
  ctx.fillText(text, x + u * 4.6, y)
}
function viewfinder(ctx, W, H, k, t) {
  const u = pen(ctx, W, H, k)
  const m = u * 6
  corners(ctx, m, m, W - m * 2, H - m * 2, u * 9)
  corners(ctx, W / 2 - u * 13, H / 2 - u * 9, u * 26, u * 18, u * 3)
  ctx.beginPath(); ctx.moveTo(W / 2 - u * 2.4, H / 2); ctx.lineTo(W / 2 + u * 2.4, H / 2); ctx.moveTo(W / 2, H / 2 - u * 2.4); ctx.lineTo(W / 2, H / 2 + u * 2.4); ctx.stroke()
  recording(ctx, m + u * 5, m + u * 7.5, u, t)
  battery(ctx, W - m - u * 13, m + u * 7.5, u)
  ctx.fillText(clockText(t, true), m + u * 5, H - m - u * 7.5)
  ctx.textAlign = 'right'
  ctx.fillText('4K 25', W - m - u * 5, H - m - u * 7.5)
}
function photo(ctx, W, H, k, t) {
  const u = pen(ctx, W, H, k, 3.6)
  const span = 2.5
  const now = t % span
  ctx.globalAlpha = k * 0.75
  // Los puntos de enfoque: se enciende uno justo antes de cada foto.
  for (let y = -1; y <= 1; y++) for (let x = -2; x <= 2; x++) if (x || y) ctx.strokeRect(W / 2 + x * u * 14 - u * 2, H / 2 + y * u * 12 - u * 2, u * 4, u * 4)
  ctx.globalAlpha = k
  ctx.strokeStyle = now > span - 0.7 ? '#34c759' : '#fff'
  ctx.lineWidth = u * 0.8
  ctx.strokeRect(W / 2 - u * 4, H / 2 - u * 4, u * 8, u * 8)
  ctx.shadowBlur = 0
  ctx.fillStyle = 'rgba(0,0,0,.72)'
  ctx.fillRect(0, H - u * 9, W, u * 9)
  ctx.fillStyle = '#b7f4a5'
  ;['1/250', 'f/2.8', 'ISO 400'].forEach((text, i) => { ctx.textAlign = ['left', 'center', 'right'][i]; ctx.fillText(text, [u * 6, W / 2, W - u * 6][i], H - u * 4.3) })
  // El disparo: el obturador tapa un instante y destella.
  if (t >= span && now < 0.05) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H) } else if (t >= span && now < 0.3) { ctx.globalAlpha = k * (1 - (now - 0.05) / 0.25) * 0.85; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H) }
}
function cctv(ctx, W, H, k, t) {
  const u = pen(ctx, W, H, k, 4.2)
  ctx.fillText('CAM 01', u * 6, u * 7)
  ctx.textAlign = 'right'
  ctx.fillText(clockText(t + 82347), W - u * 6, u * 7)
  ctx.textAlign = 'left'
  recording(ctx, u * 6, H - u * 7, u, t)
}
function drone(ctx, W, H, k, t) {
  const u = pen(ctx, W, H, k, 3.4)
  const tilt = Math.sin(t * 0.7) * 0.05
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(tilt)
  ctx.beginPath()
  for (const side of [-1, 1]) { ctx.moveTo(side * u * 9, 0); ctx.lineTo(side * u * 24, 0); ctx.lineTo(side * u * 24, u * 2) }
  ctx.moveTo(-u * 3, 0); ctx.lineTo(0, -u * 2); ctx.lineTo(u * 3, 0)
  ctx.stroke()
  ctx.restore()
  const [high, fast] = [62 + Math.sin(t * 0.4) * 9 + t * 0.8, 31 + Math.sin(t * 1.1) * 4]
  ctx.fillText(`H ${high.toFixed(1)} m`, u * 6, H - u * 12)
  ctx.fillText(`V ${fast.toFixed(1)} km/h`, u * 6, H - u * 6.5)
  ctx.textAlign = 'right'
  ctx.fillText(`D ${(240 + t * 7).toFixed(0)} m`, W - u * 6, H - u * 12)
  ctx.fillText('GPS 14', W - u * 6, H - u * 6.5)
  ctx.textAlign = 'left'
  battery(ctx, W - u * 14, u * 7, u, 0.82)
  recording(ctx, u * 6, u * 7, u, t, clockText(t).slice(3))
  // La regla de altura, que se mueve.
  ctx.beginPath()
  for (let i = -6; i <= 6; i++) { const y = H / 2 + i * u * 4 + ((high * 4) % 4) * u; ctx.moveTo(W - u * 6, y); ctx.lineTo(W - u * (i % 2 ? 8 : 10), y) }
  ctx.stroke()
}
function night(ctx, W, H, k, t) {
  const u = pen(ctx, W, H, k, 3.8, '#baffb4')
  recording(ctx, u * 7, u * 8, u, t)
  battery(ctx, W - u * 15, u * 8, u, 0.45)
  ctx.fillText('IR', u * 7, H - u * 8)
}

/* ── Lo que cae o flota: `n` capas de cuadros, con algo distinto en cada uno ── */
const fall = (body) => `c = at(q); for (int i = 0; i < 5; i++) { float n = float(i); ${body} }`

export const EFFECTS = [
  /* Los de siempre van con el mismo dibujo, para que los vídeos ya hechos no cambien. */
  { id: 'viewfinder', label: 'Visor de cámara', group: 'Cámara', draw: viewfinder },
  { id: 'photo', label: 'Cámara de fotos', group: 'Cámara', draw: photo },
  { id: 'cctv', label: 'Cámara de seguridad', group: 'Cámara', draw: cctv, glsl: `
    q = .5 + (p - .5) * (1. + .25 * k * (dot(p - .5, p - .5) * 2. - 1.) * .5); c = at((floor(q * vec2(420. * wide, 420.)) + .5) / vec2(420. * wide, 420.)); float g = lum(c); c = mix(c, vec3(g) * vec3(.92, 1.03, .97) * 1.08, k * .9);
    c *= 1. - .14 * k * step(.5, fract(p.y * 210.)); c += (rnd(floor(q * vec2(300. * wide, 300.)) + beat) - .5) * .16 * k; c += .05 * k * smoothstep(.06, 0., abs(fract(p.y - t * .13) - .5)); c *= 1. - .45 * k * smoothstep(.45, .8, length(p - .5));` },
  { id: 'drone', label: 'Pantalla de dron', group: 'Cámara', draw: drone },
  { id: 'night', label: 'Visión nocturna', group: 'Cámara', draw: night, glsl: `
    float g = pow(lum(at(q)), .8) * .88 + lum(soften(q, .02)) * .14 + .04; g += (rnd(floor(q * vec2(400. * wide, 400.)) + beat) - .5) * .28; g *= 1. - .12 * sin(p.y * 900.); vec3 n = vec3(.16, 1., .28) * g + vec3(.5) * smoothstep(.85, 1.3, g);
    n *= 1. - .85 * smoothstep(.32, .62, length((p - .5) * vec2(min(wide, 1.4), 1.) / max(1., min(wide, 1.4)) * 1.1)); c = mix(at(q), n, k);` },
  { id: 'thermal', label: 'Cámara térmica', group: 'Cámara', glsl: `
    float g = clamp(lum(soften(q, .008)) * 1.12, 0., 1.); vec3 h = g < .25 ? mix(vec3(.02, 0, .16), vec3(.33, 0, .6), g * 4.) : g < .5 ? mix(vec3(.33, 0, .6), vec3(.9, .15, .3), g * 4. - 1.) : g < .75 ? mix(vec3(.9, .15, .3), vec3(1, .65, .05), g * 4. - 2.) : mix(vec3(1, .65, .05), vec3(1, 1, .85), g * 4. - 3.); c = mix(at(q), h, k);` },
  { id: 'fisheye', label: 'Ojo de pez', group: 'Cámara', glsl: 'vec2 d = p - .5; float r = dot(d, d) * 2.; q = .5 + d * (1. + 1.5 * k * r) / (1. + 1.5 * k); c = at(q) * (1. - .55 * k * smoothstep(.45, 1., r));' },
  { id: 'peephole', label: 'Mirilla', group: 'Cámara', glsl: 'vec2 d = (p - .5) * vec2(wide, 1.) / min(wide, 1.); float r = length(d) / .46; q = .5 + (p - .5) * (.75 + .9 * r * r * r); c = mix(at(p), at(q) * smoothstep(1., .93, r) * (1. - .5 * r * r), k);' },
  { id: 'binocular', label: 'Prismáticos', group: 'Cámara', glsl: `vec2 d = (p - .5) * vec2(wide, 1.); d += vec2(sin(t * 1.3), cos(t * 1.7)) * .006 * k; float s = min(wide * .27, .42), r = s * 1.02; float a = min(length(d - vec2(s * .82, 0)), length(d + vec2(s * .82, 0)));
    q = zoom(p + vec2(sin(t * 1.3), cos(t * 1.7)) * .008 * k, 1. + .35 * k); vec3 v = mix(at(q), soften(q, .02), smoothstep(r * .7, r, a)); c = mix(at(p), v * smoothstep(r, r * .94, a), k);` },
  { id: 'autofocus', label: 'Buscar el foco', group: 'Cámara', glsl: 'float s = fract(t / 3.); float r = s < .12 ? s / .12 : s < .2 ? 1. - (s - .12) / .08 * 1. : s < .26 ? (s - .2) / .06 * .35 : max(0., .35 - (s - .26) * 8.); c = soften(zoom(q, 1. + .02 * r * k), .045 * k * r);' },
  { id: 'tremble', label: 'Sacudida', group: 'Cámara', glsl: 'vec2 d = vec2(rnd(vec2(beat, 1.)), rnd(vec2(beat, 2.))) - .5; c = at(zoom(q, 1. + .06 * k) + d * .045 * k);' },
  { id: 'pulse', label: 'Golpe de zoom', group: 'Cámara', glsl: 'float b = pow(1. - fract(t * 2.), 3.); c = at(zoom(q, 1. + .25 * k * b));' },

  { id: 'mono', label: 'Blanco y negro', group: 'Película', glsl: 'c = at(q); float g = lum(c); g = mix(g, g * g * (3. - 2. * g), .45); c = mix(c, vec3(g), k);' },
  { id: 'noir', label: 'Cine negro', group: 'Película', glsl: 'float g = lum(at(q)); g = smoothstep(.12, .82, g); g += (rnd(floor(q * vec2(540. * wide, 540.)) + beat) - .5) * .14; g *= 1. - .8 * smoothstep(.28, .78, length(p - .5)); c = mix(at(q), vec3(g), k);' },
  { id: 'sepia', label: 'Sepia', group: 'Película', glsl: 'c = at(q); c = mix(c, lum(c) * vec3(1.14, .97, .74) + vec3(.04, .02, 0), k);' },
  { id: 'old', label: 'Película antigua', group: 'Película', glsl: `
    q += (vec2(rnd(vec2(beat, 5.)), rnd(vec2(beat, 6.))) - .5) * .005 * k; c = at(q); float g = dot(c, vec3(.3, .59, .11)); c = mix(c, g * vec3(1.12, .96, .74), k);
    c += (rnd(floor(q * vec2(480. * wide, 480.)) + beat) - .5) * .2 * k; c *= 1. - .12 * k * rnd(vec2(beat, 9.)); float line = rnd(vec2(floor(t * 5.), 11.)); c += .25 * k * step(abs(q.x - line), .0012) * step(.5, rnd(vec2(floor(t * 5.), 13.)));
    c *= 1. - k * .8 * smoothstep(.35, .85, length((p - .5) * vec2(1., 1.)));` },
  { id: 'super8', label: 'Súper 8', group: 'Película', glsl: `
    float b8 = floor(t * 18.); q += (vec2(rnd(vec2(b8, 5.)), rnd(vec2(b8, 6.))) - .5) * vec2(.004, .009) * k; c = at(q); c = mix(c, mix(vec3(lum(c)), c, .82) * vec3(1.1, 1., .8) * .94 + vec3(.07, .035, .01), k);
    c += (rnd(floor(q * vec2(420. * wide, 420.)) + b8) - .5) * .2 * k; c *= 1. + (rnd(vec2(b8, 3.)) - .5) * .12 * k; vec2 d = abs(p - .5) * vec2(wide, 1.) - vec2(wide, 1.) * .5 + .075; float r = length(max(d, 0.)) - .05; c *= 1. - k * smoothstep(-.006, .006, r); c *= 1. - .4 * k * smoothstep(.4, .75, length(p - .5));` },
  { id: 'dust', label: 'Polvo y rayas', group: 'Película', glsl: `
    c = at(q); float b8 = floor(t * 12.); vec2 a = q * vec2(wide, 1.); for (int i = 0; i < 9; i++) { float n = float(i); if (rnd(vec2(n, b8)) < .45) continue; vec2 s = vec2(rnd(vec2(n, b8 + 1.)) * wide, rnd(vec2(n, b8 + 2.))), d = rot(n + b8) * (a - s); d.y += sin(d.x * 60. + n) * .004; float w = n < 6. ? .0035 : .0012, l = n < 6. ? .004 : .03; float m = smoothstep(1.2, .8, length(d / vec2(l, w))); c = mix(c, vec3(n < 4. ? .96 : .05), m * k * .85); }
    float x = rnd(vec2(floor(t * 3.), 31.)); c += .2 * k * smoothstep(.0016, .0006, abs(q.x - x - .002 * sin(q.y * 9.))) * step(.4, rnd(vec2(floor(t * 3.), 37.)));` },
  { id: 'leak', label: 'Fugas de luz', group: 'Película', glsl: `
    c = at(q); vec2 a = p * vec2(wide, 1.); float side = smoothstep(.15, .62, abs(p.x - .5) + .16 * sin(t * .6)); float n = cloud(a * 1.3 + vec2(t * .32, -t * .14)); float l = smoothstep(.38, .85, n + side * .28) * (.35 + side); vec3 warm = mix(vec3(1., .26, .03), vec3(1., .66, .16), smoothstep(.45, .8, n)); warm = mix(warm, vec3(1., .16, .3), .3 * noise(a * .8 - t * .2)); c = screen(c, warm * l * 1.05 * k);` },
  { id: 'burnt', label: 'Película quemada', group: 'Película', glsl: `
    c = at(q); vec2 a = p * vec2(wide, 1.); float n = cloud(a * 2.6 + vec2(0, t * .1)); float rise = k * (.27 + .16 * sin(t * 1.4)); float e = n + (length(p - .5) - .5) * .7; float b = smoothstep(1. - rise, 1. - rise + .22, e + .28); vec3 fire = mix(vec3(.85, .16, .02), vec3(1., .82, .3), smoothstep(.2, .7, b)); fire = mix(fire, vec3(1., .99, .92), smoothstep(.65, 1., b)); c = mix(c * (1. - .35 * smoothstep(0., .3, b)), fire, smoothstep(.05, .55, b));` },
  { id: 'strip', label: 'Tira de película', group: 'Película', glsl: `
    float m = .085 / max(wide, .56); vec2 z = (p - vec2(m, 0)) / vec2(1. - 2. * m, 1.); float jump = floor(t * 24.); z.y += (rnd(vec2(jump, 2.)) - .5) * .006; bool in_ = z.x > 0. && z.x < 1.; c = at(vec2(z.x, z.y)); if (!in_) { float side = p.x < .5 ? p.x : 1. - p.x; vec2 h = vec2((side - m * .5) * wide, (fract(p.y * 11. + t * 1.5) - .5) / 11.); float r = length(max(abs(h) - vec2(.02, .02), 0.)) - .006; c = mix(vec3(.93, .9, .82), vec3(.045, .04, .035), smoothstep(-.001, .0015, r)); } c = mix(at(p), c, step(.02, k)); c += (rnd(floor(q * vec2(540. * wide, 540.)) + beat) - .5) * .08 * k;` },
  { id: 'grain', label: 'Grano', group: 'Película', glsl: 'c = at(q); c += (rnd(floor(q * vec2(540. * wide, 540.)) + beat) - .5) * .28 * k;' },
  { id: 'bars', label: 'Barras de cine', group: 'Película', glsl: 'float h = k * .5 * max(0., 1. - wide / 2.39); if (wide < 1.) h = .12 * k; c = at(q) * step(h, q.y) * step(q.y, 1. - h);' },

  { id: 'vhs', label: 'Cinta VHS', group: 'Retro', glsl: `
    q.x += (.0025 * sin(q.y * 40. + t * 6.) + .02 * smoothstep(.97, 1., sin(q.y * 3. - t * 1.7))) * k; float s = .004 * k;
    c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s * 2., 0)).b); c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), .25 * k); c *= 1. - .16 * k * (.5 + .5 * sin(q.y * 700.)); c += (rnd(vec2(floor(q.x * 320.), floor(q.y * 240.)) + beat) - .5) * .13 * k;` },
  { id: 'crt', label: 'Televisor antiguo', group: 'Retro', glsl: `
    vec2 d = p - .5; q = .5 + d * (1. + .32 * k * dot(d, d)) * (1. + .02 * k); vec2 e = smoothstep(vec2(.5), vec2(.492), abs(q - .5)); c = at(q) * 1.12 + soften(q, .012) * .22 * k; float y = q.y * 250.; c *= 1. - .38 * k * pow(abs(sin(y * 3.14159)), 1.6); float x = mod(floor(q.x * 250. * wide * 3.), 3.); c *= mix(vec3(1), vec3(x == 0. ? 1.18 : .86, x == 1. ? 1.18 : .86, x == 2. ? 1.18 : .86), k);
    c *= 1. - .1 * k * smoothstep(.2, 0., abs(fract(q.y - t * .22) - .5)); c *= mix(1., e.x * e.y, k); c *= 1. - .45 * k * smoothstep(.4, .75, length(d));` },
  { id: 'static', label: 'Sin señal', group: 'Retro', glsl: `
    float roll = smoothstep(.75, 1., noise(vec2(t * 2.5, 4.))); q.y = fract(q.y + roll * k * fract(t * 1.7)); q.x += (noise(vec2(q.y * 40., beat)) - .5) * .09 * k * (.3 + roll); float n = rnd(floor(p * vec2(300. * wide, 300.)) + beat); float band = smoothstep(.35, .75, noise(vec2(p.y * 7. - t * 3., beat * .2))); c = mix(at(q), vec3(n), k * clamp(.25 + band * .55 + roll * .4, 0., 1.));` },
  { id: 'eight', label: 'Videojuego de 8 bits', group: 'Retro', glsl: `
    vec2 g = vec2(144. * wide, 144.) * mix(2.4, 1., k); vec2 cell = floor(q * g); c = at((cell + .5) / g); vec2 b = mod(cell, 2.); float d = (b.x == b.y ? (b.x == 0. ? 0. : .25) : b.x > b.y ? .5 : .75) - .375; c = mix(vec3(lum(c)), c, 1.45); c = floor(clamp(c + d * .22, 0., 1.) * 4. + .5) / 4.;` },
  { id: 'pocket', label: 'Consola de bolsillo', group: 'Retro', glsl: `
    vec2 g = vec2(150. * wide, 150.); vec2 cell = floor(q * g); float l = lum(at((cell + .5) / g)); vec2 b = mod(cell, 2.); l += ((b.x == b.y ? (b.x == 0. ? 0. : .25) : b.x > b.y ? .5 : .75) - .375) * .28; l = floor(clamp(l, 0., .999) * 4.); vec3 z = l < 1. ? vec3(.06, .2, .1) : l < 2. ? vec3(.2, .39, .2) : l < 3. ? vec3(.52, .66, .12) : vec3(.68, .78, .2); vec2 f = fract(q * g); z *= 1. - .16 * step(.86, max(f.x, f.y)); c = mix(at(q), z, k);` },

  { id: 'glow', label: 'Resplandor', group: 'Luz', glsl: `
    vec3 sum = vec3(0); float total = 0.; for (int i = 0; i < 48; i++) { float a = float(i) * 2.39996; float d = sqrt((float(i) + .5) / 48.); vec3 v = max(at(q + vec2(cos(a) / wide, sin(a)) * d * .035) - .45, 0.) * 1.8; float w = 1. - d * .6; sum += v * w; total += w; } c = 1. - (1. - at(q)) * (1. - sum / total * k);` },
  { id: 'dream', label: 'Sueño', group: 'Luz', glsl: 'c = at(q); vec3 s = soften(q, .035); c = mix(c, screen(c, s * s) * .5 + s * .5, .8 * k); c = mix(c, vec3(1., .97, .95), .55 * k * smoothstep(.3, .8, length(p - .5)));' },
  { id: 'rays', label: 'Rayos de sol', group: 'Luz', glsl: `
    c = at(q); vec2 from = vec2(.5 + .22 * sin(t * .25), -.12); vec3 sum = vec3(0); float w = 1.; for (int i = 0; i < 36; i++) { vec2 v = mix(q, from, float(i) / 36. * .75); sum += max(at(clamp(v, 0., 1.)) - .52, 0.) * w; w *= .965; } vec2 d = (p - from) * vec2(wide, 1.); float beams = .55 + .45 * noise(vec2(atan(d.x, d.y) * 11., t * .35)); c = screen(c, (sum / 36. * 4. + .34 * smoothstep(1.25, .1, length(d))) * vec3(1., .88, .64) * beams * k);` },
  { id: 'anamorphic', label: 'Destellos de cine', group: 'Luz', glsl: 'c = at(q); vec3 sum = vec3(0); for (int i = -24; i <= 24; i++) { float x = float(i) / 24.; vec3 v = at(q + vec2(x * .3, 0)); sum += smoothstep(.62, .95, lum(v)) * v * (1. - abs(x)); } c = screen(c, sum / 24. * vec3(.35, .62, 1.) * 2.1 * k);' },
  { id: 'stars', label: 'Brillos', group: 'Luz', glsl: `
    c = at(q); float s = 0.; for (int j = 0; j < 4; j++) { float a = float(j) * TAU / 8. + .2; vec2 d = vec2(cos(a) / wide, sin(a)) * (mod(float(j), 2.) == 0. ? .055 : .028); for (int i = -8; i <= 8; i++) { float x = float(i) / 8.; vec2 v = q + d * x; s += smoothstep(.74, .97, lum(at(v))) * pow(1. - abs(x), 2.) * (.5 + .5 * sin(t * 5. + rnd(floor(v * 24.)) * 40.)); } } c = screen(c, vec3(1., .96, .86) * s * .36 * k);` },
  { id: 'bokeh', label: 'Luces de fondo', group: 'Luz', glsl: `
    c = at(q); vec2 a = p * vec2(wide, 1.); for (int i = 0; i < 22; i++) { float n = float(i); vec2 s = vec2(fract(rnd(vec2(n, 1.)) + t * .012 * (rnd(vec2(n, 5.)) - .5)) * (wide + .2) - .1, fract(rnd(vec2(n, 2.)) - t * .02 * (.4 + rnd(vec2(n, 6.)))) * 1.2 - .1); float r = .025 + .06 * rnd(vec2(n, 3.)), d = length(a - s) / r; float m = smoothstep(1., .92, d) * (.55 + .45 * smoothstep(.5, .95, d)); vec3 h = mix(vec3(1., .72, .35), hue(rnd(vec2(n, 4.))), .35); c = screen(c, h * m * .42 * k * (.6 + .4 * sin(t * 1.3 + n * 2.))); }` },
  { id: 'rainbow', label: 'Arcoíris', group: 'Luz', glsl: 'c = at(q); float d = p.x * .8 * wide + p.y * .55 - fract(t * .06) * 3.2 + .7; d = fract(d / 1.6) * 1.6; float m = smoothstep(0., .1, d) * smoothstep(.5, .4, d); c = screen(c, hue(d * 1.75) * m * .5 * k * (.6 + .4 * cloud(p * 3.)));' },
  { id: 'prism', label: 'Prisma', group: 'Luz', glsl: 'float a = t * .35; vec2 d = vec2(cos(a) / wide, sin(a)) * .07 * k; float e = smoothstep(.08, .5, length(p - .5)); c = at(q); vec3 g = vec3(at(q + d).r, at(q + d * 1.35).g, at(q + d * 1.7).b), h = vec3(at(q - d * 1.7).r, at(q - d * 1.35).g, at(q - d).b); c = mix(c, max(c * .8, (g + h) * .62), e * k * .85);' },
  { id: 'disco', label: 'Luces de discoteca', group: 'Luz', glsl: 'c = at(q); float b = floor(t * 2.); vec3 l = hue(rnd(vec2(b, 1.))), m = hue(rnd(vec2(b, 2.))); vec2 a = (p - .5) * vec2(wide, 1.); float x = .5 + .5 * sin(atan(a.y + .75, a.x) * 9. + t * 2.2); vec3 v = mix(l, m, smoothstep(.2, .8, p.x)); c = mix(c, c * (v * 1.5 + .25) + v * .14 * smoothstep(.6, 1., x), k);' },
  { id: 'flash', label: 'Destellos', group: 'Luz', glsl: 'c = mix(at(q), vec3(1), k * pow(1. - fract(t * 2.), 4.));' },
  { id: 'blinkout', label: 'Apagones', group: 'Luz', glsl: 'float n = rnd(vec2(floor(t * 3.), 3.)); c = at(q) * (1. - k * .92 * step(.55, n));' },
  { id: 'vignette', label: 'Viñeta', group: 'Luz', glsl: 'c = at(q) * (1. - k * smoothstep(.3, .8, length(q - .5)));' },

  { id: 'blur', label: 'Desenfoque', group: 'Enfoque', glsl: `
    vec3 sum = vec3(0); float total = 0.; float r = .03 * k; for (int i = 0; i < 48; i++) { float a = float(i) * 2.39996; float d = sqrt((float(i) + .5) / 48.); vec3 v = at(q + vec2(cos(a) / wide, sin(a)) * d * r); float w = 1. - d * .6; sum += v * w; total += w; } c = sum / total;` },
  { id: 'edges', label: 'Bordes desenfocados', group: 'Enfoque', glsl: 'c = soften(q, .04 * k * smoothstep(.2, .62, length(p - .5)));' },
  { id: 'tilt', label: 'Maqueta', group: 'Enfoque', glsl: 'c = soften(q, .032 * k * smoothstep(.09, .42, abs(p.y - .54))); float g = lum(c); c = mix(c, clamp((mix(vec3(g), c, 1.4) - .5) * 1.12 + .52, 0., 1.), k);' },
  { id: 'rush', label: 'Velocidad', group: 'Enfoque', glsl: 'vec3 sum = vec3(0); for (int i = 0; i < 20; i++) sum += at(zoom(q, 1. + .3 * k * float(i) / 20.)); c = sum / 20.;' },
  { id: 'spinblur', label: 'Giro borroso', group: 'Enfoque', glsl: 'vec3 sum = vec3(0); vec2 d = (q - .5) * vec2(wide, 1.); for (int i = 0; i < 32; i++) sum += at(rot((float(i) / 31. - .5) * .34 * k) * d / vec2(wide, 1.) + .5); c = sum / 32.;' },
  { id: 'streak', label: 'Barrido borroso', group: 'Enfoque', glsl: 'vec3 sum = vec3(0); for (int i = 0; i < 32; i++) sum += at(q + vec2((float(i) / 31. - .5) * .16 * k, 0)); c = sum / 32.;' },
  { id: 'sharp', label: 'Más nitidez', group: 'Enfoque', glsl: 'vec3 s = vec3(0); for (int i = 0; i < 8; i++) { float a = float(i) * TAU / 8.; s += at(q + vec2(cos(a) / wide, sin(a)) * .0018); } c = at(q); c = clamp(c + (c - s / 8.) * 2.2 * k, 0., 1.);' },

  { id: 'glitch', label: 'Interferencia', group: 'Digital', glsl: `
    float on = t < 0. ? 1. : step(.45, rnd(vec2(floor(t * 9.), 7.))); float band = floor(q.y * 18.);
    float shift = (rnd(vec2(band, beat)) - .5) * step(.7, rnd(vec2(band, beat + 3.))) * .16 * k * on; q.x += shift; float s = .012 * k * on;
    c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s, 0)).b);` },
  { id: 'rgb', label: 'Colores separados', group: 'Digital', glsl: 'float s = .012 * k * (1. + .5 * sin(t * 5.)); c = vec3(at(q + vec2(s, 0)).r, at(q).g, at(q - vec2(s, 0)).b);' },
  { id: 'blocks', label: 'Bloques rotos', group: 'Digital', glsl: `
    float b8 = floor(t * 8.); vec2 g = vec2(16. * wide, 16.), cell = floor(q * g), big = floor(q * g / 4.); float a = rnd(big + b8), b = rnd(cell + b8 * 1.7); if (a > .72) q += (vec2(rnd(big + b8 + 1.), rnd(big + b8 + 2.)) - .5) * .22 * k; if (b > .9) q = mix(q, (cell + .5) / g, k); c = at(q); if (b > .965) c = mix(c, c.gbr * 1.25, k); if (a > .9) c = mix(c, vec3(c.r * 1.3, c.g * .7, c.b * 1.35), k * .7);` },
  { id: 'pixel', label: 'Píxeles', group: 'Digital', glsl: 'float n = mix(260., 24., sqrt(k)); vec2 g = vec2(n * wide, n); c = at((floor(q * g) + .5) / g);' },
  { id: 'scan', label: 'Escáner', group: 'Digital', glsl: 'float y = fract(t * .38) * 1.2 - .1; float d = p.y - y; c = at(q); float e = edge(q, .0022); vec3 z = vec3(.1, 1., .75); c = mix(c, c * .35 + z * e * 1.4, k * step(d, 0.) * smoothstep(-.45, 0., d)); c = screen(c, z * k * (smoothstep(.006, 0., abs(d)) + .35 * smoothstep(.05, 0., abs(d))));' },
  { id: 'hologram', label: 'Holograma', group: 'Digital', glsl: `
    q.x += (rnd(vec2(floor(q.y * 60.), beat)) - .5) * .05 * k * step(.94, rnd(vec2(floor(q.y * 9.), floor(t * 7.)))); float g = (at(q + vec2(.004 * k, 0)).r + at(q).g + at(q - vec2(.004 * k, 0)).b) / 3.; vec3 h = vec3(.12, .72, 1.) * (g * 1.25 + edge(q, .002) * .7) * (.78 + .22 * sin(p.y * 620. - t * 14.)) * (.93 + .07 * sin(t * 31.)); h += vec3(.1, .5, .7) * .5 * smoothstep(.05, 0., abs(fract(p.y + t * .2) - .5)); c = mix(at(p), h, k);` },
  { id: 'negative', label: 'Negativo', group: 'Digital', glsl: 'c = at(q); c = mix(c, 1. - c, k);' },
  { id: 'duotone', label: 'Dos tintas', group: 'Digital', inks: ['#210f6b', '#905c71', '#ffd18f'], glsl: 'c = at(q); c = mix(c, blend(smoothstep(.05, .92, lum(c))), k);' },
  { id: 'onlyred', label: 'Solo el rojo', group: 'Digital', glsl: 'c = at(q); float r = smoothstep(.08, .22, c.r - max(c.g, c.b) * 1.06); c = mix(c, mix(vec3(lum(c)), c, r), k);' },
  { id: 'neon', label: 'Bordes de neón', group: 'Digital', glsl: 'float e = edge(q, .0018), s = edge(q, .006); vec3 h = hue(fract(p.x * .5 + p.y * .4 + t * .12)); c = mix(at(q), at(q) * .12 + h * (e * 1.5 + s * .45) + vec3(1) * smoothstep(.7, 1.6, e) * .6, k);' },

  { id: 'pencil', label: 'Lápiz', group: 'Dibujo', glsl: 'float g = lum(at(q)), s = lum(soften(q, .012)); float d = clamp(g / max(.02, s), 0., 1.); d = pow(d, 3.2); float h = .9 + .1 * noise(q * vec2(wide, 1.) * 420.); float line = .5 + .5 * sin((q.x * wide + q.y) * 620.); d *= 1. - (1. - smoothstep(.12, .55, g)) * .45 * line; c = mix(at(q), vec3(.98, .97, .94) * mix(.16, 1., d) * h, k);' },
  { id: 'comic', label: 'Cómic', group: 'Dibujo', glsl: `
    c = soften(q, .004); float g = lum(c); vec3 v = mix(vec3(g), c, 1.55); v = floor(clamp(v, 0., 1.) * 4. + .5) / 4.; vec2 a = rot(.78) * (q * vec2(wide, 1.)) * 110.; float d = length(fract(a) - .5); v *= 1. - .3 * smoothstep(.62, .2, g) * smoothstep(.42, .36, d); v *= 1. - smoothstep(.32, .6, edge(q, .0022)); c = mix(at(q), v, k);` },
  { id: 'dots', label: 'Puntos de imprenta', group: 'Dibujo', glsl: 'vec2 a = rot(.78) * (q * vec2(wide, 1.)) * 95.; vec2 m = rot(-.78) * ((floor(a) + .5) / 95.) / vec2(wide, 1.); vec3 v = at(m); float r = sqrt(1. - lum(v)) * .72, d = length(fract(a) - .5); vec3 ink = mix(vec3(lum(v)), v, 1.5) * .55; c = mix(at(q), mix(vec3(.97, .95, .9), ink, smoothstep(r, r - .09, d)), k);' },
  { id: 'oil', label: 'Pintura al óleo', group: 'Dibujo', glsl: `
    vec2 e = vec2(1. / wide, 1.) * mix(.0008, .0026, k); vec3 best = vec3(0); float least = 9.; for (int s = 0; s < 4; s++) { vec2 g = vec2(s == 0 || s == 2 ? -1. : 1., s < 2 ? -1. : 1.); vec3 m = vec3(0), v = vec3(0); for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) { vec3 z = at(q + vec2(x, y) * g * e); m += z; v += z * z; } m /= 25.; v = abs(v / 25. - m * m); float w = v.r + v.g + v.b; if (w < least) { least = w; best = m; } } float l = lum(best); c = mix(vec3(l), best, 1. + .25 * k);` },
  { id: 'engraving', label: 'Grabado', group: 'Dibujo', inks: ['#171a29', '#f5edd9'], glsl: 'float g = smoothstep(.02, .95, lum(soften(q, .003))); vec2 a = q * vec2(wide, 1.); float w = sin((a.y + .02 * sin(a.x * 9.) + g * .012) * 470.) * .5 + .5; float d = smoothstep(g - .12, g + .12, w * .92 + .04); c = mix(at(q), mix(ink(many - 1), ink(0), d), k);' },
  { id: 'poster', label: 'Cartel', group: 'Dibujo', inks: ['#0f2945', '#cc2426', '#739ea8', '#fae8b3'], glsl: 'c = soften(q, .005 * k); float g = lum(c); int n = many < 3 ? int(g > .46) : many < 4 ? int(g > .36) + int(g > .6) : int(g >= .28) + int(g >= .48) + int(g >= .68); vec3 v = ink(n); if (many > 3 && g > .44 && g < .52) v = mix(v, ink(2), step(.5, fract(p.y * 95.))); c = mix(at(q), v, k);' },

  { id: 'wave', label: 'Ondas', group: 'Deformar', glsl: 'q = zoom(q, 1. + .05 * k); q += vec2(sin(p.y * 13. + t * 3.), cos(p.x * 11. * wide + t * 2.4)) * vec2(.018 / wide, .012) * k; c = at(q);' },
  { id: 'heat', label: 'Calor', group: 'Deformar', glsl: 'vec2 a = p * vec2(wide, 1.); q += (vec2(noise(a * vec2(22., 11.) + vec2(0, t * 3.4)), noise(a * vec2(18., 9.) + vec2(9., t * 3.))) - .5) * .02 * k * smoothstep(-.2, 1., p.y); c = at(q); c = mix(c, c * vec3(1.08, 1., .88), k);' },
  { id: 'drop', label: 'Gota de agua', group: 'Deformar', glsl: 'vec2 d = (p - .5) * vec2(wide, 1.); float r = length(d) + 1e-4, u = fract(t * .5) * 1.5; float w = sin((r - u) * 55.) * exp(-pow((r - u) * 6., 2.)) * (1. - u / 1.5); q += d / r / vec2(wide, 1.) * w * .05 * k; c = at(q) + w * .13 * k;' },
  { id: 'water', label: 'Reflejo en el agua', group: 'Deformar', glsl: 'float h = .6; c = at(q); if (p.y > h) { float d = (p.y - h) / (1. - h); q = vec2(p.x + (sin(p.y * 90. - t * 3.) * .006 + (noise(vec2(p.x * 7., p.y * 60. - t * 2.)) - .5) * .03) * (.3 + d), h - (p.y - h) * 1.2 + sin(p.y * 60. - t * 4.) * .004); c = mix(at(p), at(q) * vec3(.62, .78, .92) * (1. - .35 * d) + .05 * smoothstep(.6, .9, noise(vec2(p.x * 12., p.y * 130. - t * 3.))), k); }' },
  { id: 'swirl', label: 'Remolino', group: 'Deformar', glsl: 'vec2 d = (p - .5) * vec2(wide, 1.); float r = length(d) / (.62 * max(1., wide * .8)); float a = pow(max(0., 1. - r), 2.) * 5. * k * (.5 - .5 * cos(t * 1.6 + 1.2)); c = at(rot(a) * d / vec2(wide, 1.) + .5);' },
  { id: 'bulge', label: 'Abombar', group: 'Deformar', glsl: 'vec2 d = (p - .5) * vec2(wide, 1.); float r = length(d) / (.55 * min(1., wide * 1.4)); float s = k * (.75 + .25 * sin(t * 2.)); q = r < 1. ? .5 + d * mix(1., pow(r, 1.4), s * .8 * (1. - r * r * r)) / vec2(wide, 1.) : p; c = at(q);' },
  { id: 'kaleido', label: 'Caleidoscopio', group: 'Deformar', glsl: 'vec2 d = (q - .5) * vec2(wide, 1.); float a = atan(d.y, d.x) + t * .3; float s = 6.28318 / 6.; a = abs(mod(a, s) - s / 2.); vec2 e = vec2(cos(a), sin(a)) * length(d); c = mix(at(p), at(abs(fract((vec2(e.x / wide, e.y) + .5) * .5) * 2. - 1.)), k);' },

  { id: 'mirror', label: 'Espejo', group: 'Pantalla partida', glsl: 'q.x = q.x > .5 ? 1. - q.x : q.x; c = mix(at(p), at(q), step(.01, k));' },
  { id: 'mirrory', label: 'Espejo de arriba abajo', group: 'Pantalla partida', glsl: 'q.y = q.y > .5 ? 1. - q.y : q.y; c = mix(at(p), at(q), step(.01, k));' },
  { id: 'thirds', label: 'Tres bandas', group: 'Pantalla partida', glsl: 'float n = floor(p.y * 3.), f = fract(p.y * 3.); q = vec2(p.x, .5 + (f - .5) / 3.); q = (q - .5) / (n == 1. ? 1. : 1.35) + .5; c = at(q); if (n != 1.) c = mix(c, vec3(lum(c)), .85); c *= smoothstep(0., .012, min(f, 1. - f) + (p.y < .02 || p.y > .98 ? 1. : 0.)); c = mix(at(p), c, step(.01, k));' },
  { id: 'four', label: 'Cuatro pantallas', group: 'Pantalla partida', glsl: 'c = mix(at(p), at(fract(p * 2.)), step(.01, k));' },
  { id: 'nine', label: 'Nueve pantallas', group: 'Pantalla partida', glsl: 'vec2 n = floor(p * 3.); float i = n.x + n.y * 3.; c = at(fract(p * 3.)); float on = mod(floor(t * 3.), 9.); vec3 h = hue(i / 9.); c = mix(c, mix(vec3(lum(c)) * (h * .8 + .5), c, step(abs(i - on), .5)), .85); c = mix(at(p), c, step(.01, k));' },
  { id: 'tunnel', label: 'Bucle infinito', group: 'Pantalla partida', glsl: 'float z = fract(t * .35); vec2 best = p; for (int i = 0; i < 9; i++) { float s = pow(.72, float(i) - z); vec2 d = (p - .5) / s; if (max(abs(d.x), abs(d.y)) < .5) best = d + .5; } c = mix(at(p), at(best), step(.01, k));' },

  { id: 'snow', label: 'Nieve', group: 'Ambiente', glsl: fall('vec2 a = p * vec2(wide, 1.) * (4. + n * 2.6); a.y -= t * (.75 + n * .16); a.x += sin(t * .6 + n + a.y * .4) * .35; vec2 i2 = floor(a), f = fract(a) - .5; vec2 s = (vec2(rnd(i2 + n), rnd(i2 + n + 9.)) - .5) * .6; float r = .05 + .1 * rnd(i2 + n + 4.); c = mix(c, vec3(1), k * smoothstep(r, r * .25, length(f - s)) * (.95 - n * .12) * step(.35, rnd(i2 + n + 2.)));') },
  { id: 'rain', label: 'Lluvia', group: 'Ambiente', glsl: `${fall('if (i > 3) break; vec2 a = rot(-.09) * (p * vec2(wide, 1.)) * vec2(26. + n * 13., 2.2 + n * .7); float col = floor(a.x); a.y -= t * (4.6 + n * .9) + rnd(vec2(col, n)) * 9.; float s = rnd(vec2(col, floor(a.y) + n)); float x = abs(fract(a.x) - .5); c += k * vec3(.72, .82, .95) * smoothstep(.09, .02, x) * step(.62, s) * smoothstep(.1, .55, fract(a.y)) * smoothstep(1., .75, fract(a.y)) * (.36 - n * .05);')} c = mix(c, c * vec3(.8, .89, 1.), k * .75);` },
  { id: 'fog', label: 'Niebla', group: 'Ambiente', glsl: 'c = at(q); vec2 a = p * vec2(wide, 1.); float n = cloud(a * 1.8 + vec2(t * .09, 0)) * .6 + cloud(a * 3.1 - vec2(t * .06, 2.)) * .4; c = mix(c, vec3(.84, .87, .9), k * clamp(smoothstep(.25, .8, n) * (.35 + p.y * .75), 0., .92));' },
  { id: 'embers', label: 'Chispas', group: 'Ambiente', glsl: 'c = at(q); vec2 a = p * vec2(wide, 1.); for (int i = 0; i < 34; i++) { float n = float(i), v = .16 + .3 * rnd(vec2(n, 2.)), l = fract(rnd(vec2(n, 1.)) + t * v); vec2 s = vec2(rnd(vec2(n, 3.)) * wide + sin(t * (1. + rnd(vec2(n, 6.))) + n) * .05, 1.05 - l * 1.15); float d = length((a - s) * vec2(1., .7)), r = .0022 + .003 * rnd(vec2(n, 4.)); float b = (1. - l) * (.65 + .35 * sin(t * 13. + n * 5.)); c += k * b * (vec3(1., .75, .35) * smoothstep(r, r * .3, d) * 1.5 + vec3(1., .34, .06) * .0011 / (d * d * 22. + .0022)); } c = min(c, 1.);' },
  { id: 'fireflies', label: 'Luciérnagas', group: 'Ambiente', glsl: 'c = at(q) * mix(1., .86, k); vec2 a = p * vec2(wide, 1.); for (int i = 0; i < 20; i++) { float n = float(i); vec2 s = vec2(rnd(vec2(n, 1.)) * wide, rnd(vec2(n, 2.))) + vec2(sin(t * .5 + n * 1.7), cos(t * .4 + n * 2.3)) * .07; float d = length(a - s), b = pow(.5 + .5 * sin(t * 1.6 + n * 3.1), 2.); c += k * b * (vec3(1., 1., .7) * smoothstep(.0045, .001, d) + vec3(.75, .95, .25) * .0006 / (d * d * 9. + .0015)); } c = min(c, 1.);' },
  { id: 'confetti', label: 'Confeti', group: 'Ambiente', glsl: fall('vec2 a = p * vec2(wide, 1.) * (5. + n * 1.8); a.y -= t * (1.25 + n * .2); a.x += n * .37; vec2 i2 = floor(a), f = fract(a) - .5; float s = rnd(i2 + n * 3.); vec2 m = (vec2(rnd(i2 + n), rnd(i2 + n + 5.)) - .5) * .5; vec2 d = rot(s * 6. + t * (1.5 + s * 2.)) * (f - m); d.y /= .25 + .75 * abs(sin(t * 4. * (.6 + s) + s * 9.)); c = mix(c, hue(floor(s * 77.) / 7.) * .85 + .12, k * step(.52, s) * step(abs(d.x), .085) * step(abs(d.y), .055));') },
  { id: 'bubbles', label: 'Pompas', group: 'Ambiente', glsl: 'c = at(q); vec2 a = p * vec2(wide, 1.); for (int i = 0; i < 14; i++) { float n = float(i), l = fract(rnd(vec2(n, 1.)) + t * (.05 + .06 * rnd(vec2(n, 2.)))), r = .022 + .05 * rnd(vec2(n, 4.)); vec2 s = vec2(rnd(vec2(n, 3.)) * wide + sin(t * .8 + n) * .03, 1.1 - l * 1.25), d = (a - s) / r; float m = length(d); if (m < 1.) { vec3 v = at(p - d * .02 * m * m) * 1.02 + hue(m * .7 + d.x * .25 + t * .05) * .28 * pow(m, 4.) + .5 * smoothstep(.24, .1, length(d - vec2(-.42, -.45))) + .35 * smoothstep(.9, 1., m); c = mix(c, v, k * smoothstep(1., .97, m)); } } c = min(c, 1.);' },
]
