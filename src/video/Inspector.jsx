import { useState } from 'react'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, FlipHorizontal2, Layers, Pipette, Ban, RotateCcw, RotateCw, Type } from 'lucide-react'
import { ANIMATIONS, LOOPS } from './animate'
import { autoColor, findScenes, followPeople } from './assist'
import { CaptionStyle } from './CaptionsPanel'
import { ColorLook } from './ColorLook'
import EffectPanel from './EffectPanel'
import { Color, Group, Key, Num, Prop, Slider, Toggle } from './controls'
import { FontPicker } from './TextPanel'
import { FIELD, Icon, SECONDARY, Segmented } from './kit'
import { PEAKS, preview, waveform } from './library'
import { BLENDS, captionText, cutSilences, detachAudio, joined, layout, putTransition, setAt, splitAt, styleCaptions, toClip, toOverlay, TRANSITION, TRANSITIONS, update, updateClips, writeCaption } from './model'
import { findBeats } from './beats'
import { normalizeGain, VOICES } from './sound'
import SpeedPanel from './SpeedPanel'
import TextPanel from './TextPanel'
import Sample from './Sample'
import { LEVELS, useSteadyState } from './steady'
import { useProp } from './useProp'
import { frameOf } from './frame'

const FITS = [{ id: 'cover', label: 'Rellenar' }, { id: 'contain', label: 'Entero' }, { id: 'blur', label: 'Con fondo' }]
const TABS = {
  video: [['image', 'Vídeo'], ['sound', 'Audio'], ['speed', 'Velocidad'], ['motion', 'Animación'], ['color', 'Ajuste']],
  image: [['image', 'Foto'], ['motion', 'Animación'], ['color', 'Ajuste']],
  audio: [['sound', 'Básico'], ['speed', 'Velocidad']],
  text: [['image', 'Texto'], ['motion', 'Animación']],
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
  const reset = () => context.edit((p) => setAt(p, context.id, { x: zero, y: zero, angle: 0, ...(over ? {} : { zoom: 1 }) }, context.clock.get()))
  return (
    <>
      <Prop context={context} prop={over ? 'size' : 'zoom'} label="Escala" min={0.05} max={over ? 3 : 5} />
      <div className="flex min-h-8 items-center gap-2">
        <span className="w-[4.6rem] shrink-0 text-xs text-muted-foreground">Posición</span>
        <span className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted-foreground">X<Num label="Posición X" value={(x - zero) * W} onChange={(v) => setX(v / W + zero)} onEnd={context.endGroup} />Y<Num label="Posición Y" value={(y - zero) * H} onChange={(v) => setY(v / H + zero)} onEnd={context.endGroup} /></span>
        <Key {...context} props={['x', 'y']} />
      </div>
      <Prop context={context} prop="angle" label="Giro" min={-180} max={180} step={1} scale={1} suffix="°" />
      <Prop context={context} prop="opacity" label="Opacidad" />
      {over && <div className="flex min-h-9 items-center gap-2"><span className="w-[4.6rem] shrink-0 text-xs text-muted-foreground">Fusión</span><select aria-label="Modo de fusión" value={context.item.blend ?? ''} onChange={(e) => context.edit((p) => update(p, context.id, { blend: e.target.value || undefined }))} className={FIELD}>{BLENDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>}
      {context.item.keys && <Toggle label="Suavizar entre claves" checked={Boolean(context.item.ease)} onChange={(on) => context.edit((p) => update(p, context.id, { ease: on || undefined }))} />}
      <div className="mt-1 flex justify-between rounded-md bg-surface-elevated px-1">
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
      {now && looping && <Slider label="Velocidad" value={now.speed ?? 1} min={0.2} max={3} step={0.1} scale={1} digits={1} suffix="×" onChange={(speed) => set({ loop: { ...now, speed } }, 'loop')} onEnd={endGroup} />}
      {now && !looping && <Slider label="Duración" value={now.duration} min={0.1} max={5} step={0.1} scale={1} digits={1} suffix="s" onChange={(duration) => set({ [key]: { ...now, duration } }, key)} onEnd={endGroup} />}
      <div className="grid grid-cols-3 gap-2">
        {[{ id: null, label: 'Ninguna' }, ...(looping ? LOOPS : ANIMATIONS.filter((a) => text || !a.text))].map(({ id, label }) => {
          const on = (now?.type ?? null) === id
          return (
            <button key={label} type="button" aria-pressed={on} onClick={() => set({ [key]: id && looping ? { type: id, speed: now?.speed ?? 1 } : id ? { type: id, duration: now?.duration ?? (id === 'type' ? 1.5 : 0.5) } : undefined })} className={`min-w-0 text-[11px] ${on ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}>
              <span className={`mb-1 block overflow-hidden rounded ${on ? 'ring-2 ring-link' : ''}`}>{id && id !== 'type' ? <Sample key={key} {...{ [key]: id }} /> : <span className={NONE}>{id ? <Type className="h-5 w-5" /> : <Ban className="h-5 w-5" />}</span>}</span>
              <span className="block truncate">{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Un marcador en cada golpe de la música. */
function Beats({ item, media, set }) {
  const [state, setState] = useState('')
  async function detect(every) {
    setState('Escuchando…')
    try {
      const beats = await findBeats(await preview(item.media, media.kind))
      // Se empieza a contar en el golpe más cercano al principio del trozo.
      const first = Math.max(0, beats.findIndex((t) => t >= item.in - 0.02))
      set({ markers: beats.filter((_, i) => (i - first) % every === 0) })
      setState('')
    } catch (e) {
      console.error('Ritmo:', e)
      setState(e.message)
    }
  }
  return (
    <Group title="Ritmo">
      <div className="flex gap-1.5">
        {[[1, 'Cada golpe'], [2, 'Cada 2'], [4, 'Cada 4']].map(([n, label]) => <button key={n} type="button" disabled={state === 'Escuchando…'} onClick={() => detect(n)} className={`flex-1 !px-1 ${SECONDARY}`}>{label}</button>)}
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
      set({ gain: await normalizeGain(await preview(item.media, media.kind), item.in, item.out) })
      setState('')
    } catch (e) {
      console.error('Normalizar:', e)
      setState(e.message)
    }
  }
  return (
    <div className="space-y-2">
      <Prop context={context} prop="volume" label="Volumen" max={2} />
      <Slider label="Aparición" value={item.fadeIn ?? 0} max={10} step={0.1} scale={1} digits={1} suffix="s" onChange={(v) => set({ fadeIn: v || undefined }, 'fadeIn')} onEnd={endGroup} />
      <Slider label="Desaparición" value={item.fade ?? 0} max={10} step={0.1} scale={1} digits={1} suffix="s" onChange={(v) => set({ fade: v || undefined }, 'fade')} onEnd={endGroup} />
      <div className="border-t border-border pt-1">
        <Toggle label="Normalizar intensidad" checked={Boolean(item.gain)} disabled={state === 'Midiendo…'} onChange={normalize}>{state && <span className="ml-2 text-muted-foreground">{state}</span>}</Toggle>
        <Toggle label="Reducir ruido" checked={Boolean(item.denoise)} onChange={(on) => set({ denoise: on || undefined })} />
      </div>
      <div className="flex min-h-9 items-center gap-2"><span className="w-[4.6rem] shrink-0 text-xs text-muted-foreground">Voz</span><select aria-label="Efecto de voz" value={item.voice ?? ''} onChange={(e) => set({ voice: e.target.value || undefined })} className={FIELD}><option value="">Normal</option>{VOICES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></div>
      <Beats item={item} media={media} set={set} />
      {children}
    </div>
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
      <div className="mb-1 flex gap-1">{[['Entero', 0], ['16:9', 16 / 9], ['1:1', 1], ['4:5', 4 / 5], ['9:16', 9 / 16]].map(([label, ratio]) => <button key={label} type="button" aria-label={`Recortar: ${label}`} onClick={() => (ratio ? shape(ratio) : put(WHOLE))} className="h-7 min-w-0 flex-1 rounded bg-surface-elevated text-xs hover:bg-border">{label}</button>)}</div>
      {SIDES.map(([side, label]) => { const other = crop[{ l: 'r', r: 'l', t: 'b', b: 't' }[side]]; return <Slider key={side} label={label} value={crop[side]} max={0.9} onChange={(v) => put({ ...crop, [side]: Math.min(v, 0.95 - other) }, 'crop')} onEnd={endGroup} /> })}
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
function Cutout({ item, set, endGroup, brush, onBrush }) {
  return (
    <>
      <Group title="Automático">
        <Toggle label="Dejar solo a las personas" checked={Boolean(item.cutout)} onChange={(on) => set({ cutout: on || undefined })} />
      </Group>
      <Group title="Brocha">
        <Segmented label="Brocha" options={[{ id: 'off', label: 'Ninguna' }, { id: 'erase', label: 'Quitar' }, { id: 'keep', label: 'Conservar' }]} value={brush ? (brush.erase ? 'erase' : 'keep') : 'off'} onChange={(mode) => onBrush(mode === 'off' ? null : { size: 0.08, ...brush, erase: mode === 'erase' })} />
        {brush && <Slider label="Tamaño" value={brush.size} min={0.01} max={0.4} onChange={(size) => onBrush({ ...brush, size })} />}
        {brush && <p className="text-[11px] text-muted-foreground">Pinta sobre el vídeo. Lo pintado se queda en el mismo sitio todo el clip.</p>}
        {item.brush && <button type="button" onClick={() => set({ brush: undefined })} className={`mt-1 w-full ${SECONDARY}`}>Borrar lo pintado</button>}
      </Group>
      <Chroma item={item} set={set} endGroup={endGroup} />
    </>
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
            <span className="w-[4.6rem] shrink-0 text-xs text-muted-foreground">Color</span>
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
export default function Inspector({ project, found, edit, endGroup, clock, onSeek, size, section: wanted, onSection, luts, onLut, brush, onBrush, onSwap }) {
  const { list, index, item } = found
  const [busy, setBusy] = useState(false)
  const [part, setPart] = useState('basic')
  const set = (values, key = null) => edit((p) => update(p, item.id, values), key && `${key}-${item.id}`)

  if (list === 'captions') {
    return (
      <div className="space-y-3">
        <textarea key={captionText(item)} aria-label="Texto del subtítulo" rows={2} defaultValue={captionText(item)} onBlur={(e) => e.target.value.trim() !== captionText(item) && edit((p) => writeCaption(p, item.id, e.target.value))} className={`${FIELD} !h-auto resize-none py-2`} />
        <p className="pt-1 text-xs text-muted-foreground">Aspecto de todos los subtítulos</p>
        <FontPicker value={project.captions.font} onChange={(font) => edit((p) => styleCaptions(p, { font }))} />
        <CaptionStyle captions={project.captions} edit={edit} endGroup={endGroup} />
      </div>
    )
  }

  if (list === 'effects') return <EffectPanel item={item} set={set} endGroup={endGroup} luts={luts} onLut={onLut} />

  const context = { project, item, id: item.id, clock, edit, endGroup, onSeek }
  const media = project.media[item.media]
  const over = list === 'overlays'
  const tabs = TABS[list === 'texts' ? 'text' : list === 'audio' ? 'audio' : media.kind].filter(([id]) => !item.hold || media.kind === 'image' || (id !== 'sound' && id !== 'speed'))
  const section = tabs.some(([id]) => id === wanted) ? wanted : tabs[0][0]
  const type = item.transition?.type ?? 'none'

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
  const captions = Boolean(project.captions?.items.length)

  return (
    <div className="space-y-3">
      <div role="tablist" className="-mx-3 -mt-3 flex overflow-x-auto border-b border-border px-1.5 [scrollbar-width:none]">
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => { onSection(id); onBrush(null) }} className={`-mb-px h-9 shrink-0 border-b-2 px-2 text-xs ${section === id ? 'border-link font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>)}
      </div>

      {section === 'image' && list === 'texts' && <><TextPanel item={item} set={set} context={context} endGroup={endGroup} /><Toggle label="Detrás de las personas" checked={Boolean(item.behind)} onChange={(on) => set({ behind: on || undefined })} /></>}

      {section === 'image' && media?.kind === 'video' && <Segmented label="Vídeo" options={[{ id: 'basic', label: 'Básico' }, { id: 'cutout', label: 'Quitar fondo' }]} value={part} onChange={(next) => { setPart(next); onBrush(null) }} />}
      {section === 'image' && media?.kind === 'video' && part === 'cutout' && <Cutout item={item} set={set} endGroup={endGroup} brush={brush} onBrush={onBrush} />}

      {section === 'image' && list !== 'texts' && (media.kind !== 'video' || part === 'basic') && (
        <>
          <Group title="Transformar">
            <Transform context={context} over={over} size={size} />
            {!over && <div className="mt-2"><Segmented label="Encaje" options={FITS} value={item.fit ?? 'cover'} onChange={(fit) => set({ fit: fit === 'cover' ? undefined : fit })} /></div>}
            {!over && media.kind === 'video' && !item.hold && <Task label="Encuadrar a las personas" busy="Buscando personas…" run={async () => { const values = await followPeople(project, item); set(values) }} />}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => set({ turn: ((item.turn ?? 0) + 90) % 360 || undefined })} className={`flex items-center justify-center gap-1.5 ${SECONDARY}`}><RotateCw className="h-3.5 w-3.5" />Girar 90°</button>
              <button type="button" aria-pressed={Boolean(item.flip)} onClick={() => set({ flip: item.flip ? undefined : true })} className={`flex items-center justify-center gap-1.5 ${SECONDARY}`}><FlipHorizontal2 className="h-3.5 w-3.5" />Espejo</button>
              <button type="button" onClick={() => onSwap(item.id)} className={SECONDARY}>Cambiar archivo</button>
              {media.kind === 'video' && !item.hold && <button type="button" aria-pressed={Boolean(item.reverse)} onClick={() => set({ reverse: item.reverse ? undefined : true })} className={`${SECONDARY} ${item.reverse ? '!bg-primary !text-primary-foreground' : ''}`}>Marcha atrás</button>}
              <button type="button" onClick={() => edit((p) => (over ? toClip : toOverlay)(p, item.id))} className={`col-span-2 flex items-center justify-center gap-1.5 ${SECONDARY}`}><Layers className="h-3.5 w-3.5" />{over ? 'Pasar al montaje' : 'Poner encima'}</button>
            </div>
            {media.kind === 'video' && !item.hold && <Task label="Dividir por escenas" busy="Buscando cambios de plano…" run={async () => { const cuts = await findScenes(item.media, item.in, item.out); if (!cuts.length) return 'Es un solo plano.'; edit((p) => splitAt(p, item.id, cuts)); return null }} />}
          </Group>
          <Crop item={item} media={media} set={set} endGroup={endGroup} />
          {media.kind === 'video' && !item.hold && <Steady item={item} set={set} />}
          {item.hold && !over && <Slider label="Duración" value={item.hold} min={0.2} max={30} step={0.1} scale={1} digits={1} suffix="s" onChange={(hold) => set({ hold }, 'hold')} onEnd={endGroup} />}
          {!over && (item.transition || joined(layout(project), index)) && (
            <Group title="Transición">
              <select aria-label="Transición" value={type} onChange={(e) => edit((p) => putTransition(p, item.id, e.target.value === 'none' ? null : { type: e.target.value, duration: item.transition?.duration ?? TRANSITION }))} className={FIELD}>{TRANSITIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
              {type !== 'none' && <Slider label="Duración" value={item.transition.duration} min={0.1} max={2} step={0.1} scale={1} digits={1} suffix="s" onChange={(duration) => edit((p) => putTransition(p, item.id, { type, duration }), `transition-${item.id}`)} onEnd={endGroup} />}
            </Group>
          )}
        </>
      )}

      {section === 'sound' && (
        <Sound item={item} media={media} set={set} context={context} endGroup={endGroup}>
          {list === 'audio' && <Toggle label="Bajar cuando se habla" checked={Boolean(item.duck)} disabled={!captions && !item.duck} onChange={(on) => set({ duck: on || undefined })}>{!captions && <span className="ml-1 text-muted-foreground">(necesita subtítulos)</span>}</Toggle>}
          {list === 'clips' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button type="button" onClick={() => edit((p) => detachAudio(p, item.id))} className={SECONDARY}>Separar audio</button>
              <button type="button" disabled={busy} onClick={removeSilences} className={SECONDARY}>{busy ? 'Escuchando…' : 'Quitar silencios'}</button>
            </div>
          )}
        </Sound>
      )}

      {section === 'speed' && <SpeedPanel item={item} video={list !== 'audio'} set={set} endGroup={endGroup} />}
      {section === 'motion' && <Motion item={item} set={set} endGroup={endGroup} text={list === 'texts'} />}

      {section === 'color' && (
        <>
          <ColorLook item={item} set={set} endGroup={endGroup} lut={media.kind === 'video'} luts={luts} onLut={onLut} action={<Task label="Color automático" busy="Mirando la imagen…" run={async () => { const color = await autoColor(project, item.id); set({ color }) }} />} />
          {!over && project.clips.length > 1 && <button type="button" onClick={() => edit((p) => updateClips(p, { color: item.color, filter: item.filter, lut: item.lut }))} className={`w-full ${SECONDARY}`}>Aplicar a todos</button>}
        </>
      )}
    </div>
  )
}
