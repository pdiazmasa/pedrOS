import { useState } from 'react'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, SAVE_ERROR, Segmented } from './components/ui'
import BibleProgress from './bible/BibleProgress'
import Reading from './bible/Reading'
import { getReading, loadDone, markRead, markUnread, nextUnread } from './lib/bible'
import { toISO } from './lib/dates'
import { useData } from './lib/useData'

const TABS = [
  { id: 'read', label: 'Lectura' },
  { id: 'progress', label: 'Progreso' },
]

export default function Bible() {
  const { data: done, setData: setDone, reload, failed } = useData('bible', loadDone)
  const [pickedId, setCurrentId] = useState(null)
  const [tab, setTab] = useState('read')
  const [error, setError] = useState('')

  async function update(action, change) {
    try {
      setError('')
      await action()
      setDone((previous) => { const next = new Map(previous); change(next); return next })
    } catch (e) {
      console.error('Biblia:', e)
      setError(SAVE_ERROR)
      window.scrollTo(0, 0)
    }
  }

  // Si ya has leído hoy, se muestra esa lectura; si no, la siguiente del plan.
  const today = done && [...done].findLast(([id, date]) => date === toISO() && getReading(id))?.[0]
  const reading = done && getReading(pickedId ?? today ?? nextUnread(done))
  const following = done && nextUnread(done)

  return (
    <Page>
      <PageHeader title="Biblia" />
      <div className="mb-6"><Segmented label="Sección" options={TABS} value={tab} onChange={setTab} /></div>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>

      {done && tab === 'read' && (reading ? (
        <Reading
          key={reading.id}
          reading={reading}
          isRead={done.has(reading.id)}
          onRead={() => update(() => markRead(reading.id, toISO()), (map) => map.set(reading.id, toISO()))}
          onUnread={() => update(() => markUnread(reading.id), (map) => map.delete(reading.id))}
          onNext={following ? () => { setCurrentId(following); window.scrollTo(0, 0) } : null}
        />
      ) : <p className="py-16 text-center text-muted-foreground">Has terminado todas las lecturas.</p>)}

      {done && tab === 'progress' && <BibleProgress done={done} onOpen={(id) => { setCurrentId(id); setTab('read') }} />}
    </Page>
  )
}
