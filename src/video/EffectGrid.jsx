import { EFFECTS } from './fx'
import Sample from './Sample'

const GROUPS = [...new Set(EFFECTS.map((e) => e.group))].map((group) => [group, EFFECTS.filter((e) => e.group === group)])

/** Todos los efectos, por grupos, con su muestra. `on(id)`: si ya está puesto. `extra(id)`: más propiedades del botón. */
export default function EffectGrid({ grid = 'grid grid-cols-3 gap-2', on, onPick, extra }) {
  return GROUPS.map(([group, list]) => (
    <section key={group} className="mb-3">
      <h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">{group}</h3>
      <div className={grid}>
        {list.map(({ id, label }) => {
          const active = on?.(id)
          return (
            <button key={id} type="button" title={label} {...(on && { 'aria-pressed': active })} {...extra?.(id)} onClick={() => onPick(id)} className={`min-w-0 text-left text-[11px] ${active ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}>
              <span className={`mb-1 block overflow-hidden rounded-md outline-2 -outline-offset-2 transition-[outline-color] ${active ? 'outline-link' : 'outline-transparent hover:outline-link'}`}><Sample effect={id} /></span>
              <span className="block truncate">{label}</span>
            </button>
          )
        })}
      </div>
    </section>
  ))
}
