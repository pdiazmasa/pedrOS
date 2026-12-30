import { useRef, useState } from 'react'
import { clamp, update } from './model'

const LEAST = 0.05 // s; por debajo, se quita
const says = (s) => `${s.toFixed(1).replace('.', ',')} s`

/** Una esquina de un elemento: la curva con la que aparece o se va y, si está elegido, el punto para alargarla. `most`: lo que puede durar. */
function Fade({ out, seconds, most, px, length, top, height, handle, label, onChange, onEnd }) {
  const drag = useRef(null)
  const [busy, setBusy] = useState(false)
  const shown = Math.min(seconds, most)
  const width = shown * px
  const flip = out ? { right: 0, transform: 'scaleX(-1)' } : { left: 0 }
  function move(event) {
    if (!drag.current) return
    const { x, from } = drag.current
    const next = clamp(from + ((event.clientX - x) * (out ? -1 : 1)) / px, 0, most)
    onChange(next < LEAST ? 0 : Math.round(next * 100) / 100)
  }
  const stop = () => { if (drag.current) { drag.current = null; setBusy(false); onEnd() } }
  const place = clamp(width, 15, Math.max(15, length * px - 15))
  return (
    <>
      {width > 1 && (
        <svg data-fade={out ? 'out' : 'in'} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute" style={{ ...flip, top, width, height, borderTopLeftRadius: top ? 0 : 6 }}>
          <path d="M0 100Q22 18 100 0L0 0Z" fill="#000" opacity=".6" />
          <path d="M0 100Q22 18 100 0" fill="none" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {handle && (
        <span
          role="slider"
          aria-label={label}
          aria-valuenow={shown}
          title={`${label}: ${says(shown)}`}
          onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, from: shown }; setBusy(true) }}
          onPointerMove={move}
          onPointerUp={stop}
          onPointerCancel={stop}
          className="absolute z-20 flex h-5 w-5 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center"
          style={{ top: top + 5, [out ? 'right' : 'left']: place - 10 }}
        >
          <span className={`rounded-full border border-black/50 bg-[#fff] shadow transition-[width,height] ${busy ? 'h-3 w-3' : 'h-2 w-2'}`} />
          {busy && <span className="pointer-events-none absolute bottom-full mb-0.5 whitespace-nowrap rounded bg-black/80 px-1.5 text-[10px] leading-4 text-[#fff]">{says(shown)}</span>}
        </span>
      )}
    </>
  )
}

/** Las entradas y salidas de un elemento: las de la imagen, arriba, y las del sonido, sobre su onda. */
export default function Fades({ item, list, length, px, height, wave, sound, handles, edit, onEnd }) {
  const wide = handles && length * px > 64
  const picture = list !== 'audio'
  const common = { px, length, onEnd }
  // Con las dos, cada una llega como mucho a la mitad: igual que al dibujar (animate.js) y al sonar (soundtrack).
  const reach = (key, other) => (item[other] ? length / 2 : length)
  const put = (key) => (duration) => edit((p) => update(p, item.id, { [key]: duration ? { type: 'fade', ...item[key], duration } : undefined }), `${key}-${item.id}`)
  const hear = (key) => (seconds) => edit((p) => update(p, item.id, { [key]: seconds || undefined }), `${key}-${item.id}`)
  const band = picture ? Math.max(wave, 14) : height
  return (
    <>
      {picture && [['enter', 'exit', 'Aparición'], ['exit', 'enter', 'Desaparición']].map(([key, other, label]) => <Fade key={key} {...common} out={key === 'exit'} seconds={item[key]?.duration ?? 0} most={reach(key, other)} top={0} height={height - wave} handle={wide} label={label} onChange={put(key)} />)}
      {sound && [['fadeIn', 'Aparición del sonido'], ['fade', 'Desaparición del sonido']].map(([key, label]) => (picture && !wave && !item[key] ? null : <Fade key={key} {...common} out={key === 'fade'} seconds={item[key] ?? 0} most={length / 2} top={height - band} height={band} handle={wide && (!picture || wave > 0)} label={label} onChange={hear(key)} />))}
    </>
  )
}
