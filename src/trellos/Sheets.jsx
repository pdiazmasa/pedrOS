import { useState } from 'react'
import { DANGER, ErrorNote, FIELD, PRIMARY, SAVE_ERROR, Sheet } from '../components/ui'

/** Guarda y, si falla, avisa sin cerrar la ventana. */
function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      console.error('Trellos:', e)
      setError(SAVE_ERROR)
      setBusy(false)
    }
  }
  return { busy, error, run }
}

/** Nombre de un tablero o una columna. */
export function NameSheet({ title, name = '', onSave, onDelete, onClose }) {
  const { busy, error, run } = useSave()
  const [text, setText] = useState(name)
  return (
    <Sheet title={title} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onSave(text.trim())) }} className="space-y-3">
        <input autoFocus={!name} aria-label="Nombre" placeholder="Nombre" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
        <button type="submit" disabled={busy || !text.trim()} className={`w-full ${PRIMARY}`}>Guardar</button>
      </form>
      {onDelete && <button type="button" disabled={busy} onClick={() => run(onDelete)} className={`mt-2 w-full ${DANGER}`}>Borrar</button>}
    </Sheet>
  )
}

export function CardSheet({ card, columns, onSave, onDelete, onClose }) {
  const { busy, error, run } = useSave()
  const [title, setTitle] = useState(card.title)
  const [description, setDescription] = useState(card.description)
  const [column, setColumn] = useState(card.column_id)
  return (
    <Sheet title="Tarjeta" onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onSave({ title: title.trim(), description: description.trim(), column_id: column })) }} className="space-y-3">
        <input aria-label="Título" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
        <textarea aria-label="Notas" placeholder="Notas" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={`${FIELD} h-auto py-3`} />
        <div role="group" aria-label="Columna" className="flex flex-wrap gap-2">
          {columns.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === column}
              onClick={() => setColumn(c.id)}
              className={`min-h-10 rounded-full px-4 text-sm transition-colors ${c.id === column ? 'bg-primary text-primary-foreground' : 'bg-surface-elevated text-foreground-secondary'}`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <button type="submit" disabled={busy || !title.trim()} className={`w-full ${PRIMARY}`}>Guardar</button>
      </form>
      <button type="button" disabled={busy} onClick={() => run(onDelete)} className={`mt-2 w-full ${DANGER}`}>Borrar</button>
    </Sheet>
  )
}
