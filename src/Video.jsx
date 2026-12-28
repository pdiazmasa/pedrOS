import { useEffect, useRef, useState } from 'react'
import PageHeader from './components/PageHeader'
import { CARD, ErrorNote, Page, PRIMARY, QUIET, SECONDARY } from './components/ui'
import { supabase } from './supabaseClient'
import { unwrap } from './lib/db'
import { formatNumber } from './lib/numbers'
import { canPickFile, chosenFile, convert, describeDevice, measureDecode, openVideo, previewSink, privateFile } from './video/media'

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const size = (bytes) => (bytes >= 1e9 ? `${formatNumber(bytes / 1e9, 1)} GB` : `${formatNumber(bytes / 1e6, 0)} MB`)
const PROXY = 720

function Row({ label, children }) {
  return <div className="flex min-h-12 items-center justify-between gap-4 py-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-right tabular-nums">{children}</dd></div>
}
const speed = (r) => `${clock(r.video)} en ${clock(r.seconds)}${r.lost.length ? ' · sin audio' : ''}`

/** Prueba del editor: abrir un vídeo pesado, cortarlo y exportarlo en 4K. Las medidas se guardan en `video_projects`. */
export default function Video() {
  const picker = useRef(null)
  const canvas = useRef(null)
  const sink = useRef(null)
  const wanted = useRef(null)
  const drawing = useRef(false)
  const abort = useRef(null)
  const record = useRef(null)
  const [video, setVideo] = useState(null)
  const [range, setRange] = useState([0, 0])
  const [results, setResults] = useState({})
  const [proxy, setProxy] = useState(null) // dirección de la copia ligera
  const [exported, setExported] = useState(null) // archivo listo para guardar (móvil)
  const [job, setJob] = useState(null) // { label, progress }
  const [error, setError] = useState('')

  useEffect(() => () => { if (proxy) URL.revokeObjectURL(proxy) }, [proxy])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (!job) return undefined
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    let lock
    navigator.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { window.removeEventListener('beforeunload', warn); lock?.release() }
  }, [Boolean(job)]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Guarda las medidas. Si falla no importa: también están en pantalla. */
  async function log(values) {
    const row = record.current
    row.data = { ...row.data, ...values }
    try {
      if (row.id) await unwrap(supabase.from('video_projects').update({ data: row.data, updated_at: new Date().toISOString() }).eq('id', row.id))
      else row.id = (await unwrap(supabase.from('video_projects').insert({ name: row.name, data: row.data }).select('id').single())).id
    } catch (e) {
      console.error('Medidas:', e)
    }
  }

  /** Dibuja el último instante pedido; los intermedios se saltan. */
  async function show(time) {
    wanted.current = time
    if (drawing.current) return
    drawing.current = true
    try {
      while (wanted.current !== null) {
        const next = wanted.current
        wanted.current = null
        const frame = await sink.current.getCanvas(next)
        const view = canvas.current
        if (!frame || !view) continue
        view.width = frame.canvas.width
        view.height = frame.canvas.height
        view.getContext('2d').drawImage(frame.canvas, 0, 0)
      }
    } finally {
      drawing.current = false
    }
  }

  async function run(label, action, key) {
    setJob({ label, progress: null })
    setError('')
    abort.current = new AbortController()
    try {
      await action(abort.current.signal)
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.error('Vídeo:', e)
        setError(e.message || 'Algo ha fallado.')
        if (record.current) await log({ [`${key}_error`]: `${e.name}: ${e.message}` })
      }
    } finally {
      setJob(null)
    }
  }

  function handleFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    run('Abriendo…', async () => {
      setVideo(null); setProxy(null); setExported(null); setResults({})
      record.current = { name: file.name, data: { test: 1, device: describeDevice() } }
      const opened = { ...(await openVideo(file)), name: file.name.replace(/\.[^.]+$/, '') }
      setVideo(opened)
      setRange([0, opened.duration])
      await log({ file: opened.info })
      if (!opened.decodable) throw new Error('Este navegador no puede leer el formato de este vídeo.')
      sink.current = previewSink(opened)
      await show(0)
      const decode = await measureDecode(opened)
      setResults({ decode })
      await log({ decode })
    }, 'open')
  }

  const [start, end] = range
  const progress = (label) => (value) => setJob({ label, progress: value })

  const makeProxy = () => run('Copia ligera', async (signal) => {
    setProxy(null)
    const file = await privateFile('prueba-copia.mp4')
    const result = await convert(video, { short: PROXY, bitrate: 5e6, keyFrameInterval: 0.5, start, end, target: file.target, onProgress: progress('Copia ligera'), signal })
    const copy = await file.read()
    const value = { ...result, size: copy.size, where: file.where }
    setResults((r) => ({ ...r, proxy: value }))
    setProxy(URL.createObjectURL(copy))
    await log({ proxy: value })
  }, 'proxy')

  const makeExport = () => run('Exportando', async (signal) => {
    setExported(null)
    const name = `${video.name} 4K.mp4`
    const file = canPickFile() ? await chosenFile(name) : await privateFile(name)
    const bitrate = Math.round(3840 * 2160 * video.info.fps * 0.15)
    const result = await convert(video, { short: 2160, bitrate, start, end, target: file.target, onProgress: progress('Exportando'), signal })
    const done = await file.read()
    const value = { ...result, size: done.size, where: file.where }
    setResults((r) => ({ ...r, export: value }))
    if (file.where !== 'carpeta') setExported(new File([done], name, { type: 'video/mp4' }))
    await log({ export: value })
  }, 'export')

  async function keep() {
    try {
      if (navigator.canShare?.({ files: [exported] })) await navigator.share({ files: [exported] })
      else {
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(exported), download: exported.name })
        link.click()
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido guardar el vídeo.')
    }
  }

  const slide = (index) => (event) => {
    const value = Number(event.target.value)
    const next = index ? [start, Math.max(value, start + 0.5)] : [Math.min(value, end - 0.5), end]
    setRange(next)
    show(next[index]).catch((e) => console.error('Vista previa:', e))
  }

  const { info } = video ?? {}
  const ready = video?.decodable && !job
  return (
    <Page>
      <PageHeader title="Vídeo" back="/mas" />
      <ErrorNote>{error}</ErrorNote>
      <button type="button" disabled={Boolean(job)} onClick={() => picker.current.click()} className={`w-full ${video ? SECONDARY : PRIMARY}`}>{video ? 'Otro vídeo' : 'Elegir vídeo'}</button>
      <input ref={picker} type="file" accept="video/mp4,video/quicktime,video/*,.mkv,.mts" aria-label="Vídeo" onChange={handleFile} className="hidden" />

      {job && (
        <div role="status" className="mt-4 flex items-center gap-4">
          <span className="shrink-0 tabular-nums">{job.label}{job.progress !== null && ` ${Math.round(job.progress * 100)} %`}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-border"><div className={`h-full rounded-full bg-primary ${job.progress === null ? 'w-1/3 animate-pulse' : ''}`} style={job.progress === null ? undefined : { width: `${job.progress * 100}%` }} /></div>
          {job.progress !== null && <button type="button" onClick={() => abort.current.abort()} className={QUIET}>Cancelar</button>}
        </div>
      )}

      {video && (
        <div className="mt-4 space-y-4">
          {video.decodable && (
            <div className={CARD}>
              <canvas ref={canvas} aria-label="Vista previa" className="mx-auto max-h-[50vh] max-w-full rounded-lg bg-black" />
              {['Inicio', 'Fin'].map((label, i) => (
                <label key={label} className="mt-3 flex items-center gap-3">
                  <span className="w-12 text-sm text-muted-foreground">{label}</span>
                  <input type="range" min="0" max={video.duration} step="0.02" value={range[i]} disabled={!ready} onChange={slide(i)} className="h-11 flex-1 accent-primary" />
                  <span className="w-12 text-right text-sm tabular-nums">{clock(range[i])}</span>
                </label>
              ))}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" disabled={!ready} onClick={makeProxy} className={SECONDARY}>Copia ligera</button>
                <button type="button" disabled={!ready} onClick={makeExport} className={PRIMARY}>Exportar 4K</button>
              </div>
              {exported && <button type="button" onClick={keep} className={`mt-2 w-full ${PRIMARY}`}>Guardar vídeo</button>}
            </div>
          )}
          {proxy && <video src={proxy} controls playsInline aria-label="Copia ligera" className="mx-auto max-h-[50vh] max-w-full rounded-lg bg-black" />}
          <dl className={`divide-y divide-border ${CARD}`}>
            <Row label="Vídeo">{info.width} × {info.height} · {formatNumber(info.fps, 0)} fps</Row>
            <Row label="Formato">{{ avc: 'H.264', hevc: 'H.265' }[info.codec] ?? info.codec} {info.pixels}</Row>
            <Row label="Tamaño">{size(info.size)} · {clock(info.duration)}</Row>
            {results.decode && <Row label="Lectura">{results.decode.fps} fps</Row>}
            {results.proxy && <Row label="Copia ligera">{speed(results.proxy)} · {size(results.proxy.size)}</Row>}
            {results.export && <Row label="Exportación 4K">{speed(results.export)} · {size(results.export.size)}</Row>}
          </dl>
        </div>
      )}
    </Page>
  )
}
