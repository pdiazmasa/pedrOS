/** Carpetas de «Medios»: `folders`: [{ id, name, parent? }] y `shelf`: { [archivo]: carpeta }. Solo ordenan el panel; no mueven nada en el ordenador. */
const newId = () => crypto.randomUUID().slice(0, 8)
export const foldersOf = (project) => project.folders ?? []

export function addFolder(project, name, parent) {
  const id = newId()
  return [{ ...project, folders: [...foldersOf(project), { id, name: name.trim().slice(0, 60) || 'Carpeta', ...(parent && { parent }) }] }, id]
}
export const renameFolder = (project, id, name) => ({ ...project, folders: foldersOf(project).map((f) => (f.id === id ? { ...f, name: name.trim().slice(0, 60) || f.name } : f)) })
/** Quita la carpeta; lo que tenía dentro pasa a la de fuera. */
export function removeFolder(project, id) {
  const { parent } = foldersOf(project).find((f) => f.id === id) ?? {}
  return {
    ...project,
    folders: foldersOf(project).filter((f) => f.id !== id).map((f) => (f.parent === id ? { ...f, parent } : f)),
    shelf: Object.fromEntries(Object.entries(project.shelf ?? {}).map(([file, folder]) => [file, folder === id ? parent ?? '' : folder])),
  }
}
/** Pone archivos en una carpeta; sin ella, fuera de todas. */
export const putIn = (project, files, folder) => ({ ...project, shelf: { ...project.shelf, ...Object.fromEntries(files.map((id) => [id, folder ?? ''])) } })
/** Mueve una carpeta dentro de otra, si no es dentro de sí misma. */
export function moveFolder(project, id, parent) {
  for (let up = parent; up; up = foldersOf(project).find((f) => f.id === up)?.parent) if (up === id) return project
  return { ...project, folders: foldersOf(project).map((f) => (f.id === id ? { ...f, parent } : f)) }
}

/** La subcarpeta del ordenador en que está un archivo, como «disco:material/audio». */
const onDisk = (file, root) => {
  if (!root || !file.path?.startsWith(root)) return ''
  const parts = file.path.slice(root.length).split(/[\\/]/).filter(Boolean).slice(0, -1)
  return parts.length ? `disco:${parts.join('/')}` : ''
}
/** Qué hay en `here`: { folders: [{ id, name, count, disk? }], files, trail: [{ id, name }] }. Las subcarpetas del ordenador salen solas. */
export function lookIn(project, files, root, place = '') {
  const own = foldersOf(project)
  const here = place.startsWith('disco:') || own.some((f) => f.id === place) ? place : '' // puede haberse quitado
  const known = new Set(own.map((f) => f.id))
  const placeOf = ({ id, file }) => { const put = project.shelf?.[id]; return put !== undefined && (put === '' || put.startsWith('disco:') || known.has(put)) ? put : onDisk(file, root) }
  const up = (id) => (id.startsWith('disco:') ? (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '') : own.find((f) => f.id === id)?.parent ?? '')
  const nameOf = (id) => (id.startsWith('disco:') ? id.slice(6).split('/').at(-1) : own.find((f) => f.id === id)?.name)
  const count = new Map(own.map((f) => [f.id, 0]))
  const inside = []
  for (const f of files) {
    const at = placeOf(f)
    if (at === here) inside.push(f)
    for (let id = at; id; id = up(id)) count.set(id, (count.get(id) ?? 0) + 1)
  }
  const folders = [...count].filter(([id]) => up(id) === here).map(([id, n]) => ({ id, name: nameOf(id), count: n, disk: id.startsWith('disco:') })).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
  const trail = []
  for (let id = here; id; id = up(id)) trail.unshift({ id, name: nameOf(id) })
  return { folders, files: inside, trail }
}
