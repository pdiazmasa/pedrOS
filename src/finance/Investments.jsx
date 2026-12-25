import { useMemo, useState } from 'react'
import TrendChart from '../components/TrendChart'
import { CARD, Fold, Segmented } from '../components/ui'
import { addDays, formatShort, toISO } from '../lib/dates'
import { euros, formatNumber } from '../lib/numbers'
import { dailyPortfolio } from './portfolio'

const RANGES = [
  { id: 30, label: '1M', text: 'en 1 mes' },
  { id: 90, label: '3M', text: 'en 3 meses' },
  { id: 180, label: '6M', text: 'en 6 meses' },
  { id: 365, label: '1A', text: 'en 1 año' },
  { id: 0, label: 'Todo', text: 'desde el principio' },
]
const INVESTED = { key: 'invested', name: 'Invertido', color: 'hsl(var(--foreground-secondary))', dashed: true, step: true }
const PAGE = 20

const signed = (value) => `${value > 0 ? '+' : ''}${euros(value)}`
const tone = (value) => (value >= 0 ? 'text-emerald-400' : 'text-red-400')

/** Eje de euros que empieza en `start` en vez de en cero, con marcas redondas. */
function axisFrom(start, days) {
  const high = Math.max(...days.flatMap((d) => [d.total, d.invested]))
  const step = [50, 100, 250, 500, 1000, 1500, 2500, 5000, 10000, 25000].find((s) => (high - start) / s <= 6) ?? 50000
  const ticks = [start]
  while (ticks.at(-1) < high) ticks.push(ticks.at(-1) + step)
  return { domain: [start, ticks.at(-1)], ticks }
}

/** Lo que has comprado, vendido y aportado. */
function Moves({ investments, movements, trades }) {
  const [shown, setShown] = useState(PAGE)
  const names = new Map(investments.map((i) => [i.id, i.name]))
  const rows = [
    ...movements.filter((m) => m.type !== 'actualizacion_valor').map((m) => ({ id: m.id, date: m.date, name: names.get(m.investment_id), amount: m.type === 'retiro' ? -m.amount : Number(m.amount) })),
    ...trades.map((t) => ({ id: t.external_id, date: t.date, name: t.name, amount: -t.amount })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  if (!rows.length) return null

  return (
    <Fold title="Movimientos">
      <ul className="divide-y divide-border">
        {rows.slice(0, shown).map((r) => (
          <li key={r.id} className="flex min-h-12 items-center gap-4">
            <span className="w-14 shrink-0 text-sm text-muted-foreground">{formatShort(r.date)}</span>
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="tabular-nums">{signed(r.amount)}</span>
          </li>
        ))}
      </ul>
      {rows.length > shown && <button type="button" onClick={() => setShown(shown + PAGE * 2)} className="h-12 w-full text-link">Ver más</button>}
    </Fold>
  )
}

export default function Investments({ investments, movements, trades }) {
  const [range, setRange] = useState(365)
  const [selected, setSelected] = useState('all')

  const all = useMemo(() => dailyPortfolio(investments, movements), [investments, movements])
  const today = all.at(-1)
  // Vigentes: las que hoy valen algo, con la mayor debajo en la gráfica.
  const active = useMemo(
    () => (today ? investments.filter((i) => today[i.id] > 0).sort((a, b) => today[b.id] - today[a.id]) : []),
    [investments, today]
  )
  const one = active.find((i) => i.id === selected)
  const days = useMemo(() => dailyPortfolio(one ? [one] : active, movements), [one, active, movements])
  if (!days.length) return <p className="py-16 text-center text-muted-foreground">Todavía no hay inversiones.</p>

  const visible = range ? days.filter((d) => d.date >= addDays(toISO(), -range)) : days
  const now = days.at(-1)
  // Lo ganado en el periodo, sin contar lo aportado. Con "Todo" se cuenta desde cero.
  const change = now.gain - (range ? visible[0].gain : 0)

  // Apiladas, el borde superior es el total y se compara con lo invertido.
  const lines = [...(one ? [one] : active).map((i) => ({ key: i.id, name: i.name, color: `color-mix(in srgb, ${i.color} 82%, var(--chart-tint))`, stacked: !one })), INVESTED]
  const series = one || active.length < 2 ? lines : [...lines, { key: 'total', name: 'Total', tooltipOnly: true }]
  // El eje arranca en la primera aportación (4.500 €), o más abajo si algún día valió menos.
  const floor = Math.floor(Math.min(...days.map((d) => Math.min(d.total, d.invested, d[active[0].id] ?? Infinity))) / 500) * 500

  return (
    <div className="space-y-3">
      <section className={CARD}>
        {active.length > 1 && (
          <Segmented label="Inversión" options={[{ id: 'all', label: 'Todas' }, ...active.map((i) => ({ id: i.id, label: i.name }))]} value={one ? one.id : 'all'} onChange={setSelected} />
        )}
        <p className="mt-6 text-4xl font-semibold tabular-nums">{euros(now.total)}</p>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">
          <span className={`font-semibold tabular-nums ${tone(change)}`}>{signed(change)}</span> {RANGES.find((r) => r.id === range).text}
        </p>
        {visible.length > 1 && (
          <TrendChart
            className="h-72 sm:h-80"
            points={visible}
            series={series}
            format={euros}
            tickFormat={(value) => formatNumber(value, 0)}
            tickWidth={48}
            yAxis={one ? undefined : axisFrom(floor, visible)}
          />
        )}
        <div className="my-4"><Segmented label="Periodo" options={RANGES} value={range} onChange={setRange} /></div>
        <ul>
          {lines.map(({ key, name, color, dashed }) => (
            <li key={key} className="flex min-h-9 items-center gap-3">
              <span aria-hidden="true" className="w-5 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />
              <span className="flex-1">{name}</span>
              <span className="tabular-nums">{euros(now[key])}</span>
            </li>
          ))}
        </ul>
      </section>
      <Moves investments={investments} movements={movements} trades={trades} />
    </div>
  )
}
