import { useCallback, useRef, useSyncExternalStore } from 'react'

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
/** Lo que `pick` saque del segundo actual. Solo se vuelve a pintar cuando ese valor cambia. */
export function useTime(clock, pick = same) {
  const latest = useRef(pick)
  latest.current = pick // eslint-disable-line react-hooks/refs
  return useSyncExternalStore(clock.subscribe, useCallback(() => latest.current(clock.get()), [clock]))
}
