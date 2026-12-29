/** Nivel del sonido que está saliendo, para enseñarlo. */
let analysers = null
/** Pone el medidor delante de la salida. Devuelve dónde hay que conectar el sonido. */
export function meterOn(context) {
  const input = context.createGain()
  const split = context.createChannelSplitter(2)
  input.channelCountMode = 'explicit'
  input.channelCount = 2
  input.connect(context.destination)
  input.connect(split)
  analysers = [0, 1].map((c) => { const node = context.createAnalyser(); node.fftSize = 2048; split.connect(node, c); return node })
  return input
}
const samples = new Float32Array(2048)
/** Pico de cada lado, en decibelios (0 es el máximo). */
export const levels = () => (analysers ?? []).map((node) => { node.getFloatTimeDomainData(samples); let top = 0; for (const v of samples) top = Math.max(top, Math.abs(v)); return 20 * Math.log10(top + 1e-6) })
