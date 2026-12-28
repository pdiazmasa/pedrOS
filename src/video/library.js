/**
 * Los archivos de vídeo y audio en este dispositivo.
 * - Los originales se quedan donde están: solo se recuerda dónde (Chrome en ordenador).
 * - Si el dispositivo no lee bien un vídeo, o no puede recordar dónde está (móvil), se crea una copia ligera.
 * - Las copias y los audios se guardan en el disco privado del navegador.
 */
import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input, StreamTarget } from 'mediabunny'
import { convert, openAudio, openVideo, readsFast } from './media'

const PROXY = { short: 720, bitrate: 5e6, keyFrameInterval: 0.5 }
export const ACCEPT = { video: 'video/mp4,video/quicktime,video/*,.mkv', audio: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac' }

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
  if (!(await recall(`copy:${id}`))) return null
  return (await (await folder()).getFileHandle(id)).getFile().catch(() => null)
}

/** Abre archivos nuevos. Devuelve lo que se guarda en el proyecto: [{ id, name, size, kind, duration… }]. */
export async function importFiles(picked) {
  const items = []
  for (const { file, handle } of picked) {
    const id = await idOf(file)
    const base = { id, name: file.name, size: file.size }
    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name)) {
      const { duration } = await openAudio(file)
      items.push({ ...base, kind: 'audio', duration })
    } else {
      const video = await openVideo(file)
      if (!video.decodable) throw new Error(`Este navegador no puede leer ${file.name}.`)
      items.push({ ...base, kind: 'video', duration: video.duration, width: video.width, height: video.height, fps: video.info.fps })
    }
    originals.set(id, file)
    if (handle) await remember(`handle:${id}`, handle).catch((e) => console.warn('No se recordará el archivo:', e))
  }
  return items
}

/** El archivo original, o null si este dispositivo no lo tiene. `ask`: puede preguntar (hace falta un toque del usuario). */
export async function original(id, kind, ask = false) {
  if (originals.has(id)) return originals.get(id)
  if (kind === 'audio') return readCopy(id)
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
    originals.set(id, file)
    if (handle) await remember(`handle:${id}`, handle).catch(() => {})
    found.push(id)
  }
  return found
}

/* ── Copias ligeras, de una en una ── */
const queue = []
let working = null // { id, control }

/** Deja listo cada archivo: si falta la copia y está el original, la crea por detrás. */
export async function prepare(media) {
  for (const [id, { kind }] of Object.entries(media)) {
    const now = status.get(id)
    if (now?.ready === 'copy' || now?.progress !== undefined || (now?.ready && originals.has(id))) continue
    if (await readCopy(id)) { setStatus(id, { ready: 'copy' }); continue }
    const file = await original(id, kind)
    if (!file) { setStatus(id, { missing: true, locked: Boolean(await recall(`handle:${id}`)) }); continue }
    if (kind === 'audio') {
      setStatus(id, { ready: 'original' })
      saveCopy(id, file).then(() => setStatus(id, { ready: 'copy' })).catch((e) => console.warn('Audio sin guardar:', e))
    } else if (canPick() && (await fast(id, file))) {
      setStatus(id, { ready: 'original' })
    } else {
      setStatus(id, { ready: 'original', progress: 0 })
      queue.push(id)
    }
  }
  work()
}

async function fast(id, file) {
  const known = await recall(`fast:${id}`)
  if (known !== undefined) return known
  try {
    const video = await openVideo(file)
    const result = await readsFast(video)
    video.input.dispose()
    await remember(`fast:${id}`, result)
    return result
  } catch (e) {
    console.warn('Velocidad sin medir:', e)
    return false
  }
}

async function work() {
  if (working || !queue.length) return
  const id = queue.shift()
  const control = new AbortController()
  working = { id, control }
  try {
    const video = await openVideo(originals.get(id))
    const handle = await (await folder()).getFileHandle(id, { create: true })
    const target = new StreamTarget(await handle.createWritable(), { chunked: true })
    let shown = 0
    await convert(video, {
      ...PROXY, target, signal: control.signal,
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
    working = null
    work()
  }
}

/** Borra las copias de archivos que ya no usa ningún proyecto. */
export async function forget(ids) {
  for (const id of ids) {
    const index = queue.indexOf(id)
    if (index >= 0) queue.splice(index, 1)
    if (working?.id === id) working.control.abort()
    originals.delete(id); sources.delete(id); status.delete(id); thumbs.delete(id); peaks.delete(id)
    await Promise.all([forgetKey(`copy:${id}`), forgetKey(`fast:${id}`), forgetKey(`handle:${id}`)]).catch(() => {})
    await (await folder()).removeEntry(id).catch(() => {})
  }
}

/* ── Pistas ── */
async function tracks(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()])
  return { input, video, audio: audio && (await audio.canDecode()) ? audio : null }
}
/** Pistas para la vista previa: la copia ligera si está; si no, el original. */
export function preview(id, kind) {
  if (!sources.has(id)) {
    const promise = (async () => {
      const file = (await readCopy(id)) ?? (await original(id, kind))
      return file ? tracks(file) : null
    })()
    sources.set(id, promise)
    promise.then((s) => { if (!s) sources.delete(id) }, () => sources.delete(id))
  }
  return sources.get(id)
}
/** Pistas del original, para exportar. */
export async function full(id, kind) {
  const file = await original(id, kind)
  return file ? tracks(file) : null
}

/* ── Dibujos de la línea de tiempo ── */
const thumbs = new Map()
/** Miniaturas repartidas por el vídeo: { step, urls }. */
export function thumbnails(id, duration) {
  if (!thumbs.has(id)) {
    const step = Math.max(1, duration / 60)
    const promise = (async () => {
      const source = await preview(id, 'video')
      const sink = new CanvasSink(source.video, { height: 96, poolSize: 1 })
      const urls = []
      const times = Array.from({ length: Math.ceil(duration / step) }, (_, i) => i * step)
      for await (const frame of sink.canvasesAtTimestamps(times)) urls.push(frame ? frame.canvas.toDataURL('image/jpeg', 0.6) : urls.at(-1) ?? null)
      return { step, urls }
    })()
    thumbs.set(id, promise)
    promise.catch(() => thumbs.delete(id))
  }
  return thumbs.get(id)
}

const peaks = new Map()
export const PEAKS = 40 // valores por segundo
export function waveform(id) {
  if (!peaks.has(id)) {
    const promise = (async () => {
      const source = await preview(id, 'audio')
      const values = []
      for await (const { buffer, timestamp } of new AudioBufferSink(source.audio).buffers()) {
        const data = buffer.getChannelData(0)
        for (let i = 0; i < data.length; i += 16) {
          const slot = Math.floor((timestamp + i / buffer.sampleRate) * PEAKS)
          if (slot >= 0) values[slot] = Math.max(values[slot] ?? 0, Math.abs(data[i]))
        }
      }
      return values
    })()
    peaks.set(id, promise)
    promise.catch(() => peaks.delete(id))
  }
  return peaks.get(id)
}

/* ── Elegir archivos ── */
export const canPick = () => 'showOpenFilePicker' in window
/** Selector de Chrome, que permite recordar dónde está el archivo. */
export async function pick(kind) {
  const accept = kind === 'audio' ? { 'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'] } : { 'video/*': ['.mp4', '.mov', '.mkv', '.webm', '.m4v'] }
  const handles = await window.showOpenFilePicker({ multiple: true, types: [{ description: kind === 'audio' ? 'Audio' : 'Vídeo', accept }] })
  return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })))
}
