import { useCallback, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from './supabaseClient'
import PhotoButton from './components/PhotoButton'
import { CARD, ErrorNote, FIELD, LoadError, Page, PRIMARY, SAVE_ERROR, SECONDARY } from './components/ui'
import { nextRoutine, routineLabel } from './gym/exercises'
import { getBook, getReading, loadDone, nextUnread } from './lib/bible'
import { addDays, formatDay, fromISO, isISO, toISO } from './lib/dates'
import { unwrap } from './lib/db'
import { daysBetween, loadGoal } from './lib/goal'
import { deleteSession, loadDay, saveDay, saveSession } from './lib/health'
import { euros, formatNumber, parseNumber } from './lib/numbers'
import { useData } from './lib/useData'

const FIELDS = [
  { key: 'weight_kg', label: 'Peso', unit: 'kg', min: 20, max: 400, decimals: 2 },
  { key: 'kcal_in', label: 'Comido', unit: 'kcal', min: 0, max: 20000, decimals: 0 },
  { key: 'kcal_out', label: 'Gastado', unit: 'kcal', min: 0, max: 20000, decimals: 0 },
]
const ROW = 'flex min-h-20 items-center gap-4 rounded-lg bg-surface px-4 py-3 transition-colors hover:bg-surface-elevated sm:px-6'

/** Se guarda solo al salir del campo. */
function DayField({ field, value, hint, onSave }) {
  const [draft, setDraft] = useState(null)
  const text = draft ?? (value == null ? '' : formatNumber(value, field.decimals).replace(/\./g, ''))
  const number = parseNumber(text)
  const valid = number === null || (number >= field.min && number <= field.max && (field.decimals > 0 || Number.isInteger(number)))

  async function commit() {
    if (draft === null || !valid) return
    if (number === (value == null ? null : Number(value)) || (await onSave(number))) setDraft(null)
  }

  return (
    <label className="text-sm text-muted-foreground">
      {field.label}
      <input
        inputMode={field.decimals ? 'decimal' : 'numeric'}
        placeholder={hint ?? field.unit}
        value={text}
        aria-invalid={!valid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`mt-1 text-center ${FIELD} ${valid ? '' : 'border-red-500'}`}
      />
    </label>
  )
}

function Done() {
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-5 w-5" aria-label="Hecho" /></span>
}

/** La semana de un vistazo: un punto por día entrenado. */
function Week({ date, sessions }) {
  const monday = addDays(date, -((fromISO(date).getDay() + 6) % 7))
  const trained = new Set(sessions.map((s) => s.session_date))
  return (
    <div className="mt-5 flex justify-between" role="img" aria-label="Días entrenados esta semana">
      {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((label, i) => {
        const iso = addDays(monday, i)
        return (
          <span key={iso} className={`flex h-9 w-9 items-center justify-center rounded-full text-sm ${
            trained.has(iso) ? 'bg-primary text-primary-foreground' : iso === date ? 'border border-link text-link' : 'text-muted-foreground'
          }`}>{label}</span>
        )
      })}
    </div>
  )
}

function Training({ date, data, onChange }) {
  const navigate = useNavigate()
  const strength = data.sessions.find((s) => s.session_date === date && s.kind === 'strength')
  const run = data.sessions.find((s) => s.session_date === date && s.kind === 'cardio')
  const sets = strength?.gym_sets?.length ?? 0
  const routine = nextRoutine(data.sessions, date)
  const rested = !strength && !run && data.day?.went_gym === false
  const open = () => navigate('/salud', { state: { date } })

  const title = strength ? routineLabel(strength.routine) : run ? 'Correr' : rested ? 'Descanso' : `Toca ${routineLabel(routine).toLowerCase()}`
  const detail = [strength && run && 'Correr', sets > 0 && `${sets} ${sets === 1 ? 'serie' : 'series'}`, run && `${formatNumber(run.distance_km, 2)} km`].filter(Boolean).join(' · ')

  const mark = (went) => onChange(async () => {
    if (went) await saveSession({ session_date: date, kind: 'strength', routine })
    await saveDay(date, { went_gym: went })
  })
  const undo = () => onChange(async () => {
    if (strength) await deleteSession(strength.id)
    await saveDay(date, { went_gym: null })
  })

  return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">{title}</h2>
          {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
        </div>
        {(strength || run) && <Done />}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {strength || run ? (
          <>
            <button type="button" onClick={open} className={SECONDARY}>{sets || run ? 'Ver' : 'Apuntar series'}</button>
            {strength && !run && !sets && <button type="button" onClick={undo} className={SECONDARY}>Deshacer</button>}
          </>
        ) : rested ? (
          <button type="button" onClick={undo} className={SECONDARY}>Deshacer</button>
        ) : (
          <>
            <button type="button" onClick={open} className={`flex-1 ${PRIMARY}`}>Empezar</button>
            <button type="button" onClick={() => mark(true)} className={`flex-1 ${SECONDARY}`}>He ido</button>
            <button type="button" onClick={() => mark(false)} className={`flex-1 ${SECONDARY}`}>Hoy no</button>
          </>
        )}
      </div>
      <Week date={date} sessions={data.sessions} />
    </section>
  )
}

/** Lo que no depende del día elegido. */
async function loadExtras() {
  const [done, investments] = await Promise.all([
    loadDone(),
    unwrap(supabase.from('finance_investments').select('id')),
  ])
  const latest = await Promise.all(investments.map((i) =>
    unwrap(supabase.from('finance_movements').select('new_total_value').eq('investment_id', i.id).order('date', { ascending: false }).limit(1))))
  return { done, wealth: latest.reduce((sum, [m]) => sum + Number(m?.new_total_value ?? 0), 0) }
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams()
  const today = toISO()
  // El aviso de las 23:00 abre "/?registro=FECHA": pasada la medianoche sigue siendo ese día.
  const asked = params.get('registro')
  const date = isISO(asked) && asked <= today ? asked : today
  const goTo = (iso) => setParams(iso === today ? {} : { registro: iso }, { replace: true })

  const load = useCallback(() => loadDay(date), [date])
  const { data, setData, reload, failed } = useData(`day-${date}`, load)
  const extras = useData('today', loadExtras)
  const goal = useData('goal', loadGoal).data?.goal
  const [error, setError] = useState('')

  async function attempt(action) {
    try {
      setError('')
      await action()
      return true
    } catch (e) {
      console.error('Hoy:', e)
      setError(SAVE_ERROR)
      return false
    }
  }
  const saveField = (key, value) => attempt(async () => {
    const day = await saveDay(date, { [key]: value })
    setData((d) => ({ ...d, day }))
  })

  const day = data?.day
  const weight = day?.weight_kg ?? data?.lastWeight ?? goal?.from.weight
  const daysLeft = goal ? daysBetween(date, goal.date) : -1
  const balance = day?.kcal_in != null && day?.kcal_out != null ? day.kcal_in - day.kcal_out : null
  const { done, wealth } = extras.data ?? {}
  const readToday = done && [...done].findLast(([id, on]) => on === today && getReading(id))?.[0]
  const reading = done && getReading(readToday ?? nextUnread(done))

  return (
    <Page>
      <header className="flex items-center justify-between pb-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-10">
        <h1 className="text-3xl font-semibold">{formatDay(date)}</h1>
        <div className="flex">
          <button type="button" aria-label="Día anterior" onClick={() => goTo(addDays(date, -1))} className="rounded-full p-3 text-link hover:bg-surface"><ChevronLeft className="h-6 w-6" /></button>
          <button type="button" aria-label="Día siguiente" disabled={date >= today} onClick={() => goTo(addDays(date, 1))} className="rounded-full p-3 text-link hover:bg-surface disabled:opacity-20"><ChevronRight className="h-6 w-6" /></button>
        </div>
      </header>
      <LoadError failed={failed || extras.failed} onRetry={() => { reload(); extras.reload() }} />
      <ErrorNote>{error}</ErrorNote>

      <div className="space-y-3">
        {data && (
          <>
            <Training date={date} data={data} onChange={async (action) => { await attempt(action); reload() }} />
            <section className={CARD}>
              <div className="grid grid-cols-3 gap-2">
                {FIELDS.map((field) => (
                  <DayField
                    key={`${date}-${field.key}`}
                    field={field}
                    value={day?.[field.key]}
                    hint={field.key === 'weight_kg' && data.lastWeight != null ? formatNumber(data.lastWeight, 2) : undefined}
                    onSave={(value) => saveField(field.key, value)}
                  />
                ))}
              </div>
              {balance !== null && (
                <p className="mt-4 text-center text-sm text-muted-foreground">
                  Balance <span className="text-base font-semibold tabular-nums text-foreground">{balance > 0 ? '+' : ''}{formatNumber(balance, 0)} kcal</span>
                </p>
              )}
              {daysLeft >= 0 && (
                <p className="mt-4 text-center text-sm text-muted-foreground">
                  {goal.name}: <span className="font-semibold text-foreground">{daysLeft === 0 ? 'hoy' : `${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}`}</span>
                  {Math.abs(weight - goal.weight) >= 0.1 && <> · a <span className="font-semibold text-foreground">{formatNumber(Math.abs(weight - goal.weight), 1)} kg</span></>}
                </p>
              )}
              <PhotoButton key={date} date={date} path={day?.photo_path} onSaved={(saved) => setData((d) => ({ ...d, day: saved }))} />
            </section>
          </>
        )}

        {date === today && extras.data && (
          <>
            {reading && (
              <Link to="/biblia" className={ROW}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{reading.title}</span>
                  <span className="text-sm text-muted-foreground">{getBook(reading.book).name} {reading.ref} · {reading.minutes} min</span>
                </span>
                {readToday ? <Done /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
              </Link>
            )}
            {wealth > 0 && (
              <Link to="/finanzas" className={ROW}>
                <span className="flex-1 font-semibold">Inversiones</span>
                <span className="tabular-nums">{euros(wealth)}</span>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </Link>
            )}
          </>
        )}
      </div>
    </Page>
  )
}
