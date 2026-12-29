/** Compara sonidos fuera de la ventana. Mensajes: { mic, samples } guarda un audio; { n, samples } contesta { n, found }. */
import { pick, soundFrom } from './hear'

const mics = []
onmessage = ({ data }) => {
  try {
    if (data.mic) { mics.push([data.mic, soundFrom(data.samples)]); return }
    postMessage({ n: data.n, found: pick(soundFrom(data.samples), mics) })
  } catch (e) { postMessage({ n: data.n, error: e.message }) }
}
