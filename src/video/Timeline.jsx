import { useEffect, useMemo, useRef, useState } from 'react'
import { clamp, clipsEnd, durationOf, layout, lengthOf, moveClip, speedOf, trim, update } from './model'
import { useTime } from './useTime'
import { card, PEAKS, stepFor, thumbnail, waveform } from './library'

const PAD = 16 // px a cada lado
const SNAP = 8 // px
const HEIGHT = { texts: 32, overlays: 40, clips: 60, audio: 40 }

/** Miniaturas del trozo que se ve. */
function Strip({ media, info, from, width, px, speed, height = HEIGHT.clips }) {
  const [images, setImages] = useState({})
  const tile = Math.max(24, height * (info.width / info.height))
  const count = Math.ceil(width / tile)
  const step = stepFor((width * speed) / px)
  const last = Math.max(0, Math.floor((info.duration - 0.1) / step))
  const slots = Array.from({ length: count }, (_, i) => clamp(Math.round((from + ((i + 0.5) * tile * speed) / px) / step), 0, last) * step)
  const wanted = [...new Set(slots)].join()
  useEffect(() => {
    let alive = true
    for (const slot of wanted.split(',').map(Number)) thumbnail(media, slot).then((url) => alive && url && setImages((now) => (now[slot] ? now : { ...now, [slot]: url }))).catch(() => {})
    return () => { alive = false }
  }, [media, wanted])
  const near = (slot) => images[slot] ?? images[Object.keys(images).reduce((best, key) => (Math.abs(key - slot) < Math.abs(best - slot) ? key : best), Infinity)]
  return (
    <span className="absolute inset-0 flex overflow-hidden rounded-md" aria-hidden="true">
      {slots.map((slot, i) => { const url = near(slot); return url && <img key={i} src={url} alt="" draggable="false" className="h-full shrink-0 object-cover" style={{ width: tile }} /> })}
    </span>
  )
}

/** Una foto o un logo repetido a lo largo del bloque. */
function Still({ media, name }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let alive = true
    card({ id: media, kind: 'image', file: { name } }).then((c) => alive && setUrl(c.url)).catch(() => {})
    return () => { alive = false }
  }, [media, name])
  return url && <span aria-hidden="true" className="absolute inset-0 bg-contain bg-repeat-x" style={{ backgroundImage: `url(${url})` }} />
}

function Wave({ media, kind, from, to }) {
  const [peaks, setPeaks] = useState(null)
  useEffect(() => {
    let alive = true
    waveform(media, kind).then((p) => alive && setPeaks(p)).catch(() => {})
    return () => { alive = false }
  }, [media, kind])
  const path = useMemo(() => {
    if (!peaks) return ''
    const part = Array.from({ length: 300 }, (_, i) => {
      const a = Math.floor((from + ((to - from) * i) / 300) * PEAKS)
      const b = Math.max(a + 1, Math.floor((from + ((to - from) * (i + 1)) / 300) * PEAKS))
      let top = 0
      for (let n = a; n < b; n++) top = Math.max(top, peaks[n] ?? 0)
      return Math.max(0.02, top)
    })
    return part.map((v, i) => `M${i + 0.5} ${50 - v * 45}V${50 + v * 45}`).join('')
  }, [peaks, from, to])
  return <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full"><path d={path} stroke="currentColor" strokeWidth="0.8" opacity="0.5" /></svg>
}

function Playhead({ clock, px }) {
  const time = useTime(clock)
  return <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 top-0 z-30 w-0.5 bg-red-500" style={{ transform: `translateX(${PAD + time * px - 1}px)` }}><span className="absolute -left-1 top-0 h-2.5 w-2.5 rounded-full bg-red-500" /></div>
}

function Ruler({ clock, ...props }) {
  const time = useTime(clock, Math.floor)
  return <div role="slider" tabIndex={0} aria-valuenow={time} aria-valuetext={minutes(time)} {...props} />
}

/** Reparte en filas lo que se solapa. */
function rows(items) {
  const ends = []
  return items.map((item) => {
    let row = ends.findIndex((end) => end <= item.at + 0.001)
    if (row < 0) row = ends.length
    ends[row] = item.at + lengthOf(item)
    return { item, row }
  })
}

const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function Timeline({ project, missing, captions, onCaption, clock, playing, px, selected, onSelect, onSeek, onDropMedia, edit, endGroup }) {
  const scroller = useRef(null)
  const drag = useRef(null)
  const [moving, setMoving] = useState(null) // clip que se está recolocando: { id, dx }
  const places = useMemo(() => layout(project), [project])
  const duration = durationOf(project)
  const texts = useMemo(() => rows([...project.texts].sort((a, b) => a.at - b.at)), [project.texts])
  const audio = useMemo(() => rows([...project.audio].sort((a, b) => a.at - b.at)), [project.audio])
  const overlays = useMemo(() => rows([...project.overlays].sort((a, b) => a.at - b.at)), [project.overlays])
  const total = Math.max(duration, ...[...project.audio, ...project.overlays].map((a) => a.at + lengthOf(a)), 5)

  // Al reproducir, la línea de tiempo acompaña.
  useEffect(() => {
    if (!playing) return undefined
    return clock.subscribe(() => {
      const view = scroller.current
      const x = PAD + clock.get() * px
      if (x > view.scrollLeft + view.clientWidth * 0.8 || x < view.scrollLeft) view.scrollLeft = x - view.clientWidth * 0.2
    })
  }, [clock, playing, px])

  const timeAt = (event) => clamp((event.clientX - scroller.current.getBoundingClientRect().left + scroller.current.scrollLeft - PAD) / px, 0, duration)

  /** Soltar un archivo del panel: el vídeo entra entre clips; el audio, donde se suelta. */
  function dropMedia(event) {
    const id = event.dataTransfer.getData('text/editator')
    if (!id) return
    event.preventDefault()
    const t = Math.max(0, (event.clientX - scroller.current.getBoundingClientRect().left + scroller.current.scrollLeft - PAD) / px)
    onDropMedia(id, clipsEnd(project) ? Math.min(t, clipsEnd(project)) : 0, places.filter((p) => (p.start + p.end) / 2 < t).length)
  }

  /** Ajusta `t` al cabezal, a los cortes o al principio si está cerca. */
  function snap(t, skip) {
    const points = [0, clock.get(), ...places.flatMap((p) => [p.start, p.end]), ...[...project.audio, ...project.texts, ...project.overlays].filter((i) => i.id !== skip).flatMap((i) => [i.at, i.at + lengthOf(i)])]
    const near = points.reduce((best, p) => (Math.abs(p - t) < Math.abs(best - t) ? p : best), Infinity)
    return Math.abs(near - t) * px < SNAP ? near : t
  }

  function begin(event, item, list, mode) {
    if (event.button) return
    event.stopPropagation()
    const chosen = selected === item.id
    drag.current = { x: event.clientX, item, list, mode, project, moved: false, chosen }
    // En el móvil, lo que no está elegido deja desplazar la línea de tiempo.
    if (chosen || event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const dx = event.clientX - d.x
    if (!d.moved && Math.abs(dx) < 4) return
    d.moved = true
    if (!d.chosen) onSelect(d.item.id)
    const key = `${d.mode}-${d.item.id}-${d.x}`
    if (d.mode !== 'move') {
      let delta = dx / px
      if (d.list !== 'clips') {
        const edge = d.mode === 'in' ? d.item.at : d.item.at + lengthOf(d.item)
        delta = snap(edge + delta, d.item.id) - edge
      }
      const next = trim(d.project, d.item.id, d.mode, delta)
      edit(() => next, key)
      if (d.list === 'clips') {
        const place = layout(next).find((p) => p.clip.id === d.item.id)
        onSeek(d.mode === 'in' ? place.start + place.overlap : place.end - 0.03, true)
      }
    } else if (d.list === 'clips') {
      setMoving({ id: d.item.id, dx })
    } else {
      const length = lengthOf(d.item)
      const raw = Math.max(0, d.item.at + dx / px)
      const start = snap(raw, d.item.id)
      const at = start !== raw ? start : Math.max(0, snap(raw + length, d.item.id) - length)
      edit(() => update(d.project, d.item.id, { at: Math.round(at * 1000) / 1000 }), key)
    }
  }

  function finish(event) {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) {
      if (event.type === 'pointerup') { onSelect(d.item.id); if (d.mode === 'move') onSeek(timeAt(event)) }
    } else if (moving) {
      const own = places.find((p) => p.clip.id === moving.id)
      const center = (own.start + own.end) / 2 + moving.dx / px
      const index = places.filter((p) => p.clip.id !== moving.id && (p.start + p.end) / 2 < center).length
      if (index !== places.indexOf(own)) edit((p) => moveClip(p, moving.id, index))
    }
    setMoving(null)
    endGroup()
  }

  const block = (item, list, start, length, top, label, children) => {
    const chosen = selected === item.id
    const width = Math.max(6, length * px)
    const shift = moving?.id === item.id ? moving.dx : 0
    const handlers = (mode) => ({ onPointerDown: (e) => begin(e, item, list, mode), onPointerMove: move, onPointerUp: finish, onPointerCancel: finish })
    return (
      <div key={item.id} className={`absolute ${shift ? 'z-20 opacity-80' : chosen ? 'z-10' : ''}`} style={{ left: PAD + start * px, width, top, height: HEIGHT[list] - 4, transform: shift ? `translateX(${shift}px)` : undefined }}>
        <button
          type="button"
          aria-label={label}
          aria-pressed={chosen}
          {...handlers('move')}
          onKeyDown={(e) => { if (e.key === 'Enter') onSelect(item.id) }}
          className={`relative block h-full w-full overflow-hidden rounded-md text-left text-xs ${chosen ? 'touch-none' : 'touch-manipulation'} ${list === 'clips' || list === 'overlays' ? 'bg-surface-elevated' : list === 'audio' ? 'bg-primary/15 text-link' : 'bg-foreground/10'}`}
        >
          {children}
        </button>
        {chosen && (
          <>
            <span className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-primary" />
            {['in', 'out'].map((edge) => (
              <span key={edge} {...handlers(edge)} className={`absolute inset-y-0 flex w-5 cursor-ew-resize touch-none items-center justify-center ${edge === 'in' ? '-left-2.5' : '-right-2.5'}`}>
                <span className="flex h-full w-2.5 items-center justify-center rounded-sm bg-primary"><span className="h-3 w-px bg-white" /></span>
              </span>
            ))}
          </>
        )}
      </div>
    )
  }

  const textRows = Math.max(0, ...texts.map((t) => t.row + 1))
  const audioRows = Math.max(0, ...audio.map((a) => a.row + 1))
  const topTexts = 28 + (captions.length ? 26 : 0)
  const topOverlays = topTexts + textRows * HEIGHT.texts
  const topClips = topOverlays + Math.max(0, ...overlays.map((o) => o.row + 1)) * HEIGHT.overlays
  const topAudio = topClips + HEIGHT.clips
  const step = [1, 2, 5, 10, 30, 60, 120, 300].find((s) => s * px >= 56) ?? 600

  return (
    <div ref={scroller} data-timeline onDragOver={(e) => { if (e.dataTransfer.types.includes('text/editator')) e.preventDefault() }} onDrop={dropMedia} className="relative overflow-x-auto lg:max-h-[38vh] overscroll-x-contain rounded-lg bg-surface">
      <div className="relative select-none" style={{ width: total * px + PAD * 2 + 80, height: topAudio + audioRows * HEIGHT.audio + 12 }} onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null) }}>
        <Ruler
          clock={clock}
          aria-label="Posición"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          className="absolute inset-x-0 top-0 h-7 cursor-pointer touch-none text-[11px] tabular-nums text-muted-foreground"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onSeek(timeAt(e)) }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(timeAt(e), true) }}
        >
          {Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => <span key={i} className="absolute top-1.5 border-l border-border pl-1" style={{ left: PAD + i * step * px }}>{minutes(i * step)}</span>)}
        </Ruler>
        {captions.map((c) => (
          <button key={c.key} type="button" aria-label={`Subtítulo: ${c.words.map((w) => w.w).join(' ')}`} onClick={() => onCaption(c.at)} className="absolute top-7 h-[22px] touch-manipulation overflow-hidden truncate rounded bg-[#ff9f0a]/25 px-1 text-left text-[11px]" style={{ left: PAD + c.at * px, width: Math.max(3, (c.end - c.at) * px - 1) }}>
            {c.words.map((w) => w.w).join(' ')}
          </button>
        ))}
        {texts.map(({ item, row }) => block(item, 'texts', item.at, item.duration, topTexts + row * HEIGHT.texts, `Texto: ${item.text}`, <span className="block truncate px-2">{item.text}</span>))}
        {overlays.map(({ item, row }) => {
          const info = project.media[item.media]
          return block(item, 'overlays', item.at, lengthOf(item), topOverlays + row * HEIGHT.overlays, `Encima: ${info.name}`, (
            <>
              {info.kind === 'image' ? <Still media={item.media} name={info.name} /> : <Strip media={item.media} info={info} height={HEIGHT.overlays} from={item.in} width={lengthOf(item) * px} px={px} speed={speedOf(item)} />}
              <span className={`absolute bottom-0.5 left-1 max-w-[calc(100%-.5rem)] truncate rounded px-1 text-[#fff] ${missing.includes(item.media) ? 'bg-red-500' : 'bg-black/70'}`}>{info.name}</span>
            </>
          ))
        })}
        {places.map(({ clip, start, end, overlap }) => {
          const info = project.media[clip.media]
          return block(clip, 'clips', start, end - start, topClips, `Clip: ${info.name}`, (
            <>
              {info.kind === 'image' ? <Still media={clip.media} name={info.name} /> : <Strip media={clip.media} info={info} from={clip.in} width={(end - start) * px} px={px} speed={clip.hold ? 0 : speedOf(clip)} />}
              {missing.includes(clip.media) && <span className="absolute inset-0 truncate bg-red-500/25 px-2 py-1">Falta {info.name}</span>}
              {(clip.hold || speedOf(clip) !== 1) && <span className="absolute bottom-0.5 left-1 rounded bg-black/70 px-1 text-[#fff]">{info.kind === 'image' ? 'Foto' : clip.hold ? 'Congelado' : `${String(speedOf(clip)).replace('.', ',')}×`}</span>}
              {overlap > 0 && <span className="absolute inset-y-0 left-0 bg-primary/60" style={{ width: overlap * px }} />}
            </>
          ))
        })}
        {places.slice(1).map(({ clip, start }) => <span key={clip.id} aria-hidden="true" className="pointer-events-none absolute w-px bg-background" style={{ left: PAD + start * px, top: topClips, height: HEIGHT.clips - 4 }} />)}
        {audio.map(({ item, row }) => block(item, 'audio', item.at, lengthOf(item), topAudio + row * HEIGHT.audio, `Audio: ${project.media[item.media].name}`, (
          <>
            <Wave media={item.media} kind={project.media[item.media].kind} from={item.in} to={item.out} />
            <span className="relative block truncate px-2 py-0.5">{project.media[item.media].name}</span>
          </>
        )))}
        <Playhead clock={clock} px={px} />
      </div>
    </div>
  )
}
