import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Blend, Captions, Eye, EyeOff, Film, Layers, Lock, LockOpen, Plus, Sparkles, Type, Volume2, VolumeX } from 'lucide-react'
import { TYPE, useCarried } from './carry'
import {
  clamp, compact, jointsOf, durationOf, find, layout, lengthOf, markersOf, placeOf, setTrack, slip, settle, split, TIMED, toClip, toggleMarker, toOverlay, trackState, tracksOf, roll, trim, update, withGroups,
} from './model'
import { MenuList } from './kit'
import Pointers from './Pointers'
import Block, { Marker } from './Block'
import { minutes, useSteadyAll, useTime } from './useTime'

const PAD = 16 // px a cada lado
const SNAP = 12 // px a los que se nota el imán
const EDGE = 24 // px desde un lado en los que la línea de tiempo ya se mueve sola
const RULER = 28
const FREE = 22 // hueco arriba, para soltar en una pista nueva
const GAP = 3
const HEIGHT = { captions: 26, texts: 26, effects: 26, overlays: 48, clips: 76, audio: 46 }
const EMPTY = 20 // pista libre
const ICONS = { captions: Captions, texts: Type, effects: Sparkles, overlays: Layers, clips: Film, audio: AudioLines }
const LABELS = { captions: 'Subtítulos', texts: 'Texto y pegatinas', effects: 'Ajustes y efectos', overlays: 'Vídeo', clips: 'Vídeo base', audio: 'Audio' }

function Playhead({ clock, px }) {
  const time = useTime(clock)
  return <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 top-0 z-30 w-px bg-[#fff]" style={{ transform: `translateX(${PAD + time * px}px)` }}><span className="sticky top-1 -ml-[5px] block h-3.5 w-[11px] rounded-b-md rounded-t-[3px] bg-[#fff]" /></div>
}

function Ruler({ clock, ...props }) {
  const time = useTime(clock, Math.floor)
  return <div role="slider" tabIndex={0} aria-valuenow={time} aria-valuetext={minutes(time)} {...props} />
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
    return <button type="button" aria-label={`${state[key] ? on : off} ${name}`} title={state[key] ? on : off} aria-pressed={Boolean(state[key])} onClick={() => onChange({ [key]: state[key] ? undefined : true })} className={`rounded p-1 transition-opacity hover:bg-surface-elevated ${state[key] ? 'text-link' : 'text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/track:opacity-100'}`}><Icon className="h-3.5 w-3.5" strokeWidth={1.75} /></button>
  }
  const heard = ['clips', 'overlays', 'audio'].includes(row.list) && row.height > EMPTY
  const volume = state.volume ?? 1
  return (
    <div className={`group/track absolute inset-x-0 flex items-center pl-3 pr-1 ${heard ? 'pb-2' : ''}`} style={{ top: row.top, height: row.height }}>
      <Shape className="mr-auto h-3.5 w-3.5 shrink-0 text-muted-foreground/80" strokeWidth={1.75} aria-label={name} />
      {toggle('locked', Lock, LockOpen, 'Desbloquear', 'Bloquear')}
      {row.list !== 'audio' && toggle('hidden', EyeOff, Eye, 'Mostrar', 'Ocultar')}
      {['clips', 'overlays', 'audio'].includes(row.list) && toggle('muted', VolumeX, Volume2, 'Activar sonido', 'Silenciar')}
      {heard && <input type="range" aria-label={`Volumen de ${name}`} title={`Volumen de la pista: ${Math.round(volume * 100)} %. Doble clic: 100 %.`} min="0" max="2" step="0.05" value={volume} onChange={(e) => onChange({ volume: Math.abs(e.target.value - 1) < 0.04 ? undefined : Number(e.target.value) }, 'volumen')} onDoubleClick={() => onChange({ volume: undefined })} className={`absolute bottom-1.5 left-3 right-2 h-1 cursor-pointer transition-opacity ${volume === 1 ? 'opacity-0 focus-visible:opacity-100 group-hover/track:opacity-100' : ''} accent-[#0a84ff]`} />}
    </div>
  )
}

/** Al deslizar un clip se mira lo que hay en el cabezal o, si está en otro sitio, su principio. */
const player = ({ project, item }, clock) => { const { start, end } = placeOf(project, item.id); const now = clock.get(); return now >= start && now < end ? now : start }

export default memo(function Timeline({ project, missing, clock, playing, px, onZoom, magnet, tool, selected, onSelect, onSeek, onOpen, onDropMedia, onDropFiles, onDropItem, onTransition, onJoint, edit, endGroup, range, visit, menu, points, onPoint }) {
  const scroller = useRef(null)
  const heads = useRef(null)
  const drag = useRef(null)
  const anchor = useRef(null) // al hacer zoom, segundo que no se mueve de sitio: { time, x }
  const [moving, setMoving] = useState(null) // clips que se están recolocando: { ids, dx, dy, … }
  const [box, setBox] = useState(null) // marco de selección: { x0, y0, x1, y1 }
  const [asked, setAsked] = useState(null) // menú del botón derecho: { x, y, id }
  const blade = useRef(null) // línea de la cuchilla
  // Solo se dibuja lo que se ve y un poco más a cada lado. Cambia por tramos, no con cada píxel.
  const [sight, setSight] = useState([0, 4000])
  const look = useCallback(() => {
    const view = scroller.current
    const part = Math.max(200, view.clientWidth / 2)
    const n = Math.floor(view.scrollLeft / part)
    const next = [(n - 1) * part, (n + 4) * part]
    setSight((now) => (now[0] === next[0] && now[1] === next[1] ? now : next))
  }, [])
  useLayoutEffect(() => {
    const watch = new ResizeObserver(look)
    watch.observe(scroller.current)
    return () => watch.disconnect()
  }, [look])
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
    look()
  }, [clock, look, px])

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
  /** El clip o la capa sobre la que está el ratón, si lo que se trae puede ir dentro (un efecto o un filtro). */
  function under(event) {
    if (!['effect', 'filter'].includes(carried?.kind) || ['zone', 'adjust', 'lens'].includes(carried.id)) return null
    const { x, y } = point(event)
    const t = (x - PAD) / px
    const row = rows.find((r) => y >= r.top && y < r.top + r.height)
    if (!['clips', 'overlays'].includes(row?.list) || stateOf(row).locked) return null
    const list = row.list === 'clips' ? places : project.overlays.filter((o) => (o.track ?? 0) === row.track).map((o) => ({ clip: o, start: o.at, end: o.at + lengthOf(o) }))
    const place = list.findLast((p) => t >= p.start && t < p.end)
    return place && { ...place, row }
  }
  function dragOver(event) {
    pullTo(event, null, 48) // el navegador sigue avisando con el ratón quieto
    if (['text/editator', 'Files'].some((type) => event.dataTransfer.types.includes(type))) { event.preventDefault(); return }
    if (!event.dataTransfer.types.includes(TYPE)) return
    event.preventDefault()
    const { x } = point(event)
    const joint = carried?.kind === 'transition' ? jointAt(x) : null
    const time = joint ? joint.time : snap(Math.max(0, (x - PAD) / px))
    const clip = joint ? undefined : under(event)?.clip.id
    if (target?.time !== time || target.clip !== clip) setTarget({ time, joint: joint?.id, clip })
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

  /* Al arrastrar algo hasta un lado, o más allá, la línea de tiempo corre hacia ahí aunque el ratón se quede quieto: más deprisa cuanto más lejos. */
  const pull = useRef({ frame: 0 })
  const drags = useRef({})
  const letGo = useCallback(() => { cancelAnimationFrame(pull.current.frame); pull.current = { frame: 0 } }, [])
  useEffect(() => letGo, [letGo])
  /** `name`: qué se repite al correr, con el ratón donde está; su nombre en `drags` o la función. */
  function pullTo({ clientX, clientY, altKey, ctrlKey, metaKey, shiftKey, pointerId, currentTarget }, name, zone = EDGE) {
    const state = pull.current
    state.event = { clientX, clientY, altKey, ctrlKey, metaKey, shiftKey, pointerId, currentTarget }
    if (state.frame) return
    let last = 0
    const tick = (now) => {
      const view = scroller.current
      const rect = view.getBoundingClientRect()
      const x = state.event.clientX
      const beyond = Math.max(0, x - rect.right + zone) - Math.max(0, rect.left + zone - x)
      state.frame = beyond ? requestAnimationFrame(tick) : 0
      if (!beyond) return
      const was = view.scrollLeft
      // El clip que se arrastra estira la zona: se para poco después de lo último que hay.
      if (beyond > 0 && was >= drags.current.most - view.clientWidth) { last = now; return }
      view.scrollLeft += Math.sign(beyond) * Math.min(2600, 240 + Math.abs(beyond) * 12) * Math.min(0.05, last ? (now - last) / 1000 : 0.016)
      last = now
      if (name && view.scrollLeft !== was) (drags.current[name] ?? name)(state.event)
    }
    state.frame = requestAnimationFrame(tick)
  }

  /** Lleva el cabezal a donde está el ratón. Con el imán, se pega a cortes, elementos y marcadores; con Alt no. */
  const scrub = (event) => onSeek(event.altKey ? timeAt(event) : Math.min(duration, snap(timeAt(event), [], false)), true)

  /** Ajusta `t` al cabezal, a los cortes, a los marcadores o al principio si está cerca. */
  function snap(t, skip = [], head = true) {
    const near = magnet ? nearest(t, spans().filter((p) => !skip.includes(p.clip.id)), head) : null
    if (magnet) setCaught(near)
    return near ?? t
  }
  const spans = () => [...places, ...TIMED.flatMap((l) => project[l].map((i) => ({ clip: i, start: i.at, end: i.at + lengthOf(i) })))]
  /** El punto al que se pega `t`, o null si no hay ninguno cerca. `fits`: cuáles valen. */
  function nearest(t, items, head, fits = () => true) {
    const points = [0, ...(head ? [clock.get()] : []), ...(project.markers ?? []), ...items.flatMap((p) => [p.start, p.end, ...markersOf(p)])].filter(fits)
    const near = points.reduce((best, p) => (Math.abs(p - t) < Math.abs(best - t) ? p : best), Infinity)
    return Math.abs(near - t) * px < SNAP ? near : null
  }

  /** Dónde corta la cuchilla: con el imán, se pega como el cabezal; con Alt no. `id`: lo que se corta; sus propios bordes no cuentan, ahí no hay nada que cortar. */
  function aim(event, id) {
    const t = timeAt(event)
    if (!magnet || event.altKey) return [t, false]
    const items = spans()
    const own = items.find((p) => p.clip.id === id)
    const near = nearest(t, items, true, own && ((p) => p > own.start + 0.05 && p < own.end - 0.05))
    return [near ?? t, near !== null]
  }
  /** Lo que hay debajo del ratón. */
  function itemAt(event) {
    const { x, y } = point(event)
    const t = (x - PAD) / px
    const row = rows.find((r) => y >= r.top && y < r.top + r.height)
    if (!row) return undefined
    if (row.list === 'clips') return places.findLast((p) => t >= p.start && t < p.end)?.clip.id
    return project[row.list].findLast((i) => (i.track ?? 0) === row.track && t >= i.at && t < i.at + lengthOf(i))?.id
  }
  function guide(event) {
    if (!blade.current) return
    const [t, stuck] = aim(event, itemAt(event))
    const { style } = blade.current
    blade.current.hidden = false
    style.left = `${stuck ? PAD + t * px : point(event).x}px`
    style.borderLeft = stuck ? '2px solid #30d5c8' : ''
  }

  function begin(event, item, list, mode) {
    if (event.button) return
    event.stopPropagation()
    if (tool === 'cut') {
      const [t] = aim(event, item.id)
      edit((p) => split(p, t, item.id))
      return
    }
    const chosen = selected.includes(item.id)
    const more = event.ctrlKey || event.metaKey || event.shiftKey
    drag.current = { ...point(event), item, list, mode: mode === 'move' && event.altKey && item.in !== undefined && !item.hold ? 'slip' : mode, joint: mode !== 'move' && list === 'clips' && (event.ctrlKey || event.metaKey), project, moved: false, chosen, more, ids: withGroups(project, chosen && !more ? selected : [item.id]) }
    // En el móvil, lo que no está elegido deja desplazar la línea de tiempo.
    if (chosen || event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const now = point(event)
    const [dx, dy] = [now.x - d.x, now.y - d.y]
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    if (d.mode !== 'slip') pullTo(event, 'move')
    if (!d.chosen) onSelect([d.item.id])
    const key = `${d.mode}-${d.item.id}-${d.x}`
    if (d.mode === 'slip') { edit(() => slip(d.project, d.item.id, -dx / px), key); onSeek(player(d, clock), true); return }
    if (d.mode !== 'move') {
      const own = placeOf(d.project, d.item.id)
      const edge = d.mode === 'in' ? own.start : own.end
      const delta = snap(edge + dx / px, d.ids) - edge
      const after = d.mode === 'in' ? d.item.id : d.project.clips[d.project.clips.findIndex((c) => c.id === d.item.id) + 1]?.id
      const next = d.joint ? roll(d.project, after, delta) : trim(d.project, d.item.id, d.mode, delta)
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
    letGo()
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
    pullTo(event, 'growBox')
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
    letGo()
    setBox(null)
    if (!d.moved) { onSelect(d.keep); onSeek(timeAt(event)) }
  }

  useEffect(() => { drags.current = { move, growBox, scrub, most: total * px + PAD * 2 + 240 } })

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

  // Lo que usan los bloques: siempre las mismas funciones, para que solo se repinte el que cambia.
  const on = useSteadyAll({ begin, move, finish, ask, seek: onSeek, select: onSelect, open: onOpen, edit, end: endGroup, point: onPoint, timeAt, catch: (t, own) => snap(t, [], Math.abs(clock.get() - own) > 0.03), pull: pullTo, letGo: () => { letGo(); setCaught(null) } })
  const draw = (item, list, start, length, row, overlap = 0) => {
    const chosen = selected.includes(item.id)
    const left = PAD + start * px
    const width = Math.max(4, length * px)
    if (!chosen && (left > sight[1] || left + width < sight[0])) return null
    const lifted = moving?.ids.includes(item.id)
    const state = stateOf(row)
    return (
      <Block
        key={item.id} on={on} item={item} list={list} start={start} length={length} left={left} width={width} top={row.top} height={row.height} px={px} overlap={overlap}
        info={project.media[item.media]} all={project.media[item.media]?.kind === 'nest' ? project.media : undefined} lost={missing.includes(item.media)} chosen={chosen} alone={chosen && selected.length === 1} cutting={tool === 'cut'} points={points} locked={state.locked} hidden={state.hidden}
        dx={lifted ? moving.dx : null} dy={lifted ? moving.dy : 0} seen0={Math.max(0, sight[0] - left)} seen1={Math.max(0, sight[1] - left)}
      />
    )
  }

  const step = [0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300].find((s) => s * px >= 64) ?? 600
  const clipsRow = rows.find((r) => r.list === 'clips')
  // Donde caería un efecto que va dentro de un clip.
  const inside = target?.clip && find(project, target.clip)
  const within = inside && { ...inside.item, row: inside.list === 'clips' ? clipsRow : rows.find((r) => r.list === inside.list && r.track === (inside.item.track ?? 0)) }

  return (
    <div className="flex min-h-0 lg:flex-1">
      <div className="relative w-[92px] shrink-0 overflow-hidden border-r border-border max-lg:hidden">
        <div ref={heads} className="absolute inset-x-0 top-0">
          {rows.map((row) => <TrackHead key={`${row.list}-${row.track}`} row={row} state={stateOf(row)} onChange={(values, key) => edit((p) => setTrack(p, row.list, row.track, values), key && `${key}-${row.list}-${row.track}`)} />)}
        </div>
        <div className="absolute inset-x-0 top-0 bg-surface" style={{ height: RULER }} />
      </div>
      <div
        ref={scroller}
        data-timeline
        onScroll={(e) => { look(); if (heads.current) heads.current.style.transform = `translateY(${-e.currentTarget.scrollTop}px)` }}
        onDragOver={dragOver}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { letGo(); setTarget(null); setCaught(null) } }}
        onDrop={(e) => { letGo(); drop(e) }}
        onPointerMove={guide}
        onPointerLeave={() => { if (blade.current) blade.current.hidden = true }}
        className="relative min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain"
      >
        <div className="relative min-h-full select-none" style={{ width: `max(100%, ${total * px + PAD * 2 + 240}px)`, height: bottom + 24 }} onContextMenu={(e) => ask(e)} onPointerDown={startBox} onPointerMove={growBox} onPointerUp={endBox} onPointerCancel={endBox}>
          <Ruler
            clock={clock}
            aria-label="Posición"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            className="sticky top-0 z-20 cursor-pointer touch-none outline-none bg-surface text-[10px] tabular-nums text-muted-foreground"
            style={{ height: RULER }}
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { scrub(e); pullTo(e, 'scrub') } }}
            onLostPointerCapture={() => { letGo(); setCaught(null) }}
          >
            {Array.from({ length: Math.floor((total + 240 / px) / step) + 1 }, (_, i) => (PAD + i * step * px < sight[0] - 80 || i * step * px > sight[1] ? null : <span key={i} className="pointer-events-none absolute bottom-1.5 h-2.5 border-l border-foreground/15 pl-1.5 leading-none" style={{ left: PAD + i * step * px }}>{step < 1 ? `${minutes(i * step)},${Math.round((i * step * 10) % 10)}` : minutes(i * step)}</span>))}
            {(project.markers ?? []).map((t) => <Marker key={t} x={PAD + t * px} label={`Marcador en ${minutes(t)}`} onSeek={() => onSeek(t)} onRemove={() => edit((p) => toggleMarker(p, t))} />)}
          </Ruler>
          {rows.map((row) => <span key={`${row.list}-${row.track}`} aria-hidden="true" className={`pointer-events-none absolute inset-x-0 ${row.list === 'clips' ? 'bg-foreground/[.045]' : 'bg-foreground/[.02]'}`} style={{ top: row.top, height: row.height }} />)}

          {rows.map((row) => row.list !== 'clips' && project[row.list].filter((i) => (i.track ?? 0) === row.track).map((item) => draw(item, row.list, item.at, lengthOf(item), row)))}
          {places.map(({ clip, start, end, overlap }) => draw(clip, 'clips', start, end - start, clipsRow, overlap))}
          {!moving && joints.map(({ id, time, on }) => {
            if (PAD + time * px < sight[0] || PAD + time * px > sight[1]) return null
            const bringing = carried?.kind === 'transition'
            if (!on && !bringing && lengthOf(find(project, id).item) * px < 34) return null
            const hit = bringing && target?.joint === id
            return (
              <span key={id} data-block className="absolute z-20 -translate-x-1/2" style={{ left: PAD + time * px, top: clipsRow.top, height: clipsRow.height }}>
                {!on && <span className="pointer-events-none absolute left-1/2 w-0.5 -translate-x-1/2 bg-surface" style={{ height: clipsRow.height }} />}
                {bringing && <span className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-md border-2 transition-all ${hit ? 'w-10 border-[#ffd60a] bg-[#ffd60a]/50' : 'w-6 border-dashed border-[#ffd60a] bg-[#ffd60a]/20'}`} style={{ height: clipsRow.height }} />}
                <button type="button" aria-label={on ? 'Transición entre clips' : 'Poner una transición aquí'} title={on ? 'Cambiar la transición' : 'Poner una transición aquí'} onClick={() => (on ? onTransition(id) : onJoint(id))} className={`absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-all ${on ? 'h-6 w-6 rounded-md bg-[#fff] text-black' : 'group/joint h-2 w-2 rounded-full bg-[#fff] text-black before:absolute before:-inset-1.5 hover:h-6 hover:w-6'} ${bringing ? 'pointer-events-none' : ''}`}>{on ? <Blend className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 opacity-0 group-hover/joint:opacity-100" strokeWidth={2.5} />}</button>
              </span>
            )
          })}
          {within && <span aria-hidden="true" className="pointer-events-none absolute z-30 rounded-md bg-link/30 ring-2 ring-inset ring-link" style={{ left: PAD + within.at * px, width: lengthOf(within) * px, top: within.row.top, height: within.row.height }} />}
          {target && !target.joint && !target.clip && carried?.kind !== 'transition' && <span aria-hidden="true" className="pointer-events-none absolute z-30 rounded border-2 border-dashed border-link bg-link/20" style={{ left: PAD + target.time * px, width: 3 * px, top: RULER + 3, height: FREE - 6 }} />}
          {box && <span aria-hidden="true" className="pointer-events-none absolute z-40 border border-link bg-link/15" style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }} />}
          {caught !== null && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 z-30 w-px bg-[#30d5c8]" style={{ left: PAD + caught * px, top: RULER }} />}
          {tool === 'cut' && <span ref={blade} hidden aria-hidden="true" className="pointer-events-none absolute bottom-0 z-30 border-l border-dashed border-[#ffd60a]" style={{ top: RULER }} />}
          {range && <span aria-label="Franja marcada" className="pointer-events-none absolute bottom-0 top-0 z-10 border-x-2 border-[#ffd60a] bg-[#ffd60a]/10" style={{ left: PAD + range[0] * px, width: Math.max(2, (range[1] - range[0]) * px) }} />}
          <Pointers visit={visit} spotOf={spotOf} />
          <Playhead clock={clock} px={px} />
        </div>
      </div>
      {asked && <MenuList items={menu(asked.id)} onDone={() => setAsked(null)} className="!fixed" style={asked.y > window.innerHeight * 0.6 ? { left: asked.x, bottom: window.innerHeight - asked.y } : { left: asked.x, top: asked.y }} />}
    </div>
  )
})
