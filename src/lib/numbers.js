/** Acepta coma o punto decimal. Devuelve null si está vacío y NaN si no es un número. */
export function parseNumber(value) {
  const text = String(value ?? '').trim().replace(',', '.')
  return text === '' ? null : Number(text)
}

export const formatNumber = (value, decimals = 1) =>
  Number(value).toLocaleString('es-ES', { maximumFractionDigits: decimals })

export const euros = (value, decimals = 2) =>
  Number(value ?? 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: 'always' })
