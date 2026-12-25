import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Clapperboard, Download, Library, Map as MapIcon } from 'lucide-react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { DANGER, ErrorNote, Page } from './components/ui'
import { makeBackup, shareBackup } from './lib/backup'
import { canLock, disableLock, enableLock, isLockOn } from './lib/lock'
import { disableReminder, enableReminder, isReminderOn } from './lib/push'
import { isDark, setDark } from './theme'

const LINKS = [
  { to: '/peliculas', label: 'Películas', icon: Clapperboard },
  { to: '/libros', label: 'Libros', icon: Library },
  { to: '/viajes', label: 'Viajes', icon: MapIcon },
]

function Switch({ label, on, busy = false, onToggle }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={onToggle} className="flex min-h-14 w-full items-center justify-between px-4 text-left disabled:opacity-60 sm:px-6">
      {label}
      <span className={`flex h-8 w-13 items-center rounded-full p-0.5 transition-colors ${on ? 'bg-primary' : 'bg-border'}`}>
        <span className={`h-7 w-7 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

/** Avisos en este dispositivo. */
function Reminder({ onError }) {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { isReminderOn().then(setOn).catch(() => {}) }, [])

  async function toggle() {
    setBusy(true)
    onError('')
    try {
      await (on ? disableReminder() : enableReminder())
      setOn(!on)
    } catch (error) {
      onError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <Switch label="Avisos" on={on} busy={busy} onToggle={toggle} />
}

const LOCK_NAME = /iPad|iPhone|iPod/.test(navigator.userAgent) ? 'Face ID' : 'Bloqueo'

function LockSwitch({ onError }) {
  const [able, setAble] = useState(false)
  const [on, setOn] = useState(isLockOn)
  const [busy, setBusy] = useState(false)
  useEffect(() => { canLock().then(setAble).catch(() => {}) }, [])
  if (!able && !on) return null

  async function toggle() {
    setBusy(true)
    onError('')
    try {
      if (on) disableLock()
      else await enableLock()
      setOn(!on)
    } catch (e) {
      console.error('Bloqueo:', e)
      if (e.name !== 'NotAllowedError') onError('No se ha podido activar en este dispositivo.')
    } finally {
      setBusy(false)
    }
  }

  return <Switch label={LOCK_NAME} on={on} busy={busy} onToggle={toggle} />
}

/** Prepara el archivo y lo entrega. Si el móvil pide otro toque para compartir, el archivo ya está listo. */
function Backup({ onError }) {
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    onError('')
    let ready = file
    try {
      ready ??= await makeBackup()
      await shareBackup(ready)
      setFile(null)
    } catch (e) {
      console.error('Copia:', e)
      if (e.name === 'NotAllowedError' && ready) setFile(ready)
      else onError('No se ha podido hacer la copia. Inténtalo de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" disabled={busy} onClick={run} className="flex min-h-14 w-full items-center justify-between px-4 text-left disabled:opacity-60 sm:px-6">
      {busy ? 'Un momento…' : file ? 'Guardar copia' : 'Copia de seguridad'}
      <Download className="h-5 w-5 text-muted-foreground" />
    </button>
  )
}

export default function More() {
  const [error, setError] = useState('')
  const [dark, setDarkState] = useState(isDark)
  return (
    <Page>
      <PageHeader title="Más" />
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-4">
        <ul className="divide-y divide-border rounded-lg bg-surface">
          {LINKS.map(({ to, label, icon }) => {
            const Icon = icon
            return (
              <li key={to}>
                <Link to={to} className="flex min-h-14 items-center gap-4 px-4 sm:px-6">
                  <Icon className="h-6 w-6" strokeWidth={1.5} />
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="divide-y divide-border rounded-lg bg-surface">
          <Reminder onError={setError} />
          <Switch label="Modo oscuro" on={dark} onToggle={() => { setDark(!dark); setDarkState(!dark) }} />
          <LockSwitch onError={setError} />
          <Backup onError={setError} />
        </div>
        <button type="button" onClick={() => supabase.auth.signOut()} className={`w-full ${DANGER}`}>Cerrar sesión</button>
      </div>
    </Page>
  )
}
