import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import TrendChart from '../components/TrendChart'
import { formatNumber } from '../lib/numbers'
import { getExercise } from './exercises'
import MuscleMap from './MuscleMap'
import { formatPace } from './pace'

const kg = (value) => `${formatNumber(value, 2)} kg`

export default function Progress({ gym }) {
  const items = useMemo(() => {
    const dateOf = new Map(gym.sessions.map((s) => [s.id, s.session_date]))
    const byExercise = new Map()

    for (const set of gym.sets) {
      const date = dateOf.get(set.session_id)
      if (!date) continue
      const entry = byExercise.get(set.exercise) ?? { best: null, days: new Map() }
      const weight = Number(set.weight_kg)
      const { best } = entry
      if (!best || weight > best.weight || (weight === best.weight && set.reps > best.reps)) entry.best = { weight, reps: set.reps }
      entry.days.set(date, Math.max(entry.days.get(date) ?? 0, weight))
      byExercise.set(set.exercise, entry)
    }

    const strength = [...byExercise].map(([id, { best, days }]) => ({
      id,
      exercise: getExercise(id),
      name: getExercise(id).name,
      record: `${kg(best.weight)} × ${best.reps}`,
      format: kg,
      points: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value })),
    })).sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name, 'es'))

    const runs = gym.sessions.filter((s) => s.kind === 'cardio')
      .map((s) => ({ date: s.session_date, value: s.duration_s / s.distance_km }))
    if (runs.length) {
      const format = (v) => `${formatPace(v)}`
      strength.push({ id: 'run', name: 'Correr', record: `${format(Math.min(...runs.map((r) => r.value)))} min/km`, format, points: runs, reversed: true })
    }
    return strength
  }, [gym])

  const [openId, setOpenId] = useState(null)
  if (!items.length) return null

  return (
    <section className="rounded-lg bg-surface">
      <h2 className="px-4 pb-1 pt-4 font-semibold sm:px-6 sm:pt-6">Récords</h2>
      <ul className="divide-y divide-border">
        {items.map((item) => {
          const isOpen = item.id === openId
          return (
            <li key={item.id} className="px-4 sm:px-6">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : item.id)} className="flex min-h-14 w-full items-center gap-3 text-left">
                {item.exercise ? <MuscleMap main={item.exercise.main} also={item.exercise.also} className="h-10 w-5" /> : <span className="w-5" />}
                <span className="flex-1">{item.name}</span>
                <span className="text-sm tabular-nums text-muted-foreground">{item.record}</span>
                <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="pb-4">
                  {item.points.length > 1
                    ? <TrendChart points={item.points} format={item.format} reversed={item.reversed} series={[{ key: 'value', name: item.id === 'run' ? 'Ritmo' : 'Peso máximo' }]} />
                    : <p className="pb-2 text-sm text-muted-foreground">La gráfica aparece a partir del segundo día.</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
