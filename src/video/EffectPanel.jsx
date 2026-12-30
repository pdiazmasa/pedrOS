import { useState } from 'react'
import { Color, Group, Prop, Slider } from './controls'
import { EFFECTS } from './effects'
import { FIELD, QUIET, SECONDARY, Segmented } from './kit'
import { update } from './model'
import { minutes } from './useTime'
import { followZone } from './zone'
import { FILTERS } from './look'
import GradePanel from './GradePanel'
import Sample from './Sample'
import { ColorLook } from './ColorLook'

/** Una cara o una matrícula tapada: cómo, y que siga a lo que hay debajo. */
function ZonePanel({ item, set, endGroup, context }) {
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  async function follow() {
    setBusy(true)
    try {
      const { project, clock, edit } = context
      const [next, lost] = await followZone(project, item.id, clock.get(), (p) => setSaid(`Siguiendo… ${Math.round(p * 100)} %`))
      const { keys } = next.effects.find((e) => e.id === item.id)
      edit((p) => update(p, item.id, { keys }))
      setSaid(lost === null ? lens ? 'Listo.' : 'Listo. Repasa que la tape siempre.' : `La he perdido en ${minutes(lost)}. Ve ahí, colócala y corta la zona (S) para seguir desde ese punto.`)
    } catch (e) { console.error('Seguir:', e); setSaid(e.message) } finally { setBusy(false) }
  }
  const lens = item.look === 'lens'
  return (
    <div className="space-y-3">
      {lens && <Segmented label="Forma" options={[{ id: 'oval', label: 'Redonda' }, { id: 'box', label: 'Cuadrada' }]} value={item.shape} onChange={(shape) => set({ shape })} />}
      {lens && <Slider label="Aumento" value={item.amount ?? 0.4} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />}
      {lens && <Color label="Borde" value={item.fill ?? '#ffffff'} onChange={(fill) => set({ fill }, 'fill')} onEnd={endGroup} />}
      {!lens && <Segmented label="Cómo se tapa" options={[{ id: 'blur', label: 'Desenfocar' }, { id: 'pixel', label: 'Pixelar' }, { id: 'solid', label: 'Cubrir' }]} value={item.look} onChange={(look) => set({ look })} />}
      {!lens && <Segmented label="Forma" options={[{ id: 'oval', label: 'Cara' }, { id: 'box', label: 'Matrícula' }]} value={item.shape} onChange={(shape) => set({ shape, tall: shape === 'box' ? 0.3 : 1.25 })} />}
      {lens ? null : item.look === 'solid' ? <Color label="Color" value={item.fill ?? '#000000'} onChange={(fill) => set({ fill }, 'fill')} onEnd={endGroup} /> : <Slider label="Intensidad" value={item.amount ?? 0.7} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />}
      <Slider label="Alto" value={item.tall ?? 1} min={0.15} max={3} step={0.01} rest={1} onChange={(tall) => set({ tall }, 'tall')} onEnd={endGroup} />
      <Group title="Movimiento">
        <Prop context={context} prop="x" label="Horizontal" min={-0.2} max={1.2} step={0.002} digits={1} rest={0.5} />
        <Prop context={context} prop="y" label="Vertical" min={-0.2} max={1.2} step={0.002} digits={1} rest={0.5} />
        <Prop context={context} prop="size" label="Tamaño" min={0.02} max={1.5} step={0.002} digits={1} />
        <button type="button" disabled={busy} onClick={follow} className={`w-full ${SECONDARY}`}>{lens ? 'Que siga lo que amplía' : 'Que siga lo que tapa'}</button>
        <p role="status" className="text-xs text-muted-foreground">{said || 'Colócala encima en el visor y pulsa el botón: se moverá con lo que hay debajo.'}</p>
        {item.keys && !busy && <button type="button" onClick={() => { set({ keys: undefined }); setSaid('') }} className={`w-full ${QUIET}`}>Dejarla quieta</button>}
      </Group>
    </div>
  )
}

/** Ajustes de un efecto o de una capa de ajuste. */
export default function EffectPanel({ item, set, endGroup, context, ...rest }) {
  if (item.type === 'zone') return <ZonePanel item={item} set={set} endGroup={endGroup} context={context} />
  if (item.type === 'adjust') {
    return (
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">Cambia el color de todo lo que tiene debajo.</p>
        <Slider label="Intensidad" value={item.amount ?? 1} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />
        <ColorLook item={item} set={set} endGroup={endGroup} lut {...rest} />
        <GradePanel item={item} set={set} endGroup={endGroup} />
      </div>
    )
  }
  if (item.type === 'filter') {
    return (
      <div className="space-y-3">
        <Slider label="Intensidad" value={item.amount ?? 1} rest={1} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />
        <div className="grid grid-cols-3 gap-2">
          {FILTERS.map(({ id, label }) => <button key={id} type="button" aria-pressed={item.filter?.id === id} onClick={() => set({ filter: { id, amount: 1 } })} className={`min-w-0 text-left text-[11px] ${item.filter?.id === id ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}><span className={`mb-1 block overflow-hidden rounded ${item.filter?.id === id ? 'ring-2 ring-link' : ''}`}><Sample filter={{ id, amount: 1 }} /></span><span className="block truncate">{label}</span></button>)}
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <select aria-label="Efecto" value={item.type} onChange={(e) => set({ type: e.target.value })} className={FIELD}>{EFFECTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select>
      <Slider label="Intensidad" value={item.amount ?? 1} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />
      <Slider label="Velocidad" log rest={1} value={item.speed ?? 1} min={0.2} max={3} step={0.1} scale={1} digits={1} suffix="×" onChange={(speed) => set({ speed }, 'speed')} onEnd={endGroup} />
    </div>
  )
}
