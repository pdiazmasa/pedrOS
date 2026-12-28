/** Color de un clip: ajustes propios más un filtro. Todos van de -1 a 1, con 0 como «sin cambios». */
export const ADJUST = [
  { id: 'brightness', label: 'Brillo' }, { id: 'contrast', label: 'Contraste' }, { id: 'saturation', label: 'Saturación' },
  { id: 'warmth', label: 'Calidez' }, { id: 'fade', label: 'Desvaído', min: 0 },
  { id: 'highlights', label: 'Luces' }, { id: 'shadows', label: 'Sombras' }, { id: 'tint', label: 'Matiz' }, { id: 'sharp', label: 'Nitidez', min: 0 },
]
export const FILTERS = [
  { id: 'warm', label: 'Cálido', look: { warmth: 0.6, saturation: 0.1, brightness: 0.05 } },
  { id: 'cool', label: 'Frío', look: { warmth: -0.6, contrast: 0.1 } },
  { id: 'vivid', label: 'Vívido', look: { saturation: 0.5, contrast: 0.2 } },
  { id: 'soft', label: 'Suave', look: { contrast: -0.2, brightness: 0.12, fade: 0.25 } },
  { id: 'cinema', label: 'Cine', look: { contrast: 0.35, saturation: -0.2, warmth: 0.25, brightness: -0.05 } },
  { id: 'night', label: 'Noche', look: { warmth: -0.45, contrast: 0.35, brightness: 0.1, saturation: 0.25 } },
  { id: 'vintage', label: 'Vintage', look: { warmth: 0.5, saturation: -0.35, fade: 0.45 } },
  { id: 'mono', label: 'B/N', look: { saturation: -1, contrast: 0.2 } },
]

/** Suma de ajustes y filtro, o null si no cambia nada. */
export function lookOf({ color, filter }) {
  if (!color && !filter) return null
  const preset = FILTERS.find((f) => f.id === filter?.id)?.look ?? {}
  const look = {}
  let any = false
  for (const { id } of ADJUST) {
    look[id] = Math.max(-1, Math.min(1, (color?.[id] ?? 0) + (preset[id] ?? 0) * (filter?.amount ?? 1)))
    if (look[id]) any = true
  }
  return any ? look : null
}

export const cssFilter = ({ brightness, contrast, saturation }) => `brightness(${1 + brightness * 0.6}) contrast(${1 + contrast * 0.6}) saturate(${1 + saturation})`

/** Calidez y desvaído: una capa de color sobre el clip ya dibujado. */
export function tint(ctx, { warmth, fade }, x, y, w, h) {
  const alpha = ctx.globalAlpha
  if (warmth) {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = alpha * Math.abs(warmth) * 0.7
    ctx.fillStyle = warmth > 0 ? '#ff8a1f' : '#1f7bff'
    ctx.fillRect(x, y, w, h)
  }
  if (fade > 0) {
    ctx.globalCompositeOperation = 'lighten'
    ctx.globalAlpha = alpha * fade
    ctx.fillStyle = '#5a5660'
    ctx.fillRect(x, y, w, h)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = alpha
}
