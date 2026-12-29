import { useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { frameOf } from './frame'
import { clamp, setAt, styleCaptions } from './model'
import { NEAR, snapMove, snapScale, targetsFor } from './snapping'
import { useTime } from './useTime'

const FREE = { x: null, y: null } // sin pegarse a nada

/** Marco sobre el visor para mover, cambiar de tamaño y girar lo elegido. */
/** `magnet`: se pega a los bordes y centros del vídeo y de lo demás; con Alt, no. `onOther(event)`: si hay otra cosa encima en ese punto, la elige y devuelve true. */
export default function Handles({ project, id, clock, edit, endGroup, onDouble, onOther, magnet = true }) {
  const root = useRef(null)
  const drag = useRef(null)
  const [lines, setLines] = useState(FREE) // a qué se ha pegado
  const time = useTime(clock)
  const box = frameOf(project, id, time)
  if (!box) return null
  const scaling = box.item.zoom !== undefined || box.item.size === undefined ? 'zoom' : 'size'

  const start = (mode) => (event) => {
    if (event.button) return
    event.stopPropagation()
    if (mode === 'move' && onOther(event)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const view = root.current.parentElement.getBoundingClientRect()
    const center = [view.left + box.x * view.width, view.top + box.y * view.height]
    drag.current = {
      mode, view, center, targets: targetsFor(project, id, time), x: event.clientX, y: event.clientY, item: box.item, key: `${mode}-${id}-${event.timeStamp}`,
      far: Math.hypot(event.clientX - center[0], event.clientY - center[1]), turn: Math.atan2(event.clientY - center[1], event.clientX - center[0]),
    }
  }
  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const values = {}
    const snapping = magnet && !event.altKey
    let caught = FREE
    if (d.mode === 'move') {
      const zero = d.item.text !== undefined || d.item.size !== undefined ? 0.5 : 0
      let [dx, dy] = [(event.clientX - d.x) / d.view.width, (event.clientY - d.y) / d.view.height]
      if (snapping) ({ dx, dy, lines: caught } = snapMove(d.targets, [dx, dy], [NEAR / d.view.width, NEAR / d.view.height]))
      values.x = (d.item.x ?? zero) + dx
      values.y = (d.item.y ?? zero) + dy
      if (d.item.text !== undefined || d.item.words) { values.x = clamp(values.x, 0, 1); values.y = clamp(values.y, 0, 1) }
    } else if (d.mode === 'scale') {
      let factor = Math.hypot(event.clientX - d.center[0], event.clientY - d.center[1]) / Math.max(4, d.far)
      if (snapping && !d.item.words) ({ factor, lines: caught } = snapScale(d.targets, factor, d.view))
      values[scaling] = clamp((d.item[scaling] ?? 1) * factor, 0.02, d.item.words ? 0.3 : d.item.shape ? 4 : d.item.text !== undefined ? 1.5 : 10)
    } else if (d.mode === 'wide' || d.mode === 'high') {
      // Un lado de una forma: solo cambia el ancho o el alto.
      const angle = (-(d.item.angle ?? 0) * Math.PI) / 180
      const [dx, dy] = [event.clientX - d.center[0], event.clientY - d.center[1]]
      const side = Math.min(d.view.width, d.view.height)
      let reach = (2 * Math.abs(d.mode === 'wide' ? dx * Math.cos(angle) - dy * Math.sin(angle) : dx * Math.sin(angle) + dy * Math.cos(angle))) / side
      const height = d.item.size * (d.item.tall ?? 1)
      if (snapping && !d.item.angle) {
        const now = d.mode === 'wide' ? d.item.size : height
        const snapped = snapScale(d.targets, reach / now, d.view, d.mode === 'wide' ? 'x' : 'y')
        reach = snapped.factor * now
        caught = snapped.lines
      }
      if (d.mode === 'wide') { values.size = clamp(reach, 0.02, 4); values.tall = clamp(height / values.size, 0.005, 60) } else values.tall = clamp(reach / d.item.size, 0.005, 60)
    } else {
      const turned = ((Math.atan2(event.clientY - d.center[1], event.clientX - d.center[0]) - d.turn) * 180) / Math.PI
      const angle = ((((d.item.angle ?? 0) + turned + 180) % 360) + 360) % 360 - 180
      // Cerca de los rectos se queda en ellos.
      const right = Math.round(angle / 90) * 90
      values.angle = Math.abs(angle - right) < 3 ? right : Math.round(angle * 10) / 10
    }
    setLines((old) => (old.x === caught.x && old.y === caught.y ? old : caught))
    // La altura y el tamaño de los subtítulos son de todos a la vez.
    edit((p) => (d.item.words ? styleCaptions(p, { ...(values.y !== undefined && { y: values.y }), ...(values.size !== undefined && { size: values.size }) }) : setAt(p, id, values, clock.get())), d.key)
  }
  const end = () => { drag.current = null; setLines(FREE); endGroup() }
  const on = (mode) => ({ onPointerDown: start(mode), onPointerMove: move, onPointerUp: end, onPointerCancel: end })

  return (
    <>
    {lines.x !== null && <span data-guide="x" aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 w-px -translate-x-1/2 bg-[#ff2d95]" style={{ left: `clamp(0.5px, ${lines.x * 100}%, 100% - 0.5px)` }} />}
    {lines.y !== null && <span data-guide="y" aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 h-px -translate-y-1/2 bg-[#ff2d95]" style={{ top: `clamp(0.5px, ${lines.y * 100}%, 100% - 0.5px)` }} />}
    <div ref={root} className="pointer-events-none absolute z-10 ring-1 ring-[#fff]" style={{ left: `${(box.x - box.w / 2) * 100}%`, top: `${(box.y - box.h / 2) * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, transform: `rotate(${box.angle}deg)` }}>
      <span {...on('move')} onDoubleClick={onDouble} aria-label="Mover" className="pointer-events-auto absolute inset-0 cursor-move touch-none" />
      {[['left-0 top-0', 'cursor-nwse-resize'], ['left-full top-0', 'cursor-nesw-resize'], ['left-0 top-full', 'cursor-nesw-resize'], ['left-full top-full', 'cursor-nwse-resize']].map(([where, cursor]) => <span key={where} {...on('scale')} aria-label="Cambiar el tamaño" className={`pointer-events-auto absolute ${where} ${cursor} h-3 w-3 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border border-black/40 bg-[#fff]`} />)}
      {box.item.shape && box.item.shape !== 'doodle' && box.item.text !== undefined && [['wide', 'left-0 top-1/2 h-5 w-2 cursor-ew-resize'], ['wide', 'left-full top-1/2 h-5 w-2 cursor-ew-resize'], ['high', 'left-1/2 top-0 h-2 w-5 cursor-ns-resize'], ['high', 'left-1/2 top-full h-2 w-5 cursor-ns-resize']].map(([mode, where]) => <span key={where} {...on(mode)} aria-label={mode === 'wide' ? 'Cambiar el ancho' : 'Cambiar el alto'} className={`pointer-events-auto absolute ${where} -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border border-black/40 bg-[#fff]`} />)}
      {!box.item.words && <span {...on('turn')} aria-label="Girar" className={`pointer-events-auto absolute left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-full bg-[#fff] text-black ${box.y + box.h / 2 > 0.92 ? 'bottom-2' : '-bottom-7'}`}><RotateCw className="h-3 w-3" /></span>}
    </div>
    </>
  )
}
