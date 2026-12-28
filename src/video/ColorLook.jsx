import { Group, Slider } from './controls'
import { FIELD } from './kit'
import { ADJUST, FILTERS } from './look'
import { LOGS } from './lut'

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
        <div className="grid grid-cols-3 gap-1.5">
          {[{ id: null, label: 'Ninguno' }, ...FILTERS].map(({ id, label }) => <button key={label} type="button" aria-pressed={(item.filter?.id ?? null) === id} onClick={() => set({ filter: id ? { id, amount: item.filter?.amount ?? 1 } : undefined })} className={`h-8 rounded text-xs ${(item.filter?.id ?? null) === id ? 'bg-primary font-semibold text-primary-foreground' : 'bg-surface-elevated hover:bg-border'}`}>{label}</button>)}
        </div>
        {item.filter && <Slider label="Intensidad" value={item.filter.amount} onChange={(amount) => set({ filter: { ...item.filter, amount } }, 'filter')} onEnd={endGroup} />}
      </Group>
      <Group title="Ajustes">
        {action}
        {ADJUST.map(({ id, label, min = -1 }) => <Slider key={id} label={label} min={min} rest={0} scale={100} suffix="" value={item.color?.[id] ?? 0} onChange={(v) => set({ color: { ...item.color, [id]: v } }, `color-${id}`)} onEnd={endGroup} />)}
      </Group>
    </>
  )
}
