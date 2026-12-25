/** Segundos por kilómetro → "5:07" */
export function formatPace(secondsPerKm) {
  const total = Math.round(secondsPerKm)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
