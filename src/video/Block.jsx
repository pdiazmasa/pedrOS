import { memo, useEffect, useMemo, useState } from 'react'
import { Captions, EyeOff, SlidersHorizontal, Shapes, Smile, Sparkles, Type, WandSparkles } from 'lucide-react'
import { effectLabel } from './effects'
import Fades from './Fades'
import { keyTimes } from './keys'
import { PEAKS, proxyReady, stepFor, still, thumbnail, waveform } from './library'
import { doodleOf } from './doodles'
import { shapeOf } from './shapes'
import { captionText, clamp, isSticker, lengthOf, markersOf, speedOf, toggleMarker } from './model'
import { shotAt } from './nest'
import { offsetOf, sourceFrom } from './speed'
import { minutes } from './useTime'

const NAME = 15 // tira con el nombre, en lo que no tiene imagen
const TINT = { captions: 'bg-[#8f6a12]', texts: 'bg-[#6146b5]', sticker: 'bg-[#a83c74]', adjust: 'bg-[#4c4e57]', effects: 'bg-[#8a3f9e]', filter: 'bg-[#23707d]', overlays: 'bg-[#1f4f94]', image: 'bg-[#1f4f94]', clips: 'bg-[#173a6b]', nest: 'bg-[#4845ad]', audio: 'bg-[#1c6b4c]' }

/** Miniaturas del trozo que se ve. */
const Strip = memo(function Strip({ media, info, from, width, px, speed, height, reverse, seen0, seen1 }) {
  const [images, setImages] = useState({})
  const tile = Math.max(24, height * (info.width / info.height))
  const count = Math.ceil(width / tile)
  const step = stepFor((width * speed) / px)
  const last = Math.max(0, Math.floor((info.duration - 0.1) / step))
  // De un clip largo, solo las que caen en pantalla.
  const first = clamp(Math.floor(seen0 / tile), 0, count)
  const slots = Array.from({ length: clamp(Math.ceil(seen1 / tile), first, count) - first }, (_, n) => { const i = reverse ? count - 1 - first - n : first + n; return clamp(Math.round((from + ((i + 0.5) * tile * speed) / px) / step), 0, last) * step })
  const wanted = [...new Set(slots)].join()
  useEffect(() => {
    let alive = true
    if (wanted) for (const slot of wanted.split(',').map(Number)) thumbnail(media, slot).catch(() => proxyReady(media).then(() => new Promise((r) => setTimeout(r, 5200))).then(() => (alive ? thumbnail(media, slot) : null))).then((url) => alive && url && setImages((now) => (now[slot] ? now : { ...now, [slot]: url }))).catch(() => {})
    return () => { alive = false }
  }, [media, wanted])
  const near = (slot) => images[slot] ?? images[Object.keys(images).reduce((best, key) => (Math.abs(key - slot) < Math.abs(best - slot) ? key : best), Infinity)]
  return (
    <span className="absolute inset-x-0 top-0 flex overflow-hidden" style={{ height, paddingLeft: first * tile }} aria-hidden="true">
      {slots.map((slot, i) => { const url = near(slot); return url && <img key={i} src={url} alt="" draggable="false" className="h-full shrink-0 object-cover" style={{ width: tile }} /> })}
    </span>
  )
})

/** Miniaturas de lo que se ve dentro de un subproyecto. `all`: los archivos del proyecto entero. */
const NestStrip = memo(function NestStrip({ info, all, item, length, px, height, seen0, seen1 }) {
  const [images, setImages] = useState({})
  const width = length * px
  const tile = Math.max(24, height * (info.width / info.height))
  const count = Math.ceil(width / tile)
  const first = clamp(Math.floor(seen0 / tile), 0, count)
  const step = stepFor(length)
  const shots = useMemo(() => Array.from({ length: clamp(Math.ceil(seen1 / tile), first, count) - first }, (_, n) => {
    const at = Math.min(((first + n + 0.5) * tile) / px, length - 0.05) // la última puede asomar por el final
    const shot = shotAt(info.project, all, item.hold ? item.in : sourceFrom(item, at))
    if (!shot) return null
    const time = shot.kind === 'image' ? 0 : clamp(Math.round(shot.time / step), 0, Math.max(0, Math.floor(((all[shot.id].duration ?? 0) - 0.1) / step))) * step
    return { ...shot, time, key: `${shot.id}/${time}` }
  }), [all, count, first, info, item, length, px, seen1, step, tile])
  useEffect(() => {
    let alive = true
    for (const { id, kind, time, key } of new Map(shots.filter(Boolean).map((s) => [s.key, s])).values()) (kind === 'image' ? still(id) : thumbnail(id, time)).then((url) => alive && url && setImages((now) => (now[key] ? now : { ...now, [key]: url }))).catch(() => {})
    return () => { alive = false }
  }, [shots])
  // Mientras llega la suya, otra del mismo vídeo.
  const near = (shot) => images[shot.key] ?? images[Object.keys(images).find((key) => key.startsWith(`${shot.id}/`))]
  return (
    <span className="absolute inset-x-0 flex overflow-hidden" style={{ top: NAME, height, paddingLeft: first * tile }} aria-hidden="true">
      {shots.map((shot, i) => { const url = shot && near(shot); return url ? <img key={i} src={url} alt="" draggable="false" className="h-full shrink-0 object-cover" style={{ width: tile }} /> : <span key={i} className="shrink-0" style={{ width: tile }} /> })}
    </span>
  )
})

/** Una foto o un logo repetido a lo largo del bloque. */
const Still = memo(function Still({ media, height }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let alive = true
    still(media).then((image) => alive && setUrl(image)).catch(() => {})
    return () => { alive = false }
  }, [media])
  return url && <span aria-hidden="true" className="absolute inset-x-0 top-0 bg-contain bg-repeat-x" style={{ height, backgroundImage: `url(${url})` }} />
})

const Wave = memo(function Wave({ media, kind, from, to, volume = 1, top: y, height, reverse }) {
  const [peaks, setPeaks] = useState(null)
  useEffect(() => {
    let alive = true
    waveform(media, kind).then((p) => alive && setPeaks(p)).catch(() => {})
    return () => { alive = false }
  }, [media, kind])
  const path = useMemo(() => {
    if (!peaks) return ''
    let top = 0.08 // respecto a lo más alto del archivo, para que una grabación baja también se vea
    for (const value of peaks) if (value > top) top = value
    const part = Array.from({ length: 400 }, (_, i) => {
      const a = Math.floor((from + ((to - from) * i) / 400) * PEAKS)
      const b = Math.max(a + 1, Math.floor((from + ((to - from) * (i + 1)) / 400) * PEAKS))
      let most = 0
      for (let n = a; n < b; n++) most = Math.max(most, peaks[n] ?? 0)
      return most
    })
    return `M0 100${part.map((v, i) => `L${i} ${100 - Math.min(100, (v / top) * volume * 92)}`).join('')}L400 100Z`
  }, [peaks, from, to, volume])
  return <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 w-full" style={{ top: y, height, transform: reverse ? 'scaleX(-1)' : undefined }}><path d={path} fill="currentColor" opacity="0.55" /></svg>
})

export function Marker({ x, top = 0, label, onSeek, onRemove }) {
  return (
    <button type="button" data-block aria-label={label} title={`${label} (clic derecho para quitarlo)`} onPointerDown={(e) => { e.stopPropagation(); if (!e.button) onSeek() }} onContextMenu={(e) => { e.preventDefault(); onRemove() }} className="absolute z-20 -ml-[5px] h-3 w-2.5" style={{ left: x, top }}>
      <svg viewBox="0 0 10 12" className="h-full w-full"><path d="M1 1h8v6.5L5 11 1 7.5z" fill="#30d5c8" stroke="#0b0b0c" strokeWidth=".8" /></svg>
    </button>
  )
}

const speedLabel = (item) => (item.reverse ? '⏪ ' : '') + (item.curve ? 'Curva' : speedOf(item) !== 1 ? `${String(speedOf(item)).replace('.', ',')}×` : '')
const Name = ({ text, extra }) => <span className="absolute inset-x-0 top-0 flex gap-2 truncate px-1.5" style={{ height: NAME, lineHeight: `${NAME}px` }}><span className="truncate">{text}</span>{extra && <span className="opacity-75">{extra}</span>}</span>
const Words = ({ icon, children }) => { const Shape = icon; return <span className="flex items-center gap-1 px-1.5"><Shape aria-hidden="true" className="h-3 w-3 shrink-0 opacity-75" /><span className="truncate">{children}</span></span> }

/** Lo que pone dentro y cómo se llama cada tipo de elemento. */
function describe(item, list, info) {
  if (list === 'captions') return [`Subtítulo: ${captionText(item)}`, TINT.captions, captionText(item), Captions]
  if (list === 'texts' && isSticker(item)) return [`Pegatina: ${item.text}`, TINT.sticker, item.text, Smile]
  if (list === 'texts' && item.shape === 'doodle') { const { label } = doodleOf(item); return [`Dibujo: ${label}`, TINT.sticker, item.text ? `${label}: ${item.text}` : label, Shapes] }
  if (list === 'texts' && item.shape) return [`Forma: ${shapeOf(item.shape).label}`, TINT.sticker, shapeOf(item.shape).label, Shapes]
  if (list === 'texts') return [`Texto: ${item.text}`, TINT.texts, item.text || 'Texto', Type]
  if (list === 'effects' && item.type === 'zone') return [item.look === 'lens' ? 'Lupa' : 'Zona tapada', TINT.adjust, { blur: 'Zona desenfocada', pixel: 'Zona pixelada', solid: 'Zona cubierta', lens: 'Lupa' }[item.look] ?? 'Zona tapada', EyeOff]
  if (list === 'effects' && item.type === 'adjust') return ['Capa de ajuste', TINT.adjust, 'Ajuste', SlidersHorizontal]
  if (list === 'effects') return [`${item.type === 'filter' ? 'Filtro' : 'Efecto'}: ${effectLabel(item)}`, item.type === 'filter' ? TINT.filter : TINT.effects, effectLabel(item), item.type === 'filter' ? WandSparkles : Sparkles]
  if (list === 'audio') return [`Audio: ${info.name}`, TINT.audio]
  if (info.kind === 'nest') return [`Subproyecto: ${info.name}`, TINT.nest]
  if (list === 'clips') return [`Clip: ${info.name}`, TINT.clips]
  return [`Encima: ${info.name}`, info.kind === 'image' ? TINT.image : TINT.overlays]
}

function Film({ item, list, info, all, lost, length, height, px, overlap, seen0, seen1 }) {
  const wave = list === 'clips' && !item.hold ? 16 : 0
  const film = height - wave
  const sound = { media: item.media, kind: info.kind, from: item.in, to: item.out, reverse: item.reverse, volume: item.volume * (item.gain ?? 1) }
  const extra = info.kind === 'image' ? list === 'clips' && 'Foto' : item.hold ? 'Congelado' : speedLabel(item)
  if (info.kind === 'nest') {
    // Arriba, lo que se ve; abajo, una raya por elemento. Si dentro no hay imagen, solo las rayas.
    const seen = info.project.clips.length + info.project.overlays.length > 0
    const bars = seen ? Math.round(height * 0.2) : height - NAME
    return <>{seen && <NestStrip info={info} all={all} item={item} length={length} px={px} height={height - NAME - bars} seen0={seen0} seen1={seen1} />}<Inside project={info.project} item={item} px={(length * px) / Math.max(0.01, item.out - item.in)} top={height - bars} height={bars} /><Name text={info.name} extra={speedLabel(item)} />{overlap > 0 && <span className="absolute inset-y-0 left-0 bg-[#fff]/25" style={{ width: overlap * px }} />}</>
  }
  if (list === 'audio') return <><Wave key={`Wave-${lost}`} {...sound} top={NAME} height={height - NAME} /><Name text={info.name} extra={extra} /></>
  return (
    <>
      {info.kind === 'image' ? <Still key={`Still-${lost}`} media={item.media} height={film} /> : <Strip key={`Strip-${lost}`} reverse={item.reverse} media={item.media} info={info} height={film} from={item.in} width={length * px} px={px} speed={item.hold ? 0 : (item.out - item.in) / lengthOf(item)} seen0={seen0} seen1={seen1} />}
      {wave > 0 && <Wave key={`Wave-${lost}`} {...sound} top={film} height={wave} />}
      {lost && <span className="absolute inset-0 bg-red-500/50" />}
      {(lost || extra || item.fx) && length * px > 30 && <span className="absolute bottom-1 left-1 flex max-w-[calc(100%-8px)] items-center gap-1 truncate rounded bg-black/65 px-1.5 text-[10px] leading-4" style={{ bottom: wave + 4 }}>{item.fx && <Sparkles aria-label="Con efectos" className="h-2.5 w-2.5" />}{lost ? 'Falta' : extra}</span>}
      {overlap > 0 && <span className="absolute inset-y-0 left-0 bg-[#fff]/25" style={{ width: overlap * px }} />}
    </>
  )
}

/** Lo que lleva dentro un subproyecto, en pequeño: una raya por elemento, cada tipo en su fila. */
const Inside = memo(function Inside({ project, item, px, top, height }) {
  const rows = ['captions', 'texts', 'effects', 'overlays', 'clips', 'audio'].filter((l) => project[l].length)
  const each = Math.min(9, (height - 3) / Math.max(1, rows.length))
  return (
    <span aria-hidden="true" className="absolute inset-x-0 overflow-hidden" style={{ top: top + 2, height: height - 2 }}>
      {rows.flatMap((list, row) => project[list].slice(0, 80).map((i) => <span key={i.id} className="absolute rounded-[2px] bg-[#fff]/45" style={{ left: (i.at - item.in) * px, width: Math.max(2, lengthOf(i) * px - 1), top: row * each, height: Math.max(1, each - 2) }} />))}
    </span>
  )
})

/** Un elemento de la línea de tiempo. `on`: { begin, move, finish, ask, seek, select, open, edit, end }. */
export default memo(function Block({ on, item, list, info, start, length, left, width, top, height, px, chosen, alone, cutting, locked, hidden, dx, dy, ...film }) {
  const lifted = dx !== null
  const handlers = (mode) => ({ onPointerDown: (e) => on.begin(e, item, list, mode), onPointerMove: on.move, onPointerUp: on.finish, onPointerCancel: on.finish })
  const [label, tint, words, icon] = describe(item, list, info)
  const still = info?.kind === 'image' || Boolean(item.hold)
  return (
    <div data-block className={`absolute ${lifted ? 'z-20 opacity-80' : chosen ? 'z-10' : ''} ${locked ? 'pointer-events-none opacity-60' : ''} ${hidden ? 'opacity-35' : ''}`} style={{ left, width, top, height, transform: lifted ? `translate(${dx}px, ${dy}px)` : undefined }}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={chosen}
        {...handlers('move')}
        onContextMenu={(e) => on.ask(e, item.id)}
        onDoubleClick={() => { if (info?.kind === 'nest') on.open(item.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { if (chosen && info?.kind === 'nest') on.open(item.id); else on.select([item.id]) } }}
        title={label}
        className={`relative block h-full w-full overflow-hidden rounded-md text-left text-[11px] text-[#fff] ${tint} ${chosen ? 'touch-none' : 'touch-manipulation'} ${cutting ? 'cursor-crosshair' : ''}`}
      >
        {words !== undefined ? <Words icon={icon}>{words}</Words> : <Film item={item} list={list} info={info} length={length} height={height} px={px} {...film} />}
      </button>
      {list !== 'captions' && list !== 'effects' && <Fades item={item} list={list} length={length} px={px} height={height} wave={list === 'clips' && !still && info?.kind !== 'nest' ? 16 : 0} sound={list !== 'texts' && !still} handles={chosen && alone && !cutting && !lifted} edit={on.edit} onEnd={on.end} />}
      {chosen && (
        <>
          <span className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-inset ring-[#ffd60a]" />
          {!cutting && alone && ['in', 'out'].map((edge) => (
            <span key={edge} {...handlers(edge)} className={`absolute inset-y-0 flex w-2.5 cursor-ew-resize touch-none items-center justify-center max-lg:w-6 ${edge === 'in' ? 'left-0 rounded-l-md' : 'right-0 rounded-r-md'} bg-[#ffd60a]`}>
              <span className="h-3 w-0.5 bg-black/60" />
            </span>
          ))}
        </>
      )}
      {chosen && item.keys && keyTimes(item).map((t) => { const at = item.in !== undefined && !item.hold ? offsetOf(item, t) : t; return at >= -0.001 && at <= length + 0.001 && <span key={t} aria-hidden="true" className="pointer-events-none absolute bottom-1 z-10 h-2 w-2 -translate-x-1/2 rotate-45 border border-black/50 bg-[#fff]" style={{ left: at * px }} /> })}
      {markersOf({ clip: item, start, end: start + length }).map((t) => <Marker key={t} x={(t - start) * px} top={2} label={`Marcador del clip en ${minutes(t)}`} onSeek={() => on.seek(t)} onRemove={() => on.edit((p) => toggleMarker(p, t, item.id))} />)}
    </div>
  )
})
