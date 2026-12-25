import { useEffect, useRef, useState } from 'react'

const ease = (t) => 1 - (1 - t) ** 4
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Lleva una lista de números hasta `target` poco a poco. Si cambia a mitad de camino, sigue desde donde va.
 * `first`: desde dónde empieza al aparecer.
 */
export function useTween(target, { duration = 700, first = target } = {}) {
  const [values, setValues] = useState(first)
  const current = useRef(first)
  const key = target.join()

  useEffect(() => {
    const from = current.current
    const to = key.split(',').map(Number)
    if (from.join() === key) return undefined
    const time = from.length !== to.length || still() ? 0 : duration
    let frame
    let start
    const step = (now) => {
      start ??= now
      const t = time ? Math.min(1, (now - start) / time) : 1
      current.current = t === 1 ? to : to.map((end, i) => from[i] + (end - from[i]) * ease(t))
      setValues(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [key, duration])

  return values
}
