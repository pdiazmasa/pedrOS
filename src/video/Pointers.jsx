import { useEffect, useState } from 'react'

const COLORS = ['#d97757', '#5eb0ff', '#7ee2a8', '#ffd60a', '#c792ea']
const colorOf = (name) => COLORS[name === 'Pedrito' ? 0 : 1 + ([...name].reduce((n, c) => n + c.charCodeAt(0), 0) % (COLORS.length - 1))]

/** Los punteros de Pedrito y sus agentes: pasan por lo que acaban de cambiar. `spotOf(id)`: { x, y } de un elemento, o null. */
export default function Pointers({ visit, spotOf }) {
  const [pointers, setPointers] = useState({}) // nombre → { x, y, text }
  useEffect(() => {
    if (!visit) return undefined
    const { name, text } = visit
    const spots = visit.ids.map(spotOf).filter(Boolean)
    // Si son muchos, un paseo por unos cuantos repartidos.
    const steps = spots.length > 14 ? Array.from({ length: 14 }, (_, i) => spots[Math.floor((i * spots.length) / 14)]) : spots
    const timers = steps.map((spot, i) => setTimeout(() => setPointers((now) => ({ ...now, [name]: { ...spot, text } })), i * 320))
    timers.push(setTimeout(() => setPointers(({ [name]: gone, ...rest }) => rest), steps.length * 320 + 3500)) // eslint-disable-line no-unused-vars
    return () => timers.slice(0, -1).forEach(clearTimeout)
  }, [visit?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return Object.entries(pointers).map(([name, { x, y, text }]) => (
    <span key={name} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-50 transition-transform duration-300 ease-out" style={{ transform: `translate(${x}px, ${y}px)` }}>
      <svg viewBox="0 0 16 18" className="h-[18px] w-4 drop-shadow"><path d="M1 1l5.5 15 2.3-6.2L15 7.5z" fill={colorOf(name)} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" /></svg>
      <span className="absolute left-3.5 top-4 max-w-56 truncate rounded px-1.5 py-0.5 text-[11px] font-semibold text-black" style={{ background: colorOf(name) }}>{name}{text && <span className="font-normal"> · {text}</span>}</span>
    </span>
  ))
}
