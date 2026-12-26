import { useState } from 'react'
import { Ellipsis, Plus } from 'lucide-react'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, PRIMARY, QUIET, SAVE_ERROR } from './components/ui'
import { create, createBoard, loadTrellos, nextPosition, trash, update } from './lib/trellos'
import { useData } from './lib/useData'
import { CardSheet, NameSheet } from './trellos/Sheets'

const KEY = 'pedros_board' // último tablero abierto
const remembered = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const ICON = 'rounded-full p-2 text-link transition-colors hover:bg-link/5'

function Column({ column, cards, onAdd, onOpen, onEdit }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  async function add(event) {
    event.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    if (await onAdd(text.trim())) setText('')
    setBusy(false)
  }

  return (
    <section aria-label={column.name} className="w-[78%] shrink-0 snap-center self-start rounded-lg bg-surface p-3 sm:w-64">
      <button type="button" onClick={onEdit} className="mb-2 flex min-h-10 w-full items-center gap-2 px-1 text-left">
        <span className="min-w-0 flex-1 truncate font-semibold">{column.name}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{cards.length || ''}</span>
      </button>
      <ul className="space-y-2">
        {cards.map((card) => (
          <li key={card.id}>
            <button type="button" onClick={() => onOpen(card)} className="min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-left">
              <span className="block break-words">{card.title}</span>
              {card.description && <span className="block truncate text-sm text-muted-foreground">{card.description}</span>}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add}>
        <input
          aria-label={`Añadir a ${column.name}`}
          placeholder="+ Añadir"
          enterKeyHint="done"
          maxLength={200}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="mt-2 h-11 w-full rounded-lg bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground focus:bg-background"
        />
      </form>
    </section>
  )
}

export default function Trellos() {
  const { data, setData, reload, failed } = useData('trellos', loadTrellos)
  const [boardId, setBoardId] = useState(remembered)
  const [sheet, setSheet] = useState(null) // { type, item? }
  const [error, setError] = useState('')

  const board = data?.boards.find((b) => b.id === boardId) ?? data?.boards[0]
  const columns = data?.columns.filter((c) => c.board_id === board?.id) ?? []
  const cardsOf = (id) => data.cards.filter((c) => c.column_id === id).sort((a, b) => a.position - b.position)
  const close = () => setSheet(null)
  const change = (kind, edit) => setData((d) => ({ ...d, [kind]: edit(d[kind]) }))
  const replace = (kind, saved) => change(kind, (list) => list.map((item) => (item.id === saved.id ? saved : item)))

  function pick(id) {
    setBoardId(id)
    try { localStorage.setItem(KEY, id) } catch { /* solo es una comodidad */ }
  }

  async function addCard(column, title) {
    setError('')
    try {
      const card = await create('cards', { board_id: board.id, column_id: column.id, title, position: nextPosition(cardsOf(column.id)) })
      change('cards', (list) => [...list, card])
      return true
    } catch (e) {
      console.error('Trellos:', e)
      setError(SAVE_ERROR)
      return false
    }
  }

  async function saveCard(card, values) {
    const moved = values.column_id !== card.column_id
    replace('cards', await update('cards', card.id, moved ? { ...values, position: nextPosition(cardsOf(values.column_id)) } : values))
    close()
  }

  async function newBoard(title) {
    const made = await createBoard(title, nextPosition(data.boards))
    setData((d) => ({ ...d, boards: [...d.boards, made.board], columns: [...d.columns, ...made.columns] }))
    pick(made.board.id)
    close()
  }

  async function newColumn(name) {
    const column = await create('columns', { board_id: board.id, name, position: nextPosition(columns) })
    change('columns', (list) => [...list, column])
    close()
  }

  async function rename(kind, id, values) {
    replace(kind, await update(kind, id, values))
    close()
  }

  async function remove(kind, id, question) {
    if (question && !window.confirm(question)) return close()
    await trash(kind, id)
    change(kind, (list) => list.filter((item) => item.id !== id))
    close()
  }

  return (
    <Page>
      <PageHeader title="Trellos 🐮" back="/mas">
        {data && <button type="button" aria-label="Nuevo tablero" onClick={() => setSheet({ type: 'new-board' })} className={ICON}><Plus className="h-7 w-7" strokeWidth={1.75} /></button>}
      </PageHeader>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>

      {data && !board && (
        <div className="py-16 text-center">
          <p aria-hidden="true" className="mb-6 text-6xl">🐮</p>
          <button type="button" onClick={() => setSheet({ type: 'new-board' })} className={PRIMARY}>Crear tablero</button>
        </div>
      )}

      {board && (
        <>
          <div className="mb-4 flex items-center gap-2">
            <div role="group" aria-label="Tableros" className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none]">
              {data.boards.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={b.id === board.id}
                  onClick={() => pick(b.id)}
                  className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors ${b.id === board.id ? 'bg-primary text-primary-foreground' : 'bg-surface-elevated text-foreground-secondary'}`}
                >
                  {b.title}
                </button>
              ))}
            </div>
            <button type="button" aria-label="Editar tablero" onClick={() => setSheet({ type: 'board', item: board })} className={ICON}><Ellipsis className="h-6 w-6" /></button>
          </div>

          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4">
            {columns.map((column) => (
              <Column
                key={column.id}
                column={column}
                cards={cardsOf(column.id)}
                onAdd={(title) => addCard(column, title)}
                onOpen={(card) => setSheet({ type: 'card', item: card })}
                onEdit={() => setSheet({ type: 'column', item: column })}
              />
            ))}
            <button type="button" onClick={() => setSheet({ type: 'new-column' })} className={`shrink-0 snap-center ${QUIET}`}>+ Columna</button>
          </div>
        </>
      )}

      {sheet?.type === 'new-board' && <NameSheet title="Nuevo tablero" onSave={newBoard} onClose={close} />}
      {sheet?.type === 'new-column' && <NameSheet title="Nueva columna" onSave={newColumn} onClose={close} />}
      {sheet?.type === 'board' && (
        <NameSheet
          title="Tablero"
          name={sheet.item.title}
          onSave={(title) => rename('boards', sheet.item.id, { title })}
          onDelete={() => remove('boards', sheet.item.id, `¿Borrar el tablero «${sheet.item.title}» con todas sus tarjetas?`)}
          onClose={close}
        />
      )}
      {sheet?.type === 'column' && (
        <NameSheet
          title="Columna"
          name={sheet.item.name}
          onSave={(name) => rename('columns', sheet.item.id, { name })}
          onDelete={() => remove('columns', sheet.item.id, cardsOf(sheet.item.id).length > 0 && `¿Borrar «${sheet.item.name}» con sus tarjetas?`)}
          onClose={close}
        />
      )}
      {sheet?.type === 'card' && (
        <CardSheet card={sheet.item} columns={columns} onSave={(values) => saveCard(sheet.item, values)} onDelete={() => remove('cards', sheet.item.id)} onClose={close} />
      )}
    </Page>
  )
}
