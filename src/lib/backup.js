/** Copia de tus datos en un archivo (función backup). */
import { supabase } from '../supabaseClient'
import { toISO } from './dates'

export async function makeBackup() {
  const { data, error } = await supabase.functions.invoke('backup', { body: { action: 'get' } })
  if (error || !data?.tables) throw error ?? new Error('Copia vacía')
  return new File([JSON.stringify(data)], `pedrOS-${toISO()}.json`, { type: 'application/json' })
}

/** En el móvil abre el menú de compartir (Archivos, Drive…); en el ordenador descarga. */
export async function shareBackup(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      if (e.name !== 'AbortError') throw e // cerrar el menú no es un fallo
    }
    return
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
