/** Fechas locales en formato AAAA-MM-DD. */

export function toISO(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export const fromISO = (iso) => new Date(`${iso}T00:00:00`)

export function addDays(iso, days) {
  const date = fromISO(iso)
  date.setDate(date.getDate() + days)
  return toISO(date)
}

export const isISO = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(fromISO(value).getTime())

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

export function formatDay(iso) {
  const today = toISO()
  if (iso === today) return 'Hoy'
  if (iso === addDays(today, -1)) return 'Ayer'
  return capitalize(fromISO(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))
}

export const formatShort = (iso) => fromISO(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })

export const formatMonth = (date) => capitalize(date.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))
