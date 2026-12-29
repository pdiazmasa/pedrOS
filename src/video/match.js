/**
 * Casar vídeos con el audio que se grabó aparte: se compara cómo sube y baja el sonido en varias bandas de frecuencia,
 * que se parece aunque los micrófonos sean muy distintos (hear.js). Se escuchan varios archivos a la vez.
 */
import { AudioBufferSink } from 'mediabunny'
import { pause } from './background'
import { disk } from './disk'
import { RATE } from './hear'
import { original, preview } from './library'

const LANES = 6 // archivos a la vez: casi todo el tiempo se va en esperar al disco o a Drive
const native = () => (disk?.version ?? 0) >= 10

/** Todo el sonido a 8 kHz en un canal. */
async function decode(track) {
  const duration = await track.computeDuration()
  const out = new Float32Array(Math.ceil(duration * RATE) + 1)
  const count = new Uint16Array(out.length)
  let blocks = 0
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
    const ratio = RATE / buffer.sampleRate
    for (let i = 0; i < buffer.length; i++) {
      const at = Math.floor((timestamp + i / buffer.sampleRate) * RATE + 1e-6)
      if (at < 0 || at >= out.length) continue
      let v = 0
      for (const c of channels) v += c[i]
      out[at] += v / channels.length
      count[at]++
    }
    if (ratio > 1) continue
    if (++blocks % 200 === 0) await pause()
  }
  for (let i = 0; i < out.length; i++) if (count[i] > 1) out[i] /= count[i]
  return out
}

/** El sonido de un archivo, o null si no tiene. El programa lo saca con ffmpeg y lo guarda, para no volver a leer el vídeo. */
async function listen({ id, kind }) {
  const file = await original(id, kind)
  if (native() && file?.path) {
    const data = await disk.listen(id, file.path)
    if (!data?.length) return null
    const short = new Int16Array(data.buffer, data.byteOffset, data.length >> 1)
    const out = new Float32Array(short.length)
    for (let i = 0; i < out.length; i++) out[i] = short[i] / 32768
    return out
  }
  const track = (await preview(id, kind))?.audio
  return track ? decode(track) : null
}

/** Hace `work` con cada elemento, varios a la vez. */
async function pool(items, work) {
  const queue = [...items]
  try {
    await Promise.all(Array.from({ length: Math.min(LANES, items.length) }, async () => { while (queue.length) await work(queue.shift()) }))
  } finally { queue.length = 0 } // si se cancela, no se empieza ninguno más
}

/**
 * Busca el audio de cada vídeo. Devuelve { found: [{ video, audio, offset, score, from, to }], silent, failed }: `offset` es el segundo del audio
 * que suena cuando empieza el vídeo; `from` y `to`, el trozo del vídeo que cubre. `silent`: sin sonido; `failed`: no se han podido leer.
 */
export async function matchAll(videos, audios, onProgress = () => {}) {
  const worker = new Worker(new URL('./match.worker.js', import.meta.url), { type: 'module' })
  const waiting = new Map()
  let count = 0
  worker.onmessage = ({ data }) => { const w = waiting.get(data.n); waiting.delete(data.n); if (w) { if (data.error) w[1](new Error(data.error)); else w[0](data.found) } }
  worker.onerror = (e) => { for (const [, reject] of waiting.values()) reject(new Error(e.message || 'No se ha podido comparar el sonido.')); waiting.clear() }
  const compare = (samples) => new Promise((resolve, reject) => { const n = ++count; waiting.set(n, [resolve, reject]); worker.postMessage({ n, samples }, [samples.buffer]) })
  const [found, silent, failed] = [[], [], []]
  const total = videos.length + audios.length
  let done = 0
  const step = () => { done++; onProgress(`Escuchando ${done} de ${total}`, done / total) }
  const hear = async (file) => {
    try {
      const samples = await listen(file)
      if (!samples) silent.push(file.id)
      return samples
    } catch (e) { console.warn('Escuchar:', file.name, e); failed.push(file.id); return null }
  }
  try {
    onProgress(`Escuchando ${total} archivos`, 0)
    await pool(audios, async (audio) => { const samples = await hear(audio); if (samples) worker.postMessage({ mic: audio.id, samples }, [samples.buffer]); step() })
    await pool(videos, async (video) => {
      const samples = await hear(video)
      if (samples) found.push(...(await compare(samples)).map((f) => ({ video: video.id, ...f })))
      step()
    })
  } finally { worker.terminate() }
  const place = new Map(videos.map((v, i) => [v.id, i]))
  return { found: found.sort((a, b) => place.get(a.video) - place.get(b.video) || a.from - b.from), silent, failed }
}
