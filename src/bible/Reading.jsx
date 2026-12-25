import { useEffect, useState } from 'react'
import { ErrorNote, PRIMARY } from '../components/ui'
import { getBook, isFirstOfBook, loadText } from '../lib/bible'

/** Una lectura. Se monta con key={reading.id}. */
export default function Reading({ reading, isRead, onRead, onUnread, onNext }) {
  const book = getBook(reading.book)
  const [verses, setVerses] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    window.scrollTo(0, 0)
    loadText(reading)
      .then((text) => active && setVerses(text))
      .catch((e) => {
        console.error('Biblia:', e)
        if (active) setError('No se ha podido cargar el texto. Revisa la conexión.')
      })
    return () => { active = false }
  }, [reading])

  async function run(action) {
    setSaving(true)
    await action()
    setSaving(false)
  }

  return (
    <article>
      <p className="text-sm text-muted-foreground">{book.name} {reading.ref} · {reading.minutes} min</p>
      <h2 className="mt-1 text-2xl font-semibold leading-tight tracking-tight">{reading.title}</h2>
      {isFirstOfBook(reading) && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{book.intro}</p>}
      <div className="mt-6"><ErrorNote>{error}</ErrorNote></div>

      {verses && (
        <>
          <p className="text-lg leading-8">
            {verses.map(([chapter, verse, text], i) => {
              const newChapter = i > 0 && chapter !== verses[i - 1][0]
              return (
                <span key={`${chapter}.${verse}`}>
                  {newChapter && <span className="mb-2 mt-6 block text-sm font-semibold text-primary">Capítulo {chapter}</span>}
                  <sup className="mr-1 select-none text-xs text-muted-foreground">{verse}</sup>{text}{' '}
                </span>
              )
            })}
          </p>

          {reading.note && (
            <aside className="mt-8 rounded-lg bg-surface p-4">
              <h3 className="mb-1 text-sm font-semibold text-primary">Para entenderlo</h3>
              <p className="leading-relaxed">{reading.note}</p>
            </aside>
          )}

          <div className="mt-8">
            {isRead ? (
              <div className="space-y-2">
                {onNext && <button type="button" onClick={onNext} className={`w-full ${PRIMARY}`}>Leer otra</button>}
                <button type="button" disabled={saving} onClick={() => run(onUnread)} className="h-11 w-full text-sm text-muted-foreground hover:text-foreground">Marcar como no leída</button>
              </div>
            ) : (
              <button type="button" disabled={saving} onClick={() => run(onRead)} className={`w-full ${PRIMARY}`}>Leída</button>
            )}
          </div>
        </>
      )}
    </article>
  )
}
