/** Dibuja un instante del montaje. Lo usan igual la vista previa y la exportación. */
import { drawDoodle } from './doodles'
import { drawShape } from './shapes'
import { drawFree, isMasked, maskPath, outside } from './mask'
import { motion, scrambled } from './animate'
import { drawEffect, drawLayer, inOrder } from './effects'
import { stack } from './fonts'
import { keyTime, resolve } from './keys'
import { cssFilter, lookOf, tint } from './look'
import { applyLut, transparent } from './lut'
import { stencilOf } from './matte'
import { drawCrossing, isCrossing } from './crossing'
import { croppedSize, layout, layoutOverlays, placeCaptions, shownEffects, shownTexts, sourceAt, stepped, trackState } from './model'
import { between, smooth } from './smooth'
import { lengthOf } from './speed'
import { steady } from './steady'

/** Clips que se ven en `time`: uno, o dos durante una transición. */
const visibleAt = (places, time) => places.filter((p) => time >= p.start && time < p.end).slice(-2)

const RAD = Math.PI / 180
/** Centro y tamaño, en píxeles, de un clip o una capa de w × h dentro de un fotograma de W × H. */
export function boxOf(item, width, height, W, H) {
  const [w, h] = item.turn % 180 ? [height, width] : [width, height]
  if (item.size !== undefined) return { x: item.x * W, y: item.y * H, w: item.size * W, h: (item.size * W * h) / w, angle: item.angle ?? 0 }
  const scale = (item.fit && item.fit !== 'cover' ? Math.min(W / w, H / h) : Math.max(W / w, H / h)) * (item.zoom ?? 1)
  return { x: W * (0.5 + (item.x ?? 0)), y: H * (0.5 + (item.y ?? 0)), w: w * scale, h: h * scale, angle: item.angle ?? 0 }
}
/** Ancho del original que hace falta para dibujarlo sin perder detalle, contando sus fotogramas clave. */
export function widthOf(item, media, W, H) {
  const { width, height } = croppedSize(item, media)
  const prop = item.size !== undefined ? 'size' : 'zoom'
  const most = Math.max(item[prop] ?? 1, ...(item.keys?.[prop] ?? []).map(([, v]) => v))
  const { w, h } = boxOf({ ...item, [prop]: most }, width, height, W, H)
  return ((item.turn % 180 ? h : w) * media.width) / width
}

/** El fotograma sin los lados recortados. */
function cropped(frame, { crop }) {
  if (!crop) return frame
  const { l, t, r, b } = crop
  return {
    ...frame, ...croppedSize({ crop }, frame),
    draw(ctx, x, y, w, h) {
      const [W, H] = [w / (1 - l - r), h / (1 - t - b)]
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      frame.draw(ctx, x - l * W, y - t * H, W, H)
      ctx.restore()
    },
  }
}

/** Con modo de fusión: se dibuja aparte y se mezcla entero con lo de debajo. */
let aside = null
function drawBlended(ctx, W, H, project, place, frames, time) {
  aside ??= new OffscreenCanvas(1, 1).getContext('2d')
  if (aside.canvas.width !== W || aside.canvas.height !== H) { aside.canvas.width = W; aside.canvas.height = H } else aside.clearRect(0, 0, W, H)
  const { blend, ...clip } = place.clip
  drawPicture(aside, W, H, project, { ...place, clip }, frames, time)
  ctx.save()
  ctx.globalCompositeOperation = blend
  ctx.drawImage(aside.canvas, 0, 0)
  ctx.restore()
}

/** Con el borde de la máscara difuminado: se dibuja aparte y se recorta con la forma desenfocada. */
let veil = null
let stencil = null
function drawSoft(ctx, W, H, project, place, frames, time, extra, clip) {
  veil ??= new OffscreenCanvas(1, 1).getContext('2d')
  stencil ??= new OffscreenCanvas(1, 1).getContext('2d')
  // Con la escala de verdad del lienzo, para no perder detalle.
  for (const c of [veil, stencil]) if (c.canvas.width !== W || c.canvas.height !== H) { c.canvas.width = W; c.canvas.height = H } else { c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H) }
  const { mask, border, shade, ...plain } = place.clip // eslint-disable-line no-unused-vars
  drawPicture(veil, W, H, project, { ...place, clip: plain }, frames, time, extra)
  const frame = frames.get(place.clip.id)
  const pose = motion(clip, time - place.start, lengthOf(place.clip))
  const size = croppedSize(clip, frame)
  const box = boxOf(clip, size.width, size.height, W, H)
  stencil.save()
  stencil.filter = clip.maskSoft > 0.002 ? `blur(${clip.maskSoft * 0.25 * Math.min(box.w, box.h)}px)` : 'none'
  if (extra !== 1) { stencil.translate(W / 2, H / 2); stencil.scale(extra, extra); stencil.translate(-W / 2, -H / 2) }
  stencil.translate(box.x + pose.dx * W, box.y + pose.dy * H)
  stencil.rotate((box.angle + pose.angle) * RAD)
  stencil.scale(pose.scale, pose.scale)
  if (clip.mask === 'free') drawFree(stencil, clip, box); else stencil.fill(maskPath(clip, box))
  stencil.restore()
  veil.globalCompositeOperation = clip.maskInvert ? 'destination-out' : 'destination-in'
  veil.drawImage(stencil.canvas, 0, 0)
  veil.globalCompositeOperation = 'source-over'
  ctx.drawImage(veil.canvas, 0, 0)
}

/**
 * Con recorte de precisión (matte.js). Sin `person`, solo lo recortado. Con `person`, el clip entero con su color y, encima, lo recortado con el otro:
 * son los mismos píxeles en el mismo sitio, así que en el borde no puede quedar halo.
 */
const sheets = []
function sheet(n, W, H) {
  const c = (sheets[n] ??= new OffscreenCanvas(1, 1).getContext('2d'))
  if (c.canvas.width !== W || c.canvas.height !== H) { c.canvas.width = W; c.canvas.height = H } else { c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H) }
  return c
}
const PLAIN = { border: undefined, shade: undefined }
const BARE = { ...PLAIN, ...Object.fromEntries(['color', 'filter', 'lut', 'grade', 'chroma', 'cutout', 'brush', 'smooth', 'mask', 'round'].map((k) => [k, undefined])) }
function drawMatte(ctx, W, H, project, place, frames, time, extra, clip) {
  const frame = frames.get(place.clip.id)
  const { matte, person, ...base } = place.clip
  const solid = { ...base, solid: true, fit: base.fit === 'blur' ? 'contain' : base.fit }
  const paint = (target, values, from = frames) => drawPicture(target, W, H, project, { ...place, clip: { ...solid, ...values } }, from, time, extra)
  const fixed = clip.hold || matte.photo
  const at = fixed ? 0 : sourceAt(place, time)
  const mix = fixed || clip.reverse ? 0 : between(frame, clip, at, sourceAt(place, time + 1 / (project.fps ?? 30)) - at)
  const stencil = (n, core) => { const c = sheet(n, W, H); paint(c, BARE, new Map([[place.clip.id, stencilOf(frame, mix, core)]])); return c.canvas }
  const cut = sheet(0, W, H)
  paint(cut, person ? { ...PLAIN, color: person.color, filter: person.filter, lut: person.lut, grade: person.grade } : PLAIN)
  if (!person) {
    // Sobre otro fondo, el borde del pelo traería el color del de antes: se tiñe con el de dentro.
    const inside = sheet(2, W, H)
    inside.drawImage(cut.canvas, 0, 0)
    inside.globalCompositeOperation = 'destination-in'
    inside.drawImage(stencil(1, true), 0, 0)
    cut.filter = `blur(${(Math.max(W, H) * 0.004).toFixed(1)}px)`
    for (let i = 0; i < 4; i++) cut.drawImage(inside.canvas, 0, 0)
    cut.filter = 'none'
    cut.drawImage(inside.canvas, 0, 0)
  }
  cut.globalCompositeOperation = 'destination-in'
  cut.drawImage(stencil(1), 0, 0)
  const alpha = clip.solid ? 1 : (clip.opacity ?? 1) * motion(clip, time - place.start, lengthOf(place.clip)).alpha
  ctx.save()
  if (person && ctx.globalAlpha * alpha > 0.999) drawPicture(ctx, W, H, project, { ...place, clip: base }, frames, time, extra)
  else if (person) {
    // Medio transparente: primero se juntan los dos y luego se mezcla el resultado.
    const both = sheet(2, W, H)
    paint(both, { fit: base.fit })
    both.drawImage(cut.canvas, 0, 0)
    ctx.globalAlpha *= alpha
    ctx.drawImage(both.canvas, 0, 0)
    ctx.restore()
    return
  }
  ctx.globalAlpha *= alpha
  ctx.drawImage(cut.canvas, 0, 0)
  ctx.restore()
}

/** Con efectos propios (`fx`): se dibuja aparte, se le pasan solo a lo que ocupa y se coloca. */
function drawWithFx(ctx, W, H, project, place, frames, time, extra) {
  const { fx, blend, ...clip } = place.clip
  const page = sheet(3, W, H)
  drawPicture(page, W, H, project, { ...place, clip }, frames, time, extra)
  const now = resolve(clip, keyTime(place, time))
  let [x, y, w, h] = [0, 0, W, H]
  if (now.size !== undefined || now.fit === 'contain') {
    const size = croppedSize(now, frames.get(clip.id))
    const box = boxOf(now, size.width, size.height, W, H)
    const pose = motion(now, time - place.start, lengthOf(clip))
    const turn = (box.angle + pose.angle) * RAD
    const half = [Math.abs(box.w * Math.cos(turn)) + Math.abs(box.h * Math.sin(turn)), Math.abs(box.w * Math.sin(turn)) + Math.abs(box.h * Math.cos(turn))].map((v) => (v * pose.scale * extra) / 2)
    const [cx, cy] = [W / 2 + (box.x + pose.dx * W - W / 2) * extra, H / 2 + (box.y + pose.dy * H - H / 2) * extra]
    x = Math.max(0, Math.round(cx - half[0]))
    y = Math.max(0, Math.round(cy - half[1]))
    w = Math.min(W, Math.round(cx + half[0])) - x
    h = Math.min(H, Math.round(cy + half[1])) - y
    if (w < 2 || h < 2) return
  }
  const part = sheet(4, w, h)
  part.drawImage(page.canvas, -x, -y)
  for (const { type, amount = 1, speed = 1, inks } of inOrder(fx)) drawEffect(part, w, h, type, amount, (time - place.start) * speed, inks)
  // El efecto lo deja todo opaco: se recupera lo transparente.
  part.globalCompositeOperation = 'destination-in'
  part.drawImage(page.canvas, -x, -y)
  ctx.save()
  if (blend) ctx.globalCompositeOperation = blend
  ctx.drawImage(part.canvas, x, y)
  ctx.restore()
}

/** Contorno de pegatina: un borde de color que sigue la silueta de lo recortado, con su sombra. `rough`: cortado a tijera. */
function drawEdge(ctx, W, H, project, place, frames, time, extra) {
  const { edge, shade, blend, ...clip } = place.clip
  const now = resolve(place.clip, keyTime(place, time))
  const page = sheet(5, W, H)
  drawPicture(page, W, H, project, { ...place, clip: { ...clip, solid: true } }, frames, time, extra)
  const flat = sheet(6, W, H)
  flat.drawImage(page.canvas, 0, 0)
  flat.globalCompositeOperation = 'source-in'
  flat.fillStyle = edge.color
  flat.fillRect(0, 0, W, H)
  const halo = sheet(7, W, H)
  const wide = edge.width * Math.min(W, H)
  for (const ring of wide > 12 ? [0.5, 1] : [1]) {
    for (let i = 0; i < 24; i++) {
      const far = wide * ring * (edge.rough ? 0.55 + 0.9 * Math.abs(Math.sin(i * 12.9898 + (place.clip.stop ? Math.round(time * place.clip.stop) * 2.3 : 0))) : 1)
      halo.drawImage(flat.canvas, Math.cos((i * Math.PI) / 12) * far, Math.sin((i * Math.PI) / 12) * far)
    }
  }
  halo.drawImage(page.canvas, 0, 0)
  ctx.save()
  if (blend) ctx.globalCompositeOperation = blend
  ctx.globalAlpha *= (now.opacity ?? 1) * motion(now, time - place.start, lengthOf(place.clip)).alpha
  if (shade) { ctx.shadowColor = `rgba(0,0,0,${shade})`; ctx.shadowBlur = Math.min(W, H) * 0.035; ctx.shadowOffsetY = Math.min(W, H) * 0.012 }
  ctx.drawImage(halo.canvas, 0, 0)
  ctx.restore()
}

/** Clips y capas se dibujan igual: en su sitio, girados y con su animación. */
function drawPicture(ctx, W, H, project, place, frames, time, extra = 1) {
  let frame = frames.get(place.clip.id)
  if (!frame) return
  if (place.clip.stop) time = place.start + stepped(place.clip, time - place.start)
  if (place.clip.fx?.length) { drawWithFx(ctx, W, H, project, place, frames, time, extra); return }
  if (place.clip.edge) { drawEdge(ctx, W, H, project, place, frames, time, extra); return }
  if (place.clip.blend) { drawBlended(ctx, W, H, project, place, frames, time); return }
  let clip = resolve(place.clip, keyTime(place, time))
  if (clip.mask && !isMasked(clip)) clip = { ...clip, mask: undefined }
  if (clip.mask && (clip.maskSoft > 0.002 || clip.mask === 'free')) { drawSoft(ctx, W, H, project, place, frames, time, extra, clip); return }
  if (clip.matte && frame.matte) { drawMatte(ctx, W, H, project, place, frames, time, extra, clip); return }
  const pose = motion(clip, time - place.start, lengthOf(place.clip))
  const size = croppedSize(clip, frame)
  const box = boxOf(clip, size.width, size.height, W, H)
  const look = lookOf(clip)
  const [w, h] = clip.turn % 180 ? [box.h, box.w] : [box.w, box.h]
  if (!frame.image && !clip.hold) {
    const at = sourceAt(place, time)
    frame = steady(clip.reverse ? frame : smooth(frame, clip, at, sourceAt(place, time + 1 / (project.fps ?? 30)) - at, w), clip)
  }
  const graded = applyLut(cropped(frame, clip), clip, w, h, look)
  ctx.save()
  if (extra !== 1) { ctx.translate(W / 2, H / 2); ctx.scale(extra, extra); ctx.translate(-W / 2, -H / 2) }
  if (!clip.solid) ctx.globalAlpha *= (clip.opacity ?? 1) * pose.alpha // `solid`: la opacidad la pone quien lo ha pedido
  if (clip.fit === 'blur') drawBackdrop(ctx, W, H, clip, graded)
  ctx.translate(box.x + pose.dx * W, box.y + pose.dy * H)
  ctx.rotate((box.angle + pose.angle) * RAD)
  ctx.scale(pose.scale * pose.sx, pose.scale)
  if (pose.reveal < 1) { ctx.beginPath(); ctx.rect(-box.w * 0.52, -box.h * 0.52, box.w * 1.04 * pose.reveal, box.h * 1.04); ctx.clip() }
  const shaped = clip.round || clip.border || clip.shade || clip.mask
  if (shaped) shapeFor(ctx, clip, box, Math.min(W, H))
  if (look || pose.blur) ctx.filter = `${look ? cssFilter(look) : ''} ${pose.blur ? `blur(${pose.blur * Math.min(W, H)}px)` : ''}`.trim()
  drawTurned(ctx, clip, graded, { x: -box.w / 2, y: -box.h / 2, w: box.w, h: box.h })
  ctx.filter = 'none'
  // La capa de color taparía lo transparente de un logo o de un croma.
  if (look && !frame.image && !transparent(clip)) tint(ctx, look, -box.w / 2, -box.h / 2, box.w, box.h)
  if (shaped) {
    ctx.restore()
    if (clip.border) { ctx.strokeStyle = clip.border.color; ctx.lineWidth = clip.border.width * Math.min(W, H); ctx.stroke(outline(clip, box)) }
  }
  ctx.restore()
}

/** El contorno de un elemento: el de su máscara o el de sus esquinas. */
function outline(clip, box) {
  if (clip.mask) return maskPath(clip, box)
  const path = new Path2D()
  path.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, (clip.round ?? 0) * Math.min(box.w, box.h))
  return path
}
/** Sombra y esquinas: lo que se dibuje después queda dentro. Hay que cerrarlo con `restore`. */
function shapeFor(ctx, clip, box, side) {
  const path = outline(clip, box)
  const turned = clip.mask && clip.maskInvert
  if (clip.shade && !turned) {
    ctx.save()
    ctx.shadowColor = `rgba(0,0,0,${clip.shade})`
    ctx.shadowBlur = side * 0.06
    ctx.shadowOffsetY = side * 0.012
    ctx.fillStyle = '#000'
    // Lo de dentro no se pinta: si no, taparía lo que se ve a través de un logo.
    ctx.clip(outside(path, box), 'evenodd')
    ctx.fill(path)
    ctx.restore()
  }
  ctx.save()
  if (turned) ctx.clip(outside(path, box), 'evenodd'); else ctx.clip(path)
  // La máscara no saca nada de fuera de sus esquinas.
  if (clip.mask && clip.round) { const corners = new Path2D(); corners.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, clip.round * Math.min(box.w, box.h)); ctx.clip(corners) }
}

/** Dibuja el fotograma en `box`, con su giro y su espejo. */
function drawTurned(ctx, { turn = 0, flip }, frame, box) {
  if (!turn && !flip) { frame.draw(ctx, box.x, box.y, box.w, box.h); return }
  const [w, h] = turn % 180 ? [box.h, box.w] : [box.w, box.h]
  ctx.save()
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2)
  if (flip) ctx.scale(-1, 1)
  ctx.rotate((turn * Math.PI) / 180)
  frame.draw(ctx, -w / 2, -h / 2, w, h)
  ctx.restore()
}

/** Fondo desenfocado: se difumina en pequeño, que cuesta mucho menos, y se amplía. */
let small = null
function drawBackdrop(ctx, W, H, clip, frame) {
  small ??= new OffscreenCanvas(1, 1)
  const [w, h] = W > H ? [160, Math.round((160 * H) / W)] : [Math.round((160 * W) / H), 160]
  if (small.width !== w || small.height !== h) { small.width = w; small.height = h }
  const mini = small.getContext('2d', { alpha: false })
  mini.filter = 'blur(5px) brightness(.7)'
  const box = boxOf({ turn: clip.turn, zoom: 1.15 }, frame.width, frame.height, w, h)
  drawTurned(mini, clip, frame, { x: box.x - box.w / 2, y: box.y - box.h / 2, w: box.w, h: box.h })
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, W, H)
}

function lines(ctx, text, max) {
  return text.split('\n').flatMap((paragraph) => {
    const out = ['']
    for (const word of paragraph.split(' ')) {
      const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word
      if (out.at(-1) && ctx.measureText(longer).width > max) out.push(word)
      else out[out.length - 1] = longer
    }
    return out
  })
}

const SPREAD = 0.88 // parte del ancho que puede ocupar una línea
/** Reparte un texto en líneas y mide su caja. Deja la letra puesta en `ctx`. */
function layText(ctx, W, H, item) {
  const size = item.size * Math.min(W, H)
  ctx.font = `${item.italic ? 'italic ' : ''}${item.bold === false ? 400 : 700} ${size}px ${stack(item.font)}`
  ctx.letterSpacing = `${(item.spacing ?? 0) * size}px`
  const rows = lines(ctx, item.text, W * SPREAD).map((text) => ({ text, width: ctx.measureText(text).width }))
  const height = size * (item.line ?? 1.2)
  return { size, rows, height, w: Math.max(size * 0.5, ...rows.map((r) => r.width)), h: rows.length * height }
}
let ruler = null
/** Si a un texto se le ha partido alguna línea por no caber: { lines, size }, con el tamaño al que cabría. */
export function brokenText(item, W, H) {
  ruler ??= new OffscreenCanvas(1, 1).getContext('2d')
  const wanted = item.text.split('\n')
  const { rows } = layText(ruler, W, H, item)
  if (rows.length <= wanted.length) return null
  const widest = Math.max(...wanted.map((text) => ruler.measureText(text).width))
  return { lines: rows.length, size: Math.floor((item.size * W * SPREAD * 1000) / widest) / 1000 }
}
/** Caja de un texto: { x, y, w, h, angle }. */
export function textBox(item, W, H) {
  ruler ??= new OffscreenCanvas(1, 1).getContext('2d')
  if (item.shape) { const w = item.size * Math.min(W, H); return { x: item.x * W, y: item.y * H, w, h: w * (item.tall ?? 1), angle: item.angle ?? 0 } }
  const { w, h, size } = layText(ruler, W, H, item)
  return { x: item.x * W, y: item.y * H, w: w + size * 0.5, h: h + size * 0.2, angle: item.angle ?? 0 }
}

/** Trozos de cada línea, con su sitio y cuánto ha entrado cada uno (q, de 0 a 1): [[{ text, left, width, q }]]. */
function partsOf(ctx, rows, { by, p, spread }) {
  const wide = (text) => ctx.measureText(text).width
  const list = rows.map(({ text, width }) => (by === 'line' ? [{ text, left: 0, width }] : [...text.matchAll(by === 'word' ? /\S+/g : /\S/gu)].map(({ 0: part, index }) => {
    const size = wide(part)
    // Se mide todo lo que hay hasta su final: así cada letra cae justo donde estará al acabar.
    return { text: part, left: wide(text.slice(0, index + part.length)) - size, width: size }
  })))
  const all = list.flat()
  all.forEach((part, n) => { part.q = Math.min(1, Math.max(0, p * (1 + spread) - (all.length > 1 ? (spread * n) / (all.length - 1) : 0))) })
  return list
}

/** Una plancha de color con las letras huecas: por dentro se ve el vídeo. Con la salida «open» crecen hasta dejarlo entero. */
function drawWindow(ctx, W, H, item, time) {
  const plate = sheet(5, W, H)
  plate.fillStyle = item.window
  plate.fillRect(0, 0, W, H)
  plate.globalCompositeOperation = 'destination-out'
  drawText(plate, W, H, { ...item, window: undefined, hole: true, box: undefined, shadow: undefined, gradient: undefined, stroke: undefined, color: '#ffffff', opacity: 1 }, time)
  plate.globalCompositeOperation = 'source-over'
  ctx.save()
  ctx.globalAlpha *= (resolve(item, time).opacity ?? 1) * (motion(item, time, item.duration).plate ?? 1)
  ctx.drawImage(plate.canvas, 0, 0)
  ctx.restore()
}
/** Dibuja un texto. `time`: segundos desde que ha aparecido. */
export function drawText(ctx, W, H, source, time) {
  if (source.window && !source.shape) { drawWindow(ctx, W, H, source, time); return }
  time = stepped(source, time)
  const item = resolve(source, time)
  const pose = motion(item, time, item.duration)
  ctx.save()
  ctx.globalAlpha *= (item.opacity ?? 1) * (item.hole && pose.plate !== undefined ? 1 : pose.alpha)
  ctx.translate(item.x * W + pose.dx * W, item.y * H + pose.dy * H)
  ctx.rotate(((item.angle ?? 0) + pose.angle) * RAD)
  ctx.scale(pose.scale * pose.sx, pose.scale)
  if (pose.blur) ctx.filter = `blur(${pose.blur * Math.min(W, H)}px)`
  if (pose.reveal < 1) { const box = textBox(item, W, H); const [bw, bh] = [box.w * 1.1, box.h * 1.1]; ctx.beginPath(); ctx.rect(-bw / 2, -bh / 2, bw * pose.reveal, bh); ctx.clip() }
  if (item.shape) { if (pose.parts) ctx.globalAlpha *= pose.parts.p; if (item.shape === 'doodle') drawDoodle(ctx, Math.min(W, H), item, time); else drawShape(ctx, Math.min(W, H), item, pose.letters); ctx.restore(); return }
  const { size, rows, height, w, h } = layText(ctx, W, H, item)
  if (pose.spacing) {
    ctx.letterSpacing = `${((item.spacing ?? 0) + pose.spacing) * size}px`
    for (const row of rows) row.width = ctx.measureText(row.text).width
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const place = (row, i) => [item.align === 'left' ? -w / 2 : item.align === 'right' ? w / 2 - row.width : -row.width / 2, -h / 2 + height * (i + 0.5)]
  // Máquina de escribir: letras que ya han salido.
  let letters = Math.ceil(item.text.length * pose.letters)
  const shown = rows.map((row) => { const text = row.text.slice(0, Math.max(0, letters)); letters -= row.text.length + 1; return text })
  if (pose.scramble !== undefined) { let from = 0; rows.forEach((row, i) => { shown[i] = scrambled(row.text, pose.scramble, from, item.text.length, time); from += row.text.length + 1 }) }
  const parts = pose.parts && !item.bend ? partsOf(ctx, rows, pose.parts) : null
  if (pose.parts && !parts) ctx.globalAlpha *= pose.parts.p
  if (item.box) {
    ctx.save()
    ctx.globalAlpha *= (item.box.opacity ?? 1) * (parts ? Math.min(1, pose.parts.p * 2.5) : 1)
    ctx.fillStyle = item.box.color
    ctx.beginPath()
    rows.forEach((row, i) => { if (!shown[i]) return; const [x, y] = place(row, i); ctx.roundRect(x - size * 0.3, y - height / 2, (shown[i] === row.text ? row.width : ctx.measureText(shown[i]).width) + size * 0.6, height + 1, size * 0.18) })
    ctx.fill()
    ctx.restore()
  }
  if (item.shadow) {
    ctx.shadowColor = item.shadow.color
    ctx.shadowBlur = item.shadow.blur * size * ctx.getTransform().a
    ctx.shadowOffsetY = size * 0.03
  }
  // En curva, letra a letra sobre un arco; si no, la línea entera.
  const write = (method, i) => {
    const [x, y] = place(rows[i], i)
    if (parts) {
      for (const { text, left, width, q } of parts[i]) {
        const { alpha = 1, dy = 0, scale = 1, blur = 0 } = pose.parts.pose(q)
        if (q <= 0 || alpha <= 0) continue
        ctx.save()
        if (pose.parts.hide && q < 1) { ctx.beginPath(); ctx.rect(x - size, y - height / 2, rows[i].width + size * 2, height); ctx.clip() }
        ctx.globalAlpha *= alpha
        if (blur > 0.002) ctx.filter = `blur(${blur * size * ctx.getTransform().d}px)`
        ctx.translate(x + left + width / 2, y + dy * size)
        ctx.scale(scale, scale)
        ctx.translate(-x - left - width / 2, -y)
        ctx[method](text, x + left, y)
        ctx.restore()
      }
      return
    }
    if (!item.bend) { ctx[method](shown[i], x, y); return }
    const radius = (w / 2 + size) / Math.sin(Math.abs(item.bend) * 1.5)
    const way = Math.sign(item.bend)
    let at = x
    for (const letter of shown[i]) {
      const width = ctx.measureText(letter).width
      const angle = ((at + width / 2) / radius) * way
      ctx.save()
      ctx.translate(Math.sin(angle) * (radius * way - y), radius * way - Math.cos(angle) * (radius * way - y))
      ctx.rotate(angle)
      ctx[method](letter, -width / 2, 0)
      ctx.restore()
      at += width
    }
  }
  if (item.stroke?.width) {
    ctx.strokeStyle = item.stroke.color
    ctx.lineWidth = size * item.stroke.width
    rows.forEach((_, i) => write('strokeText', i))
    ctx.shadowColor = 'transparent'
  }
  ctx.fillStyle = item.color ?? '#ffffff'
  if (item.gradient) {
    const paint = item.bend ? ctx.createLinearGradient(0, -size / 2, 0, size / 2) : ctx.createLinearGradient(0, -h / 2, 0, h / 2)
    paint.addColorStop(0.15, item.color ?? '#ffffff')
    paint.addColorStop(0.85, item.gradient)
    ctx.fillStyle = paint
  }
  rows.forEach((_, i) => write('fillText', i))
  ctx.restore()
}

/** Reparte un subtítulo en filas y mide su sitio. Deja la letra puesta en `ctx`. */
const unmarked = (w) => w.replace(/^[¡«"(]+|[.,;:!…»")]+$/g, '')
function layCaption(ctx, W, H, caption, { size: part, y, font, upper, bare }) {
  const size = part * Math.min(W, H)
  ctx.font = `700 ${size}px ${stack(font)}`
  const space = ctx.measureText(' ').width
  const rows = [{ words: [], width: 0 }]
  for (const { w: said, ...rest } of caption.words) {
    const shown = bare ? unmarked(said) : said
    const word = { ...rest, w: upper ? shown.toLocaleUpperCase('es') : shown }
    if (!word.w) continue
    const width = ctx.measureText(word.w).width
    let row = rows.at(-1)
    if (row.words.length && row.width + space + width > W * 0.86) { row = { words: [], width: 0 }; rows.push(row) }
    row.words.push({ ...word, x: row.width + (row.words.length ? space : 0) })
    row.width = row.words.at(-1).x + width
  }
  const height = size * 1.25
  return { size, rows, height, top: Math.min(y * H - (rows.length * height) / 2, H - rows.length * height - size * 0.2) }
}
/** Caja de un subtítulo: { x, y, w, h, angle }. */
export function captionBox(caption, style, W, H) {
  ruler ??= new OffscreenCanvas(1, 1).getContext('2d')
  const { size, rows, height, top } = layCaption(ruler, W, H, caption, style)
  return { x: W / 2, y: top + (rows.length * height) / 2, w: Math.max(...rows.map((r) => r.width)) + size * 0.6, h: rows.length * height, angle: 0 }
}

/** Subtítulo: como un texto, pero palabra a palabra, para poder resaltar la que suena. */
function drawCaption(ctx, W, H, caption, look, time) {
  const { style, highlight, color = '#ffffff', accent = '#ffd60a', back = '#000000', only } = look
  // Palabra a palabra: solo la que suena.
  if (only) caption = { ...caption, words: [caption.words.findLast((w) => w.at <= time) ?? caption.words[0]] }
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const { size, rows, height, top } = layCaption(ctx, W, H, caption, look)
  // Se resalta la última palabra que ha empezado, para que no parpadee entre una y otra.
  const words = rows.flatMap((r) => r.words)
  const now = highlight ? words.findLast((w) => w.at <= time) ?? words[0] : null
  rows.forEach((row, i) => {
    const left = (W - row.width) / 2
    const middle = top + height * (i + 0.5)
    if (style === 'box') {
      ctx.globalAlpha = 0.78
      ctx.fillStyle = back
      ctx.beginPath()
      ctx.roundRect(left - size * 0.3, middle - height / 2, row.width + size * 0.6, height + 1, size * 0.18)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    for (const word of row.words) {
      const active = now?.at === word.at && now?.w === word.w
      if (active && highlight === 'box') {
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.roundRect(left + word.x - size * 0.12, middle - height * 0.46, ctx.measureText(word.w).width + size * 0.24, height * 0.92, size * 0.16)
        ctx.fill()
      }
      if (style === 'outline') {
        ctx.strokeStyle = back
        ctx.lineWidth = size * 0.16
        ctx.strokeText(word.w, left + word.x, middle)
      }
      ctx.fillStyle = active && highlight !== 'box' ? accent : color
      ctx.fillText(word.w, left + word.x, middle)
    }
  })
  ctx.restore()
}

/** Desenfoca todo lo dibujado, reduciéndolo y ampliándolo. `amount` de 0 a 1. */
let tiny = null
function smear(ctx, W, H, amount) {
  if (amount < 0.02) return
  tiny ??= new OffscreenCanvas(1, 1)
  const [w, h] = W > H ? [240, Math.round((240 * H) / W)] : [Math.round((240 * W) / H), 240]
  if (tiny.width !== w || tiny.height !== h) { tiny.width = w; tiny.height = h }
  const mini = tiny.getContext('2d', { alpha: false })
  mini.filter = `blur(${amount * 8}px)`
  mini.drawImage(ctx.canvas, 0, 0, w, h)
  ctx.globalAlpha = Math.min(1, amount * 2.5)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tiny, 0, 0, W, H)
  ctx.globalAlpha = 1
}

/** Estela a lo ancho, como un giro rápido de cámara. */
let line = null
function streak(ctx, W, H, amount) {
  if (amount < 0.02) return
  line ??= new OffscreenCanvas(1, 1).getContext('2d', { alpha: false })
  const [w, h] = [Math.max(6, Math.round(W * (1 - amount) * 0.25)), Math.max(2, Math.round(H / 2))]
  Object.assign(line.canvas, { width: w, height: h })
  line.imageSmoothingQuality = 'high'
  line.drawImage(ctx.canvas, 0, 0, w, h)
  ctx.globalAlpha = Math.min(0.9, amount * 1.6)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(line.canvas, 0, 0, W, H)
  ctx.globalAlpha = 1
}

/** Formas por las que aparece el clip que entra; `p` de 0 a 1. */
const SHAPES = {
  clock: (ctx, W, H, p) => { ctx.moveTo(W / 2, H / 2); ctx.arc(W / 2, H / 2, Math.hypot(W, H), -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.closePath() },
  blinds: (ctx, W, H, p) => { for (let i = 0; i < 9; i++) ctx.rect(0, (i * H) / 9, W, (H / 9) * p + 0.5) },
  diagonal: (ctx, W, H, p) => { const x = p * (W + H); ctx.moveTo(0, 0); ctx.lineTo(x, 0); ctx.lineTo(x - H, H); ctx.lineTo(0, H); ctx.closePath() },
  iris: (ctx, W, H, p) => { const r = p * Math.hypot(W, H) * 0.62; for (let i = 0; i < 7; i++) { const t = (i / 7) * Math.PI * 2 + p; ctx[i ? 'lineTo' : 'moveTo'](W / 2 + Math.cos(t) * r, H / 2 + Math.sin(t) * r) } ctx.closePath() },
  squares: (ctx, W, H, p) => {
    const size = Math.max(W, H) / 12
    for (let y = 0, j = 0; y < H; y += size, j++) for (let x = 0, i = 0; x < W; x += size, i++) if (((i * 73 + j * 151 + ((i * j * 37) % 97)) % 100) / 100 < p) ctx.rect(x, y, size + 0.5, size + 0.5)
  },
}

/* ── Desenfoque de movimiento ── */
const SHOTS = 10
let shots = null // [donde se suma, donde se dibuja cada una]
/** ¿Se está moviendo por sus claves o por una animación? */
function isMoving({ clip, start, end }, time, span) {
  const near = time - start < (clip.enter?.duration ?? -9) + span || end - time < (clip.exit?.duration ?? -9) + span
  if (near || clip.loop) return true
  if (!clip.keys) return false
  const [a, b] = [-1, 1].map((k) => resolve(clip, keyTime({ clip, start }, Math.min(end, Math.max(start, time + (k * span) / 2)))))
  return ['x', 'y', 'zoom', 'size', 'angle'].some((p) => Math.abs((a[p] ?? 0) - (b[p] ?? 0)) > 0.0015)
}
/** Dibuja un elemento. Si lleva `trail` y se mueve, varias veces en ese instante y se queda con la media, como hace una cámara. */
function withTrail(ctx, W, H, place, time, paint) {
  const span = place.clip.stop ? 0 : (place.clip.trail ?? 0) * 0.08 // en stop motion cada paso es una foto nítida
  if (!span || !isMoving(place, time, span)) { paint(ctx, time); return }
  shots ??= [0, 1].map(() => new OffscreenCanvas(1, 1).getContext('2d', { colorType: 'float16' }))
  const [sum, one] = shots
  for (const c of shots) if (c.canvas.width !== W || c.canvas.height !== H) Object.assign(c.canvas, { width: W, height: H }); else c.clearRect(0, 0, W, H)
  sum.globalCompositeOperation = 'lighter'
  sum.globalAlpha = 1 / SHOTS
  for (let k = 0; k < SHOTS; k++) {
    if (k) one.clearRect(0, 0, W, H)
    paint(one, Math.min(place.end - 0.001, Math.max(place.start, time + (k / (SHOTS - 1) - 0.5) * span)))
    sum.drawImage(one.canvas, 0, 0)
  }
  ctx.drawImage(sum.canvas, 0, 0)
}
const placeOfText = (t) => ({ clip: t, start: t.at, end: t.at + t.duration })

/** Dibuja un subproyecto en `canvas`, sin fondo. `plan`: ver planOf (nest.js). */
export function paintInner(canvas, plan, time, frames, W, H) {
  if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H })
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, W, H)
  drawFrame(ctx, W, H, plan.project, time, frames, plan.places, plan.captions)
}

/** `frames`: id de clip → { width, height, draw(ctx, x, y, w, h) }. */
export function drawFrame(ctx, W, H, project, time, frames, places = layout(project), captions = placeCaptions(project)) {
  ctx.globalAlpha = 1
  const back = project.background ?? '#000'
  ctx.fillStyle = back
  ctx.fillRect(0, 0, W, H)
  const seen = trackState(project, 'clips').hidden ? [] : visibleAt(places, time)
  const [a, b] = seen
  const p = b?.overlap ? Math.min(1, (time - b.start) / b.overlap) : 1
  if (!b || p >= 1) {
    if (seen.length) withTrail(ctx, W, H, seen.at(-1), time, (page, t) => drawPicture(page, W, H, project, seen.at(-1), frames, t))
  } else {
    const type = b.clip.transition?.type
    const ease = p * p * (3 - 2 * p)
    /** Dibuja un clip desplazado y recortado a su hueco. */
    const moved = (place, x, y) => { ctx.save(); ctx.translate(x * W, y * H); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawPicture(ctx, W, H, project, place, frames, time); ctx.restore() }
    if (type === 'black' || type === 'white') {
      if (type === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H) }
      ctx.globalAlpha = Math.abs(1 - 2 * p)
      drawPicture(ctx, W, H, project, p < 0.5 ? a : b, frames, time)
    } else if (type === 'slide') {
      moved(a, -ease, 0)
      moved(b, 1 - ease, 0)
    } else if (type === 'up') {
      moved(a, 0, -ease)
      moved(b, 0, 1 - ease)
    } else if (type === 'right') {
      moved(a, ease, 0)
      moved(b, ease - 1, 0)
    } else if (type === 'down') {
      moved(a, 0, ease)
      moved(b, 0, ease - 1)
    } else if (type === 'swap') {
      drawPicture(ctx, W, H, project, a, frames, time, 1 - 0.25 * ease)
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,.6)'
      ctx.shadowBlur = W * 0.04
      moved(b, 1 - ease, 0)
      ctx.restore()
    } else if (type === 'pull') {
      drawPicture(ctx, W, H, project, b, frames, time, 1.5 - 0.5 * ease)
      ctx.globalAlpha = 1 - ease
      drawPicture(ctx, W, H, project, a, frames, time, 1 - 0.4 * ease)
    } else if (type === 'burn' || type === 'strobe') {
      const near = 1 - Math.abs(1 - 2 * p)
      const place = type === 'strobe' ? (Math.floor(p * 9) % 2 ? b : a) : p < 0.5 ? a : b
      drawPicture(ctx, W, H, project, place, frames, time, type === 'burn' ? 1 + near * 0.12 : 1)
      ctx.globalCompositeOperation = type === 'burn' ? 'color-dodge' : 'source-over'
      ctx.globalAlpha = type === 'burn' ? near : near * 0.25
      ctx.fillStyle = type === 'burn' ? '#ff9a3c' : '#fff'
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
    } else if (isCrossing(type) && drawCrossing(ctx, W, H, b.clip.transition, p, b.clip.id, (page, n) => { page.fillStyle = back; page.fillRect(0, 0, W, H); drawPicture(page, W, H, project, n ? b : a, frames, time) })) {
      // ya está dibujada
    } else if (SHAPES[type]) {
      drawPicture(ctx, W, H, project, a, frames, time)
      ctx.save()
      ctx.beginPath()
      SHAPES[type](ctx, W, H, ease)
      ctx.clip()
      ctx.fillStyle = back
      ctx.fillRect(0, 0, W, H)
      drawPicture(ctx, W, H, project, b, frames, time)
      ctx.restore()
    } else if (type === 'wipe' || type === 'circle') {
      drawPicture(ctx, W, H, project, a, frames, time)
      ctx.save()
      ctx.beginPath()
      if (type === 'wipe') ctx.rect(0, 0, ease * W, H)
      else ctx.arc(W / 2, H / 2, (ease * Math.hypot(W, H)) / 2, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = back
      ctx.fillRect(0, 0, W, H)
      drawPicture(ctx, W, H, project, b, frames, time)
      ctx.restore()
    } else if (type === 'whip') {
      moved(a, -ease, 0)
      moved(b, 1 - ease, 0)
      streak(ctx, W, H, 1 - Math.abs(1 - 2 * ease))
    } else if (type === 'spin') {
      const [place, turn] = p < 0.5 ? [a, ease * 180] : [b, (ease - 1) * 180]
      ctx.save()
      ctx.translate(W / 2, H / 2)
      ctx.rotate(turn * RAD)
      ctx.translate(-W / 2, -H / 2)
      drawPicture(ctx, W, H, project, place, frames, time, 1 + 0.9 * (1 - Math.abs(1 - 2 * p)))
      ctx.restore()
      smear(ctx, W, H, (1 - Math.abs(1 - 2 * p)) * 0.5)
    } else if (type === 'doors') {
      drawPicture(ctx, W, H, project, b, frames, time)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate((side * ease * W) / 2, 0)
        ctx.beginPath()
        ctx.rect(side < 0 ? 0 : W / 2, 0, W / 2, H)
        ctx.clip()
        ctx.fillStyle = back
        ctx.fillRect(0, 0, W, H)
        drawPicture(ctx, W, H, project, a, frames, time)
        ctx.restore()
      }
    } else if (type === 'glitch' || type === 'pixel' || type === 'colors') {
      drawPicture(ctx, W, H, project, p < 0.5 ? a : b, frames, time)
      drawEffect(ctx, W, H, type === 'colors' ? 'rgb' : type, (1 - Math.abs(1 - 2 * p)) * (type === 'colors' ? 6 : 1), -1 - p) // con el tiempo negativo no se apaga a ratos
    } else if (type === 'blur') {
      drawPicture(ctx, W, H, project, a, frames, time)
      ctx.globalAlpha = p
      drawPicture(ctx, W, H, project, b, frames, time)
      ctx.globalAlpha = 1
      smear(ctx, W, H, 1 - Math.abs(1 - 2 * p))
    } else {
      drawPicture(ctx, W, H, project, a, frames, time, type === 'zoom' ? 1 + p * 0.35 : 1)
      ctx.globalAlpha = p
      drawPicture(ctx, W, H, project, b, frames, time, type === 'zoom' ? 1.35 - p * 0.35 : 1)
    }
    ctx.globalAlpha = 1
  }
  const texts = shownTexts(project).filter((t) => time >= t.at && time < t.at + t.duration && (t.shape || t.text.trim())).map((t) => (t.shape === 'doodle' && project.drawing ? { ...t, drawing: project.drawing } : t))
  const person = seen.length > 0 && project.media[seen.at(-1).clip.media]?.kind !== 'nest'
  const behind = person ? texts.filter((t) => t.behind) : []
  if (behind.length) {
    for (const text of behind) withTrail(ctx, W, H, placeOfText(text), time, (page, t) => drawText(page, W, H, text, t - text.at))
    // Encima, otra vez el vídeo, pero solo las personas.
    const place = seen.at(-1)
    const { person: look, ...clip } = place.clip
    drawPicture(ctx, W, H, project, { ...place, clip: { ...clip, ...look, cutout: frames.get(clip.id)?.matte ? clip.cutout : true, fit: clip.fit === 'blur' ? 'contain' : clip.fit } }, frames, time)
  }
  for (const place of layoutOverlays(project)) if (time >= place.start && time < place.end) withTrail(ctx, W, H, place, time, (page, t) => drawPicture(page, W, H, project, place, frames, t))
  for (const effect of shownEffects(project)) if (time >= effect.at && time < effect.at + effect.duration) drawLayer(ctx, W, H, effect, time - effect.at)
  for (const text of texts) if (!text.behind || !person) withTrail(ctx, W, H, placeOfText(text), time, (page, t) => drawText(page, W, H, text, t - text.at))
  const caption = captions.findLast((c) => time >= c.at && time < c.end)
  if (caption) drawCaption(ctx, W, H, caption, project.captionStyle, time)
}
