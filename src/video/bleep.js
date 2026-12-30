/** Tapar palabras: se callan en su sitio exacto y, si se quiere, suena un pitido encima. */
import { disk, DiskFile } from './disk'
import { importFiles } from './library'
import { addMedia, find, update } from './model'
import { offsetOf } from './speed'
import { valueAt } from './keys'
import { toWav } from './whoosh'

const NAME = 'Pitido.wav'
const RATE = 48000
const LONG = 5 // s
const EDGE = 0.015
const r3 = (n) => Math.round(n * 1000) / 1000

function tone() {
  const data = new Float32Array(RATE * LONG)
  for (let i = 0; i < data.length; i++) data[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / RATE) * Math.min(1, i / 200, (data.length - i) / 200)
  return { left: data, right: data }
}
/** Volumen a cero entre `from` y `to` (segundos del original), respetando las claves que hubiera. */
function mute(item, from, to) {
  const at = (t) => valueAt(item, 'volume', t)
  const around = [[from - EDGE, at(from - EDGE)], [from, 0], [to, 0], [to + EDGE, at(to + EDGE)]]
  const rest = (item.keys?.volume ?? []).filter(([t]) => t < from - EDGE || t > to + EDGE)
  return { keys: { ...item.keys, volume: [...rest, ...around].sort((a, b) => a[0] - b[0]).map(([t, v]) => [r3(t), v]) } }
}
/** `spots`: [{ id, in, out }], en segundos del original de cada elemento. `beep`: con pitido. Devuelve una función que lo pone en el proyecto. */
export async function coverWords(project, folder, spots, beep = true) {
  let sound = null
  if (beep) {
    const known = Object.entries(project.media).find(([, m]) => m.name === NAME)
    if (known) sound = { id: known[0], ...known[1] }
    else { const data = toWav(tone()); [sound] = await importFiles([{ file: disk ? new DiskFile(await disk.saveFile(folder, NAME, data)) : new File([data], NAME, { type: 'audio/wav' }) }]) }
  }
  return (now) => {
    let next = now
    for (const { id, in: from, out: to } of spots) {
      const item = find(next, id)?.item
      if (!item || item.in === undefined) continue
      next = update(next, id, mute(item, from, to))
      if (!sound) continue
      const [a, b] = [item.at + offsetOf(item, from), item.at + offsetOf(item, to)].sort((x, y) => x - y)
      next = addMedia(next, [sound], { time: r3(a) })
      next = update(next, next.audio.at(-1).id, { in: 0, out: r3(Math.min(LONG, b - a)), volume: 0.25 })
    }
    return next
  }
}
const plain = (w) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '')
/** Las palabras de `words` (ver wordsIn) que son alguna de `wanted`. */
export const matching = (words, wanted) => { const list = new Set(wanted.map(plain).filter(Boolean)); return words.filter((w) => list.has(plain(w.w))) }
