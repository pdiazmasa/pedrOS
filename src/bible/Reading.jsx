import { useEffect, useState } from 'react'
import { ErrorNote, PRIMARY } from '../components/ui'
import { loadText } from '../lib/bible'

function Passage({ passage: { title, ref, intro, note, verses } }) {
  return (
    <section className="mt-8">
      <h3 className="text-xl font-semibold">{title ?? ref}</h3>
      {title && <p className="mt-1 text-sm text-muted-foreground">{ref}</p>}
      {intro && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{intro}</p>}
      <p className="mt-4 text-lg leading-8">
        {verses.map(([chapter, verse, text], i) => (
          <span key={`${chapter}.${verse}`}>
            {i > 0 && chapter !== verses[i - 1][0] && <span className="mb-2 mt-6 block text-sm font-semibold text-primary">Capítulo {chapter}</span>}
            <sup className="mr-1 select-none text-xs text-muted-foreground">{verse}</sup>{text}{' '}
          </span>
        ))}
      </p>
      {note && (
        <aside className="mt-6 rounded-lg bg-surface p-4">
          <h4 className="mb-1 text-sm font-semibold text-primary">Para entenderlo</h4>
          <p className="leading-relaxed">{note}</p>
        </aside>
      )}
    </section>
  )
}

/** Una lectura. Se monta con key={reading.id}. */
export default function Reading({ reading, isRead, onRead, onUnread, onNext }) {
  const [passages, setPassages] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    window.scrollTo(0, 0)
    loadText(reading)
      .then((text) => active && setPassages(text))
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
      <h2 className="text-2xl font-semibold">{reading.place}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{reading.minutes} min</p>
      <ErrorNote>{error}</ErrorNote>

      {passages && (
        <>
          {passages.map((passage) => <Passage key={passage.ref} passage={passage} />)}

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
