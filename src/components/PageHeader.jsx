import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'

/** Título de la pantalla. back: a dónde vuelve; children: acción a la derecha. */
export default function PageHeader({ title, back, children }) {
  return (
    <header className="pt-[max(1rem,env(safe-area-inset-top))] sm:pt-10">
      {back && !window.editator && (
        <Link to={back} className="-ml-2 inline-flex h-10 items-center text-link">
          <ChevronLeft className="h-5 w-5" />Más
        </Link>
      )}
      <div className="mb-6 flex min-h-12 items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">{title}</h1>
        {children}
      </div>
    </header>
  )
}
