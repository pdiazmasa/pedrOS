/** Dibuja un instante del montaje. Lo usan igual la vista previa y la exportación. */
import { cssFilter, lookOf, tint } from './look'
import { applyLut } from './lut'
import { layout, layoutOverlays, placeCaptions, shownTexts, trackState } from './model'

const FONT = '"Geist Variable", Geist, -apple-system, sans-serif'
export const loadFonts = () => Promise.all([document.fonts.load(`600 40px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]).catch(() => {})

/** Clips que se ven en `time`: uno, o dos durante una transición. */
export const visibleAt = (places, time) => places.filter((p) => time >= p.start && time < p.end).slice(-2)

/** Rectángulo que ocupa un clip de w × h (ya girado) dentro del fotograma. */
export function placeClip(clip, width, height, W, H) {
  const [w, h] = clip.turn % 180 ? [height, width] : [width, height]
  const base = clip.fit ? Math.min(W / w, H / h) : Math.max(W / w, H / h)
  const scale = base * (clip.zoom ?? 1)
  const [dw, dh] = [w * scale, h * scale]
  return { x: (W - dw) / 2 - ((clip.x ?? 0) * (dw - W)) / 2, y: (H - dh) / 2 - ((clip.y ?? 0) * (dh - H)) / 2, w: dw, h: dh }
}

function drawClip(ctx, W, H, place, frames, extra = 1) {
  const frame = frames.get(place.clip.id)
  if (!frame) return
  const { clip } = place
  const box = placeClip(clip, frame.width, frame.height, W, H)
  const look = lookOf(clip)
  ctx.save()
  if (extra !== 1) { ctx.translate(W / 2, H / 2); ctx.scale(extra, extra); ctx.translate(-W / 2, -H / 2) }
  const [w, h] = clip.turn % 180 ? [box.h, box.w] : [box.w, box.h]
  const graded = applyLut(frame, clip.lut, w, h)
  if (clip.fit === 'blur') drawBackdrop(ctx, W, H, clip, graded)
  if (look) ctx.filter = cssFilter(look)
  drawTurned(ctx, clip, graded, box)
  ctx.filter = 'none'
  if (look) tint(ctx, look, box.x, box.y, box.w, box.h)
  ctx.restore()
}

const SOFT = 0.3 // s que tarda en aparecer una capa suave
/** Una capa: logo, foto o vídeo encima. */
function drawOverlay(ctx, W, H, { clip, start, end }, frames, time) {
  const source = frames.get(clip.id)
  if (!source) return
  const [fw, fh] = clip.turn % 180 ? [source.height, source.width] : [source.width, source.height]
  const w = clip.size * W
  const h = (w * fh) / fw
  const box = { x: clip.x * W - w / 2, y: clip.y * H - h / 2, w, h }
  const look = lookOf(clip)
  const [iw, ih] = clip.turn % 180 ? [h, w] : [w, h]
  ctx.save()
  ctx.globalAlpha = (clip.opacity ?? 1) * (clip.soft ? Math.min(1, (time - start) / SOFT, (end - time) / SOFT) : 1)
  if (look) ctx.filter = cssFilter(look)
  drawTurned(ctx, clip, applyLut(source, clip.lut, iw, ih), box)
  ctx.filter = 'none'
  if (look && !source.image) tint(ctx, look, box.x, box.y, box.w, box.h)
  ctx.restore()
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
  const box = placeClip({ turn: clip.turn, zoom: 1.15 }, frame.width, frame.height, w, h)
  drawTurned(mini, clip, frame, box)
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

const ENTER = 0.35 // s que tarda en entrar o salir un texto animado
const luminous = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 90 }

/** Dibuja un texto. `time`: segundos desde que ha aparecido. */
export function drawText(ctx, W, H, item, time) {
  const size = item.size * Math.min(W, H)
  const color = item.color ?? '#ffffff'
  ctx.save()
  const enter = Math.min(1, time / ENTER)
  const leave = Math.min(1, (item.duration - time) / ENTER)
  const ease = 1 - (1 - enter) ** 3
  if (item.anim === 'fade') ctx.globalAlpha = Math.min(enter, leave)
  if (item.anim === 'up') { ctx.globalAlpha = Math.min(enter, leave); ctx.translate(0, (1 - ease) * size * 1.2) }
  if (item.anim === 'pop') {
    // Se pasa un poco de tamaño y vuelve.
    const grow = enter < 1 ? 1 + 2.7 * (enter - 1) ** 3 + 1.7 * (enter - 1) ** 2 : Math.max(0.01, leave)
    ctx.translate(item.x * W, item.y * H); ctx.scale(Math.max(0.01, grow), Math.max(0.01, grow)); ctx.translate(-item.x * W, -item.y * H)
  }
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const rows = lines(ctx, item.text, W * 0.88)
  const height = size * 1.2
  // Máquina de escribir: letras que ya han salido.
  let letters = item.anim === 'type' ? Math.ceil((item.text.length * time) / Math.min(item.duration * 0.6, item.text.length * 0.06)) : Infinity
  const x = item.x * W
  const top = item.y * H - (rows.length * height) / 2
  rows.forEach((full, i) => {
    const row = full.slice(0, Math.max(0, letters))
    letters -= full.length
    const y = top + height * (i + 0.5)
    if (item.style === 'box' && row) {
      const w = ctx.measureText(row).width + size * 0.6
      ctx.fillStyle = 'rgba(0,0,0,.72)'
      ctx.beginPath()
      ctx.roundRect(x - w / 2, y - height / 2, w, height + 1, size * 0.18)
      ctx.fill()
    }
    if (item.style === 'outline') {
      ctx.strokeStyle = luminous(color) ? 'rgba(0,0,0,.9)' : 'rgba(255,255,255,.95)'
      ctx.lineWidth = size * 0.16
      ctx.strokeText(row, x, y)
    }
    ctx.fillStyle = color
    ctx.fillText(row, x, y)
  })
  ctx.restore()
}

/** Subtítulo: como un texto, pero palabra a palabra, para poder resaltar la que suena. */
function drawCaption(ctx, W, H, caption, { style, size: part, y, highlight }, time) {
  const size = part * Math.min(W, H)
  ctx.save()
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const space = ctx.measureText(' ').width
  const rows = [{ words: [], width: 0 }]
  for (const word of caption.words) {
    const width = ctx.measureText(word.w).width
    let row = rows.at(-1)
    if (row.words.length && row.width + space + width > W * 0.86) { row = { words: [], width: 0 }; rows.push(row) }
    row.words.push({ ...word, x: row.width + (row.words.length ? space : 0) })
    row.width = row.words.at(-1).x + width
  }
  const height = size * 1.25
  const top = Math.min(y * H - (rows.length * height) / 2, H - rows.length * height - size * 0.2)
  // Se resalta la última palabra que ha empezado, para que no parpadee entre una y otra.
  const now = highlight ? caption.words.findLast((w) => w.at <= time) ?? caption.words[0] : null
  rows.forEach((row, i) => {
    const left = (W - row.width) / 2
    const middle = top + height * (i + 0.5)
    if (style === 'box') {
      ctx.fillStyle = 'rgba(0,0,0,.72)'
      ctx.beginPath()
      ctx.roundRect(left - size * 0.3, middle - height / 2, row.width + size * 0.6, height + 1, size * 0.18)
      ctx.fill()
    }
    for (const word of row.words) {
      if (style === 'outline') {
        ctx.strokeStyle = 'rgba(0,0,0,.9)'
        ctx.lineWidth = size * 0.16
        ctx.strokeText(word.w, left + word.x, middle)
      }
      ctx.fillStyle = now?.at === word.at ? '#ffd60a' : '#fff'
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

/** `frames`: id de clip → { width, height, draw(ctx, x, y, w, h) }. */
export function drawFrame(ctx, W, H, project, time, frames, places = layout(project), captions = placeCaptions(project, places)) {
  ctx.globalAlpha = 1
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  const seen = trackState(project, 'clips').hidden ? [] : visibleAt(places, time)
  const [a, b] = seen
  const p = b?.overlap ? Math.min(1, (time - b.start) / b.overlap) : 1
  if (!b || p >= 1) {
    if (seen.length) drawClip(ctx, W, H, seen.at(-1), frames)
  } else {
    const type = b.clip.transition?.type
    const ease = p * p * (3 - 2 * p)
    /** Dibuja un clip desplazado y recortado a su hueco. */
    const moved = (place, x, y) => { ctx.save(); ctx.translate(x * W, y * H); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawClip(ctx, W, H, place, frames); ctx.restore() }
    if (type === 'black' || type === 'white') {
      if (type === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H) }
      ctx.globalAlpha = Math.abs(1 - 2 * p)
      drawClip(ctx, W, H, p < 0.5 ? a : b, frames)
    } else if (type === 'slide') {
      moved(a, -ease, 0)
      moved(b, 1 - ease, 0)
    } else if (type === 'up') {
      moved(a, 0, -ease)
      moved(b, 0, 1 - ease)
    } else if (type === 'wipe' || type === 'circle') {
      drawClip(ctx, W, H, a, frames)
      ctx.save()
      ctx.beginPath()
      if (type === 'wipe') ctx.rect(0, 0, ease * W, H)
      else ctx.arc(W / 2, H / 2, (ease * Math.hypot(W, H)) / 2, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      drawClip(ctx, W, H, b, frames)
      ctx.restore()
    } else if (type === 'blur') {
      drawClip(ctx, W, H, a, frames)
      ctx.globalAlpha = p
      drawClip(ctx, W, H, b, frames)
      ctx.globalAlpha = 1
      smear(ctx, W, H, 1 - Math.abs(1 - 2 * p))
    } else {
      drawClip(ctx, W, H, a, frames, type === 'zoom' ? 1 + p * 0.35 : 1)
      ctx.globalAlpha = p
      drawClip(ctx, W, H, b, frames, type === 'zoom' ? 1.35 - p * 0.35 : 1)
    }
    ctx.globalAlpha = 1
  }
  for (const place of layoutOverlays(project)) if (time >= place.start && time < place.end) drawOverlay(ctx, W, H, place, frames, time)
  for (const text of shownTexts(project)) if (time >= text.at && time < text.at + text.duration && text.text.trim()) drawText(ctx, W, H, text, time - text.at)
  const caption = captions.findLast((c) => time >= c.at && time < c.end)
  if (caption && !trackState(project, 'captions').hidden) drawCaption(ctx, W, H, caption, project.captions, time)
}
