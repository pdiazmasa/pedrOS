import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { PRIMARY, QUIET } from './components/ui'
import { isLockOn, unlock } from './lib/lock'

const AWAY = 5 * 60 * 1000 // tiempo fuera de la app tras el que se vuelve a bloquear

/** Face ID salta solo. Los botones salen si lo cancelas o si el móvil no responde. */
function Screen({ onUnlock }) {
  const [help, setHelp] = useState(false)
  const pending = useRef(null)

  const attempt = useCallback(async (auto) => {
    pending.current?.abort()
    const control = new AbortController()
    pending.current = control
    try {
      await unlock({ auto, signal: control.signal })
      onUnlock()
    } catch (e) {
      if (control.signal.aborted) return
      console.warn('Bloqueo:', e.name, e.message)
      pending.current = null
      setHelp(true)
    }
  }, [onUnlock])

  useEffect(() => {
    const start = () => { if (!document.hidden && !pending.current) attempt(true) }
    start()
    // Si lo cancelas y sales, al volver se pide otra vez.
    document.addEventListener('visibilitychange', start)
    const timer = setTimeout(() => setHelp(true), 5000)
    return () => {
      document.removeEventListener('visibilitychange', start)
      clearTimeout(timer)
      pending.current?.abort()
      pending.current = null
    }
  }, [attempt])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 font-sans text-foreground">
      <img src="/logo.svg" alt="pedrOS" className="h-20 w-20" />
      <div className={`mt-10 flex flex-col items-center ${help ? 'animate-appear' : 'invisible'}`}>
        <button type="button" onClick={() => attempt(false)} className={PRIMARY}>Desbloquear</button>
        <button type="button" onClick={() => supabase.auth.signOut({ scope: 'local' })} className={`mt-2 ${QUIET}`}>Usar contraseña</button>
      </div>
    </main>
  )
}

/** Si el bloqueo está activo, tapa la app al abrirla y tras un rato fuera. */
export default function Lock({ children }) {
  const [locked, setLocked] = useState(isLockOn)
  const [opened, setOpened] = useState(!locked) // hasta el primer desbloqueo no se carga nada
  const release = useCallback(() => { setLocked(false); setOpened(true) }, [])

  useEffect(() => {
    let left = null
    const change = () => {
      if (document.hidden) left = Date.now()
      else if (left && Date.now() - left > AWAY && isLockOn()) setLocked(true)
    }
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])

  return (
    <>
      {locked && <Screen onUnlock={release} />}
      {/* Se esconde sin desmontarla, para no perder lo que estuvieras escribiendo. */}
      {opened && <div hidden={locked}>{children}</div>}
    </>
  )
}
