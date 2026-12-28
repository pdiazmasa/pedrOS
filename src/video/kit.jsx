export { ErrorNote } from '../components/ui'

/** Botones y campos del editor: más pequeños que los de pedrOS, para que quepa todo. */
const BUTTON = 'h-10 rounded-md px-3 text-sm transition-colors disabled:opacity-35 lg:h-8'
export const PRIMARY = `${BUTTON} bg-primary font-semibold text-primary-foreground hover:bg-primary/85`
export const SECONDARY = `${BUTTON} bg-surface-elevated text-foreground hover:bg-border`
export const QUIET = `${BUTTON} text-muted-foreground hover:bg-surface-elevated hover:text-foreground`
export const DANGER = `${BUTTON} text-red-400 hover:bg-red-500/10`
export const FIELD = 'h-10 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus:border-primary lg:h-8'

export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-md bg-background p-0.5">
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={option.id === value} onClick={() => onChange(option.id)} className={`min-h-9 min-w-0 flex-1 rounded px-1.5 text-xs lg:min-h-7 ${option.id === value ? 'bg-surface-elevated font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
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
    <button type="button" aria-label={label} title={props.title ?? label} {...(active !== undefined && { 'aria-pressed': active })} {...props} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-surface-elevated disabled:opacity-30 lg:h-7 lg:w-7 ${active ? 'text-link' : 'text-foreground-secondary'} ${className}`}>
      <Shape className="h-[18px] w-[18px] lg:h-4 lg:w-4" strokeWidth={1.75} />
    </button>
  )
}
