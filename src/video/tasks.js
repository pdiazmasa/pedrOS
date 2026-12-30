/** Trabajos de montaje completos, los que haría un ayudante: casar vídeo y audio, limpiar lo que se dice, ordenar, montar al ritmo. */
import { findBeats, hearMusic, marksOf } from './beats'
import { notesOf, PEAKS, preview, waveform, writeNotes } from './library'
import { matchAll } from './match'
import { addMedia, find, keepParts, layout, lengthOf, remove, rippleDelete, soundtrack, update } from './model'
import { innerOf, isNest, pairNest } from './nest'
import { normalizeGain } from './sound'
import { offsetOf, sourceFrom } from './speed'
import { byName, shotAt } from './papers'
import { findRepeats, plan, without } from './talk'

const r2 = (n) => Math.round(n * 100) / 100

/* ── Casar vídeos y audios ── */
/** `videos` y `audios`: [{ id, kind, name }]. Lo encontrado se apunta con cada vídeo, para no repetirlo. */
export async function sync(videos, audios, onProgress) {
  const { found, silent, failed } = await matchAll(videos, audios, onProgress)
  if (failed.length > (videos.length + audios.length) / 2) throw new Error('No se han podido leer los archivos. ¿Está abierto Google Drive y hay conexión?')
  for (const { id } of videos) if (!failed.includes(id)) await writeNotes(id, { ...(await notesOf(id)), mics: found.filter((f) => f.video === id).map(({ audio, offset, from, to, score }) => ({ audio, offset, from: r2(from), to: r2(to), score })) })
  const used = new Set(found.map((f) => f.audio))
  const nameOf = (id) => [...videos, ...audios].find((f) => f.id === id)?.name
  return {
    // Con muchas, solo los nombres: lo demás está en «su_audio» de cada archivo.
    parejas: found.map((f) => (found.length > 25 ? `${nameOf(f.video)} ↔ ${nameOf(f.audio)}` : { video: f.video, audio: f.audio, nombres: `${nameOf(f.video)} ↔ ${nameOf(f.audio)}`, desfase: f.offset, cubre: [r2(f.from), r2(f.to)], seguridad: f.score })),
    videos_sin_audio: videos.filter((v) => !found.some((f) => f.video === v.id)).map((v) => ({ id: v.id, nombre: v.name, ...(silent.includes(v.id) && { motivo: 'no tiene sonido' }), ...(failed.includes(v.id) && { motivo: 'no se ha podido leer' }) })),
    audios_sin_video: audios.filter((a) => !used.has(a.id)).map((a) => ({ id: a.id, nombre: a.name, ...(failed.includes(a.id) && { motivo: 'no se ha podido leer' }) })),
  }
}
/** Mete en el montaje cada vídeo con su audio bueno, en un subproyecto. Si el vídeo ya está en el montaje, se cambia ahí mismo. */
export async function placePairs(project, videos, bring, { time } = {}) {
  let next = project
  const missing = []
  for (const id of videos) {
    const mics = (await notesOf(id))?.mics
    if (!mics?.length) { missing.push(id); continue }
    const video = await bring(next, id)
    const sounds = []
    for (const mic of mics) sounds.push({ ...mic, item: await bring(next, mic.audio) })
    const [made, nestId] = pairNest(next, video, sounds)
    next = made
    const here = ['clips', 'overlays'].flatMap((l) => next[l].filter((i) => i.media === id && !i.hold))
    // El subproyecto dura lo mismo que el vídeo: los cortes que ya hubiera siguen valiendo.
    if (here.length) for (const item of here) next = update(next, item.id, { media: nestId, reverse: undefined, stable: undefined, smooth: undefined, cutout: undefined, matte: undefined, person: undefined, gain: undefined })
    else {
      const { id: key, ...media } = { id: nestId, ...next.media[nestId] }
      next = addMedia(next, [{ id: key, ...media, kind: 'video' }], { time, main: time !== undefined })
      next = { ...next, media: { ...next.media, [nestId]: media } }
      if (time !== undefined) time += media.duration
    }
  }
  if (missing.length) throw new Error(`no se ha encontrado el audio de: ${missing.join(', ')}. Usa antes «sincronizar»`)
  return next
}

/** Cuánto hay que subir o bajar un elemento para que se oiga a un volumen normal. De un subproyecto manda lo que más suena. */
export async function gainOf(project, item) {
  if (project.media[item.media].kind !== 'nest') return normalizeGain(await preview(item.media, project.media[item.media].kind), item.in, item.out)
  const [main] = soundtrack(innerOf(project, item.media)).sort((a, b) => lengthOf(b) - lengthOf(a))
  if (!main) throw new Error('No tiene sonido.')
  return normalizeGain(await preview(main.media, project.media[main.media].kind), main.in, main.out)
}

/* ── Orden ── */
/** Cuándo se grabó un archivo; se apunta la primera vez. `file`: { id, file }. */
export async function whenOf({ id, file }) {
  const notes = (await notesOf(id)) ?? {}
  if (notes.when !== undefined) return notes.when
  const when = await shotAt(file)
  await writeNotes(id, { ...((await notesOf(id)) ?? {}), when })
  return when
}
export async function sortFiles(files, by) {
  if (by === 'nombre') return [...files].sort((a, b) => byName(a.file.name, b.file.name))
  const dated = await Promise.all(files.map(async (f) => [f, await whenOf(f).catch(() => null)]))
  return dated.sort(([a, x], [b, y]) => (x ?? Infinity) - (y ?? Infinity) || byName(a.file.name, b.file.name)).map(([f]) => f)
}
/** Coloca los clips del montaje por orden de grabación o por nombre, seguidos. */
export async function sortClips(project, by, files) {
  const rank = new Map((await sortFiles(files, by)).map((f, i) => [f.id, i]))
  const real = (clip) => (isNest(project, clip) ? innerOf(project, clip.media).clips[0]?.media ?? clip.media : clip.media)
  const clips = [...project.clips].sort((a, b) => (rank.get(real(a)) ?? 1e6) - (rank.get(real(b)) ?? 1e6) || a.in - b.in || a.at - b.at)
  let at = 0
  return { ...project, clips: clips.map((c) => { const placed = { ...c, at: r2(at * 1000) / 1000, transition: undefined }; at += lengthOf(c); return placed }) }
}

/* ── Lo que se dice ── */
/** Palabras de un elemento, en segundos de su original, y lo que falte por transcribir. En un subproyecto, las de los audios de dentro. */
export async function wordsOf(project, item) {
  const kind = project.media[item.media]?.kind
  if (kind !== 'nest') {
    const notes = await notesOf(item.media)
    const peaks = await waveform(item.media, kind).catch(() => null)
    const top = peaks ? peaks.reduce((a, b) => Math.max(a, b), 0.05) : 1
    return { words: notes?.words ?? [], missing: notes?.words ? [] : [item.media], level: (t) => (peaks?.[Math.floor(t * PEAKS)] ?? 0) / top }
  }
  const words = []
  const missing = []
  const levels = []
  for (const s of soundtrack(innerOf(project, item.media))) {
    const notes = await notesOf(s.media)
    if (!notes?.words) { missing.push(s.media); continue }
    for (const w of notes.words) if (w.in >= s.in - 0.05 && w.out <= s.out + 0.05) words.push({ w: w.w, in: s.at + offsetOf(s, w.in), out: s.at + offsetOf(s, w.out) })
    const peaks = await waveform(s.media, project.media[s.media].kind).catch(() => null)
    if (peaks) { const top = peaks.reduce((a, b) => Math.max(a, b), 0.05); levels.push([s, peaks, top]) }
  }
  return { words: words.sort((a, b) => a.in - b.in), missing, level: (t) => Math.max(0, ...levels.map(([s, peaks, top]) => (t < s.at || t > s.at + lengthOf(s) ? 0 : (peaks[Math.floor(sourceFrom(s, t - s.at) * PEAKS)] ?? 0) / top))) }
}

/** Quita pausas, muletillas y repeticiones de los elementos `ids`. Devuelve [proyecto, resumen]. */
export async function cleanTalk(project, ids, { silencio = 0.5, muletillas = true, repeticiones = true, mas = [], acercar } = {}) {
  let next = project
  const report = { segundos_quitados: 0, pausas: 0, muletillas: {}, repeticiones: [] }
  const lost = new Set()
  const order = layout(project).map((p) => p.clip.id)
  for (const id of ids) {
    const { list, item } = find(next, id)
    if (item.hold || item.reverse || item.duration !== undefined) continue
    const { words, missing, level } = await wordsOf(next, item)
    if (missing.length) { missing.forEach((m) => lost.add(m)); continue }
    if (!words.length) continue
    // El principio y el final del vídeo se respetan; entre medias, los extremos callados de un clip también sobran.
    const made = plan(words, { from: item.in, to: item.out, level, silence: silencio, fillers: muletillas, repeats: repeticiones, extra: mas, head: list === 'clips' && order[0] !== id, tail: list === 'clips' && order.at(-1) !== id })
    if (made.cut < 0.05 || !made.kept.length) continue
    next = keepParts(next, id, made.kept, { zoom: acercar })
    report.segundos_quitados += made.cut
    report.pausas += made.pauses
    for (const f of made.fillers) { const key = f.toLowerCase().replace(/[.,;:¿?¡!…]/g, '').trim(); report.muletillas[key] = (report.muletillas[key] ?? 0) + 1 }
    report.repeticiones.push(...made.repeats)
  }
  if (repeticiones && !lost.size && ids.length) {
    // Y lo que se repite de un clip al siguiente.
    const made = new Set(next.clips.map((c) => c.id))
    const before = new Set(project.clips.map((c) => c.id))
    const mine = layout(next).map((p) => p.clip).filter((c) => made.has(c.id) && (ids.includes(c.id) || !before.has(c.id)) && !c.hold && !c.reverse)
    const across = repeatsIn((await wordsIn(next, mine)).words)
    if (across.length) {
      const length = (p) => p.clips.reduce((n, c) => n + lengthOf(c), 0)
      const less = dropWords(next, across.flatMap((r) => r.gone))
      report.segundos_quitados += length(next) - length(less)
      report.repeticiones.push(...across.map((r) => r.text))
      next = less
    }
  }
  if (lost.size) throw new Error(`falta transcribir estos archivos: ${[...lost].join(', ')}. Usa {op:"transcribir", archivos:[…]} y espera a que acabe`)
  report.segundos_quitados = r2(report.segundos_quitados)
  return [next, report]
}
/** Quita palabras. `gone`: [{ item, n (cuál es), list (todas las de su elemento) }], seguidas o no. */
export function dropWords(project, gone) {
  const parts = new Map()
  for (const w of gone) { if (!parts.has(w.item.id)) parts.set(w.item.id, []); parts.get(w.item.id).push(w) }
  return [...parts].reduce((next, [id, words]) => {
    const { list, item } = words[0]
    if (words.length === list.length) return next.clips.some((c) => c.id === id) ? rippleDelete(next, [id]) : remove(next, id)
    const holes = []
    for (let i = 0; i < words.length; i++) {
      let j = i
      while (words[j + 1]?.n === words[j].n + 1) j++
      const [first, last, before, after] = [list[words[i].n], list[words[j].n], list[words[i].n - 1], list[words[j].n + 1]]
      holes.push([before ? Math.min(before.out + 0.08, (before.out + first.in) / 2) : Math.max(item.in, first.in - 0.06), after ? Math.max(after.in - 0.08, (last.out + after.in) / 2) : Math.min(item.out, last.out + 0.12)])
      i = j
    }
    return dropParts(next, id, holes)
  }, project)
}
/** Palabras de varios elementos, una detrás de otra. */
export async function wordsIn(project, items) {
  const all = await Promise.all(items.map(async (item) => { const { words, missing } = await wordsOf(project, item); return { item, missing, list: words.filter((w) => w.in >= item.in - 0.03 && w.out <= item.out + 0.03) } }))
  return { missing: [...new Set(all.flatMap((a) => a.missing))], words: all.flatMap(({ item, list }) => list.map((w, n) => ({ ...w, item, n, list, at: item.at + offsetOf(item, w.in) }))) }
}
/** Lo dicho dos veces seguidas aunque sea en clips distintos. */
export const repeatsIn = (words) => findRepeats(words.map((w) => ({ w: w.w, in: w.at, out: w.at + w.out - w.in }))).map((r) => ({ ...r, gone: words.slice(r.from, r.to) }))

/** Quita unos tramos concretos de un elemento, en segundos de su original. */
export function dropParts(project, id, holes) {
  const { item } = find(project, id)
  return keepParts(project, id, without([[item.in, item.out]], holes))
}

/** Apunta en qué archivos del montaje se habla, según su transcripción, para que la música baje ahí. */
export async function markVoices(project) {
  const media = { ...project.media }
  for (const [id, m] of Object.entries(media)) {
    if (m.talk || !['audio', 'video'].includes(m.kind)) continue
    const notes = await notesOf(id)
    if (notes?.words?.length > 2 && !notes.music) media[id] = { ...m, talk: true }
  }
  return Object.keys(media).some((id) => media[id] !== project.media[id]) ? { ...project, media } : project
}

/* ── Al ritmo ── */
/** Segundos del montaje en los que cambia de plano. */
export async function slotsOf(project, musicId, { every = 2, from, to }) {
  const { item: music } = find(project, musicId)
  const heard = await hearMusic(await preview(music.media, project.media[music.media].kind))
  if (heard.beats.length < 4) throw new Error('No encuentro un ritmo claro.')
  const place = (b) => music.at + offsetOf(music, b)
  const pace = Array.isArray(every) ? (b) => every.findLast(([s]) => s <= place(b) + 0.05)?.[1] ?? every[0][1] : every
  const start = from ?? music.at
  const end = Math.min(to ?? Infinity, music.at + lengthOf(music))
  const marks = [start]
  for (const b of marksOf(heard, pace)) {
    const t = place(b)
    if (b < music.in - 0.02 || b > music.out || t <= start || t >= end) continue
    // El primer plano no puede ser un parpadeo: si el compás empieza enseguida, se alarga hasta el siguiente corte.
    if (marks.length === 1 && t - start < 0.5 * (60 / heard.bpm) * (typeof pace === 'function' ? pace(b) : pace)) continue
    marks.push(t)
  }
  if (end - marks.at(-1) > 0.4) marks.push(end)
  return marks
}
/**
 * Llena la música con tomas, cada una de `every` golpes (o una lista [[segundo del montaje, golpes], …] para cambiar de ritmo a mitad). `takes`: [{ item (archivo), parts: [[inicio, fin], …] }].
 * `over`: como capa, sobre lo que haya (recursos encima de una voz). `once`: cada toma, una sola vez.
 */
export async function toTheBeat(project, musicId, takes, { over = false, sound = false, once = false, ...pace }) {
  const marks = await slotsOf(project, musicId, pace)
  let next = project
  let count = 0
  const spent = new Map()
  for (let i = 0; i < marks.length - 1; i++) {
    const [a, b] = [marks[i], marks[i + 1]]
    const length = b - a
    if (length < 0.2) break
    // La siguiente toma que tenga un trozo sin usar lo bastante largo.
    let pick = null
    for (let k = 0; k < takes.length && !pick; k++) {
      const take = takes[(count + k) % takes.length]
      if (once && spent.has(take.item.id)) continue
      const used = spent.get(take.item.id) ?? []
      const part = take.parts.map(([x, y]) => [Math.max(x, ...used.filter(([p, q]) => p < y && q > x).map(([, q]) => q)), y]).find(([x, y]) => y - x >= length)
      if (part) {
        pick = [take, part[0]]
        // Con pocas tomas se salta un poco entre trozo y trozo: seguidos no parecerían cortes.
        const skip = takes.length < 3 && part[1] - part[0] > length * 4 ? length * 0.6 : 0
        spent.set(take.item.id, [...used, take.item.kind === 'image' ? [0, 60] : [part[0], part[0] + length + skip]]) // una foto, una sola vez
      }
    }
    if (!pick) break
    const [take, x] = pick
    const before = new Set([...next.clips, ...next.overlays].map((c) => c.id))
    next = addMedia(next, [take.item], { time: a, over, main: !over })
    const added = [...next.clips, ...next.overlays].find((c) => !before.has(c.id))
    const lasts = Math.round(length * 1000) / 1000
    const begin = r2(x * 10) / 10
    next = update(next, added.id, { at: Math.round(a * 1000) / 1000, ...(take.item.kind === 'image' ? { [over ? 'duration' : 'hold']: lasts } : { in: begin, out: Math.round((begin + lasts) * 1000) / 1000, volume: sound ? 1 : 0 }) })
    count++
  }
  if (!count) throw new Error('no hay tomas lo bastante largas para ese ritmo')
  return [next, { tomas_puestas: count, hasta: r2(Math.max(...[...next.clips, ...next.overlays].map((c) => c.at + lengthOf(c)))) }]
}

/* ── Fijarse en un vídeo ya hecho ── */
/** Cómo está montado un vídeo terminado: ritmo de cortes y de habla. Lo que se ve lo mira Claude en los fotogramas. */
export async function styleOf(id, kind) {
  const notes = await notesOf(id)
  if (!notes?.cuts) throw new Error('analízalo antes con {op:"analizar", archivos:["' + id + '"]} y, si se habla, con «transcribir»')
  const edges = [0, ...notes.cuts, notes.duration]
  const shots = edges.slice(1).map((e, i) => e - edges[i]).filter((s) => s > 0.1).sort((a, b) => a - b)
  const words = notes.words ?? []
  const gaps = words.slice(1).map((w, i) => w.in - words[i].out).filter((g) => g > 0.25)
  let bpm = null
  try { const beats = await findBeats(await preview(id, kind)); bpm = Math.round((60 * (beats.length - 1)) / (beats.at(-1) - beats[0])) } catch { /* sin ritmo claro */ }
  return {
    duracion: notes.duration, planos: shots.length, plano_medio: r2(shots.reduce((a, b) => a + b, 0) / shots.length), plano_tipico: r2(shots[Math.floor(shots.length / 2)]), plano_mas_corto: r2(shots[0]), plano_mas_largo: r2(shots.at(-1)), cortes: notes.cuts,
    ...(words.length && { palabras_por_minuto: Math.round((words.length * 60) / (words.at(-1).out - words[0].in)), habla_desde: r2(words[0].in), pausa_mas_larga: r2(Math.max(0, ...gaps)) }),
    ...(bpm && { golpes_por_minuto: bpm }),
  }
}
