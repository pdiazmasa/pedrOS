/** Pone a las transiciones el sonido que les toca (whoosh.js), en su sitio. Cada sonido lleva `joint`: el clip que entra, para cambiarlo si cambia la transición. */
import { disk, DiskFile } from './disk'
import { importFiles } from './library'
import { addMedia, layout, transitionOf, update } from './model'
import { canSound, toWav, whoosh } from './whoosh'

const WAYS = { left: ' izquierda', right: ' derecha' }
const nameOf = ({ type, dir, amount = 1 }, duration) => `Transición - ${transitionOf(type).label} ${String(duration).replace('.', ',')} s${WAYS[dir] ?? ''}${amount === 1 ? '' : ` ${Math.round(amount * 100)}`}.wav`

/** Prepara los sonidos de las transiciones de `ids` (todas, si no se dicen). Devuelve { count, put }: `put(proyecto)` los coloca. */
export async function soundJoints(project, folder, ids) {
  const made = new Map() // nombre → medio
  const known = new Map(Object.entries(project.media).map(([id, m]) => [m.name, { id, ...m }]))
  const joints = layout(project).filter(({ clip, overlap }) => overlap && (!ids || ids.includes(clip.id)) && canSound(clip.transition.type))
  const spots = []
  for (const { clip, start, overlap } of joints) {
    const duration = Math.round(overlap * 20) / 20 || 0.05
    const name = nameOf(clip.transition, duration)
    const sound = whoosh({ ...clip.transition, duration })
    if (!made.has(name)) {
      const data = toWav(sound)
      made.set(name, known.get(name) ?? (await importFiles([{ file: disk ? new DiskFile(await disk.saveFile(folder, name, data)) : new File([data], name, { type: 'audio/wav' }) }]))[0])
    }
    spots.push({ joint: clip.id, name, at: Math.max(0, start + overlap / 2 - sound.peak) })
  }
  return {
    count: spots.length,
    put(now) {
      const mine = new Set(spots.map((s) => s.joint))
      let next = { ...now, audio: now.audio.filter((a) => !mine.has(a.joint)) }
      for (const { joint, name, at } of spots) {
        if (!next.clips.some((c) => c.id === joint)) continue
        next = addMedia(next, [made.get(name)], { time: at })
        next = update(next, next.audio.at(-1).id, { joint, volume: 0.6 })
      }
      return next
    },
  }
}
/** Quita los sonidos de esas transiciones. */
export const hushJoints = (project, ids) => ({ ...project, audio: project.audio.filter((a) => !a.joint || (ids && !ids.includes(a.joint))) })
