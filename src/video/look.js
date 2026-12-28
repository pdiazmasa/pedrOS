/** Color de un clip: ajustes propios más un filtro. Todos van de -1 a 1, con 0 como «sin cambios». */
export const ADJUST = [
  { id: 'brightness', label: 'Brillo' }, { id: 'contrast', label: 'Contraste' }, { id: 'saturation', label: 'Saturación' },
  { id: 'warmth', label: 'Calidez' }, { id: 'fade', label: 'Desvaído', min: 0 },
  { id: 'highlights', label: 'Luces' }, { id: 'shadows', label: 'Sombras' }, { id: 'tint', label: 'Matiz' }, { id: 'sharp', label: 'Nitidez', min: 0 },
]
/** `low` y `high`: color que se suma a las sombras y a las luces, [r, g, b]. */
export const FILTERS = [
  { id: 'clean', group: 'Naturales', label: 'Limpio', look: { brightness: 0.08, contrast: 0.08, saturation: 0.08, sharp: 0.2 } },
  { id: 'warm', group: 'Naturales', label: 'Cálido', look: { warmth: 0.6, saturation: 0.1, brightness: 0.05 } },
  { id: 'cool', group: 'Naturales', label: 'Frío', look: { warmth: -0.6, contrast: 0.1 } },
  { id: 'vivid', group: 'Naturales', label: 'Vívido', look: { saturation: 0.5, contrast: 0.2 } },
  { id: 'soft', group: 'Naturales', label: 'Suave', look: { contrast: -0.2, brightness: 0.12, fade: 0.25 } },
  { id: 'hdr', group: 'Naturales', label: 'HDR', look: { contrast: 0.15, saturation: 0.25, shadows: 0.7, highlights: -0.4, sharp: 0.5 } },
  { id: 'skin', group: 'Naturales', label: 'Piel', look: { warmth: 0.18, brightness: 0.1, contrast: -0.06, highlights: -0.2, tint: 0.12 } },
  { id: 'forest', group: 'Naturales', label: 'Bosque', look: { saturation: 0.12, tint: -0.45, contrast: 0.14, warmth: 0.12 } },
  { id: 'cinema', group: 'Cine', label: 'Cine', look: { contrast: 0.35, saturation: -0.2, warmth: 0.25, brightness: -0.05 } },
  { id: 'teal', group: 'Cine', label: 'Azul y naranja', look: { contrast: 0.22, saturation: 0.12, low: [-0.07, 0.03, 0.1], high: [0.09, 0.02, -0.08] } },
  { id: 'blockbuster', group: 'Cine', label: 'Taquillazo', look: { contrast: 0.4, saturation: -0.05, brightness: -0.06, low: [-0.05, 0.02, 0.09], high: [0.06, 0.02, -0.04] } },
  { id: 'thriller', group: 'Cine', label: 'Suspense', look: { contrast: 0.3, saturation: -0.4, brightness: -0.1, low: [-0.03, 0.03, 0.03], high: [0, 0.03, -0.03] } },
  { id: 'desert', group: 'Cine', label: 'Desierto', look: { warmth: 0.75, contrast: 0.2, saturation: -0.05, high: [0.06, 0.02, -0.08] } },
  { id: 'matrix', group: 'Cine', label: 'Código', look: { tint: -0.9, contrast: 0.3, saturation: -0.3, brightness: -0.05 } },
  { id: 'dream', group: 'Cine', label: 'Sueño', look: { contrast: -0.25, brightness: 0.16, fade: 0.2, high: [0.05, 0, 0.05] } },
  { id: 'night', group: 'Cine', label: 'Noche', look: { warmth: -0.45, contrast: 0.35, brightness: 0.1, saturation: 0.25 } },
  { id: 'moon', group: 'Cine', label: 'Luna', look: { warmth: -0.8, saturation: -0.45, contrast: 0.25, brightness: -0.12 } },
  { id: 'vintage', group: 'Película', label: 'Vintage', look: { warmth: 0.5, saturation: -0.35, fade: 0.45 } },
  { id: 'gold', group: 'Película', label: 'Carrete dorado', look: { warmth: 0.38, saturation: 0.14, contrast: 0.08, fade: 0.14, high: [0.05, 0.03, -0.05] } },
  { id: 'green', group: 'Película', label: 'Carrete verde', look: { tint: -0.25, contrast: 0.12, fade: 0.16, saturation: -0.06, low: [-0.02, 0.03, 0.03] } },
  { id: 'polaroid', group: 'Película', label: 'Instantánea', look: { contrast: -0.12, brightness: 0.14, fade: 0.3, low: [0.03, 0, 0.06], high: [0.05, 0.04, -0.04] } },
  { id: 'eighties', group: 'Película', label: 'Años 80', look: { saturation: 0.3, contrast: 0.12, low: [0.08, -0.02, 0.12], high: [0.07, 0, 0.02] } },
  { id: 'nineties', group: 'Película', label: 'Años 90', look: { saturation: -0.12, contrast: -0.06, fade: 0.28, tint: 0.16, warmth: 0.12 } },
  { id: 'matte', group: 'Película', label: 'Mate', look: { contrast: -0.14, fade: 0.5, saturation: -0.12 } },
  { id: 'sepia', group: 'Película', label: 'Sepia', look: { saturation: -0.92, contrast: 0.08, low: [0.07, 0.03, -0.03], high: [0.09, 0.05, -0.06] } },
  { id: 'sunset', group: 'Color', label: 'Atardecer', look: { warmth: 0.65, saturation: 0.3, low: [0.05, -0.02, 0.07], high: [0.09, 0.01, -0.07] } },
  { id: 'pink', group: 'Color', label: 'Rosa', look: { tint: 0.5, brightness: 0.08, saturation: 0.08, high: [0.05, -0.01, 0.03] } },
  { id: 'pastel', group: 'Color', label: 'Pastel', look: { contrast: -0.24, brightness: 0.18, saturation: -0.14, fade: 0.18, tint: 0.12 } },
  { id: 'neon', group: 'Color', label: 'Neón', look: { saturation: 0.75, contrast: 0.32, low: [0.05, -0.04, 0.13] } },
  { id: 'ice', group: 'Color', label: 'Hielo', look: { warmth: -0.7, brightness: 0.12, saturation: -0.18, high: [-0.05, 0.02, 0.06] } },
  { id: 'coffee', group: 'Color', label: 'Café', look: { warmth: 0.42, saturation: -0.42, contrast: 0.16, low: [0.03, 0.01, -0.02] } },
  { id: 'candy', group: 'Color', label: 'Chuche', look: { saturation: 0.45, brightness: 0.1, tint: 0.28, warmth: -0.1 } },
  { id: 'mono', group: 'Blanco y negro', label: 'B/N', look: { saturation: -1, contrast: 0.2 } },
  { id: 'noir', group: 'Blanco y negro', label: 'Cine negro', look: { saturation: -1, contrast: 0.62, brightness: -0.08, sharp: 0.3 } },
  { id: 'mono-soft', group: 'Blanco y negro', label: 'B/N suave', look: { saturation: -1, contrast: -0.1, fade: 0.28, brightness: 0.08 } },
  { id: 'silver', group: 'Blanco y negro', label: 'Plata', look: { saturation: -1, contrast: 0.26, highlights: 0.4, low: [-0.01, 0, 0.03] } },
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
  for (const key of ['low', 'high']) if (preset[key]) { look[key] = preset[key].map((v) => v * (filter.amount ?? 1)); any = true }
  return any ? look : null
}

/** Con color en sombras o luces, la saturación la cambia la gráfica (lut.js): tiene que ir antes que ese color. */
export const cssFilter = ({ brightness, contrast, saturation, low, high }) => `brightness(${1 + brightness * 0.6}) contrast(${1 + contrast * 0.6}) saturate(${low || high ? 1 : 1 + saturation})`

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
