import { useState } from 'react'
import { saveSession } from '../lib/health'
import { formatNumber, parseNumber } from '../lib/numbers'
import { CARD, FIELD, PRIMARY } from '../components/ui'
import { formatPace } from './pace'

export default function Cardio({ date, gym, setGym, onError }) {
  const run = gym.sessions.find((s) => s.session_date === date && s.kind === 'cardio')
  const [km, setKm] = useState(run ? formatNumber(run.distance_km, 2) : '')
  const [min, setMin] = useState(run ? String(Math.floor(run.duration_s / 60)) : '')
  const [sec, setSec] = useState(run?.duration_s % 60 ? String(run.duration_s % 60) : '')
  const [saving, setSaving] = useState(false)

  const distance = parseNumber(km)
  const seconds = (parseNumber(min) ?? 0) * 60 + (parseNumber(sec) ?? 0)
  const valid = distance > 0 && distance <= 300 && Number.isInteger(seconds) && seconds > 0 && seconds <= 86400
  const unchanged = run && distance === Number(run.distance_km) && seconds === run.duration_s

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    try {
      onError('')
      const saved = await saveSession({ session_date: date, kind: 'cardio', distance_km: distance, duration_s: seconds })
      setGym((g) => ({ ...g, sessions: [...g.sessions.filter((s) => s.id !== saved.id), saved].sort((a, b) => a.session_date.localeCompare(b.session_date)) }))
    } catch (error) {
      console.error('Cardio:', error)
      onError('No se ha podido guardar. Revisa la conexión y vuelve a intentarlo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className={`${CARD} space-y-4`}>
      <h3 className="font-semibold">Correr</h3>
      <div className="grid grid-cols-3 gap-2">
        {[
          ['Km', km, setKm, 'decimal'],
          ['Min', min, setMin, 'numeric'],
          ['Seg', sec, setSec, 'numeric'],
        ].map(([label, value, set, mode]) => (
          <label key={label} className="text-sm text-muted-foreground">
            {label}
            <input inputMode={mode} value={value} onChange={(e) => set(e.target.value)} className={`mt-1 text-center ${FIELD}`} />
          </label>
        ))}
      </div>
      <p className="text-center text-3xl font-semibold tabular-nums">
        {valid ? formatPace(seconds / distance) : '–:––'}
        <span className="ml-1 text-sm font-normal text-muted-foreground">min/km</span>
      </p>
      <button type="submit" disabled={!valid || saving || unchanged} className={`w-full ${PRIMARY}`}>
        {unchanged ? 'Guardado' : 'Guardar'}
      </button>
    </form>
  )
}
