import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Pause, Play, Plus, X } from 'lucide-react'
import { Wave } from './Block'
import { Icon, PRIMARY } from './kit'
import { importFiles } from './library'
import { clamp, emptyProject, formatNear } from './model'
import { Player } from './player'
import { createClock, useTime } from './useTime'

const LEAST = 0.1 // s, lo mínimo que se puede marcar
const said = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')},${Math.floor((s * 10) % 10)}`
/** Un montaje con ese archivo y nada más. */
function alone({ id, ...media }) {
  const blank = emptyProject(media.kind === 'audio' ? '16:9' : formatNear(media.width / media.height))
  const item = { id: 'solo', media: id, at: 0, in: 0, out: media.duration ?? 0, volume: 1 }
  return { ...blank, fps: clamp(Math.round(media.fps) || 30, 24, 60), media: { [id]: media }, ...(media.kind === 'audio' ? { audio: [item] } : { clips: [{ ...item, zoom: 1, x: 0, y: 0, fit: 'contain', ...(media.kind === 'image' && { hold: 3 }) }] }) }
}

const Now = ({ clock, total }) => <span className="whitespace-nowrap text-[13px] tabular-nums"><b className="font-semibold text-link">{useTime(clock, said)}</b><span className="text-xs text-muted-foreground"> / {said(total)}</span></span>
const Needle = ({ clock, total }) => <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 rounded-full bg-[#fff]" style={{ left: `${useTime(clock, (t) => (t / total) * 100)}%` }} />

/**
 * Ver un archivo de «Medios» sin ponerlo en el montaje, y marcar el trozo que interesa: al añadirlo o arrastrarlo entra solo ese trozo.
 * `marks`: Map con lo marcado en cada archivo, para encontrarlo igual al volver.
 */
export default function SourceView({ item, marks, busy, onAdd, onClose }) {
  const [media, setMedia] = useState(null)
  const [problem, setProblem] = useState('')
  const [playing, setPlaying] = useState(false)
  const [clock] = useState(createClock)
  const canvas = useRef(null)
  const player = useRef(null)
  const strip = useRef(null)
  const drag = useRef(null) // 'in', 'out' o 'now'
  const total = media?.duration ?? 0
  const [range, setRange] = useState(() => marks.get(item.id) ?? null)
  const [from, to] = [range?.in ?? 0, range?.out ?? total]

  useEffect(() => {
    let alive = true
    importFiles([{ file: item.file }]).then(([found]) => alive && setMedia(found)).catch((e) => { console.error('Ver archivo:', e); if (alive) setProblem(e.message || 'No se puede leer este archivo.') })
    return () => { alive = false }
  }, [item])
  const project = useMemo(() => media && alone(media), [media])
  useEffect(() => {
    if (!project) return undefined
    const current = new Player(canvas.current, clock.set, setPlaying)
    player.current = current
    current.auto = true
    current.setProject(project)
    current.seek(marks.get(item.id)?.in ?? 0)
    return () => { current.close(); player.current = null }
  }, [project, clock, item.id, marks])
  // Lo marcado se para donde acaba.
  useEffect(() => clock.subscribe(() => { const now = player.current; const end = marks.get(item.id)?.out; if (now?.playing && end && clock.get() >= end && now.began < end) { now.pause(); now.seek(end) } }), [clock, item.id, marks])

  function mark(edge, time) {
    const next = { in: from, out: to, [edge]: edge === 'in' ? clamp(time, 0, to - LEAST) : clamp(time, from + LEAST, total) }
    next.in = Math.round(next.in * 1000) / 1000
    next.out = Math.floor(next.out * 1000) / 1000
    const whole = next.in < 0.01 && next.out > total - 0.01
    if (whole) marks.delete(item.id); else marks.set(item.id, next)
    setRange(whole ? null : next)
    return next[edge]
  }
  function toggle() {
    const now = player.current
    if (!now || !total) return
    if (now.playing) { now.pause(); return }
    const start = now.time >= to - 0.05 ? from : now.time
    now.began = start
    now.play(start)
  }
  const step = (way) => player.current?.seek(player.current.time + way / (project?.fps ?? 30))
  const onKey = (event) => {
    if (event.target.closest?.('input:not([type=range]), textarea, dialog') || event.ctrlKey || event.metaKey || event.altKey) return
    const act = { escape: onClose, ...(total && { ' ': toggle, arrowleft: () => step(-1), arrowright: () => step(1), home: () => player.current?.seek(from), end: () => player.current?.seek(to), i: () => mark('in', clock.get()), o: () => mark('out', clock.get()) }) }[event.key.toLowerCase()]
    if (!act) return
    // Mientras se ve un archivo, estas teclas son suyas y no del montaje.
    event.preventDefault()
    event.stopPropagation()
    act()
  }
  const keys = useRef(onKey)
  useEffect(() => { keys.current = onKey })
  useEffect(() => {
    const listen = (event) => keys.current(event)
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [])

  const timeAt = (event) => { const rect = strip.current.getBoundingClientRect(); return clamp((event.clientX - rect.left) / rect.width, 0, 1) * total }
  function begin(event) {
    if (event.button || !total) return
    strip.current.setPointerCapture(event.pointerId)
    drag.current = event.target.dataset.edge ?? 'now'
    if (player.current?.playing) player.current.pause()
    move(event)
  }
  function move(event) {
    if (!drag.current) return
    const time = timeAt(event)
    player.current?.seek(drag.current === 'now' ? time : mark(drag.current, time), true)
  }
  const percent = (s) => `${(s / total) * 100}%`
  const carry = (event) => { event.dataTransfer.setData('text/editator', item.id); event.dataTransfer.effectAllowed = 'copy' }

  return (
    <section aria-label={`Viendo ${item.file.name}`} className="absolute inset-0 z-30 flex flex-col bg-black">
      <div className="flex h-10 shrink-0 items-center gap-2 bg-surface pl-3 pr-1.5">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={item.file.name}>{item.file.name}</span>
        <Icon icon={X} label="Volver al montaje" title="Volver al montaje (Esc)" onClick={onClose} />
      </div>
      <div draggable={Boolean(media)} onDragStart={carry} onClick={toggle} className="relative flex min-h-0 flex-1 cursor-grab items-center justify-center p-1.5">
        <canvas ref={canvas} aria-label="Vista del archivo" className={`h-full w-full object-contain ${media && media.kind !== 'audio' ? '' : 'invisible absolute'}`} />
        {media?.kind === 'audio' && <AudioLines aria-hidden="true" className="h-14 w-14 text-muted-foreground" strokeWidth={1.25} />}
        {problem && <p role="alert" className="p-6 text-center text-sm text-muted-foreground">{problem}</p>}
      </div>
      <div className="shrink-0 bg-surface px-3 pb-1.5 pt-2.5">
        {total > 0 && (
          <div ref={strip} role="slider" aria-label="Por dónde va" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(from)} tabIndex={-1} onPointerDown={begin} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} className="relative h-10 cursor-pointer touch-none select-none rounded-md outline-none bg-foreground/[.07] text-foreground/40">
            <Wave media={media.id} kind={media.kind} from={0} to={total} top={4} height={36} />
            <span className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/60" style={{ width: percent(from) }} />
            <span className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-black/60" style={{ left: percent(to) }} />
            <span className={`pointer-events-none absolute inset-y-0 rounded-md border-2 ${range ? 'border-[#ffd60a]' : 'border-foreground/25'}`} style={{ left: percent(from), width: percent(to - from) }} />
            {[['in', from, 'Principio del trozo (I)'], ['out', to, 'Final del trozo (O)']].map(([edge, at, label]) => (
              <span key={edge} data-edge={edge} title={label} className={`absolute inset-y-0 z-20 flex w-3 cursor-ew-resize items-center justify-center ${edge === 'in' ? 'rounded-l-md' : '-translate-x-full rounded-r-md'} ${range ? 'bg-[#ffd60a]' : 'bg-foreground/25'}`} style={{ left: percent(at) }}><span className="pointer-events-none h-3.5 w-0.5 rounded-full bg-black/50" /></span>
            ))}
            <Needle clock={clock} total={total} />
          </div>
        )}
        <div className="mt-1 grid h-11 grid-cols-[1fr_auto_1fr] items-center">
          <span>{total > 0 && <Now clock={clock} total={total} />}</span>
          {total > 0 ? <button type="button" aria-label={playing ? 'Pausar' : 'Reproducir'} title="Espacio" onClick={toggle} className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-background transition-transform hover:scale-105 active:scale-95">{playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}</button> : <span />}
          <span className="flex justify-end"><button type="button" disabled={!media || busy} onClick={onAdd} title={range ? 'Añadir solo el trozo marcado' : 'Añadir al montaje'} className={`flex items-center gap-1.5 ${PRIMARY}`}><Plus className="h-4 w-4" strokeWidth={2} />{range ? `Añadir ${said(to - from).replace(/^0:0?/, '')} s` : 'Añadir'}</button></span>
        </div>
      </div>
    </section>
  )
}
