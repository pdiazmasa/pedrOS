import { useCallback, useMemo, useState } from 'react'
import { Search, Star } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { fetchAll, unwrap, userId } from '../lib/db'
import { useData } from '../lib/useData'
import PageHeader from './PageHeader'
import { DANGER, ErrorNote, FIELD, LoadError, Page, PRIMARY, SAVE_ERROR, SECONDARY, Segmented, Sheet } from './ui'

const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

function Stars({ value, onChange }) {
  return (
    <div className="flex justify-center gap-1" role="group" aria-label="Valoración">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-label={`${n} de 5`} aria-pressed={n === value} onClick={() => onChange(n === value ? 0 : n)} className="p-1.5">
          <Star className={`h-8 w-8 ${n <= value ? 'fill-primary text-primary' : 'text-border'}`} strokeWidth={1.5} />
        </button>
      ))}
    </div>
  )
}

function Cover({ src, title }) {
  return src
    ? <img src={src} alt={title} loading="lazy" referrerPolicy="no-referrer" className="aspect-[2/3] w-full rounded-lg bg-surface-elevated object-cover" />
    : <span className="flex aspect-[2/3] w-full items-center justify-center break-words rounded-lg bg-surface-elevated p-3 text-center text-sm">{title}</span>
}

/**
 * Estantería: lo pendiente y lo ya visto o leído. La usan Películas y Libros.
 * table: tabla de Supabase · texts: textos de la pantalla · cover, subtitle y description: datos de cada elemento
 * adder: lo que sale al buscar algo que no tienes; recibe { title, onAdd(campos) }.
 */
export default function Shelf({ title, table, texts, cover, subtitle, description, adder }) {
  const load = useCallback(() => fetchAll(() => supabase.from(table).select('*').eq('is_deleted', false).order('created_at', { ascending: false }).order('id')), [table])
  const { data: items, setData, reload, failed } = useData(table, load)
  const [filter, setFilter] = useState('watchlist')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState('')
  const Adder = adder

  const search = query.trim()
  // Al buscar se mira en todo, esté pendiente o no.
  const list = useMemo(() => (items ?? []).filter((i) => (search
    ? plain(`${i.title} ${i.original_title ?? ''} ${i.author ?? ''}`).includes(plain(search))
    : i.status === filter)), [items, search, filter])
  const open = items?.find((i) => i.id === openId)

  async function attempt(action) {
    try {
      setError('')
      await action()
    } catch (e) {
      console.error(`${title}:`, e)
      setOpenId(null)
      setError(SAVE_ERROR)
      window.scrollTo(0, 0)
    }
  }

  const patch = (id, values) => attempt(async () => {
    await unwrap(supabase.from(table).update(values).eq('id', id))
    setData((all) => (values.is_deleted ? all.filter((i) => i.id !== id) : all.map((i) => (i.id === id ? { ...i, ...values } : i))))
  })

  const add = (fields) => attempt(async () => {
    const item = await unwrap(supabase.from(table).insert({ user_id: await userId(), status: 'watchlist', rating_stars: 0, is_deleted: false, ...fields }).select().single())
    setData((all) => [item, ...all])
    setQuery('')
    setFilter('watchlist')
  })

  return (
    <Page>
      <PageHeader title={title} back="/mas" />
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>

      <label className="relative mb-3 block">
        <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input type="search" aria-label="Buscar o añadir" placeholder="Buscar o añadir" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-11`} />
      </label>
      {!search && <div className="mb-6"><Segmented label="Mostrar" options={[{ id: 'watchlist', label: texts.todo }, { id: 'seen', label: texts.done }]} value={filter} onChange={setFilter} /></div>}

      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {list.map((item) => (
          <li key={item.id}>
            <button type="button" aria-label={item.title} onClick={() => setOpenId(item.id)} className="w-full">
              <Cover src={cover(item)} title={item.title} />
              {item.status === 'seen' && item.rating_stars > 0 && (
                <span className="mt-1.5 flex items-center justify-center gap-1 text-sm tabular-nums"><Star className="h-3.5 w-3.5 fill-primary text-primary" />{item.rating_stars}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {items && search && <div className={list.length ? 'mt-6' : ''}><Adder title={search} exists={items.some((i) => plain(i.title) === plain(search))} onAdd={add} /></div>}
      {items && !list.length && !search && <p className="py-16 text-center text-muted-foreground">{filter === 'seen' ? texts.emptyDone : 'Escribe un título para añadirlo.'}</p>}

      {open && (
        <Sheet title={open.title} onClose={() => setOpenId(null)}>
          <p className="-mt-3 mb-4 text-sm text-muted-foreground">{subtitle(open)}</p>
          {description?.(open) && <p className="mb-6">{description(open)}</p>}
          {/* Puntuar es decir que ya está visto o leído. */}
          <Stars value={open.rating_stars ?? 0} onChange={(n) => patch(open.id, { rating_stars: n, ...(n ? { status: 'seen' } : {}) })} />
          <div className="mt-6 space-y-2">
            {open.status === 'seen'
              ? <button type="button" onClick={() => patch(open.id, { status: 'watchlist' })} className={`w-full ${SECONDARY}`}>Volver a «{texts.todo}»</button>
              : <button type="button" onClick={() => patch(open.id, { status: 'seen' })} className={`w-full ${PRIMARY}`}>{texts.markDone}</button>}
            <button type="button" onClick={() => window.confirm(`¿Eliminar «${open.title}»?`) && patch(open.id, { is_deleted: true })} className={`w-full ${DANGER}`}>Eliminar</button>
          </div>
        </Sheet>
      )}
    </Page>
  )
}
