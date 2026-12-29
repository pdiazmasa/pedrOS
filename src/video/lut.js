/** Tablas de color (LUT): archivos .cube y las conversiones de V-Log y S-Log3, calculadas aquí. */
import { brushOf, personIn, SIDE } from './cutout'
import { gradeTable } from './grade'
import { original } from './library'

export const LOGS = [{ id: 'vlog', label: 'V-Log (Panasonic)' }, { id: 'slog3', label: 'S-Log3 (Sony)' }]

const CURVES = {
  // V-Log / V-Gamut
  vlog: {
    linear: (v) => (v < 0.181 ? (v - 0.125) / 5.6 : 10 ** ((v - 0.598206) / 0.241514) - 0.00873),
    matrix: [1.806576, -0.695697, -0.110879, -0.17009, 1.305955, -0.135865, -0.025206, -0.154468, 1.179674],
  },
  // S-Log3 / S-Gamut3.Cine
  slog3: {
    linear: (v) => (v >= 171.2102946929 / 1023 ? 10 ** ((v * 1023 - 420) / 261.5) * 0.19 - 0.01 : ((v * 1023 - 95) * 0.01125) / (171.2102946929 - 95)),
    matrix: [1.6269474, -0.5401385, -0.0868089, -0.1785155, 1.4179409, -0.2394254, -0.0444361, -0.1959199, 1.240356],
  },
}

/** Luz → pantalla: Rec.709 con las altas luces comprimidas, para que no se quemen de golpe. */
function display(x) {
  const light = Math.max(0, x)
  const knee = 0.6
  const soft = light < knee ? light : knee + (1 - knee) * (1 - Math.exp(-(light - knee) / (1 - knee) / 1.6))
  return Math.min(1, soft < 0.018 ? soft * 4.5 : 1.099 * soft ** 0.45 - 0.099)
}

function fromLog(id) {
  const { linear, matrix: m } = CURVES[id]
  const size = 33
  const data = new Float32Array(size ** 3 * 3)
  let i = 0
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const [R, G, B] = [r, g, b].map((v) => linear(v / (size - 1)))
    data[i++] = display(m[0] * R + m[1] * G + m[2] * B)
    data[i++] = display(m[3] * R + m[4] * G + m[5] * B)
    data[i++] = display(m[6] * R + m[7] * G + m[8] * B)
  }
  return { size, data }
}

function parseCube(text) {
  let size = 0
  const values = []
  let [min, max] = [[0, 0, 0], [1, 1, 1]]
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('TITLE')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'LUT_3D_SIZE') size = Number(parts[1])
    else if (parts[0] === 'LUT_1D_SIZE') throw new Error('Esta LUT es de una dimensión. Hace falta una 3D.')
    else if (parts[0] === 'DOMAIN_MIN') min = parts.slice(1, 4).map(Number)
    else if (parts[0] === 'DOMAIN_MAX') max = parts.slice(1, 4).map(Number)
    else if (/^[-+.\d]/.test(line)) values.push(Number(parts[0]), Number(parts[1]), Number(parts[2]))
  }
  if (!(size >= 2 && size <= 65) || values.length !== size ** 3 * 3 || values.some(Number.isNaN)) throw new Error('Esta LUT no se puede leer.')
  if (min.some((v) => v !== 0) || max.some((v) => v !== 1)) throw new Error('Esta LUT usa un rango de color no compatible.')
  return { size, data: Float32Array.from(values) }
}

/* ── Se aplica en la tarjeta gráfica ── */
const tables = new Map() // id → { size, data }
const failed = new Map() // id → motivo
let gpu = null

/** La gráfica, lista. Si Windows la ha reiniciado, se empieza de nuevo. */
function ready() {
  if (!gpu || gpu.gl.isContextLost()) gpu = start()
  return gpu
}

function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!gl) return null
  gl.getExtension('OES_texture_float_linear')
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  add(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; precision highp sampler3D;
    in vec2 p; out vec4 o; uniform sampler2D image; uniform sampler3D lut; uniform float size, amount, soft, range, person, brush; uniform vec4 fine; uniform vec3 low, high; uniform float sat; uniform vec3 key; uniform sampler2D mask, paint;
    vec2 tone(vec3 c) { return vec2(-.169 * c.r - .331 * c.g + .5 * c.b, .5 * c.r - .419 * c.g - .081 * c.b); }
    // El recorte llega en pequeño: cada punto se fía de los vecinos que se le parecen, y así el borde sigue al dibujo.
    float cut(vec3 c) { float sum = 0., total = 0.;
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 q = p + vec2(x, y) / float(textureSize(mask, 0).x); vec3 d = texture(image, q).rgb - c; float w = exp(-dot(d, d) * 40. - float(x * x + y * y) * .15); sum += texture(mask, q).r * w; total += w; }
      return smoothstep(.3, .75, sum / total); }
    void main() { vec4 c = texture(image, p); float a = 1.;
      if (person > 0.) a = cut(c.rgb);
      if (range > 0.) {
        a *= smoothstep(range, range + soft, distance(tone(c.rgb), tone(key)));
        // El reflejo del fondo en los bordes: ese color no puede destacar sobre los otros dos.
        if (key.g >= key.r && key.g >= key.b) c.g = min(c.g, max(c.r, c.b)); else if (key.b >= key.r) c.b = min(c.b, max(c.r, c.g)); else c.r = min(c.r, max(c.g, c.b));
      }
      if (brush > 0.) { vec4 b = texture(paint, p); a = max(a, b.r) * (1. - b.g); }
      if (amount > 0.) c.rgb = mix(c.rgb, texture(lut, clamp(c.rgb, 0., 1.) * (size - 1.) / size + .5 / size).rgb, amount);
      // Luces, sombras, matiz y nitidez.
      if (fine.w > 0.) { vec2 s = 1. / vec2(textureSize(image, 0)); vec3 near = (texture(image, p + vec2(s.x, 0)).rgb + texture(image, p - vec2(s.x, 0)).rgb + texture(image, p + vec2(0, s.y)).rgb + texture(image, p - vec2(0, s.y)).rgb) / 4.; c.rgb += (texture(image, p).rgb - near) * fine.w * 1.6; }
      float light = dot(c.rgb, vec3(.299, .587, .114));
      c.rgb += c.rgb * (fine.x * .45 * smoothstep(.35, 1., light)) + fine.y * .3 * light * (1. - smoothstep(0., .6, light)) * 2.2 + fine.y * .03 * (1. - smoothstep(0., .4, light));
      c.rgb += vec3(.05, -.07, .05) * fine.z * smoothstep(0., .25, light);
      c.rgb = mix(vec3(light), c.rgb, sat);
      c.rgb += low * (1. - smoothstep(0., .55, light)) * (.25 + light) * 1.6 + high * smoothstep(.35, .9, light);
      c = clamp(c, 0., 1.);
      o = vec4(c.rgb * a, a); }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('LUT:', gl.getProgramInfoLog(program)); return null }
  gl.useProgram(program)
  const at = (name) => gl.getUniformLocation(program, name)
  gl.uniform1i(at('image'), 0)
  gl.uniform1i(at('lut'), 1)
  gl.uniform1i(at('mask'), 2)
  gl.uniform1i(at('paint'), 3)
  for (const unit of [2, 3, 0]) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  }
  return { canvas, gl, size: at('size'), amount: at('amount'), range: at('range'), soft: at('soft'), key: at('key'), fine: at('fine'), sat: at('sat'), low: at('low'), high: at('high'), person: at('person'), brush: at('brush'), textures: new Map(), input: new OffscreenCanvas(1, 1) }
}

function textureOf({ gl, textures }, id) {
  if (textures.has(id)) return textures.get(id)
  const { size, data } = tables.get(id)
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_3D, texture)
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, name, value)
  // 16 bits por color: con 8 se verían escalones en los cielos.
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, size, size, size, 0, gl.RGB, gl.FLOAT, data)
  textures.set(id, texture)
  return texture
}

/** Deja listas las LUT que usa el proyecto. Devuelve si había alguna nueva. */
export async function loadLuts(project) {
  const ids = new Set([...project.clips, ...project.overlays, ...project.effects].flatMap((c) => [c.lut?.id, c.person?.lut?.id]).filter(Boolean))
  let fresh = false
  for (const id of ids) {
    if (tables.has(id) || failed.has(id)) continue
    try {
      if (!ready()) throw new Error('Este ordenador no puede aplicar LUT.')
      const file = !CURVES[id] && (await original(id, 'lut'))
      if (!CURVES[id] && !file) continue // falta: ya lo avisa el editor
      tables.set(id, CURVES[id] ? fromLog(id) : parseCube(await file.text()))
      fresh = true
    } catch (e) {
      failed.set(id, e)
      throw e
    }
  }
  return fresh
}
/** Para exportar: mejor parar que sacar el vídeo sin su color. */
export async function requireLuts(project) {
  await loadLuts(project)
  for (const { lut, ...clip } of [...project.clips, ...project.overlays, ...project.effects]) {
    for (const one of [lut, clip.person?.lut]) if (one && !tables.has(one.id)) throw failed.get(one.id) ?? new Error('Falta una LUT.')
    if (transparent(clip) && !ready()) throw new Error('Este ordenador no puede quitar el fondo.')
  }
}

/** Si al clip se le quita parte de la imagen. */
export const transparent = ({ chroma, cutout, brush }) => Boolean(chroma || cutout || brush?.length)

/** Color de una tabla en un punto, repartiendo entre los ocho de alrededor. */
function sample({ size, data }, r, g, b, out) {
  const n = size - 1
  const p = [r, g, b].map((v) => Math.min(1, Math.max(0, v)) * n)
  const at = p.map((v) => Math.min(n - 1, Math.floor(v)))
  const part = p.map((v, i) => v - at[i])
  for (let c = 0; c < 3; c++) {
    let sum = 0
    for (let k = 0; k < 8; k++) {
      const [x, y, z] = [k & 1, (k >> 1) & 1, k >> 2]
      sum += data[(at[0] + x + (at[1] + y) * size + (at[2] + z) * size * size) * 3 + c] * (x ? part[0] : 1 - part[0]) * (y ? part[1] : 1 - part[1]) * (z ? part[2] : 1 - part[2])
    }
    out[c] = sum
  }
}
const graded = new Map() // color fino ya calculado: clave → { size, data }. Solo los últimos.
/** Tabla con la LUT del clip y su color fino juntos. Devuelve su clave. */
function gradedKey({ grade, lut }) {
  const table = lut && tables.get(lut.id)
  const amount = table ? lut.amount ?? 1 : 0
  const key = `fino:${table ? `${lut.id}:${amount}` : ''}:${JSON.stringify(grade)}`
  if (graded.has(key)) { const old = graded.get(key); graded.delete(key); graded.set(key, old) } else {
    const spot = [0, 0, 0]
    const made = gradeTable(grade, (r, g, b, out) => {
      if (!amount) { out[0] = r; out[1] = g; out[2] = b; return }
      sample(table, r, g, b, spot)
      out[0] = r + (spot[0] - r) * amount; out[1] = g + (spot[1] - g) * amount; out[2] = b + (spot[2] - b) * amount
    })
    graded.set(key, made)
    if (graded.size > 24) {
      const [oldest] = graded.keys()
      graded.delete(oldest)
      tables.delete(oldest)
      if (gpu?.textures.has(oldest)) { gpu.gl.deleteTexture(gpu.textures.get(oldest)); gpu.textures.delete(oldest) }
    }
    tables.set(key, made)
  }
  return key
}

const plain = { size: 2, data: new Float32Array(24) } // sin LUT: no se usa, pero la gráfica pide una
/** El fotograma con su LUT y sin su fondo, listo para dibujar, o el mismo si no lleva. */
export function applyLut(frame, clip, width, height, look = null) {
  const { lut, chroma, cutout, brush } = clip
  const fine = clip.grade && ready() ? gradedKey(clip) : null
  const table = (fine && tables.get(fine)) || (lut && tables.get(lut.id)) || ((transparent(clip) || look?.highlights || look?.shadows || look?.tint || look?.sharp || look?.low || look?.high) && plain)
  if (!table || !ready()) return frame
  const { gl, canvas, input } = gpu
  tables.set('plain', plain)
  const texture = textureOf(gpu, table === plain ? 'plain' : fine ?? lut.id)
  // Nunca se amplía antes de aplicar el color: basta el tamaño del original o el de destino.
  const scale = Math.min(1, Math.max(width / frame.width, height / frame.height))
  const [w, h] = [Math.max(1, Math.round(frame.width * scale)), Math.max(1, Math.round(frame.height * scale))]
  for (const c of [canvas, input]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  const context = input.getContext('2d', { alpha: false })
  frame.draw(context, 0, 0, w, h)
  gl.viewport(0, 0, w, h)
  gl.activeTexture(gl.TEXTURE0)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_3D, texture)
  const person = cutout ? personIn(frame, clip) : null
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.activeTexture(gl.TEXTURE2)
  if (person) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, SIDE, SIDE, 0, gl.RED, gl.FLOAT, person)
  gl.activeTexture(gl.TEXTURE3)
  if (brush?.length) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, brushOf(brush, frame.width / frame.height))
  gl.uniform4f(gpu.fine, look?.highlights ?? 0, look?.shadows ?? 0, look?.tint ?? 0, look?.sharp ?? 0)
  gl.uniform1f(gpu.sat, look?.low || look?.high ? 1 + look.saturation : 1)
  gl.uniform3fv(gpu.low, look?.low ?? [0, 0, 0])
  gl.uniform3fv(gpu.high, look?.high ?? [0, 0, 0])
  gl.uniform1f(gpu.person, person ? 1 : 0)
  gl.uniform1f(gpu.brush, brush?.length ? 1 : 0)
  gl.uniform1f(gpu.size, table.size)
  gl.uniform1f(gpu.amount, table === plain ? 0 : fine ? 1 : lut.amount ?? 1)
  gl.uniform1f(gpu.range, chroma?.range ?? 0)
  gl.uniform1f(gpu.soft, chroma?.soft ?? 0.1)
  gl.uniform3f(gpu.key, ...[1, 3, 5].map((i) => parseInt((chroma?.color ?? '#000000').slice(i, i + 2), 16) / 255))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return { width: w, height: h, draw: (ctx, ...box) => ctx.drawImage(canvas, ...box) }
}
