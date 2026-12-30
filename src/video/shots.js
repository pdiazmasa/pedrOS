/** Imágenes para las muestras de filtros, efectos y transiciones: salen de tus propias tomas. */
import { CanvasSink, EncodedPacketSink } from 'mediabunny'
import { picture, preview } from './library'

const SIDE = 384
let now = [] // [{ width, height, draw }], hasta dos
let wanted = '[]'
let loaded = '[]'
const watchers = new Set()
export const shots = () => now
export const onShots = (f) => { watchers.add(f); refresh(); return () => watchers.delete(f) }

const known = new Map() // las últimas, para no volver a leerlas al cambiar de clip
async function load({ id, kind, time }) {
  const key = `${id}/${Math.round(time)}`
  if (known.has(key)) return known.get(key)
  let image
  if (kind === 'image') image = await picture(id)
  else {
    const { video } = await preview(id, 'video')
    const packet = await new EncodedPacketSink(video).getKeyPacket(time, { metadataOnly: true })
    image = (await new CanvasSink(video, { width: SIDE }).getCanvas(packet?.timestamp ?? time))?.canvas
  }
  if (!image?.width) return null
  const canvas = new OffscreenCanvas(SIDE, Math.round((SIDE * image.height) / image.width))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const shot = { width: canvas.width, height: canvas.height, draw: (target, ...box) => target.drawImage(canvas, ...box) }
  known.set(key, shot)
  if (known.size > 12) known.delete(known.keys().next().value)
  return shot
}

/** `list`: [{ id, kind, time }]: la que se está tocando y otra distinta. Solo se leen si hay alguna muestra a la vista. */
export function setShots(list) {
  wanted = JSON.stringify(list)
  refresh()
}
async function refresh() {
  if (!watchers.size || wanted === loaded) return
  const key = (loaded = wanted)
  const found = (await Promise.all(JSON.parse(key).map((s) => load(s).catch((e) => { console.warn('Muestra:', e); return null })))).filter(Boolean)
  if (loaded !== key) return
  now = found
  for (const f of watchers) f()
}
