/** Replicar un vídeo: el mismo montaje (duración de cada plano, encuadres, color y, si se quiere, sonido) con tomas propias. */
import { CanvasSink } from 'mediabunny'
import { findScenes } from './assist'
import { calm } from './background'
import { loadCutout, personIn, SIDE } from './cutout'
import { matchCurves, tidyGrade } from './grade'
import { notesOf, preview } from './library'
import { addMedia, clipsEnd, update } from './model'
import { drawable } from './player'

const [W, H] = [64, 36]
const r3 = (n) => Math.round(n * 1000) / 1000
const gap = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length }

/** Lee un vídeo en varios momentos: { t, tones (rejilla de color), move, person, x, sharp }. */
async function* glances(id, times, people) {
  const video = (await preview(id, 'video'))?.video
  if (!video) throw new Error('Falta un vídeo en este ordenador.')
  const context = new OffscreenCanvas(W, H).getContext('2d', { alpha: false, willReadFrequently: true })
  const sink = new CanvasSink(video, { width: people ? 384 : 160, poolSize: 2 })
  const pixels = (canvas) => { context.drawImage(canvas, 0, 0, W, H); return context.getImageData(0, 0, W, H).data }
  let n = 0
  for (const t of times) {
    const frame = await sink.getCanvas(t)
    if (!frame) continue
    const data = pixels(frame.canvas)
    const tones = new Float32Array(4 * 3 * 3)
    let sharp = 0
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const cell = (Math.floor((y * 3) / H) * 4 + Math.floor((x * 4) / W)) * 3
      for (let c = 0; c < 3; c++) tones[cell + c] += data[i + c] / 255 / ((W * H) / 12)
      if (x) sharp += Math.abs(data[i + 1] - data[i - 3]) / (W * H)
    }
    let [person, x] = [0, 0.5]
    if (people) {
      const mask = personIn(drawable(frame.canvas), { id: 'replica' })
      let sum = 0
      if (mask) { for (let i = 0; i < mask.length; i++) if (mask[i] > 0.5) { person++; sum += (i % SIDE) + 0.5 } if (person) x = sum / person / SIDE; person /= mask.length }
    }
    const later = await sink.getCanvas(t + 0.12)
    let move = 0
    if (later) { const next = pixels(later.canvas); for (let i = 0; i < next.length; i += 4) move += Math.abs(next[i + 1] - data[i + 1]) / 255 / (W * H) }
    yield { t, tones, move, person, x, sharp, data }
    if (++n % 6 === 0) await calm()
  }
}
/** Colores ordenados por canal, para igualar unos con otros. */
const spread = () => { const all = [[], [], []]; return { add: (data) => { for (let i = 0; i < data.length; i += 16) for (let c = 0; c < 3; c++) all[c].push(data[i + c] / 255) }, done: () => all.map((l) => l.sort((a, b) => a - b)) } }

/**
 * `ref` y `takes`: archivos ({ id, ...media }) de vídeo. `sound`: poner el sonido del vídeo original; `color`: acercarse a su color.
 * Devuelve [proyecto, { planos, tomas, ids }]. Se añade detrás de lo que haya.
 */
export async function replicate(project, ref, takes, { sound = false, color = true, onProgress = () => {} } = {}) {
  if (!takes.length) throw new Error('Hacen falta vídeos tuyos para montarlo.')
  onProgress('Buscando los cortes', 0)
  if (sound && !(await preview(ref.id, 'video'))?.audio) sound = false // un vídeo mudo no trae música
  const cuts = await findScenes(ref.id, 0, ref.duration)
  const edges = [0, ...cuts, ref.duration]
  const shots = edges.slice(1).map((end, i) => ({ from: edges[i], length: end - edges[i] })).filter((s) => s.length > 0.08)
  if (shots.length > 400) throw new Error('Ese vídeo tiene demasiados cortes.')
  const people = await loadCutout({ clips: [{ cutout: true }], overlays: [], texts: [] }).then(() => true, () => false)
  const tone = spread()
  let i = 0
  for await (const g of glances(ref.id, shots.map((s) => s.from + s.length * 0.5), people)) { shots[i].look = g; tone.add(g.data); i++; onProgress('Mirando el original', i / shots.length) }

  // Trozos posibles de cada toma, uno por segundo como mucho.
  const spots = []
  const looks = new Map()
  for (const [n, take] of takes.entries()) {
    const best = (await notesOf(take.id))?.best ?? []
    const step = Math.max(0.8, take.duration / 45)
    const times = []
    for (let t = Math.min(0.3, take.duration / 4); t < take.duration - 0.2; t += step) times.push(t)
    const own = spread()
    for await (const g of glances(take.id, times, people)) { own.add(g.data); spots.push({ ...g, data: undefined, take, good: best.some(([a, b]) => g.t >= a - 0.2 && g.t <= b) }) }
    looks.set(take.id, own.done())
    onProgress('Mirando tus tomas', (n + 1) / takes.length)
  }
  if (!spots.length) throw new Error('No se han podido leer tus vídeos.')
  const top = Math.max(...spots.map((s) => s.sharp), 0.01)
  const used = [] // [toma, inicio, fin]
  const wanted = tone.done()
  const start = project.clips.length ? clipsEnd(project) : 0
  let next = project
  const ids = []
  let last = null
  for (const shot of shots) {
    const cost = (s) => {
      const from = Math.max(0, s.t - Math.min(0.3, shot.length * 0.2))
      const short = Math.max(0, from + shot.length - s.take.duration)
      const twice = used.filter(([id, a, b]) => id === s.take.id && from < b && from + shot.length > a).length
      const l = shot.look
      return (l ? Math.abs(l.person - s.person) * 2.2 + (l.person > 0.03 && s.person > 0.03 ? Math.abs(l.x - s.x) * 0.5 : 0) + gap(l.tones, s.tones) * 0.9 + Math.min(0.3, Math.abs(l.move - s.move) * 1.5) : 0) + (1 - s.sharp / top) * 0.25 - (s.good ? 0.12 : 0) + (s.take === last ? 0.2 : 0) + twice * 0.9 + short * 3
    }
    const pick = spots.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    const length = Math.min(shot.length, pick.take.duration)
    const from = Math.max(0, Math.min(pick.t - Math.min(0.3, shot.length * 0.2), pick.take.duration - length))
    used.push([pick.take.id, from, from + length])
    last = pick.take
    const before = new Set(next.clips.map((c) => c.id))
    next = addMedia(next, [pick.take], { time: start + shot.from, main: true })
    const added = next.clips.find((c) => !before.has(c.id))
    // Si la toma es más corta que el plano, va algo más lenta.
    next = update(next, added.id, { in: r3(from), out: r3(from + length), at: r3(start + shot.from), volume: sound ? 0 : 1, ...(length < shot.length - 0.02 && { speed: Math.max(0.25, length / shot.length) }), ...(color && { grade: tidyGrade({ curves: matchCurves(looks.get(pick.take.id), wanted, 0.6) }) }) })
    ids.push(added.id)
  }
  if (sound) {
    const { id, ...media } = ref
    next = { ...next, media: { ...next.media, [id]: media }, audio: [...next.audio, { id: crypto.randomUUID().slice(0, 8), media: id, at: r3(start), in: 0, out: r3(ref.duration), volume: 1 }] }
  }
  return [next, { planos: shots.length, tomas: new Set(used.map(([id]) => id)).size, ids, desde: r3(start) }]
}
