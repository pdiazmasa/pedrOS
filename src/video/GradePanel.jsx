import { useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Group, Slider } from './controls'
import { CHANNELS, curveOf, HUES, STRAIGHT, tidyGrade, WHEELS } from './grade'
import { Segmented } from './kit'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const round = (v) => Math.round(v * 1000) / 1000

/** Curva: pulsa para poner un punto, arrástralo, y doble clic o sacarlo fuera para quitarlo. */
function Curves({ curves = {}, onChange, onEnd }) {
  const [channel, setChannel] = useState('m')
  const box = useRef(null)
  const held = useRef(null)
  const points = curves[channel] ?? STRAIGHT
  const latest = useRef(points) // entre dos movimientos del ratón puede no haberse pintado aún
  useEffect(() => { latest.current = points }, [points])
  const color = CHANNELS.find(([id]) => id === channel)[2]
  const line = useMemo(() => { const f = curveOf(points); return Array.from({ length: 65 }, (_, i) => `${i ? 'L' : 'M'}${(i / 64) * 100} ${100 - f(i / 64) * 100}`).join('') }, [points])
  const spot = (event) => { const r = box.current.getBoundingClientRect(); return [clamp((event.clientX - r.left) / r.width), clamp(1 - (event.clientY - r.top) / r.height), event.clientY < r.top - 30 || event.clientY > r.bottom + 30] }
  const put = (next) => { latest.current = next; onChange({ ...curves, [channel]: next }) }
  function down(event) {
    if (event.button) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const [x, y] = spot(event)
    let i = points.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.07)
    if (i < 0) {
      const next = [...points, [round(x), round(y)]].sort((a, b) => a[0] - b[0])
      i = next.findIndex((p) => p[0] === round(x))
      put(next)
    }
    held.current = i
  }
  function move(event) {
    const i = held.current
    const points = latest.current
    if (i === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const [x, y, out] = spot(event)
    const ends = i === 0 || i === points.length - 1
    if (out && !ends) { put(points.filter((_, n) => n !== i)); held.current = null; return }
    const [low, high] = [i ? points[i - 1][0] + 0.02 : 0, i < points.length - 1 ? points[i + 1][0] - 0.02 : 1]
    put(points.map((p, n) => (n === i ? [round(clamp(x, low, high)), round(y)] : p)))
  }
  function again(event) {
    const [x, y] = spot(event)
    const i = points.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.07)
    if (i > 0 && i < points.length - 1) { put(points.filter((_, n) => n !== i)); onEnd() }
  }
  return (
    <div className="space-y-2">
      <Segmented label="Canal" options={CHANNELS.map(([id, label]) => ({ id, label }))} value={channel} onChange={setChannel} />
      <div className="relative">
        <svg ref={box} role="img" aria-label={`Curva: ${CHANNELS.find(([id]) => id === channel)[1]}`} viewBox="0 0 100 100" onPointerDown={down} onPointerMove={move} onPointerUp={() => { held.current = null; onEnd() }} onPointerCancel={() => { held.current = null; onEnd() }} onDoubleClick={again} className="aspect-square w-full cursor-crosshair touch-none overflow-visible rounded-lg bg-foreground/[.05]">
          <path d="M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0" stroke="currentColor" strokeOpacity=".14" strokeWidth=".4" fill="none" />
          {CHANNELS.filter(([id]) => id !== channel && curves[id]).map(([id,, tone]) => { const f = curveOf(curves[id]); return <path key={id} d={Array.from({ length: 33 }, (_, i) => `${i ? 'L' : 'M'}${(i / 32) * 100} ${100 - f(i / 32) * 100}`).join('')} stroke={tone} strokeOpacity=".4" strokeWidth=".7" fill="none" /> })}
          <path d={line} stroke={color} strokeWidth="1.1" fill="none" />
          {points.map(([x, y], i) => <circle key={i} cx={x * 100} cy={100 - y * 100} r="2" fill={color} stroke="#000" strokeWidth=".5" />)}
        </svg>
        {curves[channel] && <button type="button" aria-label="Quitar esta curva" title="Volver a la línea recta" onClick={() => { onChange({ ...curves, [channel]: undefined }); onEnd() }} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-[#fff]"><RotateCcw className="h-3 w-3" /></button>}
      </div>
    </div>
  )
}

/** Rueda de color: hacia dónde se tira y, debajo, la luz. */
function Wheel({ label, value = [0, 0, 0], onChange, onEnd }) {
  const disc = useRef(null)
  const [x, y, light] = value
  function set(event) {
    const r = disc.current.getBoundingClientRect()
    let [nx, ny] = [((event.clientX - r.left) / r.width) * 2 - 1, -(((event.clientY - r.top) / r.height) * 2 - 1)]
    const far = Math.hypot(nx, ny)
    if (far > 1) { nx /= far; ny /= far }
    onChange(far < 0.05 ? [0, 0, light] : [round(nx), round(ny), light])
  }
  return (
    <div className="min-w-0 flex-1 text-center">
      <div
        ref={disc} role="slider" tabIndex={0} aria-label={`Color de ${label.toLowerCase()}`} aria-valuenow={Math.round(Math.hypot(x, y) * 100)}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); set(e) }} onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e)} onPointerUp={onEnd} onDoubleClick={() => { onChange([0, 0, light]); onEnd() }}
        onKeyDown={(e) => { const by = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); onChange([round(clamp(x + by[0], -1)), round(clamp(y + by[1], -1)), light]) } }}
        className="relative mx-auto aspect-square w-full max-w-24 cursor-crosshair touch-none rounded-full outline-none ring-link focus-visible:ring-2"
        style={{ background: 'radial-gradient(closest-side, #3a3a3c 0%, transparent 100%), conic-gradient(from 90deg, #f33, #f3f 60deg, #33f 120deg, #3ff 180deg, #3f3 240deg, #ff3 300deg, #f33)', filter: 'saturate(.75)' }}
      >
        <span className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#fff] bg-black/40 shadow" style={{ left: `${(x + 1) * 50}%`, top: `${(1 - y) * 50}%` }} />
      </div>
      <input type="range" aria-label={`Luz de ${label.toLowerCase()}`} title="Luz" min="-1" max="1" step="0.01" value={light} onChange={(e) => onChange([x, y, Math.abs(e.target.value) < 0.03 ? 0 : Number(e.target.value)])} onPointerUp={onEnd} onKeyUp={onEnd} onDoubleClick={() => { onChange([x, y, 0]); onEnd() }} className="mt-2 h-1 w-full max-w-24 accent-[#0a84ff]" />
      <span className="block text-[11px] text-muted-foreground">{label}</span>
    </div>
  )
}

/** Un solo color: se elige y se le cambian el tono, la fuerza y la luz. */
function Hues({ hues = {}, onChange, onEnd }) {
  const [chosen, setChosen] = useState('red')
  const now = hues[chosen] ?? [0, 0, 0]
  return (
    <>
      <div role="group" aria-label="Color que cambiar" className="flex justify-between py-1">
        {HUES.map(({ id, label, at }) => <button key={id} type="button" aria-label={label} title={label} aria-pressed={chosen === id} onClick={() => setChosen(id)} className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-surface ${chosen === id ? 'ring-2 ring-[#fff]' : hues[id] ? 'ring-1 ring-link' : ''}`} style={{ background: `hsl(${at} 85% 52%)` }} />)}
      </div>
      {['Tono', 'Saturación', 'Luz'].map((label, i) => <Slider key={label} label={label} min={-1} rest={0} suffix="" value={now[i]} onChange={(v) => onChange({ ...hues, [chosen]: now.map((n, k) => (k === i ? v : n)) })} onEnd={onEnd} />)}
    </>
  )
}

export default function GradePanel({ item, set, endGroup }) {
  const grade = item.grade ?? {}
  const put = (part) => (value) => set({ grade: tidyGrade({ ...grade, [part]: value }) }, `fino-${part}`)
  return (
    <>
      <Group title="Ruedas de color">
        <div className="flex gap-2">{WHEELS.map(([id, label]) => <Wheel key={id} label={label} value={grade.wheels?.[id]} onChange={(v) => put('wheels')({ ...grade.wheels, [id]: v })} onEnd={endGroup} />)}</div>
      </Group>
      <Group title="Curvas"><Curves curves={grade.curves} onChange={put('curves')} onEnd={endGroup} /></Group>
      <Group title="Un solo color"><Hues hues={grade.hues} onChange={put('hues')} onEnd={endGroup} /></Group>
    </>
  )
}
