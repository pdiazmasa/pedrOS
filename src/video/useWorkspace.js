import { useCallback, useEffect, useState } from 'react'

const KEYS = { wide: 'editator-modulos', tall: 'editator-modulos-vertical' }
const MODE = 'editator-distribucion'
/**
 * Dos distribuciones, cada una con sus tamaños:
 * - `wide`, para vídeo horizontal: tres huecos arriba y uno abajo de lado a lado.
 * - `tall`, para vídeo vertical: el tercer hueco ocupa toda la altura, a la derecha, y el de abajo va hasta él.
 * `slots`: qué módulo va en cada hueco. `columns`: anchos. `bottom`: parte del alto que ocupa el de abajo.
 */
export const START = {
  wide: { slots: ['media', 'viewer', 'settings', 'timeline'], columns: [1.25, 2, 0.95], bottom: 0.48 },
  tall: { slots: ['media', 'settings', 'viewer', 'timeline'], columns: [1.2, 1.1, 1.05], bottom: 0.5 },
}

function load(shape) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEYS[shape]))
    const valid = saved && START.wide.slots.every((s) => saved.slots.includes(s)) && saved.slots.length === 4 && saved.columns.length === 3 && saved.columns.every((c) => c > 0) && saved.bottom > 0
    return valid ? saved : START[shape]
  } catch {
    return START[shape]
  }
}
const keep = (key, value) => { try { localStorage.setItem(key, value) } catch { /* sin espacio: se queda como está */ } }

/** Dónde están los módulos. `vertical`: el vídeo es más alto que ancho. Se recuerda en este ordenador. */
export function useWorkspace(vertical) {
  const [layouts, setLayouts] = useState(() => ({ wide: load('wide'), tall: load('tall') }))
  const [mode, setMode] = useState(() => { const m = localStorage.getItem(MODE); return m === 'wide' || m === 'tall' ? m : 'auto' })
  const shape = mode === 'auto' ? (vertical ? 'tall' : 'wide') : mode
  useEffect(() => { for (const s of ['wide', 'tall']) keep(KEYS[s], JSON.stringify(layouts[s])) }, [layouts])
  useEffect(() => keep(MODE, mode), [mode])
  const setLayout = useCallback((change) => setLayouts((all) => ({ ...all, [shape]: typeof change === 'function' ? change(all[shape]) : change })), [shape])
  return { shape, layout: layouts[shape], setLayout, mode, setMode, reset: useCallback(() => setLayout(START[shape]), [setLayout, shape]) }
}
