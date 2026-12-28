import { useEffect, useRef, useState } from 'react'
import { AudioLines, Blend, Captions, FolderOpen, Plus, Search, SquarePlay, Type, WandSparkles } from 'lucide-react'
import { FIELD, PRIMARY, QUIET, SECONDARY } from './kit'
import { card } from './library'
import { FILTERS } from './look'
import { TRANSITIONS } from './model'
import Sample from './Sample'

const TABS = [
  { id: 'video', label: 'Medios', icon: SquarePlay }, { id: 'audio', label: 'Audio', icon: AudioLines }, { id: 'text', label: 'Texto', icon: Type },
  { id: 'transition', label: 'Transiciones', icon: Blend }, { id: 'captions', label: 'Subtítulos', icon: Captions }, { id: 'filter', label: 'Filtros', icon: WandSparkles },
]
const TEXTS = [
  { id: 'outline', label: 'Borde', className: '[text-shadow:0_0_3px_#000,0_0_3px_#000,0_0_3px_#000]' },
  { id: 'box', label: 'Caja', className: 'rounded bg-black px-2' },
  { id: 'plain', label: 'Limpio', className: '' },
]
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-2 gap-y-2.5'
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Pestañas del módulo: van en su barra. */
export function MediaTabs({ tab, onTab }) {
  return (
    <div role="tablist" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
      {TABS.map(({ id, label, icon }) => {
        const Shape = icon
        return (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className={`flex h-12 shrink-0 flex-col items-center justify-center gap-1 px-2.5 text-[11px] leading-none ${tab === id ? 'text-link' : 'text-foreground-secondary hover:text-foreground'}`}>
            <Shape className="h-[18px] w-[18px]" strokeWidth={1.6} />{label}
          </button>
        )
      })}
    </div>
  )
}

function Card({ item, used, disabled, onAdd }) {
  const ref = useRef(null)
  const [info, setInfo] = useState(null)
  useEffect(() => {
    let alive = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      card(item).then((c) => alive && setInfo(c)).catch(() => alive && setInfo({ broken: true }))
    })
    observer.observe(ref.current)
    return () => { alive = false; observer.disconnect() }
  }, [item.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const broken = info?.broken
  return (
    <li ref={ref} draggable={!broken} onDragStart={(e) => { e.dataTransfer.setData('text/editator', item.id); e.dataTransfer.effectAllowed = 'copy' }} onDoubleClick={() => !broken && !disabled && onAdd(item)} title={item.file.name} className={`group relative ${broken ? 'opacity-40' : 'cursor-grab'}`}>
      <div className="flex aspect-video items-center justify-center overflow-hidden rounded bg-background ring-link group-hover:ring-1">
        {info?.url ? <img src={info.url} alt="" draggable="false" className="h-full w-full object-contain" /> : item.kind === 'audio' && <AudioLines className="h-7 w-7 text-link" strokeWidth={1.5} />}
      </div>
      {used && <span className="absolute left-1 top-1 rounded-sm bg-black/75 px-1 text-[10px] text-[#fff]">Añadido</span>}
      {info?.duration && <span className="absolute right-1 top-1 rounded-sm bg-black/60 px-1 text-[10px] tabular-nums text-[#fff] group-hover:opacity-0">{clock(info.duration)}</span>}
      {!broken && <button type="button" aria-label={`Añadir ${item.file.name}`} disabled={disabled} onClick={() => onAdd(item)} className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"><Plus className="h-3.5 w-3.5" /></button>}
      <span className="mt-1 block truncate text-[11px] text-muted-foreground">{broken ? 'No se puede leer' : item.file.name}</span>
    </li>
  )
}

/** Lo que se puede añadir al montaje. `files`: [{ id, file, kind }]. */
export default function MediaPanel({ files, folder, canFolder, used, busy, onFolder, onPick, onAdd, onText, onTransition, onFilter, tab, children }) {
  const [query, setQuery] = useState('')
  const isMedia = tab === 'video' || tab === 'audio'
  const shown = files.filter((f) => (tab === 'video' ? ['video', 'image'].includes(f.kind) : f.kind === tab) && f.file.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isMedia && (
        <div className="flex shrink-0 items-center gap-2 p-2">
          {canFolder && !folder ? <button type="button" onClick={onFolder} className={`flex shrink-0 items-center gap-1.5 ${PRIMARY}`}><FolderOpen className="h-4 w-4" strokeWidth={1.75} />Elegir carpeta</button> : null}
          <button type="button" disabled={busy} onClick={() => onPick(tab)} className={`shrink-0 ${SECONDARY}`}>Importar</button>
          <span className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><input type="search" aria-label="Buscar en los medios" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-7`} /></span>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {isMedia && <ul className={GRID}>{shown.map((item) => <Card key={item.id} item={item} used={used.has(item.id)} disabled={busy} onAdd={onAdd} />)}</ul>}
        {tab === 'text' && (
          <div className={GRID}>
            {TEXTS.map(({ id, label, className }) => <button key={id} type="button" onClick={() => onText(id)} className="flex aspect-video items-center justify-center rounded bg-[#48484a] font-bold text-[#fff] hover:ring-2 hover:ring-primary"><span className={className}>{label}</span></button>)}
          </div>
        )}
        {tab === 'captions' && children}
        {tab === 'transition' && (
          <div className={GRID}>
            {TRANSITIONS.slice(1).map(({ id, label }) => <button key={id} type="button" onClick={() => onTransition(id)} className="text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded hover:ring-2 hover:ring-primary"><Sample transition={id} /></span>{label}</button>)}
          </div>
        )}
        {tab === 'filter' && (
          <div className={GRID}>
            {[{ id: null, label: 'Ninguno' }, ...FILTERS].map(({ id, label }) => <button key={label} type="button" onClick={() => onFilter(id)} className="text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded hover:ring-2 hover:ring-primary"><Sample filter={id ? { id, amount: 1 } : undefined} /></span>{label}</button>)}
          </div>
        )}
      </div>
      {folder && isMedia && (
        <button type="button" title={folder} onClick={onFolder} className={`flex shrink-0 items-center gap-2 border-t border-border ${QUIET} !rounded-none`}>
          <FolderOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} /><span className="truncate">{folder.split(/[\\/]/).filter(Boolean).at(-1)}</span>
        </button>
      )}
    </div>
  )
}
