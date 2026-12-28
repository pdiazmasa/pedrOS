import { useState } from 'react'
import { FlipHorizontal2, RotateCw } from 'lucide-react'
import { FIELD, SECONDARY, Segmented } from '../components/ui'
import { PEAKS, waveform } from './library'
import { ADJUST, FILTERS } from './look'
import { cutSilences, detachAudio, speedOf, TRANSITION, TRANSITIONS, update, updateClips } from './model'

const STYLES = [{ id: 'outline', label: 'Borde' }, { id: 'box', label: 'Caja' }, { id: 'plain', label: 'Limpio' }]
const FITS = [{ id: 'cover', label: 'Rellenar' }, { id: 'contain', label: 'Entero' }, { id: 'blur', label: 'Con fondo' }]
const ANIMS = [{ id: 'none', label: 'Sin animación' }, { id: 'fade', label: 'Aparecer' }, { id: 'up', label: 'Subir' }, { id: 'pop', label: 'Rebote' }, { id: 'type', label: 'Máquina de escribir' }]
const COLORS = ['#ffffff', '#000000', '#ffd60a', '#ff453a', '#30d158', '#2997ff']
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4]
const SECTIONS = [{ id: 'image', label: 'Imagen' }, { id: 'color', label: 'Color' }, { id: 'sound', label: 'Sonido' }, { id: 'speed', label: 'Velocidad' }]

function Slider({ label, value, min = 0, max = 1, step = 0.01, show, onChange, onEnd }) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-sm text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} className="h-10 min-w-0 flex-1 accent-primary" />
      <span className="w-12 text-right text-sm tabular-nums">{show(value)}</span>
    </label>
  )
}
const comma = (v) => String(v).replace('.', ',')
const percent = (v) => `${Math.round(v * 100)} %`
const seconds = (v) => `${comma(v)} s`
const times = (v) => `${comma(v)}×`

function Select({ label, value, options, onChange }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  )
}

/** Ajustes de lo que esté elegido. `section`: parte abierta de los ajustes de un clip. */
export default function Inspector({ project, found, edit, endGroup, section, onSection }) {
  const { list, index, item } = found
  const [busy, setBusy] = useState(false)
  const set = (values, key = null) => edit((p) => update(p, item.id, values), key && `${key}-${item.id}`)
  const slider = (label, key, options) => <Slider label={label} value={item[key] ?? options.value ?? 1} show={percent} onChange={(v) => set({ [key]: v }, key)} onEnd={endGroup} {...options} />
  const speed = (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {SPEEDS.map((v) => <button key={v} type="button" aria-pressed={speedOf(item) === v} onClick={() => set({ speed: v === 1 ? undefined : v })} className={`h-10 rounded-md text-sm tabular-nums ${speedOf(item) === v ? 'bg-primary font-semibold text-primary-foreground' : 'bg-surface-elevated'}`}>{times(v)}</button>)}
      </div>
      <Slider label="Velocidad" value={speedOf(item)} min={0.1} max={8} step={0.05} show={times} onChange={(v) => set({ speed: v === 1 ? undefined : v }, 'speed')} onEnd={endGroup} />
    </div>
  )

  if (list === 'texts') {
    return (
      <div className="space-y-3">
        <textarea aria-label="Texto" rows={2} value={item.text} onFocus={(e) => e.target.value === 'Texto' && e.target.select()} onChange={(e) => set({ text: e.target.value }, 'text')} onBlur={endGroup} className={`${FIELD} h-auto resize-none py-2`} />
        <Segmented label="Estilo" options={STYLES} value={item.style} onChange={(style) => set({ style })} />
        <div className="flex items-center justify-between">
          {COLORS.map((c) => <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={(item.color ?? COLORS[0]) === c} onClick={() => set({ color: c })} style={{ background: c }} className={`h-8 w-8 rounded-full border border-border ${(item.color ?? COLORS[0]) === c ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''}`} />)}
          <input type="color" aria-label="Otro color" value={item.color ?? COLORS[0]} onChange={(e) => set({ color: e.target.value }, 'color')} onBlur={endGroup} className="h-8 w-8 rounded bg-transparent" />
        </div>
        <Select label="Animación" value={item.anim ?? 'none'} options={ANIMS} onChange={(anim) => set({ anim: anim === 'none' ? undefined : anim })} />
        {slider('Tamaño', 'size', { min: 0.03, max: 0.25, step: 0.005 })}
      </div>
    )
  }
  if (list === 'audio') {
    return (
      <div className="space-y-1">
        {slider('Volumen', 'volume', { max: 2 })}
        {slider('Entrada', 'fadeIn', { value: 0, max: 5, step: 0.5, show: seconds })}
        {slider('Salida', 'fade', { value: 0, max: 5, step: 0.5, show: seconds })}
        <label className="flex min-h-10 items-center justify-between gap-4 text-sm">
          <span className={project.captions?.items.length ? '' : 'text-muted-foreground'}>Bajar cuando se habla{!project.captions?.items.length && ' (necesita subtítulos)'}</span>
          <input type="checkbox" checked={Boolean(item.duck)} disabled={!project.captions?.items.length && !item.duck} onChange={(e) => set({ duck: e.target.checked || undefined })} className="h-5 w-5 accent-primary" />
        </label>
        <div className="pt-2">{speed}</div>
      </div>
    )
  }

  const type = item.transition?.type ?? 'none'
  const media = project.media[item.media]
  async function removeSilences() {
    setBusy(true)
    try {
      const peaks = await waveform(item.media, media.kind)
      edit((p) => cutSilences(p, item.id, peaks, PEAKS))
    } catch (e) {
      console.error('Silencios:', e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div role="tablist" className="-mt-2 flex justify-between border-b border-border">
        {SECTIONS.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => onSection(id)} className={`-mb-px h-10 border-b-2 px-1 text-sm ${section === id ? 'border-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>)}
      </div>

      {section === 'image' && (
        <>
          <Segmented label="Encaje" options={FITS} value={item.fit ?? 'cover'} onChange={(fit) => set({ fit: fit === 'cover' ? undefined : fit, zoom: 1, x: 0, y: 0 })} />
          {slider('Zoom', 'zoom', { min: 1, max: 4 })}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => set({ turn: ((item.turn ?? 0) + 90) % 360 || undefined })} className={`flex items-center justify-center gap-2 ${SECONDARY}`}><RotateCw className="h-4 w-4" />Girar</button>
            <button type="button" aria-pressed={Boolean(item.flip)} onClick={() => set({ flip: item.flip ? undefined : true })} className={`flex items-center justify-center gap-2 ${SECONDARY}`}><FlipHorizontal2 className="h-4 w-4" />Espejo</button>
          </div>
          {index > 0 && (
            <>
              <p className="pt-2 text-sm text-muted-foreground">Transición</p>
              <Select label="Transición" value={type} options={TRANSITIONS} onChange={(next) => set({ transition: next === 'none' ? undefined : { type: next, duration: item.transition?.duration ?? TRANSITION } })} />
              {type !== 'none' && <Slider label="Duración" value={item.transition.duration} min={0.1} max={2} step={0.1} show={seconds} onChange={(duration) => set({ transition: { type, duration } }, 'transition')} onEnd={endGroup} />}
            </>
          )}
        </>
      )}

      {section === 'color' && (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {[{ id: null, label: 'Ninguno' }, ...FILTERS].map(({ id, label }) => <button key={label} type="button" aria-pressed={(item.filter?.id ?? null) === id} onClick={() => set({ filter: id ? { id, amount: item.filter?.amount ?? 1 } : undefined })} className={`h-10 rounded-md text-sm ${(item.filter?.id ?? null) === id ? 'bg-primary font-semibold text-primary-foreground' : 'bg-surface-elevated'}`}>{label}</button>)}
          </div>
          {item.filter && <Slider label="Intensidad" value={item.filter.amount} show={percent} onChange={(amount) => set({ filter: { ...item.filter, amount } }, 'filter')} onEnd={endGroup} />}
          <div className="border-t border-border pt-2">
            {ADJUST.map(({ id, label, min = -1 }) => <Slider key={id} label={label} min={min} value={item.color?.[id] ?? 0} show={(v) => Math.round(v * 100)} onChange={(v) => set({ color: { ...item.color, [id]: v } }, `color-${id}`)} onEnd={endGroup} />)}
          </div>
          {project.clips.length > 1 && <button type="button" onClick={() => edit((p) => updateClips(p, { color: item.color, filter: item.filter }))} className={`w-full ${SECONDARY}`}>Aplicar a todos</button>}
        </>
      )}

      {section === 'sound' && (
        <>
          {slider('Volumen', 'volume', { max: 2 })}
          <button type="button" disabled={Boolean(item.hold)} onClick={() => edit((p) => detachAudio(p, item.id))} className={`w-full ${SECONDARY}`}>Separar audio</button>
          <button type="button" disabled={busy || Boolean(item.hold)} onClick={removeSilences} className={`w-full ${SECONDARY}`}>{busy ? 'Escuchando…' : 'Quitar silencios'}</button>
        </>
      )}

      {section === 'speed' && (item.hold ? <Slider label="Duración" value={item.hold} min={0.2} max={10} step={0.1} show={seconds} onChange={(hold) => set({ hold }, 'hold')} onEnd={endGroup} /> : speed)}
    </div>
  )
}
