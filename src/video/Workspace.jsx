import { useRef, useState } from 'react'
import { GripVertical } from 'lucide-react'
import Guard from '../components/Guard'
import { clamp } from './model'
import { START } from './useWorkspace'

/** Reparte los módulos. `panels`: { [id]: { title, bar?, body } }. Se mueven arrastrando su asa y se estiran por los bordes. */
export default function Workspace({ panels, workspace: { layout, setLayout, shape } }) {
  const tall = shape === 'tall'
  const start = START[shape]
  const root = useRef(null)
  const [moving, setMoving] = useState(null) // { id, over }

  const over = (event) => document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest('[data-panel]')?.dataset.panel).find(Boolean) ?? null
  const grip = (id) => ({
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setMoving({ id, over: id }) },
    onPointerMove: (e) => { if (moving) setMoving({ id, over: over(e) }) },
    onPointerCancel: () => setMoving(null),
    onPointerUp: () => {
      const other = moving?.over
      setMoving(null)
      if (!other || other === id) return
      setLayout((now) => {
        const [a, b] = [now.slots.indexOf(id), now.slots.indexOf(other)]
        const slots = now.slots.with(a, other).with(b, id)
        // Entre los de arriba, cada uno conserva su ancho.
        const columns = a < 3 && b < 3 ? now.columns.with(a, now.columns[b]).with(b, now.columns[a]) : now.columns
        return { ...now, slots, columns }
      })
    },
  })

  /** Bordes para estirar: `column` es el de la derecha de ese hueco; null, el que separa arriba y abajo. */
  const edge = (column) => ({
    onDoubleClick: () => setLayout((now) => (column === null ? { ...now, bottom: start.bottom } : { ...now, columns: start.columns })),
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) },
    onPointerMove: (e) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const box = root.current.getBoundingClientRect()
      setLayout((now) => {
        if (column === null) return { ...now, bottom: clamp((box.bottom - e.clientY) / box.height, 0.2, 0.75) }
        const total = now.columns.reduce((a, b) => a + b)
        const before = now.columns.slice(0, column).reduce((a, b) => a + b, 0)
        const pair = now.columns[column] + now.columns[column + 1]
        const least = Math.min(pair / 2, (total * 220) / box.width)
        const size = clamp(((e.clientX - box.left) / box.width) * total - before, least, pair - least)
        return { ...now, columns: now.columns.with(column, size).with(column + 1, pair - size) }
      })
    },
  })

  const total = layout.columns.reduce((a, b) => a + b)
  const place = (id) => {
    const slot = layout.slots.indexOf(id)
    if (slot === 3) return { left: 0, ...(tall ? { width: `calc(${(1 - layout.columns[2] / total) * 100}% - 2px)` } : { right: 0 }), bottom: 0, height: `calc(${layout.bottom * 100}% - 2px)` }
    const from = layout.columns.slice(0, slot).reduce((a, b) => a + b, 0) / total
    return { left: `calc(${from * 100}% + ${slot ? 2 : 0}px)`, width: `calc(${(layout.columns[slot] / total) * 100}% - ${slot === 1 ? 4 : 2}px)`, top: 0, height: tall && slot === 2 ? '100%' : `calc(${(1 - layout.bottom) * 100}% - 2px)` }
  }

  return (
    <div ref={root} className="flex flex-col gap-2 lg:relative lg:block lg:min-h-0 lg:flex-1">
      {['media', 'viewer', 'settings', 'timeline'].map((id) => {
        const { title, bar, body, className = '' } = panels[id]
        return (
          <section key={id} data-panel={id} aria-label={title} style={{ '--place': 1, ...place(id) }} className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md bg-surface max-lg:!static max-lg:!h-auto max-lg:!w-auto lg:absolute ${className}`}>
            <div className={`flex min-h-8 shrink-0 items-center border-b border-border pr-1 ${id === 'viewer' || id === 'settings' ? 'max-lg:hidden' : ''}`}>
              <span {...grip(id)} title="Arrastra para mover este módulo" aria-label={`Mover ${title}`} className="flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground/60 hover:text-foreground max-lg:hidden"><GripVertical className="h-3.5 w-3.5" /></span>
              {bar ?? <span className="text-sm">{title}</span>}
            </div>
            <Guard>{body}</Guard>
            {moving && moving.over === id && moving.id !== id && <span className="pointer-events-none absolute inset-0 z-50 rounded-md bg-primary/20 ring-2 ring-inset ring-primary" />}
            {moving?.id === id && <span className="pointer-events-none absolute inset-0 z-50 bg-background/50" />}
          </section>
        )
      })}
      {[0, 1].map((column) => <span key={column} role="separator" aria-orientation="vertical" aria-label="Cambiar el ancho" {...edge(column)} className="absolute top-0 z-40 w-2 -translate-x-1/2 cursor-col-resize touch-none hover:bg-primary/40 max-lg:hidden" style={{ left: `${(layout.columns.slice(0, column + 1).reduce((a, b) => a + b) / total) * 100}%`, height: tall && column === 1 ? '100%' : `${(1 - layout.bottom) * 100}%` }} />)}
      <span role="separator" aria-orientation="horizontal" aria-label="Cambiar el alto" {...edge(null)} className="absolute left-0 z-40 h-2 translate-y-1/2 cursor-row-resize touch-none hover:bg-primary/40 max-lg:hidden" style={{ bottom: `${layout.bottom * 100}%`, right: tall ? `${(layout.columns[2] / total) * 100}%` : 0 }} />
    </div>
  )
}
