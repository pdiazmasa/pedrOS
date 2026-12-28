/** El montaje en XML de Final Cut 7, que abren Premiere y DaVinci Resolve: cortes, pistas, velocidad y volumen. */
import { frameSize, layout, lengthOf, tracksOf } from './model'
import { speedOf } from './speed'

const safe = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** `pathOf(id)`: ruta del original en este ordenador. */
export function toXml(project, name, pathOf) {
  const fps = Math.round(project.fps ?? 30)
  const { width, height } = frameSize(project.format, project.short ?? 1080)
  const f = (s) => Math.round(s * fps)
  const rate = `<rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>`
  const seen = new Set()
  const file = (id) => {
    const m = project.media[id]
    if (seen.has(id)) return `<file id="f-${id}"/>`
    seen.add(id)
    const url = `file://localhost/${encodeURI(pathOf(id).replaceAll('\\', '/').replace(/^\//, '')).replace(/#/g, '%23').replace(/^([A-Za-z]):/, '$1%3a')}`
    return `<file id="f-${id}"><name>${safe(m.name)}</name><pathurl>${safe(url)}</pathurl>${rate}<duration>${f(m.duration ?? 3600)}</duration><media>${m.kind === 'audio' ? '' : `<video><samplecharacteristics><width>${m.width}</width><height>${m.height}</height></samplecharacteristics></video>`}${m.kind === 'image' ? '' : '<audio><channelcount>2</channelcount></audio>'}</media></file>`
  }
  let count = 0
  function clip(item, start, audio) {
    const still = item.hold !== undefined || item.duration !== undefined
    const speed = item.curve ? (item.out - item.in) / lengthOf(item) : speedOf(item)
    const [from, length] = [still ? (item.in ?? 0) : item.in / speed, lengthOf(item)]
    const level = item.volume !== undefined && item.volume !== 1 && audio ? `<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><effecttype>audiolevels</effecttype><mediatype>audio</mediatype><parameter><parameterid>level</parameterid><name>Level</name><value>${item.volume}</value></parameter></effect></filter>` : ''
    const pace = !still && (speed !== 1 || item.reverse) ? `<filter><effect><name>Time Remap</name><effectid>timeremap</effectid><effecttype>motion</effecttype><mediatype>video</mediatype><parameter><parameterid>variablespeed</parameterid><value>0</value></parameter><parameter><parameterid>speed</parameterid><value>${Math.round(speed * 10000) / 100}</value></parameter><parameter><parameterid>reverse</parameterid><value>${item.reverse ? 'TRUE' : 'FALSE'}</value></parameter></effect></filter>` : ''
    return `<clipitem id="c${++count}"><name>${safe(project.media[item.media].name)}</name><enabled>TRUE</enabled><duration>${f((project.media[item.media].duration ?? length) / speed)}</duration>${rate}<start>${f(start)}</start><end>${f(start + length)}</end><in>${f(from)}</in><out>${f(from + length)}</out>${file(item.media)}${audio ? '<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>' : ''}${pace}${level}</clipitem>`
  }
  const track = (items, audio) => `<track>${items.map(({ item, at }) => clip(item, at, audio)).join('')}</track>`
  // En ese formato los clips de una pista no se pisan: con transición, el primero acaba donde entra el segundo.
  const places = layout(project)
  const base = places.map(({ clip: item, start }, i) => {
    const over = places[i + 1]?.overlap ?? 0
    return { at: start, item: over && !item.hold && !item.curve && !item.reverse ? { ...item, out: item.out - over * speedOf(item) } : over && item.hold ? { ...item, hold: item.hold - over } : item }
  })
  const rows = (list) => Array.from({ length: tracksOf(project, list) }, (_, t) => project[list].filter((i) => (i.track ?? 0) === t).sort((a, b) => a.at - b.at).map((item) => ({ item, at: item.at })))
  const sounds = (list) => list.filter(({ item }) => project.media[item.media].kind !== 'image' && !item.hold && (item.volume ?? 1) > 0)
  const upper = rows('overlays')
  const end = Math.max(0, ...places.map((p) => p.end), ...project.audio.map((a) => a.at + lengthOf(a)))
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence id="s1"><name>${safe(name)}</name><duration>${f(end)}</duration>${rate}<media><video><format><samplecharacteristics>${rate}<width>${width}</width><height>${height}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>${track(base)}${upper.map((r) => track(r)).join('')}</video><audio>${[base, ...upper, ...rows('audio')].map(sounds).filter((r) => r.length).map((r) => track(r, true)).join('')}</audio></media></sequence></xmeml>\n`
}
