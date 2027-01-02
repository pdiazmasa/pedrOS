/** Dar vida a lo que está quieto: fotos que se mueven, fotos con profundidad y fotos que caen sobre una mesa. */
import { coverSize, find, formatRatio, lengthOf, newId, round, update } from './model'
import { isPhoto } from './matte'

const MOVES = ['closer', 'panright', 'farther', 'panleft', 'kenburns']
/** Un número entre 0 y 1 que siempre es el mismo para `n`. */
const chance = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

const still = (project, item) => isPhoto(project.media[item.media]) || Boolean(item.hold)
const moved = (item) => item.loop || ['zoom', 'size', 'x', 'y', 'angle'].some((key) => item.keys?.[key])
const isSheet = (project, item) => /^Papel [0-9a-f]{6}( \d+)?\.jpg$/i.test(project.media[item.media]?.name ?? '') // el fondo de un collage
/** Fotos y planos congelados que no se mueven nada. */
export const frozen = (project) => [...project.clips, ...project.overlays].filter((i) => still(project, i) && !isSheet(project, i) && !moved(i) && !i.matte && !i.cutout && (i.size === undefined || i.size > 0.9))

/** A cada foto quieta, un movimiento de cámara distinto del de la anterior. `ids`: solo esas. Devuelve [proyecto, ids]. */
export function liven(project, ids, force = 1) {
  const list = (ids ? ids.map((id) => find(project, id)?.item).filter((i) => i && still(project, i)) : frozen(project)).sort((a, b) => a.at - b.at)
  const next = list.reduce((p, item, n) => {
    const type = MOVES[n % MOVES.length]
    // Corta: más deprisa, para que se llegue a notar. Larga: más despacio, para que no canse.
    const speed = type.startsWith('pan') ? 1.6 : Math.min(1, Math.max(0.45, 0.35 + lengthOf(item) * 0.18))
    return update(p, item.id, { loop: { type, speed: Math.round(Math.min(3, speed * force) * 100) / 100 } })
  }, project)
  return [next, list.map((i) => i.id)]
}

/** La persona de una foto, en una capa que se acerca más deprisa que el fondo. `matte`: su recorte (matte.js). */
export function deepen(project, id, matte, { sticker, force = 1 } = {}) {
  const { item, list } = find(project, id)
  const media = project.media[item.media]
  const over = list === 'overlays'
  const look = Object.fromEntries(['color', 'filter', 'lut', 'grade', 'flip', 'angle', 'crop', 'turn', 'enter', 'exit'].filter((k) => item[k] !== undefined).map((k) => [k, item[k]]))
  const front = {
    ...look, id: newId(), media: item.media, at: item.at, duration: lengthOf(item), matte,
    x: over ? item.x : 0.5 + (item.x ?? 0), y: over ? item.y : 0.5 + (item.y ?? 0), size: over ? item.size : round(coverSize(project, media, item.turn, item.fit) * (item.zoom ?? 1)),
    loop: { type: 'closer', speed: round(0.9 * force) }, ...(sticker && { edge: { color: '#ffffff', width: 0.01 }, shade: 0.5 }),
    track: 1 + Math.max(-1, ...project.overlays.filter((o) => o.at < item.at + lengthOf(item) && o.at + lengthOf(o) > item.at).map((o) => o.track ?? 0)),
  }
  const back = update(project, id, { loop: { type: 'closer', speed: 0.2 }, fx: [...(item.fx ?? []).filter((f) => f.type !== 'blur'), { type: 'blur', amount: 0.3 }] })
  return [{ ...back, overlays: [...back.overlays, front] }, front.id]
}

export const COLLAGES = {
  polaroid: { border: { color: '#ffffff', width: 0.022 }, shade: 0.55 },
  papel: { border: { color: '#f6f1e6', width: 0.012 }, shade: 0.45, stop: 8 },
  limpio: { round: 0.05, shade: 0.5 },
}
/**
 * Fotos (o vídeos) que van cayendo, torcidas, hasta llenar la pantalla. `pieces`: [{ id, from?, ...media }], ya en orden.
 * `every`: segundos entre una y otra; `until`: hasta cuándo se quedan. La última cae en el centro, más grande. Devuelve [proyecto, ids].
 */
export function pile(project, pieces, { start, every, until, look = 'polaroid', sheet, hero = true, seed = 1 }) {
  const ratio = formatRatio(project.format) // ancho entre alto
  const n = pieces.length
  const around = hero && n > 3 ? n - 1 : n
  const cols = Math.max(1, Math.round(Math.sqrt(around * ratio)))
  const rows = Math.ceil(around / cols)
  // Las casillas se llenan salteadas: dos seguidas no caen juntas.
  const cells = Array.from({ length: around }, (_, i) => i).sort((a, b) => chance(a + seed * 17) - chance(b + seed * 17))
  const base = 1 + Math.max(-1, ...project.overlays.filter((o) => o.at < until && o.at + lengthOf(o) > start).map((o) => o.track ?? 0))
  const media = { ...project.media }
  const ids = []
  const put = (piece, values, track, at) => {
    const { id, from = 0, ...info } = piece
    media[id] = info
    const item = { id: newId(), media: id, at: round(at), track, ...(info.kind === 'image' ? { duration: round(until - at) } : { in: from, out: round(Math.min(info.duration, from + until - at)), volume: 0 }), ...values }
    ids.push(item.id)
    return item
  }
  const overlays = []
  if (sheet) overlays.push(put(sheet, { x: 0.5, y: 0.5, size: round(coverSize(project, sheet)) }, base, start))
  pieces.forEach((piece, i) => {
    const big = i >= around
    const cell = cells[i] ?? 0
    const row = Math.floor(cell / cols)
    const across = Math.min(cols, around - row * cols)
    const shape = piece.width / piece.height
    // Cada una ocupa algo más que su casilla, para que se pisen.
    const area = big ? 0.42 : Math.min(0.5, 1.15 / (cols * rows))
    const size = Math.min(big ? 0.86 : 0.8, Math.sqrt((area * shape) / ratio))
    // Torcidas y algo pisadas, pero enteras: como mucho se sale un pelo.
    const within = (v, half) => round(half > 0.5 ? 0.5 : Math.min(1.03 - half, Math.max(half - 0.03, v)))
    overlays.push(put(piece, {
      x: big ? 0.5 : within(((cell % cols) + 0.5) / across + (chance(i * 3 + seed) - 0.5) * 0.08, size / 2), y: big ? 0.5 : within((row + 0.5) / rows + (chance(i * 5 + seed) - 0.5) * 0.06, ((size / shape) * ratio) / 2),
      size: round(size), angle: round((chance(i * 7 + seed) - 0.5) * (big ? 6 : 18)), enter: { type: 'slam', duration: 0.16 }, ...COLLAGES[look],
    }, base + (sheet ? 1 : 0) + i, start + i * every))
  })
  return [{ ...project, media, overlays: [...project.overlays, ...overlays] }, ids]
}

/** Una hoja de papel de ese color, con sus fibras: el fondo de un collage. */
export async function paper(color, width, height) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  const grain = ctx.getImageData(0, 0, width, height)
  for (let i = 0, n = 1; i < grain.data.length; i += 4) {
    n = (n * 48271) % 2147483647
    const v = ((n / 2147483647) - 0.5) * 16
    for (const k of [0, 1, 2]) grain.data[i + k] += v
  }
  ctx.putImageData(grain, 0, 0)
  ctx.lineWidth = Math.max(1, width / 1400)
  for (let i = 0; i < 420; i++) {
    const [x, y, turn, long] = [chance(i) * width, chance(i + 0.5) * height, chance(i + 0.25) * Math.PI * 2, (0.01 + chance(i + 0.75) * 0.03) * width]
    ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.14)'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + Math.cos(turn) * long, y + Math.sin(turn) * long, x + Math.cos(turn + 0.7) * long, y + Math.sin(turn + 0.7) * long)
    ctx.stroke()
  }
  const light = ctx.createRadialGradient(width * 0.5, height * 0.42, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.75)
  light.addColorStop(0, 'rgba(255,255,255,.1)')
  light.addColorStop(1, 'rgba(0,0,0,.28)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, height)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
}
