import { useMemo, useState } from 'react'
import { CARD, Fold, Segmented } from '../components/ui'
import { addDays, formatDay, formatShort, toISO } from '../lib/dates'
import { useTween } from '../lib/motion'
import { euros, formatNumber } from '../lib/numbers'
import { dailyPortfolio } from './portfolio'
import PortfolioChart from './PortfolioChart'

const RANGES = [
  { id: 30, label: '1M', text: 'en 1 mes' },
  { id: 90, label: '3M', text: 'en 3 meses' },
  { id: 180, label: '6M', text: 'en 6 meses' },
  { id: 365, label: '1A', text: 'en 1 año' },
  { id: 0, label: 'Todo', text: 'desde el principio' },
]
const PAGE = 20

const signed = (value) => `${value > 0 ? '+' : ''}${euros(value)}`
const tone = (value) => (value >= 0 ? 'text-emerald-400' : 'text-red-400')

/** Los euros suben o bajan hasta el nuevo valor. */
function Money({ value, instant }) {
  const [shown] = useTween([value], { duration: 600, first: [0] })
  return euros(instant ? value : shown)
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
  const [scrubbed, setScrubbed] = useState(null) // día que señalas en la gráfica

  const all = useMemo(() => dailyPortfolio(investments, movements), [investments, movements])
  const today = all.at(-1)
  // Vigentes: las que hoy valen algo, con la mayor debajo en la gráfica.
  const active = useMemo(
    () => (today ? investments.filter((i) => today[i.id] > 0).sort((a, b) => today[b.id] - today[a.id]) : []),
    [investments, today]
  )
  const days = useMemo(() => dailyPortfolio(active, movements), [active, movements])
  const one = active.find((i) => i.id === selected)
  const layers = useMemo(
    () => active.map((i) => ({ id: i.id, name: i.name, color: `color-mix(in srgb, ${i.color} 82%, var(--chart-tint))`, on: !one || one.id === i.id })),
    [active, one]
  )
  if (!days.length) return <p className="py-16 text-center text-muted-foreground">Todavía no hay inversiones.</p>

  const on = layers.filter((l) => l.on)
  const sum = (day, pick) => on.reduce((total, l) => total + (pick(day, l.id) ?? 0), 0)
  const valueOf = (day) => sum(day, (d, id) => d[id])
  const investedOf = (day) => sum(day, (d, id) => d.investedBy[id])

  const from = range ? addDays(toISO(), -range) : ''
  const start = days.find((d) => d.date >= from && valueOf(d) > 0) ?? days[0]
  const began = !range || !days.some((d) => d.date < from && valueOf(d) > 0) // empezó dentro del periodo
  const now = days[scrubbed ?? days.length - 1] ?? days.at(-1)

  /** Lo ganado desde el principio del periodo, sin contar lo aportado, en euros y en % de lo que había puesto. */
  function gainOf(value, invested, ids) {
    const at = (day, pick) => ids.reduce((total, id) => total + (pick(day)[id] ?? 0), 0)
    const before = began ? [0, 0] : [at(start, (d) => d), at(start, (d) => d.investedBy)]
    const gain = value - invested - (before[0] - before[1])
    const put = before[0] + invested - before[1]
    return { gain, percent: put > 0 ? (gain / put) * 100 : 0 }
  }
  const change = gainOf(valueOf(now), investedOf(now), on.map((l) => l.id))
  const touching = scrubbed !== null

  return (
    <div className="space-y-3">
      <section className={CARD}>
        {active.length > 1 && (
          <Segmented label="Inversión" options={[{ id: 'all', label: 'Todas' }, ...active.map((i) => ({ id: i.id, label: i.name }))]} value={one ? one.id : 'all'} onChange={setSelected} />
        )}
        <p className="mt-6 text-4xl font-semibold tabular-nums"><Money value={valueOf(now)} instant={touching} /></p>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">
          <span className={`font-semibold tabular-nums ${tone(change.gain)}`}>{signed(change.gain)} ({change.percent > 0 ? '+' : ''}{formatNumber(change.percent, 1)} %)</span>{' '}
          {touching ? `· ${formatDay(now.date)}${now.date.slice(0, 4) === toISO().slice(0, 4) ? '' : ` de ${now.date.slice(0, 4)}`}` : RANGES.find((r) => r.id === range).text}
        </p>
        {days.length > 1 && <PortfolioChart days={days} layers={layers} from={start.date} onScrub={setScrubbed} />}
        <div className="my-4"><Segmented label="Periodo" options={RANGES} value={range} onChange={setRange} /></div>
        <ul>
          {on.map(({ id, name, color }) => {
            const { gain } = gainOf(now[id] ?? 0, now.investedBy[id] ?? 0, [id])
            return (
              <li key={id} className="flex min-h-10 items-center gap-3">
                <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: color }} />
                <span className="flex-1">{name}</span>
                {on.length > 1 && <span className={`text-sm tabular-nums ${tone(gain)}`}>{signed(gain)}</span>}
                <span className="min-w-24 text-right tabular-nums">{euros(now[id] ?? 0)}</span>
              </li>
            )
          })}
          <li className="flex min-h-10 items-center gap-3">
            <span aria-hidden="true" className="w-3 border-t-2 border-dashed border-foreground-secondary" />
            <span className="flex-1">Has puesto</span>
            <span className="tabular-nums">{euros(investedOf(now))}</span>
          </li>
        </ul>
      </section>
      <Moves investments={investments} movements={movements} trades={trades} />
    </div>
  )
}
