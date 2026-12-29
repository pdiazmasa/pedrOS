import { keyTime, resolve } from './keys'
import { croppedSize, FORMATS, placeOf } from './model'
import { boxOf, captionBox, textBox } from './render'

/** Caja, en partes del fotograma, de un elemento en `time`; null si no se ve. */
export function frameOf(project, id, time) {
  const place = placeOf(project, id)
  if (!place || time < place.start - 0.001 || time > place.end + 0.001) return null
  const [a, b] = FORMATS[project.format]
  const [W, H] = [1000, (1000 * b) / a]
  if (place.clip.words) {
    const box = captionBox(place.clip, project.captionStyle, W, H)
    return { item: { ...place.clip, x: 0.5, y: project.captionStyle.y, size: project.captionStyle.size }, x: box.x / W, y: box.y / H, w: box.w / W, h: box.h / H, angle: 0 }
  }
  const item = resolve(place.clip, keyTime(place, time))
  const media = project.media[item.media]
  if (item.type === 'zone') return { item, x: item.x, y: item.y, w: item.size, h: (item.size * (item.tall ?? 1) * W) / H, angle: item.angle ?? 0 }
  if (!media && item.text === undefined) return null
  const size = media && croppedSize(item, media)
  const box = media ? boxOf(item, size.width, size.height, W, H) : textBox(item, W, H)
  return { item, x: box.x / W, y: box.y / H, w: box.w / W, h: box.h / H, angle: box.angle }
}

/** De un punto del visor (0-1) al punto del vídeo que cae ahí, sin contar lo recortado por los lados. `box`: de `frameOf`. `ratio`: ancho partido por alto del visor. */
export function insideOf(box, x, y, ratio) {
  const { turn = 0, flip } = box.item
  const spin = (a, b, degrees) => { const r = (degrees * Math.PI) / 180; return [a * Math.cos(r) - b * Math.sin(r), a * Math.sin(r) + b * Math.cos(r)] }
  let [a, b] = spin((x - box.x) * ratio, y - box.y, -box.angle)
  if (flip) a = -a
  ;[a, b] = spin(a, b, -turn)
  const [w, h] = turn % 180 ? [box.h, box.w * ratio] : [box.w * ratio, box.h]
  return [a / w + 0.5, b / h + 0.5]
}
/** Lo mismo, pero en el original entero. */
export function originalOf(box, x, y, ratio) {
  const { l, t, r, b } = box.item.crop ?? { l: 0, t: 0, r: 0, b: 0 }
  const [u, v] = insideOf(box, x, y, ratio)
  return [l + u * (1 - l - r), t + v * (1 - t - b)]
}

/** Lo que hay bajo un punto del visor, de arriba abajo. */
export function pickAt(project, time, x, y) {
  const [a, b] = FORMATS[project.format]
  const order = (list) => [...project[list]].sort((p, q) => (q.track ?? 0) - (p.track ?? 0))
  return [...order('captions'), ...order('texts'), ...order('effects').filter((e) => e.type === 'zone'), ...order('overlays'), ...project.clips.toReversed()].find(({ id }) => {
    const box = frameOf(project, id, time)
    if (!box) return false
    const turn = (-box.angle * Math.PI) / 180
    const [dx, dy] = [(x - box.x) * a, (y - box.y) * b]
    return Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) < (box.w * a) / 2 && Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) < (box.h * b) / 2
  })?.id
}
