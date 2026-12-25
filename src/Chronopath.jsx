import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { CircleMarker, GeoJSON, MapContainer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { CARD, ErrorNote, FIELD, Fold, LoadError, Page, PRIMARY, SAVE_ERROR, Segmented, Sheet } from './components/ui'
import { unwrap, userId } from './lib/db'
import { useData } from './lib/useData'

const UN_MEMBERS = ["AFG","ALB","DZA","AND","AGO","ATG","ARG","ARM","AUS","AUT","AZE","BHS","BHR","BGD","BRB","BLR","BEL","BLZ","BEN","BTN","BOL","BIH","BWA","BRA","BRN","BGR","BFA","BDI","CPV","KHM","CMR","CAN","CAF","TCD","CHL","CHN","COL","COM","COG","COD","CRI","CIV","HRV","CUB","CYP","CZE","PRK","DNK","DJI","DMA","DOM","ECU","EGY","SLV","GNQ","ERI","EST","SWZ","ETH","FJI","FIN","FRA","GAB","GMB","GEO","DEU","GHA","GRC","GRD","GTM","GIN","GNB","GUY","HTI","HND","HUN","ISL","IND","IDN","IRN","IRQ","IRL","ISR","ITA","JAM","JPN","JOR","KAZ","KEN","KIR","KWT","KGZ","LAO","LVA","LBN","LSO","LBR","LBY","LIE","LTU","LUX","MDG","MWI","MYS","MDV","MLI","MLT","MHL","MRT","MUS","MEX","FSM","MCO","MNG","MNE","MAR","MOZ","MMR","NAM","NRU","NPL","NLD","NZL","NIC","NER","NGA","MKD","NOR","OMN","PAK","PLW","PAN","PNG","PRY","PER","PHL","POL","PRT","QAT","KOR","MDA","ROU","RUS","RWA","KNA","LCA","VCT","WSM","SMR","STP","SAU","SEN","SRB","SYC","SLE","SGP","SVK","SVN","SLB","SOM","ZAF","SDS","ESP","LKA","SDN","SUR","SWE","CHE","SYR","TJK","THA","TLS","TGO","TON","TTO","TUN","TUR","TKM","TUV","UGA","UKR","ARE","GBR","TZA","USA","URY","UZB","VUT","VEN","VNM","YEM","ZMB","ZWE"]

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const EMPTY = { countries: {}, cities: [], trips: [], history: [], pointSize: 5 }
const MAP_BLUE = '#0066cc'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const plain = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** El buscador no siempre da el mismo punto ni el mismo idioma: cuenta como la misma si coincide el nombre y está cerca, o si es el mismo sitio. */
function sameCity(a, b) {
  const km = 111 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180))
  return km < 1 || (km < 20 && plain(a.name) === plain(b.name))
}
const idOf = (feature) => feature.properties.id

/** Si falla, lanza error: así nunca se guarda un mapa vacío encima de tus viajes. */
async function load() {
  const row = await unwrap(supabase.from('chronopath_data').select('data').maybeSingle())
  const data = { ...EMPTY, ...row?.data }
  return { ...data, trips: data.trips.map((t, i) => ({ ...t, tripId: t.tripId ?? `v${i}` })) }
}

/** El mapa va dentro de la app (ver scripts/map): no depende de ningún servicio ni clave. */
async function loadWorld() {
  const response = await fetch('/world.json?v=2')
  if (!response.ok) throw new Error(`Mapa no disponible (${response.status})`)
  const geo = await response.json()
  const countries = new Map(geo.features.map((f) => [f.properties.id, f.properties.name]))
  const options = UN_MEMBERS.map((id) => ({ id, name: countries.get(id) })).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  return { geo, countries, options }
}

function FlyTo({ target }) {
  const map = useMap()
  useEffect(() => { if (target) map.flyTo([target.lat, target.lng], 6, { duration: 1.2 }) }, [target, map])
  return null
}

/** Las provincias solo salen al acercarse: de lejos serían una mancha. */
function Provinces({ data, style }) {
  const map = useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  const [zoom, setZoom] = useState(() => map.getZoom())
  return zoom >= 5 ? <GeoJSON data={data} interactive={false} style={style} /> : null
}

function WorldMap({ geo, state, cities, target }) {
  // El lienzo del mapa no entiende variables CSS: se leen aquí.
  const css = getComputedStyle(document.documentElement)
  const land = { fillColor: css.getPropertyValue('--map-land').trim(), fillOpacity: 1, color: `hsl(${css.getPropertyValue('--surface')})`, weight: 0.7 }
  const visited = { ...land, fillColor: `hsl(${css.getPropertyValue('--link')})` }
  const key = Object.keys(state.countries).sort().join()
  return (
    <div className="isolate -mx-4 overflow-hidden h-[45vh] sm:mx-0 sm:h-96 sm:rounded-lg">
      <MapContainer center={[30, 5]} zoom={1} minZoom={1} maxZoom={8} maxBounds={[[-62, -200], [86, 200]]} zoomControl={false} attributionControl={false} preferCanvas style={{ height: '100%', width: '100%' }}>
        {geo && (
          <GeoJSON
            key={key}
            data={geo}
            interactive={false}
            style={(feature) => (state.countries[idOf(feature)] ? visited : land)}
          />
        )}
        {geo?.provinces && <Provinces key={`p-${key}`} data={geo.provinces} style={{ color: land.color, weight: 0.8, opacity: 0.8, fill: false }} />}
        {cities.map((city) => (
          <CircleMarker key={`${city.lat},${city.lng}`} pane="markerPane" center={[city.lat, city.lng]} radius={4} pathOptions={{ color: '#ffffff', fillColor: '#1d1d1f', fillOpacity: 1, weight: 1 }}>
            <Tooltip direction="top" offset={[0, -5]}>{city.name}</Tooltip>
          </CircleMarker>
        ))}
        <FlyTo target={target} />
      </MapContainer>
    </div>
  )
}

/** Una ciudad se añade al tocarla: sin fecha y sin contar como viaje. */
function AddCity({ cities, onAdd }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const timer = useRef(null)
  const latest = useRef('')
  useEffect(() => () => clearTimeout(timer.current), [])

  function search(text) {
    setQuery(text)
    setNote('')
    latest.current = text
    clearTimeout(timer.current)
    if (text.trim().length < 3) return setResults(null)
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=8&accept-language=es&q=${encodeURIComponent(text)}`)
        if (!response.ok) throw new Error(`Buscador no disponible (${response.status})`)
        const places = await response.json()
        if (latest.current !== text) return
        const found = places
          .filter((p) => ['administrative', 'place', 'city', 'town'].includes(p.type) || p.class === 'place')
          .map((p) => ({ id: p.place_id, detail: [p.address?.province ?? p.address?.state, p.address?.country].filter(Boolean).join(', '), city: { name: p.name, lat: Number(p.lat), lng: Number(p.lon), country: p.address?.country ?? '' } }))
        setResults(found)
        if (!found.length) setNote('No aparece ninguna ciudad con ese nombre.')
      } catch (e) {
        console.error('Ciudades:', e)
        if (latest.current === text) setNote('No se ha podido buscar. Inténtalo de nuevo.')
      }
    }, 600)
  }

  async function pick(city) {
    setSaving(true)
    if (!(await onAdd(city))) setSaving(false)
  }

  return (
    <div>
      <input autoFocus aria-label="Ciudad" placeholder="Busca una ciudad o un pueblo" value={query} onChange={(e) => search(e.target.value)} className={FIELD} />
      {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
      {results?.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg bg-surface">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" disabled={saving} onClick={() => pick(r.city)} className="min-h-12 w-full px-4 py-2 text-left disabled:opacity-40">
                <span className="block">{r.city.name}</span>
                <span className="block text-sm text-muted-foreground">{r.detail}{cities.some((c) => sameCity(c, r.city)) && ' · Ya la tienes'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AddTrip({ options, onAdd }) {
  const now = new Date()
  const [country, setCountry] = useState('')
  const [month, setMonth] = useState(now.getMonth() + 1) // 0: no me acuerdo
  const [year, setYear] = useState(String(now.getFullYear()))
  const [saving, setSaving] = useState(false)
  const validYear = /^(19|20)\d\d$/.test(year)

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    if (!(await onAdd({ country: options.find((o) => o.id === country), month, year: Number(year) }))) setSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <select required aria-label="País" value={country} onChange={(e) => setCountry(e.target.value)} className={FIELD}>
        <option value="" disabled>País</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <select aria-label="Mes" value={month} onChange={(e) => setMonth(Number(e.target.value))} className={FIELD}>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          <option value={0}>No recuerdo la fecha</option>
        </select>
        <input aria-label="Año" inputMode="numeric" disabled={month === 0} value={month === 0 ? '' : year} onChange={(e) => setYear(e.target.value)} className={FIELD} />
      </div>
      <button type="submit" disabled={!country || saving || (month !== 0 && !validYear)} className={`w-full ${PRIMARY}`}>Añadir</button>
    </form>
  )
}

const KINDS = [{ id: 'city', label: 'Ciudad' }, { id: 'trip', label: 'Viaje a un país' }]

function AddSheet({ options, cities, onAddCity, onAddTrip, onClose }) {
  const [kind, setKind] = useState('city')
  return (
    <Sheet title="Añadir" onClose={onClose}>
      <div className="mb-4"><Segmented label="Qué añadir" options={KINDS} value={kind} onChange={setKind} /></div>
      {kind === 'city' ? <AddCity cities={cities} onAdd={onAddCity} /> : <AddTrip options={options} onAdd={onAddTrip} />}
    </Sheet>
  )
}

function Removable({ label, onRemove, onSelect }) {
  return (
    <li className="flex min-h-12 items-center">
      {onSelect ? <button type="button" onClick={onSelect} className="flex-1 py-2 text-left">{label}</button> : <span className="flex-1">{label}</span>}
      <button type="button" aria-label={`Quitar ${label}`} onClick={onRemove} className="-mr-2 p-2 text-muted-foreground hover:text-red-500"><X className="h-4 w-4" /></button>
    </li>
  )
}

export default function Chronopath() {
  const { data: state, setData, reload, failed } = useData('trips', load)
  const { data: map, reload: reloadMap, failed: mapFailed } = useData('world', loadWorld)
  const [adding, setAdding] = useState(false)
  const [target, setTarget] = useState(null)
  const [error, setError] = useState('')

  const years = useMemo(() => {
    const byYear = new Map()
    for (const trip of [...(state?.trips ?? [])].sort((a, b) => b.year - a.year || b.month - a.month)) {
      byYear.set(trip.year, [...(byYear.get(trip.year) ?? []), trip])
    }
    return [...byYear]
  }, [state])

  async function save(next) {
    try {
      setError('')
      await unwrap(supabase.from('chronopath_data').upsert({ user_id: await userId(), data: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }))
      setData(() => next)
      return true
    } catch (e) {
      console.error('Viajes:', e)
      setAdding(false)
      setError(SAVE_ERROR)
      window.scrollTo(0, 0)
      return false
    }
  }

  async function addTrip({ country, month, year }) {
    const order = Math.max(0, ...state.trips.map((t) => t.customOrder ?? 0)) + 1
    const saved = await save({
      ...state,
      countries: { ...state.countries, [country.id]: state.countries[country.id] ?? MAP_BLUE },
      trips: month ? [...state.trips, { id: country.id, name: country.name, month, year, tripId: Date.now(), customOrder: order }] : state.trips,
    })
    if (saved) setAdding(false)
    return saved
  }

  async function addCity(city) {
    const known = state.cities.find((c) => sameCity(c, city))
    if (!known && !(await save({ ...state, cities: [...state.cities, city] }))) return false
    setAdding(false)
    showCity(known ?? city)
    return true
  }

  function showCity(city) {
    setTarget({ ...city })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const without = (id) => { const rest = { ...state.countries }; delete rest[id]; return rest }

  function removeTrip(trip) {
    const trips = state.trips.filter((t) => t.tripId !== trip.tripId)
    const last = !trips.some((t) => t.id === trip.id)
    const text = last ? `¿Quitar este viaje? ${trip.name} dejará de estar en tu mapa.` : '¿Quitar este viaje?'
    if (window.confirm(text)) save({ ...state, trips, countries: last ? without(trip.id) : state.countries })
  }
  function removeCountry(id, name) {
    const count = state.trips.filter((t) => t.id === id).length
    if (window.confirm(`¿Quitar ${name}${count ? ` y ${plural(count, 'su viaje', 'sus viajes')}` : ''}?`)) {
      save({ ...state, countries: without(id), trips: state.trips.filter((t) => t.id !== id) })
    }
  }

  const visited = state && Object.keys(state.countries).map((id) => ({ id, name: map?.countries.get(id) ?? id })).sort((a, b) => a.name.localeCompare(b.name, 'es'))

  // Hay ciudades guardadas dos veces: se enseñan una sola.
  const cities = (state?.cities ?? [])
    .filter((city, i, all) => all.findIndex((c) => sameCity(c, city)) === i)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <Page>
      <PageHeader title="Viajes" back="/mas">
        <button type="button" aria-label="Añadir ciudad o viaje" disabled={!state || !map} onClick={() => setAdding(true)} className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"><Plus className="h-6 w-6" /></button>
      </PageHeader>
      <LoadError failed={failed || mapFailed} onRetry={() => { reload(); reloadMap() }} />
      <ErrorNote>{error}</ErrorNote>

      {state && (
        <div className="space-y-3">
          <WorldMap geo={map?.geo} state={state} cities={cities} target={target} />
          {years.map(([year, trips]) => (
            <section key={year} className={CARD}>
              <h2 className="mb-1 text-xl font-semibold">{year}</h2>
              <ul className="divide-y divide-border">
                {trips.map((t) => (
                  <Removable key={t.tripId} label={`${t.name} · ${MONTHS[t.month - 1]?.toLowerCase() ?? ''}`} onRemove={() => removeTrip(t)} />
                ))}
              </ul>
            </section>
          ))}
          {visited.length > 0 && (
            <Fold title="Países" detail={visited.length}>
              <ul className="divide-y divide-border">{visited.map((c) => <Removable key={c.id} label={c.name} onRemove={() => removeCountry(c.id, c.name)} />)}</ul>
            </Fold>
          )}
          {cities.length > 0 && (
            <Fold title="Ciudades" detail={cities.length}>
              <ul className="divide-y divide-border">
                {cities.map((city) => (
                  <Removable
                    key={`${city.name}-${city.lat}-${city.lng}`}
                    label={city.name}
                    onSelect={() => showCity(city)}
                    onRemove={() => window.confirm(`¿Quitar ${city.name}?`) && save({ ...state, cities: state.cities.filter((c) => !sameCity(c, city)) })}
                  />
                ))}
              </ul>
            </Fold>
          )}
        </div>
      )}
      {adding && map && <AddSheet options={map.options} cities={cities} onAddCity={addCity} onAddTrip={addTrip} onClose={() => setAdding(false)} />}
    </Page>
  )
}
