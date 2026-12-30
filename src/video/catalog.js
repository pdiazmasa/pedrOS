/** Qué hay en cada archivo: qué se dice, dónde está más firme y nítido y con qué luz. Se hace una vez y se guarda en el ordenador. */
import { CanvasSink } from 'mediabunny'
import { calm } from './background'
import { hearMusic } from './beats'
import { notesOf, preview, writeNotes } from './library'
import { signsOf } from './similar'
import { transcribeFile } from './speech'

const [W, H] = [160, 90]
const PAIR = 0.1 // s entre los dos fotogramas con que se mide el movimiento
const r2 = (n) => Math.round(n * 100) / 100
const r4 = (n) => Math.round(n * 1e4) / 1e4 // con dos decimales, al minuto ya no cae en el golpe

/** Luz de cada punto, y su suma por filas y por columnas. */
function read(context) {
  const { data } = context.getImageData(0, 0, W, H)
  const light = new Float32Array(W * H)
  const [rows, columns] = [new Float32Array(H), new Float32Array(W)]
  for (let i = 0; i < light.length; i++) {
    const v = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
    light[i] = v
    rows[(i / W) | 0] += v / W
    columns[i % W] += v / H
  }
  return { light, rows, columns }
}
/** Cuánto se ha corrido `b` respecto a `a`, en puntos. */
function shift(a, b, reach = 12) {
  let best = 0
  let least = Infinity
  for (let d = -reach; d <= reach; d++) {
    let sum = 0
    for (let i = reach; i < a.length - reach; i++) sum += Math.abs(a[i] - b[i + d])
    if (sum < least) { least = sum; best = d }
  }
  return best
}
/** Lo que no se puede enseñar: casi negro, el objetivo tapado o contra algo liso, o todo barrido. */
function lost({ light, rows }, sharp) {
  const level = mean(rows)
  let sum = 0
  for (const v of light) sum += (v - level) ** 2
  const contrast = Math.sqrt(sum / light.length)
  return (level < 20 && contrast < 30) || contrast < 10 || sharp < 1.6
}
function sharpness({ light }) {
  let sum = 0
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; sum += Math.abs(4 * light[i] - light[i - 1] - light[i + 1] - light[i - W] - light[i + W]) }
  return sum / (W * H)
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length)

/** Mira el vídeo entero a saltos. */
async function look(id) {
  const video = (await preview(id, 'video'))?.video
  if (!video) throw new Error('no está en este ordenador')
  const duration = await video.computeDuration()
  const step = Math.max(0.5, duration / 300)
  const times = []
  for (let t = 0; t + PAIR < duration; t += step) times.push(t, t + PAIR)
  const canvas = new OffscreenCanvas(W, H)
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  const points = [] // { t, move: [x, y], sharp, light }
  let first = null
  let before = null
  const cuts = []
  let i = 0
  for await (const frame of new CanvasSink(video, { width: W, height: H, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps(times)) {
    if (frame) {
      context.drawImage(frame.canvas, 0, 0)
      const now = read(context)
      if (i % 2 === 0) {
        first = now
        // Un plano nuevo cambia el reparto de luz de golpe.
        if (before && mean([...now.rows].map((v, y) => Math.abs(v - before.rows[y]))) + mean([...now.columns].map((v, x) => Math.abs(v - before.columns[x]))) > 38) cuts.push(r2(times[i]))
        before = now
      } else if (first) {
        const sharp = sharpness(now)
        points.push({ t: times[i - 1], move: [shift(first.columns, now.columns), shift(first.rows, now.rows)], sharp, light: mean(now.rows), lost: lost(now, sharp) })
      }
    }
    i++
    if (i % 8 === 0) await calm()
  }
  // El temblor es cuánto cambia el movimiento de un momento a otro: un paneo seguido no tiembla.
  points.forEach((p, n) => { const last = points[n - 1] ?? p; p.shake = Math.hypot(p.move[0] - last.move[0], p.move[1] - last.move[1]) })
  const top = Math.max(...points.map((p) => p.sharp), 0.01)
  // Mientras se coloca el móvil no se ve nada: al principio se pide algo más.
  for (const p of points) { if (p.t > 1.5 || (!p.lost && p.sharp >= 0.4 * top)) break; p.lost = true }
  const bad = []
  for (const p of points) if (p.lost) { const from = Math.max(0, p.t - step / 2); if (bad.length && from - bad.at(-1)[1] < 0.01) bad.at(-1)[1] = p.t + step / 2; else bad.push([from, p.t + step / 2]) }
  const best = []
  const span = Math.min(3, duration)
  const windows = points.filter((p) => p.t + span <= duration + 0.01).map((p) => { const inside = points.filter((q) => q.t >= p.t && q.t < p.t + span); return { t: p.t, score: mean(inside.map((q) => q.sharp)) / top - mean(inside.map((q) => q.shake)) * 0.35 - mean(inside.map((q) => Number(q.lost))) } })
  windows.sort((a, b) => b.score - a.score)
  // Solo los que se acercan al mejor: un tramo movido o desenfocado no entra para rellenar.
  for (const w of windows) { if (best.length === 4 || w.score < windows[0].score - 0.3) break; if (best.every((b) => Math.abs(b - w.t) >= span)) best.push(w.t) }
  const light = mean(points.map((p) => p.light))
  return {
    duration: r2(duration), width: video.displayWidth, height: video.displayHeight,
    best: best.sort((a, b) => a - b).map((t) => [r2(t), r2(t + span)]), shake: r2(mean(points.map((p) => p.shake))), light: light < 45 ? 'oscuro' : light > 190 ? 'muy claro' : 'normal', cuts: cuts.slice(0, 200),
    bad: bad.map(([a, b]) => [r2(a), r2(Math.min(b, duration))]),
  }
}

/** Lo que falte por saber de un vídeo o una foto. */
async function seeAll(id, kind, file) {
  const known = (await notesOf(id)) ?? {}
  return { ...(kind === 'video' && !known.bad && (await look(id))), signs: known.signs ?? (await signsOf(id, kind, file)) }
}
/** Lo que hace falta saber de una canción para montar con ella. Si no lleva un tempo claro (una voz, un ambiente), nada. */
async function hearSong(id) {
  const media = await preview(id, 'audio')
  const duration = r2(await media.audio.computeDuration())
  const { beats, bar, bpm, steady, turns, end } = await hearMusic(media)
  if (!steady || duration < 15) return { duration, music: false }
  const say = (up) => turns.filter((t) => t.up === up).map((t) => r2(t.at))
  return { duration, music: { golpes_por_minuto: r2(bpm), dura: { 1: r4(60 / bpm), 2: r4(120 / bpm), 4: r4(240 / bpm) }, primer_compas: r4(beats[bar]), sube: say(true), baja: say(false), suena_hasta: end } }
}

/** Junta palabras en frases: [[inicio, fin, texto], …]. */
export function phrases(words) {
  const list = []
  for (const { w, in: from, out } of words) {
    const last = list.at(-1)
    if (last && from - last[1] < 0.8 && !/[.?!…]$/.test(last[2]) && last[2].length < 160) { last[1] = r2(out); last[2] += ` ${w}` } else list.push([r2(from), r2(out), w])
  }
  return list
}

/* ── Cola de trabajo: de uno en uno, aunque se cierre el proyecto ── */
let queue = []
let working = null
let total = 0
let failed = []
export const progress = () => (working || queue.length ? { hechos: total - queue.length - (working ? 1 : 0), total, ahora: working?.name } : failed.length ? { fallos: failed } : null)

/** Espera a que se vacíe la cola, contando por dónde va. Si se cancela, no sigue con lo que quede. */
export async function finishStudy(say, signal) {
  const last = new Set()
  signal.addEventListener('abort', () => { queue = [] })
  while (working || queue.length) {
    const { hechos, ahora } = progress()
    last.add(ahora)
    say(`${working?.task === 'listen' ? 'Escuchando' : 'Mirando'} ${ahora ?? ''} (${hechos + 1} de ${total}) · ${Math.floor((hechos / total) * 100)} %`)
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return { hechos: total - failed.length, ...(failed.length && { fallos: failed }) }
}
/** Pone archivos a analizar. `what`: 'look', 'listen' o los dos. */
export async function study(files, what, language) {
  if (!working && !queue.length) { total = 0; failed = [] }
  let added = 0
  for (const { id, kind, file } of files) {
    const notes = (await notesOf(id)) ?? {}
    for (const task of what) {
      const done = task === 'look' ? (kind === 'audio' ? (notes.music ?? undefined) !== undefined : notes.signs && (notes.bad || kind !== 'video')) : kind === 'image' || (notes.words && notes.language === language)
      if (done || kind === 'lut' || queue.some((q) => q.id === id && q.task === task)) continue
      queue.push({ id, kind, file, name: file.name, task, language })
      added++
    }
  }
  // Primero lo que se ve, que es más rápido.
  queue.sort((a, b) => (a.task === b.task ? 0 : a.task === 'look' ? -1 : 1))
  total += added
  if (!working) run()
  return added
}
async function run() {
  while ((working = queue.shift() ?? null)) {
    const { id, kind, file, name, task, language } = working
    try {
      await calm()
      const values = task === 'look' ? await (kind === 'audio' ? hearSong(id) : seeAll(id, kind, file)) : { words: await transcribeFile(id, kind, language), language }
      await writeNotes(id, { ...(await notesOf(id)), ...values })
    } catch (e) {
      console.error('Analizar:', name, e)
      failed.push(`${name}: ${e.message}`)
    }
  }
}
