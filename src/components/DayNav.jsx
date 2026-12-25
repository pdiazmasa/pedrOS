import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, formatDay, toISO } from '../lib/dates'

const BUTTON = 'rounded-full p-3 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-20'

/** Cambia de día, sin pasar de hoy. */
export default function DayNav({ date, onChange }) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <button type="button" aria-label="Día anterior" onClick={() => onChange(addDays(date, -1))} className={BUTTON}>
        <ChevronLeft className="h-5 w-5" />
      </button>
      <p className="font-semibold">{formatDay(date)}</p>
      <button type="button" aria-label="Día siguiente" disabled={date >= toISO()} onClick={() => onChange(addDays(date, 1))} className={BUTTON}>
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  )
}
