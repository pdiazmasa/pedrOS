import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'

const wide = (v) => `${v * 100}%`
/** Sobre el visor: se señala lo que hay que seguir, con un clic o un recuadro. */
export default function StickView({ said, busy, ratio, onPick, onStop }) {
  const from = useRef(null)
  const [drag, setDrag] = useState(null)
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !busy) { e.stopImmediatePropagation(); onStop() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [busy, onStop])
  const spot = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  function move(e) {
    if (!from.current) return
    const [[a, b], [x, y]] = [from.current, spot(e)]
    if (Math.hypot(x - a, y - b) > 0.02) setDrag([Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)])
  }
  function up() {
    const start = from.current
    from.current = null
    if (!start) return
    const box = drag
    setDrag(null)
    if (box && box[2] > 0.02 && box[3] > 0.02) onPick({ x: box[0] + box[2] / 2, y: box[1] + box[3] / 2, size: box[2], tall: box[3] / ratio / box[2] })
    else onPick({ x: start[0], y: start[1], size: ratio < 1 ? 0.16 : 0.1, tall: 1 })
  }
  return (
    <div aria-label="Señalar lo que hay que seguir" onPointerDown={(e) => { if (busy || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = spot(e) }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDrag(null) }} className="absolute inset-0 z-20 cursor-crosshair touch-none select-none">
      {drag && <span className="pointer-events-none absolute border border-white bg-link/15" style={{ left: wide(drag[0]), top: wide(drag[1]), width: wide(drag[2]), height: wide(drag[3]) }} />}
      <span role="status" className="pointer-events-none absolute left-1/2 top-3 flex w-max max-w-[90%] -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-xs text-white">{busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}{said || 'Haz clic en lo que tiene que seguir, o rodéalo'}</span>
    </div>
  )
}
