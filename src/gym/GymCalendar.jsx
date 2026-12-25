import { useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { formatDay, formatMonth, fromISO, toISO } from '../lib/dates'
import { deleteSession } from '../lib/health'
import { formatNumber } from '../lib/numbers'
import { CARD, SECONDARY } from '../components/ui'
import { getExercise, routineLabel } from './exercises'
import { formatPace } from './pace'

const NAV = 'rounded-full p-3 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-20'
const ACTION = 'p-2 text-muted-foreground transition-colors hover:text-foreground'

function SessionDetail({ session, sets, onEdit, onDelete }) {
  const isCardio = session.kind === 'cardio'
  const names = [...new Set(sets.map((s) => s.exercise))]
  const title = isCardio
    ? `${formatNumber(session.distance_km, 2)} km a ${formatPace(session.duration_s / session.distance_km)} min/km`
    : routineLabel(session.routine)

  return (
    <div className={CARD}>
      <div className="flex items-center">
        <span className={`mr-3 h-2.5 w-2.5 rounded-full ${isCardio ? 'bg-foreground' : 'bg-primary'}`} />
        <h3 className="flex-1 font-semibold">{title}</h3>
        <button type="button" aria-label="Editar" onClick={onEdit} className={ACTION}><Pencil className="h-4 w-4" /></button>
        <button type="button" aria-label="Borrar" onClick={onDelete} className={ACTION}><Trash2 className="h-4 w-4" /></button>
      </div>
      {names.length > 0 && (
        <ul className="mt-3 space-y-2 text-sm">
          {names.map((id) => (
            <li key={id} className="flex justify-between gap-4">
              <span>{getExercise(id).name}</span>
              <span className="text-right tabular-nums text-muted-foreground">
                {sets.filter((s) => s.exercise === id).sort((a, b) => a.set_index - b.set_index)
                  .map((s) => `${formatNumber(s.weight_kg, 2)}×${s.reps}`).join('  ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function GymCalendar({ gym, setGym, onOpen, onError }) {
  const today = toISO()
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [selected, setSelected] = useState(today)

  const kinds = new Map()
  for (const s of gym.sessions) kinds.set(s.session_date, [...(kinds.get(s.session_date) ?? []), s.kind])

  const blanks = (month.getDay() + 6) % 7 // semana empezando en lunes
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const days = Array.from({ length: count }, (_, i) => toISO(new Date(month.getFullYear(), month.getMonth(), i + 1)))
  const move = (step) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + step, 1))

  async function handleDelete(session) {
    if (!window.confirm('¿Borrar este entreno?')) return
    try {
      await deleteSession(session.id)
      setGym((g) => ({ ...g, sessions: g.sessions.filter((s) => s.id !== session.id), sets: g.sets.filter((s) => s.session_id !== session.id) }))
    } catch (error) {
      console.error('Calendario:', error)
      onError('No se ha podido borrar. Vuelve a intentarlo.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Mes anterior" onClick={() => move(-1)} className={NAV}><ChevronLeft className="h-5 w-5" /></button>
        <h2 className="font-semibold">{formatMonth(month)}</h2>
        <button type="button" aria-label="Mes siguiente" disabled={days.at(-1) >= today} onClick={() => move(1)} className={NAV}><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} className="pb-1 text-xs text-muted-foreground">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {days.map((iso) => {
          const strength = kinds.get(iso)?.includes('strength')
          const cardio = kinds.get(iso)?.includes('cardio')
          return (
            <button
              key={iso}
              type="button"
              disabled={iso > today}
              aria-pressed={iso === selected}
              aria-label={`${formatDay(iso)}${strength ? ', fuerza' : ''}${cardio ? ', cardio' : ''}`}
              onClick={() => setSelected(iso)}
              className="flex justify-center py-0.5 disabled:opacity-25"
            >
              <span
                className={`relative flex h-10 w-10 items-center justify-center rounded-full text-sm tabular-nums transition-colors ${
                  strength ? 'bg-primary font-semibold text-primary-foreground' : cardio ? 'bg-foreground font-semibold text-background' : iso === today ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                } ${iso === selected ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background' : ''}`}
              >
                {fromISO(iso).getDate()}
                {strength && cardio && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-background bg-foreground" />}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex justify-center gap-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-primary" />Fuerza</span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-foreground" />Cardio</span>
      </div>

      {kinds.has(selected)
        ? gym.sessions.filter((s) => s.session_date === selected).map((s) => (
          <SessionDetail
            key={s.id}
            session={s}
            sets={gym.sets.filter((x) => x.session_id === s.id)}
            onEdit={() => onOpen(selected, s.kind === 'cardio' ? 'run' : s.routine)}
            onDelete={() => handleDelete(s)}
          />
        ))
        : (
          <button type="button" onClick={() => onOpen(selected)} className={`w-full ${SECONDARY}`}>Añadir entreno</button>
        )}
    </div>
  )
}
