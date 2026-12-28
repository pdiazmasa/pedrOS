import { FIELD, Segmented } from '../components/ui'
import { TRANSITION, TRANSITIONS, update } from './model'

const STYLES = [{ id: 'outline', label: 'Borde' }, { id: 'box', label: 'Caja' }, { id: 'plain', label: 'Limpio' }]
const FITS = [{ id: 'cover', label: 'Rellenar' }, { id: 'contain', label: 'Entero' }]

function Slider({ label, value, min = 0, max = 1, step = 0.01, show, onChange, onEnd }) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-sm text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} className="h-11 min-w-0 flex-1 accent-primary" />
      <span className="w-12 text-right text-sm tabular-nums">{show(value)}</span>
    </label>
  )
}
const percent = (v) => `${Math.round(v * 100)} %`

/** Ajustes de lo que esté elegido. */
export default function Inspector({ found, edit, endGroup }) {
  const { list, index, item } = found
  const set = (values, key = null) => edit((p) => update(p, item.id, values), key && `${key}-${item.id}`)
  const slider = (label, key, options) => <Slider label={label} value={item[key] ?? options.value ?? 1} show={percent} onChange={(v) => set({ [key]: v }, key)} onEnd={endGroup} {...options} />

  if (list === 'texts') {
    return (
      <div className="space-y-3">
        <textarea aria-label="Texto" rows={2} value={item.text} onFocus={(e) => e.target.value === 'Texto' && e.target.select()} onChange={(e) => set({ text: e.target.value }, 'text')} onBlur={endGroup} className={`${FIELD} h-auto resize-none py-2`} />
        <Segmented label="Estilo" options={STYLES} value={item.style} onChange={(style) => set({ style })} />
        {slider('Tamaño', 'size', { min: 0.03, max: 0.25, step: 0.005 })}
      </div>
    )
  }
  if (list === 'audio') {
    return (
      <div>
        {slider('Volumen', 'volume', { max: 2 })}
        {slider('Fundido', 'fade', { value: 0, max: 5, step: 0.5, show: (v) => `${String(v).replace('.', ',')} s` })}
      </div>
    )
  }
  const type = item.transition?.type ?? 'none'
  return (
    <div className="space-y-3">
      <Segmented label="Encaje" options={FITS} value={item.fit ?? 'cover'} onChange={(fit) => set({ fit: fit === 'contain' ? fit : undefined, zoom: 1, x: 0, y: 0 })} />
      {slider('Zoom', 'zoom', { min: 1, max: 4 })}
      {slider('Volumen', 'volume', { max: 2 })}
      {index > 0 && (
        <>
          <p className="text-sm text-muted-foreground">Transición</p>
          <Segmented label="Transición" options={TRANSITIONS} value={type} onChange={(next) => set({ transition: next === 'none' ? undefined : { type: next, duration: item.transition?.duration ?? TRANSITION } })} />
          {type !== 'none' && <Slider label="Duración" value={item.transition.duration} min={0.1} max={2} step={0.1} show={(v) => `${String(v).replace('.', ',')} s`} onChange={(duration) => set({ transition: { type, duration } }, 'transition')} onEnd={endGroup} />}
        </>
      )}
    </div>
  )
}
