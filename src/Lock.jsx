import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { ErrorNote, Page, PRIMARY, QUIET } from './components/ui'
import { canLock, enroll, IS_IPHONE, isEnrolled, unlock } from './lib/lock'

const AWAY = 60 * 1000 // tiempo fuera de la app tras el que se vuelve a pedir

// Vale para toda la visita: cambiar de pestaña no vuelve a pedir Face ID.
let open = !IS_IPHONE
let left = null
if (IS_IPHONE) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) left = Date.now()
    else if (left && Date.now() - left > AWAY) {
      open = false
      window.dispatchEvent(new Event('pedros:lock'))
    }
  })
}

/** Face ID salta solo. Los botones salen si lo cancelas o si el móvil no responde. */
function Screen({ title, onUnlock }) {
  const [enrolled] = useState(isEnrolled)
  const [help, setHelp] = useState(!enrolled)
  const [error, setError] = useState('')
  const pending = useRef(null)

  const attempt = useCallback(async (auto) => {
    pending.current?.abort()
    const control = new AbortController()
    pending.current = control
    try {
      await unlock({ auto, signal: control.signal })
      if (!control.signal.aborted) onUnlock()
    } catch (e) {
      if (control.signal.aborted) return
      console.warn('Face ID:', e.name, e.message)
      pending.current = null
      setHelp(true)
    }
  }, [onUnlock])

  useEffect(() => {
    if (!enrolled) {
      // Un iPhone sin Face ID ni código no puede pedir nada.
      canLock().then((able) => { if (!able) onUnlock() }).catch(() => {})
      return undefined
    }
    const start = () => { if (!document.hidden && !pending.current) attempt(true) }
    start()
    document.addEventListener('visibilitychange', start)
    const timer = setTimeout(() => setHelp(true), 5000)
    return () => {
      document.removeEventListener('visibilitychange', start)
      clearTimeout(timer)
      pending.current?.abort()
      pending.current = null
    }
  }, [attempt, enrolled, onUnlock])

  async function activate() {
    setError('')
    try {
      await enroll()
      onUnlock()
    } catch (e) {
      console.error('Face ID:', e)
      if (e.name !== 'NotAllowedError') setError('No se ha podido activar Face ID.')
    }
  }

  return (
    <Page>
      <PageHeader title={title} />
      <ErrorNote>{error}</ErrorNote>
      <div className={`flex flex-col items-center pt-[25vh] ${help ? 'animate-appear' : 'invisible'}`}>
        <button type="button" onClick={() => (enrolled ? attempt(false) : activate())} className={PRIMARY}>{enrolled ? 'Desbloquear' : 'Activar Face ID'}</button>
        {enrolled && <button type="button" onClick={() => supabase.auth.signOut({ scope: 'local' })} className={`mt-2 ${QUIET}`}>Usar contraseña</button>}
      </div>
    </Page>
  )
}

/** Tapa una pantalla hasta pasar Face ID. Mientras, no la monta ni carga sus datos. */
export default function Lock({ title, children }) {
  const [unlocked, setUnlocked] = useState(open)
  const release = useCallback(() => { open = true; setUnlocked(true) }, [])
  useEffect(() => {
    const lock = () => setUnlocked(false)
    window.addEventListener('pedros:lock', lock)
    return () => window.removeEventListener('pedros:lock', lock)
  }, [])
  return unlocked ? children : <Screen title={title} onUnlock={release} />
}
