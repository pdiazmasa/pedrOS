import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Copy, Film, FolderOpen, Plus, Search, Trash2, Plug } from 'lucide-react'
import { ErrorNote, LoadError, SAVE_ERROR, Sheet } from '../components/ui'
import { formatDay, toISO } from '../lib/dates'
import { useData } from '../lib/useData'
import { disk } from './disk'
import { DANGER, FIELD, Icon, SECONDARY } from './kit'
import { coverOf } from './library'
import { durationOf, tidy } from './model'
import { canConnect, serve } from './remote'
import { adoptProject, copyProject, createProject, deleteProject, loadProjects } from './store'

const clock = (s) => [s / 3600, (s / 60) % 60, s % 60].map(Math.floor).filter((v, i) => i || v).map((v) => String(v).padStart(2, '0')).join(':')
const weight = (bytes) => { const steps = ['B', 'KB', 'MB', 'GB', 'TB']; const n = bytes ? Math.min(4, Math.floor(Math.log10(bytes) / 3)) : 0; return `${String(Math.round((bytes / 1000 ** n) * 10) / 10).replace('.', ',')} ${steps[n]}` }

function Project({ project, disabled, onOpen, onCopy, onDelete }) {
  const [cover, setCover] = useState(null)
  useEffect(() => { let alive = true; coverOf(project.id).then((url) => alive && setCover(url)); return () => { alive = false } }, [project.id, project.updated_at])
  const size = Object.values(project.data.media ?? {}).reduce((sum, m) => sum + (m.size ?? 0), 0)
  return (
    <li className="group relative">
      <button type="button" disabled={disabled} onClick={onOpen} className="block w-full text-left">
        <span className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-surface ring-link transition-shadow group-hover:ring-2">
          {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <Film className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.25} />}
        </span>
        <span className="mt-2 block truncate text-sm font-semibold">{project.name}</span>
        <span className="block truncate text-xs tabular-nums text-muted-foreground">{weight(size)} | {clock(durationOf(tidy(project.data)))}</span>
        <span className="block truncate text-xs text-muted-foreground">{formatDay(toISO(new Date(project.updated_at)))}</span>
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
        <header className="mb-4 flex min-h-10 items-center gap-2">
          {!window.editator && <Icon icon={ChevronLeft} label="Volver" onClick={() => navigate('/mas')} />}
          <span className="flex-1 text-sm font-semibold">Editeitor</span>
          <button type="button" onClick={() => ((disk?.version ?? 0) >= 5 ? openFile() : picker.current.click())} className={`flex items-center gap-1.5 ${SECONDARY}`}><FolderOpen className="h-3.5 w-3.5" />Abrir proyecto</button>
          <input ref={picker} type="file" accept=".editator" aria-label="Archivo de proyecto" onChange={(e) => { const [file] = e.target.files; e.target.value = ''; if (file) openFile(file) }} className="hidden" />
          {canConnect() && <button type="button" onClick={() => { disk.connectClaude().then(() => setConnecting(true), () => setError('No se ha podido abrir el complemento.')) }} className={`flex items-center gap-1.5 ${SECONDARY}`}><Plug className="h-3.5 w-3.5" />Conectar la app de Claude</button>}
        </header>
        <LoadError failed={failed} onRetry={reload} />
        <ErrorNote>{error}</ErrorNote>
        <button type="button" aria-label="Proyecto nuevo" disabled={busy} onClick={create} className="flex h-32 w-full items-center justify-center gap-3 rounded-md bg-gradient-to-br from-[#5eb0ff] via-[#0071e3] to-[#0a3f8f] text-xl font-semibold text-[#fff] transition-[filter] hover:brightness-110 disabled:opacity-60 lg:h-36">
          <span className="rounded bg-black/70 p-1"><Plus className="h-5 w-5" /></span>Crear proyecto
        </button>
        {projects?.length > 0 && (
          <>
            <div className="mb-3 mt-8 flex items-center gap-4">
              <h1 className="flex-1 text-base font-semibold">Proyectos</h1>
              <span className="relative w-48"><Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><input type="search" aria-label="Buscar proyectos" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-7`} /></span>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-4 gap-y-6">
              {shown.map((project) => <Project key={project.id} project={project} disabled={busy} onOpen={() => navigate(`/video/${project.id}`)} onCopy={() => copy(project)} onDelete={() => setDeleting(project)} />)}
            </ul>
          </>
        )}
      </div>
      {connecting && (
        <Sheet title="Conectar la app de Claude" onClose={() => setConnecting(false)}>
          <p className="mb-3">Esto es para que la app de Claude pueda editar aquí. El chat de Editeitor no lo necesita: está dentro de cada proyecto, en el botón «Pedrito» de arriba a la derecha.</p>
          <p className="mb-3">En la ventana de Claude que se abre, pulsa «Instalar».</p>
          <p className="text-muted-foreground">Si no se abre: en la app de Claude ve a Ajustes → Desktop app → Extensions → Advanced settings → Install Extension, y elige «Editeitor para Claude» en Descargas.</p>
        </Sheet>
      )}
      {deleting && (
        <Sheet title={`Borrar ${deleting.name}`} onClose={() => setDeleting(null)}>
          <p className="mb-4 text-muted-foreground">Se borra el montaje. Tus vídeos originales no se tocan.</p>
          <button type="button" disabled={busy} onClick={erase} className={`w-full ${DANGER}`}>Borrar</button>
        </Sheet>
      )}
    </main>
  )
}
