import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, PRIMARY, QUIET, SAVE_ERROR } from './components/ui'
import Exercise from './chess/Exercise'
import { getLesson, lessonFor, loadLessons, nextLesson, saveLesson, TOTAL } from './lib/chess'
import { toISO } from './lib/dates'
import { useData } from './lib/useData'

function Lesson({ number, onDone }) {
  const { title, idea, exercises } = getLesson(number)
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const isLast = step === exercises.length - 1

  async function next() {
    if (!isLast) return setStep(step + 1)
    if (saving) return undefined
    setSaving(true)
    await onDone()
    return setSaving(false)
  }

  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        <span className="text-sm tabular-nums text-muted-foreground">{step + 1} de {exercises.length}</span>
      </div>
      <p className="mb-4 mt-2">{idea}</p>
      <Exercise key={step} {...exercises[step]} nextLabel={isLast ? 'Terminar' : 'Siguiente'} onNext={next} />
    </>
  )
}

export default function Chess() {
  const navigate = useNavigate()
  const { data: done, setData, reload, failed } = useData('chess', loadLessons)
  const [picked, setPicked] = useState(null) // lección abierta aunque la de hoy ya esté hecha
  const [error, setError] = useState('')

  const today = toISO()
  const current = done && (picked ?? lessonFor(done, today))
  const following = done && nextLesson(done)
  const finished = done && !picked && (!current || done.has(current))

  async function finish() {
    try {
      setError('')
      await saveLesson(current, today)
      setData((map) => new Map(map).set(current, today))
      setPicked(null)
      window.scrollTo(0, 0)
    } catch (e) {
      console.error('Ajedrez:', e)
      setError(SAVE_ERROR)
    }
  }

  return (
    <Page>
      <PageHeader title="Ajedrez" back="/mas">
        {done && <span className="text-sm tabular-nums text-muted-foreground">{done.size} de {TOTAL}</span>}
      </PageHeader>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>
      {finished ? (
        <div className="flex flex-col items-center gap-4 pt-[15vh] text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-9 w-9" aria-label="Hecho" /></span>
          <p className="text-xl font-semibold">{following ? getLesson(current).title : 'Has terminado las lecciones'}</p>
          <button type="button" onClick={() => navigate('/')} className={`mt-4 ${PRIMARY}`}>Volver a Hoy</button>
          {following && <button type="button" onClick={() => setPicked(following)} className={QUIET}>Otra lección</button>}
        </div>
      ) : current && <Lesson key={current} number={current} onDone={finish} />}
    </Page>
  )
}
