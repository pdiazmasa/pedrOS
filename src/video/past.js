/** Qué se ha usado en los últimos vídeos, para que Pedrito no haga siempre el mismo. */
import { lengthOf } from './model'

const PAST = 'editator-estilos-dibujos'
const past = () => { try { return JSON.parse(localStorage.getItem(PAST)) ?? [] } catch { return [] } }
/** Cómo es el título con el que empieza un vídeo, en pocas palabras. */
function openingOf({ texts }) {
  const first = texts.filter((t) => !t.shape && t.at < 6).sort((a, b) => b.size - a.size)[0]
  if (!first) return undefined
  const how = first.window ? 'letras con el vídeo dentro' : first.behind ? 'letras por detrás de algo' : first.angle ? 'letras giradas' : 'letras'
  return [how, first.font, first.window ? null : first.color].filter(Boolean).join(' · ')
}
/** Los recursos que más se notan. */
function devicesOf({ texts, overlays, clips }) {
  const words = texts.filter((t) => !t.shape)
  const pictures = overlays.filter((o) => o.size >= 0.95 && o.crop)
  return [
    words.some((t) => t.window) && 'letras con el vídeo dentro',
    words.some((t) => t.behind) && 'título por detrás de algo',
    pictures.some((a) => pictures.some((b) => b !== a && b.y !== a.y && b.at < a.at + lengthOf(a) && a.at < b.at + lengthOf(b))) && 'bandas de fotos o vídeos',
    overlays.some((o) => o.mask === 'rect' && overlays.some((p) => p !== o && p.media === o.media && p.mask === 'rect' && Math.abs(p.at - o.at) < 3)) && 'otra toma por ventanas',
    [...words, ...clips, ...overlays].some((i) => i.keys?.size?.length > 3 || i.keys?.zoom?.length > 3) && 'crecer en los golpes',
    [...clips, ...overlays].some((i) => i.mask) && 'máscaras',
    texts.some((t) => t.shape === 'doodle') && 'dibujos',
  ].filter(Boolean)
}
/** Apunta cómo es este vídeo. No guarda nada mientras esté vacío. */
export function notePast(id, name, project) {
  if (!project.clips.length && !project.drawing) return
  const now = { id, name, title: openingOf(project), devices: devicesOf(project), seconds: Math.round(Math.max(0, ...project.clips.map((c) => c.at + lengthOf(c)))), ...project.drawing }
  try { localStorage.setItem(PAST, JSON.stringify([...past().filter((p) => p.id !== id), now].slice(-8))) } catch { /* sin espacio */ }
}
const others = (id) => past().filter((p) => p.id !== id)
export const otherLooks = (id) => others(id).filter((p) => p.look).map(({ name, look, main, ink }) => [name, look, main, ink].filter(Boolean).join(' · '))
/** Los vídeos anteriores: cómo empezaban, qué recursos llevaban y cuánto duraban. */
export const otherVideos = (id) => others(id).filter((p) => p.title || p.devices?.length).map((p) => ({ video: p.name, empieza: p.title ?? 'sin título', recursos: p.devices ?? [], ...(p.seconds && { dura: p.seconds }) }))
