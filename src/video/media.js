/** Abrir, medir y convertir vídeos en este dispositivo. No se sube nada. */
import {
  ALL_FORMATS, canEncodeAudio, canEncodeVideo, Conversion, Input, Mp4OutputFormat, Output, StreamTarget, VideoSampleSink,
} from 'mediabunny'
import { sourceOf } from './disk'

const even = (n) => Math.round(n / 2) * 2

/** Lo que falla por dentro, dicho para quien edita. */
function explain(file) {
  return (e) => {
    if (/unrecognizable|could not be decoded|unsupported/i.test(`${e.name} ${e.message}`)) throw new Error(`«${file.name}» está dañado o no se puede leer.`, { cause: e })
    throw e
  }
}
/** Una foto. `blob`: su contenido. */
export const openImage = (blob, file) => createImageBitmap(blob).catch(explain(file))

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
  const input = new Input({ source: sourceOf(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack().catch(explain(file))
  if (!track) throw new Error(`«${file.name}» no tiene vídeo.`)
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

/** Abre un audio (o el sonido de un vídeo). */
export async function openAudio(file) {
  const input = new Input({ source: sourceOf(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryAudioTrack().catch(explain(file))
  if (!track || !(await track.canDecode())) throw new Error(`No se puede leer el sonido de «${file.name}».`)
  return { input, duration: await input.computeDuration([track]) }
}

/** ¿Lee este dispositivo el original con soltura? Entonces no hace falta copia ligera. */
export async function readsFast(video) {
  let count = 0
  let from = 0
  for await (const sample of new VideoSampleSink(video.track).samples()) {
    if (!count) from = performance.now()
    sample.close()
    count++
    if (count > 200 || performance.now() - from > 1000) break
  }
  const fps = (count - 1) / ((performance.now() - from) / 1000)
  return count > 10 && fps > video.info.fps * 2.5 // en una transición se leen dos a la vez
}

/** `wanted`: el códec que se prueba primero. */
export async function pickEncoder(options, wanted = 'avc') {
  const codecs = wanted === 'hevc' ? ['hevc', 'avc'] : ['avc', 'hevc']
  for (const codec of codecs) {
    if (await canEncodeVideo(codec, { ...options, hardwareAcceleration: 'prefer-hardware' })) return { codec, hardware: true }
  }
  for (const codec of codecs) if (await canEncodeVideo(codec, options)) return { codec, hardware: false }
  throw new Error('Este navegador no puede crear un vídeo de este tamaño.')
}

/** Windows no codifica AAC a más de 192 kbps. */
export const AAC = { codec: 'aac', bitrate: 192000 }
export async function ensureAac() {
  if (!(await canEncodeAudio('aac', { bitrate: AAC.bitrate, numberOfChannels: 2, sampleRate: 48000 }))) (await import('@mediabunny/aac-encoder')).registerAacEncoder()
}

/** Convierte el vídeo entero a MP4. `short` es el lado corto. Se cancela con `signal`; `pace` se espera en cada fotograma, para poder parar. */
export async function convert(video, { short, bitrate, target, keyFrameInterval, onProgress, signal, pace }) {
  const scale = short / Math.min(video.width, video.height)
  const width = even(video.width * scale)
  const height = even(video.height * scale)
  const { fps } = video.info
  const frameRate = fps > 35 ? fps / 2 : fps // con la mitad basta para editar y tarda mucho menos
  const encoder = await pickEncoder({ width, height, bitrate, frameRate })
  await ensureAac()
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target })
  const conversion = await Conversion.init({
    input: video.input,
    output,
    trim: { start: 0 },
    tracks: 'primary',
    video: {
      codec: encoder.codec, bitrate, keyFrameInterval, frameRate, forceTranscode: true, allowRotationMetadata: false, processedWidth: width, processedHeight: height,
      process: async (sample) => { await pace(); sample.draw(context, 0, 0, width, height); return canvas },
    },
    audio: AAC,
    showWarnings: false,
  })
  const lost = conversion.discardedTracks.map(({ track, reason }) => `${track.type}: ${reason}`)
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === 'video') || (video.info.audio?.decodable && !conversion.utilizedTracks.some((t) => t.type === 'audio'))) throw new Error(`No se puede convertir (${lost.join(', ')}).`)
  conversion.onProgress = onProgress
  const cancel = () => conversion.cancel()
  if (signal.aborted) throw new DOMException('', 'AbortError')
  signal.addEventListener('abort', cancel)
  try {
    await conversion.execute()
  } catch (e) {
    if (signal.aborted) throw new DOMException('', 'AbortError')
    throw e
  } finally {
    signal.removeEventListener('abort', cancel)
  }
  return { width, height, lost }
}

export const canPickFile = () => 'showSaveFilePicker' in window
/** Pregunta dónde guardar (ordenador) y escribe ahí directamente. */
export async function chosenFile(suggestedName) {
  const accept = suggestedName.endsWith('.mov') ? { 'video/quicktime': ['.mov'] } : { 'video/mp4': ['.mp4'] }
  const handle = await window.showSaveFilePicker({ suggestedName, types: [{ description: 'Vídeo', accept }] })
  return new StreamTarget(await handle.createWritable(), { chunked: true })
}

/** Sin selector (móvil): se escribe en el disco privado y al terminar se comparte. */
export async function temporaryFile(name) {
  const handle = await (await navigator.storage.getDirectory()).getFileHandle('exportado.mp4', { create: true })
  return { target: new StreamTarget(await handle.createWritable(), { chunked: true }), read: async () => new File([await handle.getFile()], name, { type: 'video/mp4' }) }
}
