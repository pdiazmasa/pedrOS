import { useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import Guard from './components/Guard'
import PageHeader from './components/PageHeader'
import { DANGER, ErrorNote, LoadError, Page, PRIMARY, SAVE_ERROR, SECONDARY, Sheet } from './components/ui'
import { formatDay, toISO } from './lib/dates'
import { useData } from './lib/useData'
import Editor from './video/Editor'
import { disk } from './video/disk'
import { canConnect, serve } from './video/remote'
import { adoptProject, createProject, deleteProject, loadProjects } from './video/store'

function Projects() {
  const navigate = useNavigate()
  const { data: projects, setData, reload, failed } = useData('video', loadProjects)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [connecting, setConnecting] = useState(false)

  // Claude, sin ningún proyecto abierto.
  useEffect(() => serve({
    ver_montaje: async () => ({ proyecto_abierto: null, proyectos: (await loadProjects()).map((p) => ({ id: p.id, nombre: p.name, cambiado: p.updated_at })) }),
    async abrir_proyecto({ id }) {
      if (!(await loadProjects()).some((p) => p.id === id)) throw new Error('No existe ese proyecto.')
      navigate(`/video/${id}`)
      return { abierto: true }
    },
  }), [navigate])

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      console.error('Vídeo:', e)
      setError(SAVE_ERROR)
    } finally {
      setBusy(false)
    }
  }
  const create = () => run(async () => navigate(`/video/${await createProject('Proyecto nuevo')}`))
  const erase = () => run(async () => {
    const others = projects.filter((p) => p.id !== deleting.id)
    await deleteProject(deleting, others)
    setData(() => others)
    setDeleting(null)
  })

  return (
    <Page>
      <PageHeader title="Proyectos" back="/mas" />
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>
      <button type="button" disabled={busy} onClick={create} className={`w-full ${PRIMARY}`}>Proyecto nuevo</button>
      {projects?.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-lg bg-surface">
          {projects.map((project) => (
            <li key={project.id} className="flex items-center">
              <Link to={`/video/${project.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 pl-4 sm:pl-6">
                <span className="min-w-0 flex-1 truncate font-semibold">{project.name}</span>
                <span className="text-sm text-muted-foreground">{formatDay(toISO(new Date(project.updated_at)))}</span>
              </Link>
              <button type="button" aria-label={`Borrar ${project.name}`} onClick={() => setDeleting(project)} className="p-4 text-muted-foreground hover:text-red-500"><Trash2 className="h-5 w-5" strokeWidth={1.5} /></button>
            </li>
          ))}
        </ul>
      )}
      {canConnect() && <button type="button" onClick={() => { disk.connectClaude().then(() => setConnecting(true), () => setError('No se ha podido abrir el complemento.')) }} className={`mt-4 w-full ${SECONDARY}`}>Conectar con Claude</button>}
      {connecting && (
        <Sheet title="Conectar con Claude" onClose={() => setConnecting(false)}>
          <p className="mb-3">En la ventana de Claude que se abre, pulsa «Instalar».</p>
          <p className="text-muted-foreground">Si no se abre: en la app de Claude ve a Ajustes → Desktop app → Extensions → Advanced settings → Install Extension, y elige «Editator para Claude» en Descargas.</p>
        </Sheet>
      )}
      {deleting && (
        <Sheet title={`Borrar ${deleting.name}`} onClose={() => setDeleting(null)}>
          <p className="mb-4 text-muted-foreground">Se borra el montaje. Tus vídeos originales no se tocan.</p>
          <button type="button" disabled={busy} onClick={erase} className={`w-full ${DANGER}`}>Borrar</button>
        </Sheet>
      )}
    </Page>
  )
}

/** Un editor nuevo por proyecto. */
function Fresh() {
  const { id } = useParams()
  return <Guard key={id}><Editor /></Guard>
}

export default function Video() {
  const navigate = useNavigate()
  // En el programa: proyectos abiertos con doble clic desde su carpeta.
  useEffect(() => {
    if (!disk) return undefined
    const open = async () => {
      const file = await disk.pending()
      if (!file) return
      try {
        navigate(`/video/${await adoptProject(file)}`)
      } catch (e) {
        console.error('Abrir proyecto:', e)
      }
    }
    open()
    return disk.onOpen(open)
  }, [navigate])

  return (
    <Routes>
      <Route index element={<Projects />} />
      <Route path=":id" element={<Fresh />} />
    </Routes>
  )
}
