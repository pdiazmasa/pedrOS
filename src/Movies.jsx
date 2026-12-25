import { useMemo, useState } from 'react'
import { Search, Star } from 'lucide-react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { DANGER, ErrorNote, FIELD, LoadError, Page, PRIMARY, SAVE_ERROR, SECONDARY, Segmented, Sheet } from './components/ui'
import { fetchAll, unwrap, userId } from './lib/db'
import { useData } from './lib/useData'

const FILTERS = [
  { id: 'watchlist', label: 'Por ver' },
  { id: 'seen', label: 'Vistas' },
]
const load = () => fetchAll(() => supabase.from('media_items').select('*').eq('is_deleted', false).order('created_at', { ascending: false }).order('id'))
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

function Poster({ item }) {
  return item.poster_url
    ? <img src={item.poster_url} alt={item.title} loading="lazy" referrerPolicy="no-referrer" className="aspect-[2/3] w-full rounded-lg bg-surface-elevated object-cover" />
    : <span className="flex aspect-[2/3] w-full items-center justify-center rounded-lg bg-surface-elevated p-3 text-center text-sm">{item.title}</span>
}

/** Póster, sinopsis y año. Si TMDb falla, se guarda solo el título. */
async function lookUp(title, mediaType) {
  const { data, error } = await supabase.functions.invoke('media-search', { body: { query: title, mediaType } })
  if (error) console.warn('TMDb:', error)
  return error ? null : data
}

export default function Movies() {
  const { data: items, setData, reload, failed } = useData('movies', load)
  const [filter, setFilter] = useState('watchlist')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const title = query.trim()
  // Al buscar se mira en todas, estén vistas o no.
  const list = useMemo(() => (items ?? []).filter((i) => (title
    ? plain(`${i.title} ${i.original_title ?? ''}`).includes(plain(title))
    : i.status === filter)), [items, title, filter])
  const open = items?.find((i) => i.id === openId)

  async function attempt(action) {
    try {
      setError('')
      await action()
    } catch (e) {
      console.error('Películas:', e)
      setOpenId(null)
      setError(SAVE_ERROR)
    }
  }

  const patch = (id, values) => attempt(async () => {
    await unwrap(supabase.from('media_items').update(values).eq('id', id))
    setData((all) => (values.is_deleted ? all.filter((i) => i.id !== id) : all.map((i) => (i.id === id ? { ...i, ...values } : i))))
  })

  async function add(mediaType) {
    setAdding(true)
    await attempt(async () => {
      const found = await lookUp(title, mediaType)
      const item = await unwrap(supabase.from('media_items').insert({
        user_id: await userId(),
        title,
        media_type: mediaType,
        status: 'watchlist',
        is_favorite: false,
        rating_stars: 0,
        overview: found?.overview || null,
        poster_url: found?.poster_url || null,
        tmdb_id: found?.tmdb_id || null,
        external_source: found?.external_source || 'manual',
        original_title: found?.original_title || null,
        release_year: found?.release_year || null,
        search_title: title.toLowerCase(),
        is_deleted: false,
      }).select().single())
      setData((all) => [item, ...all])
      setQuery('')
      setFilter('watchlist')
    })
    setAdding(false)
  }

  const exists = items?.some((i) => plain(i.title) === plain(title))

  return (
    <Page>
      <PageHeader title="Películas" back="/mas" />
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>

      <label className="relative mb-3 block">
        <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input type="search" aria-label="Buscar o añadir" placeholder="Buscar o añadir" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-11`} />
      </label>
      {!title && <div className="mb-6"><Segmented label="Mostrar" options={FILTERS} value={filter} onChange={setFilter} /></div>}
      {items && title && !exists && (
        <div className="mb-6 grid grid-cols-2 gap-2">
          <button type="button" disabled={adding} onClick={() => add('movie')} className={PRIMARY}>{adding ? 'Añadiendo…' : 'Añadir película'}</button>
          <button type="button" disabled={adding} onClick={() => add('series')} className={SECONDARY}>Añadir serie</button>
        </div>
      )}

      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {list.map((item) => (
          <li key={item.id}>
            <button type="button" aria-label={item.title} onClick={() => setOpenId(item.id)} className="w-full">
              <Poster item={item} />
              {item.status === 'seen' && item.rating_stars > 0 && (
                <span className="mt-1.5 flex items-center justify-center gap-1 text-sm tabular-nums"><Star className="h-3.5 w-3.5 fill-primary text-primary" />{item.rating_stars}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {items && !list.length && !title && <p className="py-16 text-center text-muted-foreground">{filter === 'seen' ? 'Todavía no has marcado ninguna como vista.' : 'Escribe un título para añadirlo.'}</p>}

      {open && (
        <Sheet title={open.title} onClose={() => setOpenId(null)}>
          <p className="-mt-3 mb-4 text-sm text-muted-foreground">{[open.media_type === 'series' ? 'Serie' : 'Película', open.release_year].filter(Boolean).join(' · ')}</p>
          {open.overview && <p className="mb-6">{open.overview}</p>}
          {/* Puntuarla es decir que ya la has visto. */}
          <Stars value={open.rating_stars ?? 0} onChange={(n) => patch(open.id, { rating_stars: n, ...(n ? { status: 'seen' } : {}) })} />
          <div className="mt-6 space-y-2">
            {open.status === 'seen'
              ? <button type="button" onClick={() => patch(open.id, { status: 'watchlist' })} className={`w-full ${SECONDARY}`}>Volver a «Por ver»</button>
              : <button type="button" onClick={() => patch(open.id, { status: 'seen' })} className={`w-full ${PRIMARY}`}>Ya la he visto</button>}
            <button type="button" onClick={() => window.confirm(`¿Eliminar «${open.title}»?`) && patch(open.id, { is_deleted: true })} className={`w-full ${DANGER}`}>Eliminar</button>
          </div>
        </Sheet>
      )}
    </Page>
  )
}
