import { Sheet } from '../components/ui'

const LIST = [
  ['Reproducir', [['Espacio', 'Reproducir o pausar'], ['J K L', 'Atrás, parar y adelante (repite para ir más deprisa)'], ['← →', 'Un fotograma'], ['↑ ↓', 'Corte anterior o siguiente'], ['Inicio / Fin', 'Ir al principio o al final'], ['Ctrl+rueda', 'Zoom en el visor (con el ratón encima)'], ['Ctrl+0', 'Ajustar al visor'], ['F11', 'Pantalla completa']]],
  ['Cortar', [['S', 'Cortar en el cabezal'], ['B', 'Cuchilla'], ['Alt+arrastrar', 'Deslizar: cambia qué trozo se ve, sin mover el clip'], ['Ctrl+arrastrar un borde', 'Mover el corte entre dos clips, sin mover lo demás'], ['A', 'Seleccionar'], ['Q', 'Quitar lo de la izquierda'], ['W', 'Quitar lo de la derecha'], ['Supr', 'Borrar'], ['Mayús+Supr', 'Borrar y cerrar el hueco'], ['1 a 9', 'Cambiar de cámara (multicámara)']]],
  ['Editar', [['Ctrl+Z / Ctrl+Y', 'Deshacer y rehacer'], ['Ctrl+C / Ctrl+V', 'Copiar y pegar'], ['Ctrl+D', 'Duplicar'], ['Ctrl+A', 'Elegir todo'], ['Alt+G', 'Crear subproyecto'], ['Ctrl+G', 'Agrupar'], ['Ctrl+Mayús+G', 'Desagrupar'], ['Ctrl+Alt+C / V', 'Copiar y pegar el aspecto']]],
  ['Línea de tiempo', [['M', 'Marcador'], ['I / O', 'Principio y final de la franja'], ['Ctrl+rueda', 'Acercar y alejar'], ['Mayús+Z', 'Ver todo'], ['Botón derecho', 'Más acciones']]],
]
const Key = ({ children }) => <kbd className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-sans text-xs text-foreground">{children}</kbd>

export default function Shortcuts({ onClose }) {
  return (
    <Sheet title="Atajos" onClose={onClose}>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {LIST.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-2 text-sm font-semibold">{title}</h3>
            <dl className="space-y-1.5">{rows.map(([key, what]) => <div key={key} className="flex items-center justify-between gap-3 text-[13px]"><dt className="text-muted-foreground">{what}</dt><dd className="shrink-0"><Key>{key}</Key></dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Sheet>
  )
}
