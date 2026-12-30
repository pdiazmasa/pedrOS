import { useEffect, useRef, useState } from 'react'
export { ErrorNote } from '../components/ui'

/** Botones y campos del editor: más pequeños que los de pedrOS, para que quepa todo. */
const BUTTON = 'h-10 rounded-full px-4 text-[13px] transition-colors disabled:opacity-35 lg:h-8'
export const PRIMARY = `${BUTTON} bg-primary font-semibold text-primary-foreground hover:bg-primary/85`
export const SECONDARY = `${BUTTON} bg-foreground/[.09] text-foreground hover:bg-foreground/[.15]`
export const QUIET = `${BUTTON} text-muted-foreground hover:bg-surface-elevated hover:text-foreground`
export const DANGER = `${BUTTON} text-red-400 hover:bg-red-500/10`
export const FIELD = 'h-10 w-full min-w-0 rounded-lg border border-transparent bg-foreground/[.07] px-2.5 text-[13px] text-foreground outline-none transition-colors hover:bg-foreground/[.1] focus:border-link lg:h-8'

export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-full bg-foreground/[.07] p-0.5">
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={option.id === value} onClick={() => onChange(option.id)} className={`min-h-9 min-w-0 flex-1 rounded-full px-1.5 text-xs transition-colors lg:min-h-7 ${option.id === value ? 'bg-foreground/[.16] font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Botón de solo icono. `label` se ve al pasar el ratón. */
export function Icon({ icon, label, active, className = '', ...props }) {
  const Shape = icon
  return (
    <button type="button" aria-label={label} title={props.title ?? label} {...(active !== undefined && { 'aria-pressed': active })} {...props} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-foreground/[.1] disabled:opacity-30 lg:h-7 lg:w-7 ${active ? 'text-link' : 'text-foreground-secondary'} ${className}`}>
      <Shape className="h-[18px] w-[18px] lg:h-4 lg:w-4" strokeWidth={1.75} />
    </button>
  )
}

/** Botón que abre una lista de acciones. `items`: [{ label, icon?, hint?, disabled?, onClick } | null para una línea]. */
export function Menu({ label, icon, items, children, up = false, left = false, fixed = false, className = '' }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const [at, setAt] = useState(null) // con `fixed`, sitio en la ventana: dentro de una barra que se desplaza, el menú se cortaría
  const flip = () => { if (fixed) { const box = root.current.getBoundingClientRect(); setAt({ left: box.left, top: box.bottom + 4 }) } setOpen(!open) }
  useEffect(() => {
    if (!open) return undefined
    const away = (event) => { if (event.type === 'keydown' ? event.key === 'Escape' : !root.current.contains(event.target)) { event.stopPropagation(); setOpen(false) } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', away, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', away, true) }
  }, [open])
  return (
    <span ref={root} className="relative">
      {children ? <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={flip} className={className}>{children}</button> : <Icon icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} onClick={flip} className={className} />}
      {open && <MenuList items={items} onDone={() => setOpen(false)} style={at ?? undefined} className={at ? '!fixed' : `${left ? 'left-0' : 'right-0'} ${up ? 'bottom-full mb-1' : 'top-full mt-1'}`} />}
    </span>
  )
}
export function MenuList({ items, onDone, className = '', style }) {
  return (
    <span role="menu" style={style} className={`absolute z-[60] block min-w-52 rounded-lg border border-foreground/[.12] bg-surface-elevated/95 p-1 text-sm backdrop-blur-xl ${className}`}>
      {items.map((item, i) => {
        if (!item) return <span key={i} className="my-1 block h-px bg-border" />
        const Shape = item.icon
        return <button key={item.label} type="button" role="menuitem" disabled={item.disabled} onClick={() => { onDone(); item.onClick() }} className="flex h-8 w-full items-center gap-2.5 whitespace-nowrap rounded-[5px] px-2.5 text-left text-[13px] hover:bg-primary hover:text-primary-foreground disabled:pointer-events-none disabled:opacity-40">{Shape ? <Shape className="h-4 w-4 shrink-0 opacity-80" strokeWidth={1.75} /> : <span className="w-4" />}<span className="flex-1">{item.label}</span>{item.hint && <span className="pl-4 text-[11px] opacity-60">{item.hint}</span>}</button>
      })}
    </span>
  )
}
