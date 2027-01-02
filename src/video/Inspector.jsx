import { canCutPhotos } from './matte'
import Scopes from './Scopes'
import { useState } from 'react'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Ban, BetweenHorizontalStart, Clapperboard, FlipHorizontal2, FolderOpen, Layers, Pipette, Replace, Rewind, RotateCcw, RotateCw, ScanFace, Type } from 'lucide-react'
import { ANIMATIONS, animationsFor, LOOPS } from './animate'
import { autoColor, findScenes, followPeople, matchColor } from './assist'
import { CaptionStyle } from './CaptionsPanel'
import { ColorLook } from './ColorLook'
import EffectPanel from './EffectPanel'
import { Actions, Cell, Color, Group, Key, Num, Prop, Row, Slider, Toggle } from './controls'
import { FontPicker } from './TextPanel'
import { QUIET, FIELD, Icon, PRIMARY, SECONDARY, Segmented } from './kit'
import { PEAKS, preview, waveform } from './library'
import ShapePanel from './ShapePanel'
import DoodlePanel from './DoodlePanel'
import MaskPanel from './MaskPanel'
import CutPanel, { QuickCut } from './CutPanel'
import { isCrossing } from './crossing'
import { hushJoints } from './jointSound'
import { canSound } from './whoosh'
import { isSticker, BLENDS, captionText, cutSilences, detachAudio, joined, layout, newTransition, putTransition, rampJoint, resetPlace, splitAt, styleCaptions, toClip, toOverlay, TRANSITIONS, transitionOf, update, updateClips, writeCaption, voicesOf } from './model'
import { hearMusic, marksOf } from './beats'
import Punch from './Punch'
import { BANDS } from './sound'
import SpeedPanel from './SpeedPanel'
import FxPanel from './FxPanel'
import GradePanel from './GradePanel'
import { gainOf, markVoices } from './tasks'
import { minutes } from './useTime'
import TextPanel, { StickerPanel } from './TextPanel'
import Sample from './Sample'
import { LEVELS, useSteadyState } from './steady'
import { useProp } from './useProp'
import { frameOf } from './frame'

const FITS = [{ id: 'cover', label: 'Rellenar' }, { id: 'contain', label: 'Entero' }, { id: 'blur', label: 'Con fondo' }]
const TABS = {
  video: [['image', 'Vídeo'], ['sound', 'Audio'], ['speed', 'Velocidad'], ['motion', 'Animación'], ['fx', 'Efectos'], ['color', 'Ajuste']],
  image: [['image', 'Foto'], ['motion', 'Animación'], ['fx', 'Efectos'], ['color', 'Ajuste']],
  nest: [['image', 'Vídeo'], ['sound', 'Audio'], ['speed', 'Velocidad'], ['motion', 'Animación'], ['fx', 'Efectos'], ['color', 'Ajuste']],
  audio: [['sound', 'Básico'], ['speed', 'Velocidad']],
  text: [['image', 'Texto'], ['motion', 'Animación']],
  shape: [['image', 'Forma'], ['motion', 'Animación']],
  sticker: [['image', 'Pegatina'], ['motion', 'Animación']],
}
const GREEN = '#00b140'

/** Escala, posición y giro, con sus fotogramas clave. */
function Transform({ context, over, size }) {
  const [x, setX] = useProp(context, 'x')
  const [y, setY] = useProp(context, 'y')
  const [W, H] = size
  const zero = over ? 0.5 : 0
  /** Lleva un lado (-1 o 1) o el centro (0) al borde o al centro del fotograma. */
  function stick(axis, side) {
    const box = frameOf(context.project, context.id, context.clock.get())
    if (!box) return
    const turn = (box.angle * Math.PI) / 180
    const [w, h] = [box.w * W, box.h * H]
    // Lo que ocupa de verdad si está girado.
    const span = axis === 'x' ? (Math.abs(w * Math.cos(turn)) + Math.abs(h * Math.sin(turn))) / W : (Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn))) / H
    const set = axis === 'x' ? setX : setY
    set(zero + (side * (1 - span)) / 2)
    context.endGroup()
  }
  const reset = () => context.edit((p) => resetPlace(p, context.id, context.clock.get()))
  return (
    <>
      <Prop context={context} prop={over ? 'size' : 'zoom'} label="Escala" min={0.1} max={over ? 3 : 5} log rest={over ? undefined : 1} />
      <div className="flex items-center gap-1 py-[3px]">
        <span className="flex min-w-0 flex-1 gap-1.5"><Cell name="X"><Num label="Posición X" value={(x - zero) * W} onChange={(v) => setX(v / W + zero)} onEnd={context.endGroup} /></Cell><Cell name="Y"><Num label="Posición Y" value={(y - zero) * H} onChange={(v) => setY(v / H + zero)} onEnd={context.endGroup} /></Cell></span>
        <Key {...context} props={['x', 'y']} />
      </div>
      <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" rest={0} />
      <Prop context={context} prop="opacity" label="Opacidad" rest={1} />
      {over && <Row label="Fusión"><select aria-label="Modo de fusión" value={context.item.blend ?? ''} onChange={(e) => context.edit((p) => update(p, context.id, { blend: e.target.value || undefined }))} className={FIELD}>{BLENDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Row>}
      {context.item.keys && <Toggle label="Suavizar entre claves" checked={Boolean(context.item.ease)} onChange={(on) => context.edit((p) => update(p, context.id, { ease: on || undefined }))} />}
      <div className="mt-1 flex justify-between px-1">
        <Icon icon={AlignStartVertical} label="Pegar a la izquierda" onClick={() => stick('x', -1)} />
        <Icon icon={AlignCenterVertical} label="Centrar a lo ancho" onClick={() => stick('x', 0)} />
        <Icon icon={AlignEndVertical} label="Pegar a la derecha" onClick={() => stick('x', 1)} />
        <Icon icon={AlignStartHorizontal} label="Pegar arriba" onClick={() => stick('y', -1)} />
        <Icon icon={AlignCenterHorizontal} label="Centrar a lo alto" onClick={() => stick('y', 0)} />
        <Icon icon={AlignEndHorizontal} label="Pegar abajo" onClick={() => stick('y', 1)} />
        <Icon icon={RotateCcw} label="Volver a su sitio" onClick={reset} />
      </div>
    </>
  )
}

const NONE = 'flex aspect-video w-full items-center justify-center rounded bg-background text-muted-foreground'
function Motion({ item, set, endGroup, text }) {
  const [key, setKey] = useState('enter')
  const now = item[key]
  const looping = key === 'loop'
  return (
    <div className="space-y-3">
      <Segmented label="Animación" options={[{ id: 'enter', label: 'Entrada' }, { id: 'exit', label: 'Salida' }, { id: 'loop', label: 'Continua' }]} value={key} onChange={setKey} />
      {now && looping && <Slider label="Velocidad" log rest={1} value={now.speed ?? 1} min={0.2} max={3} step={0.1} scale={1} digits={1} suffix="×" onChange={(speed) => set({ loop: { ...now, speed } }, 'loop')} onEnd={endGroup} />}
      {now && !looping && <Slider label="Duración" value={now.duration} min={0.1} max={5} step={0.1} scale={1} digits={1} suffix="s" onChange={(duration) => set({ [key]: { ...now, duration } }, key)} onEnd={endGroup} />}
      <Toggle label="Stop motion" checked={Boolean(item.stop)} onChange={(on) => set({ stop: on ? 8 : undefined })} />
      {item.stop && <Slider label="Fotos por segundo" value={item.stop} min={2} max={15} step={1} scale={1} digits={0} rest={8} onChange={(stop) => set({ stop }, 'stop')} onEnd={endGroup} />}
      {[[null, [{ id: null, label: 'Ninguna' }]], ...animationsFor(looping ? LOOPS : ANIMATIONS, item.shape ? 'shape' : text ? 'text' : 'image')].map(([group, list]) => (
      <section key={group ?? 'none'}>
      {group && <h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">{group}</h3>}
      <div className="grid grid-cols-3 gap-2">
        {list.map(({ id, label }) => {
          const on = (now?.type ?? null) === id
          return (
            <button key={label} type="button" aria-pressed={on} onClick={() => set({ [key]: id && looping ? { type: id, speed: now?.speed ?? 1 } : id ? { type: id, duration: now?.duration ?? (ANIMATIONS.find((a) => a.id === id)?.group === 'Títulos' ? (id === 'type' ? 1.5 : 1) : id === 'neon' || id === 'reveal' ? 0.8 : 0.5) } : undefined })} className={`min-w-0 text-[11px] ${on ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}>
              <span className={`mb-1 block overflow-hidden rounded ${on ? 'ring-2 ring-link' : ''}`}>{id && !(id === 'type' && item.shape) ? <Sample key={key} text={text && !item.shape} {...{ [key]: id }} /> : <span className={NONE}>{id ? <Pencil className="h-5 w-5" /> : <Ban className="h-5 w-5" />}</span>}</span>
              <span className="block truncate">{id === 'type' && item.shape ? 'Dibujarse' : label}</span>
            </button>
          )
        })}
      </div>
      </section>
      ))}
    </div>
  )
}

const ARROWS = { left: '← Izquierda', right: '→ Derecha', up: '↑ Arriba', down: '↓ Abajo', in: 'Hacia dentro', out: 'Hacia fuera' }
/** La transición con el plano anterior. */
function Joint({ project, item, edit, endGroup, onSound }) {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const now = item.transition
  const type = now?.type ?? 'none'
  const { dirs } = transitionOf(type)
  const put = (values, key) => edit((p) => putTransition(p, item.id, values && { ...now, ...values }), key && `transition-${key}-${item.id}`)
  const sounds = project.audio.some((a) => a.joint === item.id)
  async function sound() {
    setBusy(true)
    setSaid('')
    try { await onSound([item.id]) } catch (e) { console.error('Sonido de la transición:', e); setSaid(e.message || 'No se ha podido poner el sonido.') } finally { setBusy(false) }
  }
  const groups = [...new Set(TRANSITIONS.slice(1).map((t) => t.group))]
  return (
    <>
      <select aria-label="Transición" value={type} onChange={(e) => edit((p) => putTransition(p, item.id, e.target.value === 'none' ? null : newTransition(e.target.value, now)))} className={FIELD}>
        <option value="none">Nada</option>
        {groups.map((g) => <optgroup key={g} label={g}>{TRANSITIONS.filter((t) => t.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}
      </select>
      {now && dirs && <Row label={dirs.includes('in') ? 'Sentido' : 'Va hacia'}><select aria-label="Dirección de la transición" value={now.dir ?? dirs[0]} onChange={(e) => put({ dir: e.target.value })} className={FIELD}>{dirs.map((d) => <option key={d} value={d}>{type === 'luma' ? { in: 'Primero lo claro', out: 'Primero lo oscuro' }[d] : ARROWS[d]}</option>)}</select></Row>}
      {now && <Slider label="Duración" value={now.duration} min={0.1} max={3} step={0.1} scale={1} digits={1} suffix="s" onChange={(duration) => put({ duration }, 'duration')} onEnd={endGroup} />}
      {now && isCrossing(type) && !['morph', 'dissolve', 'luma'].includes(type) && <Slider label="Intensidad" value={now.amount ?? 1} rest={1} min={0.3} max={2} step={0.05} scale={100} suffix="%" onChange={(amount) => put({ amount: amount === 1 ? undefined : amount }, 'amount')} onEnd={endGroup} />}
      {now && canSound(type) && (
        <div className="mt-1 flex gap-2">
          <button type="button" disabled={busy} title="Un sonido hecho a la medida de esta transición" onClick={sound} className={`flex-1 ${SECONDARY}`}>{busy ? 'Haciéndolo…' : sounds ? 'Rehacer el sonido' : 'Ponerle sonido'}</button>
          {sounds && <button type="button" onClick={() => edit((p) => hushJoints(p, [item.id]))} className={SECONDARY}>Quitarlo</button>}
        </div>
      )}
      {said && <p role="alert" className="mt-1 text-xs text-destructive">{said}</p>}
      <button type="button" title="Acelera el final del plano anterior y frena al empezar este" onClick={() => edit((p) => rampJoint(p, item.id))} className={`mt-1 w-full ${SECONDARY}`}>Rampa de velocidad en el corte</button>
    </>
  )
}

/** Un marcador en cada golpe de la música, contando desde el primero de un compás, o solo en los más fuertes. */
function Beats({ item, media, set }) {
  const [state, setState] = useState('')
  async function detect(every) {
    setState('Escuchando…')
    try {
      const heard = await hearMusic(await preview(item.media, media.kind))
      if (heard.beats.length < 4) throw new Error('No encuentro un ritmo claro.')
      set({ markers: every === 'fuertes' ? heard.hits.map((h) => h.at) : marksOf(heard, every) })
      setState('')
    } catch (e) {
      console.error('Ritmo:', e)
      setState(e.message)
    }
  }
  return (
    <Group title="Ritmo">
      <div className="flex gap-1.5">
        {[[1, 'Cada golpe'], [2, 'Cada 2'], [4, 'Cada 4'], ['fuertes', 'Fuertes']].map(([n, label]) => <button key={n} type="button" disabled={state === 'Escuchando…'} onClick={() => detect(n)} className={`flex-1 !px-1 ${SECONDARY}`}>{label}</button>)}
      </div>
      {state ? <p className="mt-1 text-xs text-muted-foreground" role="status">{state}</p> : item.markers?.length > 0 && <button type="button" onClick={() => set({ markers: undefined })} className="mt-1 h-7 text-xs text-muted-foreground hover:text-foreground">Quitar los marcadores</button>}
    </Group>
  )
}

/** Volumen, fundidos, normalizar y ruido. */
function Sound({ item, media, set, context, endGroup, children }) {
  const [state, setState] = useState('')
  async function normalize(on) {
    if (!on) { set({ gain: undefined }); return }
    setState('Midiendo…')
    try {
      set({ gain: await gainOf(context.project, item) })
      setState('')
    } catch (e) {
      console.error('Normalizar:', e)
      setState(e.message)
    }
  }
  return (
    <div className="space-y-2">
      <Prop context={context} prop="volume" label="Volumen" max={2} rest={1} />
      <Group title="Voz">
        <Toggle label="Voz de estudio" checked={Boolean(item.studio)} onChange={(on) => set({ studio: on ? 0.6 : undefined })} />
        {item.studio > 0 && <Slider label="Cuánto" value={item.studio} min={0.1} onChange={(studio) => set({ studio }, 'studio')} onEnd={endGroup} />}
        <Toggle label="Reducir ruido" checked={Boolean(item.denoise)} onChange={(on) => set({ denoise: on || undefined })} />
        <Toggle label="Normalizar" checked={Boolean(item.gain)} disabled={state === 'Midiendo…'} onChange={normalize}>{state && <span className="ml-2 text-muted-foreground">{state}</span>}</Toggle>
      </Group>
      <Group title="Ecualizador">{BANDS.map(([id, label]) => <Slider key={id} label={label} min={-12} max={12} step={0.5} scale={1} digits={1} rest={0} suffix="dB" value={item.eq?.[id] ?? 0} onChange={(v) => { const eq = { ...item.eq, [id]: v || undefined }; set({ eq: Object.values(eq).some(Boolean) ? eq : undefined }, `eq-${id}`) }} onEnd={endGroup} />)}</Group>
      <Slider label="Aparición" rest={0} value={item.fadeIn ?? 0} max={5} step={0.1} scale={1} digits={1} suffix="s" onChange={(v) => set({ fadeIn: v || undefined }, 'fadeIn')} onEnd={endGroup} />
      <Slider label="Desaparición" rest={0} value={item.fade ?? 0} max={5} step={0.1} scale={1} digits={1} suffix="s" onChange={(v) => set({ fade: v || undefined }, 'fade')} onEnd={endGroup} />
      {media.kind !== 'nest' && <Beats item={item} media={media} set={set} />}
      {children}
    </div>
  )
}

/** Igualar el color al de otro clip del montaje. */
function Match({ project, item, set }) {
  const [other, setOther] = useState('')
  const rest = [...layout(project).map((p) => p.clip), ...project.overlays].filter((c) => c.id !== item.id && project.media[c.media]?.kind === 'video')
  if (!rest.length) return null
  const chosen = rest.some((c) => c.id === other) ? other : rest[0].id
  return (
    <Group title="Igualar el color">
      <select aria-label="Clip de referencia" value={chosen} onChange={(e) => setOther(e.target.value)} className={FIELD}>{rest.map((c) => <option key={c.id} value={c.id}>{`${minutes(c.at)} · ${project.media[c.media].name}`}</option>)}</select>
      <Task label="Copiar su color" busy="Comparando…" run={async () => { set({ grade: await matchColor(project, item.id, chosen) }) }} />
    </Group>
  )
}

/** Botón que tarda un poco: mientras, lo dice; si falla, explica por qué. */
function Task({ label, busy, run }) {
  const [state, setState] = useState('')
  const working = state === busy
  async function start() {
    setState(busy)
    try { setState((await run()) ?? '') } catch (e) { console.error(`${label}:`, e); setState(e.message) }
  }
  return <div className="mt-2"><button type="button" disabled={working} onClick={start} className={`w-full ${SECONDARY}`}>{working ? busy : label}</button>{state && !working && <p role="status" className="mt-1 text-xs text-muted-foreground">{state}</p>}</div>
}

/** Esquinas, borde y sombra. */
function Edges({ item, set, endGroup }) {
  return (
    <Group title="Marco">
      <Slider label="Esquinas redondas" value={item.round ?? 0} max={0.5} scale={200} rest={0} onChange={(v) => set({ round: v || undefined }, 'round')} onEnd={endGroup} />
      <Slider label="Sombra" value={item.shade ?? 0} rest={0} onChange={(v) => set({ shade: v || undefined }, 'shade')} onEnd={endGroup} />
      <Toggle label="Contorno de pegatina" checked={Boolean(item.edge)} onChange={(on) => set({ edge: on ? { color: '#ffffff', width: 0.01 } : undefined, shade: on ? item.shade ?? 0.5 : item.shade })} />
      {item.edge && <div className="flex items-center gap-2"><Color label="Color del contorno" value={item.edge.color} onChange={(color) => set({ edge: { ...item.edge, color } }, 'edge')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Grosor" value={item.edge.width} min={0.002} max={0.04} step={0.001} digits={1} onChange={(width) => set({ edge: { ...item.edge, width } }, 'edge')} onEnd={endGroup} /></span><Toggle label="A tijera" checked={Boolean(item.edge.rough)} onChange={(rough) => set({ edge: { ...item.edge, rough: rough || undefined } })} /></div>}
      <Toggle label="Borde" checked={Boolean(item.border)} onChange={(on) => set({ border: on ? { color: '#ffffff', width: 0.012 } : undefined })} />
      {item.border && <div className="flex items-center gap-2"><Color label="Color del borde" value={item.border.color} onChange={(color) => set({ border: { ...item.border, color } }, 'border')} onEnd={endGroup} /><span className="min-w-0 flex-1"><Slider label="Grosor" value={item.border.width} min={0.002} max={0.06} step={0.001} scale={1000} suffix="" onChange={(width) => set({ border: { ...item.border, width } }, 'border')} onEnd={endGroup} /></span></div>}
    </Group>
  )
}

const SIDES = [['l', 'Izquierda'], ['r', 'Derecha'], ['t', 'Arriba'], ['b', 'Abajo']]
const WHOLE = { l: 0, t: 0, r: 0, b: 0 }
/** Quitar un trozo de cada lado. */
function Crop({ item, media, set, endGroup }) {
  const crop = item.crop ?? WHOLE
  const put = (next, key) => set({ crop: SIDES.some(([k]) => next[k] > 0.0005) ? next : undefined }, key)
  /** Recorta por igual los lados que sobran. */
  function shape(ratio) {
    const now = media.width / media.height
    const [x, y] = now > ratio ? [(1 - ratio / now) / 2, 0] : [0, (1 - now / ratio) / 2]
    put({ l: x, r: x, t: y, b: y })
  }
  return (
    <Group title="Recortar">
      <div className="mb-1 flex gap-1">{[['Entero', 0], ['16:9', 16 / 9], ['1:1', 1], ['4:5', 4 / 5], ['9:16', 9 / 16]].map(([label, ratio]) => <button key={label} type="button" aria-label={`Recortar: ${label}`} onClick={() => (ratio ? shape(ratio) : put(WHOLE))} className="h-7 min-w-0 flex-1 rounded-full bg-foreground/[.07] text-xs transition-colors hover:bg-foreground/[.15]">{label}</button>)}</div>
      {SIDES.map(([side, label]) => { const other = crop[{ l: 'r', r: 'l', t: 'b', b: 't' }[side]]; return <Slider key={side} label={label} rest={0} value={crop[side]} max={0.9} onChange={(v) => put({ ...crop, [side]: Math.min(v, 0.95 - other) }, 'crop')} onEnd={endGroup} /> })}
    </Group>
  )
}

/** Quitar temblor. */
function Steady({ item, set }) {
  const state = useSteadyState(item.media)
  return (
    <Group title="Estabilizar">
      <Toggle label="Quitar el temblor" checked={Boolean(item.stable)} onChange={(on) => set({ stable: on ? 'mid' : undefined })}>
        {item.stable && state !== undefined && <span role="status" className="ml-2 text-muted-foreground">{state instanceof Error ? state.message : `Midiendo… ${Math.round(state * 100)} %`}</span>}
      </Toggle>
      {item.stable && <Segmented label="Nivel" options={LEVELS} value={item.stable} onChange={(stable) => set({ stable })} />}
    </Group>
  )
}

/** Quitar el fondo: solo, con la brocha o por su color. */
function Cutout({ photo, id, item, set, edit, endGroup, brush, onBrush, picking, onColor }) {
  return (
    <>
      <CutPanel id={id} item={item} set={set} edit={edit} picking={picking} onColor={onColor} />
      {!photo && !item.matte && !picking.pick && <QuickCut item={item} set={set} />}
      {!photo && !item.matte && !picking.pick && <Brushes item={item} set={set} brush={brush} onBrush={onBrush} />}
      {!picking.pick && <Chroma item={item} set={set} endGroup={endGroup} />}
    </>
  )
}
function Brushes({ item, set, brush, onBrush }) {
  return (
      <Group title="Brocha">
        <Segmented label="Brocha" options={[{ id: 'off', label: 'Ninguna' }, { id: 'erase', label: 'Quitar' }, { id: 'keep', label: 'Conservar' }]} value={brush ? (brush.erase ? 'erase' : 'keep') : 'off'} onChange={(mode) => onBrush(mode === 'off' ? null : { size: 0.08, ...brush, erase: mode === 'erase' })} />
        {brush && <Slider label="Tamaño" value={brush.size} min={0.01} max={0.4} onChange={(size) => onBrush({ ...brush, size })} />}
        {item.brush && <button type="button" onClick={() => set({ brush: undefined })} className={`mt-1 w-full ${SECONDARY}`}>Borrar lo pintado</button>}
      </Group>
  )
}

/** Quitar el fondo por su color. */
function Chroma({ item, set, endGroup }) {
  const chroma = item.chroma
  async function sample() {
    try {
      const { sRGBHex } = await new window.EyeDropper().open()
      set({ chroma: { range: 0.12, soft: 0.08, ...chroma, color: sRGBHex } })
    } catch { /* cancelado */ }
  }
  return (
    <Group title="Croma">
      <Toggle label="Quitar un color" checked={Boolean(chroma)} onChange={(on) => set({ chroma: on ? { color: GREEN, range: 0.12, soft: 0.08 } : undefined })} />
      {chroma && (
        <>
          <div className="flex min-h-9 items-center gap-2">
            <span className="flex-1 pl-3 text-[13px] text-foreground-secondary">Color</span>
            <Color label="Color que se quita" value={chroma.color} onChange={(color) => set({ chroma: { ...chroma, color } }, 'chroma')} onEnd={endGroup} />
            {window.EyeDropper && <button type="button" onClick={sample} className={`flex items-center gap-1.5 ${SECONDARY}`}><Pipette className="h-3.5 w-3.5" />Coger del vídeo</button>}
          </div>
          <Slider label="Intensidad" value={chroma.range} min={0.01} max={0.5} onChange={(range) => set({ chroma: { ...chroma, range } }, 'chroma')} onEnd={endGroup} />
          <Slider label="Suavidad" value={chroma.soft} min={0.01} max={0.4} onChange={(soft) => set({ chroma: { ...chroma, soft } }, 'chroma')} onEnd={endGroup} />
        </>
      )}
    </Group>
  )
}

/** Ajustes de lo que esté elegido. `section`: pestaña abierta. `luts`: archivos .cube disponibles. `size`: tamaño del fotograma al exportar. */
export default function Inspector({ project, found, edit, endGroup, clock, onSeek, size, section: wanted, onSection, luts, onLut, brush, onBrush, onSwap, onOpen, onUnwrap, reader, masking, onMasking, projectId, picking, onJointSound, onStick, focus }) {
  const { list, index, item } = found
  const [busy, setBusy] = useState(false)
  const [part, setPart] = useState(masking ? 'mask' : picking.pick ? 'cutout' : 'basic')
  // Un punto de animación elegido en la línea de tiempo abre la parte donde está su ajuste.
  const [met, setMet] = useState(null)
  if (focus && focus !== met) { setMet(focus); setPart(focus.props.some((p) => p.startsWith('mask')) ? 'mask' : 'basic') }
  const [whose, setWhose] = useState('person') // color del recorte: de lo recortado o del fondo
  const set = (values, key = null) => edit((p) => update(p, item.id, values), key && `${key}-${item.id}`)

  if (list === 'captions') {
    return (
      <div className="space-y-3">
        <textarea key={captionText(item)} aria-label="Texto del subtítulo" rows={2} defaultValue={captionText(item)} onBlur={(e) => e.target.value.trim() !== captionText(item) && edit((p) => writeCaption(p, item.id, e.target.value))} className={`${FIELD} !h-auto resize-none py-2`} />
        <Slider label="Duración" value={item.duration} min={0.2} max={10} step={0.1} scale={1} digits={1} suffix="s" onChange={(duration) => set({ duration }, 'duration')} onEnd={endGroup} />
        <FontPicker value={project.captionStyle.font} onChange={(font) => edit((p) => styleCaptions(p, { font }))} />
        <CaptionStyle style={project.captionStyle} edit={edit} endGroup={endGroup} />
      </div>
    )
  }

  const context = { project, item, id: item.id, clock, edit, endGroup, onSeek }
  if (list === 'effects') return <EffectPanel key={item.id} context={context} item={item} set={set} endGroup={endGroup} luts={luts} onLut={onLut} />

  const media = project.media[item.media]
  const over = list === 'overlays'
  const tabs = TABS[list === 'texts' ? (item.shape ? 'shape' : isSticker(item) ? 'sticker' : 'text') : list === 'audio' ? 'audio' : media.kind].filter(([id]) => !item.hold || media.kind === 'image' || (id !== 'sound' && id !== 'speed'))
  const section = tabs.some(([id]) => id === wanted) ? wanted : tabs[0][0]
  const moving = media?.kind === 'video' && !item.hold
  const nested = media?.kind === 'nest'

  async function removeSilences() {
    setBusy(true)
    try {
      const peaks = await waveform(item.media, media.kind)
      edit((p) => cutSilences(p, item.id, peaks, PEAKS))
    } catch (e) {
      console.error('Silencios:', e)
    } finally {
      setBusy(false)
    }
  }
  const apart = Boolean(item.matte && item.person)
  const mine = apart && whose === 'person'
  const shown = mine ? { ...item, color: undefined, filter: undefined, lut: undefined, grade: undefined, ...item.person } : item
  const tone = mine ? (values, key) => set({ person: { ...item.person, ...values } }, key && `person-${key}`) : set

  return (
    <div className="space-y-3">
      <div role="tablist" className="sticky -top-3 z-20 -mx-3 -mt-3 flex h-11 overflow-x-auto border-b border-border bg-surface px-1.5 [scrollbar-width:none]">
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => { onSection(id); onBrush(null); picking.stop() }} className={`-mb-px shrink-0 border-b-2 ${tabs.length > 5 ? 'flex-1 px-1 text-xs' : 'px-2 text-[13px]'} ${section === id ? 'border-link font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>)}
      </div>

      {section === 'image' && list === 'texts' && <>{item.shape === 'doodle' ? <DoodlePanel item={item} set={set} context={context} endGroup={endGroup} drawing={project.drawing} onDrawing={(drawing, key) => edit((p) => ({ ...p, drawing }), key)} /> : item.shape ? <ShapePanel item={item} set={set} context={context} endGroup={endGroup} /> : isSticker(item) ? <StickerPanel item={item} set={set} context={context} /> : <TextPanel item={item} set={set} context={context} endGroup={endGroup} />}{reader && <Group title="Leer en voz alta">{reader}</Group>}<Toggle label="Detrás de las personas" checked={Boolean(item.behind)} onChange={(on) => set({ behind: on || undefined })} /></>}

      {nested && section === 'image' && (
        <div className="flex gap-2">
          <button type="button" onClick={() => onOpen(item.id)} className={`flex flex-1 items-center justify-center gap-1.5 ${PRIMARY}`}><FolderOpen className="h-4 w-4" strokeWidth={1.75} />Abrir</button>
          <button type="button" title="Deja lo de dentro suelto en el montaje" onClick={() => onUnwrap(item.id)} className={`flex-1 ${SECONDARY}`}>Deshacer</button>
        </div>
      )}
      {section === 'image' && media && <Segmented label="Vídeo" options={[{ id: 'basic', label: 'Básico' }, ...(media.kind === 'video' || (media.kind === 'image' && canCutPhotos) ? [{ id: 'cutout', label: 'Recortar' }] : []), { id: 'mask', label: 'Máscara' }]} value={part} onChange={(next) => { setPart(next); onBrush(null); picking.stop(); onMasking(next === 'mask' ? item.id : null) }} />}
      {section === 'image' && media && part === 'mask' && <MaskPanel brush={brush} onBrush={onBrush} item={item} set={set} endGroup={endGroup} context={context} />}
      {section === 'image' && (media?.kind === 'video' || (media?.kind === 'image' && canCutPhotos)) && part === 'cutout' && <Cutout photo={media.kind === 'image'} id={projectId} item={item} set={set} edit={edit} endGroup={endGroup} brush={brush} onBrush={onBrush} picking={picking} onColor={() => onSection('color')} />}

      {section === 'image' && list !== 'texts' && part === 'basic' && (
        <>
          <Group title="Transformar">
            <Transform context={context} over={over} size={size} />
            {!over && <div className="mt-2"><Segmented label="Encaje" options={FITS} value={item.fit ?? 'cover'} onChange={(fit) => set({ fit: fit === 'cover' ? undefined : fit })} /></div>}
            <Actions
              items={[
                { icon: RotateCw, label: 'Girar 90°', run: () => set({ turn: ((item.turn ?? 0) + 90) % 360 || undefined }) },
                { icon: FlipHorizontal2, label: 'Espejo', on: Boolean(item.flip), run: () => set({ flip: item.flip ? undefined : true }) },
                moving && { icon: Rewind, label: 'Marcha atrás', on: Boolean(item.reverse), run: () => set({ reverse: item.reverse ? undefined : true }) },
                !nested && { icon: Replace, label: 'Cambiar archivo', short: 'Cambiar', run: () => onSwap(item.id) },
                { icon: over ? BetweenHorizontalStart : Layers, label: over ? 'Pasar al montaje' : 'Poner encima', short: over ? 'Al montaje' : 'Encima', run: () => edit((p) => (over ? toClip : toOverlay)(p, item.id)) },
                moving && !over && { icon: ScanFace, label: 'Encuadrar a las personas', short: 'Encuadrar', busy: 'Buscando personas…', run: async () => { set(await followPeople(project, item)) } },
                moving && { icon: Clapperboard, label: 'Dividir por escenas', short: 'Escenas', busy: 'Buscando cambios de plano…', run: async () => { const cuts = await findScenes(item.media, item.in, item.out); if (!cuts.length) return 'Es un solo plano.'; edit((p) => splitAt(p, item.id, cuts)); return null } },
              ]}
            />
          </Group>
          <Crop item={item} media={media} set={set} endGroup={endGroup} />
          <Edges item={item} set={set} endGroup={endGroup} />
          {media.kind === 'video' && !item.hold && <Steady item={item} set={set} />}
          {item.hold && !over && <Slider label="Duración" value={item.hold} min={0.2} max={30} step={0.1} scale={1} digits={1} suffix="s" onChange={(hold) => set({ hold }, 'hold')} onEnd={endGroup} />}
          {!over && (item.transition || joined(layout(project), index)) && (
            <Group title="Transición">
              <Joint project={project} item={item} onSound={onJointSound} edit={edit} endGroup={endGroup} />
            </Group>
          )}
        </>
      )}

      {section === 'sound' && (
        <Sound item={item} media={media} set={set} context={context} endGroup={endGroup}>
          {list === 'audio' && <Toggle label="Bajar cuando se habla" checked={Boolean(item.duck)} onChange={async (on) => { if (!on) { set({ duck: undefined }); return } const known = await markVoices(project); edit((p) => update({ ...p, media: { ...p.media, ...Object.fromEntries(Object.entries(known.media).filter(([id, m]) => m.talk && p.media[id])) } }, item.id, { duck: true })) }}>{item.duck && !voicesOf(project).length && <span className="ml-1 text-muted-foreground">· falta transcribir la voz</span>}</Toggle>}
          {list === 'clips' && !nested && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button type="button" onClick={() => edit((p) => detachAudio(p, item.id))} className={SECONDARY}>Separar audio</button>
              <button type="button" disabled={busy} onClick={removeSilences} className={SECONDARY}>{busy ? 'Escuchando…' : 'Quitar silencios'}</button>
            </div>
          )}
        </Sound>
      )}

      {section === 'speed' && <SpeedPanel item={item} nested={nested} video={list !== 'audio' && !nested} set={set} endGroup={endGroup} />}
      {section === 'motion' && <Punch project={project} item={item} list={list} edit={edit} />}
      {section === 'motion' && list !== 'clips' && onStick && (
        <Group title="Seguir algo">
          <button type="button" title="Un nombre que acompaña a una persona, una flecha sobre un coche…" onClick={() => onStick(item.id)} className={`w-full ${SECONDARY}`}>Señalar en el visor</button>
          {item.keys?.x && <button type="button" onClick={() => set({ keys: undefined })} className={`w-full ${QUIET}`}>Dejarlo quieto</button>}
        </Group>
      )}
      {section === 'motion' && <Slider label="Desenfoque de movimiento" value={item.trail ?? 0} rest={0} onChange={(v) => set({ trail: v || undefined }, 'trail')} onEnd={endGroup} />}
      {section === 'motion' && <Motion item={item} set={set} endGroup={endGroup} text={list === 'texts'} />}

      {section === 'fx' && <FxPanel item={item} set={set} endGroup={endGroup} />}

      {section === 'color' && (
        <>
          <Scopes />
          {apart && <Segmented label="De quién es el color" options={[{ id: 'person', label: 'Lo recortado' }, { id: 'back', label: 'El fondo' }]} value={whose} onChange={setWhose} />}
          <ColorLook item={shown} set={tone} endGroup={endGroup} lut={media.kind === 'video' || nested} luts={luts} onLut={(key, lut) => onLut(key, lut, mine)} action={!nested && <Task label="Color automático" busy="Mirando la imagen…" run={async () => { const color = await autoColor(project, item.id); tone({ color }) }} />} />
          <GradePanel key={mine ? 'person' : 'back'} item={shown} set={tone} endGroup={endGroup} />
          {!mine && <Match project={project} item={item} set={set} />}
          {!over && !apart && project.clips.length > 1 && <button type="button" onClick={() => edit((p) => updateClips(p, { color: item.color, filter: item.filter, lut: item.lut, grade: item.grade }))} className={`w-full ${SECONDARY}`}>Aplicar a todos</button>}
        </>
      )}
    </div>
  )
}
