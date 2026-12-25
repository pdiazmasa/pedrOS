/** Tema personalizado: se guarda en este navegador y se aplica a toda la app. */

const STORAGE_KEY = 'pedros_theme_v2'

const FONT_STACKS = {
  apple: '"SF Pro Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Geist Variable", Geist, sans-serif',
  geist: '"Geist Variable", Geist, sans-serif',
  system: 'system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Consolas, monospace',
}

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v)
const inRange = (v, min, max) => Number.isFinite(v) && v >= min && v <= max

function isValid(t) {
  return Boolean(t) && isHex(t.background) && isHex(t.text) && t.font in FONT_STACKS &&
    inRange(t.size, 12, 24) && inRange(t.padding, 0, 48) && inRange(t.margin, 0, 48)
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Mezcla texto y fondo y devuelve canales "H S% L%" para hsl(var(--token)). */
function mixToHsl(text, background, amount) {
  const bg = toRgb(background)
  const [r, g, b] = toRgb(text).map((v, i) => (v * amount + bg[i] * (1 - amount)) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return `0 0% ${(l * 100).toFixed(1)}%`
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return `${(h * 60).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`
}

export function applyTheme(theme) {
  if (!isValid(theme)) return
  const { style } = document.documentElement
  const mix = (amount) => mixToHsl(theme.text, theme.background, amount)
  // Sobre fondo claro el gris necesita más tinta para leerse.
  const isLight = toRgb(theme.background).reduce((sum, v) => sum + v, 0) > 382
  style.setProperty('--background', mix(0))
  style.setProperty('--surface', mix(isLight ? 0.045 : 0.07))
  style.setProperty('--surface-elevated', mix(0.12))
  style.setProperty('--border', mix(0.17))
  style.setProperty('--muted-foreground', mix(isLight ? 0.68 : 0.55))
  style.setProperty('--foreground-secondary', mix(isLight ? 0.82 : 0.78))
  style.setProperty('--foreground', mix(1))
  style.setProperty('--font-app', FONT_STACKS[theme.font])
  style.setProperty('--app-padding', `${theme.padding}px`)
  style.setProperty('--app-margin', `${theme.margin}px`)
  style.fontSize = `${theme.size}px`
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.background)
}

export function loadTheme() {
  try {
    const theme = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return isValid(theme) ? theme : undefined
  } catch {
    return undefined
  }
}

export function saveTheme(theme) {
  applyTheme(theme)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(theme))
  } catch {
    // Sin almacenamiento, el tema dura hasta recargar.
  }
}
