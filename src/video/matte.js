/**
 * Recorte de precisión: qué parte de cada fotograma es la persona o el objeto elegido (desktop/recortar.cjs).
 * Queda en un vídeo en grises en este ordenador; el proyecto guarda `clip.matte`: { id, from, to, marks: [{ t, mask }] }, y con eso se puede repetir.
 * Con `clip.person` ({ color, filter, lut, grade }) no se quita el fondo: lo recortado lleva ese color, y el fondo, el del clip.
 */
import { CanvasSink } from 'mediabunny'
import { disk, DiskFile } from './disk'
import { original } from './library'
import { openVideo } from './media'

export const canCut = (disk?.version ?? 0) >= 11
export const canCutPhotos = (disk?.version ?? 0) >= 13
const NEEDED = 'Para esto hace falta la última versión de Editeitor. Ciérralo y vuelve a abrirlo.'
const MARGIN = 0.4 // s de más por cada lado, para poder alargar un poco el clip
const RATE = 25 // el vídeo en grises va a ritmo fijo; el instante de verdad de cada fotograma está en `times`
const plain = (e) => new Error(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))

/* ── Hacerlo ── */
export const isPhoto = (media) => media?.kind === 'image'
const sizeOf = ({ width, height }) => ({ width, height })
async function fileOf(clip, media) {
  if (!canCut || (isPhoto(media) && !canCutPhotos)) throw new Error(NEEDED)
  const file = await original(clip.media, media.kind)
  if (!(file instanceof DiskFile)) throw new Error('Falta el archivo original de este clip.')
  return file
}
/** Qué se recortaría en el segundo `time` del original con esos clics: { mask, alpha, width, height }. */
export async function tryMark(clip, media, time, options) {
  const file = await fileOf(clip, media)
  try { return await disk.markCut(file.path, { time: isPhoto(media) ? 0 : time, ...sizeOf(media), ...options }) } catch (e) { throw plain(e) }
}

/** Lo que se apunta en el clip antes de empezar. Sin `marks`, todas las personas. */
export const newMatte = (clip, media, marks = []) => ({
  id: crypto.randomUUID().replaceAll('-', ''), ...(isPhoto(media) ? { photo: true, from: 0, to: 0.04 } : { from: Math.max(0, clip.in - MARGIN), to: Math.min(media.duration, (clip.hold ? clip.in : clip.out) + MARGIN) }), ...(marks.length && { marks }),
})
/** Recorta `clip.matte`. Al acabar ya se ve, esté abierto el proyecto que esté. */
export async function cutClip(clip, media, say = () => {}, signal) {
  const file = await fileOf(clip, media)
  const { id, from, to, marks = [] } = clip.matte
  const off = disk.onCutting(({ stage, progress }) => { try { say(`${stage === 'model' ? 'Bajando lo necesario (solo la primera vez)' : 'Recortando'} · ${Math.round(progress * 100)} %`) } catch { /* cancelado: lo para la señal */ } })
  const stop = () => disk.stopCut()
  signal?.addEventListener('abort', stop)
  try {
    await disk.cut(id, file.path, { from, to, fps: media.fps || 30, marks, ...sizeOf(media) })
    opened.delete(id)
    await loadMattes({ clips: [clip], overlays: [] })
    for (const l of listeners) l(true)
  } catch (e) { throw plain(e) } finally { off(); signal?.removeEventListener('abort', stop) }
}
/** Si el recorte vale para todo el clip, que quizá se ha alargado después. */
export const covers = ({ matte, hold, in: from, out: to }) => Boolean(matte) && (matte.photo || (matte.from <= from + 0.05 && matte.to >= (hold ? from : to) - 0.05))

/* ── Leerlo ── */
const opened = new Map() // id → { video, times, width, height }, o null si no está en este ordenador
const opening = new Map()
const wanted = (project) => [...project.clips, ...project.overlays].filter((c) => c.matte)
/** Abre los recortes del proyecto. Devuelve si hay alguno nuevo. */
export async function loadMattes(project) {
  const ids = [...new Set(wanted(project).map((c) => c.matte.id))].filter((id) => !opened.has(id))
  if (!ids.length) return false
  await Promise.all(ids.map((id) => {
    if (!opening.has(id)) opening.set(id, (async () => {
      const found = canCut ? await disk.matte(id) : null
      const video = found && await openVideo(new DiskFile({ ...found, name: id, kind: 'video' }))
      opened.set(id, found && { video: video.track, times: found.times, width: found.width, height: found.height })
    })().finally(() => opening.delete(id)))
    return opening.get(id)
  }))
  for (const l of listeners) l()
  return true
}
const listeners = new Set()
/** Avisa al abrirse un recorte; con `true`, si acaba de hacerse. */
export const onMattes = (l) => { listeners.add(l); return () => listeners.delete(l) }
/** undefined: aún no se sabe. */
export const matteState = (clip) => { const known = clip.matte && opened.get(clip.matte.id); return known === undefined ? undefined : known === null ? 'missing' : 'ready' }
/** Para exportar: mejor parar que sacar el vídeo sin su recorte. */
export async function requireMattes(project) {
  await loadMattes(project)
  for (const clip of wanted(project)) {
    const name = project.media[clip.media]?.name ?? 'un clip'
    if (!opened.get(clip.matte.id)) throw new Error(`El recorte de ${name} no está en este ordenador. Elige el clip y pulsa «Repetir el recorte».`)
    if (!covers(clip)) throw new Error(`El recorte de ${name} no llega a todo el clip. Elígelo y pulsa «Repetir el recorte».`)
  }
}

function indexOf(times, at) {
  let [low, high] = [0, times.length - 1]
  while (low < high) { const mid = (low + high) >> 1; if (times[mid] < at) low = mid + 1; else high = mid }
  return low > 0 && at - times[low - 1] < times[low] - at ? low - 1 : low
}
/** Da el recorte de cada fotograma que se pide. Lo rápido es pedirlos seguidos. `keep`: cuántos se usan a la vez. `back`: se piden del final al principio. */
export class MatteReader {
  constructor(clip, width = Infinity, keep = 3, back = false) { this.back = back; this.info = clip.matte && opened.get(clip.matte.id); this.width = width; this.keep = keep; this.last = new Map(); this.position = -1 }

  /** `at`: instante del fotograma en el original. */
  async get(at) {
    if (!this.info || this.closed) return undefined
    const { times, video, width } = this.info
    const index = indexOf(times, at)
    // Fuera de lo recortado (el clip se ha alargado), nada.
    if (Math.abs(times[index] - at) > 0.12) return undefined
    if (this.last.has(index)) return this.last.get(index)
    if (!this.frames || index <= this.position || index - this.position > 40) {
      const first = this.back ? Math.max(0, index - 7) : index // hacia atrás se leen unos cuantos de una vez
      await this.frames?.return()
      this.frames = new CanvasSink(video, { width: Math.max(16, Math.round(Math.min(width, this.width))), fit: 'fill', height: Math.max(16, Math.round((Math.min(width, this.width) * this.info.height) / width)), poolSize: this.keep + 2 }).canvases((first + 0.2) / RATE)
    }
    let frame
    do {
      frame = (await this.frames.next()).value
      if (!frame) return undefined
      this.position = Math.round(frame.timestamp * RATE)
      if (!this.back && this.position < index) continue
      this.last.set(this.position, frame.canvas)
      if (this.last.size > this.keep) this.last.delete(this.last.keys().next().value)
    } while (this.position < index)
    return frame.canvas
  }

  close() { this.closed = true; this.frames?.return().catch(() => {}); this.frames = null }
}
/** El de una foto: el mismo todo el rato. */
export async function photoMatte(clip) {
  const info = clip.matte && opened.get(clip.matte.id)
  if (!info) return undefined
  // Una copia en la memoria del ordenador: lo que solo está en la gráfica se borra si esta se reinicia.
  const keep = (frame) => { if (!frame) return undefined; const copy = new OffscreenCanvas(frame.width, frame.height); copy.getContext('2d', { willReadFrequently: true }).drawImage(frame, 0, 0); return copy }
  const read = async () => { const reader = new MatteReader(clip); try { return keep(await reader.get(0)) } finally { reader.close() } }
  return (info.photo ??= read())
}
/** El recorte en 256 × 256, para partir de él al corregirlo: tramos seguidos, empezando por los que no. */
export async function maskAt(clip, at) {
  await loadMattes({ clips: [clip], overlays: [] })
  const reader = new MatteReader(clip)
  try {
    const canvas = await reader.get(at)
    if (!canvas) return null
    const small = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true })
    small.imageSmoothingQuality = 'high'
    small.drawImage(canvas, 0, 0, 256, 256)
    const { data } = small.getImageData(0, 0, 256, 256)
    const runs = []
    let [on, n] = [false, 0]
    for (let i = 0; i < data.length; i += 4) { if (data[i] > 127 === on) n++; else { runs.push(n); on = !on; n = 1 } }
    runs.push(n)
    return runs
  } finally { reader.close() }
}

/* ── De gris a transparencia, en la gráfica ── */
let gpu = null
function start() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()
  const add = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s) }
  add(gl.VERTEX_SHADER, `#version 300 es
    out vec2 p; void main() { p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); p.y = 1. - p.y; }`)
  // Los extremos se limpian: el vídeo comprimido deja un gris casi negro donde no hay nada.
  add(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec2 p; out vec4 o; uniform sampler2D a, b; uniform float f, core;
    void main() { float v = clamp((mix(texture(a, p).r, texture(b, p).r, f) - .025) / .95, 0., 1.); if (core > 0.) v = smoothstep(.8, .99, v); o = vec4(v); }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('Recorte:', gl.getProgramInfoLog(program)); return null }
  gl.useProgram(program)
  ;['a', 'b'].forEach((name, i) => {
    gl.uniform1i(gl.getUniformLocation(program, name), i)
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
  })
  return { canvas, gl, f: gl.getUniformLocation(program, 'f'), core: gl.getUniformLocation(program, 'core') }
}
/** Como un fotograma, pero blanco y con la transparencia del recorte. `mix`: cuánto se acerca al siguiente. `core`: solo lo que es del todo suyo. */
export function stencilOf(frame, mix = 0, core = false) {
  const canvas = frame.matte
  return {
    at: frame.at, media: frame.media, width: frame.width, height: frame.height,
    draw(ctx, ...box) {
      if (!gpu || gpu.gl.isContextLost()) gpu = start()
      if (!gpu) return
      const { gl } = gpu
      if (gpu.canvas.width !== canvas.width || gpu.canvas.height !== canvas.height) Object.assign(gpu.canvas, { width: canvas.width, height: canvas.height })
      gl.viewport(0, 0, canvas.width, canvas.height)
      const next = mix > 0 && frame.next?.matte
      ;[canvas, next || null].forEach((image, i) => { if (image) { gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image) } })
      gl.uniform1f(gpu.f, next ? mix : 0)
      gl.uniform1f(gpu.core, core ? 1 : 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      ctx.drawImage(gpu.canvas, ...box)
    },
  }
}
