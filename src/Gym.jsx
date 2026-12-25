import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import DayNav from './components/DayNav'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, Segmented } from './components/ui'
import Body from './gym/Body'
import Cardio from './gym/Cardio'
import { ROUTINES, nextRoutine } from './gym/exercises'
import GymCalendar from './gym/GymCalendar'
import Progress from './gym/Progress'
import Strength from './gym/Strength'
import { toISO } from './lib/dates'
import { loadDays, loadGym } from './lib/health'
import { useData } from './lib/useData'

const TABS = [
  { id: 'log', label: 'Entreno' },
  { id: 'calendar', label: 'Calendario' },
  { id: 'progress', label: 'Progreso' },
]
const WORKOUTS = [...ROUTINES, { id: 'run', label: 'Correr' }]

const load = async () => {
  const [gym, days] = await Promise.all([loadGym(), loadDays()])
  return { ...gym, days }
}

/** Qué se abre al entrar en un día: lo que ya hiciste o lo que toca. */
function defaultWorkout(sessions, date) {
  const today = sessions.filter((s) => s.session_date === date)
  const strength = today.find((s) => s.kind === 'strength')
  if (strength) return strength.routine ?? nextRoutine(sessions, date)
  return today.length ? 'run' : nextRoutine(sessions, date)
}

export default function Gym() {
  const { state } = useLocation()
  const { data: gym, setData: setGym, reload, failed } = useData('gym', load)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('log')
  const [date, setDate] = useState(() => state?.date ?? toISO())
  const [picked, setPicked] = useState(null)
  const workout = picked ?? (gym ? defaultWorkout(gym.sessions, date) : null)

  function openDay(day, what = null) {
    setDate(day)
    setPicked(what)
    setTab('log')
    window.scrollTo(0, 0)
  }

  const shared = { gym, setGym, onError: setError }

  return (
    <Page>
      <PageHeader title="Salud" />
      <div className="mb-6"><Segmented label="Sección" options={TABS} value={tab} onChange={(id) => { setTab(id); setError('') }} /></div>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>

      {gym && tab === 'log' && (
        <>
          <DayNav date={date} onChange={(day) => openDay(day)} />
          <div className="mb-4"><Segmented label="Entreno" options={WORKOUTS} value={workout} onChange={setPicked} /></div>
          {workout === 'run'
            ? <Cardio key={date} date={date} {...shared} />
            : <Strength key={`${date}-${workout}`} date={date} routine={workout} picked={picked !== null} {...shared} />}
        </>
      )}
      {gym && tab === 'calendar' && <GymCalendar {...shared} onOpen={openDay} />}
      {gym && tab === 'progress' && (
        <div className="space-y-3">
          <Body days={gym.days} />
          <Progress gym={gym} />
        </div>
      )}
    </Page>
  )
}
