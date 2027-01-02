import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNote, Sheet } from '../components/ui'
import { Toggle } from './controls'
import { hold } from './background'
import { canSaveDirect, disk, diskExport } from './disk'
import { FIELD, PRIMARY, QUIET, SECONDARY } from './kit'
import { canPickFile, chosenFile, temporaryFile } from './media'
import { original } from './library'
import { bitrateFor, exportGif, exportSound, exportVideo } from './exporter'
import { creditsOf } from './stock'
import { durationOf, frameSize, slice, usedMedia } from './model'

const clock = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`)

const SIZES = [[2160, '4K'], [1440, '2K'], [1080, '1080p'], [720, '720p'], [480, '480p']]
const QUALITIES = [[0.6, 'Más baja'], [1, 'Recomendada'], [1.8, 'Más alta']]
const KEY = 'editator-exportar'
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }

function Row({ label, children }) {
  return <label className="flex min-h-9 items-center gap-3 text-sm"><span className="w-28 shrink-0 text-muted-foreground">{label}</span><span className="min-w-0 flex-1">{children}</span></label>
}

/** Exporta el montaje. En el ordenador escribe en la carpeta; en el móvil, se guarda al terminar. */
export default function ExportSheet({ project: whole, range, name, folder: own, onMissing, onClose }) {
  const [part, setPart] = useState(false) // solo la franja marcada
  const project = useMemo(() => (part && range ? slice(whole, ...range) : whole), [part, range, whole])
  const [title, setTitle] = useState(name)
  const [folder, setFolder] = useState(own)
  const [options, setOptions] = useState(() => ({ quality: 1, codec: 'hevc', format: 'mp4', flow: false, ...saved(), short: project.short ?? 1080, fps: project.fps ?? 30 }))
  const choose = (values) => setOptions((now) => { const next = { ...now, ...values }; try { localStorage.setItem(KEY, JSON.stringify({ quality: next.quality, codec: next.codec, format: ['mp4', 'mov'].includes(next.format) ? next.format : now.format, flow: next.flow })) } catch { /* sin espacio */ } return next })
  const format = disk && !canSaveDirect && options.format === 'mov' ? 'mp4' : options.format
  const film = format === 'mp4' || format === 'mov'
  const control = useRef(null)
  const [progress, setProgress] = useState(null) // { done, left }
  const [result, setResult] = useState(null) // archivo listo (móvil), ruta (programa) o true
  const [error, setError] = useState('')
  const busy = progress !== null
  const credits = useMemo(() => creditsOf(whole), [whole])
  const [copied, setCopied] = useState(false)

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

  async function start() {
    setError('')
    let saving = null
    try {
      const file = `${title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Vídeo'}.${format}`
      const missing = []
      for (const [id, { kind }] of Object.entries(usedMedia(project))) if (!(await original(id, kind, true))) missing.push(id)
      if (missing.length) { onMissing(missing); return }
      if (!film) {
        control.current = new AbortController()
        setProgress({ done: 0, left: null })
        const { signal } = control.current
        const data = format === 'gif' ? await exportGif(project, { short: Math.min(480, options.short), signal, onProgress: (done) => setProgress({ done, left: null }) }) : await exportSound(project, { format, signal })
        if (disk && format !== 'gif') { setResult((await disk.saveFile(folder, file, data)).path); return }
        const url = URL.createObjectURL(new Blob([data], { type: format === 'gif' ? 'image/gif' : 'audio/mp4' }))
        Object.assign(document.createElement('a'), { href: url, download: file }).click()
        setTimeout(() => URL.revokeObjectURL(url), 60000)
        setResult(true)
        return
      }
      if (disk) {
        saving = await diskExport(title.trim() || 'Vídeo', folder, format)
        if (!saving) return
      }
      const temporary = disk || canPickFile() ? null : await temporaryFile(file)
      const target = saving?.target ?? temporary?.target ?? (await chosenFile(file))
      control.current = new AbortController()
      setProgress({ done: 0, left: null })
      const from = performance.now()
      await exportVideo(project, {
        ...options, format, target, signal: control.current.signal,
        onProgress: (done) => setProgress({ done, left: done > 0.03 ? ((performance.now() - from) / 1000) * (1 / done - 1) : null }),
      })
      setResult(saving ? await saving.finish(true) : temporary ? await temporary.read() : true)
      if (!part) window.dispatchEvent(new CustomEvent('video-exportado'))
    } catch (e) {
      await saving?.finish(false).catch(() => {})
      if (e.name !== 'AbortError') {
        console.error('Exportar:', e)
        setError(/ENOSPC|no space/i.test(e.message) ? 'No queda espacio en el disco.' : /EACCES|EPERM|EBUSY/.test(e.message) ? 'No se puede escribir en esa carpeta o el archivo está abierto en otro programa.' : e.message || 'No se ha podido exportar.')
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
        <div className="space-y-2">
          <Row label="Nombre"><input aria-label="Nombre del archivo" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className={FIELD} /></Row>
          {disk && <Row label="Carpeta"><button type="button" title={folder ?? undefined} onClick={async () => { const path = await disk.pickFolder(folder); if (path) setFolder(path) }} className={`w-full truncate text-left ${SECONDARY}`}>{folder ?? 'Elegir'}</button></Row>}
          <Row label="Formato"><select aria-label="Formato del archivo" value={format} onChange={(e) => choose({ format: e.target.value })} className={FIELD}><option value="mp4">MP4</option><option value="mov" disabled={Boolean(disk) && !canSaveDirect}>MOV</option><option value="m4a">Sonido M4A</option><option value="wav">Sonido WAV</option><option value="gif">GIF</option></select></Row>
          {film && <><Row label="Resolución"><select aria-label="Resolución" value={options.short} onChange={(e) => choose({ short: Number(e.target.value) })} className={FIELD}>{SIZES.map(([short, label]) => { const { width, height } = frameSize(project.format, short); return <option key={short} value={short}>{`${label} · ${width} × ${height}`}</option> })}</select></Row>
          <Row label="Tasa de bits"><select aria-label="Tasa de bits" value={options.quality} onChange={(e) => choose({ quality: Number(e.target.value) })} className={FIELD}>{QUALITIES.map(([quality, label]) => <option key={quality} value={quality}>{`${label} · ${Math.round(bitrateFor(project, { ...options, quality }) / 1e6)} Mbps`}</option>)}</select></Row>
          <Row label="Codificación"><select aria-label="Codificación" value={options.codec} onChange={(e) => choose({ codec: e.target.value })} className={FIELD}><option value="hevc">HEVC</option><option value="avc">H.264</option></select></Row>
          <Row label="Imágenes/s"><select aria-label="Imágenes por segundo al exportar" value={options.fps} onChange={(e) => choose({ fps: Number(e.target.value) })} className={FIELD}>{[...new Set([24, 25, 30, 50, 60, options.fps])].sort((a, b) => a - b).map((f) => <option key={f}>{f}</option>)}</select></Row></>}
          {range && <Toggle label="Solo la franja marcada" checked={part} onChange={setPart} />}
          {film && <Toggle label="Flujo óptico" checked={options.flow} onChange={(flow) => choose({ flow })}></Toggle>}
          <p className="pb-1 pt-2 text-center text-xs tabular-nums text-muted-foreground">{clock(durationOf(project))}{film && ` · unos ${Math.max(1, Math.round(((bitrateFor(project, options) + 192000) * durationOf(project)) / 8e6))} MB`}{format === 'gif' && ' · mejor corto'}</p>
          <button type="button" onClick={start} className={`w-full ${PRIMARY}`}>Exportar</button>
          {credits && <button type="button" title={credits} onClick={() => navigator.clipboard.writeText(credits).then(() => setCopied(true), () => setError('No se ha podido copiar.'))} className={`w-full ${QUIET}`}>{copied ? 'Copiados' : 'Copiar los créditos del stock'}</button>}
        </div>
      )}
    </Sheet>
  )
}
