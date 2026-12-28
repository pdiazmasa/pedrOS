/** Voz en off: graba el micrófono y lo guarda como WAV en la carpeta del proyecto. */
import { disk, DiskFile } from './disk'

export const canRecord = disk ? disk.version >= 5 : Boolean(navigator.mediaDevices?.getUserMedia)

/** Empieza a grabar. Devuelve { stop() → { data, rate, duration }, cancel(), level() }. */
export async function record() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
  const context = new AudioContext()
  const source = context.createMediaStreamSource(stream)
  const code = 'registerProcessor("grabar", class extends AudioWorkletProcessor { process([input]) { if (input[0]) this.port.postMessage(input[0].slice()); return true } })'
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  await context.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  const node = new AudioWorkletNode(context, 'grabar', { numberOfOutputs: 0 })
  const chunks = []
  let loud = 0
  node.port.onmessage = ({ data }) => { chunks.push(data); loud = Math.max(loud * 0.92, ...data.map(Math.abs)) }
  source.connect(node)
  const close = () => { for (const track of stream.getTracks()) track.stop(); context.close() }
  return {
    level: () => loud,
    cancel: close,
    stop() {
      const rate = context.sampleRate
      close()
      const data = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
      let at = 0
      for (const chunk of chunks) { data.set(chunk, at); at += chunk.length }
      return { data, rate, duration: data.length / rate }
    },
  }
}

/** WAV de 16 bits. */
function wav({ data, rate }) {
  const bytes = new DataView(new ArrayBuffer(44 + data.length * 2))
  const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes.setUint8(at + i, value.charCodeAt(i)) }
  text(0, 'RIFF'); bytes.setUint32(4, 36 + data.length * 2, true); text(8, 'WAVEfmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true)
  bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * 2, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true); text(36, 'data'); bytes.setUint32(40, data.length * 2, true)
  for (let i = 0; i < data.length; i++) bytes.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true)
  return new Uint8Array(bytes.buffer)
}

/** Guarda un sonido en la carpeta del proyecto. Devuelve el archivo, listo para importar. */
export async function saveSound(sound, folder, name = `Voz en off ${new Date().toLocaleString('sv-SE').replaceAll(':', '.')}`) {
  const data = wav(sound)
  return disk ? new DiskFile(await disk.saveFile(folder, `${name}.wav`, data)) : new File([data], `${name}.wav`, { type: 'audio/wav' })
}
