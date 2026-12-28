import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { supabase } from './supabaseClient'
import { forgetLock } from './lib/lock'
import { clearData } from './lib/useData'
import TabBar from './components/TabBar'
import Bible from './Bible'
import Books from './Books'
import Chess from './Chess'
import Chronopath from './Chronopath'
import Dashboard from './Dashboard'
import Finanzas from './Finanzas'
import Gym from './Gym'
import Lock from './Lock'
import Login from './Login'
import More from './More'
import Movies from './Movies'

const Video = lazy(() => import('./Video')) // pesa: solo se carga al entrar

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  const [user, setUser] = useState(undefined) // undefined: todavía no se sabe

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') forgetLock() // para volver a entrar hace falta la contraseña
      if (!session) clearData()
      setUser(session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  if (user === undefined) return <div className="min-h-screen bg-background" />
  if (!user) return <Login />

  return (
    <BrowserRouter>
      <ScrollToTop />
      <TabBar />
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/salud" element={<Gym />} />
        <Route path="/finanzas" element={<Lock title="Finanzas"><Finanzas /></Lock>} />
        <Route path="/biblia" element={<Bible />} />
        <Route path="/ajedrez" element={<Chess />} />
        <Route path="/mas" element={<More />} />
        <Route path="/peliculas" element={<Movies />} />
        <Route path="/libros" element={<Books />} />
        <Route path="/viajes" element={<Chronopath />} />
        <Route path="/video/*" element={<Suspense fallback={null}><Video /></Suspense>} />
        <Route path="*" element={<Navigate to={window.editator ? '/video' : '/'} replace />} />
      </Routes>
    </BrowserRouter>
  )
}
