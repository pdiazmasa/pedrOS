/**
 * Aprender de los retoques: qué cambia el usuario en lo que ha montado Pedrito.
 * Se guarda cómo lo dejó Pedrito y, cuando el usuario le escribe o exporta, se compara con lo que hay.
 */
import { recallMine, rememberMine } from './library'
import { captionText, durationOf, lengthOf } from './model'

const LISTS = { clips: 'clip', overlays: 'capa', texts: 'texto', audio: 'audio', effects: 'efecto', captions: 'subtítulo' }
const SKIP = new Set(['id', 'gain', 'track', 'group'])
const ENOUGH = 4 // cambios para que merezca la pena
const LONG = 7000 // letras de un resumen
const r2 = (n) => Math.round(n * 100) / 100
const small = (v) => (typeof v === 'number' ? r2(v) : v)
const median = (l) => (l.length ? r2([...l].sort((a, b) => a - b)[l.length >> 1]) : null)

const figures = (p) => ({ duracion: r2(durationOf(p)), clips: p.clips.length, plano_mediano: median(p.clips.map(lengthOf)), clips_con_zoom: p.clips.filter((c) => c.zoom > 1.02).length, textos: p.texts.length, audios: p.audio.length, volumen_mediano_audio: median(p.audio.map((a) => a.volume ?? 1)) })

/** Diferencias entre dos montajes, para leerlas: { cambios, antes, despues, lista }. */
export function changesBetween(before, after) {
  const list = []
  let count = 0
  const note = (line) => { count++; if (list.length < 120) list.push(line) }
  for (const [key, name] of Object.entries(LISTS)) {
    const old = new Map(before[key].map((i) => [i.id, i]))
    const now = new Map(after[key].map((i) => [i.id, i]))
    const about = (i, p) => ({ en: r2(i.at ?? 0), dura: r2(lengthOf(i)), que: p.media[i.media]?.name ?? (i.words ? captionText(i) : i.text ?? i.type) })
    // Si todo se ha corrido lo mismo, mover no es una decisión: pasa al quitar algo de delante.
    const shifts = new Map()
    for (const [id, i] of now) if (old.has(id)) { const d = r2(i.at - old.get(id).at); shifts.set(d, (shifts.get(d) ?? 0) + 1) }
    for (const [id, i] of old) if (!now.has(id)) note({ quita: name, ...about(i, before) })
    for (const [id, i] of now) {
      const was = old.get(id)
      if (!was) { const { id: _, words, ...rest } = i; note({ pone: name, ...about(i, after), ...(key !== 'captions' && { valores: Object.fromEntries(Object.entries(rest).filter(([k, v]) => !['at', 'media', 'text', 'type'].includes(k) && !SKIP.has(k) && v !== undefined).map(([k, v]) => [k, small(v)])) }) }); continue } // eslint-disable-line no-unused-vars
      const diff = {}
      for (const k of new Set([...Object.keys(was), ...Object.keys(i)])) {
        if (SKIP.has(k) || k === 'words' || JSON.stringify(was[k]) === JSON.stringify(i[k])) continue
        if (k === 'at' && (shifts.get(r2(i.at - was.at)) > 2 || Math.abs(i.at - was.at) < 0.03)) continue
        diff[k] = [small(was[k]) ?? null, small(i[k]) ?? null]
      }
      if (i.words && captionText(i) !== captionText(was)) diff.texto = [captionText(was), captionText(i)]
      if (Object.keys(diff).length) note({ cambia: name, ...about(i, after), de_a: diff })
    }
  }
  for (const k of ['format', 'fps', 'background', 'captionStyle']) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) note({ cambia: 'proyecto', de_a: { [k]: [before[k], after[k]] } })
  let text = JSON.stringify(list)
  while (text.length > LONG) { list.splice(Math.floor(list.length * 0.85)); text = JSON.stringify(list) }
  return { cambios: count, antes: figures(before), despues: figures(after), lista: list }
}

const touched = new Set() // proyectos que Pedrito ha tocado en este turno
export const touch = (id) => touched.add(id)
/** Pedrito ha terminado: así lo deja. */
export async function leave(id, project) {
  if (!touched.delete(id) || !project?.clips.length) return
  const { diffs = [] } = (await recallMine(id)) ?? {}
  await rememberMine(id, { base: project, diffs })
}
/** El usuario vuelve a escribirle: lo que haya cambiado a mano se apunta antes de que Pedrito siga. */
export async function collect(id, project) {
  const mine = await recallMine(id)
  if (!mine?.base || !project) return null
  const diff = changesBetween(mine.base, project)
  const diffs = diff.cambios ? [...mine.diffs, diff].slice(-4) : mine.diffs
  if (diff.cambios) await rememberMine(id, { base: project, diffs })
  return diffs
}
/** Los retoques desde la última vez que se aprendió, si hay bastantes. Se dan por vistos. */
export async function harvest(id, project) {
  const diffs = await collect(id, project)
  if (!diffs || diffs.reduce((sum, d) => sum + d.cambios, 0) < ENOUGH) return null
  await rememberMine(id, { base: project, diffs: [] })
  return diffs
}
