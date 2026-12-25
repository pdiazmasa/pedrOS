import { useEffect, useState } from 'react'
import Shelf from './components/Shelf'
import { SECONDARY } from './components/ui'

const TEXTS = { todo: 'Por leer', done: 'Leídos', markDone: 'Ya lo he leído', emptyDone: 'Todavía no has marcado ninguno como leído.' }
const FIELDS = 'key,title,author_name,first_publish_year,cover_i,editions,editions.title,editions.cover_i'
const coverUrl = (id, size) => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`

/** Open Library: gratuita y sin clave. Prefiere la edición en español. */
async function searchBooks(query, signal) {
  const response = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&lang=es&limit=8&fields=${FIELDS}`, { signal })
  if (!response.ok) throw new Error(`Open Library (${response.status})`)
  const { docs } = await response.json()
  return docs.map((doc) => {
    const edition = doc.editions?.docs?.[0]
    return { id: doc.key, title: (edition?.title ?? doc.title).replace(/\.$/, ''), author: doc.author_name?.[0] ?? null, year: doc.first_publish_year ?? null, cover: edition?.cover_i ?? doc.cover_i ?? null }
  })
}

function AddBook({ title, exists, onAdd }) {
  const [found, setFound] = useState({ query: null, books: [] })
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    if (title.length < 3) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchBooks(title, controller.signal)
        .then((books) => setFound({ query: title, books }))
        .catch((e) => {
          if (e.name === 'AbortError') return
          console.error('Libros:', e)
          setFound({ query: title, books: [] })
        })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [title])

  async function add(book) {
    setAdding(true)
    await onAdd({ title: book.title, author: book.author, release_year: book.year, cover_url: book.cover ? coverUrl(book.cover, 'L') : null, external_id: book.id })
    setAdding(false)
  }

  const searching = title.length >= 3 && found.query !== title
  return (
    <>
      {found.books.length > 0 && (
        <ul className={`divide-y divide-border rounded-lg bg-surface transition-opacity ${searching ? 'opacity-50' : ''}`}>
          {found.books.map((book) => (
            <li key={book.id}>
              <button type="button" disabled={adding} onClick={() => add(book)} className="flex w-full items-center gap-4 px-4 py-2 text-left disabled:opacity-50">
                {book.cover ? <img src={coverUrl(book.cover, 'S')} alt="" className="h-14 w-10 shrink-0 rounded-sm object-cover" /> : <span className="h-14 w-10 shrink-0 rounded-sm bg-surface-elevated" />}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2">{book.title}</span>
                  <span className="block truncate text-sm text-muted-foreground">{[book.author, book.year].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searching && !found.books.length && <p className="py-6 text-center text-sm text-muted-foreground">Buscando…</p>}
      {!searching && !exists && <button type="button" disabled={adding} onClick={() => add({ title })} className={`mt-3 w-full ${SECONDARY} h-auto min-h-11 py-2`}>Añadir «{title}»</button>}
    </>
  )
}

export default function Books() {
  return (
    <Shelf
      title="Libros"
      table="books"
      texts={TEXTS}
      cover={(i) => i.cover_url}
      subtitle={(i) => [i.author, i.release_year].filter(Boolean).join(' · ')}
      adder={AddBook}
    />
  )
}
