/** Lo que hace Pedrito además de tocar el montaje: escuchar, leer, dibujar, buscar sonidos, exportar… Va de una en una, sin otras operaciones. */
import { renderAnimation, saveAnimation } from './animation'
import { phrases } from './catalog'
import { disk, DiskFile, diskExport, isMade } from './disk'
import { exportStill, exportVideo } from './exporter'
import { gallery, looksLike, takeSound } from './gallery'
import { importFiles, original } from './library'
import { addMedia, durationOf, find, importMedia, slice, update, usedMedia } from './model'
import { textOf } from './papers'
import { animationOf, placeAnimation } from './remote'
import { addFolder, foldersOf, putIn } from './shelf'
import { createProject, renameProject } from './store'
import { styleOf, sync, wordsOf } from './tasks'

const r2 = (n) => Math.round(n * 100) / 100
const newer = () => { if ((disk?.version ?? 0) < 8) throw new Error('para esto hace falta la última versión de Editeitor: pide al usuario que lo cierre y lo vuelva a abrir') }
const clean = (name) => String(name ?? '').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80)

let exporting = null // { nombre, hecho, … } mientras se exporta y al acabar
export const exportState = () => exporting

/** ctx: { live, say, done(before, after) }. `live.current` tiene el proyecto, los archivos y las herramientas del editor. */
export const SOLO = {
  async sincronizar({ videos, audios }, { live, say }) {
    const all = live.current.files
    const pick = (ids, kind) => (ids ? ids.map((id) => all.find((f) => f.id === id) ?? (() => { throw new Error(`no hay ningún archivo «${id}»`) })()) : all.filter((f) => f.kind === kind && !isMade(f.file))).map((f) => ({ id: f.id, kind: f.kind, name: f.file.name }))
    const [v, a] = [pick(videos, 'video'), pick(audios, 'audio')]
    if (!v.length || !a.length) throw new Error('hacen falta vídeos y audios')
    return sync(v, a, (text, p) => say(`${text} · ${Math.round(p * 100)} %`))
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
  async estilo({ archivo }, { live }) {
    const file = live.current.files.find((f) => f.id === archivo)
    if (!file) throw new Error(`no hay ningún archivo «${archivo}»`)
    return styleOf(file.id, file.kind)
  },
  async leer_habla({ id, palabras }, { live }) {
    const { item } = find(live.current.project, id) ?? {}
    if (!item?.media) throw new Error(`no existe «${id}»`)
    const { words, missing } = await wordsOf(live.current.project, item)
    if (missing.length) throw new Error(`falta transcribir: ${missing.join(', ')}`)
    const inside = words.filter((w) => w.out > item.in && w.in < item.out)
    return { segundos_del_original: true, ...(palabras ? { palabras: inside.map((w) => [r2(w.in), r2(w.out), w.w]) } : { frases: phrases(inside) }) }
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
    const item = [...efectos, ...musica].find((s) => s.f === key)
    if (!item) throw new Error('no existe en la galería; búscalo antes con «galeria»')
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
  async exportar({ nombre, lado, fps, codec = 'hevc', formato = 'mp4', desde, hasta }, { live, say }) {
    if (exporting && !exporting.archivo && !exporting.error) throw new Error('ya se está exportando un vídeo')
    const { root, folder, name } = live.current
    if (!folder) throw new Error('el proyecto no tiene carpeta donde guardar el vídeo')
    const project = desde !== undefined || hasta !== undefined ? slice(root, desde ?? 0, hasta ?? durationOf(root)) : root
    if (!durationOf(project)) throw new Error('el montaje está vacío')
    for (const [id, m] of Object.entries(usedMedia(project))) if (!(await original(id, m.kind))) throw new Error(`falta el archivo ${m.name}`)
    const format = formato === 'mov' ? 'mov' : 'mp4'
    const state = (exporting = { nombre: clean(nombre) || clean(name) || 'Vídeo', hecho: '0 %' })
    const saving = await diskExport(state.nombre, folder, format)
    if (!saving) { exporting = null; throw new Error('no se ha elegido dónde guardarlo') }
    const work = exportVideo(project, { short: lado ?? project.short ?? 1080, fps: fps ?? project.fps ?? 30, codec: codec === 'h264' ? 'avc' : 'hevc', format, target: saving.target, signal: new AbortController().signal, onProgress: (p) => { state.hecho = `${Math.round(p * 100)} %`; say(`Exportando · ${state.hecho}`) } })
      .then(async () => { state.archivo = await saving.finish(true); state.hecho = '100 %'; say('Vídeo exportado') })
      .catch(async (e) => { await saving.finish(false).catch(() => {}); state.error = e.message; say('No se ha podido exportar') })
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 85000))])
    return { ...state, ...(!state.archivo && !state.error && { nota: 'Sigue exportando. Mira «exportando» en ver_montaje.' }) }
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
