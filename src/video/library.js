/**
 * Los archivos de vídeo y audio en este dispositivo.
 * - Los originales se quedan donde están: solo se recuerda dónde (Chrome en ordenador).
 * - Si el dispositivo no lee bien un vídeo, o no puede recordar dónde está (móvil), se crea una copia ligera.
 * - En el programa Editeitor se leen directamente del ordenador, de la carpeta de cada proyecto.
 * - Las copias y los audios se guardan en el disco privado del navegador.
 */
import { ALL_FORMATS, AudioBufferSink, CanvasSink, EncodedPacketSink, Input, StreamTarget } from 'mediabunny'
import { pause, quick, steadily } from './background'
import { disk, DiskFile, sourceOf } from './disk'
import { openImage, convert, openAudio, openVideo, readsFast } from './media'
import { onView, viewNow } from './view'

/** Desde la versión 5, el programa crea los proxies con su propio motor de vídeo, fuera de la ventana. */
const canProxy = (disk?.version ?? 0) >= 5
const PROXY = { short: 720, bitrate: 5e6, keyFrameInterval: 0.5 }
export const ACCEPT = { video: 'video/mp4,video/quicktime,video/*,.mkv,image/png,image/jpeg,image/webp', lut: '.cube', audio: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac' }

/* ── Memoria del navegador ── */
let database
const open = () => (database ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('pedros-video', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('files')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => { database = null; reject(request.error) }
}))
async function kv(mode, action) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode)
    const request = action(transaction.objectStore('files'))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
const recall = (key) => kv('readonly', (s) => s.get(key)).catch(() => undefined)
const remember = (key, value) => kv('readwrite', (s) => s.put(value, key))
const forgetKey = (key) => kv('readwrite', (s) => s.delete(key))
/* Lo último de cada proyecto, guardado al momento en este ordenador: { id, name, updated_at, rev, project, dirty }. */
export const keepDraft = (draft) => remember(`draft:${draft.id}`, draft)
export const draftOf = (id) => recall(`draft:${id}`)
export const allDrafts = () => kv('readonly', (s) => s.getAll(IDBKeyRange.bound('draft:', 'draft:\uffff')))
export const dropDraft = (id) => Promise.all([forgetKey(`draft:${id}`), forgetKey(`cover:${id}`), forgetKey(`chat:${id}`), forgetKey(`suyo:${id}`)])
/* Portada de cada proyecto, para la lista. */
export const keepCover = (id, url) => remember(`cover:${id}`, url)
export const coverOf = (id) => recall(`cover:${id}`)
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('video', { create: true })

/* ── Estado: qué hay de cada archivo ── */
const originals = new Map() // id → File
const sources = new Map() // id → promesa con las pistas para la vista previa
const status = new Map() // id → { ready, progress, error }
const listeners = new Set()
export const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export const statusOf = (id) => status.get(id)
function setStatus(id, value) {
  status.set(id, value)
  for (const listener of listeners) listener(id, value)
}

/** El mismo archivo tiene el mismo id en cualquier dispositivo. */
async function idOf({ name, size }) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${name}|${size}`))
  return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function saveCopy(id, file) {
  const handle = await (await folder()).getFileHandle(id, { create: true })
  await file.stream().pipeTo(await handle.createWritable())
  await remember(`copy:${id}`, true)
}
async function readCopy(id) {
  const copy = await recall(`copy:${id}`)
  if (!copy) return null
  if (copy.path) {
    const stat = await disk?.stat(copy.path).catch(() => null)
    return stat?.size === copy.size ? new DiskFile({ ...copy, kind: 'video' }) : null
  }
  return (await (await folder()).getFileHandle(id)).getFile().catch(() => null)
}

/** Recuerda dónde está el original. */
async function keep(id, file, handle) {
  originals.set(id, file)
  const [key, value] = file instanceof DiskFile ? [`path:${id}`, { ...file }] : [`handle:${id}`, handle]
  if (value) await remember(key, value).catch((e) => console.warn('No se recordará el archivo:', e))
}

/* ── Carpeta de cada proyecto (solo en el programa) ── */
export const folderOf = (project) => recall(`folder:${project}`)
export const setFolder = (project, path) => remember(`folder:${project}`, path)

/** Archivos de la carpeta. Los del proyecto que estén ahí quedan enlazados solos, aunque vengan de otro ordenador. */
export async function scan(path) {
  const all = await Promise.all((await disk.list(path)).map(async (item) => ({ id: await idOf(item), file: new DiskFile(item), kind: item.kind })))
  const files = [...new Map(all.map((f) => [f.id, f])).values()] // el mismo archivo puede estar en dos carpetas
  for (const { id, file } of files) {
    originals.set(id, file)
    if (status.get(id)?.missing) status.delete(id)
  }
  return files
}

/* Lo que se sabe de cada archivo (catalog.js). */
export const notesOf = (id) => recall(`notas:${id}`)
export const writeNotes = (id, notes) => remember(`notas:${id}`, notes)

/* Conversación con Claude de cada proyecto. */
export const chatOf = (id) => recall(`chat:${id}`)
export const keepChat = (id, chat) => remember(`chat:${id}`, chat)

/* Cómo dejó Pedrito cada proyecto y lo retocado desde entonces (learn.js). */
export const recallMine = (id) => recall(`suyo:${id}`)
export const rememberMine = (id, value) => remember(`suyo:${id}`, value)
/* Copia de los estilos del usuario (styles.js). */
export const storedStyles = () => recall('estilos')
export const keepStyles = (rows) => remember('estilos', rows)

/* Recorrido de la cámara (steady.js). */
export const pathsOf = (id) => recall(`camino:${id}`)
export const writePaths = (id, paths) => remember(`camino:${id}`, paths)

/* ── Archivos comunes: los que se quieren tener a mano en todos los proyectos de este ordenador ── */
export const commonFiles = async () => {
  const list = (await recall('comunes')) ?? []
  const files = await Promise.all(list.map(async ({ id, kind, name }) => ({ id, kind, file: (await original(id, kind)) ?? { name, missing: true } })))
  return files
}
/** Añade o quita uno. Devuelve la lista nueva. */
export async function toggleCommon({ id, kind, file }) {
  const list = (await recall('comunes')) ?? []
  const next = list.some((f) => f.id === id) ? list.filter((f) => f.id !== id) : [...list, { id, kind, name: file.name }]
  if (next.length > list.length) {
    // La dirección se guarda aparte, para encontrarlo aunque el proyecto se borre.
    if (file instanceof DiskFile) await remember(`path:${id}`, { ...file })
    else if (kind !== 'video') await saveCopy(id, file)
  }
  await remember('comunes', next)
  return commonFiles()
}

/** Ficha de un archivo para el panel: miniatura y duración. */
export async function card({ id, file, kind }) {
  const known = await recall(`card:${id}`)
  if (known) return known
  return quick(async () => {
    let value
    if (kind === 'audio') {
      const { input, duration } = await openAudio(file)
      input.dispose()
      value = { duration }
    } else if (kind === 'image') {
      value = { url: await shrink(await bitmap(file)) }
    } else {
      const video = await openVideo(file)
      const packet = video.decodable && (await new EncodedPacketSink(video.track).getKeyPacket(Math.min(1, video.duration / 2), { metadataOnly: true }))
      const frame = packet && (await new CanvasSink(video.track, { height: 160 }).getCanvas(packet.timestamp))
      value = { duration: video.duration, url: frame ? await urlOf(frame.canvas, 'image/jpeg', 0.7) : null, broken: !video.decodable && !canProxy }
      video.input.dispose()
    }
    await remember(`card:${id}`, value).catch(() => {})
    return value
  })
}

const IPHONE = /\.hei[cf]$/i // la ventana no las lee: las convierte el programa
const bitmap = async (file) => openImage(file instanceof DiskFile ? new Blob([IPHONE.test(file.name) ? await disk.photo(file.path) : await file.bytes()]) : file, file)
function shrink(image, height = 160) {
  const canvas = new OffscreenCanvas(Math.max(1, Math.round((height * image.width) / image.height)), height)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, height)
  return urlOf(canvas, 'image/png')
}
/** La imagen como dirección. Se comprime fuera del hilo de la ventana, para que la línea de tiempo no dé tirones. */
async function urlOf(canvas, type, quality) {
  let own = canvas
  if (!(canvas instanceof OffscreenCanvas)) { own = new OffscreenCanvas(canvas.width, canvas.height); own.getContext('2d').drawImage(canvas, 0, 0) }
  const blob = await own.convertToBlob({ type, quality })
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob) })
}
const pictures = new Map() // id → promesa con la imagen
/** Una foto o un logo, abierto. */
export function picture(id) {
  if (!pictures.has(id)) {
    const promise = original(id, 'image').then((file) => (file ? bitmap(file) : null))
    pictures.set(id, promise)
    promise.then((p) => { if (!p) pictures.delete(id) }, () => pictures.delete(id))
  }
  return pictures.get(id)
}

/** Miniatura de una foto o un logo del proyecto. */
export async function still(id) {
  const known = await recall(`card:${id}`)
  if (known?.url) return known.url
  const image = await picture(id)
  if (!image) throw new Error('Falta el archivo.')
  return shrink(image)
}

/** Abre archivos nuevos. Devuelve lo que se guarda en el proyecto: [{ id, name, size, kind, duration… }], y en `bad`, el aviso si alguno no se ha podido leer. */
export async function importFiles(picked) {
  const items = []
  const bad = []
  for (const { file, handle } of picked) {
    try {
      const id = await idOf(file)
      const base = { id, name: file.name, size: file.size }
      if (file.type?.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name)) {
        const { duration } = await openAudio(file)
        if (!(duration > 0.05)) throw new Error(`«${file.name}» está vacío.`)
        items.push({ ...base, kind: 'audio', duration })
      } else if (/\.(png|jpe?g|webp|hei[cf])$/i.test(file.name)) {
        const { width, height } = await bitmap(file)
        items.push({ ...base, kind: 'image', width, height })
      } else if (/\.cube$/i.test(file.name)) {
        items.push({ ...base, kind: 'lut' })
      } else {
        const video = await openVideo(file)
        if (!video.decodable && !canProxy) throw new Error(`Este navegador no puede leer «${file.name}».`)
        if (!(video.duration > 0)) throw new Error(`«${file.name}» está vacío.`)
        items.push({ ...base, kind: 'video', duration: video.duration, width: video.width, height: video.height, fps: video.info.fps, ...((await video.track.canBeTransparent()) && { alpha: true }) })
      }
      await keep(id, file, handle)
    } catch (e) {
      if (picked.length === 1) throw e
      console.error('Importar:', file.name, e)
      bad.push(e.message)
    }
  }
  if (bad.length && !items.length) throw new Error(bad[0])
  if (bad.length) items.bad = bad.length === 1 ? bad[0] : `${bad.length} archivos no se han podido leer. ${bad[0]}`
  return items
}

/** El archivo original, o null si este dispositivo no lo tiene. `ask`: puede preguntar (hace falta un toque del usuario). */
export async function original(id, kind, ask = false) {
  if (originals.has(id)) return originals.get(id)
  if (disk) {
    const saved = await recall(`path:${id}`)
    const stat = saved && (await disk.stat(saved.path).catch(() => null))
    if (stat?.size !== saved?.size || !saved) return null
    originals.set(id, new DiskFile(saved))
    return originals.get(id)
  }
  if (kind !== 'video') return readCopy(id)
  const handle = await recall(`handle:${id}`)
  if (!handle) return null
  try {
    let permission = await handle.queryPermission({ mode: 'read' })
    if (permission !== 'granted' && ask) permission = await handle.requestPermission({ mode: 'read' })
    if (permission !== 'granted') return null
    const file = await handle.getFile()
    originals.set(id, file)
    return file
  } catch (e) {
    console.warn('Original no disponible:', e) // movido o borrado
    return null
  }
}

/** Mira si los originales siguen en su sitio: se puede haber movido la carpeta o quitado el disco con el programa abierto. */
export async function lookAgain(media) {
  if (!disk) return
  let back = false
  await Promise.all(Object.keys(media).map(async (id) => {
    const at = originals.get(id) ?? (await recall(`path:${id}`))
    if (!at?.path) return
    const there = (await disk.stat(at.path).catch(() => null))?.size === at.size
    if (!there && originals.has(id)) { originals.delete(id); sources.delete(id); pictures.delete(id); if (!(await readCopy(id))) setStatus(id, { missing: true }) }
    if (there && status.get(id)?.missing) { status.delete(id); back = true }
  }))
  if (back) await prepare(media)
}

/** Pide permiso para volver a leer los archivos de un proyecto (hace falta un toque del usuario). */
export async function unlock(media) {
  for (const [id, { kind }] of Object.entries(media)) {
    if (statusOf(id)?.locked && !(await original(id, kind, true))) setStatus(id, { missing: true })
  }
  await prepare(media)
}

/** Vuelve a enlazar archivos que faltaban. Devuelve los ids encontrados. */
export async function relink(picked, media) {
  const found = []
  for (const { file, handle } of picked) {
    const id = await idOf(file)
    if (!media[id]) continue
    await keep(id, file, handle)
    found.push(id)
  }
  return found
}

/* ── Copias ligeras, de una en una ── */
const queue = []
const working = new Map() // id → control
const LANES = disk?.version >= 6 ? 2 : 1 // el programa hace dos proxies a la vez si el ordenador da para ello

/** Deja listo cada archivo: si falta la copia y está el original, la crea por detrás. */
export async function prepare(media) {
  for (const [id, { kind, alpha }] of Object.entries(media)) {
    const now = status.get(id)
    if (now?.ready === 'copy' || now?.progress !== undefined || (now?.ready && originals.has(id))) continue
    if (await readCopy(id)) { setStatus(id, { ready: 'copy' }); continue }
    const file = await original(id, kind)
    if (!file) { setStatus(id, { missing: true, locked: Boolean(await recall(`handle:${id}`)) }); continue }
    if (alpha) {
      setStatus(id, { ready: 'original' }) // un proxy perdería lo transparente
    } else if (kind !== 'video') {
      setStatus(id, { ready: 'original' })
      if (!disk) saveCopy(id, file).then(() => setStatus(id, { ready: 'copy' })).catch((e) => console.warn('Archivo sin guardar:', e))
    } else if (canPick() && !(await heavy(file)) && (await fast(file))) {
      setStatus(id, { ready: 'original' })
    } else {
      setStatus(id, { ready: 'original', progress: 0 })
      queue.push(id)
    }
  }
  work()
}

/** Más grande que Full HD: siempre con proxy, aunque se lea bien, para que varias pistas y efectos vayan sueltos. */
async function heavy(file) {
  try {
    const video = await openVideo(file)
    video.input.dispose()
    return !video.decodable || video.width * video.height > 1920 * 1088 * 1.05
  } catch {
    return false
  }
}

async function fast(file) {
  try {
    // Sin nada más en marcha: si no, un equipo rápido parece lento.
    return await quick(async () => {
      const video = await openVideo(file)
      try {
        // Los vídeos de la misma cámara y ajustes se leen igual: basta con medir uno.
        const { codecString, width, height, fps } = video.info
        const key = `soltura:${codecString}|${width}x${height}|${Math.round(fps)}`
        let result = await recall(key)
        if (result === undefined) {
          result = await readsFast(video)
          await remember(key, result)
        }
        return result
      } finally {
        video.input.dispose()
      }
    })
  } catch (e) {
    console.warn('Velocidad sin medir:', e)
    return false
  }
}

async function work() {
  if (working.size >= LANES || !queue.length) return
  const id = queue.shift()
  const control = new AbortController()
  working.set(id, control)
  work()
  try {
    if (canProxy) {
      const off = disk.onProxy((done) => { if (done.id === id) setStatus(id, { ready: 'original', progress: done.progress }) })
      try {
        await remember(`copy:${id}`, { ...(await disk.makeProxy(id, originals.get(id).path)), name: id, whole: true })
      } finally { off() }
      sources.delete(id)
      setStatus(id, { ready: 'copy' })
      return
    }
    const video = await openVideo(originals.get(id))
    const handle = await (await folder()).getFileHandle(id, { create: true })
    const target = new StreamTarget(await handle.createWritable(), { chunked: true })
    let shown = 0
    await convert(video, {
      ...PROXY, target, signal: control.signal, pace: steadily,
      onProgress: (progress) => { if (progress - shown >= 0.01) { shown = progress; setStatus(id, { ready: 'original', progress }) } },
    })
    video.input.dispose()
    await remember(`copy:${id}`, true)
    sources.delete(id)
    setStatus(id, { ready: 'copy' })
  } catch (e) {
    // Sin copia se sigue editando con el original.
    if (e.name !== 'AbortError') console.error('Copia ligera:', e)
    setStatus(id, { ready: 'original' })
  } finally {
    working.delete(id)
    work()
  }
}

/** Borra las copias de archivos que ya no usa ningún proyecto. */
export async function forget(ids) {
  const common = new Set(((await recall('comunes')) ?? []).map((f) => f.id))
  for (const id of ids.filter((i) => !common.has(i))) {
    const index = queue.indexOf(id)
    if (index >= 0) queue.splice(index, 1)
    if (working.has(id)) { working.get(id).abort(); if (canProxy) disk.stopProxy(id).catch(() => {}) }
    if (canProxy) disk.dropProxy(id).catch(() => {})
    originals.delete(id); sources.delete(id); status.delete(id); pictures.delete(id); peaks.delete(id)
    await Promise.all([forgetKey(`copy:${id}`), forgetKey(`wave:${id}`), forgetKey(`notas:${id}`), forgetKey(`camino:${id}`), forgetKey(`path:${id}`), forgetKey(`completo:${id}`), forgetKey(`handle:${id}`)]).catch(() => {})
    for (const key of thumbs.keys()) if (key.startsWith(`${id}/`)) thumbs.delete(key)
    await kv('readwrite', (store) => store.delete(IDBKeyRange.bound(`thumb:${id}/`, `thumb:${id}/\uffff`))).catch(() => {})
    await (await folder()).removeEntry(id).catch(() => {})
  }
}

/* ── Pistas ── */
async function tracks(file) {
  const input = new Input({ source: sourceOf(file), formats: ALL_FORMATS })
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()])
  return { input, video, audio: audio && (await audio.canDecode()) ? audio : null }
}
onView(({ proxy }) => { if (proxy !== using) { using = proxy; sources.clear(); for (const [id, value] of status) if (value.ready) setStatus(id, value) } })
let using = viewNow().proxy
/** Pistas para la vista previa: el proxy si está (y se quieren usar); si no, el original. */
export function preview(id, kind) {
  if (!sources.has(id)) {
    const promise = (async () => {
      const known = await readCopy(id)
      // Sin el original a mano, el proxy es lo único que hay.
      const copy = known && (viewNow().proxy || !(await original(id, kind))) ? known : null
      const file = copy ?? (await original(id, kind))
      const source = file && (await tracks(file))
      // Copias antiguas que se quedaron sin sonido: se toma del original.
      const first = copy && !source.audio && (await original(id, kind))
      if (first) source.audio = (await tracks(first)).audio
      return source ?? null
    })()
    sources.set(id, promise)
    promise.then((s) => { if (!s) sources.delete(id) }, () => sources.delete(id))
  }
  return sources.get(id)
}
/** Espera a que acabe el proxy de un archivo, si se está haciendo. */
export async function proxyReady(id, urgent = () => false) {
  while (!urgent() && (status.get(id)?.progress !== undefined || queue.includes(id))) await new Promise((resolve) => setTimeout(resolve, 400))
}
/** Proxies del proyecto: { done, total, progress del que se está haciendo }. */
export function proxiesOf(media) {
  const states = Object.entries(media).filter(([, m]) => m.kind === 'video').map(([id]) => status.get(id)).filter((s) => s?.ready === 'copy' || s?.progress !== undefined)
  return { total: states.length, done: states.filter((s) => s.ready === 'copy').length, progress: Math.max(0, ...states.map((s) => s.progress ?? 0)) }
}
/** Si el proxy tiene todos los fotogramas del original, vale para medir. */
export const wholeCopy = async (id) => Boolean((await recall(`copy:${id}`))?.whole && (await readCopy(id)))
/**
 * Pistas del original, para exportar. Si la ventana no sabe leer ese tipo de vídeo, el motor hace antes una copia
 * a tamaño completo y con mucha calidad.
 */
export async function full(id, kind) {
  const file = await original(id, kind)
  if (!file) return null
  const source = await tracks(file)
  if (!source.video || !canProxy || (await source.video.canDecode())) return source
  source.input.dispose()
  let master = await recall(`completo:${id}`)
  if (!master || (await disk.stat(master.path).catch(() => null))?.size !== master.size) {
    await proxyReady(id)
    master = await disk.makeProxy(id, file.path, { master: true }).catch((e) => { console.error('Copia completa:', e); throw new Error(`No se puede leer «${file.name}».`, { cause: e }) })
    await remember(`completo:${id}`, master)
  }
  return tracks(new DiskFile({ ...master, name: file.name, kind: 'video' }))
}

/* ── Dibujos de la línea de tiempo ── */
const thumbs = new Map() // `id/segundo` → promesa con la imagen
/** Segundos entre miniaturas para un trozo de `length` segundos: 1, 2, 4… hasta que salgan pocas. */
export const stepFor = (length) => 2 ** Math.max(0, Math.ceil(Math.log2(length / 30)))
/** Miniatura cerca de `time`. Usa el fotograma clave más próximo, que se lee sin pasar por los demás. */
export function thumbnail(id, time) {
  const key = `${id}/${time}`
  if (!thumbs.has(key)) {
    const promise = (async () => {
      const known = await recall(`thumb:${key}`)
      if (known) return known
      return quick(async () => {
        const source = await preview(id, 'video')
        const packet = await new EncodedPacketSink(source.video).getKeyPacket(time, { metadataOnly: true })
        const frame = await new CanvasSink(source.video, { height: 96 }).getCanvas(packet?.timestamp ?? time)
        const url = frame ? await urlOf(frame.canvas, 'image/jpeg', 0.6) : null
        if (url) remember(`thumb:${key}`, url).catch(() => {})
        return url
      })
    })()
    thumbs.set(key, promise)
    // Si no se puede leer, no se insiste en cada movimiento.
    promise.catch(() => setTimeout(() => thumbs.delete(key), 5000))
  }
  return thumbs.get(key)
}

const peaks = new Map()
export const PEAKS = 40 // valores por segundo
export function waveform(id, kind = 'audio') {
  if (!peaks.has(id)) {
    const promise = (async () => {
      const known = await recall(`wave:${id}`)
      if (known) return known
      const source = await preview(id, kind)
      const values = []
      if (!source) throw new Error('Falta el archivo.')
      if (!source.audio) return values
      let count = 0
      for await (const { buffer, timestamp } of new AudioBufferSink(source.audio).buffers()) {
        if (count++ % 40 === 0) await pause()
        const data = buffer.getChannelData(0)
        for (let i = 0; i < data.length; i += 16) {
          const slot = Math.floor((timestamp + i / buffer.sampleRate) * PEAKS)
          if (slot >= 0) values[slot] = Math.max(values[slot] ?? 0, Math.abs(data[i]))
        }
      }
      remember(`wave:${id}`, values).catch(() => {})
      return values
    })()
    peaks.set(id, promise)
    promise.catch(() => peaks.delete(id))
  }
  return peaks.get(id)
}

/* ── Elegir archivos ── */
/** Archivos arrastrados desde Windows. Hay que llamarla dentro del propio evento: después ya no se pueden leer. */
export async function dropped(data) {
  const files = [...data.files]
  const handles = [...data.items].filter((i) => i.kind === 'file').map((i) => i.getAsFileSystemHandle?.().catch(() => null))
  const found = (await disk?.dropped?.(files)) ?? []
  if (found.length) return found.map((f) => ({ file: new DiskFile(f) }))
  // En la web, o si viene de otra ventana y no es un archivo del ordenador.
  return Promise.all(files.map(async (file, i) => ({ file, handle: (await handles[i]) ?? undefined })))
}
export const canPick = () => Boolean(disk) || 'showOpenFilePicker' in window
/** Selector del programa o de Chrome, que permiten recordar dónde está el archivo. */
export async function pick(kind, folder) {
  if (disk) return (await disk.pickFiles(kind, folder)).map((item) => ({ file: new DiskFile(item) }))
  const accept = {
    audio: { 'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'] }, lut: { 'text/plain': ['.cube'] },
    video: { 'video/*': ['.mp4', '.mov', '.mkv', '.webm', '.m4v'], 'image/*': ['.png', '.jpg', '.jpeg', '.webp'] },
  }[kind] ?? {}
  const handles = await window.showOpenFilePicker({ multiple: true, types: [{ description: { audio: 'Audio', lut: 'LUT' }[kind] ?? 'Vídeo e imágenes', accept }] })
  return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })))
}
