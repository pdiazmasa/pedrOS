/** Filas de los ajustes. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Diamond, RotateCcw } from 'lucide-react'
import { closed, onScreen } from './groups'
import { keyAt, keyTime, keyTimes } from './keys'
import { clamp, placeOf, toggleKey } from './model'
import { useProp } from './useProp'
import { useTime } from './useTime'

const text = (v, digits) => String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', ',')

/** Número: se arrastra a los lados para cambiarlo, o se pulsa para escribirlo. `onSlide(x)`: dentro de una barra, arrastrarlo es arrastrar la barra. */
export function Num({ label, value, min = -Infinity, max = Infinity, step = 1, digits = 0, suffix = '', onChange, onEnd, onSlide }) {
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
    if (onSlide) { onSlide(event.clientX); return }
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
    <span onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title="Arrastra a los lados o pulsa para escribir" className="flex h-6 min-w-0 cursor-ew-resize touch-none items-center rounded-md px-1.5 text-[13px] tabular-nums transition-colors hover:bg-foreground/[.1] focus-within:cursor-text focus-within:bg-background focus-within:ring-1 focus-within:ring-link">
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
      {suffix && <span className="pointer-events-none text-muted-foreground">{suffix.length > 0 && suffix !== '°' ? `\u202f${suffix}` : suffix}</span>}
    </span>
  )
}

/**
 * Una fila que es toda ella la barra: se arrastra por cualquier sitio. En azul, lo que has cambiado. `scale`: por cuánto se multiplica el valor para enseñarlo (100 para los porcentajes).
 * `rest`: valor sin tocar; el relleno sale de ahí y el doble clic vuelve a él. `log`: para lo que va por veces (escala, velocidad).
 */
export function Slider({ label, value, min = 0, max = 1, step = 0.01, scale = 100, digits = 0, suffix = '%', rest = min < 0 ? 0 : undefined, log = false, onChange, onEnd, children }) {
  const bar = useRef(null)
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
    <div className="group/slider flex items-center gap-1 py-[3px]">
      <div ref={bar} className="relative h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-foreground/[.07] transition-colors hover:bg-foreground/[.1] has-[.level:focus-visible]:ring-2 has-[.level:focus-visible]:ring-link">
        <span aria-hidden="true" className={`absolute inset-y-0 ${changed ? 'bg-link/35' : 'bg-foreground/[.1]'}`} style={{ left: `${Math.min(at, zero) * 100}%`, width: `${Math.abs(at - zero) * 100}%` }} />
        {zero > 0.01 && zero < 0.99 && <span aria-hidden="true" className="absolute bottom-0 h-1.5 w-px bg-foreground/40 opacity-0 transition-opacity group-hover/slider:opacity-100" style={{ left: `${zero * 100}%` }} />}
        <span aria-hidden="true" className={`absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0 transition-opacity group-hover/slider:opacity-100 ${changed ? 'bg-link' : 'bg-foreground/70'}`} style={{ left: `clamp(4px, ${at * 100}%, 100% - 4px)` }} />
        <input
          type="range" aria-label={label} min="0" max="1" step="0.001" value={at} aria-valuetext={`${text(value * scale, digits)}${suffix}`}
          onChange={(e) => slide(Number(e.target.value))} onPointerUp={onEnd} onDoubleClick={reset}
          onKeyDown={(e) => { const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); onChange(clamp(value + way * step * (e.shiftKey ? 10 : 1), min, max)) } }}
          onKeyUp={onEnd}
          className="level"
        />
        <span className={`pointer-events-none absolute inset-y-0 left-3 flex max-w-[60%] items-center text-[13px] ${changed ? 'text-foreground' : 'text-foreground-secondary'}`}><span className="truncate">{label}</span></span>
        <span className="absolute inset-y-0 right-1 flex items-center">
          {changed && <button type="button" aria-label={`Quitar el cambio: ${label}`} title="Volver al valor inicial" onClick={reset} className="p-1 text-foreground-secondary opacity-0 hover:text-foreground focus:opacity-100 group-hover/slider:opacity-100"><RotateCcw className="h-3 w-3" /></button>}
          <Num label={`${label}, valor`} value={value * scale} min={min * scale} max={max * scale} step={step * scale} digits={digits} suffix={suffix} onChange={(v) => onChange(v / scale)} onEnd={onEnd} onSlide={(x) => { const box = bar.current.getBoundingClientRect(); slide(clamp((x - box.left) / box.width, 0, 1)) }} />
        </span>
      </div>
      {children}
    </div>
  )
}

export function Toggle({ label, checked, disabled, onChange, children }) {
  return (
    <label className={`flex min-h-9 items-center justify-between gap-3 text-[13px] text-foreground-secondary ${disabled ? 'opacity-50' : ''}`}>
      <span>{label}{children}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="relative h-[18px] w-8 shrink-0 cursor-pointer appearance-none rounded-full bg-border transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-3.5 before:w-3.5 before:rounded-full before:bg-[#fff] before:transition-transform checked:bg-primary checked:before:translate-x-[14px]" />
    </label>
  )
}

/** Sección que se abre y se cierra. */
export function Group({ title, children }) {
  const [open, setOpen] = useState(!closed.has(title))
  useEffect(() => {
    const show = (titles) => { if (titles.includes(title)) setOpen(true) }
    onScreen.add(show)
    return () => { onScreen.delete(show) }
  }, [title])
  const flip = () => { if (open) closed.add(title); else closed.delete(title); setOpen(!open) }
  return (
    <section className="border-t border-border/70 pt-2 first-of-type:border-0 first-of-type:pt-0">
      <h3><button type="button" aria-expanded={open} onClick={flip} className="group/title flex h-8 w-full items-center justify-between text-left text-[13px] font-semibold">{title}<ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform group-hover/title:text-foreground ${open ? '' : '-rotate-90'}`} /></button></h3>
      {open && <div className="pt-1">{children}</div>}
    </section>
  )
}

export function Color({ label, value, onChange, onEnd }) {
  return <input type="color" aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onEnd} className="swatch" />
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
    <span data-prop={props.join(' ')} className={`flex shrink-0 items-center justify-end ${has ? 'w-9' : 'w-6'}`}>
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

/** Dónde está un texto o un dibujo, con sus fotogramas clave. */
export const Spot = ({ context }) => <><Prop context={context} prop="x" label="Horizontal" min={-0.2} max={1.2} step={0.002} digits={1} rest={0.5} /><Prop context={context} prop="y" label="Vertical" min={-0.2} max={1.2} step={0.002} digits={1} rest={0.5} /></>

/** Casilla con una letra delante, para X e Y. */
export const Cell = ({ name, children }) => <span className="flex h-8 min-w-0 flex-1 items-center justify-between rounded-lg bg-foreground/[.07] pl-3 pr-1 text-[13px] text-foreground-secondary transition-colors hover:bg-foreground/[.1]">{name}{children}</span>
/** Fila con el nombre a la izquierda y un campo a la derecha. */
export const Row = ({ label, children }) => <div className="flex items-center gap-2 py-[3px]"><span className="w-20 shrink-0 pl-3 text-[13px] text-foreground-secondary">{label}</span><span className="min-w-0 flex-1">{children}</span></div>

/**
 * Acciones de un toque, con su icono. `items`: [{ icon, label, short?, on?, run }]. `run` puede tardar y devolver un aviso:
 * mientras, lo dice (`busy`); si falla, explica por qué.
 */
export function Actions({ items }) {
  const [state, setState] = useState(null) // { label, text, working }
  async function start({ label, busy, run }) {
    if (!busy) { setState(null); run(); return }
    setState({ label, text: busy, working: true })
    try {
      const said = await run()
      setState(said ? { label, text: said } : null)
    } catch (e) {
      console.error(`${label}:`, e)
      setState({ label, text: e.message })
    }
  }
  return (
    <>
      <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1.5">
        {items.filter(Boolean).map((item) => {
          const Shape = item.icon
          const working = state?.working && state.label === item.label
          return (
            <button key={item.label} type="button" aria-label={item.label} title={item.label} aria-pressed={item.on} disabled={state?.working} onClick={() => start(item)} className={`flex h-14 min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-1 text-[11px] leading-none transition-colors ${item.on ? 'bg-link/20 text-link' : 'text-foreground-secondary hover:bg-foreground/[.08] hover:text-foreground'} ${working ? 'animate-pulse text-link' : 'disabled:opacity-40'}`}>
              <Shape className="h-[18px] w-[18px]" strokeWidth={1.5} /><span className="max-w-full truncate">{item.short ?? item.label}</span>
            </button>
          )
        })}
      </div>
      {state && <p role="status" className="pt-1 text-center text-xs text-muted-foreground">{state.text}</p>}
    </>
  )
}
