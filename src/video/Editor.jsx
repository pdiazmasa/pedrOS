import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Ellipsis, Clapperboard, ArrowLeftToLine, Smartphone, ArrowRightToLine, AudioLines, Bookmark, Boxes, CalendarClock, Camera, Check, ChevronLeft, ChevronRight, ClipboardPaste, CloudOff, Copy, Expand, FileCode, FileDown, Film, FoldHorizontal, FolderDown, FolderOpen, Grid3x3, Group, Keyboard, Layers, LayoutDashboard, ListChecks, Magnet, Maximize2, Mic, MousePointer2, Music, PackageOpen, Paintbrush, Pause, Play, Redo2, Rewind, Scissors, SkipBack, SkipForward, Snowflake, Sparkles, SquareSplitHorizontal, StepBack, StepForward, Trash2, Type, Undo2, Ungroup, X, ZoomIn, ZoomOut, RotateCcw, Zap, Sticker,
} from 'lucide-react'
import { ErrorNote, LoadError, Sheet } from '../components/ui'
import { touch } from './background'
import CaptionsPanel from './CaptionsPanel'
import { disk } from './disk'
import ExportSheet from './ExportSheet'
import Inspector from './Inspector'
import ChatPanel from './ChatPanel'
import { FIELD, Icon, Menu, PRIMARY, SECONDARY, Segmented } from './kit'
import { ACCEPT, canPick, commonFiles, dropped, folderOf, importFiles, keepCover, lookAgain, original, pick, prepare, proxiesOf, relink, scan, setFolder as saveFolder, statusOf, subscribe, toggleCommon, unlock } from './library'
import MediaPanel, { MediaTabs } from './MediaPanel'
import {
  clipsEnd, dress, replace, resetPlace, addCaptions, addCaption, addChapter, addEffect, addMedia, addText, clamp, closeGaps, compact, cutSide, detachAudio, dropMedia, duplicate, durationOf, find, FORMATS, frameSize, freeze, importMedia, isSticker, layout, lengthOf, paste, placeOf, pasteLook, removeAll, rippleDelete, setGroup, settle, STICKER, setTransition, split, swapMedia, toClip, toggleMarker, toOverlay, update, usedMedia, withGroups, sourceAt, speedOf,
} from './model'
import { exportStill } from './exporter'
import { Player } from './player'
import { pickAt } from './frame'
import { loadFonts, TEXT_STYLES } from './fonts'
import { Color, Row, Toggle } from './controls'
import { openGroups } from './groups'
import Brush from './Brush'
import PickView from './PickView'
import StickView from './StickView'
import { coverWords } from './bleep'
import { makeShort } from './shorts'
import { setShots } from './shots'
import { followSpot } from './zone'
import { usePick } from './usePick'
import { flatten, innerOf, isNest, nest, ownNest, putInner, unnest } from './nest'
import Shortcuts from './Shortcuts'
import SourceView from './SourceView'
import { keyTimes, removeKeys } from './keys'
import { liven } from './alive'
import Stage, { ZoomBar } from './Stage'
import Together from './Together'
import Handles from './Handles'
import { renameProject, useProject } from './store'
import Timeline from './Timeline'
import { useCaptions } from './useCaptions'
import { canChat, useChat } from './useChat'
import { useRemote } from './useRemote'
import JobBar from './JobBar'
import MaskHandles from './MaskHandles'
import StylesSheet from './StylesSheet'
import { newShape } from './shapes'
import { useJobs } from './jobs'
import { SOLO } from './agent'
import { gallery, takeSound } from './gallery'
import { stockOf, takeStock } from './stock'
import { soundJoints } from './jointSound'
import Guides from './Guides'
import Meter from './Meter'
import { presetsNow, savePreset } from './presets'
import { fromSrt, toSrt } from './srt'
import TalkPanel from './TalkPanel'
import Cameras from './Cameras'
import { camAt, lineUp, makeMulticam, switchCam } from './multicam'
import { replicate } from './replica'
import ReplicaSheet from './ReplicaSheet'
import ReviewSheet from './ReviewSheet'
import { burst } from './bursts'
import { hitTimes, mainMusic } from './hits'
import { operate } from './remote'
import SpeakPanel from './SpeakPanel'
import { captionsOf } from './speak'
import { placePairs, sync } from './tasks'
import { makeSound, SOUNDS } from './sfx'
import { canRecord, record, saveSound } from './voice'
import { toXml } from './xml'
import { createClock, useSteadyAll, useTime } from './useTime'
import { useWorkspace } from './useWorkspace'
import { GUIDES, QUALITIES, setView, useView, viewSize } from './view'
import Workspace from './Workspace'

const NO_POINTS = []
const MAX_ZOOM = 400 // px por segundo
/** Minutos, segundos y fotogramas: 1:05:12. */
const timecode = (s, fps) => {
  const total = Math.floor(s * fps + 0.01)
  const [whole, rest] = [Math.floor(total / fps), Math.floor(total % fps)]
  return [Math.floor(whole / 60), ...[whole % 60, rest].map((n) => String(n).padStart(2, '0'))].join(':')
}
const minutes = (s) => `${Math.floor(s / 60)}:${(Math.floor(s * 10) / 10 % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`

/** Si el trabajo está guardado. */
function Saved({ unsaved, pending }) {
  const Shape = unsaved ? CloudOff : Check
  const text = unsaved ? 'Sin conexión: guardado en este ordenador' : pending ? 'Guardando…' : 'Guardado'
  return <span role="status" aria-label={text} title={text} className={`flex h-7 w-7 items-center justify-center max-lg:hidden ${unsaved ? 'text-[#ffd60a]' : pending ? 'animate-pulse text-foreground-secondary' : 'text-muted-foreground'}`}><Shape className="h-3.5 w-3.5" /></span>
}
/** El segundo actual. Va aparte para que solo se pinte esto mientras se reproduce. */
function Elapsed({ clock, fps }) {
  return <span className="text-[13px] font-semibold tabular-nums text-link">{useTime(clock, (t) => timecode(t, fps))}</span>
}

const MARK = 'Elementos copiados en Editeitor'
/** Por dónde vas dentro de los subproyectos, con el camino de vuelta. */
function Levels({ root, inside, onLeave, onRename }) {
  const last = root.media[inside.at(-1)]
  return (
    <nav aria-label="Subproyecto" className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border bg-link/10 px-3 text-[13px]">
      <button type="button" onClick={() => onLeave(inside.length - 1)} className="mr-1 flex h-7 items-center gap-1 rounded-full bg-link/20 pl-1.5 pr-3 text-link hover:bg-link/30"><ChevronLeft className="h-4 w-4" />Volver</button>
      {['Montaje principal', ...inside.slice(0, -1).map((key) => root.media[key].name)].map((label, depth) => <span key={depth} className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><button type="button" onClick={() => onLeave(depth)} className="truncate hover:text-foreground">{label}</button><ChevronRight className="h-3 w-3 shrink-0" /></span>)}
      <input key={`${inside.at(-1)}-${last.name}`} aria-label="Nombre del subproyecto" defaultValue={last.name} maxLength={60} onBlur={(e) => { const text = e.target.value.trim(); if (text && text !== last.name) onRename(text) }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="min-w-0 flex-1 rounded bg-transparent px-1 font-semibold outline-none focus:bg-background" />
    </nav>
  )
}

/** Botones que dependen de si hay un clip en el cabezal. */
function Under({ clock, places, children }) {
  return children(useTime(clock, (time) => places.some((p) => time > p.start && time < p.end)))
}

export default function Editor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { project: root, name, past, future, failed, unsaved, pending, edit: editRoot, undo, redo, endGroup, rename, reload, revision } = useProject(id)
  // Dentro de un subproyecto, todo el editor trabaja con él: `project` y `edit` son los suyos, y `root` es el de fuera.
  const [path, setPath] = useState([]) // subproyectos abiertos, del de fuera al de dentro
  const inside = useMemo(() => { const bad = path.findIndex((key) => root?.media[key]?.kind !== 'nest'); return bad < 0 ? path : path.slice(0, bad) }, [path, root])
  const top = inside.at(-1)
  const project = root && top ? innerOf(root, top) : root
  const edit = useCallback((change, key) => {
    if (!top) return editRoot(change, key)
    const after = editRoot((whole) => { const before = innerOf(whole, top); const next = settle(change(before), before); return next === before ? whole : putInner(whole, top, next) }, key)
    return after && innerOf(after, top)
  }, [editRoot, top])
  const canvas = useRef(null)
  const player = useRef(null)
  const inputs = { video: useRef(null), audio: useRef(null), lut: useRef(null), relink: useRef(null) }
  const [clock] = useState(createClock)
  const [playing, setPlaying] = useState(false)
  const [selected, setSelected] = useState([]) // ids elegidos
  const [tool, setTool] = useState('select') // 'select' (A) o 'cut' (B)
  const [magnet, setMagnet] = useState(true)
  const [wide, high] = FORMATS[root?.format] ?? [16, 9]
  const [masking, setMasking] = useState(null) // elemento del que se está ajustando la máscara
  const workspace = useWorkspace(high > wide)
  const viewer = useRef(null)
  const [px, setPx] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [needed, setNeeded] = useState([]) // originales que hacen falta para exportar
  const [tab, setTab] = useState('video') // pestaña del panel izquierdo
  const [section, setSection] = useState('image') // ajustes del clip
  const copied = useRef(null)
  const shared = useRef(false) // la copia también está anotada en el portapapeles
  const [folder, setFolder] = useState(null) // carpeta del proyecto (solo en el programa)
  const [files, setFiles] = useState([]) // lo que hay en esa carpeta
  const [others, setOthers] = useState([]) // importado de otros sitios
  const [, refresh] = useState(0)
  const maker = useCaptions(edit)

  const ready = Boolean(project)
  const duration = project ? durationOf(project) : 0
  const chosen = useMemo(() => {
    if (!project) return []
    return selected.map((key) => find(project, key)).filter(Boolean)
  }, [project, selected])
  const found = chosen.length === 1 ? chosen[0] : null
  // Puntos de animación elegidos en la línea de tiempo, y el ajuste que abren.
  const [points, setPoints] = useState(null) // { id, times }
  const picked = useMemo(() => (points && points.id === found?.item.id ? keyTimes(found.item).filter((t) => points.times.includes(t)) : NO_POINTS), [points, found])
  const [focus, setFocus] = useState(null) // { id, props }
  const point = useCallback((target, times, props) => {
    setPoints({ id: target, times })
    if (!props?.length) return
    setSection(props[0] === 'volume' ? 'sound' : 'image')
    openGroups(['Transformar', 'Movimiento', 'Ajustes de la máscara'])
    setFocus({ id: target, props })
  }, [])
  useEffect(() => {
    if (!focus) return undefined
    const frame = requestAnimationFrame(() => {
      const rows = [...document.querySelectorAll('[data-prop]')].filter((e) => e.dataset.prop.split(' ').some((p) => focus.props.includes(p))).map((e) => e.parentElement)
      rows[0]?.scrollIntoView({ block: 'nearest' })
      for (const row of rows) row.animate([{ boxShadow: '0 0 0 2px var(--color-link)', borderRadius: '10px' }, { boxShadow: '0 0 0 2px var(--color-link)', borderRadius: '10px', offset: 0.6 }, { boxShadow: '0 0 0 2px transparent', borderRadius: '10px' }], 1400)
      setFocus(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [focus])
  const [paint, setPaint] = useState(null) // brocha de «Quitar fondo», del clip `paint.id`
  const brush = paint && paint.id === found?.item.id ? paint : null
  const setBrush = (next) => setPaint(next && { ...next, id: found.item.id })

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

  const [sticking, setSticking] = useState(null) // { id, said, busy }: un texto o una capa que va a seguir algo
  async function stick(spot) {
    const target = sticking.id
    setSticking({ id: target, busy: true, said: 'Siguiendo…' })
    try {
      const [next, lost] = await followSpot(project, target, spot, clock.get(), false, (p) => setSticking((now) => now && { ...now, said: `Siguiendo… ${Math.round(p * 100)} %` }))
      const { keys, at, duration, in: from, out } = find(next, target).item
      edit((p) => (find(p, target) ? update(p, target, { keys, at, ...(duration !== undefined ? { duration } : { in: from, out }) }) : p))
      setSticking(null)
      if (lost !== null) setError(`Lo que sigue deja de verse en ${minutes(lost)}, así que solo dura mientras se ve.`)
    } catch (e) { console.error('Pegar:', e); setSticking({ id: target, busy: false, said: e.message }) }
  }
  const picking = usePick({ id, project, clock, edit, pause: () => player.current?.pause() })
  const marked = picking.pick?.id ?? (brush?.mask ? brush.id : undefined)
  // Mientras se elige qué recortar o se pinta su máscara, ese clip se ve entero.
  const watched = useMemo(() => (project && marked ? update(project, marked, { matte: undefined, person: undefined, mask: undefined }) : project), [project, marked])
  useEffect(() => { if (watched) player.current?.setProject(watched) }, [watched, ready])
  // Calidad de la vista previa y proxies.
  const view = useView()
  useEffect(() => {
    const now = player.current
    if (!now) return
    now.auto = view.quality === 'auto'
    now.resize(viewSize())
    now.cache.clear()
    if (now.project && !now.playing) now.seek(now.time)
  }, [view, ready])
  const mediaKey = project && Object.keys(project.media).join()
  const usedKey = root && Object.keys(usedMedia(root, true)).join()
  useEffect(() => { if (root) prepare(usedMedia(root, true)).catch((e) => console.error('Copias:', e)) }, [usedKey, files]) // eslint-disable-line react-hooks/exhaustive-deps

  // Carpeta del proyecto: se mira al abrir y al volver a la ventana.
  const rescan = useRef(null)
  useEffect(() => { if (disk) folderOf(id).then((path) => path && setFolder(path)) }, [id])
  useEffect(() => {
    if (!folder) return undefined
    const names = (list) => list.map((f) => f.id).join()
    rescan.current = () => scan(folder).then((next) => setFiles((now) => (names(now) === names(next) ? now : next))).catch((e) => console.error('Carpeta:', e))
    const again = () => rescan.current()
    again()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [folder])
  // La portada de la lista es lo último que se ha visto.
  useEffect(() => {
    if (!project || top) return undefined
    const timer = setInterval(() => {
      const view = canvas.current
      if (!view || !player.current?.drawn || player.current.playing) return
      clearInterval(timer)
      const small = Object.assign(document.createElement('canvas'), { width: 320, height: Math.round((320 * view.height) / view.width) })
      small.getContext('2d').drawImage(view, 0, 0, small.width, small.height)
      keepCover(id, small.toDataURL('image/jpeg', 0.75)).catch(() => {})
    }, 3000)
    return () => clearInterval(timer)
  }, [id, project, top])
  // El archivo del proyecto se guarda también en la carpeta.
  useEffect(() => {
    if (!folder || !root) return undefined
    const timer = setTimeout(() => {
      disk.saveProject(folder, name || 'Proyecto', { app: 'editator', id, name, rev: revision(), data: root }).catch((e) => { console.error('Archivo:', e); setError('No se ha podido guardar el proyecto en su carpeta.') })
    }, 1500)
    return () => clearTimeout(timer)
  }, [folder, id, name, revision, root])
  // Lo importado de fuera de la carpeta.
  useEffect(() => {
    if (!project) return undefined
    let alive = true
    const inFolder = new Set(files.map((f) => f.id))
    Promise.all(Object.entries(project.media).filter(([key, m]) => !inFolder.has(key) && m.kind !== 'nest').map(async ([key, { kind }]) => ({ id: key, kind, file: await original(key, kind) })))
      .then((list) => alive && setOthers(list.filter((o) => o.file)))
    return () => { alive = false }
  }, [mediaKey, files]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribe((_, value) => {
    refresh((n) => n + 1)
    if (value.ready && value.progress === undefined && !player.current?.playing) player.current?.seek(player.current.time)
  }), [])

  // La primera vez, el montaje entero cabe en pantalla.
  const fit = useCallback((length) => clamp((window.innerWidth - 190) / Math.max(length, 5), 4, 80), [])
  const scale = px ?? fit(duration)
  const zoomTo = useCallback((value) => setPx(clamp(value, 1.5, MAX_ZOOM)), [])

  const seek = useCallback((t, rough) => player.current?.seek(t, rough), [])
  const toggle = useCallback(() => { const p = player.current; if (p) { clearInterval(back.current); setPace(0); if (p.playing) p.pause(); else p.play() } }, [])
  /* J, K y L, como en los programas de montaje: L avanza y, si se repite, más deprisa; J retrocede; K para. */
  const [pace, setPace] = useState(0) // -4…4; 0: normal o parado
  const back = useRef(null)
  const shuttle = useCallback((way) => {
    const p = player.current
    if (!p) return
    clearInterval(back.current)
    const next = way === 0 ? 0 : Math.sign(pace) === way ? way * Math.min(4, Math.abs(pace) * 2) : way
    setPace(next)
    if (next <= 0) p.pause()
    if (next > 0) p.play(p.time, false, next)
    if (next < 0) {
      let from = performance.now()
      back.current = setInterval(() => {
        const now = performance.now()
        const at = p.time + ((now - from) / 1000) * next
        from = now
        p.seek(at, true)
        if (at <= 0) { clearInterval(back.current); setPace(0) }
      }, 50)
    }
  }, [pace])
  useEffect(() => { if (playing) return () => setPace((n) => (n > 0 ? 0 : n)); return undefined }, [playing])
  useEffect(() => () => clearInterval(back.current), [])
  /** Corta en el cabezal y sigue con la cámara `n`. */
  const swapCam = useCallback((n, whole) => edit((p) => switchCam(p, player.current.time, n, whole)), [edit])
  const select = useCallback((ids) => setSelected(withGroups(project, Array.isArray(ids) ? ids : ids ? [ids] : [])), [project])
  const group = useCallback((on) => edit((p) => setGroup(p, selected, on && selected.length > 1)), [edit, selected])
  // Copiar y pegar solo el aspecto.
  const look = useRef(null)
  const copyLook = useCallback(() => { if (chosen[0] && chosen[0].list !== 'captions') look.current = chosen[0] }, [chosen])
  const putLook = useCallback(() => { if (look.current) edit((p) => pasteLook(p, look.current, selected)) }, [edit, selected])
  /** Parte lo elegido o, si no hay nada, el clip que hay en el cabezal. */
  const cut = useCallback(() => edit((p) => (selected.length ? selected : [null]).reduce((next, key) => split(next, player.current.time, key), p)), [edit, selected])
  const side = useCallback((edge) => {
    edit((p) => cutSide(p, player.current.time, edge, selected))
  }, [edit, selected])
  const erase = useCallback(() => { if (picked.length) { edit((p) => replace(p, removeKeys(find(p, points.id).item, picked))); setPoints(null) } else if (selected.length) { edit((p) => compact(removeAll(p, selected))); setSelected([]) } }, [edit, picked, points, selected])
  const mark = useCallback(() => edit((p) => toggleMarker(p, player.current.time, selected.length === 1 && find(p, selected[0]) ? selected[0] : null)), [edit, selected])
  const everything = useCallback(() => setSelected([...project.clips, ...project.texts, ...project.overlays, ...project.effects, ...project.audio, ...project.captions].map((i) => i.id)), [project])

  const double = useCallback(() => {
    const copies = []
    edit((p) => selected.reduce((next, key) => { if (!find(next, key)) return next; const [after, copy] = duplicate(next, key); copies.push(copy); return ownNest(after, copy) }, p))
    if (copies.length) setSelected(copies)
  }, [edit, selected])
  const copyItem = useCallback(() => { if (!chosen.length) return
    copied.current = chosen
    shared.current = false
    // Se deja una marca en el portapapeles: si luego copias otra cosa fuera, se pega esa.
    navigator.clipboard?.writeText(MARK).then(() => { shared.current = true }, () => {})
  }, [chosen])
  const pasteItem = useCallback(() => {
    if (!copied.current) return
    const copies = []
    // Lo que va por tiempo conserva la distancia entre sí.
    const first = Math.min(...copied.current.map((c) => c.item.at))
    const now = player.current.time
    edit((p) => copied.current.reduce((next, { list, item }) => { const [after, copy] = paste(next, list, item, now + item.at - first); copies.push(copy); return ownNest(after, copy) }, p))
    setSelected(copies)
  }, [edit])
  const still = useCallback(() => edit((p) => freeze(p, player.current.time)), [edit])

  // Franja marcada (I y O), para pedirle algo a Pedrito o exportar solo ese trozo.
  const [range, setRange] = useState(null)
  const markRange = useCallback((edge) => setRange((now) => {
    const time = clock.get()
    const next = edge === 'in' ? [time, now && now[1] > time ? now[1] : Math.max(time + 0.1, duration)] : [now && now[0] < time ? now[0] : 0, time]
    return next[1] - next[0] > 0.05 ? next : null
  }), [clock, duration])
  const step = useCallback((way) => seek(player.current.time + way / (project?.fps ?? 30)), [project?.fps, seek])
  /** Al corte anterior o al siguiente. */
  const jump = useCallback((way) => {
    const now = player.current.time
    const cuts = [0, duration, ...['clips', 'overlays', 'texts', 'effects', 'audio'].flatMap((l) => project[l].flatMap((i) => [i.at, i.at + lengthOf(i)]))].sort((a, b) => a - b)
    const next = way > 0 ? cuts.find((t) => t > now + 0.02) : cuts.findLast((t) => t < now - 0.02)
    // De los que caen en el mismo fotograma, el último: donde empieza lo siguiente.
    if (next !== undefined) seek(cuts.findLast((t) => t < next + 0.02))
  }, [duration, project, seek])
  /** Borra lo elegido y arrima lo que venía detrás en la pista de vídeo. */
  const ripple = useCallback(() => {
    if (!selected.length) return
    edit((p) => rippleDelete(p, selected))
    setSelected([])
  }, [edit, selected])
  const landing = useRef(null) // dónde queda el cabezal al cambiar de nivel
  const visitLevel = useCallback((next, time) => { player.current.pause(); landing.current = time; setPath(next); setSelected([]); setRange(null); setPx(null) }, [])
  /** Entra en el subproyecto de un elemento. */
  const enter = useCallback((key) => {
    const place = placeOf(project, key)
    if (!place || !isNest(project, place.clip)) return
    const now = player.current.time
    visitLevel([...inside, place.clip.media], now >= place.start && now < place.end ? sourceAt(place, now) : place.clip.in)
  }, [inside, project, visitLevel])
  /** Vuelve a uno de los de fuera: 0 es el montaje principal. */
  const leave = useCallback((depth) => {
    const outer = depth ? innerOf(root, inside[depth - 1]) : root
    const place = [...layout(outer), ...outer.overlays.map((o) => placeOf(outer, o.id))].find((p) => p.clip.media === inside[depth])
    visitLevel(inside.slice(0, depth), place ? place.start + Math.max(0, (player.current.time - place.clip.in) / speedOf(place.clip)) : 0)
  }, [inside, root, visitLevel])
  const wrap = useCallback(() => {
    if (!selected.length) return
    let made = null
    edit((p) => { const [next, key] = nest(p, selected); made = key; return next })
    if (made) setSelected([made])
  }, [edit, selected])
  const unwrap = useCallback((key) => { let ids = []; edit((p) => { const [next, all] = unnest(p, key); ids = all; return next }); setSelected(ids) }, [edit])
  useEffect(() => { if (landing.current !== null && player.current && project) { player.current.seek(landing.current); landing.current = null } }, [project])
  const [help, setHelp] = useState(false)
  const paster = useRef(null)
  useEffect(() => {
    const onKey = (event) => {
      if (exporting || event.target.closest?.('input:not([type=range]), textarea, dialog')) return
      const key = event.key.toLowerCase()
      const command = event.ctrlKey || event.metaKey
      // Un texto marcado con el ratón se copia como en cualquier sitio, y lo que viene de fuera lo recoge `onPaste`.
      if (command && !event.altKey && ((key === 'c' && String(getSelection()).trim()) || (key === 'v' && (!copied.current || shared.current)))) return
      const actions = command && event.altKey ? { c: copyLook, v: putLook } : event.altKey ? { g: wrap } : command
        ? { g: () => group(!event.shiftKey), z: event.shiftKey ? redo : undo, y: redo, d: double, c: copyItem, v: pasteItem, b: cut, a: everything }
        : { ' ': toggle, j: () => shuttle(-1), k: () => shuttle(0), l: () => shuttle(1), s: cut, a: () => setTool('select'), b: () => setTool('cut'), m: mark, q: () => side('in'), w: () => side('out'), i: () => markRange('in'), o: () => markRange('out'), home: () => seek(0), end: () => seek(duration), escape: () => { setTool('select'); if (picked.length) setPoints(null); else setSelected([]) }, delete: event.shiftKey ? ripple : erase, backspace: event.shiftKey ? ripple : erase, '?': () => setHelp(true), ...(event.shiftKey && { z: () => setPx(null) }), ...(event.target.type !== 'range' && { arrowleft: () => step(-1), arrowright: () => step(1), arrowup: () => jump(-1), arrowdown: () => jump(1) }) }
      if (/^[1-9]$/.test(key) && !command && !event.altKey && player.current && camAt(project, player.current.time)) { event.preventDefault(); swapCam(Number(key)); return }
      if (!actions[key]) return
      event.preventDefault()
      actions[key]()
    }
    /** Pegar algo copiado en otro programa: un texto se pone en el vídeo; una foto o un archivo se añade. */
    const onPaste = (event) => {
      if (exporting || event.target.closest?.('input, textarea, dialog')) return
      const text = event.clipboardData.getData('text/plain').trim()
      if (text === MARK) pasteItem()
      else if (event.clipboardData.files.length) paster.current.files(event.clipboardData)
      else if (text) paster.current.text(text.slice(0, 500))
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste) }
  }, [project, swapCam, markRange, wrap, copyLook, group, putLook, copyItem, cut, double, duration, erase, everything, exporting, mark, pasteItem, picked, jump, redo, ripple, seek, shuttle, side, step, toggle, undo])

  /** `place`: dónde se suelta ({ time, index, track, over, main }); por defecto, en el cabezal. */
  async function add(picked, place, take) {
    if (!picked.length) return
    setBusy(true)
    setError('')
    try {
      const items = await importFiles(picked)
      if (items.bad) setError(items.bad)
      const at = { time: player.current.time, ...place }
      // El primer vídeo decide si el proyecto es vertical u horizontal.
      const first = !project.clips.length && items.find((i) => i.kind === 'video')
      edit((p) => addMedia(first ? { ...p, format: first.width > first.height ? '16:9' : '9:16' } : p, take ? items.map((i) => ({ ...i, take })) : items, at))
      if (first) setPx(null)
    } catch (e) {
      console.error('Añadir:', e)
      setError(e.message || 'No se ha podido abrir el archivo.')
    } finally {
      setBusy(false)
    }
  }

  // Un archivo de «Medios» que se está viendo, sin ponerlo en el montaje. Al elegir algo del montaje se quita.
  const [peeked, setPeeked] = useState(null) // { item, selected }
  const peek = peeked?.selected === selected ? peeked.item : null
  const marks = useRef(new Map()) // archivo → el trozo que se le ha marcado: { in, out }
  const peekAt = (item) => { if (peek?.id === item.id) return; player.current?.pause(); setPeeked({ item, selected }) }
  const hidePeek = peek ? () => setPeeked(null) : undefined
  /** Pone un archivo en el montaje: si se está viendo y tiene un trozo marcado, solo ese trozo. */
  const place = (item, where) => add([{ file: item.file }], where, peek?.id === item.id ? marks.current.get(item.id) : undefined)

  // Soltar un archivo fuera de sitio no debe sacar del editor.
  useEffect(() => {
    const hold = (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault() }
    window.addEventListener('dragover', hold)
    window.addEventListener('drop', hold)
    return () => { window.removeEventListener('dragover', hold); window.removeEventListener('drop', hold) }
  }, [])

  const [common, setCommon] = useState([]) // archivos para todos los proyectos
  useEffect(() => { commonFiles().then(setCommon) }, [])
  const available = useMemo(() => [...new Map([...common.filter((f) => !f.file.missing), ...others, ...files].map((f) => [f.id, f])).values()], [common, files, others])
  const { said, visit, byHand } = useRemote({ id, project, name, files: available, folder, edit, maker, tools: { root, editRoot, undo, redo, rename, rescan } })

  // Chat con Pedrito
  const [chatting, setChatting] = useState(false)
  const [ask, setAsk] = useState('') // con qué se abre el mensaje
  const liveRoot = useRef(null)
  useEffect(() => { liveRoot.current = root })
  const [styling, setStyling] = useState(false)
  const chat = useChat(id, name, () => [
    `Proyecto «${name}», cabezal en ${clock.get().toFixed(2)} s.`,
    selected.length ? `Elegido: ${selected.join(', ')}.` : '',
    range ? `Franja marcada: de ${range[0].toFixed(2)} a ${range[1].toFixed(2)} s.` : '',
  ].filter(Boolean).join(' '), () => liveRoot.current)
  const jobs = useJobs(id)
  const openChat = () => { if (!chatting) chat.check(); setChatting(!chatting) }
  // Versión nueva de la web, lista para usar.
  const [fresh, setFresh] = useState(Boolean(window.newVersion))
  useEffect(() => { const show = () => setFresh(true); window.addEventListener('version-nueva', show); return () => window.removeEventListener('version-nueva', show) }, [])

  // Voz en off: se ve el montaje sin sonido mientras hablas.
  const [recording, setRecording] = useState(null) // { from, session }
  async function voice() {
    setError('')
    try {
      if (!recording) {
        const session = await record()
        const from = clock.get()
        setRecording({ from, session })
        if (duration - from > 0.1) player.current.play(from, true)
        return
      }
      setRecording(null)
      player.current.pause()
      const sound = recording.session.stop()
      if (sound.duration < 0.3) return
      const items = await importFiles([{ file: await saveSound(sound, folder) }])
      edit((p) => addMedia(p, items, { time: recording.from }))
    } catch (e) {
      console.error('Voz en off:', e)
      setError(e.name === 'NotAllowedError' ? 'No hay permiso para usar el micrófono. Revísalo en Windows: Configuración → Privacidad y seguridad → Micrófono.' : e.name === 'NotFoundError' ? 'No hay ningún micrófono conectado.' : e.message || 'No se ha podido grabar.')
    }
  }

  /* Sacar el proyecto de aquí */
  const payload = () => ({ app: 'editator', id: crypto.randomUUID(), name, data: root })
  function download(text, file, type) {
    const url = URL.createObjectURL(new Blob([text], { type }))
    Object.assign(document.createElement('a'), { href: url, download: file }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  const fileName = () => (name || 'Proyecto').replace(/[\\/:*?"<>|]/g, ' ').trim()
  const pathsNeeded = async () => {
    const list = await Promise.all(Object.entries(usedMedia(root)).map(async ([key, m]) => [key, m, await original(key, m.kind)]))
    const lost = list.find(([, , file]) => !file?.path)
    if (lost) throw new Error(`Falta el archivo ${lost[1].name}.`)
    return new Map(list.map(([key, , file]) => [key, file.path]))
  }
  async function pack() {
    setBusy(true)
    setError('')
    const off = disk.onPacking(({ done, total }) => setPacking(`Copiando archivos: ${done + 1} de ${total}`))
    try {
      const paths = await pathsNeeded()
      const file = await disk.exportProject(name || 'Proyecto', payload(), [...new Set(paths.values())])
      if (file) disk.show(file)
    } catch (e) {
      console.error('Exportar proyecto:', e)
      setError(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    } finally {
      off()
      setPacking('')
      setBusy(false)
    }
  }
  const [drive, setDrive] = useState(null) // carpeta de Google Drive
  const [machine, setMachine] = useState(null)
  useEffect(() => { if (canChat) { disk.driveFolder().then(setDrive); disk.machine().then(setMachine, () => {}) } }, [])
  const [packing, setPacking] = useState('')
  async function saveXml() {
    try { const paths = await pathsNeeded(); download(toXml(flatten(root), name, (key) => paths.get(key)), `${fileName()}.xml`, 'application/xml') } catch (e) { setError(e.message) }
  }

  /** Pone una LUT; `lut`: '' para quitarla o 'import' para elegir un archivo. `person`: a lo recortado, no al clip. */
  const target = useRef(null)
  const withLut = (p, { clip, person }, items, key) => { const lut = key ? { id: key, amount: 1 } : undefined; return update(importMedia(p, items), clip, person ? { person: { ...find(p, clip).item.person, lut } } : { lut }) }
  async function chooseLut(clip, lut, person = false) {
    const put = (key, items = []) => edit((p) => withLut(p, { clip, person }, items, key))
    try {
      if (lut === 'import') {
        target.current = { clip, person }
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
    if (items.length) edit((p) => withLut(p, target.current, items, items[0].id))
  }

  /** Cambia el archivo de un clip por otro. */
  async function swap(key) {
    if (!canPick()) { setError('Para cambiar un archivo hace falta el programa o Chrome en un ordenador.'); return }
    try {
      const picked = await pick('video', folder)
      if (!picked.length) return
      const [item] = await importFiles(picked.slice(0, 1))
      const { item: old } = find(project, key)
      if (item.kind !== project.media[old.media].kind) throw new Error('Tiene que ser del mismo tipo: un vídeo por un vídeo, o una foto por una foto.')
      edit((p) => swapMedia(p, key, item))
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'No se ha podido abrir el archivo.')
    }
  }

  /** Guarda lo que se ve como foto, a tamaño completo. */
  async function snap() {
    setBusy(true)
    setError('')
    try {
      const time = Math.min(clock.get(), Math.max(0, duration - 0.03))
      const url = URL.createObjectURL(await exportStill(project, time))
      Object.assign(document.createElement('a'), { href: url, download: `${(name || 'Fotograma').replace(/[\\/:*?"<>|]/g, ' ')} ${minutes(time).replace(':', '-').replace(',', '-')}.png` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      console.error('Fotograma:', e)
      setError(e.message || 'No se ha podido guardar el fotograma.')
    } finally {
      setBusy(false)
    }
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
      if (items.bad) setError(items.bad)
      edit((p) => importMedia(p, items))
    } catch (e) {
      console.error('Importar:', e)
      setError(e.message || 'No se ha podido abrir el archivo.')
    } finally {
      setBusy(false)
    }
  }
  /** `shared`: a los archivos comunes, sin meterlo en este proyecto. */
  async function importFrom(kind, shared) {
    if (!canPick()) { inputs[kind].current.click(); return }
    try {
      const picked = await pick(kind, folder)
      if (!shared) { await bring(picked); return }
      for (const { id, kind: type } of await importFiles(picked)) setCommon(await toggleCommon({ id, kind: type, file: await original(id, type) }))
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'No se ha podido abrir el archivo.')
    }
  }
  /** Archivos arrastrados desde Windows: a la línea de tiempo si hay `place`; si no, al panel. */
  async function dropFiles(data, place) {
    try {
      const picked = await dropped(data)
      if (!picked.length) setError('Ahí no hay vídeos, fotos ni sonidos que se puedan abrir.')
      else await (place ? add(picked, place) : bring(picked))
    } catch (e) {
      console.error('Soltar:', e)
      setError('No se han podido abrir esos archivos.')
    }
  }
  async function chooseFolder(start) {
    const path = await disk.pickFolder(typeof start === 'string' ? start : folder)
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

  // Al volver al programa, y si algo no se deja leer, se mira si los archivos siguen en su sitio.
  const media = project?.media
  useEffect(() => {
    if (!media || !disk) return undefined
    let last = 0
    const look = () => { if (document.hidden || performance.now() - last < 4000) return; last = performance.now(); lookAgain(media).catch((e) => console.warn('Archivos:', e)) }
    window.addEventListener('focus', look)
    window.addEventListener('archivo-ilegible', look)
    return () => { window.removeEventListener('focus', look); window.removeEventListener('archivo-ilegible', look) }
  }, [media])

  const gone = project ? [...new Set([...Object.keys(project.media).filter((m) => statusOf(m)?.missing), ...needed])].filter((m) => usedMedia(root)[m]).join('\n') : ''
  const missing = useMemo(() => (gone ? gone.split('\n') : []), [gone])
  const locked = missing.some((m) => statusOf(m)?.locked)
  const proxies = proxiesOf(project?.media ?? {})

  /** Pulsar en el visor elige lo que hay ahí, y en el mismo gesto se puede mover. Devuelve si ha cambiado lo elegido. */
  function grab(event) {
    const box = canvas.current.getBoundingClientRect()
    const hit = pickAt(project, clock.get(), (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    if (hit && hit === found?.item.id) return false
    const { pointerId, clientX, clientY } = event
    flushSync(() => setSelected(hit ? [hit] : []))
    if (hit) viewer.current.querySelector('[aria-label="Mover"]')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId, clientX, clientY }))
    return true
  }

  const ratio = useMemo(() => (project ? FORMATS[project.format] : [9, 16]), [project])
  const places = useMemo(() => (project ? layout(project) : []), [project])
  // Lo que recibe la línea de tiempo no cambia si no cambia el montaje.
  const steady = useSteadyAll({
    open: enter,
    menu: (key) => contextMenu(key),
    media: (mediaId, where) => { const item = available.find((f) => f.id === mediaId); if (item) place(item, where) },
    files: dropFiles, item: (...args) => dropItem(...args),
    joint: (clipId) => { setSelected([clipId]); setTab('transition') },
    transition: (clipId) => { setSelected([clipId]); setSection('image') },
  })

  const used = useMemo(() => new Set(project ? Object.keys(usedMedia(project)) : []), [project])
  const saveName = () => { if (name.trim()) renameProject(id, name.trim()).catch(() => setError('No se ha podido guardar el nombre.')) }
  useEffect(() => { paster.current = { files: (data) => dropFiles(data, {}), text: (text) => { const [next, key] = addText(project, clock.get(), { text }); edit(() => next); setSelected([key]) } } })
  const newText = (style) => { const [next, textId] = addText(project, clock.get(), TEXT_STYLES.find((t) => t.id === style)?.values); edit(() => next); setSelected([textId]) }
  const [naming, setNaming] = useState(null) // lo que se va a guardar como preajuste
  /** Un preajuste de texto crea un texto; uno de aspecto se pone en lo elegido. */
  function applyPreset(id) {
    const preset = presetsNow().find((p) => p.id === id)
    if (!preset) return
    if (preset.list === 'texts') { const [next, key] = addText(project, clock.get(), preset.item); edit(() => next); setSelected([key]); return }
    if (!selected.length) { setError('Elige antes a qué clip se lo pones.'); return }
    edit((p) => pasteLook(p, preset, selected))
  }
  const newShapeHere = (kind) => { const [next, key] = addText(project, clock.get(), newShape(kind)); edit(() => next); setSelected([key]) }
  const newSticker = (text) => { const [next, textId] = addText(project, clock.get(), { text, ...STICKER }); edit(() => next); setSelected([textId]) }
  /** Al centro y recto: lo elegido o, si no hay nada, el clip que se está viendo. */
  function recenter(key) {
    const now = clock.get()
    const target = key ?? (found && (['clips', 'overlays', 'texts'].includes(found.list) || found.item.type === 'zone') ? found.item.id : places.findLast((p) => now >= p.start && now < p.end)?.clip.id)
    if (target) edit((p) => resetPlace(p, target, now))
  }
  const newEffect = (type) => { const [next, effectId] = addEffect(project, type, clock.get()); edit(() => next); setSelected([effectId]) }
  const newFilter = (id) => { const [next, filterId] = addEffect(project, 'filter', clock.get(), { filter: { id, amount: 1 } }); edit(() => next); setSelected([filterId]) }
  /** Un efecto de sonido de los del programa. La primera vez se guarda en la carpeta del proyecto. */
  async function newSound(id, time = clock.get()) {
    setError('')
    try {
      if (id.includes('/')) { // de la galería
        setBusy(true)
        const item = Object.values(await gallery()).flat().find((s) => s.f === id)
        const items = await importFiles([{ file: await takeSound(item, folder) }])
        edit((p) => addMedia(p, items, { time }))
        return
      }
      const file = `Efecto - ${SOUNDS.find((s) => s.id === id).label}`
      const known = Object.entries(project.media).find(([, m]) => m.name === `${file}.wav`)
      const items = known ? [{ id: known[0], ...known[1] }] : await importFiles([{ file: await saveSound(await makeSound(id), folder, file) }])
      edit((p) => addMedia(p, items, { time }))
    } catch (e) {
      console.error('Efecto de sonido:', e)
      setError(e.message || 'No se ha podido añadir el sonido.')
    } finally {
      setBusy(false)
    }
  }
  /** Una toma del banco: se baja a la carpeta del proyecto y se pone en el montaje. */
  async function newStock(id, say, time) {
    setError('')
    try {
      await add([{ file: await takeStock(stockOf(id), folder, { short: project.short, say }) }], time === undefined ? undefined : { time })
      await rescan.current?.()
    } catch (e) {
      console.error('Stock:', e)
      setError(e.message || 'No se ha podido bajar.')
    }
  }
  /** Algo de un panel, soltado en la línea de tiempo. */
  function dropItem({ kind, id }, { time, joint, clip }) {
    if (clip) { edit((p) => dress(p, clip, kind, id)); setSelected([clip]); setSection(kind === 'filter' ? 'color' : 'fx'); return }
    if (kind === 'sound') { newSound(id, time); return }
    if (kind === 'stock') { setBusy(true); newStock(id, undefined, time).finally(() => setBusy(false)); return }
    if (kind === 'transition') { edit((p) => setTransition(p, id, time, joint)); setSelected([joint]); setSection('image'); return }
    const [next, key] = kind === 'filter' ? addEffect(project, 'filter', time, { filter: { id, amount: 1 } })
      : kind === 'effect' ? addEffect(project, id, time)
        : addText(project, time, kind === 'shape' ? newShape(id) : kind === 'sticker' ? { text: id, ...STICKER } : TEXT_STYLES.find((t) => t.id === id)?.values)
    edit(() => next)
    setSelected([key])
  }
  const allLuts = [...new Map([...files.filter((f) => f.kind === 'lut').map((f) => [f.id, { id: f.id, name: f.file.name }]), ...Object.entries(project?.media ?? {}).filter(([, m]) => m.kind === 'lut').map(([key, m]) => [key, { id: key, name: m.name }])]).values()]

  // Las muestras de filtros y transiciones se hacen con el clip elegido y otro distinto.
  const sampled = project && (() => {
    const seen = (c) => c && ['video', 'image'].includes(project.media[c.media]?.kind)
    const shot = (c) => ({ id: c.media, kind: project.media[c.media].kind, time: Math.round(((c.in ?? 0) + (c.out ?? c.in ?? 0)) / 2) })
    const first = seen(found?.item) ? found.item : project.clips.find(seen)
    const other = first && project.clips.find((c) => seen(c) && c.media !== first.media)
    const loose = available.filter((f) => f.kind === 'video').map((f) => ({ id: f.id, kind: 'video', time: 1 }))
    return JSON.stringify([...(first ? [shot(first)] : []), ...(other ? [shot(other)] : []), ...loose.filter((l) => l.id !== first?.media)].slice(0, 2))
  })()
  useEffect(() => { if (sampled) setShots(JSON.parse(sampled)) }, [sampled])

  /** Acciones del botón derecho en la línea de tiempo. */
  function contextMenu(key) {
    const target = key && find(project, key)
    const paste = { label: 'Pegar', icon: ClipboardPaste, hint: 'Ctrl+V', disabled: !copied.current, onClick: pasteItem }
    const strip = [{ label: 'Marcar inicio de la franja', hint: 'I', onClick: () => markRange('in') }, { label: 'Marcar final de la franja', hint: 'O', onClick: () => markRange('out') }, ...(range ? [{ label: 'Sacar un corto vertical de la franja', icon: Smartphone, disabled: busy, onClick: () => shortFrom(...range) }, { label: 'Quitar la franja', icon: X, onClick: () => setRange(null) }] : [])]
    if (!target) return [paste, null, { label: 'Poner un marcador', icon: Bookmark, hint: 'M', onClick: mark }, { label: 'Juntar los clips', icon: FoldHorizontal, onClick: () => edit(closeGaps) }, { label: 'Ordenar por fecha de grabación', icon: CalendarClock, disabled: busy || project.clips.length < 2, onClick: () => run({ op: 'ordenar', por: 'fecha' }) }, { label: 'Repasar el montaje', icon: ListChecks, disabled: !project.clips.length, onClick: () => setReviewing(true) }, null, ...strip]
    const { list, item } = target
    const kind = project.media[item.media]?.kind
    const moving = kind === 'video' && !item.hold
    return [
      ...(kind === 'nest' ? [{ label: 'Abrir el subproyecto', icon: FolderOpen, hint: 'Doble clic', onClick: () => enter(key) }, { label: 'Deshacer el subproyecto', icon: Ungroup, onClick: () => unwrap(key) }, null] : []),
      { label: 'Cortar aquí', icon: Scissors, hint: 'S', onClick: cut }, { label: 'Copiar', icon: Copy, hint: 'Ctrl+C', onClick: copyItem }, paste, { label: 'Duplicar', icon: Copy, hint: 'Ctrl+D', onClick: double }, null,
      { label: 'Copiar el aspecto', icon: Paintbrush, hint: 'Ctrl+Alt+C', onClick: copyLook }, { label: 'Pegar el aspecto', icon: Paintbrush, hint: 'Ctrl+Alt+V', disabled: !look.current, onClick: putLook },
      ...(list !== 'captions' && !item.shape && !isSticker(item) ? [{ label: 'Guardar como preajuste…', icon: Bookmark, onClick: () => setNaming(target) }] : []),
      ...(moving || list === 'clips' ? [null] : []),
      ...(list === 'clips' && moving ? [{ label: 'Separar el audio', icon: AudioLines, onClick: () => edit((p) => detachAudio(p, key)) }] : []),
      ...(moving ? [{ label: item.reverse ? 'Quitar la marcha atrás' : 'Marcha atrás', icon: Rewind, onClick: () => edit((p) => update(p, key, { reverse: item.reverse ? undefined : true })) }] : []),
      ...(list === 'clips' ? [{ label: 'Poner encima', icon: Layers, onClick: () => edit((p) => toOverlay(p, key)) }] : list === 'overlays' ? [{ label: 'Pasar al montaje', icon: Layers, onClick: () => edit((p) => toClip(p, key)) }] : []),
      ...(['clips', 'overlays', 'texts'].includes(list) ? [{ label: 'Restablecer la posición', icon: RotateCcw, onClick: () => recenter(key) }] : []),
      ...(list === 'clips' ? [{ label: 'Capítulo antes de este clip', icon: Clapperboard, onClick: () => { const [next, [title]] = addChapter(project, key, 'Capítulo', { small: '10:20' }); edit(() => next); setSelected([title]) } }] : []),
      ...(kind === 'image' ? [{ label: selected.length > 1 ? 'Dar movimiento a las fotos' : 'Dar movimiento a la foto', icon: Clapperboard, onClick: () => edit((p) => liven(p, selected.includes(key) ? selected : [key])[0]) }, ...(disk?.version ? [{ label: 'Dar profundidad', icon: Layers, disabled: busy, onClick: () => run({ op: 'profundidad', id: key }) }] : [])] : []),
      ...(list === 'clips' && moving && disk?.version ? [{ label: 'Congelar y hacer pegatina', icon: Sticker, disabled: busy, onClick: () => run({ op: 'presentar', tiempo: clock.get() }) }] : []),
      ...(list === 'clips' && moving ? [{ label: 'Partir en 2 golpes', icon: Zap, onClick: () => bursts(key, 2) }, { label: 'Partir en 4 golpes', icon: Zap, onClick: () => bursts(key, 4) }] : []),
      ...(kind === 'nest' && selected.length < 2 ? [] : [{ label: 'Crear subproyecto', icon: Boxes, hint: 'Alt+G', onClick: wrap }]),
      ...(videosChosen.length > 1 ? [{ label: 'Crear multicámara', icon: Boxes, disabled: busy, onClick: () => multicam(videosChosen, chosen.some((c) => c.list === 'audio') ? [...new Set(chosen.filter((c) => c.list === 'audio').map((c) => c.item.media))] : null) }] : []),
      ...(pairable ? [{ label: 'Sincronizar vídeo y audio', icon: AudioLines, disabled: busy, onClick: pairUp }] : []),
      ...(selected.length > 1 ? [{ label: 'Agrupar', icon: Group, hint: 'Ctrl+G', onClick: () => group(true) }] : []), ...(item.group ? [{ label: 'Desagrupar', icon: Ungroup, hint: 'Ctrl+Mayús+G', onClick: () => group(false) }] : []),
      null, ...strip, null, { label: 'Borrar', icon: Trash2, hint: 'Supr', onClick: erase },
    ]
  }

  /** Casa los vídeos y los audios elegidos, escuchándolos, y deja cada pareja en un subproyecto. */
  async function pairUp() {
    const [videos, audios] = [chosen.filter((c) => c.list !== 'audio'), chosen.filter((c) => c.list === 'audio')].map((list) => [...new Set(list.map((c) => c.item.media))].map((key) => ({ id: key, kind: project.media[key].kind, name: project.media[key].name })))
    setBusy(true)
    setError('')
    try {
      const { parejas } = await sync(videos, audios, (text, p) => setPacking(`${text} · ${Math.round(p * 100)} %`))
      if (!parejas.length) throw new Error('No he encontrado el mismo sonido en el vídeo y en el audio elegidos.')
      const next = await placePairs(project, [...new Set(parejas.map((p) => p.video))], (p, key) => ({ id: key, ...p.media[key] }))
      const used = new Set(parejas.map((p) => p.audio))
      edit(() => removeAll(next, chosen.filter((c) => c.list === 'audio' && used.has(c.item.media)).map((c) => c.item.id)))
    } catch (e) {
      console.error('Sincronizar:', e)
      setError(e.message)
    } finally {
      setPacking('')
      setBusy(false)
    }
  }
  /** Junta varias cámaras que grabaron lo mismo. `videos`: ids de archivos; el sonido se busca también en las grabaciones de audio. */
  async function multicam(videos, audios = null) {
    setBusy(true)
    setError('')
    try {
      const known = (key) => { const f = available.find((x) => x.id === key); return f ? { id: key, kind: f.kind, name: f.file.name } : { id: key, kind: project.media[key].kind, name: project.media[key].name } }
      const sounds = (audios ?? available.filter((f) => f.kind === 'audio' && !/^(Música|Efecto|Voz) - /.test(f.file.name) && !common.some((c) => c.id === f.id)).map((f) => f.id)).map(known)
      const items = await itemsOf([...videos, ...sounds.map((s) => s.id)])
      const ready = importMedia(project, items)
      const found = await lineUp(ready, videos.map(known), sounds, (text, p) => setPacking(`${text} · ${Math.round(p * 100)} %`))
      let made = null
      edit((p) => {
        // Si las cámaras ya estaban en el montaje, el multicámara ocupa su sitio.
        const old = [...p.clips, ...p.overlays, ...p.audio].filter((c) => selected.includes(c.id) && (found.cams.some((x) => x.id === c.media) || c.media === found.sound))
        const [next, key] = makeMulticam(importMedia(removeAll(p, old.map((c) => c.id)), items), found, old.length ? Math.min(...old.map((c) => c.at)) : clipsEnd(p))
        made = key
        return next
      })
      setSelected([made])
      seek(placeOf(liveProject.current, made)?.start ?? 0)
      if (found.lost.length) setError(`Se han quedado fuera porque no suenan igual: ${found.lost.map((v) => v.name).join(', ')}.`)
    } catch (e) {
      console.error('Multicámara:', e)
      setError(e.message)
    } finally {
      setPacking('')
      setBusy(false)
    }
  }
  /** Los archivos `ids`, listos para meterlos en el proyecto. */
  async function itemsOf(ids) {
    const fresh = ids.filter((key) => !project.media[key]).map((key) => available.find((f) => f.id === key))
    return importFiles(fresh.map(({ file }) => ({ file })))
  }
  /** Lo mismo que usa Pedrito, desde un botón. */
  async function run(...operations) {
    setBusy(true)
    setError('')
    try {
      if (operations.some((o) => Object.hasOwn(SOLO, o.op))) {
        if (!byHand.current) throw new Error('Para esto hace falta el programa Editeitor.')
        await byHand.current(operations)
        return
      }
      const next = await operate(project, operations, available)
      if (liveProject.current !== project) throw new Error('El montaje ha cambiado mientras tanto. Prueba otra vez.')
      edit(() => next)
    } catch (e) {
      if (e.name === 'AbortError') return
      console.error('Operación:', e)
      setError(e.message.replace(/^Operación \d+ \([^)]*\): (.)/, (_, c) => c.toUpperCase()).replace(' No se ha cambiado nada.', ''))
    } finally { setBusy(false) }
  }
  /** Un proyecto nuevo, en vertical, con ese trozo. */
  async function shortFrom(from, to) {
    setBusy(true)
    setError('')
    try {
      const made = await makeShort(project, { from: Math.max(0, from), to, name: `${name} - corto`.slice(0, 80), folder })
      navigate(`/video/${made.id}`)
    } catch (e) { console.error('Corto:', e); setError(e.message) } finally { setBusy(false) }
  }
  function withMusic(make) {
    const music = mainMusic(project)
    if (music) run(make(music))
    else setError('Pon antes una canción en el montaje.')
  }
  /** La misma toma a golpes, saltando hacia delante. */
  const bursts = (key, times) => burst(project, key, times).then((next) => edit(() => next)).catch((e) => setError(`No se puede: ${e.message}.`))
  /** Los segundos que duran unos golpes de la canción; sin ella, `rest`. */
  const beatsLast = async (n, rest) => { const beat = mainMusic(project) ? (await hitTimes(project).catch(() => null))?.dura_un_golpe : null; return beat ? beat * n : rest }
  /** El segundo de los elegidos, por ventanas sobre el primero. */
  async function windows([under, inside]) {
    const [one, all] = [await beatsLast(1, 0.4), await beatsLast(4, 1.8)]
    const at = clock.get()
    const r = (v) => Math.round(v * 1000) / 1000
    run({ op: 'anadir', archivo: under, tiempo: r(at), valores: { in: 0, out: r(all), volume: 0 } }, { op: 'ventanas', archivo: inside, tiempo: r(at + one), duracion: r(all - one), cuantas: 3 })
  }
  /** Una foto en cada golpe; sin música, tres por segundo. */
  async function collage(ids) {
    const beat = mainMusic(project) ? (await hitTimes(project).catch(() => null))?.dura_un_golpe : null
    const every = Math.round((beat ?? 0.4) * 1000) / 1000
    const at = Math.round(clock.get() * 1000) / 1000
    run({ op: 'collage', archivos: ids, tiempo: at, cada: every, hasta: Math.round((at + every * (ids.length + 3)) * 1000) / 1000 })
  }
  /** Seis golpes de la canción, que es lo que suele durar; sin música, tres segundos. Si algún vídeo es más corto, lo que dure. */
  async function bands(ids) {
    const beat = mainMusic(project) ? (await hitTimes(project).catch(() => null))?.dura_un_golpe : null
    const items = await itemsOf(ids).catch(() => [])
    const most = Math.min(...ids.map((key) => (project.media[key] ?? items.find((i) => i.id === key))).filter((m) => m?.kind === 'video').map((m) => m.duration))
    run({ op: 'bandas', archivos: ids, tiempo: clock.get(), duracion: Math.round(Math.max(0.3, Math.min(most, beat ? beat * 6 : 3)) * 1000) / 1000 })
  }
  const [reviewing, setReviewing] = useState(false)
  const [copying, setCopying] = useState(false) // «Replicar un vídeo» abierto
  async function replica({ ref, takes, sound, color }, onProgress) {
    const items = await itemsOf([ref, ...takes])
    const ready = importMedia(project, items)
    const get = (key) => ({ id: key, ...ready.media[key] })
    const start = ready.clips.length ? ready : { ...ready, format: ready.media[ref].width > ready.media[ref].height ? '16:9' : '9:16' }
    const [next, report] = await replicate(start, get(ref), takes.map(get), { sound, color, onProgress })
    edit(() => next)
    setPx(null)
    seek(report.desde)
    replicaOf.current = { name: ready.media[ref].name, from: report.desde }
    return report
  }
  const replicaOf = useRef(null)
  /** Lo que ha leído el narrador, en el cabezal. `at`: si va con un texto, donde empieza él. */
  async function narrate({ file, lines }, { captions }, at = clock.get()) {
    const items = await importFiles([{ file }])
    edit((p) => { const next = addMedia(p, items, { time: at }); return captions ? addCaptions(next, captionsOf(lines, at)) : next })
  }
  const liveProject = useRef(null)
  useEffect(() => { liveProject.current = project })
  const videosChosen = [...new Set(chosen.filter((c) => c.list !== 'audio' && project?.media[c.item.media]?.kind === 'video' && !c.item.hold).map((c) => c.item.media))]

  const pairable = chosen.some((c) => c.list === 'audio') && chosen.some((c) => c.list !== 'audio' && project.media[c.item.media]?.kind === 'video' && !c.item.hold) && chosen.every((c) => c.list === 'audio' || project.media[c.item.media]?.kind === 'video')

  const masked = Boolean(found?.item.mask) && masking === found.item.id

  const panels = project && {
    media: {
      title: 'Medios',
      className: 'max-lg:hidden',
      bar: <MediaTabs tab={tab} onTab={setTab} />,
      body: (
        <MediaPanel
          project={root}
          onShelf={editRoot}
          files={[...new Map([...others, ...files].map((f) => [f.id, f])).values()]}
          common={common}
          onCommon={(item) => toggleCommon(item).then(setCommon).catch(() => setError('No se ha podido guardar en comunes.'))}
          folder={folder}
          canFolder={Boolean(disk)}
          used={used}
          proxyOf={(key) => { const s = statusOf(key); return s?.ready === 'copy' ? 1 : s?.progress }}
          busy={busy}
          onFolder={chooseFolder}
          onPick={importFrom}
          onDropFiles={dropFiles}
          onAdd={(item) => { place(item); setPeeked(null) }}
          onPeek={peekAt}
          onText={newText}
          onTransition={(type) => edit((p) => setTransition(p, type, clock.get(), selected[0]))}
          onFilter={newFilter}
          onEffect={newEffect}
          onSticker={newSticker}
          onShape={newShapeHere}
          onSound={(sound) => newSound(sound)}
          onStock={newStock}
          onPreset={applyPreset}
          onMulticam={multicam}
          onBands={bands}
          onCollage={collage}
          onDrawing={(drawing, key) => edit((p) => ({ ...p, drawing }), key)}
          onOwnDoodle={({ id: _, at, keys, group, ...item }) => { const [next, key] = addText(project, clock.get(), item); edit(() => next); setSelected([key]) }} // eslint-disable-line no-unused-vars
          onWindows={windows}
          onBeat={(ids, cada, golpes) => withMusic((music) => ({ op: 'montar_ritmo', musica: music.id, archivos: ids, cada, golpes, desde: clipsEnd(project) || music.at }))}
          onReplica={() => setCopying(true)}
          narrator={<SpeakPanel folder={folder} onDone={narrate} />}
          talk={tab === 'talk' && <TalkPanel key={top ?? ''} project={project} files={available} clock={clock} edit={edit} onSeek={seek} onCover={async (spots, beep) => { const put = await coverWords(project, folder, spots, beep); edit(put) }} onShort={shortFrom} />}
          canSfx={canRecord}
          tab={tab}
        >
          <CaptionsPanel project={project} maker={maker} clock={clock} edit={edit} endGroup={endGroup} onSeek={seek} onImport={async (file) => { try { const found = fromSrt(await file.text()); edit((p) => ({ ...p, captions: found.map((c) => ({ id: crypto.randomUUID().slice(0, 8), at: c.at, duration: c.duration, words: c.words })) })); setError('') } catch (e) { setError(e.message) } }} onExport={() => download(toSrt(project.captions), `${fileName()}.srt`, 'application/x-subrip')} onAdd={() => { const [next, captionId] = addCaption(project, clock.get()); edit(() => next); setSelected([captionId]) }} />
        </MediaPanel>
      ),
    },
    viewer: {
      title: 'Reproductor',
      body: (
        <div ref={viewer} className="relative flex min-h-0 flex-1 flex-col bg-black">
          {peek && <SourceView key={peek.id} item={peek} marks={marks.current} busy={busy} onAdd={() => place(peek)} onClose={hidePeek} />}
          <Stage ratio={ratio[0] / ratio[1]}>
              <canvas ref={canvas} aria-label="Vista previa" onPointerDown={grab} className="block h-full w-full bg-black" />
              <Guides kind={view.guides} />
              {brush && found && !playing && <Brush project={project} id={found.item.id} clock={clock} brush={brush} edit={edit} endGroup={endGroup} />}
              {!duration && <span className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">Arrastra aquí tus vídeos</span>}
              {sticking && !playing && <StickView said={sticking.said} busy={sticking.busy} ratio={ratio[0] / ratio[1]} onPick={stick} onStop={() => setSticking(null)} />}
              {picking.pick && !playing && <PickView project={project} picking={picking} clock={clock} onSeek={seek} />}
              {masked && !brush && !picking.pick && !playing && <MaskHandles key={`mask-${found.item.id}`} project={project} id={found.item.id} clock={clock} edit={edit} endGroup={endGroup} />}
              {found && !masked && !brush && !picking.pick && !playing && (['clips', 'texts', 'overlays', 'captions'].includes(found.list) || found.item.type === 'zone') && <Handles key={found.item.id} project={project} id={found.item.id} clock={clock} edit={edit} endGroup={endGroup} magnet={magnet} onOther={grab} onDouble={() => document.querySelector('[data-panel=settings] textarea')?.focus()} />}
          </Stage>
          <div className="@container shrink-0 bg-surface">
            <div className="grid h-11 grid-cols-[1fr_auto_1fr] items-center px-3">
              <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap"><Elapsed clock={clock} fps={project.fps ?? 30} /><span className="text-xs tabular-nums text-muted-foreground @max-[26rem]:hidden">/ {timecode(duration, project.fps ?? 30)}</span></span>
              <span className="flex items-center gap-0.5">
                <Icon icon={SkipBack} label="Ir al principio" title="Ir al principio (Inicio)" disabled={!duration} onClick={() => seek(0)} className="@max-[26rem]:hidden" />
                <Icon icon={StepBack} label="Fotograma anterior" title="Un fotograma atrás (←)" disabled={!duration} onClick={() => step(-1)} />
                <button type="button" aria-label={playing ? 'Pausar' : 'Reproducir'} title="Espacio" disabled={!duration} onClick={toggle} className="mx-1 flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-background transition-transform hover:scale-105 active:scale-95 disabled:opacity-40">
                  {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
                </button>
                <Icon icon={StepForward} label="Fotograma siguiente" title="Un fotograma adelante (→)" disabled={!duration} onClick={() => step(1)} />
                <Icon icon={SkipForward} label="Ir al final" title="Ir al final (Fin)" disabled={!duration} onClick={() => seek(duration)} className="@max-[26rem]:hidden" />
              </span>
              <span className="flex min-w-0 items-center justify-end gap-0.5">
                <Icon icon={RotateCcw} label="Restablecer la posición" title="Restablecer la posición: al centro, recto y a su tamaño" disabled={!duration} onClick={() => recenter()} />
                <ZoomBar />
                <Menu up className={view.guides ? 'text-link' : ''} label="Vista" icon={Grid3x3} items={[
                  ...QUALITIES.map(([quality, label]) => ({ label: quality === 'auto' ? `Calidad ${label.toLowerCase()}` : `${label} · ${quality}p`, icon: view.quality === quality ? Check : undefined, onClick: () => setView({ quality }) })), null,
                  ...GUIDES.map(([guide, label]) => ({ label, icon: view.guides === guide ? Check : undefined, onClick: () => setView({ guides: guide }) })),
                ]} />
                {pace !== 0 && Math.abs(pace) !== 1 && <span role="status" className="text-xs tabular-nums text-link">{pace}×</span>}
                <Icon icon={Camera} label="Guardar fotograma" title="Guardar este fotograma como foto" disabled={!duration || busy} onClick={snap} className="@max-[30rem]:hidden" />
                <Icon icon={Expand} label="Pantalla completa" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : viewer.current.requestFullscreen())} />
              </span>
            </div>
          </div>
        </div>
      ),
    },
    settings: {
      bar: !found && chosen.length > 1 ? <span className="px-1 text-sm font-semibold">{chosen.length} elementos</span> : null,
      title: found && isNest(project, found.item) ? 'Subproyecto' : found ? { clips: 'Clip', overlays: 'Encima', texts: found?.item.shape === 'doodle' ? 'Dibujo' : found?.item.shape ? 'Forma' : found && isSticker(found.item) ? 'Pegatina' : 'Texto', audio: 'Audio', effects: { filter: 'Filtro', adjust: 'Capa de ajuste', zone: 'Zona tapada' }[found?.item.type] ?? 'Efecto', captions: 'Subtítulo' }[found.list] : chosen.length ? `${chosen.length} elementos` : 'Detalles',
      body: (
        <div onPointerDownCapture={hidePeek} className="min-h-0 flex-1 overflow-y-auto p-3">
          {found ? <Inspector key={found.item.id} focus={focus?.id === found.item.id ? focus : null} projectId={id} onStick={(target) => { player.current?.pause(); setSticking({ id: target, said: '', busy: false }) }} onJointSound={async (ids) => { const { put } = await soundJoints(project, folder, ids); edit(put) }} picking={picking.pick && picking.pick.id !== found.item.id ? { ...picking, pick: null } : picking} project={project} section={section} onSection={setSection} found={found} edit={edit} endGroup={endGroup} clock={clock} onSeek={seek} size={Object.values(frameSize(project.format, project.short ?? 1080))} onLut={chooseLut} luts={allLuts} masking={masking === found.item.id} onMasking={setMasking} brush={brush} onBrush={setBrush} onSwap={swap} onOpen={enter} reader={found.list === 'texts' && !found.item.shape && !isSticker(found.item) && canRecord ? <SpeakPanel key={found.item.id} short folder={folder} text={found.item.text} onDone={(made, how) => narrate(made, how, found.item.at)} /> : null} onUnwrap={unwrap} /> : chosen.length ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={double} className={SECONDARY}>Duplicar</button>
              <button type="button" onClick={erase} className={SECONDARY}>Borrar</button>
              <button type="button" title="Alt+G" onClick={wrap} className={`col-span-2 flex items-center justify-center gap-1.5 ${PRIMARY}`}><Boxes className="h-4 w-4" strokeWidth={1.75} />Crear subproyecto</button>
              <Together chosen={chosen} edit={edit} endGroup={endGroup} />
              <button type="button" title="Ctrl+G" onClick={() => group(true)} className={SECONDARY}>Agrupar</button>
              <button type="button" title="Ctrl+Mayús+G" disabled={!chosen.some((c) => c.item.group)} onClick={() => group(false)} className={SECONDARY}>Desagrupar</button>
            </div>
          ) : (
            <div className="space-y-4 text-[13px]">
              <div role="group" aria-label="Formato" className="grid grid-cols-8">
                {Object.entries(FORMATS).map(([f, [w, h]]) => <button key={f} type="button" aria-pressed={project.format === f} onClick={() => edit((p) => ({ ...p, format: f }))} className={`flex h-16 flex-col items-center justify-end gap-2 rounded-lg pb-2 text-[11px] tabular-nums transition-colors ${project.format === f ? 'bg-foreground/[.1] text-foreground' : 'text-muted-foreground hover:text-foreground'}`}><span aria-hidden="true" className={`rounded-[3px] border-[1.5px] ${project.format === f ? 'border-link bg-link/20' : 'border-current'}`} style={w > h ? { width: 26, height: (26 * h) / w } : { height: 26, width: (26 * w) / h }} />{f}</button>)}
              </div>
              <div>
              {[
                ['Resolución', <select key="r" aria-label="Resolución" value={project.short ?? 1080} onChange={(e) => edit((p) => ({ ...p, short: Number(e.target.value) }))} className={FIELD}>{[480, 720, 1080, 1440, 2160].map((short) => { const { width, height } = frameSize(project.format, short); return <option key={short} value={short}>{`${{ 480: '480p', 720: '720p', 1080: '1080p', 1440: '2K', 2160: '4K' }[short]} · ${width} × ${height}`}</option> })}</select>],
                ['Imágenes/s', <select key="i" aria-label="Imágenes por segundo" value={project.fps ?? 30} onChange={(e) => edit((p) => ({ ...p, fps: Number(e.target.value) }))} className={FIELD}>{[...new Set([24, 25, 30, 50, 60, project.fps ?? 30])].sort((a, b) => a - b).map((f) => <option key={f}>{f}</option>)}</select>],
                ['Fondo', <Color key="b" label="Color del fondo" value={project.background ?? '#000000'} onChange={(background) => edit((p) => ({ ...p, background }), 'background')} onEnd={endGroup} />],
                ...(disk ? [['Carpeta', <span key="c" className="flex min-w-0 gap-1.5"><button type="button" title={folder ?? undefined} onClick={() => chooseFolder()} className={`min-w-0 flex-1 truncate text-left ${SECONDARY}`}>{folder ?? 'Elegir carpeta'}</button>{drive && <button type="button" title="Elegir una carpeta de tu Google Drive" onClick={() => chooseFolder(drive)} className={`shrink-0 ${SECONDARY}`}>Drive</button>}</span>]] : []),
                ...(canChat ? [['Gráfica', <select key="g" aria-label="Tarjeta gráfica" title="Al cambiarla se reinicia Editeitor" value={machine?.fast === false ? 'auto' : 'fast'} onChange={(e) => disk.setGpu(e.target.value)} className={FIELD}><option value="fast">La más potente</option><option value="auto">La que elija Windows</option></select>]] : []),
                ['Proxies', <Toggle key="p" label={proxies.total ? `${proxies.done} de ${proxies.total} listos` : 'En 4K'} checked={view.proxy} onChange={(proxy) => setView({ proxy })} />],
              ].map(([label, control]) => <Row key={label} label={label}>{control}</Row>)}
              </div>
            </div>
          )}
        </div>
      ),
    },
    timeline: {
      title: 'Línea de tiempo',
      bar: (
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:none]">
          <span className="flex items-center lg:hidden">
            <Icon icon={Film} label="Vídeo" disabled={busy} onClick={() => choose('video')} />
            <Icon icon={Music} label="Audio" disabled={busy} onClick={() => choose('audio')} />
            <Icon icon={Type} label="Texto" onClick={() => newText()} />
          </span>
          <Icon icon={MousePointer2} label="Seleccionar" title="Seleccionar (A)" active={tool === 'select'} onClick={() => setTool('select')} />
          <Icon icon={Scissors} label="Cuchilla" title="Cortar con el ratón (B)" active={tool === 'cut'} onClick={() => setTool('cut')} />
          <span className="mx-1 h-4 w-px shrink-0 bg-border" />
          <Icon icon={Undo2} label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!past.length} onClick={undo} />
          <Icon icon={Redo2} label="Rehacer" title="Rehacer (Ctrl+Y)" disabled={!future.length} onClick={redo} />
          <span className="mx-1 h-4 w-px shrink-0 bg-border" />
          <Under clock={clock} places={places}>{(under) => <>
          <Icon icon={SquareSplitHorizontal} label="Cortar" title="Cortar en el cabezal (S)" disabled={!under && !chosen.length} onClick={cut} />
          <Icon icon={ArrowLeftToLine} label="Quitar lo de la izquierda" title="Quitar lo de la izquierda (Q)" disabled={!under && !chosen.length} onClick={() => side('in')} />
          <Icon icon={ArrowRightToLine} label="Quitar lo de la derecha" title="Quitar lo de la derecha (W)" disabled={!under && !chosen.length} onClick={() => side('out')} />
          </>}</Under>
          <Icon icon={Trash2} label="Borrar" title="Borrar (Supr)" disabled={!chosen.length} onClick={erase} />
          {canRecord && <Icon icon={Mic} label={recording ? 'Parar la grabación' : 'Grabar voz en off'} active={Boolean(recording)} onClick={voice} className={recording ? 'animate-pulse !text-red-500' : ''} />}
          <Menu left label="Más" icon={Ellipsis} fixed items={[
            { label: 'Duplicar', icon: Copy, hint: 'Ctrl+D', disabled: !chosen.length, onClick: double },
            { label: 'Congelar el fotograma', icon: Snowflake, disabled: !duration, onClick: still },
            { label: 'Marcador', icon: Bookmark, hint: 'M', disabled: !duration, onClick: mark }, null,
            { label: 'Juntar los clips', icon: FoldHorizontal, disabled: !project.clips.length, onClick: () => edit(closeGaps) },
            { label: 'Repasar el montaje', icon: ListChecks, disabled: !project.clips.length, onClick: () => setReviewing(true) },
          ]} />
          <span className="min-w-2 flex-1 truncate px-2 text-right text-xs tabular-nums text-muted-foreground" role="status">
            {said ? <span className="text-foreground">Pedrito: {said}</span> : packing || (busy ? 'Abriendo…' : proxies.done < proxies.total && `Proxies ${proxies.done + 1} de ${proxies.total} · ${Math.round(proxies.progress * 100)} %`)}
          </span>
          <Icon icon={Magnet} label="Imán" title="El cabezal y lo que arrastras se pegan a cortes y marcadores; en el visor, a bordes y centros. Con Alt, no." active={magnet} onClick={() => setMagnet(!magnet)} />
          <Icon icon={Maximize2} label="Ver todo" onClick={() => setPx(null)} />
          <Icon icon={ZoomOut} label="Alejar" title="Alejar (Ctrl + rueda)" onClick={() => zoomTo(scale / 1.5)} />
          <input type="range" aria-label="Zoom" min={Math.log(1.5)} max={Math.log(MAX_ZOOM)} step="0.01" value={Math.log(scale)} onChange={(e) => zoomTo(Math.exp(Number(e.target.value)))} className="bar !w-24 shrink-0 max-lg:hidden" style={{ '--from': 0, '--to': (Math.log(scale) - Math.log(1.5)) / (Math.log(MAX_ZOOM) - Math.log(1.5)), '--zero': 0, '--mark': 0 }} />
          <Icon icon={ZoomIn} label="Acercar" title="Acercar (Ctrl + rueda)" onClick={() => zoomTo(scale * 1.5)} />
        </div>
      ),
      body: (
        <>
        {top && <Levels root={root} inside={inside} onLeave={leave} onRename={(text) => editRoot((p) => ({ ...p, media: { ...p.media, [top]: { ...p.media[top], name: text } } }))} />}
        <Cameras project={project} clock={clock} playing={playing} onSwitch={swapCam} />
        <div onPointerDownCapture={hidePeek} className="flex min-h-0 lg:flex-1"><div className="flex min-h-0 min-w-0 flex-1 flex-col"><Timeline
          project={project} missing={missing} clock={clock} playing={playing} px={scale} onZoom={zoomTo} range={range} visit={visit} menu={steady.menu} magnet={magnet} tool={tool} points={picked} onPoint={point} selected={selected} onSelect={select} onSeek={seek} edit={edit} endGroup={endGroup}
          onDropMedia={steady.media}
          onOpen={steady.open}
          onDropFiles={steady.files}
          onDropItem={steady.item}
          onJoint={steady.joint}
          onTransition={steady.transition}
        /></div><Meter playing={playing} /></div>
        </>
      ),
    },
  }

  return (
    <main className="studio min-h-screen bg-surface pb-[max(0.5rem,env(safe-area-inset-bottom))] font-sans text-foreground lg:flex lg:h-dvh lg:min-h-0 lg:flex-col lg:overflow-hidden lg:pb-0">
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-2 pt-[env(safe-area-inset-top)] lg:h-11">
        <Icon icon={ChevronLeft} label="Volver" title="Proyectos" onClick={() => navigate('/video')} />
        <Menu left label="Distribución" className="max-lg:hidden" icon={LayoutDashboard} items={[
          ...[['auto', 'Según el vídeo'], ['wide', 'Para vídeo horizontal'], ['tall', 'Para vídeo vertical']].map(([mode, label]) => ({ label, icon: workspace.mode === mode ? Check : undefined, onClick: () => workspace.setMode(mode) })),
          { label: 'Colocar los módulos como al principio', icon: RotateCcw, onClick: workspace.reset },
        ]} />
        <input aria-label="Nombre" value={name} maxLength={80} onChange={(e) => rename(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="mx-auto h-8 min-w-0 flex-1 truncate rounded bg-transparent px-2 text-center text-sm font-semibold outline-none focus:bg-surface lg:max-w-md" />
        <Saved unsaved={unsaved} pending={pending} />
        <Icon icon={Keyboard} label="Atajos" title="Atajos (?)" onClick={() => setHelp(true)} className="max-lg:hidden" />
        {fresh && <button type="button" onClick={() => window.newVersion()} className="h-7 rounded-full bg-[#30d158]/20 px-3 text-xs text-[#7ee2a8] hover:bg-[#30d158]/30">Actualizar Editeitor</button>}
        {canChat && <button type="button" aria-pressed={chatting} onClick={openChat} className={`flex items-center gap-1.5 ${SECONDARY} ${chatting ? '!bg-foreground !text-background' : ''}`}><Sparkles className="h-3.5 w-3.5" />Pedrito</button>}
        <Menu label="Sacar el proyecto" icon={PackageOpen} items={[
          { label: 'Guardar una copia del proyecto', icon: FileDown, disabled: !project, onClick: () => download(JSON.stringify(payload()), `${fileName()}.editator`, 'application/json') },
          ...(canChat ? [{ label: 'Guardar con todos sus archivos…', icon: FolderDown, disabled: !project, onClick: pack }] : []),
          ...(disk ? [{ label: 'Para Premiere o DaVinci (XML)', icon: FileCode, disabled: !root?.clips.length, onClick: saveXml }] : []),
        ]} />
        <button type="button" disabled={!root || !durationOf(root) || busy} onClick={() => { player.current.pause(); setExporting(true) }} className={PRIMARY}>Exportar</button>
      </header>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>
      {missing.length > 0 && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-[#ff9f0a]/10 py-1 pl-4 pr-2 text-[13px]">
          <span className="min-w-0 truncate">{locked ? 'Chrome pide permiso para leer tus vídeos' : `Falta ${project.media[missing[0]].name}`}</span>
          <span className="flex shrink-0 gap-1">
            {!locked && <button type="button" onClick={() => { setSelected([]); setNeeded([]); edit((p) => compact(dropMedia(p, [missing[0]]))) }} className={SECONDARY}>Quitar</button>}
            <button type="button" onClick={locate} className={SECONDARY}>{locked ? 'Permitir' : 'Buscar'}</button>
          </span>
        </div>
      )}
      {!chatting && <JobBar jobs={jobs} className="shrink-0 border-b border-border px-4 py-2" />}
      <div className="flex min-h-0 lg:flex-1">
        <div className="flex min-w-0 flex-1 flex-col">{project && <Workspace panels={panels} workspace={workspace} />}</div>
        {chatting && project && <ChatPanel key={ask} ask={ask} chat={chat} range={range} chosen={selected.length} onClose={() => setChatting(false)} onStyles={() => setStyling(true)} />}
      </div>
      {['video', 'audio', 'lut', 'relink'].map((kind) => <input key={kind} ref={inputs[kind]} type="file" multiple accept={kind === 'relink' ? undefined : ACCEPT[kind]} aria-label={{ video: 'Añadir vídeo', audio: 'Añadir audio', lut: 'Añadir LUT', relink: 'Buscar archivos' }[kind]} onChange={fromInput(kind)} className="hidden" />)}
      {reviewing && <ReviewSheet project={project} onMute={(ids) => edit((p) => ids.reduce((next, id) => update(next, id, { volume: 0 }), p))} onSeek={seek} onClose={() => setReviewing(false)} />}
      {copying && <ReplicaSheet
        videos={available.filter((f) => f.kind === 'video').map((f) => ({ id: f.id, name: f.file.name }))}
        onPick={async () => { try { const [item] = await importFiles((await pick('video', folder)).slice(0, 1)); if (!item) return null; edit((p) => importMedia(p, [item])); return item.id } catch (e) { if (e.name !== 'AbortError') setError(e.message); return null } }}
        onRun={replica} canFinish={Boolean(canChat)} onClose={() => setCopying(false)}
        onFinish={() => { setCopying(false); if (!chatting) openChat(); setAsk(`Acabo de replicar «${replicaOf.current.name}» con mis tomas a partir del segundo ${replicaOf.current.from}. Compara los dos vídeos plano a plano y copia lo que falte: textos con su letra, color y sitio, subtítulos, zooms, transiciones y efectos.`) }}
      />}
      {naming && <Sheet title="Guardar preajuste" onClose={() => setNaming(null)}><form onSubmit={(e) => { e.preventDefault(); savePreset(new FormData(e.currentTarget).get('name'), naming); setNaming(null) }} className="space-y-3"><input name="name" aria-label="Nombre del preajuste" autoFocus required maxLength={40} placeholder="Nombre" className={FIELD} /><button className={`w-full ${PRIMARY}`}>Guardar</button></form></Sheet>}
      {styling && <StylesSheet current={root.style} onCurrent={(style) => editRoot((p) => ({ ...p, style }))} learning={chat.learning} onLearning={chat.setLearning} onClose={() => setStyling(false)} />}
      {help && <Shortcuts onClose={() => setHelp(false)} />}
      {exporting && <ExportSheet project={root} range={top ? null : range} name={name} folder={folder} onMissing={(ids) => { setNeeded(ids); setExporting(false) }} onClose={() => setExporting(false)} />}
    </main>
  )
}
