import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ANIMATION_GUIDE, annotate, describe, guide, health, isStudy, operate, serve, sheet, startStudy } from './remote'
import { exportState, SOLO } from './agent'
import { canTranscribe } from './speech'
import { changedIds } from './model'
import { loadProjects } from './store'

/** Contesta a Claude mientras hay un proyecto abierto. Devuelve lo último que ha hecho, para enseñarlo. */
export function useRemote({ id, project, name, files, folder, edit, maker, tools }) {
  const navigate = useNavigate()
  const ready = Boolean(project)
  const live = useRef(null)
  const [said, setSaid] = useState('')
  const [visit, setVisit] = useState(null) // por dónde ha pasado Claude: { key, name, text, ids }
  const line = useRef(Promise.resolve())
  const pending = useRef(null) // tarea larga: su estado o lo que ha dado
  const { start, job } = maker
  useEffect(() => { live.current = { ...tools, id, project, name, files, folder, job, edit } })

  useEffect(() => {
    if (!ready) return undefined
    const see = () => ({ ...describe(live.current.project, live.current.name, live.current.files), ...(live.current.job && { creando_subtitulos: true }) })
    async function apply({ resumen, operaciones, agente }) {
      if (operaciones?.length && operaciones.every(isStudy)) return startStudy(operaciones, live.current.files)
      if (operaciones?.some((o) => Object.hasOwn(SOLO, o?.op))) return alone(operaciones, { resumen, agente })
      const before = live.current.project
      const notes = []
      const next = await operate(before, operaciones, live.current.files, (note) => notes.push(note))
      if (live.current.project !== before) throw new Error('El usuario ha cambiado algo mientras tanto. Vuelve a mirar el montaje.')
      // Al momento, sin esperar a que se pinte: puede llegar otra petición enseguida.
      return { ...(notes.length && { resultado: notes.length > 1 ? notes : notes[0] }), ...done(before, live.current.edit(() => next), { resumen, agente }) }
    }
    function done(before, after, { resumen, agente }) {
      live.current = { ...live.current, project: after }
      const text = String(resumen ?? '').slice(0, 120)
      const name = String(agente ?? 'Pedrito').slice(0, 24)
      setSaid(agente ? `${name}: ${text}` : text)
      setVisit({ key: performance.now(), name, text, ids: changedIds(before, after) })
      const { archivos, ...state } = describe(after, live.current.name, []) // eslint-disable-line no-unused-vars
      return state
    }
    /** Lo que va solo y puede tardar: a los 95 segundos se contesta que sigue en marcha, y el resultado sale en ver_montaje. */
    async function alone(operations, about) {
      const [o] = operations
      if (operations.length > 1) throw new Error(`«${operations.find((x) => Object.hasOwn(SOLO, x?.op)).op}» va sola, sin otras operaciones.`)
      const work = SOLO[o.op](o, { live, say: setSaid, done: (before, after) => done(before, after, { ...about, resumen: about.resumen || o.op }) })
      const slow = Symbol('lento')
      const first = await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 95000, slow))])
      if (first !== slow) return first
      pending.current = { op: o.op, en_marcha: true }
      work.then((resultado) => { pending.current = { op: o.op, resultado } }, (e) => { console.warn('Tarea:', e); pending.current = { op: o.op, error: e.message }; setSaid('No ha salido bien') })
      return { en_marcha: true, nota: 'Sigue trabajando. Mira «tarea» en ver_montaje dentro de un minuto.' }
    }
    return serve({
      ver_montaje: async () => ({ ...(await annotate(see())), ...(pending.current && { tarea: pending.current }), ...(exportState() && { exportando: exportState() }), equipo: await health(live.current.project), guia: guide(), guia_animacion: ANIMATION_GUIDE }),
      async abrir_proyecto({ id: wanted }) {
        const projects = await loadProjects()
        if (!projects.some((p) => p.id === wanted)) throw new Error(`No existe. Proyectos: ${JSON.stringify(projects.map((p) => ({ id: p.id, nombre: p.name })))}`)
        if (wanted !== id) navigate(`/video/${wanted}`)
        return { abierto: true }
      },
      async ver_fotogramas({ tiempos, archivo }) {
        const { project: now, files: all } = live.current
        const one = (key) => {
          const file = all.find((f) => f.id === key) ?? (now.media[key] && { id: key, kind: now.media[key].kind })
          if (!file) throw new Error(`No existe el archivo «${key}».`)
          return file
        }
        const page = /^todos(?::(\d+))?$/.exec(archivo ?? '')
        const seen = all.filter((f) => f.kind === 'video' || f.kind === 'image')
        const files = page ? seen.slice(((Number(page[1]) || 1) - 1) * 8).slice(0, 8) : (archivo ?? '').split(',').map((k) => k.trim()).filter(Boolean).slice(0, 8).map(one)
        if (page && !files.length) throw new Error('No hay más archivos.')
        return { ...(await sheet(now, tiempos, files)), ...(files.length > 1 && { archivos: files.map((f) => ({ id: f.id, nombre: f.file?.name ?? now.media[f.id].name })), paginas: Math.ceil(seen.length / 8) }) }
      },
      // De una en una: si hay varios agentes, cada uno edita sobre lo que ha dejado el anterior.
      editar: (request) => { const next = line.current.then(() => apply(request)); line.current = next.catch(() => {}); return next },
      async crear_subtitulos({ idioma = 'es' }) {
        if (!canTranscribe()) throw new Error('Esta versión de Editeitor no puede.')
        if (!live.current.project.clips.length) throw new Error('El montaje está vacío.')
        const work = start(live.current.project, idioma === 'en' ? 'en' : 'es').then(() => true)
        const done = await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 60000, false))])
        if (!done) { work.catch(() => {}); return { en_marcha: true, nota: 'Sigue trabajando. Mira ver_montaje dentro de un rato.' } }
        setSaid('Subtítulos creados')
        return { hecho: true }
      },
    })
  }, [id, navigate, ready, start])
  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(setSaid, 8000, '')
    return () => clearTimeout(timer)
  }, [said])
  return { said, visit }
}
