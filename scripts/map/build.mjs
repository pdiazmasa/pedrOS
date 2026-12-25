// Reduce el mapa de Natural Earth (dominio público) a lo que usa Viajes.
// Uso: node scripts/map/build.mjs ne_50m_admin_0_countries.geojson ne_10m_admin_1_states_provinces.geojson
import { readFileSync, writeFileSync } from 'node:fs'

const source = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const names = new Intl.DisplayNames(['es'], { type: 'region' })
const round = (n) => Math.round(n * 100) / 100

const ring = (points) => points.map(([x, y]) => [round(x), round(y)]).filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1])
const polygon = (rings) => rings.map(ring).filter((r) => r.length > 3)

const features = source.features.map(({ properties: p, geometry: g }) => {
  const iso2 = /^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : null
  const coordinates = g.type === 'Polygon' ? polygon(g.coordinates) : g.coordinates.map(polygon).filter((x) => x.length)
  return { type: 'Feature', properties: { id: p.ADM0_A3, name: iso2 ? names.of(iso2) : p.NAME }, geometry: { type: g.type, coordinates } }
}).filter((f) => f.properties.id !== 'ATA') // la Antártida ocupa media pantalla

/** Límites entre provincias españolas: los tramos que comparten dos de ellas, sin la costa. */
function provinceBorders(file) {
  const edges = new Map()
  for (const { properties, geometry: g } of JSON.parse(readFileSync(file, 'utf8')).features) {
    if (properties.adm0_a3 !== 'ESP') continue
    for (const line of (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat()) {
      for (let i = 1; i < line.length; i++) {
        const ends = [String(line[i - 1]), String(line[i])].sort()
        const key = ends.join(' ')
        edges.set(key, { ends, count: (edges.get(key)?.count ?? 0) + 1 })
      }
    }
  }
  const next = new Map() // punto → puntos vecinos
  for (const { ends: [a, b], count } of edges.values()) {
    if (count < 2) continue
    next.set(a, (next.get(a) ?? new Set()).add(b))
    next.set(b, (next.get(b) ?? new Set()).add(a))
  }
  const lines = []
  const walk = (start) => {
    while (next.get(start).size) {
      const line = [start]
      let point = start
      do {
        const [to] = next.get(point)
        next.get(point).delete(to)
        next.get(to).delete(point)
        line.push(to)
        point = to
      } while (next.get(point).size === 1)
      lines.push(ring(line.map((p) => p.split(',').map(Number))))
    }
  }
  // Primero desde los cruces y extremos; lo que quede son anillos cerrados.
  for (const [point, near] of next) if (near.size !== 2) walk(point)
  for (const point of next.keys()) walk(point)
  return { type: 'MultiLineString', coordinates: lines.filter((l) => l.length > 1) }
}

writeFileSync('public/world.json', JSON.stringify({ type: 'FeatureCollection', features, provinces: provinceBorders(process.argv[3]) }))
