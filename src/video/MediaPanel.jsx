import { useEffect, useRef, useState } from 'react'
import { AudioLines, FolderOpen, Plus } from 'lucide-react'
import { PRIMARY, QUIET, SECONDARY } from '../components/ui'
import { card } from './library'
import { TRANSITIONS } from './model'

const TABS = [{ id: 'video', label: 'Medios' }, { id: 'audio', label: 'Audio' }, { id: 'text', label: 'Texto' }, { id: 'transition', label: 'Transición' }, { id: 'captions', label: 'Subtítulos' }]
const TEXTS = [
  { id: 'outline', label: 'Borde', className: '[text-shadow:0_0_3px_#000,0_0_3px_#000,0_0_3px_#000]' },
  { id: 'box', label: 'Caja', className: 'rounded bg-black px-2' },
  { id: 'plain', label: 'Limpio', className: '' },
]
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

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
      <div className="flex aspect-video items-center justify-center overflow-hidden rounded-md bg-surface-elevated">
        {info?.url ? <img src={info.url} alt="" draggable="false" className="h-full w-full object-contain" /> : item.kind === 'audio' && <AudioLines className="h-7 w-7 text-link" strokeWidth={1.5} />}
      </div>
      {info?.duration && <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-xs tabular-nums text-[#fff]">{clock(info.duration)}</span>}
      {!broken && <button type="button" aria-label={`Añadir ${item.file.name}`} disabled={disabled} onClick={() => onAdd(item)} className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"><Plus className="h-4 w-4" /></button>}
      <span className="mt-1 flex items-center gap-1.5 text-xs">
        {used && <span aria-label="En uso" className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
        <span className="truncate">{broken ? 'No se puede leer' : item.file.name}</span>
      </span>
    </li>
  )
}

/** Panel izquierdo del editor: lo que se puede añadir al montaje. `files`: [{ id, file, kind }]. */
export default function MediaPanel({ files, folder, canFolder, used, busy, onFolder, onPick, onAdd, onText, onTransition, tab, onTab, children }) {
  const shown = files.filter((f) => (tab === 'video' ? ['video', 'image'].includes(f.kind) : f.kind === tab))
  return (
    <section aria-label="Medios" className="flex min-h-0 flex-col rounded-lg bg-surface">
      <div role="tablist" className="flex shrink-0 justify-between border-b border-border px-1.5">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className={`-mb-px h-11 border-b-2 px-1.5 text-sm ${tab === id ? 'border-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {(tab === 'video' || tab === 'audio') && (
          <>
            {canFolder && !folder && <button type="button" onClick={onFolder} className={`mb-2 flex w-full items-center justify-center gap-2 ${PRIMARY}`}><FolderOpen className="h-5 w-5" strokeWidth={1.75} />Elegir carpeta</button>}
            <button type="button" disabled={busy} onClick={() => onPick(tab)} className={`w-full ${SECONDARY}`}>Importar</button>
            <ul className="mt-3 grid grid-cols-2 gap-x-2 gap-y-3">
              {shown.map((item) => <Card key={item.id} item={item} used={used.has(item.id)} disabled={busy} onAdd={onAdd} />)}
            </ul>
          </>
        )}
        {tab === 'text' && (
          <div className="grid grid-cols-2 gap-2">
            {TEXTS.map(({ id, label, className }) => <button key={id} type="button" onClick={() => onText(id)} className="flex aspect-video items-center justify-center rounded-md bg-[#48484a] font-bold text-[#fff] hover:ring-2 hover:ring-primary"><span className={className}>{label}</span></button>)}
          </div>
        )}
        {tab === 'captions' && children}
        {tab === 'transition' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {TRANSITIONS.slice(1).map(({ id, label }) => <button key={id} type="button" onClick={() => onTransition(id)} className="h-16 rounded-md bg-surface-elevated text-sm hover:ring-2 hover:ring-primary">{label}</button>)}
            </div>
          </>
        )}
      </div>
      {folder && (tab === 'video' || tab === 'audio') && (
        <button type="button" title={folder} onClick={onFolder} className={`flex shrink-0 items-center gap-2 border-t border-border text-sm ${QUIET} rounded-none`}>
          <FolderOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} /><span className="truncate">{folder.split(/[\\/]/).filter(Boolean).at(-1)}</span>
        </button>
      )}
    </section>
  )
}
