import { Group, Slider } from './controls'
import { FIELD } from './kit'
import { ADJUST, FILTERS } from './look'
import { LOGS } from './lut'

const GROUPS = [...new Set(FILTERS.map((f) => f.group))]

/** LUT, filtro y ajustes de color. `lut`: si se ofrece LUT. */
export function ColorLook({ item, set, endGroup, lut, luts, onLut, action }) {
  return (
    <>
      {lut && (
        <Group title="LUT">
          <select aria-label="LUT" value={item.lut?.id ?? ''} onChange={(e) => onLut(item.id, e.target.value)} className={FIELD}>
            <option value="">Sin LUT</option>
            {LOGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            {luts.map((l) => <option key={l.id} value={l.id}>{l.name.replace(/\.cube$/i, '')}</option>)}
            <option value="import">Añadir LUT…</option>
          </select>
          {item.lut && <Slider label="Intensidad" value={item.lut.amount ?? 1} onChange={(amount) => set({ lut: { ...item.lut, amount } }, 'lut')} onEnd={endGroup} />}
        </Group>
      )}
      <Group title="Filtro">
        <select aria-label="Filtro" title="En la pestaña Filtros se ven con tu vídeo" value={item.filter?.id ?? ''} onChange={(e) => { const id = e.target.value; set({ filter: id ? { id, amount: item.filter?.amount ?? 1 } : undefined }) }} className={FIELD}>
          <option value="">Sin filtro</option>
          {GROUPS.map((group) => <optgroup key={group} label={group}>{FILTERS.filter((f) => f.group === group).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</optgroup>)}
        </select>
        {item.filter && <Slider label="Intensidad" value={item.filter.amount} onChange={(amount) => set({ filter: { ...item.filter, amount } }, 'filter')} onEnd={endGroup} />}
      </Group>
      <Group title="Ajustes">
        {action}
        {ADJUST.map(({ id, label, min = -1 }) => <Slider key={id} label={label} min={min} rest={0} scale={100} suffix="" value={item.color?.[id] ?? 0} onChange={(v) => set({ color: { ...item.color, [id]: v } }, `color-${id}`)} onEnd={endGroup} />)}
      </Group>
    </>
  )
}
