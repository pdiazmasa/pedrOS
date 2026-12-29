import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ANIMATION_GUIDE, animationOf, annotate, describe, guide, health, isAnimation, isStudy, operate, placeAnimation, serve, sheet, startStudy } from './remote'
import { renderAnimation, saveAnimation } from './animation'
import { importFiles } from './library'
import { canTranscribe } from './speech'
import { changedIds } from './model'
import { loadProjects } from './store'

/** Contesta a Claude mientras hay un proyecto abierto. Devuelve lo último que ha hecho, para enseñarlo. */
export function useRemote({ id, project, name, files, folder, edit, maker }) {
  const navigate = useNavigate()
  const ready = Boolean(project)
  const live = useRef(null)
  const [said, setSaid] = useState('')
  const [visit, setVisit] = useState(null) // por dónde ha pasado Claude: { key, name, text, ids }
  const line = useRef(Promise.resolve())
  const { start, job } = maker
  useEffect(() => { live.current = { project, name, files, folder, job, edit } })

  useEffect(() => {
    if (!ready) return undefined
    const see = () => ({ ...describe(live.current.project, live.current.name, live.current.files), ...(live.current.job && { creando_subtitulos: true }) })
    async function apply({ resumen, operaciones, agente }) {
      if (operaciones?.length && operaciones.every(isStudy)) return startStudy(operaciones, live.current.files)
      if (operaciones?.some(isAnimation)) return animate(operaciones, { resumen, agente })
      const before = live.current.project
      const next = await operate(before, operaciones, live.current.files)
      if (live.current.project !== before) throw new Error('El usuario ha cambiado algo mientras tanto. Vuelve a mirar el montaje.')
      // Al momento, sin esperar a que se pinte: puede llegar otra petición enseguida.
      return done(before, live.current.edit(() => next), { resumen, agente })
    }
    function done(before, after, { resumen, agente }) {
      live.current = { ...live.current, project: after }
      const text = String(resumen ?? '').slice(0, 120)
      const name = String(agente ?? 'Claude').slice(0, 24)
      setSaid(agente ? `${name}: ${text}` : text)
      setVisit({ key: performance.now(), name, text, ids: changedIds(before, after) })
      const { archivos, ...state } = describe(after, live.current.name, []) // eslint-disable-line no-unused-vars
      return state
    }
    /** Dibuja una animación escrita por Claude y la mete en el montaje. */
    async function animate(operations, about) {
      const [o] = operations
      if (operations.length > 1) throw new Error('Las operaciones de animación van solas, de una en una.')
      const { media } = live.current.project
      if (o.op === 'leer_animacion') {
        if (!media[o.archivo]?.code) throw new Error('Ese archivo no es una animación.')
        return { codigo: media[o.archivo].code }
      }
      const wanted = animationOf(live.current.project, o)
      const title = String(o.nombre || 'Animación')
      const work = (async () => {
        const made = await renderAnimation({ ...wanted, onProgress: (p) => setSaid(`Dibujando «${title}»: ${Math.round(p * 100)} %`) })
        const [item] = await importFiles([{ file: await saveAnimation(made, live.current.folder, title) }])
        const before = live.current.project
        const next = await placeAnimation(before, { ...item, code: wanted.code }, o)
        return { archivo: item.id, ...done(before, live.current.edit(() => next), { ...about, resumen: about.resumen || title }) }
      })()
      const slow = new Promise((resolve) => setTimeout(resolve, 95000, { en_marcha: true, nota: 'Sigue dibujándose. Mira ver_montaje dentro de un minuto; saldrá en «archivos» con «animacion».' }))
      work.catch((e) => { console.warn('Animación:', e); setSaid('La animación ha fallado') })
      return Promise.race([work, slow])
    }
    return serve({
      ver_montaje: async () => ({ ...(await annotate(see())), equipo: await health(live.current.project), guia: guide(), guia_animacion: ANIMATION_GUIDE }),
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
