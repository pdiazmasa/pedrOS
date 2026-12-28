/** Proyectos guardados en Supabase, con deshacer y aviso de cambios hechos desde fuera (otro dispositivo o la IA). */
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { unwrap } from '../lib/db'
import { emptyProject, tidy } from './model'
import { disk } from './disk'
import { folderOf, forget, setFolder } from './library'

export const loadProjects = () => unwrap(supabase.from('video_projects').select('id, name, updated_at, media:data->media').is('data->test', null).order('updated_at', { ascending: false }))
export const createProject = async (name) => (await unwrap(supabase.from('video_projects').insert({ name, data: emptyProject() }).select('id').single())).id
/** Abre en este ordenador un archivo de proyecto. Si no está en tu cuenta, lo añade. */
export async function adoptProject({ folder, project }) {
  const rows = await unwrap(supabase.from('video_projects').select('id').eq('id', project.id))
  if (!rows.length) await unwrap(supabase.from('video_projects').insert({ id: project.id, name: project.name, data: project.data }))
  await setFolder(project.id, folder)
  return project.id
}
export const renameProject = (id, name) => unwrap(supabase.from('video_projects').update({ name }).eq('id', id))
/** Borra el proyecto y las copias que ya no use ningún otro. Los originales no se tocan. */
export async function deleteProject(project, others) {
  await unwrap(supabase.from('video_projects').delete().eq('id', project.id))
  const used = new Set(others.flatMap((p) => Object.keys(p.media ?? {})))
  await forget(Object.keys(project.media ?? {}).filter((id) => !used.has(id)))
}

const DELAY = 800
const STEPS = 100

export function useProject(id) {
  const [state, setState] = useState({ project: null, name: '', past: [], future: [], failed: false })
  const [unsaved, setUnsaved] = useState(false) // no se ha podido guardar
  const current = useRef(null)
  const saved = useRef(null) // { rev, project }
  const timer = useRef(null)
  const saving = useRef(false)
  const group = useRef(null)

  const apply = useCallback((next) => { current.current = next.project; setState(next) }, [])

  /** Pone la versión de fuera; la que había se recupera con Deshacer. */
  const accept = useCallback((row) => {
    const data = tidy(row.data)
    saved.current = { rev: row.rev, project: data }
    group.current = null
    setState((s) => {
      current.current = data
      return { ...s, name: row.name, project: data, past: s.project ? [...s.past, s.project].slice(-STEPS) : [], future: [] }
    })
  }, [])

  const load = useCallback(async () => {
    try {
      const row = await unwrap(supabase.from('video_projects').select('name, data, rev').eq('id', id).single())
      const data = tidy(row.data)
      saved.current = { rev: row.rev, project: data }
      apply({ project: data, name: row.name, past: [], future: [], failed: false })
    } catch (e) {
      console.error('Proyecto:', e)
      // Sin conexión, el programa sigue con el archivo que hay en la carpeta.
      const folder = disk && (await folderOf(id))
      const file = folder && (await disk.findProject(folder, id).catch(() => null))
      if (file) {
        const data = tidy(file.data)
        saved.current = { rev: file.rev, project: data }
        apply({ project: data, name: file.name, past: [], future: [], failed: false })
      } else setState((s) => ({ ...s, failed: true }))
    }
  }, [apply, id])

  const save = useCallback(async () => {
    clearTimeout(timer.current)
    const project = current.current
    if (saving.current || !saved.current || project === saved.current.project) return
    saving.current = true
    try {
      const rows = await unwrap(supabase.from('video_projects').update({ data: project }).eq('id', id).eq('rev', saved.current.rev).select('rev'))
      if (rows.length) saved.current = { rev: rows[0].rev, project }
      else accept(await unwrap(supabase.from('video_projects').select('name, data, rev').eq('id', id).single()))
      setUnsaved(false)
    } catch (e) {
      console.error('Guardar proyecto:', e)
      setUnsaved(true)
      timer.current = setTimeout(save, 5000)
    } finally {
      saving.current = false
    }
    if (current.current !== project && saved.current.project === project) timer.current = setTimeout(save, DELAY)
  }, [accept, id])

  useEffect(() => {
    queueMicrotask(load)
    const channel = supabase.channel(`video-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'video_projects', filter: `id=eq.${id}` }, async ({ new: row }) => {
      // El aviso puede llegar antes que la respuesta de nuestro propio guardado.
      while (saving.current) await new Promise((resolve) => setTimeout(resolve, 50))
      if (saved.current && row.rev > saved.current.rev) accept(row)
    }).subscribe()
    const flush = () => { if (document.hidden) save() }
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      supabase.removeChannel(channel)
      save()
    }
  }, [accept, id, load, save])

  /** `change`: función proyecto → proyecto. Los cambios seguidos con la misma `key` se deshacen de una vez. */
  const edit = useCallback((change, key = null) => {
    const before = current.current
    const project = change(before)
    if (project === before) return
    const joined = key !== null && key === group.current
    group.current = key
    current.current = project
    setState((s) => ({ ...s, project, past: joined ? s.past : [...s.past, before].slice(-STEPS), future: [] }))
    clearTimeout(timer.current)
    timer.current = setTimeout(save, DELAY)
  }, [save])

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
  }, [save])

  const undo = useCallback(() => travel('past', 'future'), [travel])
  const redo = useCallback(() => travel('future', 'past'), [travel])
  const endGroup = useCallback(() => { group.current = null }, [])
  const rename = useCallback((name) => setState((s) => ({ ...s, name })), [])
  const revision = useCallback(() => saved.current?.rev, [])
  return { ...state, revision, unsaved, edit, undo, redo, endGroup, rename, reload: load }
}
