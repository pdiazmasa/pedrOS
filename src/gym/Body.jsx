import { useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Bar, BarChart, ReferenceLine, ResponsiveContainer, XAxis } from 'recharts'
import TrendChart from '../components/TrendChart'
import { CARD, QUIET, Segmented } from '../components/ui'
import { addDays, fromISO, toISO } from '../lib/dates'
import { estimateSpend, totals, unknown } from '../lib/energy'
import { loadFood } from '../lib/food'
import { formatNumber } from '../lib/numbers'
import { loadGoal, projectWeight, startOf } from '../lib/goal'
import { useData } from '../lib/useData'
import GoalSheet from './GoalSheet'
import Photos from './Photos'

const RANGES = [
  { id: 30, label: '1 mes' },
  { id: 90, label: '3 meses' },
  { id: 365, label: '1 año' },
]

const kg = (value) => `${formatNumber(value, 1)} kg`
const signed = (value) => `${value > 0 ? '+' : ''}${formatNumber(value, 0)}`

const dateText = (iso) => fromISO(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })

function WeightCard({ days }) {
  const { data, setData } = useData('goal', loadGoal)
  const goal = data?.goal
  const [picked, setPicked] = useState(null)
  const [editing, setEditing] = useState(false)
  const range = picked ?? (goal ? 'goal' : 30)
  const today = toISO()

  const points = useMemo(() => {
    const weighed = days.filter((d) => d.weight_kg != null).map((d) => ({ date: d.log_date, weight: Number(d.weight_kg) }))
    // Media de los 7 días anteriores: suaviza las variaciones de un día a otro.
    return weighed.map((point) => {
      const from = addDays(point.date, -6)
      const recent = weighed.filter((p) => p.date >= from && p.date <= point.date)
      return { ...point, trend: recent.reduce((sum, p) => sum + p.weight, 0) / recent.length }
    })
  }, [days])

  const showGoal = goal && range === 'goal'
  const start = goal && startOf(goal, points)
  const since = showGoal ? start.date : addDays(today, -(range === 'goal' ? 30 : range))
  const visible = points.filter((p) => p.date >= since)
  const change = visible.length > 1 ? visible.at(-1).trend - visible[0].trend : null
  const now = points.at(-1)?.trend ?? goal?.from.weight
  const projected = goal && goal.date > today ? projectWeight(points, goal.date) : null

  // El plan es una recta entre el primer peso apuntado y el objetivo.
  const chart = showGoal
    ? [{ ...visible[0], date: start.date, plan: start.weight }, ...visible.slice(1), { date: goal.date, plan: goal.weight }]
    : visible
  const series = [{ key: 'weight', name: 'Peso', faint: true }, { key: 'trend', name: 'Tendencia' }]
  if (showGoal) series.push({ key: 'plan', name: 'Plan', dashed: true, color: 'hsl(var(--muted-foreground))' })

  return (
    <section className={CARD}>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-semibold">Peso</h2>
        {points.length > 0 && (
          <p className="tabular-nums">
            <span className="text-2xl font-semibold">{kg(now)}</span>
            {change !== null && <span className="ml-2 text-sm text-muted-foreground">{change > 0 ? '+' : ''}{kg(change)}</span>}
          </p>
        )}
      </div>
      {chart.length > 1 && (
        <>
          <TrendChart points={chart} format={kg} series={series} />
          <div className="mt-4"><Segmented label="Periodo" options={goal ? [{ id: 'goal', label: goal.name }, ...RANGES] : RANGES} value={range} onChange={setPicked} /></div>
        </>
      )}

      {goal ? (
        <button type="button" onClick={() => setEditing(true)} className="mt-4 flex w-full items-center gap-4 text-left">
          <span className="flex-1 font-semibold">{kg(goal.weight)} · {dateText(goal.date)}</span>
          {projected !== null && <span className="text-sm text-muted-foreground">vas a {kg(projected)}</span>}
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </button>
      ) : data && <button type="button" onClick={() => setEditing(true)} className={`mt-2 w-full ${QUIET}`}>Poner un objetivo</button>}

      {editing && <GoalSheet goal={goal} current={now} onSaved={(next) => { setData(() => ({ goal: next })); setPicked(null); setEditing(false) }} onClose={() => setEditing(false)} />}
    </section>
  )
}

const loadToday = () => loadFood(toISO())

/** Lo comido menos lo gastado, solo en los días con comidas apuntadas. */
function WeekCard({ date = toISO() }) {
  const { data } = useData(`food-${date}`, loadToday)
  const energy = data && estimateSpend(data.weights, data.meals, date)
  if (!energy) return null
  const monday = addDays(date, -((fromISO(date).getDay() + 6) % 7))
  const week = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((label, i) => {
    const iso = addDays(monday, i)
    const meals = data.meals.filter((m) => m.log_date === iso)
    // El día de hoy aún no ha terminado: no cuenta.
    return { iso, label, balance: meals.length && !meals.some(unknown) && iso !== date ? totals(meals).kcal - energy.spend : null }
  })
  const known = week.filter((d) => d.balance !== null)
  if (!known.length) return null

  return (
    <section className={CARD}>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-semibold">Esta semana</h2>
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
            <Bar dataKey="balance" radius={3} isAnimationActive={false} fill="hsl(var(--link))" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Gastas {formatNumber(energy.spend, 0)} al día
      </p>
    </section>
  )
}

/** Peso, fotos y calorías. Se apuntan en Hoy. */
export default function Body({ days }) {
  return (
    <>
      <WeightCard days={days} />
      <Photos days={days} />
      <WeekCard />
    </>
  )
}
