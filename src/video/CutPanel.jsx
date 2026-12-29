import { useState, useSyncExternalStore } from 'react'
import { Group, Toggle } from './controls'
import { PRIMARY, SECONDARY, Segmented } from './kit'
import { canCut, covers, matteState, onMattes } from './matte'
import { splitMatte } from './model'
import { useJobs } from './jobs'

/** Recorte de precisión: elegir a quién, calcularlo y qué hacer con ello. */
export default function CutPanel({ id, item, set, edit, picking, onColor }) {
  const { pick, start, stop, undo, setWhole, finish, cut } = picking
  const [said, setSaid] = useState('')
  const state = useSyncExternalStore(onMattes, () => matteState(item))
  const working = useJobs(id).some((j) => j.op === 'recortar' && !j.done)
  const run = async (work) => { setSaid(''); setSaid(await work()) }
  if (!canCut) return <Group title="Recorte de precisión"><p className="text-xs text-muted-foreground">Necesita la versión nueva del programa. Cierra Editeitor y vuelve a abrirlo para que se actualice.</p></Group>

  if (pick) {
    const marked = pick.points.length > 0 || pick.box
    return (
      <Group title={item.matte ? 'Corregir el recorte' : 'Elegir qué se recorta'}>
        <p className="text-xs leading-relaxed text-foreground-secondary">Clic en la persona o el objeto. <b>Alt + clic</b> en lo que sobre. También puedes arrastrar un recuadro alrededor.{!marked && !item.matte && ' Sin marcar nada, se recorta a todas las personas.'}</p>
        {pick.points.length === 1 && !pick.box && !pick.prior && <div className="mt-2"><Segmented label="Cuánto" options={[{ id: 'whole', label: 'Todo entero' }, { id: 'part', label: 'Solo esa parte' }]} value={pick.whole ? 'whole' : 'part'} onChange={(v) => setWhole(v === 'whole')} /></div>}
        {pick.error && <p role="alert" className="mt-2 text-xs text-destructive">{pick.error}</p>}
        <button type="button" disabled={pick.busy || !pick.shade} onClick={() => run(finish)} className={`mt-2 w-full ${PRIMARY}`}>{item.in === undefined || item.matte?.photo ? 'Recortar' : 'Recortar todo el clip'}</button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" disabled={!marked} onClick={undo} className={SECONDARY}>Quitar la última</button>
          <button type="button" onClick={stop} className={SECONDARY}>Cancelar</button>
        </div>
      </Group>
    )
  }
  const missing = state === 'missing' && !working
  const short = state === 'ready' && !covers(item)
  return (
    <Group title="Recorte de precisión">
      {said && <p role="alert" className="mb-2 text-xs text-destructive">{said}</p>}
      {!item.matte && <button type="button" disabled={working} onClick={() => { setSaid(''); start(item.id) }} className={`w-full ${PRIMARY}`}>{working ? 'Recortando otro clip…' : 'Elegir a quién recortar'}</button>}
      {item.matte && (missing || short) && (
        <>
          <p className="text-xs text-foreground-secondary">{short ? 'Has alargado el clip y el recorte no llega.' : 'Este recorte se hizo en otro ordenador o no llegó a terminar.'}</p>
          <button type="button" disabled={working} onClick={() => run(() => cut(item.id, item.matte.marks ?? []))} className={`mt-2 w-full ${PRIMARY}`}>Repetir el recorte</button>
        </>
      )}
      {item.matte && !missing && (
        <>
          <Segmented label="Qué hacer con el recorte" options={[{ id: 'alone', label: 'Quitar el fondo' }, { id: 'color', label: 'Color aparte' }]} value={item.person ? 'color' : 'alone'} onChange={(v) => set({ person: v === 'color' ? { color: item.color, filter: item.filter, lut: item.lut, grade: item.grade } : undefined })} />
          {item.person && <button type="button" onClick={onColor} className={`mt-2 w-full ${SECONDARY}`}>Ajustar el color de cada uno</button>}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={working || state !== 'ready'} title="Ponte en el fotograma donde se vea mal" onClick={() => { setSaid(''); start(item.id) }} className={SECONDARY}>Corregir aquí</button>
            <button type="button" title="Deja lo recortado en una capa encima del clip" onClick={() => edit((p) => splitMatte(p, item.id)[0])} className={SECONDARY}>Pasar a capa</button>
          </div>
          <button type="button" onClick={() => set({ matte: undefined, person: undefined })} className={`mt-2 w-full ${SECONDARY}`}>Quitar el recorte</button>
        </>
      )}
    </Group>
  )
}

/** Mejor que el de precisión solo para salir del paso. */
export const QuickCut = ({ item, set }) => <Group title="Rápido"><Toggle label="Dejar solo a las personas" checked={Boolean(item.cutout)} onChange={(on) => set({ cutout: on || undefined })} /></Group>
