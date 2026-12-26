import { useRef, useState } from 'react'
import { PersonStanding } from 'lucide-react'
import { deletePhoto, photoUrls, savePhoto } from '../lib/photos'
import { DANGER, ErrorNote, SAVE_ERROR, SECONDARY, Sheet } from './ui'

/** Foto del cuerpo de un día: añadir, ver, cambiar o borrar. */
export default function PhotoButton({ date, path, onSaved, onError }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState(null)
  const [error, setError] = useState('')

  async function run(action) {
    setBusy(true)
    setError('')
    onError('')
    try {
      await action()
    } catch (e) {
      console.error('Foto:', e)
      setError(SAVE_ERROR)
      if (!url) onError(SAVE_ERROR)
    } finally {
      setBusy(false)
    }
  }

  function handleFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) run(async () => { onSaved(await savePhoto(date, file, path)); setUrl(null) })
  }
  const view = () => run(async () => setUrl((await photoUrls([path])).get(path)))
  const remove = () => window.confirm('¿Borrar esta foto?') && run(async () => { onSaved(await deletePhoto(date, path)); setUrl(null) })

  return (
    <>
      <button type="button" disabled={busy} onClick={path ? view : () => input.current.click()} aria-label={path ? 'Ver foto del cuerpo' : 'Añadir foto del cuerpo'} className={`rounded-full p-3 text-link transition-colors hover:bg-link/5 ${busy ? 'animate-pulse' : ''}`}>
        <PersonStanding className="h-6 w-6" strokeWidth={1.75} fill={path ? 'currentColor' : 'none'} fillOpacity={0.25} />
      </button>
      {/* Con estos tipos, el iPhone convierte sus fotos HEIC a JPEG. */}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto del cuerpo" onChange={handleFile} className="hidden" />
      {url && (
        <Sheet title="Foto del cuerpo" onClose={() => setUrl(null)}>
          <ErrorNote>{error}</ErrorNote>
          <img src={url} alt="" className="mx-auto max-h-[60dvh] rounded-lg" />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => input.current.click()} className={SECONDARY}>Cambiar</button>
            <button type="button" disabled={busy} onClick={remove} className={DANGER}>Borrar</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
