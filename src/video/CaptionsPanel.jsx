import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { DANGER, ErrorNote, PRIMARY, QUIET, SECONDARY, Segmented } from './kit'
import { captionText, clearCaptions, removeCaption, styleCaptions, writeCaption } from './model'
import { canTranscribe, stopTranscribing } from './speech'

const LANGUAGES = [{ id: 'es', label: 'Español' }, { id: 'en', label: 'Inglés' }]
const STYLES = [{ id: 'outline', label: 'Borde' }, { id: 'box', label: 'Caja' }, { id: 'plain', label: 'Limpio' }]

function Line({ item, active, onSeek, onWrite, onRemove }) {
  const [text, setText] = useState(captionText(item))
  const ref = useRef(null)
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  const done = () => { if (text.trim() !== captionText(item)) onWrite(text) }
  return (
    <li ref={ref} className={`flex items-center rounded-md ${active ? 'bg-primary/20' : ''}`}>
      <input aria-label="Subtítulo" value={text} onFocus={onSeek} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none" />
      <button type="button" aria-label="Quitar" onClick={onRemove} className="p-2 text-muted-foreground hover:text-red-500"><X className="h-4 w-4" /></button>
    </li>
  )
}

/** Aspecto de todos los subtítulos. */
export function CaptionStyle({ captions, edit, endGroup }) {
  const slider = (label, key, min, max) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-16 text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} step="0.005" value={captions[key]} onChange={(e) => edit((p) => styleCaptions(p, { [key]: Number(e.target.value) }), `caption-${key}`)} onPointerUp={endGroup} onKeyUp={endGroup} className="h-8 min-w-0 flex-1 accent-primary" />
    </label>
  )
  return (
    <>
      <Segmented label="Estilo" options={STYLES} value={captions.style} onChange={(style) => edit((p) => styleCaptions(p, { style }))} />
      {slider('Tamaño', 'size', 0.03, 0.15)}
      {slider('Altura', 'y', 0.05, 0.95)}
      <label className="flex min-h-9 items-center justify-between text-sm">Resaltar palabra<input type="checkbox" checked={captions.highlight} onChange={(e) => edit((p) => styleCaptions(p, { highlight: e.target.checked }))} className="h-4 w-4 accent-primary" /></label>
    </>
  )
}

/** `maker`: lo que devuelve useCaptions. */
export default function CaptionsPanel({ project, maker, placed, active, edit, endGroup, onSeek }) {
  const [language, setLanguage] = useState('es')
  const { job, error } = maker
  const { captions } = project

  return (
    <div className="space-y-3">
      <ErrorNote>{error}</ErrorNote>
      {job ? (
        <div role="status">
          <div className="h-2 overflow-hidden rounded-full bg-border"><div className={`h-full rounded-full bg-primary ${job.stage === 'sound' ? 'w-1/4 animate-pulse' : ''}`} style={job.stage === 'sound' ? undefined : { width: `${job.progress * 100}%` }} /></div>
          <div className="mt-1 flex items-center justify-between text-sm">
            <span>{job.stage === 'model' ? 'Descargando, solo esta vez' : 'Escuchando'}</span>
            {job.stage !== 'sound' && <button type="button" onClick={stopTranscribing} className={QUIET}>Cancelar</button>}
          </div>
        </div>
      ) : canTranscribe() ? (
        <>
          <Segmented label="Idioma" options={LANGUAGES} value={language} onChange={setLanguage} />
          <button type="button" disabled={!project.clips.length} onClick={() => maker.start(project, language).catch(() => {})} className={`w-full ${captions?.items.length ? SECONDARY : PRIMARY}`}>{captions?.items.length ? 'Volver a crear' : 'Crear subtítulos'}</button>
        </>
      ) : !captions?.items.length && <p className="text-sm text-muted-foreground">Instala la última versión de Editator para crear subtítulos.</p>}

      {captions?.items.length > 0 && !job && (
        <>
          <CaptionStyle captions={captions} edit={edit} endGroup={endGroup} />
          <button type="button" onClick={() => edit(clearCaptions)} className={`w-full ${DANGER}`}>Quitar todos los subtítulos</button>
          <ul className="border-t border-border pt-2">
            {captions.items.map((item) => (
              <Line
                key={`${item.id}-${captionText(item)}`}
                item={item}
                active={active === item.id}
                onSeek={() => { const spot = placed.find((c) => c.id === item.id); if (spot) onSeek(spot.at + 0.01) }}
                onWrite={(text) => edit((p) => writeCaption(p, item.id, text))}
                onRemove={() => edit((p) => removeCaption(p, item.id))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
