import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Fold, Segmented, Sheet } from '../components/ui'
import { fromISO } from '../lib/dates'
import { formatNumber } from '../lib/numbers'
import { photoUrls } from '../lib/photos'

const VIEWS = [{ id: 'one', label: 'Foto' }, { id: 'compare', label: 'Comparar' }]
const ARROW = 'rounded-full p-3 text-link hover:bg-surface disabled:opacity-20'
const dateText = (iso) => fromISO(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })

function Photo({ day, url }) {
  return (
    <figure className="min-w-0 flex-1 text-center">
      <img src={url} alt="" className="mx-auto max-h-[55dvh] w-full rounded-lg object-contain" />
      <figcaption className="mt-2 text-sm text-muted-foreground">
        {dateText(day.log_date)}{day.weight_kg != null && <span className="block font-semibold text-foreground">{formatNumber(day.weight_kg, 1)} kg</span>}
      </figcaption>
    </figure>
  )
}

function Gallery({ days }) {
  const [urls, setUrls] = useState(null)
  const [failed, setFailed] = useState(false)
  const [index, setIndex] = useState(null)
  const [view, setView] = useState('one')

  useEffect(() => {
    let active = true
    photoUrls(days.map((d) => d.photo_path))
      .then((map) => active && setUrls(map))
      .catch((e) => { console.error('Fotos:', e); if (active) setFailed(true) })
    return () => { active = false }
  }, [days])

  if (failed) return <p className="text-sm text-red-500">No se han podido cargar las fotos.</p>
  const open = index !== null && days[index]

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {days.map((day, i) => (
          <li key={day.log_date}>
            <button type="button" onClick={() => setIndex(i)} disabled={!urls} aria-label={`Foto del ${dateText(day.log_date)}`} className="w-full">
              {urls ? <img src={urls.get(day.photo_path)} alt="" loading="lazy" className="aspect-[3/4] w-full rounded-lg bg-surface-elevated object-cover" /> : <span className="block aspect-[3/4] rounded-lg bg-surface-elevated" />}
              <span className="mt-1 block text-xs text-muted-foreground">{dateText(day.log_date)}</span>
            </button>
          </li>
        )).reverse()}
      </ul>
      {open && (
        <Sheet title="Fotos" onClose={() => setIndex(null)}>
          {days.length > 1 && <div className="mb-4"><Segmented label="Vista" options={VIEWS} value={view} onChange={setView} /></div>}
          <div className="flex gap-2">
            {view === 'compare' && index > 0 && <Photo day={days[0]} url={urls.get(days[0].photo_path)} />}
            <Photo day={open} url={urls.get(open.photo_path)} />
          </div>
          {days.length > 1 && (
            <div className="mt-2 flex justify-between">
              <button type="button" aria-label="Anterior" disabled={index === 0} onClick={() => setIndex(index - 1)} className={ARROW}><ChevronLeft className="h-6 w-6" /></button>
              <button type="button" aria-label="Siguiente" disabled={index === days.length - 1} onClick={() => setIndex(index + 1)} className={ARROW}><ChevronRight className="h-6 w-6" /></button>
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}

/** Histórico de fotos, plegado: no se carga ni se ve hasta abrirlo. */
export default function Photos({ days }) {
  const [withPhoto, setWithPhoto] = useState([])
  const list = days.filter((d) => d.photo_path)
  // Misma lista mientras no cambien las fotos, para no pedir los enlaces dos veces.
  if (list.map((d) => d.photo_path).join() !== withPhoto.map((d) => d.photo_path).join()) setWithPhoto(list)
  if (!list.length) return null
  return <Fold title="Fotos" detail={list.length}><Gallery days={withPhoto} /></Fold>
}
