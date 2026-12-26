import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Clapperboard, Library, Map as MapIcon } from 'lucide-react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { DANGER, ErrorNote, Page } from './components/ui'
import { disableReminder, enableReminder, isReminderOn } from './lib/push'
import { isDark, setDark } from './theme'

const Cow = () => <span aria-hidden="true" className="w-6 text-center text-xl leading-none">🐮</span>

const LINKS = [
  { to: '/trellos', label: 'Trellos', icon: Cow },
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
        </div>
        <button type="button" onClick={() => supabase.auth.signOut()} className={`w-full ${DANGER}`}>Cerrar sesión</button>
      </div>
    </Page>
  )
}
