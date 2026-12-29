/**
 * Multicámara: varias cámaras grabando lo mismo. De cada una se hace un subproyecto que dura lo mismo y lleva el mismo sonido,
 * así que cambiar de cámara es solo cambiar el subproyecto de un clip: nada se descuadra.
 * En `media`, cada uno lleva `angle: { set, n, name }`.
 */
import { matchAll } from './match'
import { emptyProject, find, FORMATS, frameSize, layout, split, update } from './model'

const round = (n) => Math.round(n * 1000) / 1000
const newId = () => crypto.randomUUID().slice(0, 8)
const MIN = 0.12

/** Cámaras del conjunto al que pertenece un clip: [{ id, n, name }], en orden. */
export function anglesOf(project, item) {
  const mine = project.media[item?.media]?.angle
  if (!mine) return []
  return Object.entries(project.media).filter(([, m]) => m.angle?.set === mine.set).map(([id, m]) => ({ id, n: m.angle.n, name: m.angle.name })).sort((a, b) => a.n - b.n)
}

/**
 * Escucha las cámaras y las pone a la vez. `videos` y `audios`: [{ id, kind, name }]; el sonido es el del audio aparte o,
 * si no lo hay, el de la cámara que más grabó. Devuelve { cams: [{ id, offset }], sound, lost }; `offset`: segundo del sonido en que empieza.
 */
export async function lineUp(project, videos, audios, onProgress) {
  const length = ({ id }) => project.media[id].duration
  let sound = null
  let found = []
  if (audios.length) {
    ;({ found } = await matchAll(videos, audios, onProgress))
    const votes = audios.map((a) => [a, found.filter((f) => f.audio === a.id).length]).sort((a, b) => b[1] - a[1])
    if (votes[0][1]) { [[sound]] = votes; found = found.filter((f) => f.audio === sound.id) }
  }
  if (!sound) {
    sound = [...videos].sort((a, b) => length(b) - length(a))[0]
    const others = videos.filter((v) => v !== sound)
    found = [{ video: sound.id, offset: 0 }, ...(await matchAll(others, [sound], onProgress)).found]
  }
  const cams = videos.flatMap((v) => { const f = found.find((x) => x.video === v.id); return f ? [{ id: v.id, offset: f.offset }] : [] })
  if (cams.length < 2) throw new Error('No he encontrado el mismo sonido en dos cámaras. Tienen que haber grabado a la vez y con sonido.')
  return { cams, sound: sound.id, lost: videos.filter((v) => !cams.some((c) => c.id === v.id)) }
}

/** Crea los subproyectos de cada cámara y monta el multicámara en `time`. Devuelve [proyecto, id del primer clip]. */
export function makeMulticam(project, { cams, sound }, time) {
  const from = Math.min(...cams.map((c) => c.offset))
  const total = round(Math.max(...cams.map((c) => c.offset + project.media[c.id].duration)) - from)
  const set = newId()
  const heard = project.media[sound]
  const start = Math.max(0, -from) // dónde empieza el sonido dentro
  const audio = { media: sound, at: round(start), track: 0, in: round(start + from), out: round(Math.min(heard.duration, total + from)), volume: 1 }
  const main = project.media[cams[0].id]
  const shape = main.width / main.height
  const format = Object.keys(FORMATS).reduce((best, f) => { const off = (k) => Math.abs(Math.log(FORMATS[k][0] / FORMATS[k][1] / shape)); return off(f) < off(best) ? f : best })
  const short = Math.min(2160, main.width, main.height)
  const fps = Math.min(60, Math.max(24, Math.round(main.fps) || 30))
  const { media: none, ...blank } = emptyProject(format) // eslint-disable-line no-unused-vars
  const media = { ...project.media }
  const ids = cams.map(({ id, offset }, i) => {
    const file = project.media[id]
    const key = `nest-${newId()}`
    const name = file.name.replace(/\.[^.]+$/, '')
    media[key] = {
      kind: 'nest', name: `Cámara ${i + 1} · ${name}`, duration: total, fps, ...frameSize(format, short), angle: { set, n: i + 1, name },
      project: { ...blank, fps, short, clips: [{ id: newId(), media: id, at: round(offset - from), in: 0, out: round(file.duration), volume: 0, zoom: 1, x: 0, y: 0 }], audio: [{ ...audio, id: newId() }] },
    }
    return key
  })
  // Nunca en negro: si una cámara aún no había empezado o ya había acabado, se ve otra.
  const spans = cams.map(({ id, offset }, i) => ({ media: ids[i], from: offset - from, to: offset - from + project.media[id].duration }))
  const clips = []
  for (let t = 0; t < total - MIN;) {
    const on = spans.filter((s) => s.from <= t + 0.02 && s.to > t + MIN)
    const pick = on.find((s) => s.to >= total - 0.05) ?? on.reduce((a, b) => (!a || b.to > a.to ? b : a), null)
    const end = pick ? Math.min(total, pick.to) : Math.min(total, ...spans.map((s) => s.from).filter((s) => s > t))
    clips.push({ id: newId(), media: pick?.media ?? ids[0], at: round(time + t), in: round(t), out: round(end), volume: 1, zoom: 1, x: 0, y: 0 })
    t = end
  }
  const [clip] = clips
  return [{ ...project, format: project.clips.length ? project.format : format, fps: project.fps ?? fps, media, clips: [...project.clips, ...clips].sort((a, b) => a.at - b.at) }, clip.id]
}

/** El clip multicámara que hay en `time`, colocado, o null. */
export const camAt = (project, time) => layout(project).findLast((p) => time >= p.start - 0.001 && time < p.end && project.media[p.clip.media]?.angle) ?? null

/** Cambia a la cámara `n` desde `time` hasta el siguiente corte. `whole`: en el trozo entero, sin cortar. */
export function switchCam(project, time, n, whole = false) {
  const place = camAt(project, time)
  if (!place) return project
  const angle = anglesOf(project, place.clip).find((a) => a.n === n)
  if (!angle || angle.id === place.clip.media) return project
  const media = { media: angle.id }
  let next = project
  if (whole || time - place.start < MIN) next = update(project, place.clip.id, media)
  else if (place.end - time < MIN) return project
  else {
    const cut = split(project, time, place.clip.id)
    const after = layout(cut).find((p) => Math.abs(p.start - time) < 0.03 && p.clip.media === place.clip.media && p.clip.id !== place.clip.id)
    if (!after) return project
    next = update(cut, after.clip.id, media)
  }
  return joinSame(next)
}
/** Junta dos trozos seguidos que han acabado en la misma cámara. */
function joinSame(project) {
  const clips = []
  for (const clip of [...project.clips].sort((a, b) => a.at - b.at)) {
    const last = clips.at(-1)
    const bare = ({ id, at, in: a, out, media, ...look }) => JSON.stringify(look) // eslint-disable-line no-unused-vars
    if (last && !clip.speed && !clip.transition && project.media[clip.media]?.angle && last.media === clip.media && Math.abs(last.out - clip.in) < 0.002 && Math.abs(last.at + last.out - last.in - clip.at) < 0.002 && bare(last) === bare(clip)) clips[clips.length - 1] = { ...last, out: clip.out }
    else clips.push(clip)
  }
  return clips.length === project.clips.length ? project : { ...project, clips }
}
/** Deja el clip `id` montado con `cuts`: [[segundo del montaje, cámara], …]. */
export function castCams(project, id, cuts) {
  const { item } = find(project, id) ?? {}
  if (!anglesOf(project, item).length) throw new Error('ese clip no es multicámara')
  return [...cuts].sort((a, b) => a[0] - b[0]).reduce((next, [time, n]) => switchCam(next, time, n), project)
}
