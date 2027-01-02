/** Piezas compartidas por todas las pantallas. */
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export const FIELD =
  'h-12 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base tabular-nums text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary'
export const CARD = 'rounded-lg bg-surface p-4 sm:p-6'
export const PRIMARY =
  'h-11 rounded-full bg-primary px-5 text-base text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40'
export const SECONDARY =
  'h-11 rounded-full border border-link px-5 text-base text-link transition-colors hover:bg-link/5 disabled:opacity-40'
export const QUIET = 'h-11 rounded-full px-4 text-base text-link transition-colors hover:bg-link/5 disabled:opacity-40'
export const DANGER = 'h-11 rounded-full px-4 text-base text-red-500 transition-colors hover:bg-red-500/5'

export const SAVE_ERROR = 'No se ha podido guardar. Revisa la conexión y vuelve a intentarlo.'

export function Page({ children }) {
  return (
    <main className="min-h-screen bg-background px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] font-sans text-foreground sm:pb-16">
      <div className="mx-auto max-w-2xl">{children}</div>
    </main>
  )
}

export function Segmented({ options, value, onChange, label }) {
  const index = options.findIndex((o) => o.id === value)
  return (
    <div role="group" aria-label={label} className="relative flex gap-1 rounded-full bg-surface-elevated p-1">
      {index >= 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 rounded-full bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `calc((100% - ${(options.length + 1) * 0.25}rem) / ${options.length})`, transform: `translateX(calc(${index} * (100% + 0.25rem)))` }}
        />
      )}
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
          className={`relative min-h-10 min-w-0 flex-1 rounded-full px-2 text-sm font-medium leading-tight transition-colors duration-300 ${
            option.id === value ? 'text-primary-foreground' : 'text-foreground-secondary hover:text-foreground'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function ErrorNote({ children }) {
  if (!children) return null
  return <p role="alert" className="mb-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{children}</p>
}

/** Mensaje que sale un momento sobre la barra de abajo. Con otra `key`, vuelve a empezar. */
export function Toast({ children, onDone }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 3500)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] animate-appear items-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background">
      <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" />{children}
    </p>
  )
}

/** Aviso cuando una pantalla no carga. */
export function LoadError({ failed, onRetry }) {
  if (!failed) return null
  return (
    <p role="alert" className="mb-4 flex items-center justify-between gap-4 rounded-lg bg-red-500/10 py-1 pl-4 pr-1 text-sm text-red-400">
      Sin conexión con tus datos.
      <button type="button" onClick={onRetry} className={QUIET}>Reintentar</button>
    </p>
  )
}

/** Bloque plegado: su contenido no se carga hasta abrirlo. */
export function Fold({ title, detail, children }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)} className="group rounded-lg bg-surface">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden sm:px-6">
        <span className="flex-1 font-semibold">{title}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{detail}</span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      {open && <div className="px-4 pb-4 sm:px-6">{children}</div>}
    </details>
  )
}

/** Ventana: sube desde abajo en el móvil y sale centrada en el ordenador. */
export function Sheet({ title, wide = false, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className={`m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-lg bg-background font-sans text-foreground backdrop:bg-black/40 sm:m-auto sm:rounded-lg ${wide ? 'sm:max-w-5xl' : 'sm:max-w-lg'}`}
    >
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        <header className="mb-4 flex items-start justify-between gap-4">
          <h2 className="pt-1 text-xl font-semibold">{title}</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="-mr-1 rounded-full p-2 text-muted-foreground hover:bg-surface hover:text-foreground"><X className="h-5 w-5" /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
