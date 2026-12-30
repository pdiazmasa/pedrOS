/** Ayudas que miran la imagen y proponen ajustes: encuadrar a las personas, dividir por escenas y color automático. */
import { facesIn } from './faces'
import { CanvasSink } from 'mediabunny'
import { loadCutout, personIn, SIDE } from './cutout'
import { notesOf, preview } from './library'
import { whoTalks } from './talker'
import { croppedSize, FORMATS, layout, layoutOverlays, clamp, placeOf } from './model'
import { drawable, framesAt } from './player'
import { boxOf, drawFrame } from './render'
import { matchCurves, tidyGrade } from './grade'

const r3 = (n) => Math.round(n * 1000) / 1000
async function videoOf(id) {
  const video = (await preview(id, 'video'))?.video
  if (!video) throw new Error('El vídeo no está en este ordenador.')
  return video
}

/** Valores para que las personas queden en el centro: { x, keys }. */
export async function followPeople(project, clip) {
  const [W, H] = FORMATS[project.format]
  const media = project.media[clip.media]
  const size = croppedSize(clip, media)
  const box = boxOf({ ...clip, x: 0, y: 0 }, size.width, size.height, W, H)
  const spare = (box.w / W - 1) / 2 // lo que se puede mover sin que asome el borde
  if (spare < 0.02) throw new Error('El vídeo ya cabe a lo ancho: no hay nada que mover.')
  await loadCutout({ clips: [{ cutout: true }], overlays: [], texts: [] })
  const sink = new CanvasSink(await videoOf(clip.media), { width: 384, poolSize: 1 })
  const step = Math.max(0.25, (clip.out - clip.in) / 160)
  const spots = [] // [segundo, centro de 0 a 1 o null]
  let faces = [] // [segundo, la cara en la que fijarse, de quién es]
  const all = [] // [segundo, todas las caras]
  let canFace = true
  for (let t = clip.in; t < clip.out; t += step) {
    const frame = canFace ? await sink.getCanvas(t) : null
    all.push([t, frame ? await facesIn(frame.canvas).catch((e) => { console.warn('Caras:', e); canFace = false; return [] }) : []])
  }
  faces = all.map(([t, [face]]) => [t, face, 0])
  if (!clip.reverse && all.filter(([, list]) => list.length > 1).length > all.length * 0.2) {
    const { words } = (await notesOf(clip.media)) ?? {}
    const close = new CanvasSink(await videoOf(clip.media), { width: 720, poolSize: 1 })
    faces = (await whoTalks(all, async (t) => (await close.getCanvas(t))?.canvas, words?.length ? (t) => words.some((w) => t > w.in - 0.2 && t < w.out + 0.2) : undefined)) ?? faces
  }
  // Una mucho más pequeña que las demás no es una cara: suele ser una oreja o algo del fondo.
  const usual = faces.flatMap(([, f]) => (f ? [f.w] : [])).sort((a, b) => a - b)
  const least = (usual[usual.length >> 1] ?? 0) * 0.45
  for (const [t, face, who] of faces) {
    // La cara, si se ve; si no, la silueta.
    if (face && face.w >= least) { spots.push([t, face.x, who]); continue }
    const frame = await sink.getCanvas(t)
    const mask = frame && personIn(drawable(frame.canvas), { id: 'encuadre' })
    let [sum, total] = [0, 0]
    if (mask) {
      // Manda la cabeza, no el cuerpo entero: pesa más lo de arriba de la silueta.
      const rows = new Float32Array(SIDE)
      for (let i = 0; i < mask.length; i++) if (mask[i] > 0.5) rows[(i / SIDE) | 0]++
      const top = rows.findIndex((n) => n > SIDE * 0.03)
      const low = rows.findLastIndex((n) => n > SIDE * 0.03)
      for (let i = 0; i < mask.length; i++) if (mask[i] > 0.5) { const w = mask[i] * ((i / SIDE | 0) < top + (low - top) * 0.45 ? 1 : 0.1); sum += ((i % SIDE) + 0.5) * w; total += w }
    }
    spots.push([t, total > SIDE * SIDE * 0.004 ? sum / total / SIDE : null, who])
  }
  const seen = spots.filter(([, x]) => x !== null)
  if (!seen.length) throw new Error('No se ve a nadie en este clip.')
  const { l = 0, r = 0 } = clip.crop ?? {}
  const wide = box.w / W
  const wanted = spots.map(([t,, one]) => {
    // Media de alrededor: la cámara acompaña sin dar tirones.
    let [sum, total] = [0, 0]
    for (const [s, x, who] of seen) { if (who !== one) continue; const w = Math.exp(-((s - t) ** 2) / 0.3) + 1e-6; sum += x * w; total += w }
    const center = (sum / total - l) / (1 - l - r)
    return [r3(t), r3(clamp((clip.flip ? center - 0.5 : 0.5 - center) * wide, -spare, spare)), one]
  }).filter(([, x]) => Number.isFinite(x))
  // Al pasar de una persona a otra se salta de golpe, como un corte: barrer por en medio marea.
  const jumps = wanted.flatMap((w, i) => (i && w[2] !== wanted[i - 1][2] ? [[r3(w[0] - 0.02), wanted[i - 1][1]]] : []))
  // Si casi no se mueve, basta un encuadre fijo.
  const values = wanted.map(([, x]) => x)
  const middle = [...values].sort((a, b) => a - b)[values.length >> 1]
  const { x: gone, ...keys } = clip.keys ?? {} // eslint-disable-line no-unused-vars
  if (Math.max(...values) - Math.min(...values) < 0.12) return { x: middle, keys: Object.keys(keys).length ? keys : undefined }
  const kept = [...wanted.filter(([, x], i) => i === 0 || i === wanted.length - 1 || jumps.some(([t]) => Math.abs(t + 0.02 - wanted[i][0]) < 0.001) || Math.abs(x - wanted[i - 1][1]) > 0.004 || Math.abs(wanted[i + 1][1] - x) > 0.004).map(([t, x]) => [t, x]), ...jumps].sort((a, b) => a[0] - b[0])
  return { x: middle, keys: { ...keys, x: kept } }
}

/** Segundos del original en que cambia el plano. */
export async function findScenes(id, from, to) {
  const [w, h] = [48, 27]
  const context = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })
  const steps = [] // [segundo, diferencia con el anterior]
  let before = null
  for await (const { canvas, timestamp } of new CanvasSink(await videoOf(id), { width: w, height: h, fit: 'fill', poolSize: 1 }).canvases(from, to)) {
    context.drawImage(canvas, 0, 0)
    const { data } = context.getImageData(0, 0, w, h)
    if (before) { let sum = 0; for (let i = 0; i < data.length; i += 4) sum += Math.abs(data[i] - before[i]) + Math.abs(data[i + 1] - before[i + 1]) + Math.abs(data[i + 2] - before[i + 2]); steps.push([timestamp, sum / (w * h * 3)]) }
    before = data
  }
  const cuts = []
  steps.forEach(([t, much], i) => {
    // Un corte es un salto solo: mucho mayor que el movimiento de alrededor.
    const near = [...steps.slice(Math.max(0, i - 6), i), ...steps.slice(i + 1, i + 7)].map(([, m]) => m).sort((a, b) => a - b)
    const usual = near[near.length >> 1] ?? 0
    if (much > 14 && much > usual * 3.5 && t - (cuts.at(-1) ?? from) > 0.3 && to - t > 0.3) cuts.push(r3(t))
  })
  return cuts
}

/** Colores de un elemento, solo y a pantalla completa: llama a `each` con los píxeles de varios momentos. `change`: ajustes que se le quitan o cambian. */
async function look(project, id, change, each) {
  const place = placeOf(project, id)
  // Solo ese elemento, a pantalla completa y con su LUT, sin los ajustes que ya tenga.
  const alone = { ...place.clip, ...change, keys: undefined, enter: undefined, exit: undefined, transition: undefined, blend: undefined, cutout: undefined, chroma: undefined, brush: undefined, opacity: 1, fit: undefined, zoom: 1, x: 0, y: 0, size: undefined, angle: 0, ...(place.clip.duration !== undefined && { hold: place.clip.duration, duration: undefined, in: 0, out: 0 }) }
  const only = { ...project, clips: [alone], overlays: [], texts: [], effects: [], captions: [], tracks: {} }
  const places = layout(only)
  const [w, h] = [96, 96]
  const context = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })
  for (const part of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const time = place.start + (place.end - place.start) * part
    const frames = await framesAt(only, [...places, ...layoutOverlays(only)], time)
    if (!frames.size) continue
    drawFrame(context, w, h, only, time, frames, places, [])
    each(context.getImageData(0, 0, w, h).data)
  }
}

/** Ajustes de color para que el clip se vea bien expuesto. */
export async function autoColor(project, id) {
  const { clip } = placeOf(project, id)
  const lights = []
  let [red, blue, color] = [0, 0, 0]
  await look(project, id, { color: undefined, filter: undefined }, (data) => {
    for (let i = 0; i < data.length; i += 4) { const [r, g, b] = [data[i], data[i + 1], data[i + 2]]; lights.push((r * 0.299 + g * 0.587 + b * 0.114) / 255); red += r; blue += b; color += (Math.max(r, g, b) - Math.min(r, g, b)) / 255 }
  })
  if (!lights.length) throw new Error('No se ha podido leer la imagen.')
  const n = lights.length
  const middle = lights.reduce((a, b) => a + b, 0) / n
  lights.sort((a, b) => a - b)
  const range = lights[Math.floor(n * 0.98)] - lights[Math.floor(n * 0.02)]
  const near = (v, min, max) => Math.round(clamp(v, min, max) * 100) / 100
  return { ...clip.color, brightness: near((0.46 - middle) * 1.1, -0.3, 0.4), contrast: near((0.82 - range) * 0.9, 0, 0.35), saturation: near((0.22 - color / n) * 1.2, 0, 0.3), warmth: near(((blue - red) / n / 255) * 1.4, -0.3, 0.3), shadows: near((0.3 - lights[n >> 2]) * 0.8, 0, 0.25) }
}

/** Curvas para que un clip se parezca en color a otro. Mantiene las ruedas y los colores sueltos que ya tuviera. */
export async function matchColor(project, id, other) {
  const channels = async (key, change) => {
    const all = [[], [], []]
    await look(project, key, change, (data) => { for (let i = 0; i < data.length; i += 12) for (let c = 0; c < 3; c++) all[c].push(data[i + c] / 255) })
    if (!all[0].length) throw new Error('No se ha podido leer la imagen.')
    return all.map((list) => list.sort((a, b) => a - b))
  }
  const { clip } = placeOf(project, id)
  const { m, ...own } = clip.grade?.curves ?? {} // eslint-disable-line no-unused-vars
  const from = await channels(id, { grade: { ...clip.grade, curves: m && { m } } })
  return tidyGrade({ ...clip.grade, curves: { ...(m && { m }), ...matchCurves(from, await channels(other, {})) } })
}
