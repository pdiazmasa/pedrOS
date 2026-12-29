import { useRef } from 'react'
import { RotateCw } from 'lucide-react'
import { frameOf } from './frame'
import { MASKS } from './mask'
import { clamp, setAt } from './model'
import { useTime } from './useTime'

const STICK = 0.012
const turn = ([x, y], degrees) => { const a = (degrees * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] }

/** Marco sobre el visor para mover, estirar y girar la máscara de un elemento. */
export default function MaskHandles({ project, id, clock, edit, endGroup }) {
  const root = useRef(null)
  const drag = useRef(null)
  const time = useTime(clock)
  const box = frameOf(project, id, time)
  if (!box) return null
  const { item } = box
  const endless = MASKS.find((m) => m.id === item.mask)?.endless
  const start = (mode) => (event) => {
    if (event.button) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const view = root.current.parentElement.getBoundingClientRect()
    const size = [box.w * view.width, box.h * view.height]
    const [cx, cy] = turn([(item.maskX - 0.5) * size[0], (item.maskY - 0.5) * size[1]], box.angle)
    const center = [view.left + box.x * view.width + cx, view.top + box.y * view.height + cy]
    drag.current = { mode, size, center, item, angle: box.angle, x: event.clientX, y: event.clientY, far: Math.hypot(event.clientX - center[0], event.clientY - center[1]), at: Math.atan2(event.clientY - center[1], event.clientX - center[0]), key: `mask-${mode}-${id}-${event.timeStamp}` }
  }
  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const values = {}
    if (d.mode === 'move') {
      const [dx, dy] = turn([event.clientX - d.x, event.clientY - d.y], -d.angle)
      const stick = (v) => (!event.altKey && Math.abs(v - 0.5) < STICK ? 0.5 : v)
      values.maskX = clamp(stick(d.item.maskX + dx / d.size[0]), -0.5, 1.5)
      values.maskY = clamp(stick(d.item.maskY + dy / d.size[1]), -0.5, 1.5)
    } else if (d.mode === 'scale') values.maskSize = clamp((d.item.maskSize * Math.hypot(event.clientX - d.center[0], event.clientY - d.center[1])) / Math.max(4, d.far), 0.01, 3)
    else if (d.mode === 'turn') {
      const turned = ((((d.item.maskAngle ?? 0) + ((Math.atan2(event.clientY - d.center[1], event.clientX - d.center[0]) - d.at) * 180) / Math.PI + 180) % 360) + 360) % 360 - 180
      const right = Math.round(turned / 90) * 90
      values.maskAngle = Math.abs(turned - right) < 3 ? right : Math.round(turned * 10) / 10
    } else {
      const [dx, dy] = turn([event.clientX - d.center[0], event.clientY - d.center[1]], -d.angle - (d.item.maskAngle ?? 0))
      const height = d.item.maskSize * d.item.maskTall
      if (d.mode === 'wide') { values.maskSize = clamp((2 * Math.abs(dx)) / d.size[0], 0.01, 3); values.maskTall = clamp(height / values.maskSize, 0.02, 40) } else values.maskTall = clamp((2 * Math.abs(dy)) / d.size[0] / d.item.maskSize, 0.02, 40)
    }
    edit((p) => setAt(p, id, values, clock.get()), d.key)
  }
  const end = () => { drag.current = null; endGroup() }
  const on = (mode) => ({ onPointerDown: start(mode), onPointerMove: move, onPointerUp: end, onPointerCancel: end })
  const dot = 'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border border-black/40 bg-[#ffd60a]'
  // El alto va medido con el ancho de la caja, así que se fija con su proporción.
  const shape = { left: `${item.maskX * 100}%`, top: `${item.maskY * 100}%`, transform: `translate(-50%, -50%) rotate(${item.maskAngle ?? 0}deg)`, ...(item.mask === 'side' ? { width: 120, height: 2 } : { width: `${item.maskSize * 100}%`, aspectRatio: `1 / ${item.maskTall}` }) }
  return (
    <div ref={root} className="pointer-events-none absolute z-10 ring-1 ring-[#fff]/50" style={{ left: `${(box.x - box.w / 2) * 100}%`, top: `${(box.y - box.h / 2) * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, transform: `rotate(${box.angle}deg)` }}>
      <div className="absolute ring-1 ring-[#ffd60a]" style={shape}>
        <span {...on('move')} aria-label="Mover la máscara" className={`pointer-events-auto absolute cursor-move touch-none ${item.mask === 'side' ? '-inset-3' : 'inset-0'}`} />
        {!endless && ['left-0 top-0', 'left-full top-0', 'left-0 top-full', 'left-full top-full'].map((where) => <span key={where} {...on('scale')} aria-label="Tamaño de la máscara" className={`${dot} ${where} h-3 w-3 cursor-nwse-resize`} />)}
        {!endless && [['wide', 'left-full top-1/2 h-5 w-2 cursor-ew-resize'], ['wide', 'left-0 top-1/2 h-5 w-2 cursor-ew-resize']].map(([mode, where]) => <span key={where} {...on(mode)} aria-label="Ancho de la máscara" className={`${dot} ${where}`} />)}
        {item.mask !== 'side' && ['left-1/2 top-0 h-2 w-5 cursor-ns-resize', 'left-1/2 top-full h-2 w-5 cursor-ns-resize'].map((where) => <span key={where} {...on('high')} aria-label="Alto de la máscara" className={`${dot} ${where}`} />)}
        <span {...on('turn')} aria-label="Girar la máscara" className="pointer-events-auto absolute -bottom-7 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-full bg-[#ffd60a] text-black"><RotateCw className="h-3 w-3" /></span>
      </div>
    </div>
  )
}
