/** Subtítulos en archivo .srt (también lee .vtt). */
const two = (n, size = 2) => String(n).padStart(size, '0')
const stamp = (s) => { const ms = Math.round(s * 1000); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${two(ms % 1000, 3)}` }

export const toSrt = (captions) => [...captions].sort((a, b) => a.at - b.at).map((c, i) => `${i + 1}\n${stamp(c.at)} --> ${stamp(c.at + c.duration)}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n')

/** Subtítulos del archivo, con las palabras repartidas por su longitud: [{ at, duration, words }]. */
export function fromSrt(text) {
  const time = (t) => { const parts = t.trim().replace(',', '.').split(':').map(Number); return parts.reduce((sum, p) => sum * 60 + p, 0) }
  const found = []
  for (const block of text.replace(/^\ufeff/, '').replace(/\r/g, '').split(/\n{2,}/)) {
    const rows = block.split('\n')
    const line = rows.findIndex((r) => r.includes('-->'))
    if (line < 0) continue
    const [at, end] = rows[line].split('-->').map((t) => time(t.trim().split(/\s/)[0]))
    const words = rows.slice(line + 1).join(' ').replace(/<[^>]+>|\{[^}]+\}/g, '').trim().split(/\s+/).filter(Boolean)
    if (!words.length || !Number.isFinite(at) || !(end > at)) continue
    const total = words.reduce((n, w) => n + w.length, 0)
    let t = 0
    found.push({ at, duration: end - at, words: words.map((w) => { const start = t; t += ((end - at) * w.length) / total; return { w, in: Math.round(start * 1000) / 1000, out: Math.round(t * 1000) / 1000 } }) })
  }
  if (!found.length) throw new Error('En ese archivo no hay subtítulos.')
  return found
}
