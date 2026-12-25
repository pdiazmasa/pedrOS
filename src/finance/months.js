/** Cuentas de los gastos. */

export const UNKNOWN = 'Sin categorizar'
// Mover dinero a inversiones no es gastar, ni venderlas es ingresar.
const SAVINGS = 'Ahorro/inversión'
const DEFAULTS = ['Comida', 'Transporte', 'Ocio', 'Viajes', 'Ropa', 'Suscripción', 'Bizum', 'Otros', 'Ingreso', SAVINGS]

export const categoryOf = (t) => t.category || UNKNOWN

/** Categorías para elegir: las que más usas, primero. */
export function categoryList(transactions) {
  const uses = new Map(DEFAULTS.map((name) => [name, 0]))
  for (const t of transactions) uses.set(categoryOf(t), (uses.get(categoryOf(t)) ?? 0) + 1)
  uses.delete(UNKNOWN)
  return [...uses].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}

/**
 * Resumen por mes: [{ month, spent, income, categories: [[nombre, gasto], …] }].
 * El gasto de cada categoría es neto: lo que te devuelven, resta.
 */
export function byMonth(transactions) {
  const months = new Map()
  for (const t of transactions) {
    const month = t.date.slice(0, 7)
    if (!months.has(month)) months.set(month, new Map())
    const net = months.get(month)
    net.set(categoryOf(t), (net.get(categoryOf(t)) ?? 0) + Number(t.amount))
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, net]) => {
    const real = [...net].filter(([name]) => name !== SAVINGS)
    const categories = real.filter(([, n]) => n < -0.005).map(([name, n]) => [name, -n]).sort((a, b) => b[1] - a[1])
    return {
      month,
      categories,
      spent: categories.reduce((sum, [, n]) => sum + n, 0),
      income: real.reduce((sum, [, n]) => sum + Math.max(0, n), 0),
    }
  })
}

/** "Metro (2)" y "Metro" son el mismo sitio. */
export const placeOf = (t) => t.description.replace(/ \(\d+\)$/, '').toLowerCase()
