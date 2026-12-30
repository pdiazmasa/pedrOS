import { useEffect, useRef } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { Icon } from './kit'
import { fit, useZoom, zoomBy } from './zoom'

const STEP = 1.25

/** El fotograma en el centro del visor, con zoom: Ctrl + rueda o pellizco. Doble clic fuera del vídeo: ajustarlo. */
export default function Stage({ ratio, children }) {
  const box = useRef(null)
  const zoom = useZoom()
  useEffect(() => fit, [])
  useEffect(() => {
    const view = box.current
    const wheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      // Un pellizco manda pasos muy pequeños; la rueda de un ratón, de 100 en 100.
      zoomBy(Math.exp(-event.deltaY * (Math.abs(event.deltaY) < 50 ? 0.01 : 0.002)))
    }
    const key = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const act = { 0: fit, '+': () => zoomBy(STEP), '=': () => zoomBy(STEP), '-': () => zoomBy(1 / STEP) }[event.key]
      if (!act) return
      event.preventDefault()
      act()
    }
    view.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    return () => { view.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key) }
  }, [])
  return (
    <div className="h-[42vh] overflow-hidden p-1.5 lg:h-auto lg:min-h-0 lg:flex-1">
      <div ref={box} data-stage onDoubleClick={(e) => { if (e.target === e.currentTarget) fit() }} className="flex h-full w-full items-center justify-center [container-type:size]">
        <div className="relative shrink-0" style={{ aspectRatio: ratio, width: `calc(min(100cqw, 100cqh * ${ratio}) * ${zoom})` }}>{children}</div>
      </div>
    </div>
  )
}

/** Controles del zoom, en la cabecera del reproductor. */
export function ZoomBar() {
  const zoom = useZoom()
  return (
    <span className="flex items-center">
      <Icon icon={ZoomOut} label="Alejar" title="Alejar (Ctrl + −)" onClick={() => zoomBy(1 / STEP)} className="@max-[34rem]:hidden" />
      <button type="button" aria-label="Ajustar al visor" title="Ajustar al visor (Ctrl + 0)" onClick={fit} className={`h-6 min-w-12 rounded-full px-1.5 text-[11px] tabular-nums hover:bg-surface-elevated ${zoom === 1 ? 'text-muted-foreground' : 'text-link'}`}>{Math.round(zoom * 100)} %</button>
      <Icon icon={ZoomIn} label="Acercar" title="Acercar (Ctrl + +, o Ctrl y la rueda)" onClick={() => zoomBy(STEP)} className="@max-[34rem]:hidden" />
    </span>
  )
}
