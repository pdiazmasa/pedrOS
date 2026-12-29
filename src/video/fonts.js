/** Tipos de letra: los incluidos en el programa y, si se deja, los instalados en el ordenador. */
import { styleFor } from './doodles'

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
/** Los archivos de unas letras incluidas: [{ name, weight, bytes }]. */
export const fontFiles = async (names) => (await Promise.all(names.filter((n) => included.has(n)).map((name) => Promise.all(Object.entries(included.get(name)).map(async ([weight, url]) => ({ name, weight, bytes: await (await fetch(url)).arrayBuffer() })))))).flat()
export const fontsOf = (project) => [...new Set([BASE, project.captionStyle?.font, ...project.texts.map((t) => (t.shape === 'doodle' ? styleFor(project.drawing).font : t.font)), ...(project.fonts ?? [])].filter(Boolean))]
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
const none = { stroke: undefined, box: undefined, shadow: undefined, font: undefined, bold: undefined, italic: undefined, gradient: undefined, bend: undefined, window: undefined }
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
  { id: 'window', label: 'Vídeo dentro', values: { ...none, color: '#ffffff', font: 'Archivo Black', window: '#000000', line: 1, exit: { type: 'open', duration: 0.7 } } },
  { id: 'comic', label: 'Cómic', values: { ...none, color: '#ffffff', stroke: { color: '#e01f3d', width: 0.22 }, font: 'Bangers' } },
  { id: 'hand', label: 'A mano', values: { ...none, color: '#ffffff', font: 'Caveat', shadow: { color: '#000000', blur: 0.1 } } },
  { id: 'gold', label: 'Oro', values: { ...none, color: '#fff3b0', gradient: '#c98a1b', font: 'Cinzel', stroke: { color: '#3b2503', width: 0.06 }, shadow: { color: '#000000', blur: 0.15 } } },
  { id: 'fire', label: 'Fuego', values: { ...none, color: '#ffe55c', gradient: '#ff3b1f', font: 'Bebas Neue', shadow: { color: '#ff5a1f', blur: 0.3 } } },
  { id: 'ice', label: 'Hielo', values: { ...none, color: '#ffffff', gradient: '#6fd3ff', font: 'Russo One', stroke: { color: '#0b3a66', width: 0.12 } } },
  { id: 'sunset', label: 'Atardecer', values: { ...none, color: '#ff9a5c', gradient: '#ff2d95', font: 'Unbounded' } },
  { id: 'chrome', label: 'Cromo', values: { ...none, color: '#ffffff', gradient: '#7d8794', font: 'Michroma', stroke: { color: '#1b2430', width: 0.08 } } },
  { id: 'blue', label: 'Neón azul', values: { ...none, color: '#e6faff', shadow: { color: '#00b7ff', blur: 0.45 }, font: 'Audiowide' } },
  { id: 'green', label: 'Neón verde', values: { ...none, color: '#eaffea', shadow: { color: '#19ff5a', blur: 0.45 }, font: 'Orbitron' } },
  { id: 'arch', label: 'Arco', values: { ...none, color: '#ffffff', bend: 0.45, font: 'Bungee', stroke: { color: '#111111', width: 0.14 } } },
  { id: 'tag', label: 'Rótulo rojo', values: { ...none, color: '#ffffff', box: { color: '#e01f3d', opacity: 1 }, font: 'Barlow Condensed' } },
  { id: 'news', label: 'Noticias', values: { ...none, color: '#0b1e4a', box: { color: '#ffd60a', opacity: 1 }, font: 'Archivo Black' } },
  { id: 'typewriter', label: 'Máquina', values: { ...none, color: '#f4ead5', font: 'Special Elite', shadow: { color: '#000000', blur: 0.08 } } },
  { id: 'pixel', label: 'Videojuego', values: { ...none, color: '#7ee2a8', font: 'Press Start 2p', stroke: { color: '#06281a', width: 0.18 } } },
  { id: 'retro', label: 'Retro', values: { ...none, color: '#ffd9a0', gradient: '#ff6b4a', font: 'Shrikhand', stroke: { color: '#4a1530', width: 0.14 } } },
  { id: 'horror', label: 'Terror', values: { ...none, color: '#e02020', font: 'Creepster', shadow: { color: '#000000', blur: 0.3 } } },
  { id: 'sign', label: 'Firma', values: { ...none, color: '#ffffff', font: 'Great Vibes', shadow: { color: '#000000', blur: 0.1 } } },
  { id: 'wedding', label: 'Boda', values: { ...none, color: '#fff7ea', font: 'Parisienne', shadow: { color: '#6b4a2a', blur: 0.2 } } },
  { id: 'sport', label: 'Deporte', values: { ...none, color: '#ffffff', gradient: '#ffd60a', font: 'Teko', italic: true, stroke: { color: '#0a0a0a', width: 0.1 } } },
  { id: 'elegant', label: 'Elegante', values: { ...none, color: '#ffffff', font: 'Playfair Display', italic: false, bold: false } },
]

/** Aspectos preparados para los subtítulos. */
const bare = { color: undefined, accent: undefined, back: undefined, upper: undefined, only: undefined, font: undefined, highlight: false }
export const CAPTION_STYLES = [
  { id: 'classic', label: 'Clásico', values: { ...bare, style: 'outline' } },
  { id: 'karaoke', label: 'Karaoke', values: { ...bare, style: 'outline', highlight: true, font: 'Montserrat' } },
  { id: 'marker', label: 'Marcador', values: { ...bare, style: 'outline', highlight: 'box', accent: '#e0218a', font: 'Poppins', upper: true } },
  { id: 'word', label: 'Una palabra', values: { ...bare, style: 'outline', only: true, upper: true, font: 'Anton', color: '#ffffff', size: 0.12 } },
  { id: 'yellow', label: 'Amarillo', values: { ...bare, style: 'outline', color: '#ffd60a', upper: true, font: 'Bebas Neue', size: 0.09 } },
  { id: 'box', label: 'Caja', values: { ...bare, style: 'box', font: 'Inter' } },
  { id: 'white', label: 'Caja blanca', values: { ...bare, style: 'box', back: '#ffffff', color: '#111111', highlight: true, accent: '#0071e3', font: 'Poppins' } },
  { id: 'green', label: 'Verde', values: { ...bare, style: 'outline', highlight: true, accent: '#3dff7c', upper: true, font: 'Archivo Black' } },
  { id: 'cinema', label: 'Cine', values: { ...bare, style: 'plain', color: '#f4ead5', font: 'Lato', size: 0.05 } },
  { id: 'comic', label: 'Cómic', values: { ...bare, style: 'outline', back: '#e01f3d', highlight: true, font: 'Bangers', size: 0.09 } },
]
