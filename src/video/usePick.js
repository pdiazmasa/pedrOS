import { useEffect, useRef, useState } from 'react'
import { startJob } from './jobs'
import { cutClip, isPhoto, maskAt, matteState, newMatte, tryMark } from './matte'
import { find, placeOf, sourceAt, update } from './model'

/** La parte que no se recortaría, oscura. */
function shadeOf({ alpha, width, height }) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  const image = context.createImageData(width, height)
  for (let i = 0; i < alpha.length; i++) { const at = i * 4; image.data[at] = 6; image.data[at + 1] = 10; image.data[at + 2] = 24; image.data[at + 3] = (255 - alpha[i]) * 0.78 }
  context.putImageData(image, 0, 0)
  return canvas
}

/**
 * Elegir a quién se recorta, sobre un fotograma quieto. `pick`: { id, at (segundo del original), time (del montaje), points, box, prior, whole, mask, shade, busy, error }.
 * Sin ningún clic, se recorta a todas las personas.
 */
export function usePick({ id: key, project, clock, edit, pause }) {
  const [pick, setPick] = useState(null)
  const turn = useRef(0)
  const live = useRef(null)
  useEffect(() => { live.current = { project, edit } })
  const item = pick && project && find(project, pick.id)?.item
  if (pick && project && !item) setPick(null)

  async function ask(next) {
    const mine = ++turn.current
    setPick({ ...next, busy: true, error: '' })
    try {
      const { points, box, prior, whole } = next
      const found = await tryMark(next.clip, next.media, next.at, { points, box, prior, whole })
      if (mine === turn.current) setPick((now) => now && { ...now, mask: found.mask, shade: shadeOf(found), busy: false })
    } catch (e) {
      console.error('Recorte:', e)
      if (mine === turn.current) setPick((now) => now && { ...now, busy: false, error: e.message })
    }
  }
  async function start(id) {
    pause()
    const place = placeOf(project, id)
    const time = Math.max(place.start, Math.min(clock.get(), place.end - 0.04))
    const { clip } = place
    const at = isPhoto(project.media[clip.media]) ? 0 : clip.hold ? clip.in : sourceAt(place, time)
    const next = { id, clip, media: project.media[clip.media], at, time, points: [], box: null, prior: null, whole: true, mask: null, shade: null }
    turn.current++
    setPick({ ...next, busy: true })
    // Para corregir se parte de lo que ya hay en ese fotograma.
    const prior = matteState(clip) === 'ready' ? await maskAt(clip, at).catch(() => null) : null
    await ask({ ...next, prior })
  }
  const stop = () => { turn.current++; setPick(null) }
  /** `y` crece hacia abajo; los dos de 0 a 1 en el original. */
  const click = (x, y, yes) => ask({ ...pick, points: [...pick.points, [x, y, yes ? 1 : 0]] })
  const frame = (box) => ask({ ...pick, box, points: [] })
  const undo = () => ask(pick.points.length ? { ...pick, points: pick.points.slice(0, -1) } : { ...pick, box: null })
  const setWhole = (whole) => ask({ ...pick, whole })

  /** Recorta el clip entero con esas marcas. Lo que estaba, vuelve si se cancela. */
  async function cut(id, marks) {
    const { item: clip } = find(live.current.project, id)
    const media = live.current.project.media[clip.media]
    const matte = newMatte(clip, media, marks)
    live.current.edit((p) => update(p, id, { matte }))
    const back = () => live.current.edit((p) => (find(p, id)?.item.matte?.id === matte.id ? update(p, id, { matte: clip.matte }) : p))
    const job = startJob(key, { op: 'recortar' }, (say, signal) => cutClip({ ...clip, matte }, media, say, signal))
    try { await job.run; return '' } catch (e) { back(); return e.message } finally { job.seen() }
  }
  function finish() {
    const { id, clip, at, mask, points, box } = pick
    const touched = points.length > 0 || Boolean(box)
    const old = (clip.matte?.marks ?? []).filter((m) => Math.abs(m.t - at) > 0.02)
    stop()
    return cut(id, mask && (touched || clip.matte) ? [...old, { t: Math.round(at * 1e5) / 1e5, mask }] : [])
  }
  return { pick: item ? pick : null, start, stop, click, frame, undo, setWhole, finish, cut }
}
