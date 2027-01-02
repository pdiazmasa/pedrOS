import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { stockSheet } from './stock'
import { ANIMATION_GUIDE, anchored, annotate, describe, difference, encode, guide, glance, health, isStudy, operate, serve, sheet, startStudy } from './remote'
import { SOLO } from './agent'
import { chatNow, setChat } from './chats'
import { disk } from './disk'
import { finishStudy } from './catalog'
import { lastChoice } from './pick'
import { notePast, otherLooks, otherVideos } from './past'
import { touch } from './learn'
import { jobsFor, jobsOf, markSeen, startJob } from './jobs'
import { canTranscribe, stopTranscribing } from './speech'
import { changedIds } from './model'
import { loadProjects } from './store'
import { styleOfProject } from './styles'

/** Contesta a Claude mientras hay un proyecto abierto. Devuelve lo último que ha hecho, para enseñarlo. */
export function useRemote({ id, project, name, files, folder, edit, maker, tools }) {
  const navigate = useNavigate()
  const ready = Boolean(project)
  const live = useRef(null)
  const [said, setSaid] = useState('')
  const [visit, setVisit] = useState(null) // por dónde ha pasado Claude: { key, name, text, ids }
  const line = useRef(Promise.resolve())
  const byHand = useRef(null) // lo mismo que pide Pedrito, pedido desde un botón
  const gone = useRef(false) // ya no se ve este proyecto
  useEffect(() => { gone.current = false; return () => { gone.current = true } }, [])
  const { start, job } = maker
  // Todo lo que cambia una petición se deshace de una vez, aunque lleve varias operaciones sueltas.
  const turn = useRef({ n: 0, key: null })
  const step = useCallback((change, key) => edit(change, key ?? turn.current.key), [edit])
  useEffect(() => { live.current = { ...tools, id, project, name, files, folder, job, edit: step } })

  useEffect(() => {
    if (!ready) return undefined
    const see = () => ({ ...describe(live.current.project, live.current.name, live.current.files), ...(live.current.job && { creando_subtitulos: true }) })
    /** Las que van solas se hacen de una en una, en su sitio entre las demás. */
    async function apply(request) {
      turn.current = { n: turn.current.n + 1, key: `pedrito-${turn.current.n + 1}` }
      const kindOf = (o) => (isStudy(o) ? 'study' : Object.hasOwn(SOLO, o?.op) ? 'solo' : 'plain')
      const steps = []
      for (const o of request.operaciones ?? []) {
        const kind = kindOf(o)
        if (kind !== 'solo' && steps.at(-1)?.kind === kind) steps.at(-1).operaciones.push(o)
        else steps.push({ kind, operaciones: [o] })
      }
      if (steps.length < 2) return one(request)
      const before = live.current.project
      const began = performance.now()
      const results = []
      let count = 0
      const finish = (rest) => {
        const all = difference(before, live.current.project, live.current.name)
        // Lo que ha cambiado se cuenta una vez, entero, al final.
        const own = results.map(([op, r]) => [op, Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => !Object.hasOwn(all, k)))]).filter(([, r]) => Object.keys(r).length)
        return { ...(own.length && { resultados: own.map(([op, r]) => ({ op, ...r })) }), ...rest, ...all }
      }
      for (const { kind, operaciones } of steps) {
        if (performance.now() - began > 60000) return finish({ pendientes: `Han tardado mucho. Vuelve a pedir desde la operación ${count + 1}.` })
        const result = await one({ ...request, operaciones }).catch((e) => { throw count ? new Error(`${e.message} Las ${count} primeras operaciones de esta petición sí están hechas: no las repitas.`) : e })
        count += operaciones.length
        results.push([kind === 'solo' ? operaciones[0].op : kind === 'study' ? 'analizar' : 'cambios', result])
        if (result?.en_marcha && count < request.operaciones.length) return finish({ pendientes: `Vuelve a pedir desde la operación ${count + 1} cuando acabe.` })
      }
      return finish()
    }
    async function one({ resumen, operaciones, agente, mine }) {
      if (operaciones?.length && operaciones.every(isStudy)) return learn(operaciones)
      if (operaciones?.some((o) => Object.hasOwn(SOLO, o?.op))) return alone(operaciones, { resumen, agente, mine })
      const before = live.current.project
      const notes = []
      const next = await operate(before, operaciones, live.current.files, (note) => notes.push(note))
      if (live.current.project !== before) throw new Error('El usuario ha cambiado algo mientras tanto. Vuelve a mirar el montaje.')
      // Al momento, sin esperar a que se pinte: puede llegar otra petición enseguida.
      return { ...(notes.length && { resultado: notes.length > 1 ? notes : notes[0] }), ...done(before, live.current.edit(() => next), { resumen, agente, mine }) }
    }
    function done(before, after, { resumen, agente, mine }) {
      if (mine) { live.current = { ...live.current, project: after }; return difference(before, after, live.current.name) }
      if (chatNow(id).busy || jobsOf(id).some((j) => j.chat && !j.done)) touch(id)
      live.current = { ...live.current, project: after }
      notePast(id, live.current.name, after)
      const text = String(resumen ?? '').slice(0, 120)
      const name = String(agente ?? 'Pedrito').slice(0, 24)
      setSaid(agente ? `${name}: ${text}` : text)
      setVisit({ key: performance.now(), name, text, ids: changedIds(before, after) })
      return difference(before, after, live.current.name)
    }
    /**
     * Lo que va solo y puede tardar: se ve su barra, y a los 95 segundos se contesta que sigue en marcha.
     * Al acabar, Pedrito recibe el resultado y continúa (useChat.js).
     */
    async function long(op, work, mine) {
      const chat = !mine && chatNow(id).busy
      if (mine) { const job = startJob(id, { op, chat }, work); return job.run.finally(() => job.seen()) }
      const job = startJob(id, { op, chat }, work)
      const slow = Symbol('lento')
      let timer
      const first = await Promise.race([job.run, new Promise((resolve) => { timer = setTimeout(resolve, 95000, slow) })]).catch((e) => { job.seen(); throw e }).finally(() => clearTimeout(timer))
      if (first !== slow) { job.seen(); return first }
      return { en_marcha: true, nota: chat ? 'Sigue solo. Cuando acabe recibirás el resultado y continuarás: no esperes mirando ni se lo pidas al usuario.' : 'Sigue trabajando. Mira «tareas» en ver_montaje dentro de un rato.' }
    }
    /** El editor, para un trabajo: falla si se ha cancelado o si ya se ha abierto otro proyecto. */
    const guarded = (signal) => ({ get current() { signal.throwIfAborted(); if (gone.current) throw new Error('Se ha abierto otro proyecto antes de que terminara. Hay que volver a pedirlo.'); return live.current } })
    async function alone(operations, about) {
      const o = anchored(live.current.project, operations[0])
      return long(o.op, (say, signal) => SOLO[o.op](o, { live: guarded(signal), say, signal, done: (before, after) => done(before, after, { ...about, resumen: about.resumen || o.op }) }), about.mine)
    }
    /** Mirar y escuchar los archivos: van en una cola común (catalog.js). */
    async function learn(operations) {
      const { en_cola, nota } = await startStudy(operations, live.current.files)
      if (!en_cola) return { en_cola, nota }
      return long(operations.some((o) => o.op === 'transcribir') ? 'transcribir' : 'analizar', (say, signal) => finishStudy(say, signal))
    }
    byHand.current = (operaciones) => { const next = line.current.then(() => apply({ operaciones, mine: true })); line.current = next.catch(() => {}); return next }
    return serve({
      async ver_montaje({ guia, archivos } = {}) {
        const { busy, session, guided } = chatNow(id)
        const tareas = jobsFor(id)
        // En el chat, la guía, el equipo y los archivos van una vez por conversación: lo que no ha cambiado ya lo tiene delante.
        const known = guia === false || (guia !== true && busy && session && guided === session && disk.version >= 10)
        const { archivos: all, tomas_parecidas: alike, ...state } = archivos === false ? see() : await annotate(see())
        const print = archivos === false ? null : JSON.stringify(all)
        const again = print && known && archivos !== true && busy && chatNow(id).filed === print
        if (busy) setChat(id, { ...(!known && { guided: session }), ...(print && { filed: print }) })
        if (busy) markSeen(id)
        return { ...state, estilo: styleOfProject(live.current.project, live.current.folder) ?? 'sin elegir', ...(print && { archivos: again ? 'Los mismos que ya te di en esta conversación. Si no los ves, pide archivos:true.' : all, ...(alike && !again && { tomas_parecidas: alike }) }), dibujos: { estilo: live.current.project.drawing?.look ?? 'sin elegir', en_otros_videos: otherLooks(id) }, otros_videos: otherVideos(id), ...(tareas.length && { tareas }), ...(known ? { guia: 'Ya la tienes en esta conversación. Si no la ves, pide guia:true.' } : { equipo: await health(live.current.project), guia: guide() }) }
      },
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
        const bank = /^stock(?::(\d+))?$/.exec(archivo ?? '')
        if (bank) { const { canvas, ...rest } = await stockSheet(Number(bank[1]) || 1); return { image: await encode(canvas), ...rest } }
        // De un vistazo: lo elegido, lo que se ha quedado fuera o cada plano del montaje.
        const quick = /^(elegidas|fuera|planos)(?::(\d+))?$/.exec(archivo ?? '')
        if (quick) {
          const [, what, number] = quick
          if (what === 'planos') return glance(now, null, Number(number) || 1)
          const choice = lastChoice()
          if (!choice) throw new Error('Antes hay que elegir: {op:"elegir_tomas"}.')
          const shown = (what === 'elegidas' ? choice.chosen : choice.left.map((l) => l.file)).filter((f) => all.some((x) => x.id === f.id))
          return { ...(await glance(now, shown, Number(number) || 1)), ids: shown.map((f) => f.id) }
        }
        // Cómo se mueve algo: 16 instantes seguidos del montaje.
        const part = /^tramo:([\d.]+)-([\d.]+)$/.exec(archivo ?? '')
        if (part) {
          const [a, b] = [Number(part[1]), Number(part[2])]
          if (!(b > a)) throw new Error('«tramo:desde-hasta» son dos segundos del montaje, como "tramo:12-13.5"')
          return sheet(now, Array.from({ length: 16 }, (_, i) => a + ((b - a) * i) / 15))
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
        const project = live.current.project
        const made = await long('subtitulos', async (say, signal) => {
          signal.addEventListener('abort', stopTranscribing)
          const timer = setInterval(() => { const now = live.current.job; if (now) say(`${now.stage === 'model' ? 'Descargando, solo esta vez' : 'Escuchando'} · ${Math.round((now.progress ?? 0) * 100)} %`) }, 500)
          try { await start(project, idioma === 'en' ? 'en' : 'es') } finally { clearInterval(timer) }
          return { hecho: true }
        })
        if (made.en_marcha) return made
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
  return { said, visit, byHand }
}
