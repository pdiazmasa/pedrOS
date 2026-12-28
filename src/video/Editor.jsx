import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Film, Music, Pause, Play, Redo2, Scissors, Trash2, Type, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { ErrorNote, LoadError, PRIMARY, SECONDARY, Segmented } from '../components/ui'
import { ACCEPT, canPick, importFiles, pick, prepare, relink, statusOf, subscribe, unlock } from './library'
import { addMedia, addText, clamp, durationOf, find, FORMATS, layout, remove, split, update } from './model'
import { Player } from './player'
import { loadFonts, placeClip } from './render'
import { renameProject, useProject } from './store'
import ExportSheet from './ExportSheet'
import Inspector from './Inspector'
import Timeline from './Timeline'

const TOOL = 'flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-xs text-link transition-colors hover:bg-link/5 disabled:opacity-30'
const clock = (s) => `${Math.floor(s / 60)}:${(Math.floor(s * 10) / 10 % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`

function Tool({ icon, label, ...props }) {
  const Icon = icon
  return <button type="button" {...props} className={TOOL}><Icon className="h-5 w-5" strokeWidth={1.75} />{label}</button>
}

export default function Editor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { project, name, past, future, failed, unsaved, edit, undo, redo, endGroup, rename, reload } = useProject(id)
  const canvas = useRef(null)
  const player = useRef(null)
  const inputs = { video: useRef(null), audio: useRef(null), relink: useRef(null) }
  const drag = useRef(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selected, setSelected] = useState(null)
  const [px, setPx] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [needed, setNeeded] = useState([]) // originales que hacen falta para exportar
  const [, refresh] = useState(0)

  const ready = Boolean(project)
  const duration = project ? durationOf(project) : 0
  const found = project && selected ? find(project, selected) : null

  useEffect(() => {
    if (!ready) return undefined
    const current = new Player(canvas.current, setTime, setPlaying)
    player.current = current
    loadFonts().then(() => { if (!current.playing && current.project) current.seek(current.time) })
    return () => { current.close(); player.current = null }
  }, [ready])

  useEffect(() => { if (project) player.current?.setProject(project) }, [project, ready])
  const mediaKey = project && Object.keys(project.media).join()
  useEffect(() => { if (project) prepare(project.media).catch((e) => console.error('Copias:', e)) }, [mediaKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribe((_, value) => {
    refresh((n) => n + 1)
    if (value.ready && value.progress === undefined && !player.current?.playing) player.current?.seek(player.current.time)
  }), [])

  // La primera vez, el montaje entero cabe en pantalla.
  const fit = useCallback((length) => clamp((Math.min(window.innerWidth, 1760) - 110) / Math.max(length, 5), 4, 80), [])
  const scale = px ?? fit(duration)
  const zoom = (factor) => setPx(clamp(scale * factor, 2, 300))

  const seek = useCallback((t) => player.current?.seek(t), [])
  const toggle = useCallback(() => { const p = player.current; if (p) { if (p.playing) p.pause(); else p.play() } }, [])
  const cut = useCallback(() => edit((p) => split(p, player.current.time, selected)), [edit, selected])
  const erase = useCallback(() => { if (selected) { edit((p) => remove(p, selected)); setSelected(null) } }, [edit, selected])

  useEffect(() => {
    const onKey = (event) => {
      if (exporting || event.target.closest?.('input:not([type=range]), textarea, dialog')) return
      const key = event.key.toLowerCase()
      const command = event.ctrlKey || event.metaKey
      const actions = command
        ? { z: event.shiftKey ? redo : undo, y: redo }
        : { ' ': toggle, s: cut, delete: erase, backspace: erase, ...(event.target.type !== 'range' && { arrowleft: () => seek(player.current.time - 1 / (project?.fps ?? 30)), arrowright: () => seek(player.current.time + 1 / (project?.fps ?? 30)) }) }
      if (!actions[key]) return
      event.preventDefault()
      actions[key]()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cut, erase, exporting, project?.fps, redo, seek, toggle, undo])

  async function add(kind, picked) {
    if (!picked.length) return
    setBusy(true)
    setError('')
    try {
      const items = await importFiles(picked)
      const at = player.current.time
      // El primer vídeo decide si el proyecto es vertical u horizontal.
      const first = !project.clips.length && items.find((i) => i.kind === 'video')
      edit((p) => addMedia(first ? { ...p, format: first.width > first.height ? '16:9' : '9:16' } : p, items, at))
      if (first) setPx(null)
    } catch (e) {
      console.error('Añadir:', e)
      setError(e.message || 'No se ha podido abrir el archivo.')
    } finally {
      setBusy(false)
    }
  }

  async function choose(kind) {
    player.current?.pause()
    if (!canPick()) { inputs[kind].current.click(); return }
    try {
      add(kind, await pick(kind))
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido abrir el archivo.')
    }
  }
  const fromInput = (kind) => (event) => {
    const files = [...event.target.files].map((file) => ({ file }))
    event.target.value = ''
    if (kind === 'relink') reconnect(files)
    else add(kind, files)
  }

  /** Vuelve a enlazar los archivos que faltan. */
  async function reconnect(picked) {
    const ids = await relink(picked, project.media)
    if (!ids.length) { setError('No es el mismo archivo.'); return }
    setError('')
    setNeeded((list) => list.filter((i) => !ids.includes(i)))
    await prepare(project.media)
    seek(player.current.time)
  }
  async function locate() {
    if (locked) {
      await unlock(project.media)
      seek(player.current.time)
      return
    }
    if (!canPick()) { inputs.relink.current.click(); return }
    try {
      await reconnect(await pick(project.media[missing[0]].kind))
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido abrir el archivo.')
    }
  }

  const missing = project ? [...new Set([...Object.keys(project.media).filter((m) => statusOf(m)?.missing), ...needed.filter((m) => project.media[m])])] : []
  const locked = missing.some((m) => statusOf(m)?.locked)
  const copying = project ? Object.keys(project.media).map(statusOf).filter((s) => s?.progress !== undefined) : []

  /* Arrastrar sobre la imagen: mueve el texto elegido o el encuadre del clip elegido. */
  function grab(event) {
    if (!found || found.list === 'audio') return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, item: found.item }
  }
  function pull(event) {
    const d = drag.current
    if (!d) return
    const box = canvas.current.getBoundingClientRect()
    const dx = (event.clientX - d.x) / box.width
    const dy = (event.clientY - d.y) / box.height
    const values = {}
    if (found.list === 'texts') {
      values.x = clamp(d.item.x + dx, 0, 1)
      values.y = clamp(d.item.y + dy, 0, 1)
      if (Math.abs(values.x - 0.5) < 0.02) values.x = 0.5
    } else {
      const info = project.media[d.item.media]
      const { w, h } = placeClip({ ...d.item, x: 0, y: 0 }, info.width, info.height, box.width / box.height, 1)
      const [spareX, spareY] = [w - box.width / box.height, h - 1]
      if (Math.abs(spareX) > 0.001) values.x = clamp((d.item.x ?? 0) - (2 * dx * (box.width / box.height)) / spareX, -1, 1)
      if (Math.abs(spareY) > 0.001) values.y = clamp((d.item.y ?? 0) - (2 * dy) / spareY, -1, 1)
    }
    edit((p) => update(p, d.item.id, values), `drag-${d.item.id}-${d.x}`)
  }
  const drop = () => { drag.current = null; endGroup() }

  const ratio = useMemo(() => (project ? FORMATS[project.format] : [9, 16]), [project])
  const under = project && layout(project).some((p) => time > p.start && time < p.end)

  return (
    <main className="min-h-screen bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] font-sans text-foreground">
      <div className="mx-auto max-w-[110rem]">
        <header className="flex items-center gap-2 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <button type="button" aria-label="Volver" onClick={() => navigate('/video')} className="-ml-2 p-2 text-link"><ChevronLeft className="h-6 w-6" /></button>
          <input aria-label="Nombre" value={name} maxLength={80} onChange={(e) => rename(e.target.value)} onBlur={() => name.trim() && renameProject(id, name.trim()).catch(() => setError('No se ha podido guardar el nombre.'))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="min-w-0 flex-1 truncate rounded-lg bg-transparent px-1 text-xl font-semibold outline-none focus:bg-surface" />
          <button type="button" aria-label="Deshacer" disabled={!past.length} onClick={undo} className={TOOL}><Undo2 className="h-5 w-5" /></button>
          <button type="button" aria-label="Rehacer" disabled={!future.length} onClick={redo} className={TOOL}><Redo2 className="h-5 w-5" /></button>
          <button type="button" disabled={!project?.clips.length || busy} onClick={() => { player.current.pause(); setExporting(true) }} className={PRIMARY}>Exportar</button>
        </header>
        <LoadError failed={failed} onRetry={reload} />
        <ErrorNote>{error || (unsaved && 'Sin conexión: los cambios aún no se han guardado.')}</ErrorNote>
        {missing.length > 0 && (
          <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-lg bg-surface py-1 pl-4 pr-1 text-sm">
            <span className="min-w-0 truncate">{locked ? 'Chrome pide permiso para leer tus vídeos' : `Falta ${project.media[missing[0]].name}`}</span>
            <button type="button" onClick={locate} className={SECONDARY}>{locked ? 'Permitir' : 'Buscar'}</button>
          </div>
        )}

        {project && (
          <>
            <div className="gap-6 md:grid md:grid-cols-[1fr_20rem]">
              <div>
                <canvas
                  ref={canvas}
                  aria-label="Vista previa"
                  onPointerDown={grab}
                  onPointerMove={pull}
                  onPointerUp={drop}
                  onPointerCancel={drop}
                  className={`mx-auto block rounded-lg bg-black ${found && found.list !== 'audio' ? 'cursor-move touch-none' : ''}`}
                  style={{ aspectRatio: `${ratio[0]} / ${ratio[1]}`, width: `min(100%, 46vh * ${ratio[0] / ratio[1]})` }}
                />
                <div className="flex items-center justify-center gap-4 py-2">
                  <span className="w-16 text-right text-sm tabular-nums">{clock(time)}</span>
                  <button type="button" aria-label={playing ? 'Pausar' : 'Reproducir'} disabled={!duration} onClick={toggle} className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
                    {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-px fill-current" />}
                  </button>
                  <span className="w-16 text-sm tabular-nums text-muted-foreground">{clock(duration)}</span>
                </div>
              </div>
              <aside className="mb-3 md:mb-0">
                {found
                  ? <Inspector key={found.item.id} found={found} edit={edit} endGroup={endGroup} />
                  : <Segmented label="Formato" options={Object.keys(FORMATS).map((f) => ({ id: f, label: f }))} value={project.format} onChange={(format) => edit((p) => ({ ...p, format }))} />}
              </aside>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto py-1">
              <Tool icon={Film} label="Vídeo" disabled={busy} onClick={() => choose('video')} />
              <Tool icon={Music} label="Audio" disabled={busy} onClick={() => choose('audio')} />
              <Tool icon={Type} label="Texto" onClick={() => { const [next, textId] = addText(project, time); edit(() => next); setSelected(textId) }} />
              <span className="mx-1 h-8 w-px shrink-0 bg-border" />
              <Tool icon={Scissors} label="Cortar" disabled={!under && !found} onClick={cut} />
              <Tool icon={Trash2} label="Borrar" disabled={!found} onClick={erase} />
              <span className="flex-1 truncate px-2 text-right text-sm tabular-nums text-muted-foreground" role="status">
                {busy ? 'Abriendo…' : copying.length > 0 && `Copia ligera ${Math.round((copying[0].progress ?? 0) * 100)} %${copying.length > 1 ? ` · ${copying.length}` : ''}`}
              </span>
              <button type="button" aria-label="Alejar" onClick={() => zoom(1 / 1.5)} className={TOOL}><ZoomOut className="h-5 w-5" /></button>
              <button type="button" aria-label="Acercar" onClick={() => zoom(1.5)} className={TOOL}><ZoomIn className="h-5 w-5" /></button>
            </div>
            <Timeline project={project} time={time} playing={playing} px={scale} selected={selected} onSelect={setSelected} onSeek={seek} edit={edit} endGroup={endGroup} />
          </>
        )}
      </div>
      {['video', 'audio', 'relink'].map((kind) => <input key={kind} ref={inputs[kind]} type="file" multiple accept={kind === 'relink' ? undefined : ACCEPT[kind]} aria-label={{ video: 'Añadir vídeo', audio: 'Añadir audio', relink: 'Buscar archivos' }[kind]} onChange={fromInput(kind)} className="hidden" />)}
      {exporting && <ExportSheet project={project} name={name} onMissing={(ids) => { setNeeded(ids); setExporting(false) }} onClose={() => setExporting(false)} />}
    </main>
  )
}
