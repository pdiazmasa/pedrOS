import { useState } from 'react'
import { supabase } from './supabaseClient'
import { ErrorNote, FIELD, PRIMARY } from './components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    } catch (err) {
      setError(err.message === 'Invalid login credentials' ? 'El email o la contraseña no son correctos.' : 'No se ha podido entrar. Revisa la conexión.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 font-sans text-foreground">
      <form onSubmit={handleSubmit} className="w-full max-w-xs space-y-2">
        <img src="/logo.svg" alt="pedrOS" className="mx-auto mb-10 h-20 w-20" />
        <ErrorNote>{error}</ErrorNote>
        <input type="email" required autoComplete="username" aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
        <input type="password" required autoComplete="current-password" aria-label="Contraseña" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
        <button type="submit" disabled={loading} className={`w-full ${PRIMARY}`}>Entrar</button>
      </form>
    </main>
  )
}
