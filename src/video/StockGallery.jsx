import { useEffect, useState } from 'react'
import { ExternalLink, Plus } from 'lucide-react'
import { clamp } from './model'
import { draggable } from './carry'
import { PRIMARY, QUIET, SECONDARY, Segmented } from './kit'
import { HOME, KEYS, searchStock } from './stock'

const ROW = 112 // alto de cada fila
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const open = (url) => window.open(url, '_blank', 'noopener')

/** Una toma del banco: se mueve al pasar por encima, y se arrastra al montaje. */
function Take({ item, busy, onAdd }) {
  const [over, setOver] = useState(false)
  const [done, setDone] = useState(null) // parte bajada, mientras se baja
  const ratio = clamp(item.width / item.height, 0.5, 2.2)
  const light = item.kind === 'video' && [...item.files].sort((a, b) => a.width * a.height - b.width * b.height)[0]
  const add = async () => { setDone(0); try { await onAdd(item.id, setDone) } finally { setDone(null) } }
  return (
    <li {...draggable('stock', item.id)} title={`${item.title}\n${item.author} · ${item.source}`} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)} onDoubleClick={() => !busy && done === null && add()} style={{ flex: `${ratio} 1 ${ratio * ROW}px`, height: ROW, maxWidth: ratio * ROW * 1.6 }} className="group relative cursor-grab overflow-hidden rounded-md bg-foreground/[.06]">
      <img src={item.thumb} alt={item.title} loading="lazy" draggable="false" className="h-full w-full object-cover" />
      {over && light && <video src={light.url} autoPlay muted loop playsInline draggable="false" className="absolute inset-0 h-full w-full object-cover" />}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 flex gap-1 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-5 text-[10px] font-medium tabular-nums text-[#fff]">
        <span className="min-w-0 truncate opacity-0 group-hover:opacity-100">{item.author}</span>
        <span className="ml-auto">{item.duration ? clock(item.duration) : ''}</span>
      </span>
      {done === null
        ? <button type="button" aria-label={`Añadir ${item.title || 'esta toma'}`} disabled={busy} onClick={add} className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 max-lg:opacity-100"><Plus className="h-3.5 w-3.5" strokeWidth={2.5} /></button>
        : <span role="progressbar" aria-label="Bajando" aria-valuenow={Math.round(done * 100)} className="absolute inset-0 flex items-center justify-center bg-black/55 text-sm font-semibold tabular-nums text-[#fff]">{Math.round(done * 100)} %</span>}
    </li>
  )
}

/** Cómo conectar el banco: la clave la pega él en Supabase, donde no la ve nadie más. */
const Connect = ({ onRetry }) => (
  <div className="mx-auto max-w-sm space-y-3 py-4 text-[13px]">
    <p className="text-base font-semibold">Conectar Pexels</p>
    <ol className="list-decimal space-y-3 pl-5">
      <li>Crea una cuenta gratis y copia tu clave.<button type="button" onClick={() => open(HOME)} className={`mt-1.5 flex items-center gap-1.5 ${SECONDARY}`}>Abrir Pexels<ExternalLink className="h-3.5 w-3.5" /></button></li>
      <li>En Supabase, añade un secreto con el nombre <code className="select-all rounded bg-foreground/[.1] px-1 py-0.5">PEXELS_API_KEY</code> y la clave como valor.<button type="button" onClick={() => open(KEYS)} className={`mt-1.5 flex items-center gap-1.5 ${SECONDARY}`}>Abrir Supabase<ExternalLink className="h-3.5 w-3.5" /></button></li>
    </ol>
    <button type="button" onClick={onRetry} className={`w-full ${PRIMARY}`}>Ya está</button>
  </div>
)

/** Vídeos y fotos de stock. `query`: lo escrito en el buscador de Medios. */
export default function StockGallery({ query, tall, busy, onAdd }) {
  const [kind, setKind] = useState('video')
  const [shape, setShape] = useState(tall ? 'portrait' : 'landscape')
  const [state, setState] = useState({ items: [], page: 0 }) // y `busy`, `error`, `code`, `more`
  const [turn, setTurn] = useState(0)
  const asked = query.trim() || (tall ? 'ciudad' : 'naturaleza')
  useEffect(() => {
    let alive = true
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, busy: true }))
      try {
        const items = await searchStock({ query: asked, kind, shape })
        if (alive) setState({ items, page: 1, more: items.length > 11 })
      } catch (e) { if (alive) setState({ items: [], page: 0, error: e.message, code: e.code }) }
    }, query.trim() ? 600 : 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [asked, kind, shape, turn]) // eslint-disable-line react-hooks/exhaustive-deps
  async function more() {
    setState((s) => ({ ...s, busy: true }))
    try {
      const items = await searchStock({ query: asked, kind, shape, page: state.page + 1 })
      setState((s) => ({ items: [...s.items, ...items.filter((i) => !s.items.some((o) => o.id === i.id))], page: s.page + 1, more: items.length > 11 }))
    } catch (e) { setState((s) => ({ ...s, busy: false, error: e.message })) }
  }
  if (state.code === 'no-key' || state.code === 'bad-key') return <Connect onRetry={() => { setState({ items: [], page: 0 }); setTurn(turn + 1) }} />
  return (
    <>
      <div className="mb-2.5 flex gap-2">
        <Segmented label="Qué buscar" options={[{ id: 'video', label: 'Vídeos' }, { id: 'image', label: 'Fotos' }]} value={kind} onChange={setKind} />
        <Segmented label="Forma" options={[{ id: 'portrait', label: 'Vertical' }, { id: 'landscape', label: 'Horizontal' }]} value={shape} onChange={setShape} />
      </div>
      <ul className={`flex flex-wrap gap-1.5 after:grow-[999] after:content-[""] ${state.busy && !state.page ? 'opacity-50' : ''}`}>{state.items.map((item) => <Take key={item.id} item={item} busy={busy} onAdd={onAdd} />)}</ul>
      {state.error ? <p role="alert" className="p-3 text-center text-xs text-muted-foreground">{state.error}<button type="button" onClick={() => setTurn(turn + 1)} className={`mx-auto mt-2 block ${SECONDARY}`}>Reintentar</button></p>
        : state.busy && !state.items.length ? <p role="status" className="p-3 text-center text-xs text-muted-foreground">Buscando…</p>
          : state.page > 0 && !state.items.length && <p className="p-3 text-center text-xs text-muted-foreground">Nada</p>}
      {state.more && <button type="button" disabled={state.busy} onClick={more} className={`mx-auto mt-3 block ${SECONDARY}`}>Más</button>}
      {state.items.length > 0 && <p className="pt-3 text-center text-[11px] text-muted-foreground"><button type="button" onClick={() => open('https://www.pexels.com')} className={`!h-auto !px-1 !text-[11px] underline ${QUIET}`}>Pexels</button> y <button type="button" onClick={() => open('https://pixabay.com')} className={`!h-auto !px-1 !text-[11px] underline ${QUIET}`}>Pixabay</button></p>}
    </>
  )
}
