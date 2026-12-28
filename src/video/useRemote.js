import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { describe, guide, operate, serve, sheet } from './remote'
import { canTranscribe } from './speech'
import { loadProjects } from './store'

/** Contesta a Claude mientras hay un proyecto abierto. Devuelve lo último que ha hecho, para enseñarlo. */
export function useRemote({ id, project, name, files, edit, maker }) {
  const navigate = useNavigate()
  const ready = Boolean(project)
  const live = useRef(null)
  const [said, setSaid] = useState('')
  const { start, job } = maker
  useEffect(() => { live.current = { project, name, files, job } })

  useEffect(() => {
    if (!ready) return undefined
    const see = () => ({ ...describe(live.current.project, live.current.name, live.current.files), ...(live.current.job && { creando_subtitulos: true }) })
    return serve({
      ver_montaje: () => ({ ...see(), guia: guide() }),
      async abrir_proyecto({ id: wanted }) {
        const projects = await loadProjects()
        if (!projects.some((p) => p.id === wanted)) throw new Error(`No existe. Proyectos: ${JSON.stringify(projects.map((p) => ({ id: p.id, nombre: p.name })))}`)
        if (wanted !== id) navigate(`/video/${wanted}`)
        return { abierto: true }
      },
      ver_fotogramas({ tiempos, archivo }) {
        const { project: now, files: all } = live.current
        const file = archivo && (all.find((f) => f.id === archivo) ?? (now.media[archivo] && { id: archivo, kind: now.media[archivo].kind }))
        if (archivo && !file) throw new Error('No existe ese archivo.')
        return sheet(now, tiempos, file)
      },
      async editar({ resumen, operaciones }) {
        const before = live.current.project
        const next = await operate(before, operaciones, live.current.files)
        if (live.current.project !== before) throw new Error('El usuario ha cambiado algo mientras tanto. Vuelve a mirar el montaje.')
        edit(() => next)
        setSaid(String(resumen ?? '').slice(0, 120))
        const { archivos, ...state } = describe(next, live.current.name, []) // eslint-disable-line no-unused-vars
        return state
      },
      async crear_subtitulos({ idioma = 'es' }) {
        if (!canTranscribe()) throw new Error('Esta versión de Editator no puede.')
        if (!live.current.project.clips.length) throw new Error('El montaje está vacío.')
        const work = start(live.current.project, idioma === 'en' ? 'en' : 'es').then(() => true)
        const done = await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 60000, false))])
        if (!done) { work.catch(() => {}); return { en_marcha: true, nota: 'Sigue trabajando. Mira ver_montaje dentro de un rato.' } }
        setSaid('Subtítulos creados')
        return { hecho: true }
      },
    })
  }, [edit, id, navigate, ready, start])
  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(setSaid, 8000, '')
    return () => clearTimeout(timer)
  }, [said])
  return said
}
