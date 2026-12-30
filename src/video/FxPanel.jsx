import { X } from 'lucide-react'
import { Slider } from './controls'
import EffectGrid from './EffectGrid'
import { effectName } from './effects'
import { Icon } from './kit'

/** Intensidad y velocidad de un efecto. */
export function FxSliders({ fx, onChange, endGroup }) {
  return (
    <>
      <Slider label="Intensidad" value={fx.amount ?? 1} rest={1} onChange={(amount) => onChange({ amount }, 'amount')} onEnd={endGroup} />
      <Slider label="Velocidad" log rest={1} value={fx.speed ?? 1} min={0.2} max={3} step={0.1} scale={1} digits={1} suffix="×" onChange={(speed) => onChange({ speed }, 'speed')} onEnd={endGroup} />
    </>
  )
}

/** Los efectos de un clip: van con él aunque se mueva o se corte. */
export default function FxPanel({ item, set, endGroup }) {
  const list = item.fx ?? []
  const put = (next, key) => set({ fx: next.length ? next : undefined }, key)
  return (
    <div className="space-y-3">
      {list.map((fx, i) => (
        <section key={fx.type} aria-label={effectName(fx.type)} className="rounded-lg bg-foreground/[.05] p-2">
          <div className="flex h-7 items-center justify-between pl-1 text-[13px] font-semibold">{effectName(fx.type)}<Icon icon={X} label={`Quitar ${effectName(fx.type)}`} onClick={() => put(list.filter((f) => f !== fx))} className="!h-7 !w-7" /></div>
          <FxSliders fx={fx} endGroup={endGroup} onChange={(values, key) => put(list.with(i, { ...fx, ...values }), `fx-${fx.type}-${key}`)} />
        </section>
      ))}
      <EffectGrid on={(id) => list.some((f) => f.type === id)} onPick={(id) => put(list.some((f) => f.type === id) ? list.filter((f) => f.type !== id) : [...list, { type: id }])} />
    </div>
  )
}
