/** Lo que hace Pedrito además de tocar el montaje: escuchar, leer, dibujar, buscar sonidos, exportar… Va de una en una, sin otras operaciones. */
import { renderAnimation, saveAnimation } from './animation'
import { phrases } from './catalog'
import { disk, DiskFile, diskExport, isMade } from './disk'
import { balance, exportStill, exportVideo, hearMix } from './exporter'
import { gallery, looksLike, takeSound } from './gallery'
import { keepLast, searchStock, stockOf, stockTag, takeStock } from './stock'
import { hitTimes } from './hits'
import { ADJUST } from './look'
import { importFiles, notesOf, original } from './library'
import { hushJoints, soundJoints } from './jointSound'
import { freeze, layout, lengthOf, newId, frameSize, FORMATS, sourceAt, addCaptions, addEffect, addMedia, clipsEnd, durationOf, find, importMedia, placeOf, slice, update, usedMedia, LENS, ZONE } from './model'
import { anglesOf, lineUp, makeMulticam } from './multicam'
import { COLLAGES, deepen, paper, pile } from './alive'
import { textOf } from './papers'
import { ANIMATION_GUIDE, animationOf, bring, operate, placeAnimation } from './remote'
import { replicate } from './replica'
import { review } from './review'
import { addFolder, foldersOf, putIn } from './shelf'
import { captionsOf, speak, VOICES } from './speak'
import { createProject, renameProject } from './store'
import { addLessons, guideFor, loadStyles, saveStyle, styleOfProject, STYLES } from './styles'
import { styleOf, sync, wordsIn, wordsOf } from './tasks'
import { covers, cutClip, isPhoto, maskAt, matteState, newMatte, tryMark } from './matte'
import { frameOf, originalOf } from './frame'
import { followMask, followSpot, followZone } from './zone'
import { coverWords, matching } from './bleep'
import { makeShort } from './shorts'
import { chooseTakes, whyLeft } from './pick'

const r2 = (n) => Math.round(n * 100) / 100
const r3 = (n) => Math.round(n * 1000) / 1000
/** Centro de un recorte de 256 × 256 dado por tramos, qué parte ocupa y su alto: [x, y, parte, alto]. */
function boxOfMask(runs) {
  let [i, on, count, x, y, top, bottom] = [0, false, 0, 0, 0, 256, 0]
  for (const n of runs ?? []) { if (on) for (let k = i; k < i + n; k++) { x += k % 256; y += k >> 8; count++; top = Math.min(top, k >> 8); bottom = Math.max(bottom, k >> 8) } i += n; on = !on }
  return [x / count / 256, y / count / 256, count / 65536, (bottom - top) / 256]
}
const newer = () => { if ((disk?.version ?? 0) < 8) throw new Error('para esto hace falta la última versión de Editeitor: pide al usuario que lo cierre y lo vuelva a abrir') }
const clean = (name) => String(name ?? '').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80)

/** Los archivos `ids` que aún no estén en el proyecto, abiertos. */
async function ready(live, ids) {
  const fresh = ids.filter((id) => !live.current.project.media[id]).map((id) => live.current.files.find((f) => f.id === id) ?? (() => { throw new Error(`no hay ningún archivo «${id}»`) })())
  return importFiles(fresh.map(({ file }) => ({ file })))
}

let exporting = false

/** ctx: { live, say, signal, done(before, after) }. `live.current` tiene el proyecto, los archivos y las herramientas del editor. */
export const SOLO = {
  async sincronizar({ videos, audios }, { live, say }) {
    const all = live.current.files
    const pick = (ids, kind) => (ids ? ids.map((id) => all.find((f) => f.id === id) ?? (() => { throw new Error(`no hay ningún archivo «${id}»`) })()) : all.filter((f) => f.kind === kind && !isMade(f.file))).map((f) => ({ id: f.id, kind: f.kind, name: f.file.name }))
    const [v, a] = [pick(videos, 'video'), pick(audios, 'audio')]
    if (!v.length || !a.length) throw new Error('hacen falta vídeos y audios')
    return sync(v, a, (text, p) => say(`${text} · ${Math.round(p * 100)} %`))
  },

  async multicamara({ videos, audios, tiempo }, { live, say, done }) {
    if (!Array.isArray(videos) || videos.length < 2 || videos.length > 9) throw new Error('faltan «videos»: de 2 a 9 ids de cámaras que grabaran a la vez')
    const items = await ready(live, [...videos, ...(audios ?? [])])
    const before = live.current.project
    const base = importMedia(before, items)
    const as = (id) => ({ id, kind: base.media[id].kind, name: base.media[id].name })
    const found = await lineUp(base, videos.map(as), (audios ?? []).map(as), (text, p) => say(`${text} · ${Math.round(p * 100)} %`))
    let made = null
    const after = live.current.edit((p) => { const [next, id] = makeMulticam(importMedia(p, items), found, tiempo ?? clipsEnd(p)); made = id; return next })
    return { id: made, camaras: anglesOf(after, find(after, made).item).map(({ n, name }) => ({ camara: n, nombre: name })), ...(found.lost.length && { fuera: found.lost.map((v) => v.name) }), ...done(before, after) }
  },
  async replicar({ archivo, tomas, sonido = true, color = true }, { live, say, done }) {
    const all = live.current.files.filter((f) => f.kind === 'video' && f.id !== archivo && !isMade(f.file)).map((f) => f.id)
    const chosen = tomas ?? all
    const items = await ready(live, [archivo, ...chosen])
    const before = live.current.project
    const base = importMedia(before, items)
    const get = (id) => ({ id, ...base.media[id] })
    const [next, report] = await replicate(base, get(archivo), chosen.map(get), { sound: Boolean(sonido), color: Boolean(color), onProgress: (text, p) => say(`${text} · ${Math.round(p * 100)} %`) })
    return { resultado: report, nota: 'Compara ahora los dos con ver_fotogramas y copia textos, zooms, transiciones y efectos.', ...done(before, live.current.edit(() => next)) }
  },
  async tapar({ tiempo, duracion = 3, x, y, size = 0.15, alto, forma = 'oval', modo = 'blur', seguir = true, id }, { live, say, done }) {
    const before = live.current.project
    let [next, key] = [before, id]
    if (id) { if (find(before, id)?.item.type !== 'zone') throw new Error(`«${id}» no es una zona tapada`) } else {
      for (const [name, v] of Object.entries({ tiempo, x, y })) if (!Number.isFinite(v)) throw new Error(`falta «${name}»`)
      if (!['oval', 'box'].includes(forma) || !['blur', 'pixel', 'solid'].includes(modo)) throw new Error('«forma» es oval o box; «modo», blur, pixel o solid')
      ;[next, key] = addEffect(before, 'zone', tiempo, { ...ZONE, x, y, size, tall: alto ?? (forma === 'box' ? 0.3 : 1.25), shape: forma, look: modo, duration: Math.max(0.1, duracion) })
    }
    let lost = null
    if (seguir) [next, lost] = await followZone(next, key, tiempo ?? find(next, key).item.at, (p) => say(`Siguiendo la zona · ${Math.round(p * 100)} %`))
    return { id: key, ...(lost !== null && { perdida_en: r2(lost), nota: 'Desde ahí no la sigue: corta la zona en ese punto o pon otra.' }), ...done(before, live.current.edit(() => next)) }
  },
  async pegar({ id, tiempo, x, y, size = 0.12, alto = 1, crecer = false }, { live, say, done }) {
    const before = live.current.project
    const list = find(before, id)?.list
    if (list !== 'texts' && list !== 'overlays') throw new Error(`«${id}» no es un texto, un dibujo ni una capa`)
    for (const [name, v] of Object.entries({ tiempo, x, y })) if (!Number.isFinite(v)) throw new Error(`falta «${name}»`)
    const [next, lost] = await followSpot(before, id, { x, y, size, tall: alto }, tiempo, Boolean(crecer), (p) => say(`Siguiendo · ${Math.round(p * 100)} %`))
    return { ...(lost !== null && { perdido_en: r2(lost), nota: 'Ahí se deja de ver. El elemento dura solo mientras se ve lo que sigue: mira su «at» y su «fin».' }), ...done(before, live.current.edit(() => next)) }
  },
  async lupa({ tiempo, duracion = 2, x, y, size = 0.35, aumento = 0.4, forma = 'oval', color = '#ffffff', seguir = false }, { live, say, done }) {
    for (const [name, v] of Object.entries({ tiempo, x, y })) if (!Number.isFinite(v)) throw new Error(`falta «${name}»`)
    const before = live.current.project
    let [next, id] = addEffect(before, 'zone', tiempo, { ...LENS, x, y, size, amount: Math.min(1, Math.max(0, aumento)), shape: forma === 'box' ? 'box' : 'oval', fill: color, duration: Math.max(0.1, duracion) })
    if (seguir) [next] = await followZone(next, id, tiempo, (p) => say(`Siguiendo · ${Math.round(p * 100)} %`))
    return { id, ...done(before, live.current.edit(() => next)) }
  },
  async tapar_palabras({ palabras, tramos, como = 'pitido' }, { live, done }) {
    if (!['pitido', 'silencio'].includes(como)) throw new Error('«como» es pitido o silencio')
    const before = live.current.project
    let spots = []
    if (Array.isArray(tramos)) spots = tramos.map(({ id, inicio, fin }) => { if (!find(before, id) || !(fin > inicio)) throw new Error('«tramos» es [{id, inicio, fin}, …]'); return { id, in: inicio, out: fin } })
    else {
      if (!palabras?.length) throw new Error('faltan «palabras» o «tramos»')
      const { words, missing } = await wordsIn(before, [...before.clips, ...before.overlays, ...before.audio].filter((i) => i.in !== undefined && !i.hold && i.volume !== 0 && ['video', 'audio', 'nest'].includes(before.media[i.media]?.kind)))
      spots = matching(words, palabras.map(String)).map((w) => ({ id: w.item.id, in: w.in, out: w.out }))
      if (!spots.length) throw new Error(missing.length ? 'no están entre lo que se ha transcrito: transcribe antes los archivos que faltan' : 'nadie dice eso en el montaje')
    }
    const put = await coverWords(before, live.current.folder, spots, como === 'pitido')
    return { tapadas: spots.length, ...done(before, live.current.edit(put)) }
  },
  async corto({ desde, hasta, nombre, formato = '9:16' }, { live, say }) {
    if (!(hasta > desde)) throw new Error('faltan «desde» y «hasta»')
    if (!Object.hasOwn(FORMATS, formato)) throw new Error(`«formato» es ${Object.keys(FORMATS).join(', ')}`)
    const made = await makeShort(live.current.project, { from: desde, to: hasta, name: clean(nombre) || 'Corto', format: formato, folder: live.current.folder }, (p) => say(`Encuadrando · ${Math.round(p * 100)} %`))
    return { ...made, nota: 'Está en un proyecto nuevo. Ábrelo con abrir_proyecto y míralo: con varias personas puede haber encuadrado a la que no es (se arregla con claves en x).' }
  },
  async seguir_mascara({ id, tiempo }, { live, say, done }) {
    const before = live.current.project
    const place = placeOf(before, id)
    if (!place?.clip.mask) throw new Error(`«${id}» no tiene máscara`)
    const [next, lost] = await followMask(before, id, tiempo ?? place.start, (p) => say(`Siguiendo con la máscara · ${Math.round(p * 100)} %`))
    return { ...(lost !== null && { perdida_en: r2(lost), nota: 'Desde ahí no la sigue: pon claves a mano.' }), ...done(before, live.current.edit(() => next)) }
  },
  /** `puntos`: [[x, y, sí], …] sobre el fotograma del montaje en `tiempo`. Sin puntos ni recuadro, todas las personas. */
  async recortar({ id, tiempo, puntos = [], recuadro, parte = false, corregir = false, color: inner, fondo: outer }, { live, say, signal, done }) {
    // {contrast: 0.1} a secas también vale: son valores de color.
    const [color, fondo] = [inner, outer].map((v) => (v && typeof v === 'object' && Object.keys(v).length && Object.keys(v).every((k) => ADJUST.some((a) => a.id === k)) ? { color: v } : v))
    const before = live.current.project
    const place = placeOf(before, id)
    const media = place && before.media[place.clip.media]
    if (media?.kind !== 'video' && !isPhoto(media)) throw new Error(`«${id}» no es un vídeo ni una foto`)
    const time = Math.max(place.start, Math.min(tiempo ?? place.start + 0.02, place.end - 0.04))
    const at = isPhoto(media) ? 0 : place.clip.hold ? place.clip.in : sourceAt(place, time)
    const [a, b] = FORMATS[before.format]
    const box = frameOf(before, id, time)
    const inside = (x, y) => { if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) throw new Error('los puntos van de 0 a 1'); return originalOf(box, x, y, a / b).map((v) => Math.min(1, Math.max(0, v))) }
    const points = puntos.map(([x, y, yes = 1]) => [...inside(x, y), yes ? 1 : 0])
    const corners = recuadro && [inside(recuadro[0], recuadro[1]), inside(recuadro[2], recuadro[3])]
    const frame = corners && [0, 1].map((i) => Math.min(corners[0][i], corners[1][i])).concat([0, 1].map((i) => Math.max(corners[0][i], corners[1][i])))
    let marks = []
    if (points.length || frame) {
      say('Mirando el fotograma')
      if (corregir && !(matteState(place.clip) === 'ready' && covers(place.clip))) throw new Error('no hay un recorte que corregir')
      const { mask } = await tryMark(place.clip, media, at, { points, box: frame || null, prior: corregir ? await maskAt(place.clip, at) : null, whole: !parte })
      marks = [...(corregir ? place.clip.matte.marks ?? [] : []).filter((m) => Math.abs(m.t - at) > 0.02), { t: at, mask }]
    }
    const clip = { ...place.clip, matte: newMatte(place.clip, media, marks) }
    const { color: tone, filter, lut, grade } = clip
    const person = color || fondo ? { ...(clip.person ?? JSON.parse(JSON.stringify({ color: tone, filter, lut, grade }))), ...color } : clip.person
    const paint = (project) => (color || fondo ? operate(project, [{ op: 'cambiar', id, valores: { ...fondo, person } }], live.current.files) : project)
    await paint(before) // si algún valor no vale, mejor saberlo antes de empezar
    await cutClip(clip, media, say, signal)
    const now = live.current.project
    if (!find(now, id)) throw new Error('el usuario ha quitado ese clip')
    const next = await paint(update(now, id, { matte: clip.matte, person }))
    return { nota: 'Comprueba el borde con ver_fotogramas en dos o tres instantes. Si se cuela algo o falta, corrígelo ahí con corregir:true y un punto.', ...done(now, live.current.edit(() => next)) }
  },
  async collage({ archivos, tiempo = 0, cada, hasta, aspecto = 'polaroid', papel, destacar = true }, { live, done }) {
    if (!Array.isArray(archivos) || archivos.length < 2 || archivos.length > 20) throw new Error('«archivos» son de 2 a 20')
    if (!Object.hasOwn(COLLAGES, aspecto)) throw new Error(`«aspecto» es uno de: ${Object.keys(COLLAGES).join(', ')}`)
    if (!(tiempo >= 0)) throw new Error('«tiempo» son segundos')
    if (!(cada >= 0.05 && cada <= 10)) throw new Error('falta «cada», los segundos entre una y otra')
    const least = tiempo + cada * (archivos.length - 1) + 0.6
    if (!(hasta >= least)) throw new Error(`«hasta» tiene que ser al menos ${r2(least)}: la última necesita verse un momento`)
    if (papel !== undefined && !/^#[0-9a-f]{6}$/i.test(papel)) throw new Error('«papel» es un color: "#rrggbb"')
    const before = live.current.project
    const pieces = []
    for (const id of archivos) pieces.push(await bring(before, id, live.current.files))
    if (pieces.some((p) => p.kind !== 'image' && p.kind !== 'video')) throw new Error('solo fotos y vídeos')
    let sheet
    if (papel) {
      const { width, height } = frameSize(before.format, 1080)
      const data = new Uint8Array(await (await paper(papel, width, height)).arrayBuffer())
      const name = `Papel ${papel.slice(1)}.jpg`
      ;[sheet] = await importFiles([{ file: disk ? new DiskFile(await disk.saveFile(live.current.folder, name, data)) : new File([data], name, { type: 'image/jpeg' }) }])
    }
    return done(before, live.current.edit((p) => pile(p, pieces, { start: tiempo, every: cada, until: hasta, look: aspecto, sheet, hero: destacar, seed: Math.round(tiempo * 10) + archivos.length })[0]))
  },
  /** Congela un gesto y convierte a quien lo hace en una pegatina sobre un fondo de otro color. */
  async presentar({ tiempo, segundos = 1.2, recuadro, borde = '#ffffff', fondo, stop = 8 }, { live, say, signal, done }) {
    const before = live.current.project
    const spot = layout(before).findLast((p) => tiempo >= p.start && tiempo < p.end)
    if (!spot) throw new Error('falta «tiempo»: el segundo del gesto, dentro de un plano de la pista principal')
    const list = fondo ?? [{ type: 'duotone', inks: ['#14213d', '#f5edd9'] }]
    const frozen = freeze(before, tiempo, Math.min(6, Math.max(0.3, Number(segundos) || 1.2)), true)
    const still = frozen.clips.find((c) => c.hold && !before.clips.includes(c) && Math.abs(c.at - tiempo) < 0.01)
    if (!still) throw new Error('ahí no se puede congelar')
    // El mismo fotograma, sin nada encima.
    const alone = { ...frozen, clips: [{ ...still, at: 0, transition: undefined }], overlays: [], texts: [], captions: [], effects: [], audio: [] }
    const data = new Uint8Array(await (await exportStill(alone, 0)).arrayBuffer())
    const name = `Fotograma ${r2(tiempo)} s.png`
    const [photo] = await importFiles([{ file: disk ? new DiskFile(await disk.saveFile(live.current.folder, name, data)) : new File([data], name, { type: 'image/png' }) }])
    const { id: file, ...media } = photo
    let marks = []
    if (recuadro) {
      const { mask } = await tryMark({ media: file }, media, 0, { points: [], box: recuadro.map((v) => Math.min(1, Math.max(0, Number(v)))), prior: null, whole: true })
      marks = [{ t: 0, mask }]
    }
    const matte = newMatte({ in: 0, out: 0 }, media, marks)
    await cutClip({ media: file, matte }, media, say, signal)
    const [cx, cy, part, tall] = boxOfMask(await maskAt({ media: file, matte }, 0))
    if (!(part > 0.012)) throw new Error(recuadro ? 'dentro de ese recuadro solo sale un trocito: mira ese segundo con ver_fotogramas y ajústalo para que entre la persona entera' : 'no he encontrado a nadie ahí: di dónde está con «recuadro»')
    // Crece desde su centro: así tapa a la persona que queda en el fondo. Si está lejos, más.
    const scale = r3(Math.min(1.6, Math.max(1.1, 0.7 / tall)))
    const sticker = { id: newId(), media: file, at: still.at, duration: still.hold, x: r3(cx + (0.5 - cx) * scale), y: r3(cy + (0.5 - cy) * scale), size: scale, matte, edge: { color: borde, width: 0.012 }, shade: 0.45, ...(stop && { stop }), enter: { type: 'slam', duration: 0.14 }, track: 1 + Math.max(-1, ...before.overlays.filter((o) => o.at < still.at + still.hold && o.at + lengthOf(o) > still.at).map((o) => o.track ?? 0)) }
    const now = live.current.project
    if (now !== before && !layout(now).some((p) => p.clip.id === spot.clip.id)) throw new Error('el usuario ha quitado ese plano')
    const after = live.current.edit((p) => {
      const base = p === before ? frozen : freeze(p, tiempo, segundos, true)
      const held = base.clips.find((c) => c.hold && Math.abs(c.at - still.at) < 0.01) ?? still
      return { ...update(base, held.id, { fx: list }), media: { ...base.media, [file]: media }, overlays: [...base.overlays, sticker] }
    })
    return { pegatina: sticker.id, fondo: still.id, centro: [r2(cx), r2(cy)], nota: 'Ponle su nombre o una palabra, grande, y un clic de cámara. Mírala con ver_fotogramas.', ...done(now, after) }
  },
  /** Cada efecto, a la altura justa de lo que suena debajo. */
  async mezclar({ destaca = 3.5, ids }, { live, signal, done }) {
    if (!(destaca >= 0.5 && destaca <= 10)) throw new Error('«destaca» son dB, de 0.5 a 10')
    const before = live.current.project
    const volumes = new Map((await balance(before, destaca, signal)).filter(([id]) => !ids || ids.includes(id)))
    return { volumenes: Object.fromEntries(volumes), ...done(before, live.current.edit((p) => ({ ...p, audio: p.audio.map((a) => (volumes.has(a.id) ? { ...a, volume: volumes.get(a.id) } : a)) }))) }
  },
  /** Cómo queda la mezcla: qué tapa a qué. */
  async escuchar(_, { live, signal }) { return hearMix(live.current.project, signal) },
  async profundidad({ id, fuerza = 1, pegatina = false, recuadro }, { live, say, signal, done }) {
    const before = live.current.project
    const place = placeOf(before, id)
    const media = place && before.media[place.clip.media]
    if (!isPhoto(media)) throw new Error(`«${id}» no es una foto`)
    const after = before.clips[before.clips.indexOf(place.clip) + 1]
    if (place.clip.transition || (after?.transition && after.at < place.end)) throw new Error('esa foto entra o sale con una transición, y la persona, que va en otra capa, no la seguiría: quítala o elige otra foto')
    let marks = []
    if (recuadro) {
      const [a, b] = FORMATS[before.format]
      const box = frameOf(before, id, place.start + 0.02)
      const corners = [[recuadro[0], recuadro[1]], [recuadro[2], recuadro[3]]].map(([x, y]) => originalOf(box, x, y, a / b).map((v) => Math.min(1, Math.max(0, v))))
      const { mask } = await tryMark(place.clip, media, 0, { points: [], box: [...corners[0], ...corners[1]], prior: null, whole: true })
      marks = [{ t: 0, mask }]
    }
    const clip = { ...place.clip, matte: newMatte(place.clip, media, marks) }
    await cutClip(clip, media, say, signal)
    const now = live.current.project
    if (!find(now, id)) throw new Error('el usuario ha quitado esa foto')
    return { nota: 'Mírala con ver_fotogramas al principio y al final.', ...done(now, live.current.edit((p) => deepen(p, id, clip.matte, { sticker: pegatina, force: Math.min(2, Math.max(0.3, Number(fuerza) || 1)) })[0])) }
  },
  async leer_en_voz_alta({ texto, voz = 'alba', velocidad = 1, idioma = 'es', tiempo = 0, subtitulos = false }, { live, say, done }) {
    if (typeof texto !== 'string' || !texto.trim()) throw new Error('falta «texto»')
    if (!VOICES.some((v) => v.id === voz)) throw new Error(`«voz» es una de: ${VOICES.map((v) => v.id).join(', ')}`)
    const { file, lines } = await speak(texto, { voice: voz, speed: Math.min(1.5, Math.max(0.7, velocidad)), language: idioma }, live.current.folder, say)
    const items = await importFiles([{ file }])
    const before = live.current.project
    let key = null
    const after = live.current.edit((p) => { const next = addMedia(p, items, { time: tiempo }); key = next.audio.at(-1).id; return subtitulos ? addCaptions(next, captionsOf(lines, tiempo)) : next })
    return { id: key, archivo: items[0].id, frases: lines.map((l) => [r2(tiempo + l.from), r2(tiempo + l.to), l.text]), ...done(before, after) }
  },

  async animacion(o, { live, say, done }) {
    const wanted = animationOf(live.current.project, o)
    const title = clean(o.nombre) || 'Animación'
    const made = await renderAnimation({ ...wanted, onProgress: (p) => say(`Dibujando «${title}» · ${Math.round(p * 100)} %`) })
    const [item] = await importFiles([{ file: await saveAnimation(made, live.current.folder, title) }])
    const before = live.current.project
    const next = await placeAnimation(before, { ...item, code: wanted.code }, o)
    return { archivo: item.id, ...done(before, live.current.edit(() => next)) }
  },
  async leer_animacion({ archivo }, { live }) {
    const media = live.current.project.media[archivo]
    if (!media?.code) throw new Error('ese archivo no es una animación')
    return { codigo: media.code }
  },

  async leer_guion({ archivo }, { live }) {
    newer()
    if (!live.current.folder) throw new Error('el proyecto no tiene carpeta')
    const papers = await disk.docs(live.current.folder)
    if (!papers.length) return { documentos: [], nota: 'No hay documentos de Word ni de texto en la carpeta del proyecto.' }
    const chosen = archivo ? papers.find((p) => p.name === archivo || p.name.toLowerCase().includes(String(archivo).toLowerCase())) : papers.length === 1 ? papers[0] : null
    if (!chosen) return { documentos: papers.map((p) => p.name), nota: 'Hay varios. Pide uno con «archivo»: suele ser el que se llama guion o como el vídeo.' }
    const text = await textOf(new DiskFile(chosen))
    return { documento: chosen.name, texto: text.slice(0, 60000), ...(text.length > 60000 && { nota: 'Solo se da el principio: es muy largo.' }), ...(papers.length > 1 && { otros: papers.filter((p) => p !== chosen).map((p) => p.name) }) }
  },
  async ver_carpeta({ ruta }) {
    newer()
    return disk.browse(ruta ?? null)
  },
  async traer({ rutas }, { live, done }) {
    newer()
    if (!Array.isArray(rutas) || !rutas.length || rutas.length > 100) throw new Error('falta «rutas»')
    const items = await importFiles((await disk.open(rutas)).map((f) => ({ file: new DiskFile(f) })))
    const before = live.current.project
    done(before, live.current.edit((p) => importMedia(p, items)))
    return { archivos: items.map((i) => ({ id: i.id, nombre: i.name, tipo: i.kind, duracion: i.duration })) }
  },
  async repasar(_, { live }) { return review(live.current.project) },
  async estilo_pedro({ estilo }, { live }) {
    if (estilo !== undefined && !STYLES.some((s) => s.id === estilo)) throw new Error(`«estilo» es uno de: ${STYLES.map((s) => s.id).join(', ')}`)
    if (estilo) live.current.editRoot((p) => ({ ...p, style: estilo }))
    const id = estilo ?? styleOfProject(live.current.project, live.current.folder)
    const all = await loadStyles()
    return id ? guideFor(all.find((s) => s.id === id)) : { estilos: all.map(guideFor) }
  },
  async aprender({ estilo, lecciones }) {
    const style = (await loadStyles()).find((s) => s.id === estilo)
    if (!style) throw new Error(`«estilo» es uno de: ${STYLES.map((s) => s.id).join(', ')}`)
    if (!Array.isArray(lecciones) || lecciones.length > 6) throw new Error('«lecciones»: de 0 a 6, [{ texto, id? }]')
    const next = addLessons(style, lecciones)
    if (lecciones.length) await saveStyle(next)
    return { apuntadas: lecciones.length }
  },
  async estilo({ archivo }, { live }) {
    const file = live.current.files.find((f) => f.id === archivo)
    if (!file) throw new Error(`no hay ningún archivo «${archivo}»`)
    return styleOf(file.id, file.kind)
  },
  async leer_habla({ id, palabras }, { live }) {
    const file = live.current.files.find((f) => f.id === id)
    if (file) {
      const words = (await notesOf(id))?.words
      if (!words) throw new Error(`falta transcribir: ${file.file?.name ?? id}`)
      return { segundos_del_original: true, ...(palabras ? { palabras: words.map((w) => [r2(w.in), r2(w.out), w.w]) } : { frases: phrases(words) }) }
    }
    const { item } = find(live.current.project, id) ?? {}
    if (!item?.media) throw new Error(`no existe «${id}»`)
    const { words, missing } = await wordsOf(live.current.project, item)
    if (missing.length) throw new Error(`falta transcribir: ${missing.join(', ')}`)
    const inside = words.filter((w) => w.out > item.in && w.in < item.out)
    return { segundos_del_original: true, ...(palabras ? { palabras: inside.map((w) => [r2(w.in), r2(w.out), w.w]) } : { frases: phrases(inside) }) }
  },

  elegir_tomas: async ({ cuantas, incluir = [], excluir = [], fotos = false }, { live }) => {
    const { chosen, left } = await chooseTakes(live.current.files, live.current.project.format, { count: cuantas > 0 ? Math.round(cuantas) : undefined, photos: Boolean(fotos), keep: incluir, drop: excluir })
    if (!chosen.length) throw new Error('no hay tomas analizadas: usa antes {op:"analizar"}')
    return { elegidas: chosen.map((f) => ({ id: f.id, nombre: f.file.name })), fuera: whyLeft(left) }
  },
  golpes: async ({ desde = 0, hasta = Infinity }, { live }) => {
    const { pulso, tresillo, fuertes, ...rest } = await hitTimes(live.current.project, desde, hasta)
    // Una canción entera son cientos de números: enteros solo si se pide un tramo.
    const long = pulso.length > 48
    const strong = long ? [...fuertes].sort((a, b) => b.force - a.force).slice(0, 32).sort((a, b) => a.at - b.at) : fuertes
    return { ...rest, fuertes: strong.map((h) => [h.at, h.force]), ...(!long && { pulso, tresillo }), nota: `sube: segundos en que la canción gana fuerza (guarda ahí lo mejor); baja: en que se calma. fuertes: [segundo, fuerza de 0 a 1].${long ? ' Solo los 32 más fuertes; para verlos todos, el pulso y el tresillo, pide un tramo con desde y hasta.' : ''}` }
  },
  guia_animacion: async () => ({ guia: ANIMATION_GUIDE }),
  async sonar_transiciones({ ids, quitar }, { live, done }) {
    const before = live.current.project
    if (quitar) return done(before, live.current.edit((p) => hushJoints(p, ids)))
    const { count, put } = await soundJoints(before, live.current.folder, ids)
    if (!count) throw new Error('no hay transiciones que lleven sonido (los fundidos y morph van en silencio)')
    return done(before, live.current.edit(put))
  },
  async galeria({ tipo = 'efectos', buscar, grupo }) {
    const list = (await gallery())[tipo === 'musica' ? 'musica' : 'efectos']
    const groups = {}
    for (const s of list) groups[s.g] = (groups[s.g] ?? 0) + 1
    if (!buscar && !grupo) return { grupos: groups, nota: 'Pide con «buscar» o «grupo» para ver los sonidos.' }
    const found = list.filter((s) => (!grupo || s.g === grupo) && (!buscar || looksLike(s, buscar)))
    return { sonidos: found.slice(0, 80).map((s) => ({ galeria: s.f, nombre: s.n, grupo: s.g, duracion: s.d, ...(s.bpm && { golpes_por_minuto: s.bpm, ritmo_marcado: s.pulso, fuerza: s.fuerza }) })), total: found.length, ...(!found.length && { grupos: groups }) }
  },
  async sonido({ galeria: key, tiempo = 0, volumen = 1, duracion }, { live, done }) {
    const { efectos, musica } = await gallery()
    const all = [...efectos, ...musica]
    const item = all.find((s) => s.f === key) ?? all.find((s) => s.n === key)
    if (!item) throw new Error('no existe en la galería: «galeria» lleva la ruta que da {op:"galeria"}, como "efectos/….mp3"')
    const [made] = await importFiles([{ file: await takeSound(item, live.current.folder) }])
    let id = null
    const before = live.current.project
    const after = live.current.edit((p) => {
      const next = addMedia(p, [made], { time: Math.max(0, Number(tiempo) || 0) })
      const added = next.audio.at(-1)
      id = added.id
      return update(next, id, { volume: Math.min(2, Math.max(0, Number(volumen))), ...(duracion > 0.1 && { out: Math.min(made.duration, duracion) }) })
    })
    return { id, archivo: made.id, ...done(before, after) }
  },

  async stock({ buscar, tipo = 'video', formato, pagina = 1 }, { live }) {
    if (typeof buscar !== 'string' || !buscar.trim()) throw new Error('falta «buscar»')
    const [a, b] = FORMATS[live.current.project.format]
    const shape = { vertical: 'portrait', horizontal: 'landscape', cualquiera: '' }[formato ?? (a < b ? 'vertical' : a > b ? 'horizontal' : 'cualquiera')]
    if (shape === undefined) throw new Error('«formato» es vertical, horizontal o cualquiera')
    const items = await searchStock({ query: buscar, kind: tipo === 'foto' ? 'image' : 'video', shape, page: pagina, lang: 'en' })
    keepLast(items)
    return { encontrados: items.map((i, n) => ({ n: n + 1, id: i.id, que: i.title.slice(0, 80), ...(i.duration && { dura: i.duration }), mide: `${i.width}×${i.height}` })), nota: items.length ? 'Míralos antes de elegir: ver_fotogramas con archivo:"stock" (y "stock:2"). Luego {op:"traer_stock", ids}.' : 'Nada. Prueba en inglés, con una o dos palabras más generales.' }
  },
  async traer_stock({ ids }, { live, say, signal }) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 12) throw new Error('«ids» son de 1 a 12, de los que da {op:"stock"}')
    const wanted = ids.map((id) => stockOf(id) ?? (() => { throw new Error(`no conozco «${id}»: búscalo antes con {op:"stock"}`) })())
    const made = []
    for (const [n, item] of wanted.entries()) {
      // Si ya se bajó, no se repite.
      const old = live.current.files.find((f) => f.file?.name?.includes(stockTag(item)))
      if (old) { made.push({ id: old.id, name: old.file.name }); continue }
      made.push(...await importFiles([{ file: await takeStock(item, live.current.folder, { short: live.current.project.short, signal, say: (p) => say(`${n + 1} de ${wanted.length} · ${Math.round(p * 100)} %`) }) }]))
    }
    await live.current.rescan.current?.()
    // La lista de archivos llega con el siguiente repintado.
    for (let i = 0; i < 50 && !made.every((m) => live.current.files.some((f) => f.id === m.id)); i++) await new Promise((resolve) => setTimeout(resolve, 100))
    return { archivos: made.map(({ id, name, duration, width, height }) => ({ archivo: id, nombre: name, ...(duration && { dura: r2(duration) }), ...(width && { mide: `${width}×${height}` }) })), nota: 'Ya están en Medios: ponlos con «anadir» y casa su color con lo de alrededor.' }
  },

  async captura({ tiempo = 0 }, { live, done }) {
    const blob = await exportStill(live.current.project, Math.max(0, Math.min(Number(tiempo) || 0, durationOf(live.current.project) - 0.03)))
    const data = new Uint8Array(await blob.arrayBuffer())
    const name = `Fotograma ${r2(tiempo)} s.png`
    const file = disk ? new DiskFile(await disk.saveFile(live.current.folder, name, data)) : new File([data], name, { type: 'image/png' })
    const [item] = await importFiles([{ file }])
    const before = live.current.project
    done(before, live.current.edit((p) => importMedia(p, [item])))
    return { archivo: item.id, nombre: item.name }
  },
  async exportar({ nombre, lado, fps, codec = 'hevc', formato = 'mp4', desde, hasta }, { live, say, signal }) {
    if (exporting) throw new Error('ya se está exportando un vídeo')
    const { id, root, folder, name } = live.current
    if (!folder) throw new Error('el proyecto no tiene carpeta donde guardar el vídeo')
    const project = desde !== undefined || hasta !== undefined ? slice(root, desde ?? 0, hasta ?? durationOf(root)) : root
    if (!durationOf(project)) throw new Error('el montaje está vacío')
    for (const [id, m] of Object.entries(usedMedia(project))) if (!(await original(id, m.kind))) throw new Error(`falta el archivo ${m.name}`)
    const format = formato === 'mov' ? 'mov' : 'mp4'
    const title = clean(nombre) || clean(name) || 'Vídeo'
    exporting = true
    try {
      const saving = await diskExport(title, folder, format)
      if (!saving) throw new Error('no se ha elegido dónde guardarlo')
      try {
        await exportVideo(project, { short: lado ?? project.short ?? 1080, fps: fps ?? project.fps ?? 30, codec: codec === 'h264' ? 'avc' : 'hevc', format, target: saving.target, signal, onProgress: (p) => say(`${title} · ${Math.round(p * 100)} %`) })
      } catch (e) { await saving.finish(false).catch(() => {}); throw e }
      const archivo = await saving.finish(true)
      if (project === root) window.dispatchEvent(new CustomEvent('video-exportado', { detail: id }))
      return { archivo }
    } finally { exporting = false }
  },

  async deshacer({ veces = 1 }, { live }) { for (let i = 0; i < Math.min(50, veces); i++) live.current.undo(); return { hecho: true, nota: 'Mira ver_montaje antes de seguir.' } },
  async rehacer({ veces = 1 }, { live }) { for (let i = 0; i < Math.min(50, veces); i++) live.current.redo(); return { hecho: true, nota: 'Mira ver_montaje antes de seguir.' } },
  async renombrar_proyecto({ nombre }, { live }) {
    if (!clean(nombre)) throw new Error('falta «nombre»')
    live.current.rename(clean(nombre))
    await renameProject(live.current.id, clean(nombre))
    return { nombre: clean(nombre) }
  },
  async crear_proyecto({ nombre }) {
    const id = await createProject(clean(nombre) || 'Proyecto nuevo')
    return { id, nota: 'Ábrelo con abrir_proyecto.' }
  },
  async carpeta_medios({ nombre, archivos = [] }, { live }) {
    if (!clean(nombre)) throw new Error('falta «nombre»')
    for (const id of archivos) if (!live.current.files.some((f) => f.id === id)) throw new Error(`no hay ningún archivo «${id}»`)
    live.current.editRoot((p) => {
      const known = foldersOf(p).find((f) => f.name.toLowerCase() === clean(nombre).toLowerCase())
      const [next, id] = known ? [p, known.id] : addFolder(p, clean(nombre))
      return putIn(next, archivos, id)
    })
    return { carpeta: clean(nombre), archivos: archivos.length }
  },
}
