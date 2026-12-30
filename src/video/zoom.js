/** Zoom del visor: a cuánto se mira el fotograma, siempre centrado para que no se pierda de vista. No cambia el vídeo. */
import { useSyncExternalStore } from 'react'
import { clamp } from './model'

let now = 1
const listeners = new Set()
const put = (zoom) => { now = zoom; for (const listener of listeners) listener() }
export const useZoom = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, () => now)
export const fit = () => put(1)
export function zoomBy(factor) {
  const zoom = clamp(now * factor, 0.25, 8)
  // Al pasar por el 100 % se queda en él.
  put(Math.abs(zoom - 1) < 0.01 || (zoom - 1) * (now - 1) < 0 ? 1 : zoom)
}
