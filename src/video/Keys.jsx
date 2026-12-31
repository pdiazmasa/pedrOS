import { memo, useRef, useState } from 'react'
import { keyTime, keyTimes, moveKeys, removeKeys } from './keys'
import { clamp, find, replace } from './model'
import { offsetOf } from './speed'

const NAMES = { zoom: 'Escala', size: 'Tamaño', x: 'Posición', y: 'Posición', angle: 'Giro', opacity: 'Opacidad', volume: 'Volumen', maskX: 'Máscara', maskY: 'Máscara', maskSize: 'Máscara', maskTall: 'Máscara', maskAngle: 'Máscara', maskSoft: 'Máscara' }
const propsAt = (item, t) => Object.keys(item.keys).filter((prop) => item.keys[prop].some(([k]) => k === t))

/**
 * Los puntos de animación de un elemento: un clic elige el punto, lleva ahí el cabezal y abre su ajuste; arrastrando se cambia de momento;
 * con Ctrl o Mayús se eligen varios. `picked`: los elegidos. `on.point(id, tiempos, ajustes)` dice cuáles se eligen y qué ajustes abrir.
 */
export default memo(function Keys({ item, start, length, px, picked, on }) {
  const drag = useRef(null)
  const [shift, setShift] = useState(null) // { times, by } mientras se arrastra
  const spot = (t) => (item.in !== undefined && !item.hold ? offsetOf(item, t) : t)
  const shown = keyTimes(item).map((t) => [t, spot(t)]).filter(([, at]) => at >= -0.001 && at <= length + 0.001)

  function begin(event, t, at) {
    if (event.button) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const more = event.ctrlKey || event.metaKey || event.shiftKey
    drag.current = { t, at, x: on.timeAt(event), from: event.clientX, more, times: picked.includes(t) ? picked : [t], by: 0, moved: false }
  }
  function move(event) {
    const d = drag.current
    if (!d || d.more || (!d.moved && Math.abs(event.clientX - d.from) < 4)) return
    d.moved = true
    on.pull(event, move)
    const spots = shown.filter(([t]) => d.times.includes(t)).map(([, at]) => at)
    const raw = start + d.at + on.timeAt(event) - d.x
    const aim = event.altKey ? raw : on.catch(raw, start + d.at)
    d.by = clamp(aim - start - d.at, -Math.min(...spots), length - Math.max(...spots))
    setShift({ times: d.times, by: d.by })
  }
  function finish(event) {
    const d = drag.current
    if (!d) return
    drag.current = null
    on.letGo()
    setShift(null)
    if (event.type === 'pointercancel') return
    const see = (at) => on.seek(start + Math.min(at, Math.max(0, length - 0.01)))
    if (!d.moved) {
      if (d.more) { on.point(item.id, picked.includes(d.t) ? picked.filter((t) => t !== d.t) : [...picked, d.t]); return }
      see(d.at)
      on.point(item.id, [d.t], propsAt(item, d.t))
      return
    }
    const place = { clip: item, start }
    const pairs = d.times.map((t) => [t, Math.round(keyTime(place, start + spot(t) + d.by) * 1000) / 1000])
    on.edit((p) => (find(p, item.id) ? replace(p, moveKeys(find(p, item.id).item, pairs)) : p))
    on.end()
    see(d.at + d.by)
    on.point(item.id, pairs.map(([, t]) => t), propsAt(item, d.t))
  }
  const drop = (t) => { on.edit((p) => replace(p, removeKeys(find(p, item.id).item, picked.includes(t) ? picked : [t]))); on.point(item.id, []) }

  return shown.map(([t, at], i) => {
    const chosen = picked.includes(t)
    const label = `${[...new Set(propsAt(item, t).map((prop) => NAMES[prop] ?? prop))].join(', ')} en ${(start + at).toFixed(1).replace('.', ',')} s`
    return (
      <button
        key={i} type="button" data-point aria-label={`Punto de animación: ${label}`} aria-pressed={chosen} title={`${label} (arrastra para moverlo, clic derecho para quitarlo)`}
        onPointerDown={(e) => begin(e, t, at)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); drop(t) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); on.seek(start + at); on.point(item.id, [t], propsAt(item, t)) } }}
        className="group/point absolute bottom-0 z-20 flex h-4 w-4 -translate-x-1/2 cursor-pointer touch-none items-center justify-center outline-none"
        style={{ left: (at + (shift?.times.includes(t) ? shift.by : 0)) * px }}
      >
        <span className={`rotate-45 border border-black/50 transition-[width,height] group-hover/point:h-2.5 group-hover/point:w-2.5 group-focus-visible/point:ring-2 group-focus-visible/point:ring-link ${chosen ? 'h-2.5 w-2.5 bg-link' : 'h-2 w-2 bg-[#fff]'}`} />
      </button>
    )
  })
})
