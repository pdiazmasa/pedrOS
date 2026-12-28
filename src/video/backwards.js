/** Fotogramas del final al principio: se leen hacia delante unos pocos y se entregan al revés. */
import { CanvasSink } from 'mediabunny'

const MOST = 8 // fotogramas a la vez en memoria
/** `width`: ancho al que se dibujan. Da { canvas, timestamp } desde `from` hacia `to` (`from` > `to`). */
export async function* framesBackwards(video, width, from, to, fps = 30) {
  const sink = new CanvasSink(video, { width })
  const span = Math.min(0.4, MOST / fps)
  let end = from
  let last = Infinity
  while (end > to - 1e-6) {
    const start = Math.max(0, end - span)
    const batch = []
    for await (const frame of sink.canvases(start, end + 1e-4)) if (frame.timestamp < last - 1e-5) batch.push(frame)
    for (const frame of batch.reverse()) { last = frame.timestamp; yield frame }
    if (start <= Math.max(0, to)) return
    end = start
  }
}
