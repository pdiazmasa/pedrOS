import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Blend, Captions, Eye, EyeOff, Film, Layers, Lock, LockOpen, Plus, Sparkles, Type, Volume2, VolumeX } from 'lucide-react'
import { TYPE, useCarried } from './carry'
import { PEAKS, stepFor, still, thumbnail, waveform } from './library'
import {
  captionText, clamp, compact, jointsOf, durationOf, find, layout, lengthOf, markersOf, placeOf, setTrack, settle, speedOf, split, TIMED, toClip, toggleMarker, toOverlay, trackState, tracksOf, trim, update, withGroups,
} from './model'
import { effectLabel } from './effects'
import { keyTimes } from './keys'
import { offsetOf } from './speed'
import { MenuList } from './kit'
import Pointers from './Pointers'
import { useTime } from './useTime'

const PAD = 16 // px a cada lado
const SNAP = 12 // px a los que se nota el imán
const RULER = 28
const FREE = 22 // hueco arriba, para soltar en una pista nueva
const GAP = 3
const HEIGHT = { captions: 24, texts: 28, effects: 26, overlays: 46, clips: 70, audio: 44 }
const EMPTY = 22 // pista libre
const NAME = 15 // tira con el nombre
const ICONS = { captions: Captions, texts: Type, effects: Sparkles, overlays: Layers, clips: Film, audio: AudioLines }
const LABELS = { captions: 'Subtítulos', texts: 'Texto', effects: 'Efectos y filtros', overlays: 'Vídeo', clips: 'Vídeo base', audio: 'Audio' }
const TINT = { captions: 'bg-[#8a5a16]', texts: 'bg-[#8d3f36]', effects: 'bg-[#6a3f8f]', filter: 'bg-[#2f6f63]', overlays: 'bg-[#3a4f86]', image: 'bg-[#94671c]', clips: 'bg-[#1d5a5c]', audio: 'bg-[#1f4470]' }

/** Miniaturas del trozo que se ve. */
function Strip({ media, info, from, width, px, speed, height, reverse }) {
  const [images, setImages] = useState({})
  const tile = Math.max(24, height * (info.width / info.height))
  const count = Math.ceil(width / tile)
  const step = stepFor((width * speed) / px)
  const last = Math.max(0, Math.floor((info.duration - 0.1) / step))
  const slots = Array.from({ length: count }, (_, i) => clamp(Math.round((from + ((i + 0.5) * tile * speed) / px) / step), 0, last) * step)
  if (reverse) slots.reverse()
  const wanted = [...new Set(slots)].join()
  useEffect(() => {
    let alive = true
    for (const slot of wanted.split(',').map(Number)) thumbnail(media, slot).then((url) => alive && url && setImages((now) => (now[slot] ? now : { ...now, [slot]: url }))).catch(() => {})
    return () => { alive = false }
  }, [media, wanted])
  const near = (slot) => images[slot] ?? images[Object.keys(images).reduce((best, key) => (Math.abs(key - slot) < Math.abs(best - slot) ? key : best), Infinity)]
  return (
    <span className="absolute inset-x-0 flex overflow-hidden" style={{ top: NAME, height }} aria-hidden="true">
      {slots.map((slot, i) => { const url = near(slot); return url && <img key={i} src={url} alt="" draggable="false" className="h-full shrink-0 object-cover" style={{ width: tile }} /> })}
    </span>
  )
}

/** Una foto o un logo repetido a lo largo del bloque. */
function Still({ media, height }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let alive = true
    still(media).then((image) => alive && setUrl(image)).catch(() => {})
    return () => { alive = false }
  }, [media])
  return url && <span aria-hidden="true" className="absolute inset-x-0 bg-contain bg-repeat-x" style={{ top: NAME, height, backgroundImage: `url(${url})` }} />
}

function Wave({ media, kind, from, to, volume = 1, top: y, height, reverse }) {
  const [peaks, setPeaks] = useState(null)
  useEffect(() => {
    let alive = true
    waveform(media, kind).then((p) => alive && setPeaks(p)).catch(() => {})
    return () => { alive = false }
  }, [media, kind])
  const path = useMemo(() => {
    if (!peaks) return ''
    let top = 0.08 // respecto a lo más alto del archivo, para que una grabación baja también se vea
    for (const value of peaks) if (value > top) top = value
    const part = Array.from({ length: 400 }, (_, i) => {
      const a = Math.floor((from + ((to - from) * i) / 400) * PEAKS)
      const b = Math.max(a + 1, Math.floor((from + ((to - from) * (i + 1)) / 400) * PEAKS))
      let most = 0
      for (let n = a; n < b; n++) most = Math.max(most, peaks[n] ?? 0)
      return most
    })
    return `M0 100${part.map((v, i) => `L${i} ${100 - Math.min(100, (v / top) * volume * 92)}`).join('')}L400 100Z`
  }, [peaks, from, to, volume])
  return <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 w-full" style={{ top: y, height, transform: reverse ? 'scaleX(-1)' : undefined }}><path d={path} fill="currentColor" opacity="0.55" /></svg>
}

function Playhead({ clock, px }) {
  const time = useTime(clock)
  return <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 top-0 z-30 w-px bg-[#fff]" style={{ transform: `translateX(${PAD + time * px}px)` }}><span className="sticky top-1 -ml-[5px] block h-3.5 w-[11px] rounded-b-md rounded-t-sm border-2 border-[#fff] bg-background" /></div>
}

function Ruler({ clock, ...props }) {
  const time = useTime(clock, Math.floor)
  return <div role="slider" tabIndex={0} aria-valuenow={time} aria-valuetext={minutes(time)} {...props} />
}

const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function Marker({ x, top = 0, label, onSeek, onRemove }) {
  return (
    <button type="button" data-block aria-label={label} title={`${label} (clic derecho para quitarlo)`} onPointerDown={(e) => { e.stopPropagation(); if (!e.button) onSeek() }} onContextMenu={(e) => { e.preventDefault(); onRemove() }} className="absolute z-20 -ml-[5px] h-3 w-2.5" style={{ left: x, top }}>
      <svg viewBox="0 0 10 12" className="h-full w-full"><path d="M1 1h8v6.5L5 11 1 7.5z" fill="#30d5c8" stroke="#0b0b0c" strokeWidth=".8" /></svg>
    </button>
  )
}

/** Pistas de arriba abajo: subtítulos, textos, vídeo encima, la principal y el audio. */
function rowsOf(project) {
  const rows = []
  let top = RULER + FREE
  const add = (list, track) => { const height = track !== undefined && track === tracksOf(project, list) ? EMPTY : HEIGHT[list]; rows.push({ list, track, top, height }); top += height + GAP }
  for (let t = tracksOf(project, 'captions') - 1; t >= 0; t--) add('captions', t)
  for (let t = tracksOf(project, 'texts') - 1; t >= 0; t--) add('texts', t)
  for (let t = tracksOf(project, 'effects') - 1; t >= 0; t--) add('effects', t)
  // Siempre hay una pista libre de vídeo y otra de audio donde soltar cosas.
  for (let t = tracksOf(project, 'overlays'); t >= 0; t--) add('overlays', t)
  add('clips')
  for (let t = 0; t <= tracksOf(project, 'audio'); t++) add('audio', t)
  return { rows, bottom: top }
}

function TrackHead({ row, state, onChange }) {
  const Shape = ICONS[row.list]
  const name = `${LABELS[row.list]}${row.track !== undefined && row.list !== 'clips' ? ` ${row.track + 1}` : ''}`
  const toggle = (key, On, Off, on, off) => {
    const Icon = state[key] ? On : Off
    return <button type="button" aria-label={`${state[key] ? on : off} ${name}`} title={state[key] ? on : off} aria-pressed={Boolean(state[key])} onClick={() => onChange({ [key]: state[key] ? undefined : true })} className={`rounded p-1 hover:bg-surface-elevated ${state[key] ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}><Icon className="h-3.5 w-3.5" strokeWidth={1.75} /></button>
  }
  return (
    <div className="absolute inset-x-0 flex items-center border-b border-border/60 pl-2" style={{ top: row.top, height: row.height }}>
      <Shape className="mr-auto h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} aria-label={name} />
      {toggle('locked', Lock, LockOpen, 'Desbloquear', 'Bloquear')}
      {row.list !== 'audio' && toggle('hidden', EyeOff, Eye, 'Mostrar', 'Ocultar')}
      {['clips', 'overlays', 'audio'].includes(row.list) && toggle('muted', VolumeX, Volume2, 'Activar sonido', 'Silenciar')}
    </div>
  )
}

export default function Timeline({ project, missing, clock, playing, px, onZoom, magnet, tool, selected, onSelect, onSeek, onDropMedia, onDropFiles, onDropItem, onTransition, onJoint, edit, endGroup, range, visit, menu }) {
  const scroller = useRef(null)
  const heads = useRef(null)
  const drag = useRef(null)
  const anchor = useRef(null) // al hacer zoom, segundo que no se mueve de sitio: { time, x }
  const [moving, setMoving] = useState(null) // clips que se están recolocando: { ids, dx, dy, … }
  const [box, setBox] = useState(null) // marco de selección: { x0, y0, x1, y1 }
  const [asked, setAsked] = useState(null) // menú del botón derecho: { x, y, id }
  const [blade, setBlade] = useState(null)
  const carried = useCarried()
  const [target, setTarget] = useState(null) // dónde caería lo que se trae de un panel: { time, joint? }
  const joints = useMemo(() => jointsOf(project), [project])
  const [caught, setCaught] = useState(null) // dónde se ha pegado lo que se arrastra
  const places = useMemo(() => layout(project), [project])
  const { rows, bottom } = useMemo(() => rowsOf(project), [project])
  const duration = durationOf(project)
  const total = Math.max(duration, ...TIMED.flatMap((l) => project[l].map((i) => i.at + lengthOf(i))), 5)
  const stateOf = (row) => trackState(project, row.list, row.track)

  // Al reproducir, la línea de tiempo acompaña.
  useEffect(() => {
    if (!playing) return undefined
    return clock.subscribe(() => {
      const view = scroller.current
      const x = PAD + clock.get() * px
      if (x > view.scrollLeft + view.clientWidth * 0.9 || x < view.scrollLeft) view.scrollLeft = x - view.clientWidth * 0.1
    })
  }, [clock, playing, px])

  // Ctrl + rueda: zoom en el punto donde está el ratón.
  useEffect(() => {
    const view = scroller.current
    const wheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const x = event.clientX - view.getBoundingClientRect().left
      anchor.current = { time: (x + view.scrollLeft - PAD) / px, x }
      onZoom(px * Math.exp(-clamp(event.deltaY, -120, 120) * 0.0022))
    }
    view.addEventListener('wheel', wheel, { passive: false })
    return () => view.removeEventListener('wheel', wheel)
  }, [onZoom, px])
  const before = useRef(px)
  useLayoutEffect(() => {
    if (before.current === px) return
    const view = scroller.current
    const now = clock.get()
    const { time, x } = anchor.current ?? { time: now, x: clamp(PAD + now * before.current - view.scrollLeft, 0, view.clientWidth) }
    view.scrollLeft = PAD + time * px - x
    before.current = px
    anchor.current = null
  }, [clock, px])

  /** Punto del ratón dentro del contenido. */
  const point = (event) => {
    const view = scroller.current
    const rect = view.getBoundingClientRect()
    return { x: event.clientX - rect.left + view.scrollLeft, y: event.clientY - rect.top + view.scrollTop }
  }
  const timeAt = (event) => clamp((point(event).x - PAD) / px, 0, duration)
  /** Pista que hay a esa altura; por encima de todo o en un hueco, la más cercana. */
  const rowAt = (y) => rows.find((r) => y < r.top + r.height + GAP / 2) ?? rows.at(-1)

  /** La unión de clips más cercana al ratón. */
  const jointAt = (x) => joints.reduce((best, j) => (!best || Math.abs(PAD + j.time * px - x) < Math.abs(PAD + best.time * px - x) ? j : best), null)
  function dragOver(event) {
    if (['text/editator', 'Files'].some((type) => event.dataTransfer.types.includes(type))) { event.preventDefault(); return }
    if (!event.dataTransfer.types.includes(TYPE)) return
    event.preventDefault()
    const { x } = point(event)
    const joint = carried?.kind === 'transition' ? jointAt(x) : null
    const time = joint ? joint.time : snap(Math.max(0, (x - PAD) / px))
    if (target?.time !== time) setTarget({ time, joint: joint?.id })
  }
  function drop(event) {
    if (!event.dataTransfer.types.includes(TYPE)) { dropMedia(event); return }
    event.preventDefault()
    if (carried && target && (carried.kind !== 'transition' || target.joint)) onDropItem(carried, target)
    setTarget(null)
    setCaught(null)
  }

  function dropMedia(event) {
    const id = event.dataTransfer.getData('text/editator')
    const outside = event.dataTransfer.types.includes('Files')
    if (!id && !outside) return
    event.preventDefault()
    const { x, y } = point(event)
    const t = Math.max(0, (x - PAD) / px)
    const row = rowAt(y)
    const main = row.list === 'clips' || !project.clips.length
    const place = {
      time: snap(t), main, over: !main && row.list !== 'audio',
      track: row.list === 'overlays' ? row.track : row.list === 'audio' ? row.track : undefined,
    }
    if (outside) onDropFiles(event.dataTransfer, place)
    else onDropMedia(id, place)
  }

  /** Ajusta `t` al cabezal, a los cortes, a los marcadores o al principio si está cerca. */
  function snap(t, skip = []) {
    if (!magnet) return t
    const items = [...places, ...TIMED.flatMap((l) => project[l].map((i) => ({ clip: i, start: i.at, end: i.at + lengthOf(i) })))].filter((p) => !skip.includes(p.clip.id))
    const points = [0, clock.get(), ...(project.markers ?? []), ...items.flatMap((p) => [p.start, p.end, ...markersOf(p)])]
    const near = points.reduce((best, p) => (Math.abs(p - t) < Math.abs(best - t) ? p : best), Infinity)
    const caught = Math.abs(near - t) * px < SNAP
    setCaught(caught ? near : null)
    return caught ? near : t
  }

  function begin(event, item, list, mode) {
    if (event.button) return
    event.stopPropagation()
    if (tool === 'cut') {
      const t = snap(timeAt(event), [item.id])
      edit((p) => split(p, t, item.id))
      return
    }
    const chosen = selected.includes(item.id)
    const more = event.ctrlKey || event.metaKey || event.shiftKey
    drag.current = { ...point(event), item, list, mode, project, moved: false, chosen, more, ids: withGroups(project, chosen && !more ? selected : [item.id]) }
    // En el móvil, lo que no está elegido deja desplazar la línea de tiempo.
    if (chosen || event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    // Cerca de un borde, la línea de tiempo se desplaza.
    const view = scroller.current
    const rect = view.getBoundingClientRect()
    if (d.moved && event.clientX > rect.right - 24) view.scrollLeft += 14
    if (d.moved && event.clientX < rect.left + 24) view.scrollLeft -= 14
    const now = point(event)
    const [dx, dy] = [now.x - d.x, now.y - d.y]
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    if (!d.chosen) onSelect([d.item.id])
    const key = `${d.mode}-${d.item.id}-${d.x}`
    if (d.mode !== 'move') {
      const own = placeOf(d.project, d.item.id)
      const edge = d.mode === 'in' ? own.start : own.end
      const delta = snap(edge + dx / px, d.ids) - edge
      const next = trim(d.project, d.item.id, d.mode, delta)
      edit(() => next, key)
      if (d.list === 'clips') {
        const place = placeOf(next, d.item.id)
        onSeek(d.mode === 'in' ? place.start + place.overlap : place.end - 0.03, true)
      }
      return
    }
    const row = rowAt(now.y)
    const items = d.ids.map((id) => find(d.project, id)).filter(Boolean)
    const length = lengthOf(d.item)
    const raw = d.item.at + dx / px
    // Se pega por el principio, por el final o por uno de sus marcadores.
    const inside = markersOf(placeOf(d.project, d.item.id)).map((m) => m - d.item.at)
    const hooks = [0, length, ...inside].map((h) => snap(raw + h, d.ids) - h).filter((v) => v !== raw)
    const start = hooks.length ? hooks.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)) : raw
    if (hooks.length) for (const h of [0, length, ...inside]) if (Math.abs(snap(start + h, d.ids) - start - h) < 1e-6 && snap(raw + h, d.ids) !== raw + h) { setCaught(start + h); break }
    const least = Math.min(...items.map((f) => f.item.at))
    const shift = Math.max(-least, start - d.item.at)
    let lift = d.list !== 'clips' && row.list === d.list ? row.track - (d.item.track ?? 0) : 0
    // Por encima de su última pista se crea otra.
    const first = rows.find((r) => r.list === d.list)
    if (d.list !== 'clips' && (d.list === 'audio' ? now.y > bottom : first && now.y < first.top)) lift = tracksOf(d.project, d.list) - (d.item.track ?? 0)
    if (items.some((f) => f.list === d.list && (f.item.track ?? 0) + lift < 0)) lift = 0
    const main = d.list === 'overlays' && items.length === 1 && row.list === 'clips'
    // De la pista de abajo a las de encima.
    const up = d.list === 'clips' && items.length === 1 && row.list !== 'clips' && row.list !== 'audio'
    // Hasta soltar solo se mueve el dibujo: si no, las pistas cambiarían de sitio bajo el ratón.
    setMoving({ ids: items.map((f) => f.item.id), dx: shift * px, dy, shift, lift, list: d.list, main, up, track: row.list === 'overlays' ? row.track : tracksOf(project, 'overlays') })
  }

  function finish(event) {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) {
      if (event.type === 'pointerup') {
        if (d.more) onSelect(d.chosen ? selected.filter((id) => !withGroups(project, [d.item.id]).includes(id)) : [...selected, d.item.id])
        else { onSelect([d.item.id]); if (d.mode === 'move') onSeek(timeAt(event)) }
      }
    } else if (moving?.main) {
      edit((p) => compact(toClip(p, moving.ids[0], find(p, moving.ids[0]).item.at + moving.shift)))
    } else if (moving?.up) {
      edit((p) => toOverlay(p, moving.ids[0], find(p, moving.ids[0]).item.at + moving.shift, moving.track))
    } else if (moving) {
      const { ids, shift, lift } = moving
      edit((p) => compact(settle(ids.reduce((next, id) => {
        const { item, list } = find(next, id)
        return update(next, id, { at: Math.round((item.at + shift) * 1000) / 1000, ...(list !== 'clips' && { track: (item.track ?? 0) + (list === moving.list ? lift : 0) }) })
      }, p), p)))
    }
    setMoving(null)
    setCaught(null)
    endGroup()
  }

  /* Marco de selección: se arrastra desde un hueco. */
  const blocks = () => rows.filter((r) => !stateOf(r).locked).flatMap((row) => {
    const list = row.list === 'clips' ? places : project[row.list].filter((i) => (i.track ?? 0) === row.track).map((i) => ({ clip: i, start: i.at, end: i.at + lengthOf(i) }))
    return list.map((p) => ({ id: p.clip.id, x0: PAD + p.start * px, x1: PAD + p.end * px, y0: row.top, y1: row.top + row.height }))
  })
  function startBox(event) {
    if (event.button || event.target.closest('[data-block], [role=slider]')) return
    if (event.pointerType !== 'mouse') { onSelect([]); return }
    event.currentTarget.setPointerCapture(event.pointerId)
    const { x, y } = point(event)
    drag.current = { box: true, x, y, keep: event.ctrlKey || event.shiftKey ? selected : [] }
  }
  function growBox(event) {
    const d = drag.current
    if (!d?.box) return
    const now = point(event)
    if (!d.moved && Math.hypot(now.x - d.x, now.y - d.y) < 4) return
    d.moved = true
    const area = { x0: Math.min(d.x, now.x), x1: Math.max(d.x, now.x), y0: Math.min(d.y, now.y), y1: Math.max(d.y, now.y) }
    setBox(area)
    const inside = blocks().filter((b) => b.x0 < area.x1 && b.x1 > area.x0 && b.y0 < area.y1 && b.y1 > area.y0).map((b) => b.id)
    const next = [...new Set([...d.keep, ...inside])]
    if (next.join() !== selected.join()) onSelect(next)
  }
  function endBox(event) {
    const d = drag.current
    if (!d?.box) return
    drag.current = null
    setBox(null)
    if (!d.moved) { onSelect(d.keep); onSeek(timeAt(event)) }
  }

  /** Botón derecho sobre un elemento o en un hueco. */
  function ask(event, id = null) {
    event.preventDefault()
    event.stopPropagation()
    if (id && !selected.includes(id)) onSelect([id])
    setAsked({ x: Math.min(event.clientX, window.innerWidth - 240), y: event.clientY, id })
  }
  useEffect(() => {
    if (!asked) return undefined
    const away = (event) => { if (event.type === 'keydown' ? event.key === 'Escape' : !event.target.closest?.('[role=menu]')) setAsked(null) }
    for (const name of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(name, away, true)
    return () => { for (const name of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(name, away, true) }
  }, [asked])
  /** Dónde está un elemento, para el puntero de Claude. */
  const spotOf = (id) => {
    const found = find(project, id)
    const row = found && rows.find((r) => r.list === found.list && (found.list === 'clips' || r.track === (found.item.track ?? 0)))
    return row && { x: PAD + (found.item.at + lengthOf(found.item) / 2) * px, y: row.top + row.height / 2 }
  }

  const block = ({ item, key = item.id, list, start, length, row, label, tint, children }) => {
    const chosen = selected.includes(item.id)
    const width = Math.max(4, length * px)
    const lifted = moving?.ids.includes(item.id)
    const state = stateOf(row)
    const handlers = (mode) => ({ onPointerDown: (e) => begin(e, item, list, mode), onPointerMove: move, onPointerUp: finish, onPointerCancel: finish })
    return (
      <div key={key} data-block className={`absolute ${lifted ? 'z-20 opacity-80' : chosen ? 'z-10' : ''} ${state.locked ? 'pointer-events-none opacity-60' : ''} ${state.hidden ? 'opacity-35' : ''}`} style={{ left: PAD + start * px, width, top: row.top, height: row.height, transform: lifted ? `translate(${moving.dx}px, ${moving.dy}px)` : undefined }}>
        <button
          type="button"
          aria-label={label}
          aria-pressed={chosen}
          {...handlers('move')}
          onContextMenu={(e) => ask(e, item.id)}
          onKeyDown={(e) => { if (e.key === 'Enter') onSelect([item.id]) }}
          className={`relative block h-full w-full overflow-hidden rounded text-left text-[11px] text-[#fff] ${tint} ${chosen ? 'touch-none' : 'touch-manipulation'} ${tool === 'cut' ? 'cursor-crosshair' : ''}`}
        >
          {children}
        </button>
        {chosen && (
          <>
            <span className="pointer-events-none absolute inset-0 rounded ring-2 ring-inset ring-[#fff]" />
            {tool !== 'cut' && selected.length === 1 && ['in', 'out'].map((edge) => (
              <span key={edge} {...handlers(edge)} className={`absolute inset-y-0 flex w-3 cursor-ew-resize touch-none items-center justify-center max-lg:w-6 ${edge === 'in' ? 'left-0 rounded-l' : 'right-0 rounded-r'} bg-[#fff]`}>
                <span className="h-3 w-0.5 bg-black/50" />
              </span>
            ))}
          </>
        )}
        {chosen && item.keys && keyTimes(item).map((t) => { const at = item.in !== undefined && !item.hold ? offsetOf(item, t) : t; return at >= -0.001 && at <= length + 0.001 && <span key={t} aria-hidden="true" className="pointer-events-none absolute bottom-1 z-10 h-2 w-2 -translate-x-1/2 rotate-45 border border-black/50 bg-[#fff]" style={{ left: at * px }} /> })}
        {markersOf({ clip: item, start, end: start + length }).map((t) => <Marker key={t} x={(t - start) * px} top={NAME - 2} label={`Marcador del clip en ${minutes(t)}`} onSeek={() => onSeek(t)} onRemove={() => edit((p) => toggleMarker(p, t, item.id))} />)}
      </div>
    )
  }

  const name = (text, extra) => <span className="absolute inset-x-0 top-0 flex gap-2 truncate px-1.5" style={{ height: NAME, lineHeight: `${NAME}px` }}><span className="truncate">{text}</span>{extra && <span className="opacity-75">{extra}</span>}</span>
  const speedLabel = (item) => (item.reverse ? '⏪ ' : '') + (item.curve ? 'Curva' : speedOf(item) !== 1 ? `${String(speedOf(item)).replace('.', ',')}×` : '')
  const step = [0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300].find((s) => s * px >= 64) ?? 600
  const clipsRow = rows.find((r) => r.list === 'clips')

  return (
    <div className="flex min-h-0 lg:flex-1">
      <div className="relative w-24 shrink-0 overflow-hidden border-r border-border max-lg:hidden">
        <div ref={heads} className="absolute inset-x-0 top-0">
          {rows.map((row) => <TrackHead key={`${row.list}-${row.track}`} row={row} state={stateOf(row)} onChange={(values) => edit((p) => setTrack(p, row.list, row.track, values))} />)}
        </div>
        <div className="absolute inset-x-0 top-0 bg-surface" style={{ height: RULER }} />
      </div>
      <div
        ref={scroller}
        data-timeline
        onScroll={(e) => { if (heads.current) heads.current.style.transform = `translateY(${-e.currentTarget.scrollTop}px)` }}
        onDragOver={dragOver}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setTarget(null); setCaught(null) } }}
        onDrop={drop}
        onPointerMove={(e) => { if (tool === 'cut') setBlade(point(e).x) }}
        onPointerLeave={() => setBlade(null)}
        className="relative min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain"
      >
        <div className="relative min-h-full select-none" style={{ width: `max(100%, ${total * px + PAD * 2 + 240}px)`, height: bottom + 24 }} onContextMenu={(e) => ask(e)} onPointerDown={startBox} onPointerMove={growBox} onPointerUp={endBox} onPointerCancel={endBox}>
          <Ruler
            clock={clock}
            aria-label="Posición"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            className="sticky top-0 z-20 cursor-pointer touch-none outline-none border-b border-border bg-surface text-[11px] tabular-nums text-muted-foreground"
            style={{ height: RULER }}
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); onSeek(timeAt(e), true) }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(timeAt(e), true) }}
          >
            {Array.from({ length: Math.floor((total + 240 / px) / step) + 1 }, (_, i) => <span key={i} className="pointer-events-none absolute bottom-0 h-3.5 border-l border-muted-foreground/40 pl-1 leading-none" style={{ left: PAD + i * step * px }}>{step < 1 ? `${minutes(i * step)},${Math.round((i * step * 10) % 10)}` : minutes(i * step)}</span>)}
            {(project.markers ?? []).map((t) => <Marker key={t} x={PAD + t * px} label={`Marcador en ${minutes(t)}`} onSeek={() => onSeek(t)} onRemove={() => edit((p) => toggleMarker(p, t))} />)}
          </Ruler>
          {rows.map((row) => <span key={`${row.list}-${row.track}`} aria-hidden="true" className={`pointer-events-none absolute inset-x-0 ${row.list === 'clips' ? 'bg-foreground/[.06]' : 'bg-foreground/[.025]'}`} style={{ top: row.top, height: row.height }} />)}

          {rows.map((row) => {
            if (row.list === 'clips') return null
            return project[row.list].filter((i) => (i.track ?? 0) === row.track).map((item) => {
              const common = { item, list: row.list, start: item.at, length: lengthOf(item), row }
              if (row.list === 'captions') return block({ ...common, tint: TINT.captions, label: `Subtítulo: ${captionText(item)}`, children: <span className="block truncate px-1.5">{captionText(item)}</span> })
              if (row.list === 'texts') return block({ ...common, tint: TINT.texts, label: `Texto: ${item.text}`, children: <span className="block truncate px-1.5">{item.text || 'Texto'}</span> })
              if (row.list === 'effects') return block({ ...common, tint: item.type === 'filter' ? TINT.filter : TINT.effects, label: `${item.type === 'filter' ? 'Filtro' : 'Efecto'}: ${effectLabel(item)}`, children: <span className="block truncate px-1.5">{effectLabel(item)}</span> })
              const info = project.media[item.media]
              if (row.list === 'audio') return block({ ...common, tint: TINT.audio, label: `Audio: ${info.name}`, children: <><Wave reverse={item.reverse} key={`Wave-${missing.includes(item.media)}`} media={item.media} kind={info.kind} from={item.in} to={item.out} volume={item.volume * (item.gain ?? 1)} top={NAME} height={row.height - NAME} />{name(info.name, speedLabel(item))}</> })
              return block({
                ...common, tint: info.kind === 'image' ? TINT.image : TINT.overlays, label: `Encima: ${info.name}`,
                children: <>{info.kind === 'image' ? <Still key={`Still-${missing.includes(item.media)}`} media={item.media} height={row.height - NAME} /> : <Strip reverse={item.reverse} key={`Strip-${missing.includes(item.media)}`} media={item.media} info={info} height={row.height - NAME} from={item.in} width={lengthOf(item) * px} px={px} speed={(item.out - item.in) / lengthOf(item)} />}{missing.includes(item.media) && <span className="absolute inset-0 bg-red-500/50" />}{name(missing.includes(item.media) ? `Falta ${info.name}` : info.name, speedLabel(item))}</>,
              })
            })
          })}
          {places.map(({ clip, start, end, overlap }) => {
            const info = project.media[clip.media]
            const film = clipsRow.height - NAME - (clip.hold ? 0 : 16)
            return block({
              item: clip, list: 'clips', start, length: end - start, row: clipsRow, tint: TINT.clips, label: `Clip: ${info.name}`,
              children: (
                <>
                  {info.kind === 'image' ? <Still key={`Still-${missing.includes(clip.media)}`} media={clip.media} height={film} /> : <Strip reverse={clip.reverse} key={`Strip-${missing.includes(clip.media)}`} media={clip.media} info={info} height={film} from={clip.in} width={(end - start) * px} px={px} speed={clip.hold ? 0 : (clip.out - clip.in) / lengthOf(clip)} />}
                  {!clip.hold && <Wave reverse={clip.reverse} key={`Wave-${missing.includes(clip.media)}`} media={clip.media} kind={info.kind} from={clip.in} to={clip.out} volume={clip.volume * (clip.gain ?? 1)} top={NAME + film} height={16} />}
                  {missing.includes(clip.media) && <span className="absolute inset-0 bg-red-500/50" />}
                  {name(missing.includes(clip.media) ? `Falta ${info.name}` : info.name, info.kind === 'image' ? 'Foto' : clip.hold ? 'Congelado' : speedLabel(clip))}
                  {overlap > 0 && <span className="absolute inset-y-0 left-0 bg-[#fff]/25" style={{ width: overlap * px }} />}
                </>
              ),
            })
          })}
          {!moving && joints.map(({ id, time, on }) => {
            const bringing = carried?.kind === 'transition'
            const hit = bringing && target?.joint === id
            return (
              <span key={id} data-block className="absolute z-20 -translate-x-1/2" style={{ left: PAD + time * px, top: clipsRow.top, height: clipsRow.height }}>
                {!on && <span className="pointer-events-none absolute left-1/2 w-0.5 -translate-x-1/2 bg-surface" style={{ height: clipsRow.height }} />}
                {bringing && <span className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-md border-2 transition-all ${hit ? 'w-10 border-[#ffd60a] bg-[#ffd60a]/50' : 'w-6 border-dashed border-[#ffd60a] bg-[#ffd60a]/20'}`} style={{ height: clipsRow.height }} />}
                <button type="button" aria-label={on ? 'Transición entre clips' : 'Poner una transición aquí'} title={on ? 'Cambiar la transición' : 'Poner una transición aquí'} onClick={() => (on ? onTransition(id) : onJoint(id))} className={`absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded transition-all ${on ? 'h-6 w-6 bg-[#fff] text-black' : 'h-4 w-4 bg-[#fff]/80 text-black hover:h-6 hover:w-6 hover:bg-[#fff]'} ${bringing ? 'pointer-events-none' : ''}`}>{on ? <Blend className="h-3.5 w-3.5" /> : <Plus className="h-3 w-3" strokeWidth={2.5} />}</button>
              </span>
            )
          })}
          {target && !target.joint && carried?.kind !== 'transition' && <span aria-hidden="true" className="pointer-events-none absolute z-30 rounded border-2 border-dashed border-link bg-link/20" style={{ left: PAD + target.time * px, width: 3 * px, top: RULER + 3, height: FREE - 6 }} />}
          {box && <span aria-hidden="true" className="pointer-events-none absolute z-40 border border-link bg-link/15" style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }} />}
          {caught !== null && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 z-30 w-px bg-[#30d5c8]" style={{ left: PAD + caught * px, top: RULER }} />}
          {tool === 'cut' && blade !== null && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 z-30 border-l border-dashed border-[#ffd60a]" style={{ left: blade, top: RULER }} />}
          {range && <span aria-label="Franja marcada" className="pointer-events-none absolute bottom-0 top-0 z-10 border-x-2 border-[#ffd60a] bg-[#ffd60a]/10" style={{ left: PAD + range[0] * px, width: Math.max(2, (range[1] - range[0]) * px) }} />}
          <Pointers visit={visit} spotOf={spotOf} />
          <Playhead clock={clock} px={px} />
        </div>
      </div>
      {asked && <MenuList items={menu(asked.id)} onDone={() => setAsked(null)} className="!fixed" style={asked.y > window.innerHeight * 0.6 ? { left: asked.x, bottom: window.innerHeight - asked.y } : { left: asked.x, top: asked.y }} />}
    </div>
  )
}
