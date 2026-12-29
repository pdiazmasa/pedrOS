/** Leer documentos (Word y texto) y saber cuándo se grabó cada archivo. */
import { DiskFile, disk } from './disk'

const slice = async (file, from, to) => new Uint8Array(file instanceof DiskFile ? await disk.read(file.path, from, Math.min(to, file.size)) : await file.slice(from, to).arrayBuffer())

/** Saca un archivo de un .zip (un .docx lo es). */
async function unzip(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('El documento está dañado o no es de Word.')
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, long, extra, note, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)]
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long)) === name) {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
      const data = bytes.subarray(from, from + size)
      return method ? new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(data)
    }
    at += 46 + long + extra + note
  }
  throw new Error('No es un documento de Word.')
}

/** Texto de un documento, con sus títulos, listas y tablas. */
export async function textOf(file) {
  const kind = file.name.split('.').pop().toLowerCase()
  if (file.size > 30e6) throw new Error('El documento es demasiado grande.')
  const bytes = await slice(file, 0, file.size)
  if (kind !== 'docx') return new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes)
  const page = new DOMParser().parseFromString(await unzip(bytes, 'word/document.xml'), 'application/xml')
  const local = (node, name) => [...node.children].filter((c) => c.localName === name)
  const said = (node) => [...node.getElementsByTagName('*')].map((n) => (n.localName === 't' ? n.textContent : n.localName === 'tab' && n.parentNode.localName === 'r' ? '\t' : n.localName === 'br' ? '\n' : '')).join('')
  const paragraph = (p) => {
    const style = p.querySelector('*|pStyle')?.getAttribute('w:val') ?? ''
    const text = said(p)
    const level = /(?:Heading|Ttulo|Título)\s*(\d)/i.exec(style)?.[1]
    return level && text ? `${'#'.repeat(Number(level))} ${text}` : (p.querySelector('*|numPr') || /^List/i.test(style)) && text ? `- ${text}` : text
  }
  const block = (node) => [...node.children].flatMap((n) => {
    if (n.localName === 'p') return [paragraph(n)]
    if (n.localName === 'tbl') return local(n, 'tr').map((row) => local(row, 'tc').map((cell) => block(cell).join(' ').trim()).join(' | '))
    if (n.localName === 'sdt') return local(n, 'sdtContent').flatMap(block)
    return []
  })
  const body = [...page.getElementsByTagName('*')].find((n) => n.localName === 'body')
  if (!body) throw new Error('No se puede leer ese documento.')
  return block(body).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const APPLE = 2082844800 // segundos de 1904 a 1970
/** Cuándo se grabó: lo que dice la cámara dentro del archivo o, si no, la fecha del archivo. En milisegundos; null si no se sabe. */
export async function shotAt(file) {
  try {
    if (/\.(mp4|mov|m4v|m4a)$/i.test(file.name)) {
      for (let at = 0, n = 0; at < file.size - 8 && n < 60; n++) {
        const head = new DataView((await slice(file, at, at + 16)).buffer)
        const size = head.getUint32(0) === 1 ? Number(head.getBigUint64(8)) : head.getUint32(0) || file.size - at
        if (String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(i))) === 'moov') {
          const box = await slice(file, at, Math.min(at + size, at + 400000))
          const text = new TextDecoder('latin1').decode(box)
          // El iPhone apunta la hora con su zona; las demás, sin ella.
          const written = /(20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d{4})/.exec(text)?.[1]
          if (written) return Date.parse(written)
          const spot = text.indexOf('mvhd')
          if (spot > 0) {
            const view = new DataView(box.buffer, box.byteOffset)
            const seconds = view.getUint8(spot + 4) ? Number(view.getBigUint64(spot + 8)) : view.getUint32(spot + 8)
            const when = (seconds - APPLE) * 1000
            if (when > Date.UTC(2000, 0) && when < Date.now() + 864e5) return when
          }
          break
        }
        if (size < 8) break
        at += size
      }
    }
  } catch (e) { console.warn('Fecha:', file.name, e) }
  // Los móviles lo ponen en el nombre (20250731_084826, IMG_20250731_084826): vale más que la fecha del archivo, que cambia al copiarlo.
  const named = /(?:^|\D)(20\d\d)-?([01]\d)-?([0-3]\d)[ _T-]?([0-2]\d)[-.:]?([0-5]\d)[-.:]?([0-5]\d)/.exec(file.name)
  if (named) { const [, y, m, d, h, min, s] = named.map(Number); return Date.UTC(y, m - 1, d, h, min, s) }
  return file.modified ?? file.lastModified ?? null
}
/** Orden de los nombres como los lee una persona: «Nueva grabación 9» va antes que «Nueva grabación 10». */
export const byName = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare
