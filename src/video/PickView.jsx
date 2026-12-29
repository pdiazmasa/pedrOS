import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { frameOf, originalOf } from './frame'
import { useTime } from './useTime'

/** Sobre el visor: clic en lo que se quiere, Alt + clic en lo que no, o un recuadro arrastrando. Lo oscuro es lo que se quedaría fuera. */
export default function PickView({ project, picking, clock, onSeek }) {
  const { pick, click, frame, undo, stop, finish } = picking
  const layer = useRef(null)
  const from = useRef(null)
  const [drag, setDrag] = useState(null) // recuadro que se está dibujando, en partes del visor
  const time = useTime(clock)
  const here = Math.abs(time - pick.time) < 0.02
  const box = frameOf(project, pick.id, pick.time)

  useEffect(() => {
    const canvas = layer.current
    if (!canvas || !pick.shade) return
    if (canvas.width !== pick.shade.width || canvas.height !== pick.shade.height) Object.assign(canvas, { width: pick.shade.width, height: pick.shade.height })
    const context = canvas.getContext('2d')
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(pick.shade, 0, 0)
  }, [pick.shade, here])
  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.('input, textarea, select')) return
      const act = event.key === 'Escape' ? stop : event.key === 'Enter' && !pick.busy ? finish : event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) ? undo : null
      if (!act) return
      event.preventDefault()
      event.stopImmediatePropagation()
      act()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  if (!here || !box) {
    return (
      <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center">
        <button type="button" onClick={() => onSeek(pick.time)} className="rounded-full bg-black/75 px-3 py-1.5 text-xs text-white">Volver al fotograma que estás marcando</button>
      </div>
    )
  }
  const { turn = 0, flip, crop = { l: 0, t: 0, r: 0, b: 0 } } = box.item
  const spot = (event) => { const view = event.currentTarget.getBoundingClientRect(); return { x: (event.clientX - view.left) / view.width, y: (event.clientY - view.top) / view.height, ratio: view.width / view.height } }
  const inside = ({ x, y, ratio }) => originalOf(box, x, y, ratio).map((v) => Math.min(1, Math.max(0, v)))
  function down(event) {
    if (event.button > 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    from.current = { ...spot(event), px: event.clientX, py: event.clientY }
  }
  function move(event) {
    const start = from.current
    if (!start || Math.hypot(event.clientX - start.px, event.clientY - start.py) < 8) return
    const now = spot(event)
    setDrag({ left: Math.min(start.x, now.x), top: Math.min(start.y, now.y), right: Math.max(start.x, now.x), bottom: Math.max(start.y, now.y) })
  }
  function up(event) {
    const start = from.current
    from.current = null
    if (!start) return
    const now = spot(event)
    setDrag(null)
    if (drag) {
      const [[a, b], [c, d]] = [inside(start), inside(now)]
      if (Math.abs(a - c) > 0.01 && Math.abs(b - d) > 0.01) frame([Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)])
      return
    }
    const [x, y] = inside(now)
    click(x, y, !(event.altKey || event.button === 2))
  }
  // La imagen del original entero, dentro de la caja de lo que se ve.
  const [w, h] = turn % 180 ? ['h', 'w'] : ['w', 'h']
  const wide = (value) => `${value * 100}%`
  return (
    <div aria-label="Elegir qué se recorta" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDrag(null) }} onContextMenu={(e) => e.preventDefault()} className="absolute inset-0 z-20 cursor-crosshair touch-none overflow-hidden @container-[size]" style={{ containerType: 'size' }}>
      <div className="pointer-events-none absolute overflow-hidden" style={{ left: wide(box.x), top: wide(box.y), width: w === 'w' ? `${box.w * 100}cqw` : `${box.h * 100}cqh`, height: h === 'h' ? `${box.h * 100}cqh` : `${box.w * 100}cqw`, transform: `translate(-50%, -50%) rotate(${box.angle}deg) scaleX(${flip ? -1 : 1}) rotate(${turn}deg)` }}>
        <div className="absolute" style={{ outline: '1px solid rgb(6 10 24 / .78)', left: wide(-crop.l / (1 - crop.l - crop.r)), top: wide(-crop.t / (1 - crop.t - crop.b)), width: wide(1 / (1 - crop.l - crop.r)), height: wide(1 / (1 - crop.t - crop.b)) }}>
          <canvas ref={layer} className="h-full w-full" />
          {pick.points.map(([x, y, yes], i) => <span key={i} className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${yes ? 'bg-link' : 'bg-red-500'}`} style={{ left: wide(x), top: wide(y) }} />)}
          {pick.box && <span className="absolute border border-dashed border-white/80" style={{ left: wide(pick.box[0]), top: wide(pick.box[1]), width: wide(pick.box[2] - pick.box[0]), height: wide(pick.box[3] - pick.box[1]) }} />}
        </div>
      </div>
      {drag && <span className="pointer-events-none absolute border border-white bg-link/15" style={{ left: wide(drag.left), top: wide(drag.top), width: wide(drag.right - drag.left), height: wide(drag.bottom - drag.top) }} />}
      {pick.busy && <span role="status" className="pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-xs text-white"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />{pick.shade ? 'Recortando…' : 'Mirando el fotograma…'}</span>}
    </div>
  )
}
