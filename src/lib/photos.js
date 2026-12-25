/** Fotos del cuerpo: una por día, en un bucket privado de Supabase. */
import { supabase } from '../supabaseClient'
import { unwrap, userId } from './db'
import { saveDay } from './health'

const bucket = () => supabase.storage.from('body-photos')
const MAX_SIDE = 1600

/** La reduce y la vuelve a crear: pesa poco y pierde los datos ocultos, como la ubicación. */
export async function shrink(file, maxSide = MAX_SIDE) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('No se ha podido preparar la foto')
  return blob
}

/** Guarda la foto del día y devuelve el día actualizado. `previous`: la que sustituye. */
export async function savePhoto(date, file, previous) {
  const path = `${await userId()}/${date}-${Date.now()}.jpg`
  await unwrap(bucket().upload(path, await shrink(file), { contentType: 'image/jpeg' }))
  let day
  try {
    day = await saveDay(date, { photo_path: path })
  } catch (error) {
    await bucket().remove([path])
    throw error
  }
  if (previous) await bucket().remove([previous])
  return day
}

export async function deletePhoto(date, path) {
  await unwrap(bucket().remove([path]))
  return saveDay(date, { photo_path: null })
}

/** Enlaces temporales (una hora): Map de ruta → URL. */
export async function photoUrls(paths) {
  if (!paths.length) return new Map()
  const rows = await unwrap(bucket().createSignedUrls(paths, 3600))
  return new Map(rows.filter((r) => r.signedUrl).map((r) => [r.path, r.signedUrl]))
}
