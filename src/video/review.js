/** Repaso de un montaje con números: ritmo, golpes de la música, huecos, tomas repetidas, volúmenes y subtítulos. No gasta nada de Claude. */
import { frozen } from './alive'
import { findBeats } from './beats'
import { notesOf, preview } from './library'
import { FORMATS, captionText, durationOf, layout, lengthOf } from './model'
import { isNest } from './nest'
import { clean } from './pick'
import { alikeGroups } from './similar'
import { sourceFrom } from './speed'
import { wordsOf } from './tasks'

const r2 = (n) => Math.round(n * 100) / 100
const middle = (l) => (l.length ? r2([...l].sort((a, b) => a - b)[l.length >> 1]) : null)
const ON = 0.07 // s de margen para dar un corte por puesto en el golpe

/** Golpes de la música, en segundos del montaje. */
async function beatsIn(project) {
  const all = []
  for (const a of project.audio) {
    if (lengthOf(a) < 6 || (await notesOf(a.media))?.words?.length) continue // corto o con voz: no es música
    try {
      const beats = await findBeats(await preview(a.media, project.media[a.media].kind))
      const speed = (sourceFrom(a, 1) - sourceFrom(a, 0)) || 1
      for (const b of beats) { const t = a.at + (b - a.in) / speed; if (t >= a.at && t <= a.at + lengthOf(a)) all.push(t) }
    } catch { /* sin ritmo claro */ }
  }
  return all.sort((a, b) => a - b)
}

/** Dónde está el corte: con transición, donde estaba antes de alargar los planos. */
const cutOf = (p) => p.start + (p.overlap ? p.clip.transition?.more?.[1] ?? p.overlap / 2 : 0)
export async function review(project) {
  const places = layout(project)
  if (!places.length) throw new Error('el montaje está vacío')
  const talk = []
  const silent = []
  const unheard = new Set() // suenan y no se sabe si se habla
  const noisy = [] // con su propio sonido debajo de una canción que manda
  const songs = project.audio.filter((a) => lengthOf(a) > 6 && !a.duck && !a.keys?.volume && (a.volume ?? 1) >= 0.5).map((a) => [a.at, a.at + lengthOf(a)])
  for (const p of places) {
    const { words, missing } = p.clip.volume === 0 || p.clip.hold ? { words: [], missing: [] } : await wordsOf(project, p.clip)
    const led = songs.some(([a, b]) => p.start >= a - 0.1 && p.end <= b + 0.1)
    if (missing.length && !led) { unheard.add(p.clip.media); continue }
    const spoken = words.some((w) => w.out > p.clip.in && w.in < p.clip.out)
    if (led && !spoken && p.clip.volume !== 0 && !p.clip.hold && project.media[p.clip.media]?.kind === 'video') noisy.push(p)
    ;(spoken ? talk : silent).push(p)
  }
  const beats = await beatsIn(project)
  const near = (t) => beats.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), Infinity)
  const cuts = silent.map(cutOf).filter((t) => t > 0.1 && beats.length && t >= beats[0] - 0.5 && t <= beats.at(-1) + 0.5)
  const off = cuts.map((t) => ({ en: r2(t), falta: r2(near(t) - t) })).filter((c) => Math.abs(c.falta) > ON)
  const gaps = []
  let end = 0
  // Lo que tapan las capas, una detrás de otra, no es un hueco.
  const over = project.overlays.map((o) => [o.at, o.at + lengthOf(o)]).sort((a, b) => a[0] - b[0])
  for (const p of places) {
    for (const [from, to] of over) if (from <= end + 0.04 && to > end && from < p.start) end = Math.min(p.start, to)
    if (p.start - end > 0.04) gaps.push([r2(end), r2(p.start)])
    end = Math.max(end, p.end)
  }
  const [w, h] = FORMATS[project.format] ?? [16, 9]
  const lying = places.filter(({ clip }) => {
    const m = project.media[clip.media]
    return h > w && m?.width > m?.height && (clip.fit === 'contain' || clip.fit === 'blur') && (clip.zoom ?? 1) < 1.5 && !clip.turn && !clip.angle
  })
  const twice = []
  const small = (i) => i.size !== undefined && i.size < 0.7 // en un collage o en una esquina no cuenta como repetir
  const used = [...project.clips, ...project.overlays].filter((i) => !small(i) && i.out > i.in && !i.hold && !isNest(project, i))
  for (const [n, a] of used.entries()) for (const b of used.slice(n + 1)) if (a.media === b.media && Math.min(a.out, b.out) - Math.max(a.in, b.in) > 0.2 && Math.abs(a.at - b.at) > 0.1) twice.push({ archivo: project.media[a.media].name, en: [r2(a.at), r2(b.at)] })
  const seen = [...project.clips, ...project.overlays].filter((i) => !small(i) && ['video', 'image'].includes(project.media[i.media]?.kind))
  const alike = (await alikeGroups(seen.map((i) => i.media))).map((ids) => ids.map((id) => ({ archivo: project.media[id].name, en: r2(Math.min(...seen.filter((i) => i.media === id).map((i) => i.at))) })))
  // Trozos a oscuras, tapados o barridos que han acabado dentro, y desde dónde se vería bien esa misma toma.
  const dark = []
  for (const { clip, start } of places) {
    const notes = clip.hold || isNest(project, clip) ? null : await notesOf(clip.media)
    if (!notes?.bad?.length) continue
    const lost = notes.bad.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, clip.out) - Math.max(a, clip.in)), 0)
    if (lost < 0.3 && lost < (clip.out - clip.in) * 0.4) continue
    const good = clean([[0, notes.duration]], notes.bad).find(([a, b]) => b - a >= clip.out - clip.in)
    dark.push({ id: clip.id, en: r2(start), ...(good ? { se_ve_bien_desde: r2(good[0]) } : { nota: 'ningún trozo suyo se ve bien: cambia la toma' }) })
  }
  // Cuánto pasa en pantalla además de los cortes.
  const photos = frozen(project)
  const joints = places.filter((p, i) => i && (p.overlap || Math.abs(p.start - places[i - 1].end) < 0.05))
  const crossed = joints.filter((p) => p.clip.transition)
  const flat = project.texts.filter((t) => t.duration > 0.5 && !t.enter && !t.keys && !t.loop && t.shape !== 'doodle')
  const events = [...crossed.map((p) => p.start), ...project.overlays.map((o) => o.at), ...project.texts.map((t) => t.at), ...project.effects.filter((e) => !['adjust', 'filter', 'zone'].includes(e.type) && e.duration < 8).map((e) => e.at), ...places.filter((p) => p.clip.matte || p.clip.cutout || p.clip.mask || p.clip.fx?.length || p.clip.curve || p.clip.keys || p.clip.stop).map((p) => p.start)].sort((a, b) => a - b)
  const calm = []
  for (const [i, t] of [0, ...events].entries()) { const to = events[i] ?? durationOf(project); if (to - t > 12) calm.push([r2(t), r2(to)]) }
  const showy = project.style === 'espectacular'
  // Lo que se recuerda: animaciones, pegatinas, collages, congelados, efectos, rampas. Un rótulo o una transición no bastan.
  const stars = [
    ...[...places.map((p) => [p.clip, p.start, p.end]), ...project.overlays.map((o) => [o, o.at, o.at + lengthOf(o)])].filter(([i]) => project.media[i.media]?.code || i.hold && i.fx || i.stop || i.edge || i.matte || i.cutout || i.mask || i.curve || i.fx?.length || i.border).map(([, a, b]) => [a, b]),
    ...project.effects.filter((e) => !['adjust', 'filter', 'zone'].includes(e.type) && e.duration < 8).map((e) => [e.at, e.at + e.duration]),
    ...project.texts.filter((t) => t.window || t.behind || t.shape === 'doodle').map((t) => [t.at, t.at + t.duration]),
  ].sort((a, b) => a[0] - b[0])
  const plain = []
  let until = 0
  for (const [a, b] of [...stars, [durationOf(project), Infinity]]) { if (a - until > 7) plain.push([r2(until), r2(a)]); until = Math.max(until, b) }
  const lacks = [
    photos.length && `${photos.length} ${photos.length === 1 ? 'foto está quieta' : 'fotos están quietas'}: {op:"mover_fotos"}`,
    flat.length && `${flat.length} ${flat.length === 1 ? 'texto aparece' : 'textos aparecen'} sin animación`,
    showy && joints.length > 5 && crossed.length < joints.length / 5 && `solo ${crossed.length} de ${joints.length} uniones llevan transición`,
    showy && plain.length && `de ${plain.map(([a, b]) => `${a} a ${b} s`).join(', de ')} no hay ningún momento estrella: solo planos, rótulos y transiciones. Mete ahí uno distinto de los demás`,
    showy && calm.length && 'hay tramos largos en los que solo hay cortes: mete ahí un momento estrella',
  ].filter(Boolean)
  const vida = { fotos_quietas: photos.length, ...(photos.length && { cuales: photos.slice(0, 20).map((p) => p.id) }), transiciones: `${crossed.length} de ${joints.length}`, textos_sin_animar: flat.length, sucesos: events.length, tramos_solo_con_cortes: calm.slice(0, 12), ...(lacks.length && { le_falta: lacks }) }
  const zoomed = talk.map((p) => (p.clip.zoom ?? 1) > 1.02)
  const music = project.audio.filter((a) => lengthOf(a) > 6).map((a) => ({ audio: project.media[a.media].name, en: r2(a.at), volumen: r2(a.volume ?? 1), con_voz: talk.some((p) => p.start < a.at + lengthOf(a) && p.end > a.at), ...(a.duck && { baja_con_la_voz: true }), ...(a.keys?.volume && { con_claves: true }) }))
  const lengths = (list) => ({ cuantos: list.length, mediana: middle(list.map((p) => p.end - p.start)), mas_corto: r2(Math.min(...list.map((p) => p.end - p.start))), mas_largo: r2(Math.max(...list.map((p) => p.end - p.start))) })
  return {
    duracion: r2(durationOf(project)), vida,
    ...(talk.length && { hablado: { ...lengths(talk), con_zoom: zoomed.filter(Boolean).length, zooms_seguidos: zoomed.filter((z, i) => z && zoomed[i - 1]).length } }),
    ...(silent.length && { sin_habla: { ...lengths(silent), duraciones: silent.map((p) => r2(p.end - p.start)).slice(0, 80) } }),
    ...(cuts.length && { cortes_en_el_golpe: `${Math.round((100 * (cuts.length - off.length)) / cuts.length)} %`, ...(off.length && { fuera_del_golpe: off.slice(0, 25) }) }),
    ...(unheard.size && { sin_transcribir: [...unheard].map((m) => project.media[m].name), aviso: 'Transcríbelos y repite: de esos clips no se sabe si se habla.' }),
    ...(noisy.length && { suenan_bajo_la_cancion: { cuantos: noisy.length, clips: noisy.map((p) => p.clip.id), nota: 'Llevan el ruido de la cámara debajo de la música. Si no se quiere oír, {op:"cambiar", ids:[…] o "clips", valores:{volume:0}}.' } }),
    ...(lying.length && { horizontales_con_negro: lying.map((p) => ({ id: p.clip.id, en: r2(p.start) })), aviso_horizontales: 'Un plano horizontal suelto en un vídeo vertical, con negro arriba y abajo, no tiene sentido. Cámbialo por uno vertical o, si es imprescindible, valores:{fit:"cover"}, que llena la pantalla.' }),
    ...(dark.length && { planos_que_no_se_ven: dark }), huecos_negros: gaps, tomas_repetidas: twice.slice(0, 20), ...(alike.length && !talk.length && { tomas_parecidas: alike, aviso_parecidas: 'Enseñan casi lo mismo. Deja la mejor de cada grupo, salvo que sean trozos de una misma acción.' }), musica: music,
    ...(project.captions.length && { subtitulos: { cuantos: project.captions.length, dura_mediana: middle(project.captions.map((c) => c.duration)), palabras_mediana: middle(project.captions.map((c) => c.words.length)), mas_largo: Math.max(...project.captions.map((c) => captionText(c).length)) } }),
    nota: 'Compara cada cifra con la guía de su estilo. Un hueco negro o una toma repetida pueden ser queridos; un corte sin habla fuera del golpe casi nunca.',
  }
}
