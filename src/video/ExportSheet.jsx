import { useEffect, useRef, useState } from 'react'
import { ErrorNote, PRIMARY, QUIET, SECONDARY, Sheet } from '../components/ui'
import { hold } from './background'
import { disk, diskExport } from './disk'
import { canPickFile, chosenFile, temporaryFile } from './media'
import { original } from './library'
import { exportVideo } from './exporter'
import { usedMedia } from './model'

const clock = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`)

/** Exporta en 4K o 1080p. En el ordenador escribe donde elijas; en el móvil, se guarda al terminar. */
export default function ExportSheet({ project, name, folder, onMissing, onClose }) {
  const control = useRef(null)
  const [progress, setProgress] = useState(null) // { done, left }
  const [result, setResult] = useState(null) // archivo listo (móvil), ruta (programa) o true
  const [error, setError] = useState('')
  const busy = progress !== null

  useEffect(() => () => control.current?.abort(), [])
  useEffect(() => {
    if (!busy) return undefined
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    let lock
    navigator.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    const release = hold()
    return () => { window.removeEventListener('beforeunload', warn); lock?.release(); release() }
  }, [busy])

  async function start(short) {
    setError('')
    let saving = null
    try {
      const file = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Vídeo'}.mp4`
      const missing = []
      for (const [id, { kind }] of Object.entries(usedMedia(project))) if (!(await original(id, kind, true))) missing.push(id)
      if (missing.length) { onMissing(missing); return }
      if (disk) {
        saving = await diskExport(name, folder)
        if (!saving) return
      }
      const temporary = disk || canPickFile() ? null : await temporaryFile(file)
      const target = saving?.target ?? temporary?.target ?? (await chosenFile(file))
      control.current = new AbortController()
      setProgress({ done: 0, left: null })
      const from = performance.now()
      await exportVideo(project, {
        short, target, signal: control.current.signal,
        onProgress: (done) => setProgress({ done, left: done > 0.03 ? ((performance.now() - from) / 1000) * (1 / done - 1) : null }),
      })
      setResult(saving ? await saving.finish(true) : temporary ? await temporary.read() : true)
    } catch (e) {
      await saving?.finish(false).catch(() => {})
      if (e.name !== 'AbortError') {
        console.error('Exportar:', e)
        setError(e.message || 'No se ha podido exportar.')
      }
    } finally {
      setProgress(null)
    }
  }

  async function keep() {
    try {
      if (navigator.canShare?.({ files: [result] })) await navigator.share({ files: [result] })
      else Object.assign(document.createElement('a'), { href: URL.createObjectURL(result), download: result.name }).click()
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido guardar el vídeo.')
    }
  }

  return (
    <Sheet title="Exportar" onClose={() => { if (!busy) onClose() }}>
      <ErrorNote>{error}</ErrorNote>
      {busy ? (
        <div role="status">
          <div className="h-2 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${progress.done * 100}%` }} /></div>
          <div className="mt-2 flex items-center justify-between">
            <span className="tabular-nums">{Math.round(progress.done * 100)} %{progress.left !== null && <span className="text-muted-foreground"> · {clock(progress.left)}</span>}</span>
            <button type="button" onClick={() => control.current.abort()} className={QUIET}>Cancelar</button>
          </div>
        </div>
      ) : typeof result === 'string' ? (
        <button type="button" onClick={() => disk.show(result)} className={`w-full ${PRIMARY}`}>Ver en la carpeta</button>
      ) : result ? (
        result === true ? <p className="py-4 text-center font-semibold">Vídeo guardado</p> : <button type="button" onClick={keep} className={`w-full ${PRIMARY}`}>Guardar vídeo</button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => start(1080)} className={SECONDARY}>1080p</button>
          <button type="button" onClick={() => start(2160)} className={PRIMARY}>4K</button>
        </div>
      )}
    </Sheet>
  )
}
