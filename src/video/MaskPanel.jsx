import { useState } from 'react'
import { Ban, Brush, Expand, PanelLeftOpen, CircleDot } from 'lucide-react'
import { Actions, Group, Prop, Slider, Toggle } from './controls'
import { PRIMARY, Segmented } from './kit'
import { frameOf } from './frame'
import { keyTime } from './keys'
import { SECONDARY } from './kit'
import { maskPath, MASKS, newMask, noMask, REVEALS } from './mask'
import { FORMATS, placeOf, update } from './model'
import { followMask } from './zone'

const ICONS = { slide: PanelLeftOpen, open: Expand, iris: CircleDot }
function Shape({ id }) {
  const paint = (canvas) => {
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, 72, 54)
    ctx.fillStyle = '#3a3a3c'
    ctx.fillRect(0, 0, 72, 54)
    ctx.translate(36, 27)
    ctx.fillStyle = '#fff'
    ctx.fill(maskPath(newMask(id, 0.75), { w: 72, h: 54 }))
  }
  return <canvas ref={paint} width={72} height={54} className="block w-full rounded" />
}

/** Máscara de un clip o una capa. */
export default function MaskPanel({ item, context, set, endGroup, brush, onBrush }) {
  const { project, clock, edit } = context
  const [said, setSaid] = useState('')
  const [working, setWorking] = useState(false)
  const [seconds, setSeconds] = useState(0.35)
  const place = placeOf(project, item.id)
  const [a, b] = FORMATS[project.format]
  const ratio = () => { const box = frameOf(project, item.id, place.start + 0.01); return box ? (box.h * b) / (box.w * a) : b / a }
  const free = item.mask === 'free'
  const PAINT = { mask: true, size: 0.08 }
  function choose(id) {
    if (id === item.mask) return
    // Lo pintado va medido de otra manera: al pasar al pincel o salir de él se empieza de cero.
    set(item.mask && !free && id !== 'free' ? { mask: id } : { maskStrokes: undefined, maskBase: undefined, ...newMask(id, ratio()) })
    onBrush(id === 'free' ? PAINT : null)
  }
  async function follow() {
    setWorking(true)
    try {
      const [next, lost] = await followMask(project, item.id, clock.get(), (p) => setSaid(`Siguiendo… ${Math.round(p * 100)} %`))
      const { keys } = placeOf(next, item.id).clip
      edit((p) => update(p, item.id, { keys }))
      setSaid(lost === null ? 'Listo. Repásalo.' : `Se pierde en ${lost.toFixed(1).replace('.', ',')} s. Desde ahí, muévela tú con fotogramas clave.`)
    } catch (e) {
      console.error('Máscara:', e)
      setSaid(e.message || 'No se ha podido seguir.')
    } finally { setWorking(false) }
  }
  const endless = MASKS.find((m) => m.id === item.mask)?.endless
  function reveal({ values, keys }) {
    const proportion = ratio()
    const [from, to] = [place.start, Math.min(place.end - 0.02, place.start + seconds)].map((t) => keyTime(place, t))
    edit((p) => { const clean = noMask(placeOf(p, item.id).clip); const next = { ...values, maskTall: values.maskTall ?? proportion, keys: { ...clean.keys, ...keys(from, to, proportion) } }; for (const list of Object.values(next.keys)) list.sort((x, y) => x[0] - y[0]); return update(p, item.id, next) })
  }
  return (
    <div className="space-y-3">
      <Group title="Forma">
        <div className="grid grid-cols-4 gap-1.5">
          <button type="button" aria-label="Sin máscara" aria-pressed={!item.mask} onClick={() => edit((p) => { const clean = noMask(item); return update(p, item.id, { ...Object.fromEntries(Object.keys(item).filter((k) => k.startsWith('mask')).map((k) => [k, undefined])), keys: clean.keys }) })} className={`flex aspect-[4/3] items-center justify-center rounded bg-background text-muted-foreground ${item.mask ? '' : 'ring-2 ring-link'}`}><Ban className="h-5 w-5" /></button>
          {MASKS.map(({ id, label }) => <button key={id} type="button" title={label} aria-label={`Máscara: ${label}`} aria-pressed={item.mask === id} onClick={() => choose(id)} className={`overflow-hidden rounded ${item.mask === id ? 'ring-2 ring-link' : 'hover:ring-2 hover:ring-primary'}`}>{id === 'free' ? <span className="flex aspect-[4/3] items-center justify-center bg-[#3a3a3c] text-[#fff]"><Brush className="h-5 w-5" /></span> : <Shape id={id} />}</button>)}
        </div>
      </Group>
      {free && (
        <Group title="Pincel">
          {brush ? (
            <>
              <Segmented label="Pincel" options={[{ id: 'paint', label: 'Pintar' }, { id: 'fill', label: 'Contorno' }, { id: 'erase', label: 'Borrar' }]} value={brush.erase ? 'erase' : brush.fill ? 'fill' : 'paint'} onChange={(v) => onBrush({ ...brush, erase: v === 'erase' || undefined, fill: v === 'fill' || undefined })} />
              {!brush.fill && <Slider label="Grosor" value={brush.size} min={0.01} max={0.5} onChange={(size) => onBrush({ ...brush, size })} />}
              <p className="text-[11px] text-muted-foreground">{brush.fill ? 'Rodea lo que quieres dejar: al soltar se rellena.' : 'Pinta sobre el vídeo lo que quieres dejar. En azul, lo que se queda.'}</p>
              <button type="button" onClick={() => onBrush(null)} className={`mt-1 w-full ${PRIMARY}`}>Listo</button>
            </>
          ) : <button type="button" onClick={() => onBrush(PAINT)} className={`w-full ${SECONDARY}`}>{item.maskStrokes?.length ? 'Seguir pintando' : 'Pintar'}</button>}
          {item.maskStrokes?.length > 0 && <button type="button" onClick={() => { set({ ...newMask('free', ratio()), keys: noMask(item).keys }); onBrush(PAINT) }} className={`mt-1 w-full ${SECONDARY}`}>Empezar de nuevo</button>}
        </Group>
      )}
      {item.mask && !(free && (brush || !item.maskStrokes?.length)) && (
        <Group title="Ajustes de la máscara">
          <Prop context={context} prop="maskX" label="Horizontal" min={-0.5} max={1.5} step={0.005} digits={1} rest={0.5} />
          <Prop context={context} prop="maskY" label="Vertical" min={-0.5} max={1.5} step={0.005} digits={1} rest={0.5} />
          {item.mask !== 'side' && <Prop context={context} prop="maskSize" label={item.mask === 'band' ? 'Tamaño' : 'Ancho'} min={0} max={2} step={0.005} digits={1} />}
          {!endless && <Prop context={context} prop="maskTall" label="Alto" min={0.02} max={4} step={0.01} />}
          <Prop context={context} prop="maskAngle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
          <Prop context={context} prop="maskSoft" label="Difuminar" rest={0} />
          {item.mask === 'rect' && <Slider label="Esquinas" rest={0} value={item.maskRound ?? 0} max={0.5} onChange={(v) => set({ maskRound: v || undefined }, 'maskRound')} onEnd={endGroup} />}
          <Toggle label="Al revés" checked={Boolean(item.maskInvert)} onChange={(on) => set({ maskInvert: on || undefined })} />
          {!endless && !item.hold && <button type="button" disabled={working} title="Ponla sobre lo que tenga que seguir, en un momento en que se vea bien" onClick={follow} className={`mt-1 w-full ${SECONDARY}`}>Que siga lo que hay dentro</button>}
          {said && <p role="status" className="pt-1 text-xs text-muted-foreground">{said}</p>}
        </Group>
      )}
      <Group title="Entrar con una máscara">
        <Slider label="Duración" value={seconds} min={0.1} max={2} step={0.05} scale={1} digits={2} suffix="s" onChange={setSeconds} />
        <Actions items={REVEALS.map((r) => ({ icon: ICONS[r.id], label: r.label, run: () => reveal(r) }))} />
      </Group>
    </div>
  )
}
