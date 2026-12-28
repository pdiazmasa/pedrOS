import { useCallback, useRef, useState, useSyncExternalStore } from 'react'

/** El segundo en que está el cabezal, fuera de React: cambia 60 veces por segundo y casi nada depende de él. */
export function createClock() {
  let time = 0
  const listeners = new Set()
  return {
    get: () => time,
    set(value) { time = value; for (const listener of listeners) listener() },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
  }
}

const same = (t) => t
/** Las mismas funciones siempre, que llaman a su última versión: así lo que las recibe no se vuelve a pintar. `fns`: { nombre: función }. */
export function useSteadyAll(fns) {
  const latest = useRef(fns)
  latest.current = fns // eslint-disable-line react-hooks/refs
  return useState(() => Object.fromEntries(Object.keys(fns).map((key) => [key, (...args) => latest.current[key](...args)])))[0]
}
/** Lo que `pick` saque del segundo actual. Solo se vuelve a pintar cuando ese valor cambia. */
export function useTime(clock, pick = same) {
  const latest = useRef(pick)
  latest.current = pick // eslint-disable-line react-hooks/refs
  return useSyncExternalStore(clock.subscribe, useCallback(() => latest.current(clock.get()), [clock]))
}

/** Segundos como 1:05. */
export const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
