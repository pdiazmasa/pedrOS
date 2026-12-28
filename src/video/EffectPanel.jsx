import { Slider } from './controls'
import { EFFECTS } from './effects'
import { FIELD } from './kit'
import { ColorLook } from './ColorLook'

/** Ajustes de un efecto o de una capa de ajuste. */
export default function EffectPanel({ item, set, endGroup, ...rest }) {
  if (item.type === 'adjust') {
    return (
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">Cambia el color de todo lo que tiene debajo.</p>
        <Slider label="Intensidad" value={item.amount ?? 1} onChange={(amount) => set({ amount }, 'amount')} onEnd={endGroup} />
        <ColorLook item={item} set={set} endGroup={endGroup} lut {...rest} />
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
