import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Copy, Film, Music, Pause, Play, Redo2, Scissors, Snowflake, Trash2, Type, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { ErrorNote, LoadError, PRIMARY, SECONDARY, Segmented } from '../components/ui'
import Guard from '../components/Guard'
import { touch } from './background'
import { disk } from './disk'
import { ACCEPT, canPick, folderOf, importFiles, original, pick, prepare, relink, scan, setFolder as saveFolder, statusOf, subscribe, unlock } from './library'
import { describe, guide, operate, serve, sheet } from './remote'
import { canTranscribe } from './speech'
import { useCaptions } from './useCaptions'
import { createClock, useTime } from './useTime'
import { addMedia, addText, clamp, dropMedia, duplicate, durationOf, find, FORMATS, freeze, importMedia, layout, paste, placeCaptions, remove, setTransition, split, update, usedMedia } from './model'
import { Player } from './player'
import { loadFonts, placeClip } from './render'
import { loadProjects, renameProject, useProject } from './store'
import ExportSheet from './ExportSheet'
import CaptionsPanel from './CaptionsPanel'
import Inspector from './Inspector'
import MediaPanel from './MediaPanel'
import Timeline from './Timeline'

const TOOL = 'flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-xs text-link transition-colors hover:bg-link/5 disabled:opacity-30'
const minutes = (s) => `${Math.floor(s / 60)}:${(Math.floor(s * 10) / 10 % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`

/** El segundo actual. Va aparte para que solo se pinte esto mientras se reproduce. */
function Elapsed({ clock }) {
  return <span className="w-16 text-right text-sm tabular-nums">{useTime(clock, minutes)}</span>
}

function Tool({ icon, label, ...props }) {
  const Icon = icon
  return <button type="button" {...props} className={TOOL}><Icon className="h-5 w-5" strokeWidth={1.75} />{label}</button>
}

export default function Editor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { project, name, past, future, failed, unsaved, edit, undo, redo, endGroup, rename, reload, revision } = useProject(id)
  const canvas = useRef(null)
  const player = useRef(null)
  const inputs = { video: useRef(null), audio: useRef(null), lut: useRef(null), relink: useRef(null) }
  const drag = useRef(null)
  const [clock] = useState(createClock)
  const [playing, setPlaying] = useState(false)
  const [selected, setSelected] = useState(null)
  const [px, setPx] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [needed, setNeeded] = useState([]) // originales que hacen falta para exportar
  const [tab, setTab] = useState('video') // pestaña del panel izquierdo
  const [section, setSection] = useState('image') // ajustes del clip
  const copied = useRef(null)
  const [folder, setFolder] = useState(null) // carpeta del proyecto (solo en el programa)
  const [files, setFiles] = useState([]) // lo que hay en esa carpeta
  const [others, setOthers] = useState([]) // importado de otros sitios
  const [, refresh] = useState(0)
  const maker = useCaptions(edit)
  const [said, setSaid] = useState('') // lo último que ha hecho Claude

  const ready = Boolean(project)
  const duration = project ? durationOf(project) : 0
  const found = project && selected ? find(project, selected) : null

  useEffect(() => {
    if (!ready) return undefined
    const current = new Player(canvas.current, clock.set, setPlaying)
    player.current = current
    current.onProblem = setError
    loadFonts().then(() => { if (!current.playing && current.project) current.seek(current.time) })
    return () => { current.close(); player.current = null }
  }, [clock, ready])

  // El trabajo de fondo espera mientras haces algo.
  useEffect(() => {
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel']
    for (const name of events) window.addEventListener(name, touch, { passive: true })
    return () => { for (const name of events) window.removeEventListener(name, touch) }
  }, [])

  useEffect(() => { if (project) player.current?.setProject(project) }, [project, ready])
  const mediaKey = project && Object.keys(project.media).join()
  const usedKey = project && Object.keys(usedMedia(project)).join()
  useEffect(() => { if (project) prepare(usedMedia(project)).catch((e) => console.error('Copias:', e)) }, [usedKey, files]) // eslint-disable-line react-hooks/exhaustive-deps

  // Carpeta del proyecto: se mira al abrir y al volver a la ventana.
  useEffect(() => { if (disk) folderOf(id).then((path) => path && setFolder(path)) }, [id])
  useEffect(() => {
    if (!folder) return undefined
    const names = (list) => list.map((f) => f.id).join()
    const look = () => scan(folder).then((next) => setFiles((now) => (names(now) === names(next) ? now : next))).catch((e) => console.error('Carpeta:', e))
    look()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [folder])
  // El archivo del proyecto se guarda también en la carpeta.
  useEffect(() => {
    if (!folder || !project) return undefined
    const timer = setTimeout(() => {
      disk.saveProject(folder, name || 'Proyecto', { app: 'editator', id, name, rev: revision(), data: project }).catch((e) => { console.error('Archivo:', e); setError('No se ha podido guardar el proyecto en su carpeta.') })
    }, 1500)
    return () => clearTimeout(timer)
  }, [folder, id, name, project, revision])
  // Lo importado de fuera de la carpeta.
  useEffect(() => {
    if (!project) return undefined
    let alive = true
    const inFolder = new Set(files.map((f) => f.id))
    Promise.all(Object.entries(project.media).filter(([key]) => !inFolder.has(key)).map(async ([key, { kind }]) => ({ id: key, kind, file: await original(key, kind) })))
      .then((list) => alive && setOthers(list.filter((o) => o.file)))
    return () => { alive = false }
  }, [mediaKey, files]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribe((_, value) => {
    refresh((n) => n + 1)
    if (value.ready && value.progress === undefined && !player.current?.playing) player.current?.seek(player.current.time)
  }), [])

  // La primera vez, el montaje entero cabe en pantalla.
  const fit = useCallback((length) => clamp((Math.min(window.innerWidth, 1760) - 110) / Math.max(length, 5), 4, 80), [])
  const scale = px ?? fit(duration)
  const zoom = (factor) => setPx(clamp(scale * factor, 2, 300))

  const seek = useCallback((t, rough) => player.current?.seek(t, rough), [])
  const toggle = useCallback(() => { const p = player.current; if (p) { if (p.playing) p.pause(); else p.play() } }, [])
  const cut = useCallback(() => edit((p) => split(p, player.current.time, selected)), [edit, selected])
  const erase = useCallback(() => { if (selected) { edit((p) => remove(p, selected)); setSelected(null) } }, [edit, selected])

  const double = useCallback(() => {
    if (!selected) return
    let copy
    edit((p) => { const [next, copyId] = duplicate(p, selected); copy = copyId; return next })
    setSelected(copy)
  }, [edit, selected])
  const copyItem = useCallback(() => { if (found) copied.current = found }, [found])
  const pasteItem = useCallback(() => {
    if (!copied.current) return
    const { list, item } = copied.current
    let copy
    edit((p) => { const [next, copyId] = paste(p, list, item, player.current.time); copy = copyId; return next })
    setSelected(copy)
  }, [edit])
  const still = useCallback(() => edit((p) => freeze(p, player.current.time)), [edit])

  useEffect(() => {
    const onKey = (event) => {
      if (exporting || event.target.closest?.('input:not([type=range]), textarea, dialog')) return
      const key = event.key.toLowerCase()
      const command = event.ctrlKey || event.metaKey
      const actions = command
        ? { z: event.shiftKey ? redo : undo, y: redo, d: double, c: copyItem, v: pasteItem }
        : { ' ': toggle, s: cut, delete: erase, backspace: erase, ...(event.target.type !== 'range' && { arrowleft: () => seek(player.current.time - 1 / (project?.fps ?? 30)), arrowright: () => seek(player.current.time + 1 / (project?.fps ?? 30)) }) }
      if (!actions[key]) return
      event.preventDefault()
      actions[key]()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [copyItem, cut, double, erase, exporting, pasteItem, project?.fps, redo, seek, toggle, undo])

  /** `place`: { time, index } si se suelta en un punto concreto. */
  async function add(picked, place) {
    if (!picked.length) return
    setBusy(true)
    setError('')
    try {
      const items = await importFiles(picked)
      const at = place?.time ?? player.current.time
      // El primer vídeo decide si el proyecto es vertical u horizontal.
      const first = !project.clips.length && items.find((i) => i.kind === 'video')
      edit((p) => addMedia(first ? { ...p, format: first.width > first.height ? '16:9' : '9:16' } : p, items, at, place?.index))
      if (first) setPx(null)
    } catch (e) {
      console.error('Añadir:', e)
      setError(e.message || 'No se ha podido abrir el archivo.')
    } finally {
      setBusy(false)
    }
  }

  /* Claude, a través del complemento. */
  const live = useRef(null)
  const { start: startCaptions, job } = maker
  useEffect(() => { live.current = { project, name, files: [...files, ...others], job } })
  useEffect(() => {
    if (!ready) return undefined
    const see = () => ({ ...describe(live.current.project, live.current.name, live.current.files), ...(live.current.job && { creando_subtitulos: true }) })
    return serve({
      ver_montaje: () => ({ ...see(), guia: guide() }),
      async abrir_proyecto({ id: wanted }) {
        const projects = await loadProjects()
        if (!projects.some((p) => p.id === wanted)) throw new Error(`No existe. Proyectos: ${JSON.stringify(projects.map((p) => ({ id: p.id, nombre: p.name })))}`)
        if (wanted !== id) navigate(`/video/${wanted}`)
        return { abierto: true }
      },
      ver_fotogramas({ tiempos, archivo }) {
        const { project: now, files: all } = live.current
        const file = archivo && (all.find((f) => f.id === archivo) ?? (now.media[archivo] && { id: archivo, kind: now.media[archivo].kind }))
        if (archivo && !file) throw new Error('No existe ese archivo.')
        return sheet(now, tiempos, file)
      },
      async editar({ resumen, operaciones }) {
        const before = live.current.project
        const next = await operate(before, operaciones, live.current.files)
        if (live.current.project !== before) throw new Error('El usuario ha cambiado algo mientras tanto. Vuelve a mirar el montaje.')
        edit(() => next)
        setSaid(String(resumen ?? '').slice(0, 120))
        const { archivos, ...state } = describe(next, live.current.name, []) // eslint-disable-line no-unused-vars
        return state
      },
      async crear_subtitulos({ idioma = 'es' }) {
        if (!canTranscribe()) throw new Error('Esta versión de Editator no puede.')
        if (!live.current.project.clips.length) throw new Error('El montaje está vacío.')
        const work = startCaptions(live.current.project, idioma === 'en' ? 'en' : 'es').then(() => true)
        const done = await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 60000, false))])
        if (!done) { work.catch(() => {}); return { en_marcha: true, nota: 'Sigue trabajando. Mira ver_montaje dentro de un rato.' } }
        setSaid('Subtítulos creados')
        return { hecho: true }
      },
    })
  }, [edit, id, navigate, ready, startCaptions])
  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(setSaid, 8000, '')
    return () => clearTimeout(timer)
  }, [said])

  /** Pone una LUT; `lut`: '' para quitarla o 'import' para elegir un archivo. */
  const target = useRef(null)
  async function chooseLut(clip, lut) {
    const put = (key, items = []) => edit((p) => update(importMedia(p, items), clip, { lut: key ? { id: key, amount: 1 } : undefined }))
    try {
      if (lut === 'import') {
        target.current = clip
        if (!canPick()) { inputs.lut.current.click(); return }
        await addLut(await pick('lut', folder))
      } else {
        const file = lut && !project.media[lut] && files.find((f) => f.id === lut)
        put(lut, file ? await importFiles([{ file: file.file }]) : [])
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'No se ha podido abrir la LUT.')
    }
  }
  async function addLut(picked) {
    const items = (await importFiles(picked)).filter((i) => i.kind === 'lut')
    if (items.length) edit((p) => update(importMedia(p, items), target.current, { lut: { id: items[0].id, amount: 1 } }))
  }

  async function choose(kind) {
    player.current?.pause()
    if (!canPick()) { inputs[kind].current.click(); return }
    try {
      add(await pick(kind, folder))
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido abrir el archivo.')
    }
  }
  const fromInput = (kind) => (event) => {
    const chosen = [...event.target.files].map((file) => ({ file }))
    event.target.value = ''
    if (kind === 'relink') reconnect(chosen)
    else if (kind === 'lut') addLut(chosen).catch((e) => setError(e.message))
    else if (window.innerWidth >= 1024) bring(chosen)
    else add(chosen)
  }

  /** Importa al panel, sin ponerlo en el montaje. */
  async function bring(picked) {
    if (!picked.length) return
    setBusy(true)
    setError('')
    try {
      const items = await importFiles(picked)
      edit((p) => importMedia(p, items))
    } catch (e) {
      console.error('Importar:', e)
      setError(e.message || 'No se ha podido abrir el archivo.')
    } finally {
      setBusy(false)
    }
  }
  async function importFrom(kind) {
    if (!canPick()) { inputs[kind].current.click(); return }
    try {
      await bring(await pick(kind, folder))
    } catch (e) {
      if (e.name !== 'AbortError') setError('No se ha podido abrir el archivo.')
    }
  }
  async function chooseFolder() {
    const path = await disk.pickFolder(folder)
    if (!path) return
    await saveFolder(id, path)
    setFiles([])
    setFolder(path)
    // Un proyecto sin nombre toma el de su carpeta.
    if (name === 'Proyecto nuevo') {
      const next = path.split(/[\\/]/).filter(Boolean).at(-1).slice(0, 80)
      rename(next)
      renameProject(id, next).catch(() => {})
    }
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

  const missing = project ? [...new Set([...Object.keys(project.media).filter((m) => statusOf(m)?.missing), ...needed])].filter((m) => usedMedia(project)[m]) : []
  const locked = missing.some((m) => statusOf(m)?.locked)
  const copying = project ? Object.keys(project.media).map(statusOf).filter((s) => s?.progress !== undefined) : []

  /* Arrastrar sobre la imagen: mueve el texto o la capa elegida, o el encuadre del clip elegido. */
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
    if (found.list !== 'clips') {
      values.x = clamp(d.item.x + dx, 0, 1)
      values.y = clamp(d.item.y + dy, 0, 1)
      if (Math.abs(values.x - 0.5) < 0.02) values.x = 0.5
      if (found.list === 'overlays' && Math.abs(values.y - 0.5) < 0.015) values.y = 0.5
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

  const captions = useMemo(() => (project ? placeCaptions(project) : []), [project])
  const caption = useTime(clock, (time) => captions.findLast((c) => time >= c.at && time < c.end)?.id)
  const ratio = useMemo(() => (project ? FORMATS[project.format] : [9, 16]), [project])
  const places = useMemo(() => (project ? layout(project) : []), [project])
  const under = useTime(clock, (time) => places.some((p) => time > p.start && time < p.end))

  return (
    <main className="min-h-screen bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] font-sans text-foreground lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:pb-3">
      <div className="lg:flex lg:h-full lg:flex-col">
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
            <span className="flex shrink-0 gap-1">
              {!locked && <button type="button" onClick={() => { setSelected(null); setNeeded([]); edit((p) => dropMedia(p, [missing[0]])) }} className={SECONDARY}>Quitar</button>}
              <button type="button" onClick={locate} className={SECONDARY}>{locked ? 'Permitir' : 'Buscar'}</button>
            </span>
          </div>
        )}

        {project && (
          <>
            <div className="gap-4 md:grid md:grid-cols-[1fr_20rem] lg:min-h-0 lg:flex-1 lg:grid-cols-[21rem_1fr_20rem]">
              <div className="hidden min-h-0 lg:grid">
                <Guard>
                <MediaPanel
                  files={[...files, ...others]}
                  folder={folder}
                  canFolder={Boolean(disk)}
                  used={new Set(Object.keys(usedMedia(project)))}
                  busy={busy}
                  onFolder={chooseFolder}
                  onPick={importFrom}
                  onAdd={(item) => add([{ file: item.file }])}
                  onText={(style) => { const [next, textId] = addText(project, clock.get(), style); edit(() => next); setSelected(textId) }}
                  onTransition={(type) => edit((p) => setTransition(p, type, clock.get(), selected))}
                  tab={tab}
                  onTab={setTab}
                >
                  <CaptionsPanel project={project} maker={maker} placed={captions} active={caption} edit={edit} endGroup={endGroup} onSeek={seek} />
                </MediaPanel>
                </Guard>
              </div>
              <div className="flex min-h-0 flex-col">
                <div className="flex h-[46vh] items-center justify-center [container-type:size] lg:h-auto lg:min-h-0 lg:flex-1">
                <canvas
                  ref={canvas}
                  aria-label="Vista previa"
                  onPointerDown={grab}
                  onPointerMove={pull}
                  onPointerUp={drop}
                  onPointerCancel={drop}
                  className={`block bg-black ring-1 ring-border ${found && found.list !== 'audio' ? 'cursor-move touch-none' : ''}`}
                  style={{ aspectRatio: `${ratio[0]} / ${ratio[1]}`, width: `min(100cqw, 100cqh * ${ratio[0] / ratio[1]})` }}
                />
                </div>
                <div className="flex items-center justify-center gap-4 py-2">
                  <Elapsed clock={clock} />
                  <button type="button" aria-label={playing ? 'Pausar' : 'Reproducir'} disabled={!duration} onClick={toggle} className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
                    {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-px fill-current" />}
                  </button>
                  <span className="w-16 text-sm tabular-nums text-muted-foreground">{minutes(duration)}</span>
                </div>
              </div>
              <aside className="mb-3 md:mb-0 lg:overflow-y-auto lg:rounded-lg lg:bg-surface lg:p-4">
                {found
                  ? <Guard key={found.item.id}><Inspector project={project} section={section} onSection={setSection} found={found} edit={edit} endGroup={endGroup} onLut={chooseLut} luts={[...new Map([...files.filter((f) => f.kind === 'lut').map((f) => [f.id, { id: f.id, name: f.file.name }]), ...Object.entries(project.media).filter(([, m]) => m.kind === 'lut').map(([key, m]) => [key, { id: key, name: m.name }])]).values()]} /></Guard>
                  : <Segmented label="Formato" options={Object.keys(FORMATS).map((f) => ({ id: f, label: f }))} value={project.format} onChange={(format) => edit((p) => ({ ...p, format }))} />}
              </aside>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto py-1">
              <span className="flex items-center gap-1 lg:hidden">
              <Tool icon={Film} label="Vídeo" disabled={busy} onClick={() => choose('video')} />
              <Tool icon={Music} label="Audio" disabled={busy} onClick={() => choose('audio')} />
              <Tool icon={Type} label="Texto" onClick={() => { const [next, textId] = addText(project, clock.get()); edit(() => next); setSelected(textId) }} />
              <span className="mx-1 h-8 w-px shrink-0 bg-border" />
              </span>
              <Tool icon={Scissors} label="Cortar" disabled={!under && !found} onClick={cut} />
              <Tool icon={Copy} label="Duplicar" disabled={!found} onClick={double} />
              <Tool icon={Snowflake} label="Congelar" disabled={!under} onClick={still} />
              <Tool icon={Trash2} label="Borrar" disabled={!found} onClick={erase} />
              <span className="flex-1 truncate px-2 text-right text-sm tabular-nums text-muted-foreground" role="status">
                {said ? <span className="text-foreground">Claude: {said}</span> : busy ? 'Abriendo…' : copying.length > 0 && `Copia ligera ${Math.round((copying[0].progress ?? 0) * 100)} %${copying.length > 1 ? ` · ${copying.length}` : ''}`}
              </span>
              <button type="button" aria-label="Alejar" onClick={() => zoom(1 / 1.5)} className={TOOL}><ZoomOut className="h-5 w-5" /></button>
              <button type="button" aria-label="Acercar" onClick={() => zoom(1.5)} className={TOOL}><ZoomIn className="h-5 w-5" /></button>
            </div>
            <Guard><Timeline project={project} missing={missing} captions={captions} onCaption={(at) => { setTab('captions'); setSelected(null); seek(at + 0.01) }} clock={clock} playing={playing} px={scale} selected={selected} onSelect={setSelected} onSeek={seek} onDropMedia={(mediaId, at, index) => { const item = [...files, ...others].find((f) => f.id === mediaId); if (item) add([{ file: item.file }], { time: at, index }) }} edit={edit} endGroup={endGroup} /></Guard>
          </>
        )}
      </div>
      {['video', 'audio', 'lut', 'relink'].map((kind) => <input key={kind} ref={inputs[kind]} type="file" multiple accept={kind === 'relink' ? undefined : ACCEPT[kind]} aria-label={{ video: 'Añadir vídeo', audio: 'Añadir audio', lut: 'Añadir LUT', relink: 'Buscar archivos' }[kind]} onChange={fromInput(kind)} className="hidden" />)}
      {exporting && <ExportSheet project={project} name={name} folder={folder} onMissing={(ids) => { setNeeded(ids); setExporting(false) }} onClose={() => setExporting(false)} />}
    </main>
  )
}
