import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { DANGER, ErrorNote, PRIMARY, QUIET, SECONDARY, Segmented } from './kit'
import { Color, Slider, Toggle } from './controls'
import { CAPTION_STYLES, loadFont } from './fonts'
import { drawFrame } from './render'
import { CAPTIONS, captionText, clearCaptions, remove, styleCaptions, writeCaption } from './model'
import { useTime } from './useTime'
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

const WORDS = [{ w: 'Así', in: 0, out: 1 }, { w: 'queda', in: 1, out: 2 }]
/** Muestra de un aspecto, dibujada como en el vídeo. */
function CaptionSample({ look }) {
  const ref = useRef(null)
  useEffect(() => {
    let alive = true
    loadFont(look.font).then(() => {
      if (!alive || !ref.current) return
      const project = { format: '16:9', background: '#3a3a3c', media: {}, clips: [], audio: [], texts: [], overlays: [], effects: [], captions: [{ id: 'c', at: 0, duration: 2, words: WORDS }], captionStyle: { ...CAPTIONS, ...look, size: 0.3, y: 0.5 } }
      drawFrame(ref.current.getContext('2d', { alpha: false }), 160, 90, project, 1.2, new Map())
    })
    return () => { alive = false }
  }, [look])
  return <canvas ref={ref} width={160} height={90} className="block aspect-video w-full rounded" />
}

/** Aspecto de todos los subtítulos. */
export function CaptionStyle({ style: captions, edit, endGroup }) {
  const slider = (label, key, min, max) => <Slider label={label} value={captions[key]} min={min} max={max} step={0.005} digits={1} rest={CAPTIONS[key]} onChange={(v) => edit((p) => styleCaptions(p, { [key]: v }), `caption-${key}`)} onEnd={endGroup} />
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5">{CAPTION_STYLES.map(({ id, label, values }) => <button key={id} type="button" aria-label={`Subtítulos: ${label}`} title={label} onClick={() => edit((p) => styleCaptions(p, values))} className="min-w-0 overflow-hidden rounded text-[11px] text-muted-foreground hover:text-foreground"><CaptionSample look={values} /><span className="block truncate pt-0.5">{label}</span></button>)}</div>
      <div className="flex items-center gap-2 text-xs text-foreground-secondary"><Color label="Color de los subtítulos" value={captions.color ?? '#ffffff'} onChange={(color) => edit((p) => styleCaptions(p, { color }), 'caption-color')} onEnd={endGroup} />Letra<Color label="Color del borde o la caja" value={captions.back ?? '#000000'} onChange={(back) => edit((p) => styleCaptions(p, { back }), 'caption-back')} onEnd={endGroup} />Borde{captions.highlight && <><Color label="Color de la palabra que suena" value={captions.accent ?? '#ffd60a'} onChange={(accent) => edit((p) => styleCaptions(p, { accent }), 'caption-accent')} onEnd={endGroup} />Resaltado</>}</div>
      <Segmented label="Estilo" options={STYLES} value={captions.style} onChange={(style) => edit((p) => styleCaptions(p, { style }))} />
      {slider('Tamaño', 'size', 0.03, 0.15)}
      {slider('Altura', 'y', 0.05, 0.95)}
      <Toggle label="Resaltar palabra" checked={Boolean(captions.highlight)} onChange={(highlight) => edit((p) => styleCaptions(p, { highlight }))} />
      <Toggle label="Mayúsculas" checked={Boolean(captions.upper)} onChange={(on) => edit((p) => styleCaptions(p, { upper: on || undefined }))} />
      <Toggle label="Sin puntos ni comas" checked={Boolean(captions.bare)} onChange={(on) => edit((p) => styleCaptions(p, { bare: on || undefined }))} />
      <Toggle label="Palabra a palabra" checked={Boolean(captions.only)} onChange={(on) => edit((p) => styleCaptions(p, { only: on || undefined }))} />
    </>
  )
}

/** `maker`: lo que devuelve useCaptions. */
export default function CaptionsPanel({ project, maker, clock, edit, endGroup, onSeek, onAdd, onImport, onExport }) {
  const [language, setLanguage] = useState('es')
  const { job, error } = maker
  const { captions } = project
  const active = useTime(clock, (time) => captions.findLast((c) => time >= c.at && time < c.at + c.duration)?.id)
  const any = captions.length > 0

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
          <button type="button" disabled={!project.clips.length} onClick={() => maker.start(project, language).catch(() => {})} className={`w-full ${any ? SECONDARY : PRIMARY}`}>{any ? 'Volver a crear' : 'Crear subtítulos'}</button>
        </>
      ) : !any && <p className="text-sm text-muted-foreground">Reinicia Editeitor para actualizarlo.</p>}

      {!job && (
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={onAdd} className={`col-span-2 ${SECONDARY}`}>Escribir uno a mano</button>
          <label title="Sustituye a los que haya" className={`flex cursor-pointer items-center justify-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-link ${SECONDARY}`}>Abrir .srt<input type="file" accept=".srt,.vtt" onChange={(e) => { const [file] = e.target.files; e.target.value = ''; if (file) onImport(file) }} className="sr-only" /></label>
          <button type="button" disabled={!any} onClick={onExport} className={SECONDARY}>Guardar .srt</button>
        </div>
      )}
      {any && !job && (
        <>
          <CaptionStyle style={project.captionStyle} edit={edit} endGroup={endGroup} />
          <button type="button" onClick={() => edit(clearCaptions)} className={`w-full ${DANGER}`}>Quitar todos los subtítulos</button>
          <ul className="border-t border-border pt-2">
            {[...captions].sort((a, b) => a.at - b.at).map((item) => (
              <Line
                key={`${item.id}-${captionText(item)}`}
                item={item}
                active={active === item.id}
                onSeek={() => onSeek(item.at + 0.01)}
                onWrite={(text) => edit((p) => writeCaption(p, item.id, text))}
                onRemove={() => edit((p) => remove(p, item.id))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
