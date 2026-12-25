import { useMemo, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { deleteSet, saveRoutine, saveSession, saveSet } from '../lib/health'
import { formatNumber, parseNumber } from '../lib/numbers'
import { QUIET } from '../components/ui'
import { DEFAULT_ROUTINES, EXERCISES, ROUTINES, getExercise } from './exercises'
import MuscleMap from './MuscleMap'

const INPUT =
  'h-11 w-full min-w-0 rounded-lg border border-border bg-background text-center text-base tabular-nums outline-none transition-colors focus:border-primary'

function SetRow({ index, saved, suggestion, best, onSave, onRemove }) {
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const base = saved ?? suggestion
  const weight = draft.weight ?? (base ? formatNumber(base.weight_kg, 2) : '')
  const reps = draft.reps ?? (base ? String(base.reps) : '')

  const w = parseNumber(weight)
  const r = parseNumber(reps)
  const valid = w !== null && w >= 0 && w <= 1000 && Number.isInteger(r) && r > 0 && r <= 100
  const isRecord = Boolean(saved) && best > 0 && Number(saved.weight_kg) > best

  async function run(action) {
    setBusy(true)
    const ok = await action()
    if (ok) setDraft({})
    setBusy(false)
  }

  const save = () => run(() => onSave({ weight_kg: w, reps: r }))
  // Una serie ya guardada se actualiza al salir del campo.
  const handleBlur = () => {
    if (saved && valid && (w !== Number(saved.weight_kg) || r !== saved.reps)) save()
  }

  return (
    <div className="flex items-center gap-2">
      <span className={`w-4 text-center text-sm tabular-nums ${isRecord ? 'font-bold text-primary' : 'text-muted-foreground'}`} title={isRecord ? 'Récord' : undefined}>
        {isRecord ? '★' : index}
      </span>
      <input
        aria-label={`Serie ${index}: kilos`}
        inputMode="decimal"
        placeholder="kg"
        value={weight}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft((d) => ({ ...d, weight: e.target.value }))}
        onBlur={handleBlur}
        className={`${INPUT} ${saved ? 'text-foreground' : 'text-muted-foreground'}`}
      />
      <span className="text-sm text-muted-foreground">×</span>
      <input
        aria-label={`Serie ${index}: repeticiones`}
        inputMode="numeric"
        placeholder="reps"
        value={reps}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft((d) => ({ ...d, reps: e.target.value }))}
        onBlur={handleBlur}
        className={`${INPUT} ${saved ? 'text-foreground' : 'text-muted-foreground'}`}
      />
      <button
        type="button"
        aria-label={saved ? `Desmarcar serie ${index}` : `Marcar serie ${index} como hecha`}
        aria-pressed={Boolean(saved)}
        disabled={busy || (!saved && !valid)}
        onClick={() => (saved ? run(onRemove) : save())}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-40 ${
          saved ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-primary'
        }`}
      >
        <Check className="h-5 w-5" />
      </button>
    </div>
  )
}

function ExerciseCard({ exercise, savedSets, lastSets, best, editing, onSaveSet, onRemoveSet, onRemove }) {
  const [extra, setExtra] = useState(0)
  const highest = Math.max(0, ...savedSets.map((s) => s.set_index))
  const rows = Math.max(highest, lastSets.length || 3) + extra

  return (
    <article className="rounded-lg bg-surface p-4 sm:p-6">
      <header className="mb-3 flex items-center gap-3">
        <MuscleMap main={exercise.main} also={exercise.also} className="h-14 w-7" />
        <h3 className="flex-1 font-semibold leading-tight">{exercise.name}</h3>
        {editing && (
          <button type="button" aria-label={`Quitar ${exercise.name} de la rutina`} onClick={onRemove} className="p-2 text-muted-foreground transition-colors hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </header>
      <div className="space-y-2">
        {Array.from({ length: rows }, (_, i) => i + 1).map((index) => {
          const previous = savedSets.findLast((s) => s.set_index < index)
          return (
            <SetRow
              key={index}
              index={index}
              saved={savedSets.find((s) => s.set_index === index)}
              suggestion={lastSets.find((s) => s.set_index === index) ?? previous ?? lastSets.at(-1)}
              best={best}
              onSave={(values) => onSaveSet(index, values)}
              onRemove={() => onRemoveSet(index)}
            />
          )
        })}
      </div>
      <button type="button" onClick={() => setExtra((n) => n + 1)} className="mt-2 flex h-10 w-full items-center justify-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <Plus className="h-4 w-4" /> Serie
      </button>
    </article>
  )
}

export default function Strength({ date, routine, picked, gym, setGym, onError }) {
  const { sessions, sets, routines } = gym
  const session = sessions.find((s) => s.session_date === date && s.kind === 'strength')
  const [editing, setEditing] = useState(false)

  const dateOf = useMemo(() => new Map(sessions.map((s) => [s.id, s.session_date])), [sessions])
  const todaySets = session ? sets.filter((s) => s.session_id === session.id) : []
  const planned = routines[routine] ?? DEFAULT_ROUTINES[routine]
  // Lo ya registrado hoy se ve siempre, aunque no esté en la rutina.
  const done = [...new Set(todaySets.map((s) => s.exercise))]
  const visible = [...planned, ...done.filter((id) => !planned.includes(id) && (getExercise(id).day === routine || !picked))]

  function history(exerciseId) {
    const past = sets.filter((s) => s.exercise === exerciseId && dateOf.get(s.session_id) < date)
    const lastDate = past.reduce((max, s) => (dateOf.get(s.session_id) > max ? dateOf.get(s.session_id) : max), '')
    return {
      last: past.filter((s) => dateOf.get(s.session_id) === lastDate).sort((a, b) => a.set_index - b.set_index),
      best: past.reduce((max, s) => Math.max(max, Number(s.weight_kg)), 0),
    }
  }

  async function attempt(action) {
    try {
      onError('')
      await action()
      return true
    } catch (error) {
      console.error('Gimnasio:', error)
      onError('No se ha podido guardar. Revisa la conexión y vuelve a intentarlo.')
      return false
    }
  }

  const replaceSession = (saved) =>
    setGym((g) => ({ ...g, sessions: [...g.sessions.filter((s) => s.id !== saved.id), saved].sort((a, b) => a.session_date.localeCompare(b.session_date)) }))

  const handleSaveSet = (exercise, index, values) =>
    attempt(async () => {
      let current = session
      // Un entreno marcado desde Hoy aún no tiene series: toma la rutina que haces.
      if (!current || !current.routine || (todaySets.length === 0 && current.routine !== routine)) {
        current = await saveSession({ session_date: date, kind: 'strength', routine })
        replaceSession(current)
      }
      const saved = await saveSet({ session_id: current.id, exercise, set_index: index, ...values })
      setGym((g) => ({ ...g, sets: [...g.sets.filter((s) => s.id !== saved.id), saved] }))
    })

  const handleRemoveSet = (exercise, index) =>
    attempt(async () => {
      const target = todaySets.find((s) => s.exercise === exercise && s.set_index === index)
      await deleteSet(target.id)
      setGym((g) => ({ ...g, sets: g.sets.filter((s) => s.id !== target.id) }))
    })

  const updateRoutine = (exercises) =>
    attempt(async () => {
      await saveRoutine(routine, exercises)
      setGym((g) => ({ ...g, routines: { ...g.routines, [routine]: exercises } }))
    })

  return (
    <div className="space-y-4">
      {visible.map((id) => {
        const { last, best } = history(id)
        return (
          <ExerciseCard
            key={`${date}-${id}`}
            exercise={getExercise(id)}
            savedSets={todaySets.filter((s) => s.exercise === id).sort((a, b) => a.set_index - b.set_index)}
            lastSets={last}
            best={best}
            editing={editing}
            onSaveSet={(index, values) => handleSaveSet(id, index, values)}
            onRemoveSet={(index) => handleRemoveSet(id, index)}
            onRemove={() => updateRoutine(planned.filter((e) => e !== id))}
          />
        )
      })}

      {editing && (
        <select
          aria-label="Añadir ejercicio"
          value=""
          onChange={(e) => updateRoutine([...planned, e.target.value])}
          className="h-12 w-full cursor-pointer rounded-lg border border-border bg-background px-3 text-base text-link outline-none focus:border-primary"
        >
          <option value="" disabled>Añadir ejercicio</option>
          {[...ROUTINES].sort((a, b) => (b.id === routine) - (a.id === routine)).map((group) => (
            <optgroup key={group.id} label={group.label}>
              {EXERCISES.filter((e) => e.day === group.id && !visible.includes(e.id)).map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <button type="button" onClick={() => setEditing(!editing)} className={`w-full ${QUIET}`}>{editing ? 'Listo' : 'Cambiar ejercicios'}</button>
    </div>
  )
}
