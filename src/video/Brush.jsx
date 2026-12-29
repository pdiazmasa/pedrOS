import { useRef, useState } from 'react'
import { frameOf, insideOf } from './frame'
import { update } from './model'
import { useTime } from './useTime'

const CLOSE = 0.004 // puntos más juntos que esto no aportan nada

/** Pinta sobre el visor lo que se quita o se conserva. `brush`: { erase, size }. */
export default function Brush({ project, id, clock, brush, edit, endGroup }) {
  const stroke = useRef(null)
  const [spot, setSpot] = useState(null)
  const time = useTime(clock)
  const box = frameOf(project, id, time)
  if (!box) return null

  /** Del ratón al punto del vídeo original, de 0 a 1. */
  function pointAt(event) {
    const view = event.currentTarget.getBoundingClientRect()
    const width = box.item.turn % 180 ? box.h * view.height : box.w * view.width
    return { point: insideOf(box, (event.clientX - view.left) / view.width, (event.clientY - view.top) / view.height, view.width / view.height).map((v) => Math.round(v * 1e4) / 1e4), width }
  }
  const save = () => { const { before, value, key } = stroke.current; edit((p) => update(p, id, { brush: [...before, { ...value, points: [...value.points] }] }), key) }
  function down(event) {
    if (event.button) return
    event.currentTarget.setPointerCapture(event.pointerId)
    stroke.current = { before: box.item.brush ?? [], value: { erase: brush.erase, size: brush.size, points: [pointAt(event).point] }, key: `brush-${event.timeStamp}` }
    save()
  }
  function move(event) {
    const { point, width } = pointAt(event)
    const view = event.currentTarget.getBoundingClientRect()
    setSpot({ x: event.clientX - view.left, y: event.clientY - view.top, size: brush.size * width })
    if (!stroke.current) return
    const { points } = stroke.current.value
    const last = points.at(-1)
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < CLOSE) return
    points.push(point)
    save()
  }
  const up = () => { stroke.current = null; endGroup() }

  return (
    <div aria-label="Pintar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setSpot(null)} className="absolute inset-0 z-20 cursor-none touch-none overflow-hidden">
      {spot && <span className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${brush.erase ? 'border-red-500 bg-red-500/20' : 'border-link bg-link/20'}`} style={{ left: spot.x, top: spot.y, width: spot.size, height: spot.size }} />}
    </div>
  )
}
