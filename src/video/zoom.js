/** Zoom del visor: cuánto y por dónde se mira el fotograma. No cambia el vídeo. */
import { useSyncExternalStore } from 'react'
import { clamp } from './model'

const FIT = { zoom: 1, x: 0, y: 0, hand: false }
let now = FIT
let limits = { box: [1, 1], stage: [1, 1] } // hueco y fotograma al 100 %, en píxeles
const listeners = new Set()
const put = (next) => {
  const at = (axis, v) => { const most = Math.max(0, (limits.stage[axis] * next.zoom + limits.box[axis]) / 2 - 60); return clamp(v, -most, most) }
  now = { ...next, x: at(0, next.x), y: at(1, next.y) }
  for (const listener of listeners) listener()
}
export const measure = (box, stage) => { limits = { box, stage } }
export const isMoved = () => now.zoom !== 1 || now.x !== 0 || now.y !== 0
export const useZoom = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, () => now)
export const fit = () => put({ ...FIT, hand: false })
export const grabbing = (hand) => put({ ...now, hand })
export const pan = (dx, dy) => put({ ...now, x: now.x + dx, y: now.y + dy })
/** Acerca o aleja sin que se mueva el punto (`x`, `y`), medido desde el centro del visor. */
export function zoomBy(factor, x = 0, y = 0) {
  const zoom = clamp(now.zoom * factor, 0.25, 8)
  if (Math.abs(zoom - 1) < 0.01) { put({ ...FIT, hand: now.hand }); return }
  const k = zoom / now.zoom
  put({ ...now, zoom, x: x - (x - now.x) * k, y: y - (y - now.y) * k })
}
