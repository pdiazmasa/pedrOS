/**
 * Animaciones que escribe Claude: un programa dibuja cada fotograma en un lienzo y aquí se convierte en un vídeo.
 * El programa corre aislado: sin red, sin acceso al proyecto, a los archivos ni a la cuenta.
 */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny'
import { disk, DiskFile } from './disk'
import { fontFiles } from './fonts'
import { pickEncoder } from './media'

const SLOW = 15000 // ms que se espera a un fotograma antes de darlo por colgado
/** Lo que corre dentro del marco aislado. Se pasa como texto. */
function inside() {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const lerp = (a, b, p) => a + (b - a) * p
  const ease = {
    in: (p) => p ** 3, out: (p) => 1 - (1 - p) ** 3, inOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
    back: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
    elastic: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
    bounce: (p) => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375 },
  }
  const random = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
  const tools = {
    clamp, lerp, ease, random,
    /** Avance de 0 a 1 entre los segundos `a` y `b`. */
    tramo: (t, a, b, curve = 'inOut') => ease[curve](clamp((t - a) / (b - a))),
    /** Una imagen a partir de un texto SVG. Se pide en preparar(). */
    svg: (text) => new Promise((ok, no) => { const image = new Image(); image.onload = () => ok(image); image.onerror = () => no(new Error('El SVG no es válido.')); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}` }),
  }
  let [canvas, ctx, draw, job] = []
  const fail = (error) => parent.postMessage({ error: `${error?.message ?? error}${/<anonymous>:(\d+)/.exec(error?.stack ?? '')?.[1] ? ` (línea ${Number(/<anonymous>:(\d+)/.exec(error.stack)[1]) - 2})` : ''}` }, '*')
  addEventListener('error', (event) => fail(event.error ?? event.message))
  addEventListener('unhandledrejection', (event) => fail(event.reason))
  addEventListener('message', async ({ data }) => {
    try {
      if (data.code) {
        job = data
        canvas = new OffscreenCanvas(job.width, job.height)
        ctx = canvas.getContext('2d')
        for (const { name, weight, bytes } of job.fonts) document.fonts.add(await new FontFace(name, bytes, { weight }).load())
        const program = new Function('u', 'ancho', 'alto', 'duracion', `"use strict";${job.code}\n;return { dibujar, preparar: typeof preparar === 'function' ? preparar : null }`)(tools, job.width, job.height, job.duration)
        if (typeof program.dibujar !== 'function') throw new Error('Falta la función dibujar(ctx, t).')
        await program.preparar?.()
        draw = program.dibujar
        parent.postMessage({ ready: true }, '*')
        return
      }
      ctx.reset()
      if (!job.transparent) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, job.width, job.height) }
      await draw(ctx, data.t)
      const image = canvas.transferToImageBitmap()
      parent.postMessage({ image }, '*', [image])
    } catch (error) { fail(error) }
  })
  parent.postMessage({ hello: true }, '*')
}

/** Abre el marco aislado. Devuelve { ask(mensaje) → respuesta, close }. */
async function open() {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-9px;top:0;border:0;opacity:0;pointer-events:none'
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; img-src data:; font-src data:"><script>(${inside})()</script>`
  let waiting = null
  const listen = (event) => {
    if (event.source !== frame.contentWindow || !waiting) return
    const { resolve, reject, timer } = waiting
    waiting = null
    clearTimeout(timer)
    if (event.data?.error) reject(new Error(`La animación falla: ${String(event.data.error).slice(0, 300)}`))
    else resolve(event.data)
  }
  window.addEventListener('message', listen)
  const answer = () => new Promise((resolve, reject) => { waiting = { resolve, reject, timer: setTimeout(() => { waiting = null; reject(new Error('La animación se ha quedado colgada dibujando un fotograma.')) }, SLOW) } })
  const hello = answer()
  document.body.append(frame)
  await hello
  return {
    ask(message, transfer) { const reply = answer(); frame.contentWindow.postMessage(message, '*', transfer); return reply },
    close() { window.removeEventListener('message', listen); clearTimeout(waiting?.timer); frame.remove() },
  }
}

/** Convierte el programa en un vídeo: { data, name, extension }. Con `transparent`, el fondo queda vacío (WebM). */
export async function renderAnimation({ code, duration, fps, width, height, transparent = false, fonts = [], onProgress }) {
  const box = await open()
  const target = new BufferTarget()
  const output = new Output({ format: transparent ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  try {
    await box.ask({ code, duration, width, height, transparent, fonts: await fontFiles(fonts) })
    const bitrate = Math.round(width * height * fps * 0.2)
    const { codec } = transparent ? { codec: 'vp9' } : await pickEncoder({ width, height, bitrate, frameRate: fps })
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d', { alpha: transparent })
    const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 0.5, ...(transparent && { alpha: 'keep' }) })
    output.addVideoTrack(video, { frameRate: fps })
    await output.start()
    const total = Math.max(1, Math.round(duration * fps))
    for (let i = 0; i < total; i++) {
      const { image } = await box.ask({ t: i / fps })
      if (transparent) ctx.clearRect(0, 0, width, height)
      ctx.drawImage(image, 0, 0)
      image.close()
      await video.add(i / fps, 1 / fps)
      if (i % 10 === 0) onProgress?.(i / total)
    }
    video.close()
    await output.finalize()
    return { data: new Uint8Array(target.buffer), extension: transparent ? 'webm' : 'mp4' }
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  } finally {
    box.close()
  }
}

/** La guarda en la carpeta del proyecto. Devuelve el archivo, listo para importar. */
export async function saveAnimation({ data, extension }, folder, name) {
  const file = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'Animación'}.${extension}`
  return disk ? new DiskFile(await disk.saveFile(folder, file, data)) : new File([data], file, { type: `video/${extension}` })
}
