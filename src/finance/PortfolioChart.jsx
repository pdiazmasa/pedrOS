import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { fromISO } from '../lib/dates'
import { useTween } from '../lib/motion'
import { formatNumber } from '../lib/numbers'

const HEIGHT = 300
const TOP = 12
const BOTTOM = 28 // fechas
const LEFT = 46 // euros
const RIGHT = 8
const DAY = 86400000

const shortDate = (time, withYear) => new Date(time).toLocaleDateString('es-ES', withYear ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' })

/** Eje ajustado a lo que se ve, con marcas redondas. */
function niceAxis(low, high) {
  const span = Math.max(high - low, high * 0.01, 1)
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000, 10000, 25000].find((s) => span / s <= 4.5) ?? 50000
  const round = Math.min(step, 500)
  const from = Math.floor(low / round) * round
  const ticks = []
  for (let v = from; ticks.length < 2 || ticks.at(-1) < high; v += step) ticks.push(v)
  return ticks
}

/** Curva que pasa por todos los puntos sin inventarse picos (monótona). */
function curve(xs, ys) {
  const n = xs.length
  if (n < 3) return xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join('')
  const slope = (i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1)
  const tangent = ys.map((_, i) => {
    if (i === 0) return slope(0)
    if (i === n - 1) return slope(n - 2)
    const [a, b] = [slope(i - 1), slope(i)]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let path = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`
  for (let i = 1; i < n; i++) {
    const third = (xs[i] - xs[i - 1]) / 3
    path += `C${(xs[i - 1] + third).toFixed(1)},${(ys[i - 1] + tangent[i - 1] * third).toFixed(1)} ${(xs[i] - third).toFixed(1)},${(ys[i] - tangent[i] * third).toFixed(1)} ${xs[i].toFixed(1)},${ys[i].toFixed(1)}`
  }
  return path
}

/**
 * Inversiones apiladas (la primera, abajo) y lo invertido con línea discontinua.
 * days: todos los días [{ date, [id]: valor, investedBy: { [id]: € } }] · layers: [{ id, color, on }]
 * from: primer día que se ve. Al cambiar `from` o `on`, la vista se desplaza hasta la nueva.
 */
export default function PortfolioChart({ days, layers, from, onScrub }) {
  const box = useRef(null)
  const id = useId()
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const times = useMemo(() => days.map((d) => fromISO(d.date).getTime()), [days])
  const first = Math.max(0, days.findIndex((d) => d.date >= from))
  const last = days.length - 1

  // Hacia dónde va la vista: primer día, eje y qué inversiones se ven.
  const ticks = useMemo(() => {
    let [low, high, put, putHigh] = [Infinity, 0, Infinity, 0]
    const on = layers.filter((l) => l.on)
    for (const day of days.slice(first)) {
      const total = on.reduce((sum, l) => sum + (day[l.id] ?? 0), 0)
      const invested = on.reduce((sum, l) => sum + (day.investedBy[l.id] ?? 0), 0)
      low = Math.min(low, day[on[0].id] || total)
      high = Math.max(high, total)
      put = Math.min(put, invested)
      putHigh = Math.max(putHigh, invested)
    }
    // Si lo invertido queda tan lejos que aplastaría la gráfica, se deja fuera: su cifra sale debajo.
    const [bottom, top] = [Math.min(low, put), Math.max(high, putHigh)]
    return high - low < (top - bottom) * 0.45 ? niceAxis(low, high) : niceAxis(bottom, top)
  }, [days, layers, first])
  const [t0, low, high, ...weights] = useTween([times[first], ticks[0], ticks.at(-1), ...layers.map((l) => (l.on ? 1 : 0))])
  const [reveal] = useTween([1], { duration: 1100, first: [0] })

  const right = width - RIGHT
  const x = (time) => LEFT + ((time - t0) / Math.max(DAY, times[last] - t0)) * (right - LEFT)
  const y = (value) => TOP + (1 - (value - low) / (high - low || 1)) * (HEIGHT - TOP - BOTTOM)

  // Un día de más a la izquierda para que la línea entre desde el borde.
  let start = 0
  while (start < last - 1 && times[start + 1] < t0) start++
  const shown = days.slice(start)
  const xs = shown.map((_, i) => x(times[start + i]))
  const sums = shown.map(() => 0)
  const base = HEIGHT - BOTTOM
  const drawn = width > 0 ? layers.map((layer, n) => {
    shown.forEach((day, i) => { sums[i] += (day[layer.id] ?? 0) * weights[n] })
    return { ...layer, opacity: weights[n], line: curve(xs, sums.map(y)) }
  }) : []
  const investedOf = (day) => layers.reduce((sum, l, n) => sum + (day.investedBy[l.id] ?? 0) * weights[n], 0)
  const invested = shown.map((day, i) => `${i ? `H${xs[i].toFixed(1)}V` : `M${xs[0].toFixed(1)},`}${y(investedOf(day)).toFixed(1)}`).join('')

  const point = active === null ? last : Math.min(active, last)
  const total = layers.reduce((sum, l, n) => sum + (days[point][l.id] ?? 0) * weights[n], 0)
  const top = layers.findLast((l) => l.on)
  const long = times[last] - times[first] > 300 * DAY
  const labels = [0, 1, 2, 3].map((n) => times[first] + ((times[last] - times[first]) * n) / 3)

  function scrub(event) {
    const { left } = box.current.getBoundingClientRect()
    const time = t0 + ((event.clientX - left - LEFT) / (right - LEFT)) * (times[last] - t0)
    const index = Math.min(last, Math.max(first, first + Math.round((time - times[first]) / DAY)))
    if (index === active) return
    setActive(index)
    onScrub(index)
  }
  function stop() {
    setActive(null)
    onScrub(null)
  }

  return (
    <div
      ref={box}
      role="img"
      aria-label="Evolución de tus inversiones"
      className="cursor-crosshair touch-pan-y select-none [-webkit-touch-callout:none]"
      style={{ height: HEIGHT }}
      onPointerDown={scrub}
      onPointerMove={scrub}
      onPointerUp={(e) => e.pointerType !== 'mouse' && stop()}
      onPointerLeave={stop}
      onPointerCancel={stop}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} className="block">
          <defs>
            <clipPath id={`${id}-plot`}><rect x={LEFT} y={0} width={Math.max(0, (right - LEFT) * reveal + (reveal === 1 ? RIGHT : 0))} height={base} /></clipPath>
            {layers.map((l) => (
              <linearGradient key={l.id} id={`${id}-${l.id}`} x1="0" y1={TOP} x2="0" y2={base} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={l.color} stopOpacity="0.38" />
                <stop offset="1" stopColor={l.color} stopOpacity="0.02" />
              </linearGradient>
            ))}
          </defs>

          <g key={ticks.join()} className="animate-appear" fontSize="11" fill="hsl(var(--muted-foreground))">
            {ticks.map((value) => {
              const at = y(value)
              return at > 0 && at <= base + 1 && (
                <g key={value}>
                  <line x1={LEFT} x2={right} y1={at} y2={at} stroke="hsl(var(--border))" strokeOpacity="0.6" />
                  <text x={LEFT - 8} y={at + 4} textAnchor="end">{formatNumber(value, 0)}</text>
                </g>
              )
            })}
          </g>
          <g key={`${first}-${last}`} className="animate-appear" fontSize="11" fill="hsl(var(--muted-foreground))">
            {labels.map((time, n) => (
              <text key={n} x={LEFT + ((right - LEFT) * n) / 3} y={HEIGHT - 6} textAnchor={['start', 'middle', 'middle', 'end'][n]}>{shortDate(time, long)}</text>
            ))}
          </g>

          <g clipPath={`url(#${id}-plot)`}>
            {drawn.map((l, n) => {
              // Cada zona se rellena hasta la de debajo; la primera, hasta el suelo.
              const under = n ? drawn[n - 1].line : null
              return (
                <g key={l.id} opacity={l.opacity}>
                  <path d={`${l.line}V${base}H${xs[0].toFixed(1)}Z${under ? `${under}V${base}H${xs[0].toFixed(1)}Z` : ''}`} fillRule="evenodd" fill={`url(#${id}-${l.id})`} />
                  <path d={l.line} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                </g>
              )
            })}
            <path d={invested} fill="none" stroke="hsl(var(--foreground-secondary))" strokeWidth="1.5" strokeDasharray="5 4" />
          </g>

          {reveal === 1 && (
            <g>
              {active !== null && <line x1={x(times[point])} x2={x(times[point])} y1={TOP} y2={base} stroke="hsl(var(--muted-foreground))" />}
              {active === null && <circle cx={x(times[point])} cy={y(total)} r="5" fill={top.color} className="animate-beat" />}
              <circle cx={x(times[point])} cy={y(total)} r="5" fill={top.color} stroke="hsl(var(--surface))" strokeWidth="2" />
            </g>
          )}
        </svg>
      )}
    </div>
  )
}
