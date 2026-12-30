/** Sacar un vídeo corto de un trozo del montaje: un proyecto nuevo, con otro formato y encuadrado en las personas. El de partida no cambia. */
import { followPeople } from './assist'
import { setFolder } from './library'
import { FORMATS, slice, tidy, update } from './model'
import { createProject } from './store'

export async function makeShort(project, { from, to, name, format = '9:16', folder }, onProgress = () => {}) {
  if (!(to - from >= 1)) throw new Error('El trozo tiene que durar al menos un segundo.')
  const [w, h] = FORMATS[format]
  let next = { ...slice(project, from, to), format, markers: undefined }
  if (!next.clips.length && !next.overlays.length) throw new Error('En ese trozo no hay nada.')
  const lost = []
  // Lo que es más ancho que el formato nuevo se encuadra en quien sale.
  const wide = next.clips.filter((c) => { const m = next.media[c.media]; return m?.width / m?.height > (w / h) * 1.05 })
  for (const [i, clip] of wide.entries()) {
    onProgress(i / wide.length)
    next = update(next, clip.id, { fit: undefined })
    if (next.media[clip.media].kind !== 'video' || clip.hold || clip.keys?.x || clip.turn) continue
    try { next = update(next, clip.id, await followPeople(next, next.clips.find((c) => c.id === clip.id))) } catch (e) { lost.push(e.message) }
  }
  // En vertical los subtítulos se leen con un tamaño mayor y más arriba, donde las redes no ponen sus botones.
  if (next.captions.length && h > w) next.captionStyle = { ...next.captionStyle, size: Math.max(next.captionStyle?.size ?? 0, 0.075), y: 0.72 }
  const id = await createProject(name, tidy(next))
  if (folder) await setFolder(id, folder)
  return { id, encuadrados: wide.length - lost.length, sin_personas: lost.length }
}
