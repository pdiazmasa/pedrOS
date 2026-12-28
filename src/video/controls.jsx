/** Filas de los ajustes. */
import { useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Diamond, RotateCcw } from 'lucide-react'
import { keyAt, keyTime, keyTimes } from './keys'
import { clamp, placeOf, toggleKey } from './model'
import { useProp } from './useProp'
import { useTime } from './useTime'

const text = (v, digits) => String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', ',')

/** Número: se arrastra a los lados para cambiarlo, o se pulsa para escribirlo. */
export function Num({ label, value, min = -Infinity, max = Infinity, step = 1, digits = 0, suffix = '', onChange, onEnd }) {
  const [draft, setDraft] = useState(null)
  const input = useRef(null)
  const drag = useRef(null)
  const save = () => {
    const next = Number(String(draft).replace(',', '.').replace(/[^\d.-]/g, ''))
    if (draft !== null && draft !== '' && Number.isFinite(next)) onChange(clamp(next, min, max))
    setDraft(null)
    onEnd?.()
  }
  function down(event) {
    if (event.button || document.activeElement === input.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, value, moved: false }
  }
  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const far = event.clientX - d.x
    if (!d.moved && Math.abs(far) < 3) return
    d.moved = true
    // Con Mayús, fino; el recorrido entero, unos 300 px.
    const rate = Number.isFinite(max - min) ? Math.max(step / 4, (max - min) / 300) : step
    const next = d.value + far * rate * (event.shiftKey ? 0.1 : 1)
    onChange(clamp(Math.round(next / step) * step, min, max))
  }
  function up() {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.moved) onEnd?.()
    else input.current.focus()
  }
  return (
    <span onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title="Arrastra a los lados o pulsa para escribir" className="flex h-6 min-w-0 cursor-ew-resize touch-none items-center rounded bg-surface-elevated px-1.5 text-xs tabular-nums ring-inset hover:ring-1 hover:ring-border focus-within:cursor-text focus-within:bg-background focus-within:ring-1 focus-within:ring-link">
      <input
        ref={input}
        aria-label={label}
        inputMode="decimal"
        value={draft ?? text(value, digits)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); onChange(clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), min, max)) }
        }}
        className="w-9 min-w-0 flex-1 cursor-[inherit] bg-transparent text-right outline-none"
      />
      {suffix && <span className="pointer-events-none pl-0.5 text-muted-foreground">{suffix}</span>}
    </span>
  )
}

/**
 * Barra a todo el ancho con su valor encima. `scale`: por cuánto se multiplica el valor para enseñarlo (100 para los porcentajes).
 * `rest`: valor sin tocar; se marca en la barra, el color sale de ahí, y el doble clic vuelve a él. `log`: para lo que va por veces (escala, velocidad).
 */
export function Slider({ label, value, min = 0, max = 1, step = 0.01, scale = 100, digits = 0, suffix = '%', rest = min < 0 ? 0 : undefined, log = false, onChange, onEnd, children }) {
  const toBar = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min))
  const fromBar = (p) => { const v = log ? min * (max / min) ** p : min + p * (max - min); return clamp(Math.round(v / step) * step, min, max) }
  const at = clamp(toBar(clamp(value, min, max)), 0, 1)
  const zero = rest === undefined ? 0 : clamp(toBar(rest), 0, 1)
  const changed = rest !== undefined && Math.abs(value - rest) > step / 2
  const reset = () => { if (rest === undefined) return; onChange(rest); onEnd?.() }
  function slide(p) {
    // Cerca del valor sin tocar se queda en él.
    onChange(rest !== undefined && Math.abs(p - zero) < 0.018 ? rest : fromBar(p))
  }
  return (
    <div className="group/slider py-1">
      <div className="flex h-6 items-center gap-1.5">
        <span onDoubleClick={reset} className={`min-w-0 truncate text-xs ${changed ? 'text-foreground' : 'text-foreground-secondary'}`}>{label}</span>
        {changed && <button type="button" aria-label={`Quitar el cambio: ${label}`} title="Volver al valor inicial" onClick={reset} className="p-0.5 text-muted-foreground opacity-0 hover:text-foreground focus:opacity-100 group-hover/slider:opacity-100"><RotateCcw className="h-3 w-3" /></button>}
        <span className="ml-auto w-[3.75rem] shrink-0"><Num label={`${label}, valor`} value={value * scale} min={min * scale} max={max * scale} step={step * scale} digits={digits} suffix={suffix} onChange={(v) => onChange(v / scale)} onEnd={onEnd} /></span>
        {children}
      </div>
      <input
        type="range" aria-label={label} min="0" max="1" step="0.001" value={at} aria-valuetext={`${text(value * scale, digits)}${suffix}`}
        onChange={(e) => slide(Number(e.target.value))} onPointerUp={onEnd} onDoubleClick={reset}
        onKeyDown={(e) => { const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); onChange(clamp(value + way * step * (e.shiftKey ? 10 : 1), min, max)) } }}
        onKeyUp={onEnd}
        className="bar" style={{ '--from': zero > 0.99 ? 0 : Math.min(at, zero), '--to': zero > 0.99 ? at : Math.max(at, zero), '--zero': zero, '--mark': zero > 0.01 && zero < 0.99 ? 1 : 0 }}
      />
    </div>
  )
}

export function Toggle({ label, checked, disabled, onChange, children }) {
  return (
    <label className={`flex min-h-9 items-center justify-between gap-3 text-xs ${disabled ? 'opacity-50' : ''}`}>
      <span>{label}{children}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="relative h-4 w-7 shrink-0 cursor-pointer appearance-none rounded-full bg-border transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-3 before:w-3 before:rounded-full before:bg-[#fff] before:transition-transform checked:bg-primary checked:before:translate-x-3" />
    </label>
  )
}

const closed = new Set() // secciones cerradas, por su nombre
/** Sección que se abre y se cierra. */
export function Group({ title, children }) {
  const [open, setOpen] = useState(!closed.has(title))
  const flip = () => { if (open) closed.add(title); else closed.delete(title); setOpen(!open) }
  return (
    <section className="border-t border-border/70 py-2 first-of-type:border-0 first-of-type:pt-0">
      <h3><button type="button" aria-expanded={open} onClick={flip} className="flex h-7 w-full items-center gap-1 text-left text-[13px] font-semibold"><ChevronDown className={`-ml-1 h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`} />{title}</button></h3>
      {open && <div className="pt-1">{children}</div>}
    </section>
  )
}

export function Color({ label, value, onChange, onEnd }) {
  return <input type="color" aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onEnd} className="h-7 w-8 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0.5" />
}

/** Rombo de fotograma clave de uno o varios ajustes, con flechas para ir de uno a otro. */
export function Key({ project, id, props, clock, edit, onSeek }) {
  const place = placeOf(project, id)
  const item = place.clip
  const local = (time) => keyTime(place, time)
  const on = useTime(clock, (time) => props.every((prop) => keyAt(item, prop, local(time))))
  const has = props.some((prop) => item.keys?.[prop])
  function jump(way) {
    const now = local(clock.get())
    const times = keyTimes({ keys: Object.fromEntries(props.map((p) => [p, item.keys?.[p] ?? []])) })
    const next = way > 0 ? times.find((t) => t > now + 0.02) : times.findLast((t) => t < now - 0.02)
    if (next === undefined) return
    // Se busca a qué segundo del montaje corresponde.
    let [a, b] = [place.start, place.end]
    for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; if (local(mid) < next) a = mid; else b = mid }
    onSeek(b)
  }
  const arrow = 'text-muted-foreground hover:text-foreground'
  return (
    <span className="flex w-9 shrink-0 items-center justify-end">
      {has && <button type="button" aria-label="Clave anterior" onClick={() => jump(-1)} className={arrow}><ChevronLeft className="h-3 w-3" /></button>}
      <button type="button" aria-label="Fotograma clave" aria-pressed={on} title="Poner o quitar un fotograma clave aquí" onClick={() => edit((p) => toggleKey(p, id, props, clock.get()))} className={on ? 'text-link' : has ? 'text-foreground' : arrow}><Diamond className={`h-3.5 w-3.5 ${on ? 'fill-current' : ''}`} /></button>
      {has && <button type="button" aria-label="Clave siguiente" onClick={() => jump(1)} className={arrow}><ChevronRight className="h-3 w-3" /></button>}
    </span>
  )
}

/** Barra de un ajuste que admite fotogramas clave. `context`: { project, id, clock, edit, endGroup, onSeek }. */
export function Prop({ context, prop, ...options }) {
  const [value, set] = useProp(context, prop)
  return <Slider value={value} onChange={set} onEnd={context.endGroup} {...options}><Key {...context} props={[prop]} /></Slider>
}
