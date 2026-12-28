/** Mide el movimiento de la cámara fuera de la ventana, para no frenar el editor. */
import { cameraOf, flowBetween, pyramid } from './motion'

let before = null
self.onmessage = ({ data: { rgba, width, height } }) => {
  const now = pyramid(new Uint8ClampedArray(rgba), width, height)
  const flow = before && flowBetween(before, now, 2)
  // Un cambio de plano no es movimiento de cámara.
  const step = flow && flow.error < 0.12 ? cameraOf(flow, before[0]) : { x: 0, y: 0, angle: 0 }
  before = now
  self.postMessage(step)
}
