import { useEffect, useRef, useSyncExternalStore } from 'react'
import { warmEffect } from './effects'
import { newTransition } from './model'
import { drawFrame } from './render'
import { onShots, shots } from './shots'

/** Muestras de transiciones y filtros: tus tomas (o dos paisajes de mentira, si aún no hay) pasadas por el mismo dibujo que el vídeo. */
const [W, H] = [240, 135]
function scene(sky, land, light) {
  const [w, h] = [192, 108]
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  const back = ctx.createLinearGradient(0, 0, 0, h)
  sky.forEach((color, i) => back.addColorStop(i / (sky.length - 1), color))
  ctx.fillStyle = back
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = light.color
  ctx.beginPath(); ctx.arc(light.x, light.y, light.r, 0, 7); ctx.fill()
  land.forEach((color, n) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 4) ctx.lineTo(x, 62 + n * 16 + Math.sin(x / (21 + n * 9) + n * 2.1 + light.x) * (11 - n * 2))
    ctx.lineTo(w, h)
    ctx.fill()
  })
  return { width: w, height: h, draw: (target, ...box) => target.drawImage(canvas, ...box) }
}
let scenes = null
const made = () => (scenes ??= [
  scene(['#28406e', '#d9795d', '#f6c56f'], ['#6b4a63', '#3f3350', '#241f38'], { x: 132, y: 58, r: 13, color: '#ffe9b0' }),
  scene(['#0d5a78', '#5fb6bd', '#d8efe2'], ['#3f8f7a', '#22685f', '#123f45'], { x: 46, y: 26, r: 9, color: '#ffffff' }),
])

// Se pintan poco a poco: una pestaña con cincuenta muestras no puede parar el programa.
const queue = new Set()
let pumping = false
function pump() {
  const from = performance.now()
  for (const work of queue) { queue.delete(work); work(); if (performance.now() - from > 8) break }
  pumping = queue.size > 0
  if (pumping) requestAnimationFrame(pump)
}
/** Lo pinta en cuanto haya un hueco. Devuelve cómo cancelarlo. */
function soon(work) {
  queue.add(work)
  if (!pumping) { pumping = true; requestAnimationFrame(pump) }
  return () => queue.delete(work)
}

const LENGTH = 1.1 // s que dura la muestra
/** `enter` o `exit`: animación de entrada o de salida. */
export default function Sample({ text, transition, filter, color, grade, enter, exit, loop, effect }) {
  const ref = useRef(null)
  const frame = useRef(0)
  const mine = useSyncExternalStore(onShots, shots)
  const paint = (p) => {
    const [a, b] = mine.length ? [mine[0], mine[1] ?? made()[1]] : made()
    const look = { zoom: 1, x: 0, y: 0, speed: 1 }
    const clips = transition
      ? [{ id: 'a', at: 0, in: 0, out: 2, ...look }, { id: 'b', at: 1, in: 0, out: 2, ...look, transition: { ...newTransition(transition), duration: 1 } }]
      : [{ id: 'a', at: 0, in: 0, out: 1, ...look, filter, color, grade, enter: enter && { type: enter, duration: 1 }, exit: exit && { type: exit, duration: 1 }, loop: loop && { type: loop, speed: 1 } }]
    const letters = text && [{ id: 't', at: 0, duration: 1, text: 'Título', size: 0.34, x: 0.5, y: 0.5, color: '#ffffff', enter: enter && { type: enter, duration: 1 }, exit: exit && { type: exit, duration: 1 }, loop: loop && { type: loop, speed: loop === 'spread' ? 3 : 1 } }]
    const project = { format: '16:9', media: {}, clips: text ? [] : clips, background: text ? '#23262d' : undefined, audio: [], texts: letters || [], overlays: [], captions: [], captionStyle: {}, effects: effect ? [{ id: 'e', type: effect, at: 0, duration: 9, amount: 1 }] : [] }
    drawFrame(ref.current.getContext('2d', { alpha: false }), W, H, project, transition ? 1 + p : enter || exit || loop || effect ? p : 0, new Map([['a', a], ['b', b]]))
  }
  const rest = effect ? 0.12 : text ? (exit ? 0.6 : 0.4) : transition === 'black' || transition === 'white' ? 0.28 : transition === 'flash' ? 0.62 : transition === 'filmburn' || transition === 'ink' ? 0.42 : 0.5
  useEffect(() => {
    let drop = () => {}
    let gone = false
    const put = () => { if (!gone) drop = soon(() => ref.current && paint(rest)) }
    // Solo las que se ven; las demás, cuando se llegue a ellas.
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { watch.disconnect(); if (effect) warmEffect(effect).then(put); else put() } }, { rootMargin: '150px' })
    watch.observe(ref.current)
    return () => { gone = true; watch.disconnect(); drop(); cancelAnimationFrame(frame.current) }
  }, [mine, JSON.stringify([text, transition, filter, color, grade, enter, exit, loop, effect])]) // eslint-disable-line react-hooks/exhaustive-deps  
  function play() {
    if (!transition && !enter && !exit && !loop && !effect) return
    cancelAnimationFrame(frame.current)
    const from = performance.now()
    const step = () => {
      const t = ((performance.now() - from) / 1000) % (LENGTH + 0.5)
      paint(Math.min(0.999, t / LENGTH))
      frame.current = requestAnimationFrame(step)
    }
    step()
  }
  return <canvas ref={ref} width={W} height={H} onPointerEnter={play} onPointerLeave={() => { cancelAnimationFrame(frame.current); paint(rest) }} className="block aspect-video w-full bg-foreground/[.06]" />
}
