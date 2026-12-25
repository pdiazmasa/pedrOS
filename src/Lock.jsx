import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { PRIMARY, QUIET } from './components/ui'
import { isLockOn, unlock } from './lib/lock'

const AWAY = 5 * 60 * 1000 // tiempo fuera de la app tras el que se vuelve a bloquear

function Screen({ onUnlock }) {
  const [busy, setBusy] = useState(false)
  const tried = useRef(false)

  const attempt = useCallback(async () => {
    setBusy(true)
    try {
      await unlock()
      onUnlock()
    } catch (e) {
      // Cancelado, o el móvil exige que toques el botón antes.
      console.warn('Bloqueo:', e.name)
      setBusy(false)
    }
  }, [onUnlock])

  useEffect(() => {
    if (tried.current) return
    tried.current = true
    queueMicrotask(attempt)
  }, [attempt])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 font-sans text-foreground">
      <img src="/logo.svg" alt="pedrOS" className="mb-10 h-20 w-20" />
      <button type="button" disabled={busy} onClick={attempt} className={PRIMARY}>Desbloquear</button>
      <button type="button" onClick={() => supabase.auth.signOut({ scope: 'local' })} className={`mt-2 ${QUIET}`}>Usar contraseña</button>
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
