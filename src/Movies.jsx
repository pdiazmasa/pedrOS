import { useState } from 'react'
import { supabase } from './supabaseClient'
import Shelf from './components/Shelf'
import { PRIMARY, SECONDARY } from './components/ui'

const TEXTS = { todo: 'Por ver', done: 'Vistas', markDone: 'Ya la he visto', emptyDone: 'Todavía no has marcado ninguna como vista.' }

/** Póster, sinopsis y año. Si TMDb falla, se guarda solo el título. */
async function lookUp(title, mediaType) {
  const { data, error } = await supabase.functions.invoke('media-search', { body: { query: title, mediaType } })
  if (error) console.warn('TMDb:', error)
  return error ? null : data
}

function AddMovie({ title, exists, onAdd }) {
  const [adding, setAdding] = useState(false)
  if (exists) return null

  async function add(mediaType) {
    setAdding(true)
    const found = await lookUp(title, mediaType)
    await onAdd({
      title,
      media_type: mediaType,
      is_favorite: false,
      overview: found?.overview || null,
      poster_url: found?.poster_url || null,
      tmdb_id: found?.tmdb_id || null,
      external_source: found?.external_source || 'manual',
      original_title: found?.original_title || null,
      release_year: found?.release_year || null,
      search_title: title.toLowerCase(),
    })
    setAdding(false)
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" disabled={adding} onClick={() => add('movie')} className={PRIMARY}>{adding ? 'Añadiendo…' : 'Añadir película'}</button>
      <button type="button" disabled={adding} onClick={() => add('series')} className={SECONDARY}>Añadir serie</button>
    </div>
  )
}

export default function Movies() {
  return (
    <Shelf
      title="Películas"
      table="media_items"
      texts={TEXTS}
      cover={(i) => i.poster_url}
      subtitle={(i) => [i.media_type === 'series' ? 'Serie' : 'Película', i.release_year].filter(Boolean).join(' · ')}
      description={(i) => i.overview}
      adder={AddMovie}
    />
  )
}
