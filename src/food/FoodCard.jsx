import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { CARD, ErrorNote, LoadError, PRIMARY, SAVE_ERROR, SECONDARY } from '../components/ui'
import { toISO } from '../lib/dates'
import { dailyTarget, estimateSpend, totals, unknown } from '../lib/energy'
import { loadFood, powderFor, saveMeal, usualMeals } from '../lib/food'
import { formatNumber } from '../lib/numbers'
import { useData } from '../lib/useData'
import MealSheet from './MealSheet'

const EVENING = 20 // hora a partir de la que se propone completar con polvo

/** Una barra con un solo número: lo que queda. `reserved`: tramo final que se guarda para el polvo. `minimum`: llegar es lo bueno. */
function Meter({ label, value, target, unit = '', reserved = 0, minimum = false }) {
  const left = target ? target - value - reserved : value
  const word = !target ? '' : left > 0 ? (minimum ? 'faltan' : 'quedan') : left < 0 ? 'de más' : ''
  return (
    <div>
      <p className="flex items-baseline gap-1.5">
        <span className="flex-1 font-semibold">{label}</span>
        {minimum && target && left < 5 ? <Check className="h-6 w-6 text-link" aria-label="Completa" /> : (
          <>
            <span className="text-sm text-muted-foreground">{word}</span>
            <span className="text-xl font-semibold tabular-nums">{formatNumber(Math.abs(left), 0)}{unit}</span>
          </>
        )}
      </p>
      {target > 0 && (
        <span role="img" aria-label={`${formatNumber(value, 0)} de ${formatNumber(target, 0)}`} className="relative mt-2 block h-2 overflow-hidden rounded-full bg-border">
          <span className="absolute inset-y-0 right-0 bg-primary/35 transition-[width] duration-500" style={{ width: `${Math.min(100, (reserved / target) * 100)}%` }} />
          <span className="relative block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
        </span>
      )}
    </div>
  )
}

/** Calorías y proteína del día. `weight`: el que acabas de apuntar o el último conocido. */
export default function FoodCard({ date, weight, goal }) {
  const load = useCallback(() => loadFood(date), [date])
  const { data, setData, reload, failed } = useData(`food-${date}`, load)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null) // 'new' o el id de la comida que se cambia

  const target = useMemo(() => {
    if (!data) return null
    const weights = data.weights.filter((w) => w.date !== date)
    if (weight) weights.push({ date, weight: Number(weight) })
    const energy = estimateSpend(weights, data.meals, date)
    return energy && dailyTarget(energy, goal)
  }, [data, date, weight, goal])

  // Mientras el servidor calcula, se mira cada poco; también al volver a la app.
  const waiting = data?.meals.some((m) => m.status === 'pending') ?? false
  useEffect(() => {
    if (!waiting) return undefined
    const check = () => { if (!document.hidden) reload() }
    const timer = setInterval(check, 4000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [waiting, reload])

  if (!data) return <LoadError failed={failed} onRetry={reload} />
  const today = data.meals.filter((m) => m.log_date === date)
  const eaten = totals(today)
  const editing = today.find((m) => m.id === open) ?? null
  const change = (update) => { setData((d) => ({ ...d, meals: update(d.meals) })); setOpen(null) }

  const add = (saved) => change((meals) => (meals.some((m) => m.id === saved.id) ? meals.map((m) => (m.id === saved.id ? saved : m)) : [...meals, saved]))

  const missing = target ? target.protein - eaten.protein : 0
  const isToday = date === toISO()
  const powder = isToday && !today.some(unknown) ? powderFor(data.meals, missing) : null
  const reserved = powder?.meal.kcal ?? 0
  const dose = new Date().getHours() >= EVENING ? powder : null
  async function takeDose() {
    setSaving(true)
    setError('')
    try {
      add(await saveMeal({ log_date: date, ...dose.meal }))
    } catch (e) {
      console.error('Proteína:', e)
      setError(SAVE_ERROR)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className={CARD}>
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-4">
        <Meter label="Calorías" value={eaten.kcal} target={target?.kcal} reserved={reserved} />
        <Meter label="Proteína" value={eaten.protein} target={target?.protein} unit=" g" minimum />
      </div>
      {!target && <p className="mt-3 text-sm text-muted-foreground">Apunta tu peso para ver tu objetivo.</p>}
      {today.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {today.map((meal) => (
            <li key={meal.id}>
              <button type="button" onClick={() => setOpen(meal.id)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm">
                <span className="min-w-0 flex-1 truncate">{meal.name}</span>
                {meal.status === 'pending' && <span className="shrink-0 animate-pulse text-muted-foreground">Calculando…</span>}
                {meal.status === 'failed' && <CircleAlert aria-label="Sin calcular" className="h-5 w-5 shrink-0 text-red-500" />}
                {meal.status === 'done' && <span className="shrink-0 tabular-nums text-muted-foreground">{formatNumber(meal.kcal, 0)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => setOpen('new')} className={`flex-1 ${PRIMARY}`}>He comido</button>
        {dose && <button type="button" disabled={saving} onClick={takeDose} className={`flex-1 ${SECONDARY}`}>{dose.grams} g de polvo</button>}
      </div>
      {open && (open === 'new' || editing) && (
        <MealSheet
          key={editing ? `${editing.id}-${editing.status}` : 'new'}
          date={date}
          meal={editing}
          usual={usualMeals(data.meals)}
          onSaved={add}
          onDeleted={(id) => change((meals) => meals.filter((m) => m.id !== id))}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  )
}
