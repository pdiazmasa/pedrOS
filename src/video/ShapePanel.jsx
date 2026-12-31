import { useEffect, useRef } from 'react'
import { Color, Group, Prop, Slider, Toggle, Spot } from './controls'
import { BORDER, drawShape, newShape, shapeOf, SHAPES } from './shapes'

const FILLED = SHAPES.filter((s) => !s.lines)
const MARKS = SHAPES.filter((s) => s.lines)

function Sample({ kind }) {
  const ref = useRef(null)
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    const item = newShape(kind)
    ctx.clearRect(0, 0, 96, 96)
    ctx.save()
    ctx.translate(48, 48)
    drawShape(ctx, 96, { ...item, size: Math.min(0.7, 0.7 / item.tall), tall: Math.max(item.tall, 0.1), ...(item.stroke && { stroke: { ...item.stroke, width: 0.055 } }) })
    ctx.restore()
  }, [kind])
  return <canvas ref={ref} width={96} height={96} className="block h-full w-full" />
}

/** Las formas para elegir. `extra(kind)`: propiedades de cada botón, como arrastrarlo. */
export function ShapeGrid({ onPick, extra = () => ({}), current }) {
  return (
    <div className="space-y-3">
      {[['Rellenas', FILLED, ''], ['Solo el contorno', FILLED.filter((s) => s.id !== 'line'), ':hollow'], ['Para señalar', MARKS, '']].map(([title, list, end]) => (
        <section key={title}>
          <h3 className="pb-1 text-xs text-muted-foreground">{title}</h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1">
            {list.map(({ id, label }) => <button key={id} type="button" title={label} aria-label={`Forma: ${label}${end ? ', contorno' : ''}`} aria-pressed={current === undefined ? undefined : current === id + end} {...extra(id + end)} onClick={() => onPick(id + end)} className={`aspect-square rounded p-1 hover:bg-surface-elevated ${current === id + end ? 'bg-foreground/[.16]' : ''}`}><Sample kind={id + end} /></button>)}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Ajustes de una forma. */
export default function ShapePanel({ item, set, context, endGroup }) {
  const { lines } = shapeOf(item.shape)
  const hollow = Boolean(lines || item.hollow)
  const edge = item.stroke ?? (hollow ? BORDER : null)
  const shadow = item.shadow
  return (
    <div className="space-y-3">
      <Group title="Color">
        {!lines && <Toggle label="Relleno" checked={!hollow} onChange={(on) => set(on ? { hollow: undefined } : { hollow: true, stroke: edge ?? { ...BORDER, color: item.color } })} />}
        {!hollow && <div className="flex items-center gap-2"><Color label="Color del relleno" value={item.color ?? '#ffffff'} onChange={(color) => set({ color }, 'color')} onEnd={endGroup} />{item.gradient && <Color label="Segundo color" value={item.gradient} onChange={(gradient) => set({ gradient }, 'gradient')} onEnd={endGroup} />}<span className="min-w-0 flex-1"><Toggle label="Degradado" checked={Boolean(item.gradient)} onChange={(on) => set({ gradient: on ? '#0a84ff' : undefined })} /></span></div>}
        {!hollow && <Toggle label="Borde" checked={Boolean(edge)} onChange={(on) => set({ stroke: on ? { ...BORDER, color: '#000000' } : undefined })} />}
        {edge && <div className="flex items-center gap-2"><Color label="Color del borde" value={edge.color} onChange={(color) => set({ stroke: { ...edge, color } }, 'stroke')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Grosor" value={edge.width} min={0.002} max={0.08} step={0.001} digits={1} onChange={(width) => set({ stroke: { ...edge, width } }, 'stroke')} onEnd={endGroup} /></span></div>}
        <Toggle label="Sombra" checked={Boolean(shadow)} onChange={(on) => set({ shadow: on ? { color: '#000000', blur: 0.3 } : undefined })} />
        {shadow && <div className="flex items-center gap-2"><Color label="Color de la sombra" value={shadow.color} onChange={(color) => set({ shadow: { ...shadow, color } }, 'shadow')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Difusa" value={shadow.blur} max={0.8} onChange={(blur) => set({ shadow: { ...shadow, blur } }, 'shadow')} onEnd={endGroup} /></span></div>}
      </Group>
      <Group title="Transformar">
        <Prop context={context} prop="size" label="Tamaño" min={0.02} max={2} step={0.005} digits={1} />
        <Slider label="Alto" rest={shapeOf(item.shape).tall ?? 1} value={item.tall ?? 1} min={0.01} max={3} step={0.01} onChange={(tall) => set({ tall }, 'tall')} onEnd={endGroup} />
        {item.shape === 'rect' && <Slider label="Esquinas" rest={0} value={item.round ?? 0} max={0.5} onChange={(round) => set({ round: round || undefined }, 'round')} onEnd={endGroup} />}
        <Spot context={context} />
        <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
        <Prop context={context} prop="opacity" label="Opacidad" rest={1} />
      </Group>
      <Group title="Cambiar por">
        <ShapeGrid current={item.shape + (item.hollow && !lines ? ':hollow' : '')} onPick={(kind) => { const next = newShape(kind); set({ shape: next.shape, hollow: next.hollow, ...(next.stroke && !item.stroke && { stroke: next.stroke }), ...(item.tall === (shapeOf(item.shape).tall ?? 1) && { tall: next.tall }) }) }} />
      </Group>
    </div>
  )
}
