import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { CARD } from '../components/ui'
import { GROUPS, TOTAL } from '../lib/bible'

const percent = (part, total) => {
  const value = (part / total) * 100
  // Que lo empezado no salga como 0 % ni lo inacabado como 100 %.
  if (value > 0 && value < 1) return '<1 %'
  return `${part === total ? 100 : Math.min(99, Math.round(value))} %`
}

function Bar({ value, total }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-border">
      <span className="block h-full bg-primary" style={{ width: `${(value / total) * 100}%` }} />
    </span>
  )
}

export default function BibleProgress({ done, onOpen }) {
  const [openGroup, setOpenGroup] = useState(null)
  const [openBook, setOpenBook] = useState(null)
  const count = (readings) => readings.filter((r) => done.has(r.id)).length

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <div className="mb-4 flex items-baseline justify-between">
          <p className="text-4xl font-semibold tabular-nums">{percent(done.size, TOTAL)}</p>
          <p className="text-sm tabular-nums text-muted-foreground">{done.size} de {TOTAL}</p>
        </div>
        {/* Toda la Biblia: cada tramo es un grupo de libros, con su ancho proporcional. */}
        <div className="flex gap-1" role="img" aria-label={`${done.size} de ${TOTAL} lecturas`}>
          {GROUPS.map((group) => (
            <span key={group.name} className="h-3 overflow-hidden rounded-sm bg-border" style={{ flexGrow: group.readings.length, flexBasis: 0 }}>
              <span className="block h-full bg-primary" style={{ width: `${(count(group.readings) / group.readings.length) * 100}%` }} />
            </span>
          ))}
        </div>
      </section>

      <ul className="divide-y divide-border rounded-lg bg-surface">
        {GROUPS.map((group) => {
          const isOpen = openGroup === group.name
          const read = count(group.readings)
          return (
            <li key={group.name}>
              <button type="button" aria-expanded={isOpen} onClick={() => { setOpenGroup(isOpen ? null : group.name); setOpenBook(null) }} className="w-full px-4 py-4 text-left">
                <span className="mb-2 flex items-center gap-2">
                  <span className="flex-1 font-semibold">{group.name}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{percent(read, group.readings.length)}</span>
                  <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </span>
                <Bar value={read} total={group.readings.length} />
              </button>

              {isOpen && (
                <ul className="border-t border-border bg-background">
                  {group.books.map((book) => {
                    const bookOpen = openBook === book.id
                    const bookRead = count(book.readings)
                    return (
                      <li key={book.id} className="border-b border-border last:border-b-0">
                        <button type="button" aria-expanded={bookOpen} onClick={() => setOpenBook(bookOpen ? null : book.id)} className="w-full px-4 py-3 text-left">
                          <span className="mb-2 flex justify-between text-sm">
                            <span>{book.name}</span>
                            <span className="tabular-nums text-muted-foreground">{percent(bookRead, book.readings.length)}</span>
                          </span>
                          <Bar value={bookRead} total={book.readings.length} />
                        </button>
                        {bookOpen && (
                          <ul className="pb-2">
                            {book.readings.map((reading) => (
                              <li key={reading.id}>
                                <button type="button" onClick={() => onOpen(reading.id)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-surface">
                                  <Check className={`h-4 w-4 shrink-0 ${done.has(reading.id) ? 'text-primary' : 'opacity-0'}`} aria-label={done.has(reading.id) ? 'Leída' : undefined} />
                                  <span className="min-w-0 flex-1"><span className="block">{reading.place}</span>{reading.title && <span className="block truncate text-muted-foreground">{reading.title}</span>}</span>
                                  <span className="shrink-0 tabular-nums text-muted-foreground">{reading.minutes} min</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-center text-xs text-muted-foreground">Texto: Santa Biblia libre para el mundo (dominio público)</p>
    </div>
  )
}
