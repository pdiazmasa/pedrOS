import { useRef } from 'react'
import { Slider, Toggle } from './controls'
import { SECONDARY, Segmented } from './kit'
import { clamp } from './model'
import { SMOOTH } from './smooth'
import { CURVES, FASTEST, lengthOf, SLOWEST, speedOf, toCurve, toPoints } from './speed'

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4]
const [W, H] = [260, 120]
const comma = (v) => String(Math.round(v * 100) / 100).replace('.', ',')
// La altura va por potencias: ir al doble o a la mitad ocupa lo mismo.
const yOf = (v) => H / 2 - (Math.log10(v) * H) / 2
const vOf = (y) => clamp(10 ** ((H / 2 - y) / (H / 2)), SLOWEST, FASTEST)
const line = (points) => points.map(([p, v], i) => `${i ? 'L' : 'M'}${(p * W).toFixed(1)} ${yOf(v).toFixed(1)}`).join('')

function Curve({ points, onChange, onEnd }) {
  const ref = useRef(null)
  const at = (event) => { const box = ref.current.getBoundingClientRect(); return [clamp((event.clientX - box.left) / box.width, 0, 1), vOf(((event.clientY - box.top) / box.height) * H)] }
  function move(event, i) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    let [p, v] = at(event)
    if (Math.abs(Math.log2(v)) < 0.12) v = 1
    p = i === 0 ? 0 : i === points.length - 1 ? 1 : clamp(p, points[i - 1][0] + 0.02, points[i + 1][0] - 0.02)
    onChange(points.with(i, [p, v]))
  }
  return (
    <>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Curva de velocidad" onDoubleClick={(e) => { const [p, v] = at(e); onChange([...points, [p, v]].sort((a, b) => a[0] - b[0])); onEnd() }} className="block h-32 w-full touch-none overflow-visible rounded bg-background">
        {[10, 2, 1, 0.5, 0.1].map((v) => <g key={v}><path d={`M0 ${yOf(v)}H${W}`} stroke="currentColor" strokeWidth={v === 1 ? 1 : 0.5} strokeDasharray={v === 1 ? '' : '3 3'} opacity=".25" /><text x="3" y={clamp(yOf(v) + 3, 9, H - 2)} fontSize="8" fill="currentColor" opacity=".5">{comma(v)}×</text></g>)}
        <path d={line(points)} fill="none" stroke="hsl(var(--link))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {points.map(([p, v], i) => (
          <circle
            key={i} cx={p * W} cy={yOf(v)} r="5" fill="#fff" stroke="hsl(var(--link))" strokeWidth="2" className="cursor-grab" aria-label={`Punto ${i + 1}: ${comma(v)}×`}
            onDoubleClick={(e) => { e.stopPropagation(); if (i && i < points.length - 1) { onChange(points.toSpliced(i, 1)); onEnd() } }}
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={(e) => move(e, i)}
            onPointerUp={onEnd}
          ><title>{comma(v)}×</title></circle>
        ))}
      </svg>
      <p className="mt-1 text-[11px] text-muted-foreground">Arrastra los puntos. Doble clic: poner o quitar uno.</p>
    </>
  )
}

/** Velocidad de un vídeo o un audio: la misma todo el rato o en curva. */
export default function SpeedPanel({ item, video, nested, set, endGroup }) {
  const mode = item.curve ? 'curve' : 'steady'
  return (
    <div className="space-y-3">
      {!nested && <Segmented label="Velocidad" options={[{ id: 'steady', label: 'Estándar' }, { id: 'curve', label: 'Curva' }]} value={mode} onChange={(next) => next !== mode && set(next === 'curve' ? { curve: toCurve(item, CURVES[0].points), speed: undefined } : { curve: undefined })} />}
      {item.curve ? (
        <>
          <div className="grid grid-cols-4 gap-2">
            {CURVES.map(({ id, label, points }) => (
              <button key={id} type="button" onClick={() => set({ curve: toCurve(item, points) })} className="min-w-0 text-[11px] text-muted-foreground hover:text-foreground">
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="mb-1 aspect-square w-full rounded bg-background p-1.5"><path d={`M0 ${H / 2}H${W}`} stroke="currentColor" strokeDasharray="8 8" opacity=".4" /><path d={line(points)} fill="none" stroke="#ffd60a" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg><span className="block truncate">{label}</span>
              </button>
            ))}
          </div>
          <Curve points={toPoints(item)} onChange={(points) => set({ curve: toCurve(item, points) }, 'curve')} onEnd={endGroup} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-6 gap-1">
            {SPEEDS.map((v) => <button key={v} type="button" aria-pressed={speedOf(item) === v} onClick={() => set({ speed: v === 1 ? undefined : v })} className={`h-7 rounded-full text-xs tabular-nums ${speedOf(item) === v ? 'bg-primary font-semibold text-primary-foreground' : 'bg-foreground/[.07] hover:bg-foreground/[.15]'}`}>{comma(v)}×</button>)}
          </div>
          <Slider label="Velocidad" log rest={1} value={speedOf(item)} min={SLOWEST} max={FASTEST} step={0.05} scale={1} digits={2} suffix="×" onChange={(v) => set({ speed: v === 1 ? undefined : v }, 'speed')} onEnd={endGroup} />
        </>
      )}
      <p className="flex justify-between text-xs"><span className="text-muted-foreground">Duración</span><span className="tabular-nums">{comma(lengthOf({ ...item, curve: undefined, speed: undefined }))} s → {comma(lengthOf(item))} s</span></p>
      {video && <div><p className="mb-1 text-xs text-muted-foreground">Cámara lenta fluida</p><Segmented label="Cámara lenta fluida" options={SMOOTH} value={item.smooth ?? 'none'} onChange={(mode) => set({ smooth: mode === 'none' ? undefined : mode })} /></div>}
      <Toggle label="Cambiar el tono del audio" checked={Boolean(item.pitch)} onChange={(on) => set({ pitch: on || undefined })} />
      {(item.curve || item.speed) && <button type="button" onClick={() => set({ curve: undefined, speed: undefined })} className={`w-full ${SECONDARY}`}>Volver a 1×</button>}
    </div>
  )
}
