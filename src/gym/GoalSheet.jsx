import { useState } from 'react'
import { DANGER, ErrorNote, FIELD, PRIMARY, SAVE_ERROR, Sheet } from '../components/ui'
import { addDays, toISO } from '../lib/dates'
import { MAX_RATE, saveGoal, weeklyRate } from '../lib/goal'
import { formatNumber, parseNumber } from '../lib/numbers'

const inRange = (n) => n >= 40 && n <= 300

export default function GoalSheet({ goal, current, onSaved, onClose }) {
  const today = toISO()
  const [name, setName] = useState(goal?.name ?? '')
  const [start, setStart] = useState(current != null ? formatNumber(current, 1) : '')
  const [weight, setWeight] = useState(goal ? formatNumber(goal.weight, 1) : '')
  const [date, setDate] = useState(goal?.date ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const from = parseNumber(start)
  const to = parseNumber(weight)
  const complete = inRange(from) && inRange(to) && date > today
  const rate = complete ? weeklyRate(from, to, today, date) : 0
  const tooFast = Math.abs(rate) > from * MAX_RATE

  async function save(next) {
    setSaving(true)
    setError('')
    try {
      await saveGoal(next)
      onSaved(next)
    } catch (e) {
      console.error('Objetivo:', e)
      setError(SAVE_ERROR)
      setSaving(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    save({ name: name.trim() || 'Objetivo', weight: to, date, from: goal?.from ?? { weight: from, date: today } })
  }

  return (
    <Sheet title="Objetivo" onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block text-sm text-muted-foreground">
          Para qué
          <input placeholder="Boda, verano…" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 ${FIELD}`} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm text-muted-foreground">
            Peso actual
            <input inputMode="decimal" placeholder="kg" value={start} onChange={(e) => setStart(e.target.value)} className={`mt-1 ${FIELD}`} />
          </label>
          <label className="text-sm text-muted-foreground">
            Peso objetivo
            <input inputMode="decimal" placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} className={`mt-1 ${FIELD}`} />
          </label>
        </div>
        <label className="block text-sm text-muted-foreground">
          Fecha
          <input type="date" min={addDays(today, 7)} value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${FIELD}`} />
        </label>
        {complete && (
          <p className={`text-sm ${tooFast ? 'text-red-500' : 'text-muted-foreground'}`}>
            {formatNumber(Math.abs(rate), 2)} kg por semana.{tooFast && ' Es demasiado rápido: elige una fecha más lejana.'}
          </p>
        )}
        <button type="submit" disabled={saving || !complete || tooFast} className={`w-full ${PRIMARY}`}>Guardar</button>
        {goal && <button type="button" disabled={saving} onClick={() => window.confirm('¿Quitar el objetivo?') && save(null)} className={`w-full ${DANGER}`}>Quitar objetivo</button>}
      </form>
    </Sheet>
  )
}
