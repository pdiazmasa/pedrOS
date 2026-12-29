import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { cancelJob, nameOf, remaining } from './jobs'
import { Icon } from './kit'

/** Lo que está en marcha: qué es, por dónde va, cuánto falta y un botón para cancelarlo. */
export default function JobBar({ jobs, className = '' }) {
  const shown = jobs.filter((j) => !j.done && j.shown)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!shown.length) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [shown.length])
  if (!shown.length) return null
  return (
    <div className={`space-y-2.5 ${className}`}>
      {shown.map((job) => {
        const left = remaining(job, now)
        const percent = job.progress === null ? null : Math.round(job.progress * 100)
        return (
          <div key={job.id} className="flex items-center gap-1 text-xs">
            <div className="min-w-0 flex-1">
              <p className="flex justify-between gap-3"><span className="truncate">{nameOf(job.op)}</span><span className="shrink-0 tabular-nums text-foreground-secondary">{percent === null ? '' : `${percent} %`}</span></p>
              <span role="progressbar" aria-label={nameOf(job.op)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined} className="my-1 block h-1.5 overflow-hidden rounded-full bg-foreground/[.12]"><span className={`block h-full rounded-full bg-link transition-[width] duration-500 ${percent === null ? 'w-1/3 animate-pulse' : ''}`} style={percent === null ? undefined : { width: `${Math.max(1, percent)}%` }} /></span>
              <p className="flex justify-between gap-3 text-[11px] tabular-nums text-muted-foreground"><span className="truncate">{job.text}</span><span className="shrink-0">{left && `queda ${left}`.replace('queda uno', 'quedan uno').replace('queda una', 'quedan una')}</span></p>
            </div>
            <Icon icon={X} label={`Cancelar: ${nameOf(job.op)}`} title="Cancelar" onClick={() => cancelJob(job.id)} />
          </div>
        )
      })}
    </div>
  )
}
