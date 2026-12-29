import { useEffect, useRef } from 'react'
import { levels } from './meter'

const FLOOR = -54
const high = (db) => Math.max(0, Math.min(1, (db - FLOOR) / -FLOOR))
/** Nivel del sonido, izquierda y derecha. Rojo: se está pasando y va a distorsionar. */
export default function Meter({ playing }) {
  const box = useRef(null)
  useEffect(() => {
    const bars = [...box.current.querySelectorAll('[data-bar]')]
    const show = (i, value, peak) => { bars[i].style.clipPath = `inset(${100 - value * 100}% 0 0 0)`; const mark = bars[i].nextSibling; mark.style.bottom = `${peak * 100}%`; mark.style.opacity = peak > 0.01 ? 1 : 0; mark.style.background = peak > high(-0.3) ? '#ff453a' : '#fff' }
    const now = [0, 0]
    const top = [0, 0]
    let frame = 0
    if (!playing) { show(0, 0, 0); show(1, 0, 0); return undefined }
    const step = () => {
      levels().forEach((db, i) => { now[i] = Math.max(high(db), now[i] - 0.02); top[i] = Math.max(now[i], top[i] - 0.003); show(i, now[i], top[i]) })
      frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return (
    <div ref={box} role="img" aria-label="Nivel del sonido" title="Nivel del sonido. Si llega al rojo, baja el volumen." className="flex w-5 shrink-0 justify-center gap-0.5 border-l border-border py-1.5 max-lg:hidden">
      {[0, 1].map((i) => <span key={i} className="relative w-1.5 overflow-hidden rounded-sm bg-foreground/[.08]"><span data-bar className="absolute inset-0" style={{ background: 'linear-gradient(to top, #30d158 0 66%, #ffd60a 78% 88%, #ff453a 95%)', clipPath: 'inset(100% 0 0 0)' }} /><span className="absolute inset-x-0 h-0.5 opacity-0" /></span>)}
    </div>
  )
}
