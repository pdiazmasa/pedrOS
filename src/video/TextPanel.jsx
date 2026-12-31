import { STICKERS } from './stickers'
import { useEffect, useRef, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Blend, Bold, ChevronDown, Film, Italic, Star } from 'lucide-react'
import { Color, Group, Prop, Slider, Toggle, Spot } from './controls'
import { BASE, favorites, FONTS, loadFont, stack, systemFonts, TEXT_STYLES, toggleFavorite } from './fonts'
import { FIELD, Icon } from './kit'
import { drawText } from './render'

function FontRow({ name, chosen, starred, onChoose, onStar }) {
  const ref = useRef(null)
  const [ready, setReady] = useState(false)
  // Cada letra se carga cuando se ve.
  useEffect(() => {
    let alive = true
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); loadFont(name).then(() => alive && setReady(true)) } })
    observer.observe(ref.current)
    return () => { alive = false; observer.disconnect() }
  }, [name])
  return (
    <li ref={ref} className={`flex h-9 items-center rounded ${chosen ? 'bg-primary/25' : 'hover:bg-surface-elevated'}`}>
      <button type="button" aria-pressed={chosen} onClick={() => onChoose(name)} className="min-w-0 flex-1 truncate px-2 text-left text-base" style={{ fontFamily: ready ? stack(name) : undefined }}>{name}</button>
      <button type="button" aria-label={`${starred ? 'Quitar de' : 'Añadir a'} favoritas: ${name}`} aria-pressed={starred} onClick={() => onStar(name)} className={`p-2 ${starred ? 'text-[#ffd60a]' : 'text-muted-foreground/50 hover:text-foreground'}`}><Star className={`h-3.5 w-3.5 ${starred ? 'fill-current' : ''}`} /></button>
    </li>
  )
}

/** Elegir la letra: favoritas primero, luego las incluidas y las del ordenador. */
export function FontPicker({ value = BASE, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [stars, setStars] = useState(favorites)
  const [own, setOwn] = useState(null) // letras del ordenador
  const [failed, setFailed] = useState(false)
  const match = (n) => n.toLowerCase().includes(query.trim().toLowerCase())
  const list = [...new Set([...stars, ...FONTS, ...(own ?? [])])].filter(match)
  return (
    <div className="relative">
      <button type="button" aria-label="Letra" aria-expanded={open} onClick={() => setOpen(!open)} className={`${FIELD} flex items-center justify-between`}><span className="truncate" style={{ fontFamily: stack(value) }}>{value}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /></button>
      {open && (
        <div className="mt-1 rounded-md border border-border bg-background p-1.5">
          <input type="search" aria-label="Buscar letra" placeholder="Buscar letra" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} mb-1.5`} />
          <ul className="max-h-60 overflow-y-auto">{list.map((name) => <FontRow key={name} name={name} chosen={name === value} starred={stars.includes(name)} onChoose={onChange} onStar={(n) => setStars(toggleFavorite(n))} />)}</ul>
          {!own && window.queryLocalFonts && <button type="button" onClick={() => systemFonts().then(setOwn, () => setFailed(true))} className="mt-1 h-8 w-full rounded text-xs text-link hover:bg-surface-elevated">{failed ? 'Windows no ha dado permiso' : 'Añadir las letras de este ordenador'}</button>}
        </div>
      )}
    </div>
  )
}

/** Muestra de un estilo, dibujada como en el vídeo. */
export function StyleSample({ style, label }) {
  const ref = useRef(null)
  useEffect(() => {
    let alive = true
    loadFont(style.font).then(() => {
      if (!alive || !ref.current) return
      const ctx = ref.current.getContext('2d')
      ctx.clearRect(0, 0, 160, 90)
      drawText(ctx, 160, 90, { text: label, duration: 1, x: 0.5, y: 0.5, size: Math.min(0.36, 2.6 / label.length), ...style }, 0)
    })
    return () => { alive = false }
  }, [style, label])
  return <canvas ref={ref} width={160} height={90} className="block aspect-video w-full bg-[#3a3a3c]" />
}

/** Ajustes de una pegatina: qué dibujo es y cómo está puesta. */
export function StickerPanel({ item, set, context }) {
  return (
    <div className="space-y-3">
      <Group title="Transformar">
        <Prop context={context} prop="size" label="Tamaño" min={0.02} max={0.9} step={0.005} digits={1} />
        <Spot context={context} />
        <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
        <Prop context={context} prop="opacity" label="Opacidad" rest={1} />
      </Group>
      <Group title="Cambiar por">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))]">{STICKERS.map((s) => <button key={s} type="button" aria-label={`Pegatina ${s}`} aria-pressed={s === item.text} onClick={() => set({ text: s })} className={`aspect-square rounded text-xl leading-none hover:bg-surface-elevated ${s === item.text ? 'bg-foreground/[.16]' : ''}`}>{s}</button>)}</div>
      </Group>
    </div>
  )
}

/** Ajustes de un texto. */
export default function TextPanel({ item, set, context, endGroup }) {
  return (
    <div className="space-y-3">
      <textarea aria-label="Texto" rows={2} value={item.text} onFocus={(e) => e.target.value === 'Texto' && e.target.select()} onChange={(e) => set({ text: e.target.value }, 'text')} onBlur={endGroup} className={`${FIELD} !h-auto resize-none py-2`} />
      <FontPicker value={item.font} onChange={(font) => set({ font: font === BASE ? undefined : font })} />
      <div className="flex items-center gap-0.5">
        <Color label="Color" value={item.color ?? '#ffffff'} onChange={(color) => set({ color }, 'color')} onEnd={endGroup} />
        {item.gradient && <Color label="Segundo color" value={item.gradient} onChange={(gradient) => set({ gradient }, 'gradient')} onEnd={endGroup} />}
        <Icon icon={Blend} label="Degradado" active={Boolean(item.gradient)} onClick={() => set({ gradient: item.gradient ? undefined : '#ff2d95' })} />
        {item.window && <Color label="Fondo alrededor de las letras" value={item.window} onChange={(window) => set({ window }, 'window')} onEnd={endGroup} />}
        <Icon icon={Film} label="Vídeo dentro de las letras" active={Boolean(item.window)} onClick={() => set(item.window ? { window: undefined, ...(item.exit?.type === 'open' && { exit: undefined }) } : { window: '#000000', exit: item.exit ?? { type: 'open', duration: 0.7 } })} />
        <span className="w-1.5" />
        <Icon icon={Bold} label="Negrita" active={item.bold !== false} onClick={() => set({ bold: item.bold === false ? undefined : false })} />
        <Icon icon={Italic} label="Cursiva" active={Boolean(item.italic)} onClick={() => set({ italic: item.italic ? undefined : true })} />
        <span className="flex-1" />
        {[['left', AlignLeft, 'A la izquierda'], ['center', AlignCenter, 'Centrado'], ['right', AlignRight, 'A la derecha']].map(([id, icon, label]) => <Icon key={id} icon={icon} label={label} active={(item.align ?? 'center') === id} onClick={() => set({ align: id === 'center' ? undefined : id })} />)}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {TEXT_STYLES.map(({ id, label, values }) => <button key={id} type="button" aria-label={`Estilo ${label}`} title={label} onClick={() => set(values)} className="overflow-hidden rounded hover:ring-2 hover:ring-primary"><StyleSample style={values} label="Aa" /></button>)}
      </div>
      <Group title="Transformar">
        <Prop context={context} prop="size" label="Tamaño" min={0.02} max={0.6} step={0.005} digits={1} />
        <Spot context={context} />
        <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
        <Prop context={context} prop="opacity" label="Opacidad" rest={1} />
        <Slider label="Curva" value={item.bend ?? 0} min={-1} max={1} onChange={(v) => set({ bend: Math.abs(v) < 0.02 ? undefined : v }, 'bend')} onEnd={endGroup} />
        <Slider label="Entre letras" rest={0} value={item.spacing ?? 0} min={-0.1} max={0.6} onChange={(v) => set({ spacing: v || undefined }, 'spacing')} onEnd={endGroup} />
        <Slider label="Entre líneas" rest={1.2} value={item.line ?? 1.2} min={0.8} max={2.5} onChange={(line) => set({ line }, 'line')} onEnd={endGroup} />
      </Group>
      <Group title="Relieve">
        <Toggle label="Borde" checked={Boolean(item.stroke)} onChange={(on) => set({ stroke: on ? { color: '#000000', width: 0.16 } : undefined })} />
        {item.stroke && <div className="flex items-center gap-2"><Color label="Color del borde" value={item.stroke.color} onChange={(color) => set({ stroke: { ...item.stroke, color } }, 'stroke')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Grosor" value={item.stroke.width} min={0.02} max={0.4} onChange={(width) => set({ stroke: { ...item.stroke, width } }, 'stroke')} onEnd={endGroup} /></span></div>}
        <Toggle label="Fondo" checked={Boolean(item.box)} onChange={(on) => set({ box: on ? { color: '#000000', opacity: 0.72 } : undefined })} />
        {item.box && <div className="flex items-center gap-2"><Color label="Color del fondo" value={item.box.color} onChange={(color) => set({ box: { ...item.box, color } }, 'box')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Opacidad" value={item.box.opacity} onChange={(opacity) => set({ box: { ...item.box, opacity } }, 'box')} onEnd={endGroup} /></span></div>}
        <Toggle label="Sombra" checked={Boolean(item.shadow)} onChange={(on) => set({ shadow: on ? { color: '#000000', blur: 0.18 } : undefined })} />
        {item.shadow && <div className="flex items-center gap-2"><Color label="Color de la sombra" value={item.shadow.color} onChange={(color) => set({ shadow: { ...item.shadow, color } }, 'shadow')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Difusa" value={item.shadow.blur} max={0.8} onChange={(blur) => set({ shadow: { ...item.shadow, blur } }, 'shadow')} onEnd={endGroup} /></span></div>}
      </Group>
    </div>
  )
}
