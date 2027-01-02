/** Qué archivos enseñan casi lo mismo. Compara la luz, el color y los bordes por zonas, y es más estricto cuanto más separados se grabaron. */
import { CanvasSink } from 'mediabunny'
import { card, notesOf, preview } from './library'

const SIDE = 96
const CELLS = 8
const STEP = SIDE / CELLS
const N = CELLS * CELLS
const SOON = 20 * 60000 // ms: del mismo rato
const LIMIT = { soon: 0.35, apart: 0.21, unknown: 0.27 }

/** Un fotograma en 320 números. */
function signOf(context) {
  const { data } = context.getImageData(0, 0, SIDE, SIDE)
  const [light, red, blue, across, down] = Array.from({ length: 5 }, () => new Float32Array(N))
  const gray = new Float32Array(SIDE * SIDE)
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const i = y * SIDE + x
    const cell = ((y / STEP) | 0) * CELLS + ((x / STEP) | 0)
    const [r, g, b] = [data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]
    const v = 0.3 * r + 0.59 * g + 0.11 * b
    light[cell] += v; red[cell] += r - v; blue[cell] += b - v
    across[cell] += Math.abs((x + 1 < SIDE ? gray[i + 1] : 0) - gray[i])
    down[cell] += Math.abs((y + 1 < SIDE ? gray[i + SIDE] : 0) - gray[i])
  }
  const size = STEP * STEP
  let mean = 0
  for (const v of light) mean += v / size / N
  let spread = 0
  for (const v of light) spread += (v / size - mean) ** 2 / N
  const flat = Math.sqrt(spread) + 0.08
  const all = [[light, (v) => ((v - mean) / flat) * 0.35], [red, (v) => v * 2], [blue, (v) => v * 2], [across, (v) => v / 80], [down, (v) => v / 80]]
  return all.flatMap(([list, scale]) => [...list].map((v) => Math.round((scale(v / size) / 8) * 1e4)))
}

/** De un vídeo (tres instantes) o una foto. */
export async function signsOf(id, kind, file) {
  const canvas = new OffscreenCanvas(SIDE, SIDE)
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (kind === 'image') {
    const { url } = await card({ id, kind, file })
    if (!url) return []
    context.drawImage(await createImageBitmap(await (await fetch(url)).blob()), 0, 0, SIDE, SIDE)
    return [signOf(context)]
  }
  const video = (await preview(id, 'video'))?.video
  if (!video) throw new Error('no está en este ordenador')
  const duration = await video.computeDuration()
  const signs = []
  for await (const frame of new CanvasSink(video, { width: SIDE, height: SIDE, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps([0.2, 0.5, 0.8].map((k) => duration * k))) {
    if (frame) { context.drawImage(frame.canvas, 0, 0); signs.push(signOf(context)) }
  }
  return signs
}

/** Cuánto detalle tiene una toma. Si una tiene mucho más que otra (nubes y mar liso, a oscuras y de día) no enseñan lo mismo, aunque casen los colores. */
const detail = (signs) => signs.reduce((sum, s) => { for (let i = 3 * N; i < 5 * N; i++) sum += s[i]; return sum }, 0) / signs.length || 1
/** Cuánto pueden separarse dos tomas y seguir enseñando lo mismo. */
export const limitOf = (a, b) => (!a.when || !b.when ? LIMIT.unknown : Math.abs(a.when - b.when) > SOON ? LIMIT.apart : LIMIT.soon)
export function far(a, b) {
  const [rich, poor] = [detail(a), detail(b)].sort((x, y) => y - x)
  let least = Infinity
  for (const p of a) for (const q of b) {
    let sum = 0
    for (let i = 0; i < p.length; i++) sum += (p[i] - q[i]) ** 2
    if (sum < least) least = sum
  }
  return (Math.sqrt(least) / 1e4) * Math.max(1, rich / poor / 1.4)
}
/** Grupos de dos o más tomas parecidas, en el orden en que se grabaron. `ids`: archivos ya analizados; los demás se ignoran. */
export async function alikeGroups(ids) {
  const list = (await Promise.all([...new Set(ids)].map(async (id) => ({ id, ...(await notesOf(id)) })))).filter((n) => n.signs?.length)
  const n = list.length
  // Se van juntando los dos grupos más parecidos. 1 es el límite: de media, y con un poco de margen para el peor par.
  const mean = list.map((a) => list.map((b) => (a === b ? Infinity : far(a.signs, b.signs) / limitOf(a, b))))
  const worst = mean.map((row) => [...row])
  const groups = list.map((f) => [f])
  for (;;) {
    let [least, a, b] = [1, -1, -1]
    for (let i = 0; i < n; i++) if (groups[i]) for (let j = i + 1; j < n; j++) if (groups[j] && mean[i][j] < least && worst[i][j] < 1.3) [least, a, b] = [mean[i][j], i, j]
    if (a < 0) break
    const [x, y] = [groups[a].length, groups[b].length]
    for (let k = 0; k < n; k++) if (groups[k] && k !== a && k !== b) {
      mean[a][k] = mean[k][a] = (mean[a][k] * x + mean[b][k] * y) / (x + y)
      worst[a][k] = worst[k][a] = Math.max(worst[a][k], worst[b][k])
    }
    groups[a].push(...groups[b])
    groups[b] = null
  }
  return groups.filter((g) => g?.length > 1).map((g) => g.sort((p, q) => (p.when ?? 0) - (q.when ?? 0)).map((f) => f.id))
}
