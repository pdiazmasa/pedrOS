import { useEffect, useMemo, useRef } from 'react'
import { anglesOf, camAt } from './multicam'
import { innerOf, planOf } from './nest'
import { frameSize, sourceAt } from './model'
import { framesAt } from './player'
import { drawFrame } from './render'
import { useTime } from './useTime'

const SHORT = 90
/** Todas las cámaras a la vez sobre la línea de tiempo: al pulsar una (o su número) se corta y se cambia. */
export default function Cameras({ project, clock, playing, onSwitch }) {
  const now = useTime(clock, (t) => camAt(project, t)?.clip.id)
  const clip = now && project.clips.find((c) => c.id === now)
  const angles = useMemo(() => (clip ? anglesOf(project, clip) : []), [project, clip])
  const box = useRef(null)
  const caches = useRef(new Map())
  const latest = useRef({})
  useEffect(() => { latest.current = { project, angles } })
  const set = clip && project.media[clip.media].angle.set
  useEffect(() => {
    if (!set) return undefined
    let alive = true
    let turn = 0
    let shown = null
    const own = caches.current
    // De una en una y sin prisa: lo primero es que el visor vaya fluido.
    const paint = async () => {
      if (!alive) return
      const { project: p, angles: list } = latest.current
      const time = clock.get()
      const place = camAt(p, time)
      if (place && list.length && (playing || shown !== `${time}|${list.map((a) => a.id)}|${turn % list.length}`)) {
        const angle = list[turn % list.length]
        shown = `${time}|${list.map((a) => a.id)}|${turn % list.length}`
        const canvas = box.current?.querySelector(`[data-cam="${angle.n}"]`)
        const plan = planOf(innerOf(p, angle.id))
        const at = sourceAt(place, time)
        const { width, height } = frameSize(plan.project.format, SHORT)
        if (!own.has(angle.id)) own.set(angle.id, new Map())
        try {
          const frames = await framesAt(plan.project, plan.layers, at, playing, own.get(angle.id), SHORT)
          if (alive && canvas) {
            if (canvas.width !== width) { canvas.width = width; canvas.height = height }
            drawFrame(canvas.getContext('2d'), width, height, { ...plan.project, background: '#000' }, at, frames, plan.places, [])
          }
        } catch (e) { console.warn('Cámara:', e) }
        turn++
      }
      if (alive) timer = setTimeout(paint, playing ? 160 : 60)
    }
    let timer = setTimeout(paint, 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [set, clock, playing])
  if (angles.length < 2) return null
  return (
    <div ref={box} role="group" aria-label="Cámaras" className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border bg-surface px-3 py-2">
      {angles.map((a) => (
        <button key={a.id} type="button" aria-label={`Cámara ${a.n}: ${a.name}`} aria-pressed={a.id === clip.media} title={`${a.name}. Corta aquí y cambia a esta cámara (tecla ${a.n}). Con Alt, cambia el trozo entero.`} onClick={(e) => onSwitch(a.n, e.altKey)} className={`relative h-[72px] shrink-0 overflow-hidden rounded bg-black ${a.id === clip.media ? 'ring-2 ring-link' : 'opacity-80 hover:opacity-100'}`}>
          <canvas data-cam={a.n} width="160" height="90" className="h-full w-auto" />
          <span className={`absolute left-1 top-1 rounded px-1.5 text-xs font-semibold tabular-nums ${a.id === clip.media ? 'bg-link text-[#fff]' : 'bg-black/70 text-[#fff]'}`}>{a.n}</span>
        </button>
      ))}
      <span className="min-w-24 flex-1 text-xs text-muted-foreground max-lg:hidden">Pulsa una cámara o su número para cortar y cambiar. También mientras se reproduce.</span>
    </div>
  )
}
