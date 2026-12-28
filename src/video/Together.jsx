import { Slider } from './controls'
import { FIELD } from './kit'
import { FILTERS } from './look'
import { update } from './model'
import { speedOf } from './speed'

/** Ajustes que se cambian a la vez en todo lo elegido. */
export default function Together({ chosen, edit, endGroup }) {
  const of = (...lists) => chosen.filter((c) => lists.includes(c.list)).map((c) => c.item)
  const all = (items, values, key) => edit((p) => items.reduce((next, { id }) => update(next, id, values), p), `juntos-${key}`)
  const seen = of('clips', 'overlays', 'texts')
  const heard = of('clips', 'overlays', 'audio').filter((i) => i.volume !== undefined && !i.hold)
  const paced = of('clips', 'overlays', 'audio').filter((i) => i.duration === undefined && !i.hold)
  const pictures = of('clips', 'overlays')
  const texts = of('texts')
  return (
    <div className="col-span-2 border-y border-border/70 py-2">
      <p className="pb-1 text-xs text-muted-foreground">Cambiar todos a la vez</p>
      {seen.length > 0 && <Slider label="Opacidad" value={seen[0].opacity ?? 1} rest={1} onChange={(opacity) => all(seen, { opacity }, 'opacity')} onEnd={endGroup} />}
      {heard.length > 0 && <Slider label="Volumen" value={heard[0].volume} max={2} rest={1} onChange={(volume) => all(heard, { volume }, 'volume')} onEnd={endGroup} />}
      {paced.length > 0 && <Slider label="Velocidad" value={speedOf(paced[0])} min={0.1} max={10} step={0.05} scale={1} digits={2} suffix="×" log rest={1} onChange={(v) => all(paced, { speed: v === 1 ? undefined : v, curve: undefined }, 'speed')} onEnd={endGroup} />}
      {texts.length > 0 && <Slider label="Tamaño del texto" value={texts[0].size} min={0.02} max={0.6} step={0.005} digits={1} onChange={(size) => all(texts, { size }, 'size')} onEnd={endGroup} />}
      {pictures.length > 0 && <select aria-label="Filtro para todos" value={pictures[0].filter?.id ?? ''} onChange={(e) => { all(pictures, { filter: e.target.value ? { id: e.target.value, amount: 1 } : undefined }, 'filter'); endGroup() }} className={`${FIELD} mt-1`}><option value="">Sin filtro</option>{FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>}
    </div>
  )
}
