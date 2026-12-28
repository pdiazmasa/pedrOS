/** Filas de los ajustes. */
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Diamond } from 'lucide-react'
import { keyAt, keyTime, keyTimes } from './keys'
import { clamp, placeOf, toggleKey } from './model'
import { useProp } from './useProp'
import { useTime } from './useTime'

const text = (v, digits) => String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', ',')

/** Número que se escribe o se arrastra a los lados. */
export function Num({ label, value, min = -Infinity, max = Infinity, step = 1, digits = 0, suffix = '', onChange, onEnd }) {
  const [draft, setDraft] = useState(null)
  const save = () => {
    const next = Number(String(draft).replace(',', '.').replace(/[^\d.-]/g, ''))
    if (draft !== null && draft !== '' && Number.isFinite(next)) onChange(clamp(next, min, max))
    setDraft(null)
    onEnd?.()
  }
  return (
    <span className="flex h-7 min-w-0 items-center rounded bg-background pr-1.5 text-xs focus-within:ring-1 focus-within:ring-primary">
      <input
        aria-label={label}
        inputMode="decimal"
        value={draft ?? text(value, digits)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onChange(clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), min, max)) }
        }}
        className="w-11 min-w-0 flex-1 bg-transparent pl-1.5 text-right tabular-nums outline-none"
      />
      {suffix && <span className="pl-0.5 text-muted-foreground">{suffix}</span>}
    </span>
  )
}

const LABEL = 'w-[4.6rem] shrink-0 text-xs text-muted-foreground'

/** Barra y número. `scale`: por cuánto se multiplica el valor para enseñarlo (100 para los porcentajes). */
export function Slider({ label, value, min = 0, max = 1, step = 0.01, scale = 100, digits = 0, suffix = '%', onChange, onEnd, children }) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      <span className={LABEL}>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={clamp(value, min, max)} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} className="h-6 min-w-0 flex-1 accent-primary" />
      <span className="w-16 shrink-0"><Num label={`${label}, valor`} value={value * scale} min={min * scale} max={max * scale} step={step * scale} digits={digits} suffix={suffix} onChange={(v) => onChange(v / scale)} onEnd={onEnd} /></span>
      {children}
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

export function Group({ title, children }) {
  return <section className="border-t border-border pt-2.5 first-of-type:border-0 first-of-type:pt-0"><h3 className="mb-1.5 text-xs font-semibold">{title}</h3>{children}</section>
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
