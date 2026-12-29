/** Lo que se está arrastrando desde un panel a la línea de tiempo: { kind: 'transition' | 'filter' | 'effect' | 'text' | 'sticker', id }. */
import { useSyncExternalStore } from 'react'

let carried = null
const listeners = new Set()
const set = (value) => { carried = value; for (const listener of listeners) listener() }
export const TYPE = 'text/editator-elemento'
export const carriedNow = () => carried
export const useCarried = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, carriedNow)
/** Para poner en un botón del panel: se puede arrastrar. */
export const draggable = (kind, id) => ({
  draggable: true,
  onDragStart: (event) => { event.dataTransfer.setData(TYPE, kind); event.dataTransfer.effectAllowed = 'copy'; setTimeout(set, 0, { kind, id }) },
  onDragEnd: () => set(null),
})

/* Archivos de «Medios» hacia una carpeta. */
export const FILES = 'text/editator-archivos'
/** Lo que lleva un archivo al arrastrarlo: él solo, o todos los elegidos si es uno de ellos. */
export const carryFiles = (event, ids) => event.dataTransfer.setData(FILES, ids.join())
