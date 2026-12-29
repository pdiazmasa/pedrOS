import { useEffect, useRef, useState } from 'react'
import { frameOf, insideOf } from './frame'
import { addStroke, drawFree, fitStrokes, intoBox } from './mask'
import { FORMATS, update } from './model'
import { useTime } from './useTime'

const CLOSE = 0.004 // puntos más juntos que esto no aportan nada

/** Pinta sobre el visor lo que se quita o se conserva. `brush`: { erase, size }; con `mask`, pinta la máscara (y con `fill`, rellena el contorno que se dibuja). */
export default function Brush({ project, id, clock, brush, edit, endGroup }) {
  const stroke = useRef(null)
  const [spot, setSpot] = useState(null)
  const time = useTime(clock)
  const box = frameOf(project, id, time)
  const layer = useRef(null)
  const masking = Boolean(brush.mask)
  // Al pintar la máscara se ve la imagen entera y, en azul, lo que ya se queda.
  useEffect(() => {
    const canvas = layer.current
    if (!canvas || !box) return
    const [W, H] = [canvas.clientWidth, canvas.clientHeight]
    Object.assign(canvas, { width: W, height: H })
    const context = canvas.getContext('2d')
    context.translate(box.x * W, box.y * H)
    context.rotate((box.angle * Math.PI) / 180)
    context.fillStyle = context.strokeStyle = '#0a84ff'
    drawFree(context, box.item, { w: box.w * W, h: box.h * H })
  })
  if (!box) return null
  const [a, b] = FORMATS[project.format]
  const ratio = (box.h * b) / (box.w * a)

  /** Del ratón al punto del vídeo original, de 0 a 1. */
  function pointAt(event) {
    const view = event.currentTarget.getBoundingClientRect()
    if (masking) { const { x, y } = intoBox({ x: (event.clientX - view.left) / view.width, y: (event.clientY - view.top) / view.height }, box, view.width / view.height); return { point: [x, y], width: box.w * view.width } }
    const width = box.item.turn % 180 ? box.h * view.height : box.w * view.width
    return { point: insideOf(box, (event.clientX - view.left) / view.width, (event.clientY - view.top) / view.height, view.width / view.height).map((v) => Math.round(v * 1e4) / 1e4), width }
  }
  const save = () => {
    const { before, value, key, item } = stroke.current
    if (masking) { edit((p) => update(p, id, { maskStrokes: addStroke(item, value, ratio) }), key); return }
    edit((p) => update(p, id, { brush: [...before, { ...value, points: [...value.points] }] }), key)
  }
  function down(event) {
    if (event.button) return
    event.currentTarget.setPointerCapture(event.pointerId)
    stroke.current = { item: box.item, before: box.item.brush ?? [], value: { ...(brush.erase || !masking ? { erase: brush.erase } : {}), ...(masking && brush.fill && { fill: true }), size: brush.size, points: [pointAt(event).point] }, key: `brush-${event.timeStamp}` }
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
  function up() {
    const done = stroke.current
    stroke.current = null
    if (done && masking) edit((p) => { const item = { ...done.item, maskStrokes: addStroke(done.item, done.value, ratio) }; return update(p, id, { maskStrokes: item.maskStrokes, ...fitStrokes({ ...item, keys: p.clips.concat(p.overlays).find((c) => c.id === id)?.keys }, ratio) }) }, done.key)
    endGroup()
  }

  return (
    <div aria-label="Pintar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setSpot(null)} className="absolute inset-0 z-20 cursor-none touch-none overflow-hidden">
      {masking && <canvas ref={layer} className="pointer-events-none h-full w-full opacity-45" />}
      {spot && <span className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${brush.erase ? 'border-red-500 bg-red-500/20' : 'border-link bg-link/20'}`} style={{ left: spot.x, top: spot.y, width: brush.fill ? 10 : spot.size, height: brush.fill ? 10 : spot.size }} />}
    </div>
  )
}
