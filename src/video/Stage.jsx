import { useEffect, useLayoutEffect, useRef } from 'react'
import { Hand, ZoomIn, ZoomOut } from 'lucide-react'
import { Icon } from './kit'
import { fit, grabbing, isMoved, measure, pan, useZoom, zoomBy } from './zoom'

const STEP = 1.25

/** El fotograma dentro del visor, con zoom: Ctrl + rueda o pellizco para acercar; rueda, botón central o la mano para moverse. */
export default function Stage({ ratio, children }) {
  const box = useRef(null)
  const drag = useRef(null)
  const { zoom, x, y, hand } = useZoom()
  useEffect(() => fit, [])
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const w = Math.min(width, height * ratio)
      measure([width, height], [w, w / ratio])
    })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [ratio])
  useEffect(() => {
    const view = box.current
    const wheel = (event) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        const rect = view.getBoundingClientRect()
        // Un pellizco manda pasos muy pequeños; la rueda de un ratón, de 100 en 100.
        const rate = Math.abs(event.deltaY) < 50 ? 0.01 : 0.002
        zoomBy(Math.exp(-event.deltaY * rate), event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)
      } else if (isMoved()) {
        event.preventDefault()
        if (event.shiftKey) pan(-event.deltaY, 0)
        else pan(-event.deltaX, -event.deltaY)
      }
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

  function down(event) {
    if (event.button !== 1 && !(hand && event.button === 0)) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = [event.clientX, event.clientY]
  }
  function move(event) {
    if (!drag.current) return
    pan(event.clientX - drag.current[0], event.clientY - drag.current[1])
    drag.current = [event.clientX, event.clientY]
  }
  const up = () => { drag.current = null }
  return (
    <div className="h-[42vh] overflow-hidden p-2.5 lg:h-auto lg:min-h-0 lg:flex-1">
      <div ref={box} data-stage onPointerDownCapture={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className={`flex h-full w-full items-center justify-center [container-type:size] ${hand ? 'cursor-grab active:cursor-grabbing [&_*]:!cursor-[inherit]' : ''}`}>
        <div className="relative shrink-0" style={{ aspectRatio: ratio, width: `calc(min(100cqw, 100cqh * ${ratio}) * ${zoom})`, translate: `${x}px ${y}px` }}>{children}</div>
      </div>
    </div>
  )
}

/** Controles del zoom, en la cabecera del reproductor. */
export function ZoomBar() {
  const { zoom, hand } = useZoom()
  return (
    <span className="flex items-center @max-[34rem]:hidden">
      {(zoom !== 1 || hand) && <Icon icon={Hand} label="Mover la imagen" title="Mover la imagen (también con la rueda o su botón)" active={hand} onClick={() => grabbing(!hand)} />}
      <Icon icon={ZoomOut} label="Alejar la imagen" title="Alejar (Ctrl + −)" onClick={() => zoomBy(1 / STEP)} />
      <button type="button" aria-label="Ajustar al visor" title="Ajustar al visor (Ctrl + 0)" onClick={fit} className={`h-6 min-w-12 rounded-full px-1.5 text-[11px] tabular-nums hover:bg-surface-elevated ${zoom === 1 ? 'text-muted-foreground' : 'text-link'}`}>{Math.round(zoom * 100)} %</button>
      <Icon icon={ZoomIn} label="Acercar la imagen" title="Acercar (Ctrl + +, o Ctrl y la rueda)" onClick={() => zoomBy(STEP)} />
    </span>
  )
}
