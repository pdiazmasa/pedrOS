/** Abrir, medir y convertir vídeos en este dispositivo. No se sube nada. */
import {
  ALL_FORMATS, BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, CanvasSink, Conversion, Input, Mp4OutputFormat, Output, StreamTarget, VideoSampleSink,
} from 'mediabunny'

const even = (n) => Math.round(n / 2) * 2

/** Bits y color a partir de la cabecera del códec (hvcC) o del perfil (H.264). */
function pixels(codec, config) {
  if (codec === 'avc') {
    const profile = config?.codec?.slice(5, 7).toLowerCase()
    return { '7a': '4:2:2 10 bits', '6e': '4:2:0 10 bits', 'f4': '4:4:4' }[profile] ?? '4:2:0 8 bits'
  }
  if (codec === 'hevc' && config?.description) {
    const { buffer, byteOffset } = ArrayBuffer.isView(config.description) ? config.description : { buffer: config.description, byteOffset: 0 }
    const head = new Uint8Array(buffer, byteOffset)
    return `${['4:0:0', '4:2:0', '4:2:2', '4:4:4'][head[16] & 3]} ${(head[17] & 7) + 8} bits`
  }
  return ''
}

export async function openVideo(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('Este archivo no tiene vídeo.')
  const audio = await input.getPrimaryAudioTrack()
  const [codec, config, width, height, duration, stats, decodable] = await Promise.all([
    track.getCodec(), track.getDecoderConfig(), track.getDisplayWidth(), track.getDisplayHeight(), input.computeDuration(), track.computePacketStats(200), track.canDecode(),
  ])
  return {
    input, track, width, height, duration, decodable,
    info: {
      size: file.size, codec, codecString: config?.codec ?? null, pixels: pixels(codec, config), width, height,
      fps: Math.round(stats.averagePacketRate * 100) / 100, duration,
      mbps: Math.round((file.size * 8) / duration / 1e6),
      audio: audio ? { codec: await audio.getCodec(), decodable: await audio.canDecode() } : null, decodable,
    },
  }
}

export const previewSink = (video) => new CanvasSink(video.track, { width: Math.min(1280, video.width), poolSize: 2 })

/** Fotogramas por segundo que este dispositivo descodifica: por encima de los del vídeo, se ve fluido. */
export async function measureDecode(video, start = 0) {
  let count = 0
  let format = null
  let from = 0
  for await (const sample of new VideoSampleSink(video.track).samples(start)) {
    if (!count) { from = performance.now(); format = sample.format }
    sample.close()
    count++
    if (count > 400 || performance.now() - from > 5000) break
  }
  const seconds = (performance.now() - from) / 1000
  return { fps: count > 1 ? Math.round((count - 1) / seconds) : 0, format }
}

async function pickEncoder(options) {
  for (const codec of ['avc', 'hevc']) {
    if (await canEncodeVideo(codec, { ...options, hardwareAcceleration: 'prefer-hardware' })) return { codec, hardware: true }
  }
  for (const codec of ['avc', 'hevc']) if (await canEncodeVideo(codec, options)) return { codec, hardware: false }
  throw new Error('Este navegador no puede crear un vídeo de este tamaño.')
}

/**
 * Convierte el tramo a MP4 dibujando cada fotograma en un lienzo, como hará el editor.
 * `short` es el lado corto (2160 = 4K). Se cancela con `signal`.
 */
export async function convert(video, { short, bitrate, start, end, target, keyFrameInterval, onProgress, signal }) {
  const scale = short / Math.min(video.width, video.height)
  const width = even(video.width * scale)
  const height = even(video.height * scale)
  const frameRate = video.info.fps
  const encoder = await pickEncoder({ width, height, bitrate, frameRate })
  if (!(await canEncodeAudio('aac'))) (await import('@mediabunny/aac-encoder')).registerAacEncoder()
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target })
  const conversion = await Conversion.init({
    input: video.input,
    output,
    trim: { start, end },
    tracks: 'primary',
    video: {
      codec: encoder.codec, bitrate, keyFrameInterval, forceTranscode: true, allowRotationMetadata: false, processedWidth: width, processedHeight: height,
      process: (sample) => { sample.draw(context, 0, 0, width, height); return canvas },
    },
    audio: { codec: 'aac', bitrate: 256000 },
    showWarnings: false,
  })
  const lost = conversion.discardedTracks.map(({ track, reason }) => `${track.type}: ${reason}`)
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === 'video')) throw new Error(`No se puede convertir (${lost.join(', ')}).`)
  conversion.onProgress = onProgress
  const cancel = () => conversion.cancel()
  if (signal.aborted) throw new DOMException('', 'AbortError')
  signal.addEventListener('abort', cancel)
  const from = performance.now()
  try {
    await conversion.execute()
  } catch (e) {
    if (signal.aborted) throw new DOMException('', 'AbortError')
    throw e
  } finally {
    signal.removeEventListener('abort', cancel)
  }
  return { width, height, ...encoder, video: Math.round((end - start) * 10) / 10, seconds: Math.round((performance.now() - from) / 100) / 10, lost }
}

/** Archivo privado del navegador, para no llenar la memoria. Si no se puede, va a memoria. */
export async function privateFile(name) {
  try {
    const folder = await navigator.storage.getDirectory()
    const handle = await folder.getFileHandle(name, { create: true })
    const target = new StreamTarget(await handle.createWritable(), { chunked: true })
    return { target, where: 'disco', read: () => handle.getFile() }
  } catch (e) {
    console.warn('Sin disco privado:', e)
    const target = new BufferTarget()
    return { target, where: 'memoria', read: async () => new File([target.buffer], name, { type: 'video/mp4' }) }
  }
}

export const canPickFile = () => 'showSaveFilePicker' in window
/** Pregunta dónde guardar (ordenador) y escribe ahí directamente. */
export async function chosenFile(suggestedName) {
  const handle = await window.showSaveFilePicker({ suggestedName, types: [{ description: 'Vídeo', accept: { 'video/mp4': ['.mp4'] } }] })
  return { target: new StreamTarget(await handle.createWritable(), { chunked: true }), where: 'carpeta', read: () => handle.getFile() }
}

export function describeDevice() {
  const gl = document.createElement('canvas').getContext('webgl')
  const debug = gl?.getExtension('WEBGL_debug_renderer_info')
  return {
    browser: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? null,
    gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) ?? null,
  }
}
