/** Lo que añade el programa Editeitor (desktop/): carpetas y archivos del ordenador. En la web, `disk` es null. */
import { BlobSource, CustomSource, StreamTarget } from 'mediabunny'

export const disk = window.editator ?? null

/** Un archivo del ordenador. Se lee a trozos, sin cargarlo entero. */
export class DiskFile {
  constructor({ path, name, size, kind }) { Object.assign(this, { path, name, size, kind }) }

  async bytes() { return disk.read(this.path, 0, this.size) }

  async text() { return new TextDecoder().decode(await this.bytes()) }
}

export const sourceOf = (file) => (file instanceof DiskFile
  ? new CustomSource({ getSize: () => file.size, read: (start, end) => disk.read(file.path, start, end), maxCacheSize: 32 * 1024 * 1024, prefetchProfile: 'fileSystem' })
  : new BlobSource(file))

/** Desde la versión 4, el programa guarda directamente en la carpeta y admite .mov. */
export const canSaveDirect = (disk?.version ?? 0) >= 4
/** Exporta a la carpeta elegida; en programas anteriores, pregunta dónde. Devuelve null si cancelas. */
export async function diskExport(name, folder, format = 'mp4') {
  const id = await disk.startExport(name, folder, { format, direct: canSaveDirect && Boolean(folder) })
  if (id === null) return null
  const writable = new WritableStream({ write: ({ data, position }) => disk.writeExport(id, position, data) })
  return { target: new StreamTarget(writable, { chunked: true }), finish: (keep) => disk.endExport(id, keep) }
}
