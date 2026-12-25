import { useMemo, useState } from 'react'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, XAxis } from 'recharts'
import TrendChart from '../components/TrendChart'
import { CARD, Segmented } from '../components/ui'
import { addDays, fromISO, toISO } from '../lib/dates'
import { formatNumber } from '../lib/numbers'
import Photos from './Photos'

const RANGES = [
  { id: 30, label: '1 mes' },
  { id: 90, label: '3 meses' },
  { id: 365, label: '1 año' },
]

const kg = (value) => `${formatNumber(value, 1)} kg`
const signed = (value) => `${value > 0 ? '+' : ''}${formatNumber(value, 0)}`
const balanceOf = (day) => (day?.kcal_in != null && day?.kcal_out != null ? day.kcal_in - day.kcal_out : null)

function WeightCard({ days }) {
  const [range, setRange] = useState(30)

  const points = useMemo(() => {
    const weighed = days.filter((d) => d.weight_kg != null).map((d) => ({ date: d.log_date, weight: Number(d.weight_kg) }))
    // Media de los 7 días anteriores: suaviza las variaciones de un día a otro.
    return weighed.map((point) => {
      const from = addDays(point.date, -6)
      const recent = weighed.filter((p) => p.date >= from && p.date <= point.date)
      return { ...point, trend: recent.reduce((sum, p) => sum + p.weight, 0) / recent.length }
    })
  }, [days])

  const visible = points.filter((p) => p.date >= addDays(toISO(), -range))
  const change = visible.length > 1 ? visible.at(-1).trend - visible[0].trend : null

  return (
    <section className={CARD}>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-semibold">Peso</h2>
        {points.length > 0 && (
          <p className="tabular-nums">
            <span className="text-2xl font-semibold">{kg(points.at(-1).trend)}</span>
            {change !== null && <span className="ml-2 text-sm text-muted-foreground">{change > 0 ? '+' : ''}{kg(change)}</span>}
          </p>
        )}
      </div>
      {visible.length > 1
        ? <TrendChart points={visible} format={kg} series={[{ key: 'weight', name: 'Peso', faint: true }, { key: 'trend', name: 'Tendencia' }]} />
        : <p className="py-8 text-center text-sm text-muted-foreground">La gráfica aparece a partir del segundo peso.</p>}
      <div className="mt-4"><Segmented label="Periodo" options={RANGES} value={range} onChange={setRange} /></div>
    </section>
  )
}

function WeekCard({ days, date = toISO() }) {
  const byDate = new Map(days.map((d) => [d.log_date, d]))
  const monday = addDays(date, -((fromISO(date).getDay() + 6) % 7))
  const week = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((label, i) => {
    const iso = addDays(monday, i)
    return { iso, label, balance: balanceOf(byDate.get(iso)) }
  })
  const known = week.filter((d) => d.balance !== null)
  if (!known.length) return null

  return (
    <section className={CARD}>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-semibold">Calorías esta semana</h2>
        <p className="text-2xl font-semibold tabular-nums">
          {signed(known.reduce((sum, d) => sum + d.balance, 0))}
          <span className="ml-1 text-sm font-normal text-muted-foreground">kcal</span>
        </p>
      </div>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={week} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }} />
            <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
            <Bar dataKey="balance" radius={3} isAnimationActive={false}>
              {week.map((d) => <Cell key={d.iso} fill="hsl(var(--link))" fillOpacity={d.iso === date ? 1 : 0.45} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

/** Peso, fotos y calorías. Se apuntan en Hoy. */
export default function Body({ days }) {
  return (
    <>
      <WeightCard days={days} />
      <Photos days={days} />
      <WeekCard days={days} />
    </>
  )
}
