import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Copy, Ellipsis, Film, FolderOpen, Plus, Search, Trash2, Plug } from 'lucide-react'
import { ErrorNote, LoadError, SAVE_ERROR, Sheet } from '../components/ui'
import { formatDay, toISO } from '../lib/dates'
import { useData } from '../lib/useData'
import { disk } from './disk'
import { DANGER, FIELD, Icon, Menu, PRIMARY } from './kit'
import { coverOf } from './library'
import { durationOf, tidy } from './model'
import { canConnect, serve } from './remote'
import { adoptProject, copyProject, createProject, deleteProject, loadProjects } from './store'

const clock = (s) => [s / 3600, (s / 60) % 60, s % 60].map(Math.floor).filter((v, i) => i || v).map((v) => String(v).padStart(2, '0')).join(':')

function Project({ project, disabled, onOpen, onCopy, onDelete }) {
  const [cover, setCover] = useState(null)
  useEffect(() => { let alive = true; coverOf(project.id).then((url) => alive && setCover(url)); return () => { alive = false } }, [project.id, project.updated_at])
  return (
    <li className="group relative">
      <button type="button" disabled={disabled} onClick={onOpen} className="block w-full text-left">
        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-surface">
          {cover ? <img src={cover} alt="" className="h-full w-full animate-appear object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]" /> : <Film className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.25} />}
        </span>
        <span className="mt-2.5 block truncate text-sm font-semibold">{project.name}</span>
        <span className="block truncate pt-0.5 text-xs tabular-nums text-muted-foreground">{formatDay(toISO(new Date(project.updated_at)))} · {clock(durationOf(tidy(project.data)))}</span>
      </button>
      <span className="absolute right-1.5 top-1.5 flex gap-1 rounded-md bg-black/70 focus-within:opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
        <Icon icon={Copy} label={`Duplicar ${project.name}`} title="Duplicar" onClick={onCopy} />
        <Icon icon={Trash2} label={`Borrar ${project.name}`} title="Borrar" onClick={onDelete} />
      </span>
    </li>
  )
}

export default function Projects() {
  const navigate = useNavigate()
  const { data: projects, setData, reload, failed } = useData('video', loadProjects)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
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
  const picker = useRef(null)
  /** Abre un archivo .editator guardado aparte. */
  async function openFile(file) {
    setError('')
    try {
      const found = file ? { folder: null, project: JSON.parse(await file.text()) } : await disk.pickProject()
      if (!found) return
      if (!found.project?.id || !found.project.data) throw new Error('Ese archivo no es un proyecto de Editeitor.')
      navigate(`/video/${await adoptProject({ folder: found.folder, project: { ...found.project, data: tidy(found.project.data) } })}`)
    } catch (e) {
      console.error('Abrir proyecto:', e)
      setError(e instanceof SyntaxError ? 'Ese archivo no es un proyecto de Editeitor.' : e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    }
  }
  const copy = (project) => run(async () => { await copyProject(project); await reload() })
  const erase = () => run(async () => {
    const others = projects.filter((p) => p.id !== deleting.id)
    await deleteProject(deleting, others)
    setData(() => others)
    setDeleting(null)
  })
  const shown = (projects ?? []).filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <main className="studio min-h-screen bg-background px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] font-sans text-foreground lg:px-10">
      <div className="mx-auto max-w-[1680px]">
        <header className="flex min-h-14 items-center gap-2">
          {!window.editator && <Icon icon={ChevronLeft} label="Volver" onClick={() => navigate('/mas')} />}
          <span className="flex-1 text-sm font-semibold">Editeitor</span>
          {projects?.length > 0 && <span className="relative w-52"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><input type="search" aria-label="Buscar proyectos" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} !rounded-full pl-8`} /></span>}
          <input ref={picker} type="file" accept=".editator" aria-label="Archivo de proyecto" onChange={(e) => { const [file] = e.target.files; e.target.value = ''; if (file) openFile(file) }} className="hidden" />
          <Menu label="Más" icon={Ellipsis} items={[
            { label: 'Abrir proyecto…', icon: FolderOpen, onClick: () => ((disk?.version ?? 0) >= 5 ? openFile() : picker.current.click()) },
            ...(canConnect() ? [{ label: 'Conectar la app de Claude', icon: Plug, onClick: () => { disk.connectClaude().then(() => setConnecting(true), () => setError('No se ha podido abrir el complemento.')) } }] : []),
          ]} />
        </header>
        <LoadError failed={failed} onRetry={reload} />
        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-end justify-between gap-4 pb-6 pt-8 lg:pt-12">
          <h1 className="text-3xl font-semibold">Proyectos</h1>
          <button type="button" aria-label="Proyecto nuevo" disabled={busy} onClick={create} className={`flex items-center gap-1.5 !h-10 !px-5 !text-sm ${PRIMARY}`}><Plus className="h-4 w-4" strokeWidth={2.5} />Nuevo</button>
        </div>
        {projects?.length > 0 && (
          <>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-5 gap-y-8">
              {shown.map((project) => <Project key={project.id} project={project} disabled={busy} onOpen={() => navigate(`/video/${project.id}`)} onCopy={() => copy(project)} onDelete={() => setDeleting(project)} />)}
            </ul>
          </>
        )}
      </div>
      {connecting && (
        <Sheet title="Conectar la app de Claude" onClose={() => setConnecting(false)}>
          <p>En la ventana de Claude que se abre, pulsa «Instalar».</p>
          <p className="mt-3 text-sm text-muted-foreground">Si no se abre: Ajustes → Desktop app → Extensions → Advanced settings → Install Extension, y elige «Editeitor para Claude» en Descargas.</p>
        </Sheet>
      )}
      {deleting && (
        <Sheet title={`Borrar ${deleting.name}`} onClose={() => setDeleting(null)}>
          <p className="mb-4 text-muted-foreground">Tus vídeos no se borran.</p>
          <button type="button" disabled={busy} onClick={erase} className={`w-full ${DANGER}`}>Borrar</button>
        </Sheet>
      )}
    </main>
  )
}
