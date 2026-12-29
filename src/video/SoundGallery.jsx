import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Pause, Play, Plus } from 'lucide-react'
import { draggable } from './carry'
import { gallery, hear, hearing, hush, looksLike, onHearing } from './gallery'
import { SECONDARY } from './kit'
import { hearSound, SOUNDS } from './sfx'

const OWN = SOUNDS.map(({ id, label, group, length }) => ({ f: id, n: label, g: group, d: length, own: true }))
const clock = (s) => (s < 60 ? `${s < 10 ? String(Math.round(s * 10) / 10).replace('.', ',') : Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`)
const Chip = ({ on, ...props }) => <button type="button" aria-pressed={on} className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${on ? 'bg-foreground/[.16] font-semibold' : 'bg-foreground/[.05] text-muted-foreground hover:text-foreground'}`} {...props} />

/** Efectos de sonido o música libres de derechos: se oyen aquí y se arrastran al montaje. `kind`: 'efectos' o 'musica'. */
export default function SoundGallery({ kind, query, busy, onAdd }) {
  const [lists, setLists] = useState(null)
  const [failed, setFailed] = useState(false)
  const [group, setGroup] = useState('')
  const playing = useSyncExternalStore(onHearing, hearing)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let alive = true
    gallery().then((l) => alive && setLists(l), () => alive && setFailed(true))
    return () => { alive = false }
  }, [turn])
  useEffect(() => hush, [])
  const all = useMemo(() => [...(kind === 'efectos' ? OWN : []), ...(lists?.[kind] ?? [])], [kind, lists])
  const groups = [...new Set(all.map((s) => s.g))]
  const shown = all.filter((s) => (!group || s.g === group) && (!query.trim() || looksLike(s, query.trim())))
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-1"><Chip on={!group} onClick={() => setGroup('')}>Todo</Chip>{groups.map((g) => <Chip key={g} on={group === g} onClick={() => setGroup(g)}>{g}</Chip>)}</div>
      {groups.filter((g) => shown.some((s) => s.g === g)).map((g) => (
        <section key={g} className="mb-3">
          <h3 className="mb-1 text-xs font-semibold text-foreground-secondary">{g}</h3>
          <div className={`grid gap-1.5 ${kind === 'efectos' ? 'grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]'}`}>
            {shown.filter((s) => s.g === g).map((s) => (
              <div key={s.f} {...draggable('sound', s.f)} title={s.n} className={`group flex h-9 cursor-grab items-center gap-1 rounded bg-surface-elevated px-1 text-xs [contain-intrinsic-height:36px] [content-visibility:auto] hover:bg-border ${playing === s.f ? 'ring-1 ring-link' : ''}`}>
                <button type="button" aria-label={`${playing === s.f ? 'Parar' : 'Oír'} ${s.n}`} onClick={() => (s.own ? (hush(), hearSound(s.f)) : hear(s))} className="rounded p-1 text-link hover:bg-background">{playing === s.f ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}</button>
                <span className="min-w-0 flex-1 truncate">{s.n}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground group-focus-within:hidden group-hover:hidden">{clock(s.d)}</span>
                <button type="button" aria-label={`Añadir ${s.n}`} disabled={busy} onClick={() => { hush(); onAdd(s.f) }} className="rounded-full bg-primary p-0.5 text-primary-foreground opacity-0 focus:opacity-100 group-hover:opacity-100 max-lg:opacity-100"><Plus className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        </section>
      ))}
      {failed ? <p className="p-3 text-center text-xs text-muted-foreground">No se ha podido abrir la galería. ¿Hay conexión?<button type="button" onClick={() => { setFailed(false); setTurn(turn + 1) }} className={`mx-auto mt-2 block ${SECONDARY}`}>Reintentar</button></p>
        : !lists ? <p role="status" className="p-3 text-center text-xs text-muted-foreground">Abriendo la galería…</p>
          : !shown.length && <p className="p-3 text-center text-xs text-muted-foreground">No hay nada con ese nombre.</p>}
    </>
  )
}
