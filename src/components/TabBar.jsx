import { NavLink, useLocation } from 'react-router-dom'
import { BookOpen, ChartLine, Dumbbell, Ellipsis, Sun } from 'lucide-react'

const TABS = [
  { to: '/', label: 'Hoy', icon: Sun },
  { to: '/salud', label: 'Salud', icon: Dumbbell },
  { to: '/finanzas', label: 'Finanzas', icon: ChartLine },
  { to: '/biblia', label: 'Biblia', icon: BookOpen },
  { to: '/mas', label: 'Más', icon: Ellipsis, also: ['/ajedrez', '/peliculas', '/libros', '/viajes', '/video'] },
]

/** Navegación: abajo en el móvil, arriba en el ordenador. */
export default function TabBar() {
  const { pathname } = useLocation()
  if (window.editator || /^\/video\/./.test(pathname)) return null // el editor usa toda la pantalla
  return (
    <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] sm:sticky sm:bottom-auto sm:top-0 sm:border-b sm:border-t-0">
      <ul className="mx-auto flex max-w-2xl">
        {TABS.map(({ to, label, icon, also }) => {
          const Icon = icon
          return (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) => `flex h-14 flex-col items-center justify-center gap-1 text-xs transition-colors sm:h-12 sm:text-sm ${
                  isActive || also?.some((path) => pathname.startsWith(path)) ? 'text-link' : 'text-foreground-secondary hover:text-foreground'
                }`}
              >
                <Icon className="h-6 w-6 sm:hidden" strokeWidth={1.75} />
                {label}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
