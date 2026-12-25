import { useCallback, useMemo, useState } from 'react'
import { CARD, ErrorNote, LoadError, PRIMARY, SAVE_ERROR, SECONDARY } from '../components/ui'
import { toISO } from '../lib/dates'
import { dailyTarget, estimateSpend, totals } from '../lib/energy'
import { loadFood, powderFor, saveMeal, usualMeals } from '../lib/food'
import { formatNumber } from '../lib/numbers'
import { useData } from '../lib/useData'
import MealSheet from './MealSheet'

const EVENING = 20 // hora a partir de la que se propone completar con polvo

/** `reserved`: tramo final de la barra que se guarda para el polvo. */
function Meter({ label, value, target, unit, reserved = 0, children }) {
  return (
    <div>
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          <span className="text-xl font-semibold text-foreground">{formatNumber(value, 0)}</span>{target ? ` de ${formatNumber(target, 0)}` : ''} {unit}
        </span>
      </p>
      {target > 0 && (
        <span className="relative mt-2 block h-2 overflow-hidden rounded-full bg-border">
          <span className="absolute inset-y-0 right-0 bg-primary/35 transition-[width] duration-500" style={{ width: `${Math.min(100, (reserved / target) * 100)}%` }} />
          <span className="relative block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
        </span>
      )}
      {children && <p className="mt-2 text-sm text-muted-foreground">{children}</p>}
    </div>
  )
}

/** Lo que queda por comer, guardando sitio para el polvo de la noche. */
function CaloriesLeft({ eaten, target, reserved }) {
  const left = target.kcal - eaten - reserved
  const amount = <span className="font-semibold text-foreground">{formatNumber(Math.abs(left), 0)} kcal</span>
  if (left >= 0) return <>Te quedan {amount}{reserved > 0 && ` y ${reserved} para el polvo`}</>
  const stillLosing = eaten + reserved < target.spend
  return <>{reserved > 0 ? 'Con el polvo te pasas' : 'Te has pasado'} {amount}{stillLosing && ', pero sigues en déficit'}</>
}

/** Calorías y proteína del día. `weight`: el que acabas de apuntar o el último conocido. */
export default function FoodCard({ date, weight, goal }) {
  const load = useCallback(() => loadFood(date), [date])
  const { data, setData, reload, failed } = useData(`food-${date}`, load)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null) // 'new' o la comida que se cambia

  const target = useMemo(() => {
    if (!data) return null
    const weights = data.weights.filter((w) => w.date !== date)
    if (weight) weights.push({ date, weight: Number(weight) })
    const energy = estimateSpend(weights, data.meals, date)
    return energy && dailyTarget(energy, goal)
  }, [data, date, weight, goal])

  if (!data) return <LoadError failed={failed} onRetry={reload} />
  const today = data.meals.filter((m) => m.log_date === date)
  const eaten = totals(today)
  const change = (update) => { setData((d) => ({ ...d, meals: update(d.meals) })); setOpen(null) }

  const add = (saved) => change((meals) => (meals.some((m) => m.id === saved.id) ? meals.map((m) => (m.id === saved.id ? saved : m)) : [...meals, saved]))

  const missing = target ? target.protein - eaten.protein : 0
  const isToday = date === toISO()
  const powder = isToday ? powderFor(data.meals, missing) : null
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
        <Meter label="Calorías" value={eaten.kcal} target={target?.kcal} unit="kcal" reserved={reserved}>
          {isToday && target && <CaloriesLeft eaten={eaten.kcal} target={target} reserved={reserved} />}
        </Meter>
        <Meter label="Proteína" value={eaten.protein} target={target?.protein} unit="g">
          {isToday && target && (missing >= 5 ? <>Te faltan <span className="font-semibold text-foreground">{missing} g</span></> : 'Completa')}
        </Meter>
      </div>
      {!target && <p className="mt-3 text-sm text-muted-foreground">Apunta tu peso y te digo cuánto te toca.</p>}
      {today.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {today.map((meal) => (
            <li key={meal.id}>
              <button type="button" onClick={() => setOpen(meal)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm">
                <span className="min-w-0 flex-1 truncate">{meal.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatNumber(meal.kcal, 0)} kcal · {meal.protein_g} g</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {dose && (
        <button type="button" disabled={saving} onClick={takeDose} className={`mt-4 w-full ${SECONDARY}`}>
          Tomar {dose.grams} g de polvo <span className="text-sm">(+{dose.meal.protein_g} g)</span>
        </button>
      )}
      <button type="button" onClick={() => setOpen('new')} className={`mt-4 w-full ${PRIMARY}`}>He comido…</button>
      {open && (
        <MealSheet
          date={date}
          meal={open === 'new' ? null : open}
          usual={usualMeals(data.meals)}
          onSaved={add}
          onDeleted={(id) => change((meals) => meals.filter((m) => m.id !== id))}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  )
}
