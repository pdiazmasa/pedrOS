// Reduce el mapa de Natural Earth (dominio público) a lo que usa Viajes.
// Uso: node scripts/map/build.mjs ne_50m_admin_0_countries.geojson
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

writeFileSync('public/world.json', JSON.stringify({ type: 'FeatureCollection', features }))
