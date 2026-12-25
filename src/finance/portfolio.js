import { addDays, toISO } from '../lib/dates'

/**
 * Patrimonio de cada día: [{ date, total, invested, gain, investedBy: { [id]: € }, [id]: valor }].
 * Los días sin dato de una inversión repiten el último conocido.
 */
export function dailyPortfolio(investments, movements, today = toISO()) {
  const ids = new Set(investments.map((i) => i.id))
  const sorted = movements.filter((m) => ids.has(m.investment_id)).sort((a, b) => a.date.localeCompare(b.date))
  if (!sorted.length) return []

  const state = new Map() // inversión → { value, invested }
  const days = []
  let next = 0
  for (let date = sorted[0].date; date <= today; date = addDays(date, 1)) {
    for (; next < sorted.length && sorted[next].date <= date; next++) {
      const move = sorted[next]
      const current = state.get(move.investment_id) ?? { value: 0, invested: 0 }
      if (move.type === 'aportacion') current.invested += Number(move.amount)
      else if (move.type === 'retiro') current.invested -= Number(move.amount)
      else if (move.total_aportado != null) current.invested = Number(move.total_aportado)
      current.value = Number(move.new_total_value)
      state.set(move.investment_id, current)
    }
    let value = 0
    let invested = 0
    const day = { date, investedBy: {} }
    for (const [id, s] of state) { day[id] = s.value; day.investedBy[id] = s.invested; value += s.value; invested += s.invested }
    day.total = Math.round(value * 100) / 100
    day.invested = Math.round(invested * 100) / 100
    day.gain = Math.round((value - invested) * 100) / 100
    days.push(day)
  }
  return days
}
