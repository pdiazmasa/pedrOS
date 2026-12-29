/** Leer textos en voz alta en este ordenador (Supertonic 3, ver desktop/hablar.cjs). */
import { disk, DiskFile } from './disk'
import { pieces, speakable } from './spoken'

export const canSpeak = (disk?.version ?? 0) >= 9
/** Los nombres son nuestros; `n` es la voz del modelo. */
export const VOICES = [['Alba', 0], ['Carla', 1], ['Elena', 2], ['Irene', 3], ['Nuria', 4], ['Diego', 5], ['Hugo', 6], ['Mario', 7], ['Óscar', 8], ['Raúl', 9]].map(([name, n]) => ({ id: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), name, n, woman: n < 5 }))
const plain = (e) => new Error(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))

/**
 * Lee `text` y lo guarda en la carpeta del proyecto. Devuelve { file, lines: [{ text, from, to }] }.
 * Sin `folder`, solo para oírlo: { data }. `onProgress(frase)`: por dónde va.
 */
export async function speak(text, { voice = 'alba', speed = 1, language = 'es' } = {}, folder, onProgress = () => {}) {
  if (!canSpeak) throw new Error('Para esto hace falta la última versión de Editeitor. Ciérralo y vuelve a abrirlo.')
  const parts = pieces(text)
  if (!parts.length) throw new Error('Escribe qué hay que leer.')
  if (text.length > 20000) throw new Error('El texto es demasiado largo. Léelo por partes.')
  const chosen = VOICES.find((v) => v.id === voice) ?? VOICES[0]
  const off = disk.onSpeaking(({ stage, progress }) => onProgress(`${stage === 'model' ? 'Bajando la voz (solo la primera vez)' : 'Leyendo'} · ${Math.round(progress * 100)} %`))
  try {
    const name = `Voz - ${text.replace(/\s+/g, ' ').replace(/[\\/:*?"<>|.]/g, '').trim().split(' ').slice(0, 6).join(' ').slice(0, 50)}`
    const { file, data, marks } = await disk.speak(folder ?? null, name, parts.map((p) => ({ text: language === 'es' ? speakable(p.text) : p.text, gap: p.gap })), { voice: chosen.n, speed, language })
    return { file: file && new DiskFile(file), data, lines: parts.map((p, i) => ({ text: p.text, from: marks[i][0], to: marks[i][1] })) }
  } catch (e) { throw plain(e) } finally { off() }
}
/** Subtítulos de lo leído: el tiempo de cada frase es exacto y el de cada palabra se reparte por su longitud. */
export const captionsOf = (lines, at) => lines.flatMap(({ text, from, to }) => {
  const words = text.split(/\s+/)
  const total = words.reduce((n, w) => n + w.length + 1.5, 0)
  let t = from
  return words.map((w) => { const start = t; t += ((to - from) * (w.length + 1.5)) / total; return { w, in: at + start, out: at + t } })
})
