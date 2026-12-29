import { useState } from 'react'
import { ChevronRight, Folder, HardDrive, Pencil, Trash2 } from 'lucide-react'
import { FILES } from './carry'
import { moveFolder, putIn, removeFolder, renameFolder } from './shelf'

const FOLDER = 'text/editator-carpeta'

/** Sitio donde se sueltan archivos o carpetas. */
function useDrop(id, change) {
  const [over, setOver] = useState(false)
  const mine = (e) => e.dataTransfer.types.includes(FILES) || (e.dataTransfer.types.includes(FOLDER) && !id?.startsWith('disco:'))
  return [over, {
    onDragOver: (e) => { if (mine(e)) { e.preventDefault(); e.stopPropagation(); setOver(true) } },
    onDragLeave: () => setOver(false),
    onDrop: (e) => {
      if (!mine(e)) return
      e.preventDefault()
      e.stopPropagation()
      setOver(false)
      const files = e.dataTransfer.getData(FILES)
      const folder = e.dataTransfer.getData(FOLDER)
      change((p) => (files ? putIn(p, files.split(','), id) : moveFolder(p, folder, id || undefined)))
    },
  }]
}

function Step({ id, name, last, onOpen, change }) {
  const [over, drop] = useDrop(id, change)
  return <button type="button" {...drop} aria-current={last ? 'page' : undefined} onClick={() => onOpen(id)} className={`min-w-0 truncate rounded px-1.5 py-1 ${last ? 'font-semibold' : 'text-muted-foreground hover:text-foreground'} ${over ? 'bg-link/30' : ''}`}>{name}</button>
}
/** Por dónde vas: «Medios › Entrevistas». Se puede soltar encima para sacar archivos. */
export function Trail({ trail, onOpen, change }) {
  return (
    <nav aria-label="Carpetas" className="flex shrink-0 items-center px-2 pb-1 text-xs">
      {[{ id: '', name: 'Medios' }, ...trail].map((step, i) => <span key={step.id} className="flex min-w-0 items-center">{i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />}<Step {...step} last={i === trail.length} onOpen={onOpen} change={change} /></span>)}
    </nav>
  )
}

/** Una carpeta de «Medios». `naming`: recién creada, se le escribe el nombre. */
export function FolderCard({ folder, naming, onNaming, onOpen, change }) {
  const { id, name, count, disk } = folder
  const [over, drop] = useDrop(id, change)
  const Shape = disk ? HardDrive : Folder
  const save = (text) => { onNaming(null); if (text.trim() && text.trim() !== name) change((p) => renameFolder(p, id, text)) }
  return (
    <li {...drop} draggable={!disk && !naming} onDragStart={(e) => { e.dataTransfer.setData(FOLDER, id); e.dataTransfer.effectAllowed = 'copyMove' }} className="group relative">
      <button type="button" aria-label={`Abrir la carpeta ${name}`} title={disk ? `${name} (carpeta del ordenador)` : name} onClick={() => onOpen(id)} className={`flex aspect-video w-full flex-col items-center justify-center gap-1 rounded bg-surface-elevated ring-link hover:ring-1 ${over ? 'bg-link/25 ring-2' : ''}`}>
        <Shape className={`h-8 w-8 ${disk ? 'text-muted-foreground' : 'fill-current text-link'}`} strokeWidth={1.3} />
        <span className="text-[10px] tabular-nums text-muted-foreground">{count === 1 ? '1 archivo' : `${count} archivos`}</span>
      </button>
      {!disk && !naming && (
        <span className="absolute right-1 top-1 flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          <button type="button" aria-label={`Cambiar el nombre de ${name}`} title="Cambiar el nombre" onClick={() => onNaming(id)} className="rounded-full bg-black/70 p-1 text-[#fff]"><Pencil className="h-3 w-3" /></button>
          <button type="button" aria-label={`Quitar la carpeta ${name}`} title="Quitar la carpeta. Sus archivos no se borran." onClick={() => change((p) => removeFolder(p, id))} className="rounded-full bg-black/70 p-1 text-[#fff]"><Trash2 className="h-3 w-3" /></button>
        </span>
      )}
      {naming
        ? <input aria-label="Nombre de la carpeta" autoFocus defaultValue={name} maxLength={60} onFocus={(e) => e.target.select()} onBlur={(e) => save(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') onNaming(null) }} className="mt-0.5 w-full rounded bg-background px-1 text-[11px] outline-none ring-1 ring-link" />
        : <span onDoubleClick={() => !disk && onNaming(id)} className="mt-1 block truncate text-[11px]">{name}</span>}
    </li>
  )
}
