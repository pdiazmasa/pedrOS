import { useCallback, useEffect, useState } from 'react'

const KEY = 'editator-modulos'
/** `slots`: qué módulo va en cada hueco (tres arriba y uno abajo). `columns`: anchos de los de arriba. `bottom`: parte del alto que ocupa el de abajo. */
export const START = { slots: ['media', 'viewer', 'settings', 'timeline'], columns: [1.25, 2, 0.95], bottom: 0.45 }

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    const valid = saved && START.slots.every((s) => saved.slots.includes(s)) && saved.slots.length === 4 && saved.columns.length === 3 && saved.columns.every((c) => c > 0) && saved.bottom > 0
    return valid ? saved : START
  } catch {
    return START
  }
}

/** Dónde están los módulos. Se recuerda en este ordenador. */
export function useWorkspace() {
  const [layout, setLayout] = useState(load)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(layout)) } catch { /* sin espacio: se queda como está */ } }, [layout])
  return { layout, setLayout, reset: useCallback(() => setLayout(START), []) }
}
