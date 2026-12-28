/** Tipos de letra: los incluidos en el programa y, si se deja, los instalados en el ordenador. */
const files = import.meta.glob(['/node_modules/@fontsource/*/files/*-latin-400-normal.woff2', '/node_modules/@fontsource/*/files/*-latin-700-normal.woff2'], { query: '?url', import: 'default', eager: true })
const SMALL = new Set(['Sc'])
const included = new Map() // nombre → { 400?: url, 700?: url }
for (const [path, url] of Object.entries(files)) {
  const [, slug, weight] = path.match(/@fontsource\/([^/]+)\/.*-latin-(\d+)-/)
  const name = slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).map((w) => (SMALL.has(w) ? w.toUpperCase() : w)).join(' ')
  included.set(name, { ...included.get(name), [weight]: url })
}
export const BASE = 'Geist'
export const FONTS = [BASE, ...[...included.keys()].sort((a, b) => a.localeCompare(b))]
export const stack = (font) => (!font || font === BASE ? '"Geist Variable", Geist, -apple-system, sans-serif' : `"${font}", "Geist Variable", sans-serif`)

const loaded = new Map()
/** Deja lista una letra. Las del ordenador ya lo están. */
export function loadFont(name) {
  if (!loaded.has(name)) {
    const urls = included.get(name)
    const work = !name || name === BASE || !urls
      ? Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 40px ${stack(name)}`)))
      : Promise.all(Object.entries(urls).map(async ([weight, url]) => document.fonts.add(await new FontFace(name, `url(${url})`, { weight }).load())))
    loaded.set(name, work.catch((e) => { loaded.delete(name); console.warn('Letra:', name, e) }))
  }
  return loaded.get(name)
}
export const fontsOf = (project) => [...new Set([BASE, project.captionStyle?.font, ...project.texts.map((t) => t.font)].filter(Boolean))]
export const loadFonts = (project) => Promise.all((project ? fontsOf(project) : [BASE]).map(loadFont))

let system = null
/** Las instaladas en Windows. La primera vez el navegador pide permiso. */
export const systemFonts = () => (system ??= (async () => {
  if (!window.queryLocalFonts) return []
  const names = (await window.queryLocalFonts()).map((f) => f.family)
  return [...new Set(names)].filter((n) => !included.has(n)).sort((a, b) => a.localeCompare(b))
})().catch((e) => { system = null; throw e }))

const KEY = 'editator-letras'
export function favorites() { try { return JSON.parse(localStorage.getItem(KEY)) ?? [] } catch { return [] } }
export function toggleFavorite(name) {
  const now = favorites()
  const next = now.includes(name) ? now.filter((n) => n !== name) : [...now, name]
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* sin espacio */ }
  return next
}

/** Estilos de texto preparados. */
const none = { stroke: undefined, box: undefined, shadow: undefined, font: undefined, bold: undefined, italic: undefined }
export const TEXT_STYLES = [
  { id: 'outline', label: 'Borde', values: { ...none, color: '#ffffff', stroke: { color: '#000000', width: 0.16 } } },
  { id: 'plain', label: 'Limpio', values: { ...none, color: '#ffffff' } },
  { id: 'box', label: 'Caja', values: { ...none, color: '#ffffff', box: { color: '#000000', opacity: 0.72 } } },
  { id: 'light', label: 'Etiqueta', values: { ...none, color: '#111111', box: { color: '#ffffff', opacity: 1 }, font: 'Poppins' } },
  { id: 'shadow', label: 'Sombra', values: { ...none, color: '#ffffff', shadow: { color: '#000000', blur: 0.18 } } },
  { id: 'yellow', label: 'Amarillo', values: { ...none, color: '#ffd60a', stroke: { color: '#000000', width: 0.2 }, font: 'Montserrat' } },
  { id: 'neon', label: 'Neón', values: { ...none, color: '#ffffff', shadow: { color: '#ff2d95', blur: 0.4 }, font: 'Righteous' } },
  { id: 'cinema', label: 'Cine', values: { ...none, color: '#f4ead5', font: 'Cinzel', shadow: { color: '#000000', blur: 0.12 } } },
  { id: 'poster', label: 'Cartel', values: { ...none, color: '#ffffff', font: 'Anton' } },
  { id: 'comic', label: 'Cómic', values: { ...none, color: '#ffffff', stroke: { color: '#e01f3d', width: 0.22 }, font: 'Bangers' } },
  { id: 'hand', label: 'A mano', values: { ...none, color: '#ffffff', font: 'Caveat', shadow: { color: '#000000', blur: 0.1 } } },
  { id: 'elegant', label: 'Elegante', values: { ...none, color: '#ffffff', font: 'Playfair Display', italic: false, bold: false } },
]
