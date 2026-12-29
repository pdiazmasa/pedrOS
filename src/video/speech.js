/** Subtítulos automáticos: junta la voz de los clips y se la pasa al reconocedor del programa. */
import { disk } from './disk'
import { preview } from './library'
import { durationOf, soundtrack } from './model'
import { scheduleSound } from './sound'

const RATE = 16000
export const canTranscribe = () => (disk?.version ?? 0) >= 2

/** Palabras con tiempos del montaje. La música y los efectos no cuentan; el sonido separado de un clip, sí. */
export async function transcribe(project, language, onProgress) {
  const context = new OfflineAudioContext(1, Math.max(RATE, Math.ceil(durationOf(project) * RATE)), RATE)
  let voices = 0
  for (const sound of soundtrack({ ...project, overlays: [], audio: project.audio.filter((a) => project.media[a.media].kind === 'video') })) {
    const source = await preview(sound.media, project.media[sound.media].kind)
    if (!source?.audio) continue
    voices++
    await scheduleSound(context, context.destination, source, { ...sound, volume: 1, gain: 1, keys: null, denoise: false }, 0)
  }
  if (!voices) throw new Error('Estos clips no tienen sonido.')
  return hear(await context.startRendering(), language, onProgress)
}

/** Palabras de un archivo entero, con sus propios tiempos. */
export async function transcribeFile(id, kind, language) {
  if (!canTranscribe()) throw new Error('hace falta el programa de Windows')
  const source = await preview(id, kind)
  if (!source) throw new Error('no está en este ordenador')
  if (!source.audio) return []
  const duration = await source.audio.computeDuration()
  const context = new OfflineAudioContext(1, Math.max(RATE, Math.ceil(duration * RATE)), RATE)
  await scheduleSound(context, context.destination, source, { at: 0, in: 0, out: duration, volume: 1 }, 0)
  return hear(await context.startRendering(), language, () => {})
}

async function hear(sound, language, onProgress) {
  const data = sound.getChannelData(0)
  const samples = new Int16Array(data.length)
  for (let i = 0; i < data.length; i++) samples[i] = Math.max(-1, Math.min(1, data[i])) * 32767
  const off = disk.onTranscribing(onProgress)
  try {
    return await disk.transcribe(samples, language)
  } catch (e) {
    // Electron antepone el nombre de la llamada al mensaje.
    const message = e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
    if (message === 'Cancelado') throw new DOMException('', 'AbortError')
    throw new Error(message)
  } finally {
    off()
  }
}
export const stopTranscribing = () => disk.stopTranscribing()
