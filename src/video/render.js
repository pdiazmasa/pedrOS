/** Dibuja un instante del montaje. Lo usan igual la vista previa y la exportación. */
import { layout, placeCaptions } from './model'

const FONT = '"Geist Variable", Geist, -apple-system, sans-serif'
export const loadFonts = () => Promise.all([document.fonts.load(`600 40px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]).catch(() => {})

/** Clips que se ven en `time`: uno, o dos durante una transición. */
export const visibleAt = (places, time) => places.filter((p) => time >= p.start && time < p.end).slice(-2)

/** Rectángulo que ocupa un clip de w × h dentro del fotograma. */
export function placeClip(clip, w, h, W, H) {
  const base = clip.fit === 'contain' ? Math.min(W / w, H / h) : Math.max(W / w, H / h)
  const scale = base * (clip.zoom ?? 1)
  const [dw, dh] = [w * scale, h * scale]
  return { x: (W - dw) / 2 - ((clip.x ?? 0) * (dw - W)) / 2, y: (H - dh) / 2 - ((clip.y ?? 0) * (dh - H)) / 2, w: dw, h: dh }
}

function drawClip(ctx, W, H, place, frames, extra = 1) {
  const frame = frames.get(place.clip.id)
  if (!frame) return
  const box = placeClip(place.clip, frame.width, frame.height, W, H)
  ctx.save()
  if (extra !== 1) { ctx.translate(W / 2, H / 2); ctx.scale(extra, extra); ctx.translate(-W / 2, -H / 2) }
  frame.draw(ctx, box.x, box.y, box.w, box.h)
  ctx.restore()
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

/** Dibuja un texto y devuelve la caja que ocupa. */
export function drawText(ctx, W, H, item) {
  const size = item.size * Math.min(W, H)
  ctx.save()
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const rows = lines(ctx, item.text, W * 0.88)
  const height = size * 1.2
  const width = Math.max(...rows.map((r) => ctx.measureText(r).width))
  const x = item.x * W
  const top = item.y * H - (rows.length * height) / 2
  rows.forEach((row, i) => {
    const y = top + height * (i + 0.5)
    if (item.style === 'box' && row) {
      const w = ctx.measureText(row).width + size * 0.6
      ctx.fillStyle = 'rgba(0,0,0,.72)'
      ctx.beginPath()
      ctx.roundRect(x - w / 2, y - height / 2, w, height + 1, size * 0.18)
      ctx.fill()
    }
    if (item.style === 'outline') {
      ctx.strokeStyle = 'rgba(0,0,0,.9)'
      ctx.lineWidth = size * 0.16
      ctx.strokeText(row, x, y)
    }
    ctx.fillStyle = '#fff'
    ctx.fillText(row, x, y)
  })
  ctx.restore()
  return { x: x - width / 2, y: top, w: width, h: rows.length * height }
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

/** `frames`: id de clip → { width, height, draw(ctx, x, y, w, h) }. */
export function drawFrame(ctx, W, H, project, time, frames, places = layout(project), captions = placeCaptions(project, places)) {
  ctx.globalAlpha = 1
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  const seen = visibleAt(places, time)
  const [a, b] = seen
  const p = b?.overlap ? Math.min(1, (time - b.start) / b.overlap) : 1
  if (!b || p >= 1) {
    if (seen.length) drawClip(ctx, W, H, seen.at(-1), frames)
  } else {
    const type = b.clip.transition?.type
    if (type === 'black') {
      ctx.globalAlpha = Math.abs(1 - 2 * p)
      drawClip(ctx, W, H, p < 0.5 ? a : b, frames)
    } else if (type === 'slide') {
      const ease = p * p * (3 - 2 * p)
      ctx.save(); ctx.translate(-ease * W, 0); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawClip(ctx, W, H, a, frames); ctx.restore()
      ctx.save(); ctx.translate((1 - ease) * W, 0); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawClip(ctx, W, H, b, frames); ctx.restore()
    } else {
      drawClip(ctx, W, H, a, frames, type === 'zoom' ? 1 + p * 0.35 : 1)
      ctx.globalAlpha = p
      drawClip(ctx, W, H, b, frames, type === 'zoom' ? 1.35 - p * 0.35 : 1)
    }
    ctx.globalAlpha = 1
  }
  for (const text of project.texts) if (time >= text.at && time < text.at + text.duration && text.text.trim()) drawText(ctx, W, H, text)
  const caption = captions.findLast((c) => time >= c.at && time < c.end)
  if (caption) drawCaption(ctx, W, H, caption, project.captions, time)
}
