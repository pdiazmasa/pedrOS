/**
 * Recorta a una persona o un objeto de un vídeo, fotograma a fotograma. Va en un proceso aparte: usa mucha memoria y, si falla, no tira el programa.
 * SAM 2.1 sigue lo que se ha marcado; Robust Video Matting saca el borde fino (pelo, dedos) de las personas; «unir» junta los dos.
 * Lo que ocupa poco se mira otra vez de cerca: a 256 × 256 para todo el plano, un objeto pequeño se quedaba en cuatro puntos.
 *  { start }  { models, edge, store, ffmpeg }
 *  { mark }   un fotograma y unos clics → { mask, alpha, width, height }: qué se recortaría
 *  { cut }    el clip entero → { stage, progress }… y deja en `out` un vídeo en grises y en `times` el instante de cada fotograma
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const { Readable, Transform } = require('stream')
const { pipeline } = require('stream/promises')
const ort = require('onnxruntime-node')

const SIDE = 1024 // lo que mira SAM
const LOW = 256 // lo que contesta
const SLOTS = 8
const POINTERS = 16
const say = (message) => process.send(message)
let setup = null

/* ── Dónde se calcula: la gráfica más rápida que dé el mismo resultado que el procesador ── */
const f32 = (data, dims) => new ort.Tensor('float32', data, dims)
const zeros = (...dims) => f32(new Float32Array(dims.reduce((a, b) => a * b)), dims)
const fileOf = (name) => (name === 'borde' ? path.join(setup.store, 'borde.onnx') : path.join(setup.models, `${name}.onnx`))
const open = (name, provider) => ort.InferenceSession.create(fileOf(name), { executionProviders: provider === 'cpu' ? ['cpu'] : [{ name: 'dml', deviceId: provider }, 'cpu'], enableMemPattern: false, enableCpuMemArena: false, executionMode: 'sequential', logSeverityLevel: 3 })

async function trial(provider) {
  const session = await open('guardar', provider)
  const wave = (n, k) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * k))
  const feeds = { feat: f32(wave(256 * 64 * 64, 0.37), [1, 256, 64, 64]), mask: f32(wave(LOW * LOW, 0.01), [1, 1, LOW, LOW]), score: f32(new Float32Array([1]), [1]), marked: f32(new Float32Array([0]), [1]) }
  await session.run(feeds)
  const from = performance.now()
  let out
  for (let i = 0; i < 3; i++) out = (await session.run(feeds)).memory.data
  const time = (performance.now() - from) / 3
  await session.release()
  return { provider, time, out }
}
let engine = null
async function pickEngine() {
  if (engine) return engine
  const reference = await trial('cpu')
  const found = [reference]
  if (process.platform === 'win32') for (let id = 0; id < 3; id++) {
    try {
      const one = await trial(id)
      let far = 0
      for (let i = 0; i < one.out.length; i++) { const d = Math.abs(one.out[i] - reference.out[i]); if (!(d <= far)) far = Number.isNaN(d) ? Infinity : d }
      if (far < 0.05) found.push(one)
    } catch { break /* no hay más gráficas */ }
  }
  found.sort((a, b) => a.time - b.time)
  engine = found[0].provider
  say({ engine: found.map(({ provider, time }) => `${provider === 'cpu' ? 'procesador' : `gráfica ${provider}`} ${time.toFixed(1)} ms`).join(', ') })
  return engine
}

const sessions = new Map()
async function run(name, feeds) {
  const provider = await pickEngine()
  if (!sessions.has(name)) sessions.set(name, open(name, provider).catch(() => open(name, 'cpu')).then((session) => ({ session, slow: provider === 'cpu' })))
  const known = await sessions.get(name)
  try { return await known.session.run(feeds) } catch (error) {
    if (known.slow) throw error
    // Esta pieza no va en la gráfica (o no le cabe): sigue en el procesador.
    say({ note: `${name}: ${error.message.slice(0, 200)}` })
    const session = await open(name, 'cpu')
    sessions.set(name, Promise.resolve({ session, slow: true }))
    return session.run(feeds)
  }
}

/** El modelo del borde se descarga una vez de la página de su autor (15 MB) y se comprueba que ha llegado entero. */
async function install() {
  const { url, sha256, size } = setup.edge
  const target = fileOf('borde')
  if (fs.existsSync(target)) return
  fs.mkdirSync(setup.store, { recursive: true })
  const temporary = `${target}.tmp`
  say({ stage: 'model', progress: 0 })
  const response = await fetch(url).catch(() => null)
  if (!response?.ok) throw new Error('No se ha podido bajar lo que hace falta para recortar. ¿Hay conexión?')
  const hash = crypto.createHash('sha256')
  let done = 0
  await pipeline(Readable.fromWeb(response.body), new Transform({ transform(chunk, _, next) { hash.update(chunk); done += chunk.length; say({ stage: 'model', progress: Math.min(1, done / size) }); next(null, chunk) } }), fs.createWriteStream(temporary))
  if (hash.digest('hex') !== sha256) { fs.rmSync(temporary, { force: true }); throw new Error('La descarga ha llegado incompleta. Inténtalo de nuevo.') }
  fs.renameSync(temporary, target)
}

/* ── Vídeo ── */
const children = new Set()
function ffmpeg(args, stdin = 'ignore') {
  const child = spawn(setup.ffmpeg, ['-hide_banner', ...args], { windowsHide: true, stdio: [stdin, 'pipe', 'pipe'] })
  children.add(child)
  let log = ''
  child.stderr.on('data', (chunk) => { log = (log + chunk).slice(-4000) })
  const closed = new Promise((resolve) => { child.on('error', (error) => resolve(error)); child.on('close', (code) => { children.delete(child); resolve(code ? new Error(log.trim().split('\n').at(-1) || `ffmpeg ${code}`) : null) }) })
  return { child, closed }
}
/** Fotogramas entre `from` y `to`, en RGB y a w × h: { data, at }. `at` es su instante de verdad, aunque el vídeo no vaya a ritmo fijo. */
async function* framesOf(file, from, to, w, h) {
  const part = /\.(jpe?g|png|webp|bmp|gif|avif)$/i.test(file) ? [] : ['-ss', from.toFixed(4), '-to', to.toFixed(4)] // una foto no tiene tiempos
  const { child, closed } = ffmpeg(['-nostdin', '-copyts', ...part, '-i', file, '-map', '0:v:0', '-an', '-vf', `scale=${w}:${h}:flags=area,format=rgb24,showinfo=checksum=0`, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'])
  const times = []
  let text = ''
  let wake = null
  child.stderr.on('data', (chunk) => {
    text += chunk
    const lines = text.split(/[\r\n]+/)
    text = lines.pop()
    for (const line of lines) { const found = /\bpts_time:\s*(-?[\d.]+)/.exec(line); if (found) times.push(Number(found[1])) }
    wake?.()
  })
  child.stderr.on('close', () => { text = null; wake?.() })
  const size = w * h * 3
  let buffer = Buffer.allocUnsafe(size)
  let filled = 0
  let count = 0
  try {
    for await (const chunk of child.stdout) {
      let start = 0
      while (start < chunk.length) {
        const n = Math.min(size - filled, chunk.length - start)
        chunk.copy(buffer, filled, start, start + n)
        filled += n; start += n
        if (filled < size) continue
        while (times.length <= count && text !== null) await new Promise((resolve) => { wake = resolve })
        yield { data: buffer, at: times[count++] }
        buffer = Buffer.allocUnsafe(size)
        filled = 0
      }
    }
    const error = await closed
    if (error) throw error
  } finally { child.kill() }
}
const UNIT = Float32Array.from({ length: 256 }, (_, i) => i / 255)
/** De RGB seguido a tres planos de 0 a 1. */
function planes(data, w, h) {
  const n = w * h
  const out = new Float32Array(n * 3)
  for (let i = 0, j = 0; i < n; i++, j += 3) { out[i] = UNIT[data[j]]; out[n + i] = UNIT[data[j + 1]]; out[2 * n + i] = UNIT[data[j + 2]] }
  return f32(out, [1, 3, h, w])
}

/* ── Máscara guardada en el proyecto: 256 × 256, contando tramos seguidos (empieza por los que no) ── */
function pack(logits) {
  const runs = []
  let [on, n] = [false, 0]
  for (const v of logits) { if (v > 0 === on) n++; else { runs.push(n); on = !on; n = 1 } }
  runs.push(n)
  return runs
}
function unpack(runs) {
  const out = new Float32Array(LOW * LOW).fill(-10)
  let i = 0
  runs.forEach((n, k) => { if (k % 2) out.fill(10, i, i + n); i += n })
  return out
}

/* ── SAM ── */
const NONE = { points: f32(new Float32Array(2), [1, 1, 2]), labels: new ort.Tensor('int64', new BigInt64Array([-1n]), [1, 1]) }
const nothing = zeros(1, 1, LOW, LOW)
const flag = (on) => f32(new Float32Array([on ? 1 : 0]), [1])
const look = (frame) => run('mirar', { image: planes(frame.data, SIDE, SIDE) })
const maskAt = (masks, k) => masks.data.slice(k * LOW * LOW, (k + 1) * LOW * LOW)

/** Lo marcado en un fotograma, listo para recordarlo. */
async function remember(seen, logits) {
  const mask = f32(logits, [1, 1, LOW, LOW])
  const { out } = await run('primero', { feat: seen.feat })
  const { pointers } = await run('decidir', { feat: out, high0: seen.high0, high1: seen.high1, ...NONE, prior: mask, known: flag(true) })
  const { memory } = await run('guardar', { feat: seen.feat, mask, score: flag(true), marked: flag(true) })
  return { memory: memory.data, pointer: pointers.data.slice(0, 256) }
}

/** Sigue lo marcado por un fotograma más. `marks`: [{ at, memory, pointer }]. `recent`: los anteriores, el último al final. */
async function track(seen, at, marks, recent, back) {
  const memories = zeros(SLOTS, 64, 64, 64)
  const order = new BigInt64Array(SLOTS)
  const pointers = zeros(POINTERS, 256)
  const distance = zeros(POINTERS)
  const present = zeros(SLOTS + POINTERS)
  const size = 64 * 64 * 64
  const near = [...marks].sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at)).slice(0, 2)
  near.forEach((m, k) => { memories.data.set(m.memory, k * size); present.data[k] = 1 })
  recent.slice(-6).reverse().forEach((m, k) => { memories.data.set(m.memory, (7 - k) * size); order[7 - k] = BigInt(6 - k); present.data[7 - k] = 1 })
  let n = 0
  const point = (pointer, away) => { if (n >= POINTERS) return; pointers.data.set(pointer, n * 256); distance.data[n] = away; present.data[SLOTS + n++] = 1 }
  for (const m of near) if (back ? m.at >= at : m.at <= at) point(m.pointer, Math.min(15, m.since))
  recent.slice(-15).reverse().forEach((m, k) => point(m.pointer, k + 1))
  const { out } = await run('recordar', { feat: seen.feat, memories, order: new ort.Tensor('int64', order, [SLOTS]), pointers, distance, present })
  const { masks, ious, pointers: made, score } = await run('decidir', { feat: out, high0: seen.high0, high1: seen.high1, ...NONE, prior: nothing, known: flag(false) })
  let best = 1
  for (const k of [2, 3]) if (ious.data[k] > ious.data[best]) best = k
  const logits = score.data[0] > 0 ? maskAt(masks, best) : new Float32Array(LOW * LOW).fill(-1024)
  const { memory } = await run('guardar', { feat: seen.feat, mask: f32(logits, [1, 1, LOW, LOW]), score, marked: flag(false) })
  recent.push({ memory: memory.data, pointer: made.data.slice(best * 256, (best + 1) * 256) })
  if (recent.length > 15) recent.shift()
  for (const m of marks) m.since++
  return logits
}

/* ── Borde fino ── */
class Edge {
  constructor(w, h) { this.w = w; this.h = h; this.ratio = f32(new Float32Array([Math.min(1, 720 / Math.max(w, h))]), [1]); this.state = null }

  async next(image) {
    // El primer fotograma se mira varias veces: el modelo afina con lo que ya ha visto.
    for (let n = this.state ? 1 : 4; n > 0; n--) {
      const [r1i, r2i, r3i, r4i] = this.state ?? Array.from({ length: 4 }, () => zeros(1, 1, 1, 1))
      const out = await run('borde', { src: image, r1i, r2i, r3i, r4i, downsample_ratio: this.ratio })
      this.state = [out.r1o, out.r2o, out.r3o, out.r4o]
      this.last = out.pha
    }
    return this.last
  }
}
/** Quita de la máscara de SAM los huecos falsos (el cristal de unas gafas: el borde fino ve ahí a la persona) y las motas sueltas. */
function mend(logits, pha, w, h) {
  const out = Float32Array.from(logits)
  const seen = new Uint8Array(LOW * LOW)
  const stack = []
  const groups = []
  for (let s = 0; s < seen.length; s++) {
    if (seen[s]) continue
    const on = logits[s] > 0
    const cells = []
    let [edge, sure] = [false, 0]
    seen[s] = 1
    stack.push(s)
    while (stack.length) {
      const i = stack.pop()
      const [x, y] = [i % LOW, (i / LOW) | 0]
      cells.push(i)
      if (!on) sure += pha[(((y + 0.5) * h) / LOW | 0) * w + (((x + 0.5) * w) / LOW | 0)]
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (a < 0 || b < 0 || a >= LOW || b >= LOW) { edge = true; continue }
        const j = b * LOW + a
        if (!seen[j] && logits[j] > 0 === on) { seen[j] = 1; stack.push(j) }
      }
    }
    groups.push({ on, cells, edge, sure: sure / cells.length })
  }
  const biggest = Math.max(0, ...groups.filter((g) => g.on).map((g) => g.cells.length))
  for (const { on, cells, edge, sure } of groups) {
    if (!on && (edge ? cells.length < 400 && sure > 0.6 : cells.length < 6 || (cells.length < 1500 && sure > 0.6))) for (const i of cells) out[i] = 8
    if (on && cells.length < Math.min(40, biggest / 5)) for (const i of cells) out[i] = -8
  }
  return out
}

/* ── De cerca ── */
const NEAR = 1024 // lado largo del trozo al juntar
/** Trozo de una imagen RGB, a w × h y en tres planos de 0 a 1. `spot`: [izquierda, arriba, ancho, alto], de 0 a 1. */
function patch(data, from, [left, top, wide, tall], w, h) {
  const n = w * h
  const out = new Float32Array(n * 3)
  const axis = (size, whole, start, part) => Array.from({ length: size }, (_, i) => {
    const at = Math.min(whole - 1, Math.max(0, (start + ((i + 0.5) / size) * part) * whole - 0.5))
    const low = Math.min(whole - 2, Math.floor(at))
    return [low, at - low]
  })
  const columns = axis(w, from.w, left, wide)
  axis(h, from.h, top, tall).forEach(([y, b], j) => {
    const row = y * from.w
    columns.forEach(([x, a], i) => {
      const [p, q] = [(row + x) * 3, (row + from.w + x) * 3]
      for (let c = 0; c < 3; c++) out[c * n + j * w + i] = ((data[p + c] * (1 - a) + data[p + 3 + c] * a) * (1 - b) + (data[q + c] * (1 - a) + data[q + 3 + c] * a) * b) / 255
    })
  })
  return f32(out, [1, 3, h, w])
}
/** Lo mismo con un solo plano de números. */
function plane(data, from, [left, top, wide, tall], w, h) {
  const out = new Float32Array(w * h)
  for (let j = 0; j < h; j++) {
    const v = Math.min(from.h - 1, Math.max(0, (top + ((j + 0.5) / h) * tall) * from.h - 0.5))
    const y = Math.min(from.h - 2, Math.floor(v))
    for (let i = 0; i < w; i++) {
      const u = Math.min(from.w - 1, Math.max(0, (left + ((i + 0.5) / w) * wide) * from.w - 0.5))
      const x = Math.min(from.w - 2, Math.floor(u))
      const [a, b, p] = [u - x, v - y, y * from.w + x]
      out[j * w + i] = (data[p] * (1 - a) + data[p + 1] * a) * (1 - b) + (data[p + from.w] * (1 - a) + data[p + from.w + 1] * a) * b
    }
  }
  return out
}
const LOWS = { w: LOW, h: LOW }
/** Dónde está lo recortado: [izquierda, arriba, derecha, abajo], de 0 a 1. */
function boundsOf(logits) {
  let [x0, y0, x1, y1] = [LOW, LOW, -1, -1]
  for (let i = 0; i < logits.length; i++) if (logits[i] > 0) { const [x, y] = [i % LOW, (i / LOW) | 0]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  return x1 < 0 ? null : [x0 / LOW, y0 / LOW, (x1 + 1) / LOW, (y1 + 1) / LOW]
}
/** El trozo que conviene mirar de cerca, o nada si lo recortado ya ocupa bastante. */
function spotOf(bounds) {
  if (!bounds) return null
  const side = Math.max(0.1, Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 1.7)
  if (side > 0.65) return null
  const place = (a, b) => Math.min(1 - side, Math.max(0, (a + b - side) / 2))
  return [place(bounds[0], bounds[2]), place(bounds[1], bounds[3]), side, side]
}
/** SAM otra vez, solo en ese trozo y partiendo de lo que ya se sabe. Si contesta otra cosa, vale lo de antes. */
async function closer(data, size, logits, spot) {
  const prior = plane(logits, LOWS, spot, LOW, LOW)
  const bounds = boundsOf(prior)
  if (!bounds) return prior
  const seen = await run('mirar', { image: patch(data, size, spot, SIDE, SIDE) })
  const { out } = await run('primero', { feat: seen.feat })
  const { masks } = await run('decidir', { feat: out, high0: seen.high0, high1: seen.high1, prior: f32(prior, [1, 1, LOW, LOW]), known: flag(true), points: f32(Float32Array.from(bounds, (v) => v * SIDE), [1, 2, 2]), labels: new ort.Tensor('int64', new BigInt64Array([2n, 3n]), [1, 2]) })
  const fine = maskAt(masks, 0)
  let [both, any] = [0, 0]
  for (let i = 0; i < fine.length; i++) { const [a, b] = [fine[i] > 0, prior[i] > 0]; if (a && b) both++; if (a || b) any++ }
  return both > any * 0.7 ? fine : prior
}
/** Junta máscara y borde en ese trozo y lo deja en su sitio del fotograma entero. */
async function joinNear(data, pha, fine, spot, w, h) {
  const size = { w, h }
  const scale = NEAR / Math.max(w, h)
  const [cw, ch] = [w, h].map((v) => Math.round((v * scale) / 8) * 8)
  const near = await join(patch(data, size, spot, cw, ch), f32(plane(pha.data, size, spot, cw, ch), [1, 1, ch, cw]), fine, cw, ch)
  const out = new Float32Array(w * h)
  const [x0, y0, x1, y1] = [Math.ceil(spot[0] * w), Math.ceil(spot[1] * h), Math.floor((spot[0] + spot[2]) * w), Math.floor((spot[1] + spot[3]) * h)]
  const back = plane(near, { w: cw, h: ch }, [(x0 / w - spot[0]) / spot[2], (y0 / h - spot[1]) / spot[3], (x1 - x0) / w / spot[2], (y1 - y0) / h / spot[3]], x1 - x0, y1 - y0)
  for (let y = y0; y < y1; y++) out.set(back.subarray((y - y0) * (x1 - x0), (y - y0 + 1) * (x1 - x0)), y * w + x0)
  return out
}
/** El recorte final de un fotograma. */
const join = async (image, pha, logits, w, h) => (await run('unir', { image, edge: pha, mask: f32(mend(logits, pha.data, w, h), [1, 1, LOW, LOW]) })).alpha.data
async function finish(data, edge, logits, near) {
  const image = planes(data, edge.w, edge.h)
  const pha = await edge.next(image)
  if (!logits) return pha.data
  if (near) return joinNear(data, pha, near.fine, near.spot, edge.w, edge.h)
  return join(image, pha, logits, edge.w, edge.h)
}
function bytes(alpha) {
  const out = Buffer.allocUnsafe(alpha.length)
  for (let i = 0; i < alpha.length; i++) out[i] = alpha[i] * 255 + 0.5
  return out
}
/** Medidas del recorte: el lado largo del original, con un tope, y múltiplos de 8. */
function fit(width, height, most) {
  const scale = Math.min(1, most / Math.max(width, height))
  return [width, height].map((v) => Math.max(64, Math.round((v * scale) / 8) * 8))
}

/* ── Marcar ── */
let still = null // último fotograma mirado: para que cada clic conteste al momento
async function mark({ file, time, points = [], box, prior, whole = true, width, height }) {
  await install()
  const key = `${file}|${time}`
  if (still?.key !== key) {
    const [w, h] = fit(width, height, 1280)
    const read = async (a, b) => { for await (const frame of framesOf(file, Math.max(0, time - 0.001), time + 1, a, b)) return frame; throw new Error('No se puede leer ese fotograma.') }
    const [small, big] = await Promise.all([read(SIDE, SIDE), read(w, h)])
    const seen = await look(small)
    const image = planes(big.data, w, h)
    const edge = new Edge(w, h)
    await edge.next(image)
    still = { key, seen, first: (await run('primero', { feat: seen.feat })).out, image, data: big.data, edge, w, h }
  }
  const { seen, first, image, edge, w, h } = still
  let logits = null
  if (points.length || box || prior) {
    const spots = [...(box ? [[box[0], box[1], 2], [box[2], box[3], 3]] : []), ...points.map(([x, y, yes]) => [x, y, yes ? 1 : 0])]
    if (!box) spots.push([0, 0, -1])
    const { masks, ious } = await run('decidir', {
      feat: first, high0: seen.high0, high1: seen.high1, prior: prior ? f32(unpack(prior), [1, 1, LOW, LOW]) : nothing, known: flag(prior),
      points: f32(Float32Array.from(spots.flatMap(([x, y, k]) => (k < 0 ? [0, 0] : [x * SIDE, y * SIDE]))), [1, spots.length, 2]),
      labels: new ort.Tensor('int64', BigInt64Array.from(spots, ([, , k]) => BigInt(k)), [1, spots.length]),
    })
    // Un solo clic es ambiguo (¿la cara?, ¿la camiseta?, ¿la persona?). Sobre una persona se coge entera o la parte, según se pida;
    // en un objeto, lo que el modelo ve más claro: «entero» podría ser todo el fondo.
    let which = 0
    if (points.length === 1 && !box && !prior) {
      const [x, y] = points[0]
      const human = edge.last.data[Math.min(h - 1, (y * h) | 0) * w + Math.min(w - 1, (x * w) | 0)] > 0.5
      which = ious.data[1] >= ious.data[2] ? 1 : 2
      // «Entera» solo si el modelo la ve de verdad: el borde fino a veces toma por persona lo que no lo es.
      const [all, part] = [ious.data[3], ious.data[which]]
      if (whole && (all > part || (human && all > 0.5 && all > part - 0.35))) which = 3
    }
    logits = maskAt(masks, which)
  }
  const spot = logits && spotOf(boundsOf(logits))
  const alpha = spot ? await joinNear(still.data, edge.last, await closer(still.data, { w, h }, logits, spot), spot, w, h) : logits ? await join(image, edge.last, logits, w, h) : edge.last.data
  return { mask: logits && pack(logits), alpha: bytes(alpha), width: w, height: h }
}

/* ── Recortar el clip ── */
async function cut({ file, from, to, marks, width, height, fps, out, times, encoder }) {
  await install()
  const low = new Map() // instante → máscara de SAM, en 8 bits
  const keyOf = (at) => Math.round(at * 1e4)
  const small8 = (logits) => { const small = new Int8Array(logits.length); for (let i = 0; i < small.length; i++) small[i] = Math.max(-127, Math.min(127, logits[i] * 10)); return small }
  const keep = (at, logits) => low.set(keyOf(at), small8(logits))
  const guess = Math.max(1, Math.round((to - from) * fps))
  let work = marks?.length ? guess * 2 : guess // seguir cuesta más o menos lo mismo que el borde
  let done = 0
  let shown = 0
  const step = () => { done++; if (performance.now() - shown > 250) { shown = performance.now(); say({ stage: 'cut', progress: Math.min(0.999, done / work) }) } }
  say({ stage: 'cut', progress: 0 })
  still = null // lo de marcar ya no hace falta y ocupa
  const [w, h] = fit(width, height, 1920)
  const near = new Map() // instante → { fine, spot }: lo pequeño, visto de cerca
  if (marks?.length) {
    const known = []
    for (const { t, mask } of marks) {
      for await (const frame of framesOf(file, Math.max(0, t - 0.001), t + 1, SIDE, SIDE)) { known.push({ at: frame.at, since: 0, ...(await remember(await look(frame), unpack(mask))) }); break }
    }
    if (!known.length) throw new Error('No se puede leer el fotograma marcado.')
    known.sort((a, b) => a.at - b.at)
    const origin = Math.min(to, Math.max(from, known[0].at))
    // Hacia delante desde lo primero que se marcó…
    let recent = []
    for await (const frame of framesOf(file, Math.max(0, origin - 0.001), to, SIDE, SIDE)) { keep(frame.at, await track(await look(frame), frame.at, known, recent, false)); step() }
    // …y hacia atrás, en tandas cortas para no llenar la memoria.
    recent = []
    for (const m of known) m.since = 0
    for (let end = origin; end > from + 1e-3;) {
      const start = Math.max(from, end - 24 / fps)
      const batch = []
      for await (const frame of framesOf(file, start, end, SIDE, SIDE)) if (!low.has(keyOf(frame.at))) batch.push(frame)
      for (const frame of batch.reverse()) { keep(frame.at, await track(await look(frame), frame.at, known, recent, true)); step() }
      end = start
    }
    // El trozo cubre también los fotogramas de al lado, para que no dé saltos.
    const spots = new Map()
    const seen = [...low].sort(([a], [b]) => a - b).map(([key, small]) => [key, boundsOf(small)])
    seen.forEach(([key, own], i) => {
      if (!own) return
      const around = seen.slice(Math.max(0, i - 4), i + 5).map(([, b]) => b).filter(Boolean)
      const spot = spotOf([Math.min(...around.map((b) => b[0])), Math.min(...around.map((b) => b[1])), Math.max(...around.map((b) => b[2])), Math.max(...around.map((b) => b[3]))]) ?? spotOf(own)
      if (spot) spots.set(key, spot)
    })
    if (spots.size) {
      work += spots.size
      for await (const frame of framesOf(file, from, to, w, h)) {
        const key = keyOf(frame.at)
        const spot = spots.get(key)
        if (!spot) continue
        near.set(key, { spot, fine: small8(await closer(frame.data, { w, h }, Float32Array.from(low.get(key), (v) => v / 10), spot)) })
        step()
      }
    }
    for (const name of ['mirar', 'decidir', 'recordar', 'guardar', 'primero']) if (sessions.has(name)) { const { session } = await sessions.get(name); sessions.delete(name); await session.release() } // la gráfica necesita el sitio para el borde
  }
  const temporary = `${out}.tmp.mp4`
  const rate = ['-b:v', `${Math.round((w * h) / 130000)}M`, '-g', '10', '-bf', '0']
  const writer = ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', '25', '-i', 'pipe:0', '-vf', 'scale=in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv', '-c:v', ...encoder, ...rate, '-movflags', '+faststart', temporary], 'pipe')
  writer.child.stdin.on('error', () => {}) // el motivo lo da `closed`
  const edge = new Edge(w, h)
  const instants = []
  try {
    for await (const frame of framesOf(file, from, to, w, h)) {
      let logits = null
      const close = near.get(keyOf(frame.at))
      if (marks?.length) {
        const small = low.get(keyOf(frame.at))
        logits = small ? Float32Array.from(small, (v) => v / 10) : new Float32Array(LOW * LOW).fill(-10)
      }
      const data = bytes(await finish(frame.data, edge, logits, close && { spot: close.spot, fine: Float32Array.from(close.fine, (v) => v / 10) }))
      if (writer.child.exitCode !== null) break
      if (!writer.child.stdin.write(data)) await Promise.race([new Promise((resolve) => writer.child.stdin.once('drain', resolve)), writer.closed])
      instants.push(Math.round(frame.at * 1e5) / 1e5)
      step()
    }
    writer.child.stdin.end()
    const error = await writer.closed
    if (error) throw error
    if (!instants.length) throw new Error('No hay fotogramas que recortar.')
    fs.renameSync(temporary, out)
    fs.writeFileSync(times, JSON.stringify({ width: w, height: h, times: instants }))
  } catch (error) { writer.child.kill(); fs.rmSync(temporary, { force: true }); throw error }
  return { width: w, height: h, frames: instants.length }
}

let queue = Promise.resolve()
process.on('message', (message) => {
  if (message.start) { setup = message.start; return }
  const task = message.mark ? mark : cut
  queue = queue.then(async () => {
    try { say({ id: message.id, result: await task(message.mark ?? message.cut) }) } catch (error) { console.error(error); say({ id: message.id, error: error.message }) }
  })
})
process.on('disconnect', () => { for (const child of children) child.kill(); process.exit(0) })
