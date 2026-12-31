import { useEffect, useRef } from 'react'
import { Color, Group, Prop, Row, Spot } from './controls'
import { DOODLES, doodleOf, drawDoodle, lookOf, LOOKS, newDoodle, styleFor } from './doodles'
import { FontPicker } from './TextPanel'
import { loadFont } from './fonts'
import { FIELD, SECONDARY } from './kit'

/** Muestra de un dibujo. Se mueve al pasar por encima. */
function Sample({ item, drawing }) {
  const ref = useRef(null)
  const key = JSON.stringify(drawing ?? {})
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const all = { ...item, duration: item.duration ?? 3, drawing, size: Math.min(0.92, 0.92 / (item.tall ?? 1)) }
    const paint = (t) => { ctx.clearRect(0, 0, 128, 128); ctx.save(); ctx.translate(64, 64); drawDoodle(ctx, 128, all, t); ctx.restore() }
    let frame = 0
    let alive = true
    const rest = () => { cancelAnimationFrame(frame); if (alive) paint(all.duration * 0.62) }
    const play = () => { const from = performance.now(); const step = () => { paint(((performance.now() - from) / 1000) % all.duration); frame = requestAnimationFrame(step) }; cancelAnimationFrame(frame); step() }
    loadFont(styleFor(drawing).font).then(rest)
    const button = canvas.closest('button')
    button?.addEventListener('pointerenter', play)
    button?.addEventListener('pointerleave', rest)
    return () => { alive = false; cancelAnimationFrame(frame); button?.removeEventListener('pointerenter', play); button?.removeEventListener('pointerleave', rest) }
  }, [item, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={128} height={128} className="block aspect-square w-full rounded-md bg-[#6b6b70]" />
}
const ITEMS = new Map(DOODLES.map((d) => [d.id, newDoodle(d.id)]))

/** Estilo de todos los dibujos del vídeo. */
export function DrawingStyle({ drawing, onChange, endGroup }) {
  const style = styleFor(drawing)
  const set = (values, key) => onChange({ ...drawing, look: style.id, ...values }, key)
  return (
    <div className="space-y-1.5">
      <Row label="Estilo"><select aria-label="Estilo de los dibujos" value={style.id} onChange={(e) => onChange({ look: e.target.value })} className={FIELD}>{LOOKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></Row>
      <Row label="Colores">
        <span className="flex items-center gap-1.5">
          {[['main', 'Color principal'], ['ink', 'Color oscuro'], ['paper', 'Color claro'], ['accent', 'Color de detalle']].map(([id, label]) => <Color key={id} label={label} value={style[id]} onChange={(v) => set({ [id]: v }, `drawing-${id}`)} onEnd={endGroup} />)}
          {Object.keys(drawing ?? {}).length > 1 && <button type="button" onClick={() => onChange({ look: style.id })} className="text-xs text-muted-foreground hover:text-foreground">Los suyos</button>}
        </span>
      </Row>
      <Row label="Letra"><FontPicker value={style.font} onChange={(font) => set({ font: font === lookOf(style.id).font ? undefined : font })} /></Row>
    </div>
  )
}

/** Los dibujos para elegir, con los inventados para este vídeo delante. */
export function DoodleGrid({ drawing, own = [], onPick, onOwn, extra = () => ({}) }) {
  const card = (key, label, item, props) => <button key={key} type="button" aria-label={`Dibujo: ${label}`} {...props} className="text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded hover:ring-2 hover:ring-primary"><Sample item={item} drawing={drawing} /></span><span className="block truncate">{label}</span></button>
  const grid = 'grid grid-cols-[repeat(auto-fill,minmax(4.6rem,1fr))] gap-2'
  return (
    <div className="space-y-3">
      {own.length > 0 && <section><h3 className="pb-1 text-xs text-muted-foreground">Hechos para este vídeo</h3><div className={grid}>{own.map((item) => card(item.id, item.name ?? 'Dibujo', item, { onClick: () => onOwn(item) }))}</div></section>}
      {[...new Set(DOODLES.map((d) => d.group))].map((group) => <section key={group}><h3 className="pb-1 text-xs text-muted-foreground">{group}</h3><div className={grid}>{DOODLES.filter((d) => d.group === group).map(({ id, label }) => card(id, label, ITEMS.get(id), { ...extra(id), onClick: () => onPick(id) }))}</div></section>)}
    </div>
  )
}

/** Ajustes de un dibujo. */
export default function DoodlePanel({ item, set, context, drawing, onDrawing, endGroup }) {
  const { hint, label } = doodleOf(item)
  const writes = hint ?? (item.parts?.some((p) => p.usar) ? 'Lo que lleva escrito' : null)
  const style = styleFor(drawing, item.inks)
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{label}</p>
      {writes && <label className="block"><span className="mb-1 block text-xs text-muted-foreground">{writes}</span><input aria-label="Texto del dibujo" value={item.text} maxLength={40} onChange={(e) => set({ text: e.target.value }, 'text')} onBlur={endGroup} className={FIELD} /></label>}
      <Group title="Transformar">
        <Prop context={context} prop="size" label="Tamaño" min={0.02} max={2} step={0.005} digits={1} />
        <Spot context={context} />
        <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
        <Prop context={context} prop="opacity" label="Opacidad" rest={1} />
      </Group>
      <Group title="Colores solo de este">
        <div className="flex items-center gap-1.5">
          {[['main', 'Principal, solo de este'], ['ink', 'Oscuro, solo de este'], ['paper', 'Claro, solo de este'], ['accent', 'Detalle, solo de este']].map(([id, name]) => <Color key={id} label={name} value={style[id]} onChange={(v) => set({ inks: { ...item.inks, [id]: v } }, 'inks')} onEnd={endGroup} />)}
          {item.inks && <button type="button" onClick={() => set({ inks: undefined })} className={`ml-auto ${SECONDARY}`}>Los del vídeo</button>}
        </div>
      </Group>
      <Group title="Estilo de todos los dibujos del vídeo"><DrawingStyle drawing={drawing} onChange={onDrawing} endGroup={endGroup} /></Group>
    </div>
  )
}
