/** Proyectos guardados en Supabase, con deshacer y aviso de cambios hechos desde fuera (otro dispositivo o la IA). */
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { unwrap } from '../lib/db'
import { emptyProject, settle, tidy } from './model'
import { disk } from './disk'
import { allDrafts, coverOf, draftOf, dropDraft, folderOf, forget, keepCover, keepDraft, setFolder } from './library'

export async function loadProjects() {
  try {
    return await unwrap(supabase.from('video_projects').select('id, name, updated_at, data').is('data->test', null).order('updated_at', { ascending: false }))
  } catch (e) {
    // Sin conexión: los que ya se han abierto en este ordenador.
    const drafts = navigator.onLine ? [] : await allDrafts().catch(() => [])
    if (!drafts.length) throw e
    return drafts.map(({ id, name, updated_at, project }) => ({ id, name, updated_at, data: project })).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  }
}
export const createProject = async (name, data = emptyProject()) => (await unwrap(supabase.from('video_projects').insert({ name, data }).select('id').single())).id
/** Abre en este ordenador un archivo de proyecto. Si no está en tu cuenta, lo añade. */
export async function adoptProject({ folder, project }) {
  const rows = await unwrap(supabase.from('video_projects').select('id').eq('id', project.id))
  if (!rows.length) await unwrap(supabase.from('video_projects').insert({ id: project.id, name: project.name, data: project.data }))
  if (folder) await setFolder(project.id, folder)
  return project.id
}
export async function copyProject({ id, name, data }) {
  const copy = await unwrap(supabase.from('video_projects').insert({ name: `${name} (copia)`.slice(0, 80), data }).select('id').single())
  const [folder, cover] = await Promise.all([folderOf(id), coverOf(id)])
  await Promise.all([folder && setFolder(copy.id, folder), cover && keepCover(copy.id, cover)])
}
export const renameProject = (id, name) => unwrap(supabase.from('video_projects').update({ name }).eq('id', id))
/** Borra el proyecto y las copias que ya no use ningún otro. Los originales no se tocan. */
export async function deleteProject(project, others) {
  await unwrap(supabase.from('video_projects').delete().eq('id', project.id))
  await dropDraft(project.id).catch(() => {})
  const used = new Set(others.flatMap((p) => Object.keys(p.data.media ?? {})))
  await forget(Object.keys(project.data.media ?? {}).filter((id) => !used.has(id)))
}

const DELAY = 800
const STEPS = 100

/** Lo mismo por dentro, sin mirar el orden de las claves (la base de datos las reordena) ni las que no tienen valor. */
function alike(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return (a ?? null) === (b ?? null)
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => alike(a[k], b[k]))
}

export function useProject(id) {
  const [state, setState] = useState({ project: null, name: '', past: [], future: [], failed: false })
  const [unsaved, setUnsaved] = useState(false) // no se ha podido guardar
  const [pending, setPending] = useState(false) // cambios de camino a la nube
  const current = useRef(null)
  const saved = useRef(null) // { rev, project }
  const timer = useRef(null)
  const saving = useRef(false)
  const group = useRef(null)

  const title = useRef('')
  const draft = useRef(null) // guardado local pendiente

  const apply = useCallback((next) => { current.current = next.project; title.current = next.name; setState(next) }, [])

/** Guarda en este ordenador lo que hay ahora. `dirty`: aún no está en la nube. */
  const keep = useCallback(() => {
    clearTimeout(draft.current)
    draft.current = null
    if (!saved.current || !current.current) return
    keepDraft({ id, name: title.current, updated_at: new Date().toISOString(), rev: saved.current.rev, project: current.current, dirty: current.current !== saved.current.project }).catch((e) => console.warn('Copia local:', e))
  }, [id])

  const sent = useRef([]) // lo que se mandó a guardar y no se sabe si llegó
  /** Pone la versión de fuera; la que había se recupera con Deshacer. */
  const accept = useCallback((row) => {
    // Lo que mandamos sí llegó, pero se perdió la respuesta: no hay nada nuevo que poner, y lo de ahora sigue sin subir.
    const arrived = sent.current.find((project) => alike(row.data, project))
    sent.current = []
    if (arrived) { saved.current = { rev: row.rev, project: arrived }; return }
    const data = tidy(row.data)
    saved.current = { rev: row.rev, project: data }
    group.current = null
    setState((s) => {
      current.current = data
      return { ...s, name: row.name, project: data, past: s.project ? [...s.past, s.project].slice(-STEPS) : [], future: [] }
    })
  }, [])

  const save = useCallback(async () => {
    clearTimeout(timer.current)
    const project = current.current
    if (saving.current) return
    if (!saved.current || project === saved.current.project) { setPending(false); return }
    saving.current = true
    try {
      const rows = await unwrap(supabase.from('video_projects').update({ data: project }).eq('id', id).eq('rev', saved.current.rev).select('rev').abortSignal(AbortSignal.timeout(20000)))
      if (rows.length) { saved.current = { rev: rows[0].rev, project }; sent.current = [] }
      else accept(await unwrap(supabase.from('video_projects').select('name, data, rev').eq('id', id).single()))
      setUnsaved(false)
      setPending(current.current !== saved.current.project)
      keep()
    } catch (e) {
      console.error('Guardar proyecto:', e)
      sent.current = [...sent.current, project].slice(-5)
      setUnsaved(true)
      timer.current = setTimeout(save, 5000)
    } finally {
      saving.current = false
    }
    if (current.current !== saved.current?.project && !sent.current.length) timer.current = setTimeout(save, DELAY)
  }, [accept, id, keep])

  const load = useCallback(async () => {
    try {
      const row = await unwrap(supabase.from('video_projects').select('name, data, rev').eq('id', id).single())
      const data = tidy(row.data)
      const local = await draftOf(id)
      const mine = local && tidy(local.project)
      // Lo de este ordenador es más nuevo si se cerró de golpe antes de subirlo, o si la respuesta es una guardada de antes.
      if (mine && (local.rev > row.rev || (local.dirty && local.rev === row.rev))) {
        saved.current = { rev: local.rev, project: local.dirty ? data : mine }
        apply({ project: mine, name: row.name, past: local.dirty ? [data] : [], future: [], failed: false })
        if (local.dirty) timer.current = setTimeout(save, DELAY)
      } else {
        // Si se ha cambiado en otro sitio después, manda lo último; lo que no se subió se recupera con Deshacer.
        saved.current = { rev: row.rev, project: data }
        apply({ project: data, name: row.name, past: local?.dirty ? [mine] : [], future: [], failed: false })
        if (!local?.dirty) keep()
      }
    } catch (e) {
      console.error('Proyecto:', e)
      // Sin conexión se sigue con lo que hay en este ordenador o en la carpeta del proyecto.
      const local = await draftOf(id)
      const folder = disk && !local && (await folderOf(id))
      const file = local ? { ...local, data: local.project } : folder && (await disk.findProject(folder, id).catch(() => null))
      if (file) {
        const data = tidy(file.data)
        // Con cambios sin subir, se vuelve a intentar en cuanto haya red.
        saved.current = { rev: file.rev, project: local?.dirty ? null : data }
        apply({ project: data, name: file.name, past: [], future: [], failed: false })
        if (local?.dirty) timer.current = setTimeout(save, DELAY)
      } else setState((s) => ({ ...s, failed: true }))
    }
  }, [apply, id, keep, save])

  useEffect(() => {
    queueMicrotask(load)
    const channel = supabase.channel(`video-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'video_projects', filter: `id=eq.${id}` }, async ({ new: row }) => {
      // El aviso puede llegar antes que la respuesta de nuestro propio guardado.
      while (saving.current) await new Promise((resolve) => setTimeout(resolve, 50))
      if (saved.current && row.rev > saved.current.rev) accept(row)
    }).subscribe()
    const flush = () => { if (document.hidden) { keep(); save() } }
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      supabase.removeChannel(channel)
      if (draft.current) keep()
      save()
    }
  }, [accept, id, keep, load, save])

  /** `change`: función proyecto → proyecto. Los cambios seguidos con la misma `key` se deshacen de una vez. */
  const edit = useCallback((change, key = null) => {
    const before = current.current
    const project = settle(change(before), before)
    if (project === before) return before
    setPending(true)
    const joined = key !== null && key === group.current
    group.current = key
    current.current = project
    setState((s) => ({ ...s, project, past: joined ? s.past : [...s.past, before].slice(-STEPS), future: [] }))
    clearTimeout(timer.current)
    timer.current = setTimeout(save, DELAY)
    draft.current ??= setTimeout(keep, 250)
    return project
  }, [keep, save])

  const travel = useCallback((from, to) => {
    setState((s) => {
      if (!s[from].length) return s
      const project = s[from].at(-1)
      current.current = project
      return { ...s, project, [from]: s[from].slice(0, -1), [to]: [...s[to], s.project] }
    })
    group.current = null
    clearTimeout(timer.current)
    timer.current = setTimeout(save, DELAY)
    draft.current ??= setTimeout(keep, 250)
  }, [keep, save])

  const undo = useCallback(() => travel('past', 'future'), [travel])
  const redo = useCallback(() => travel('future', 'past'), [travel])
  const endGroup = useCallback(() => { group.current = null }, [])
  const rename = useCallback((name) => { title.current = name; setState((s) => ({ ...s, name })) }, [])
  const revision = useCallback(() => saved.current?.rev, [])
  return { ...state, revision, unsaved, pending, edit, undo, redo, endGroup, rename, reload: load }
}
