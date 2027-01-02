import { useEffect, useRef, useState } from 'react'
import { Check, CopyPlus, Layers2, ListChecks, AudioLines, Blend, Captions, FolderOpen, FolderPlus, Plus, Search, Smile, Sparkles, SquarePlay, Star, TextSelect, Trash2, Type, WandSparkles, Zap } from 'lucide-react'
import { carryFiles, draggable } from './carry'
import { FIELD, Icon, PRIMARY, QUIET, SECONDARY, Segmented } from './kit'
import { card } from './library'
import EffectGrid from './EffectGrid'
import { FILTERS } from './look'
import { clamp, FORMATS, TRANSITIONS } from './model'
import { TEXT_STYLES } from './fonts'
import { FolderCard, Trail } from './Folders'
import Sample from './Sample'
import { dropPreset, usePresets } from './presets'
import { progress, study } from './catalog'
import { addFolder, lookIn, putIn } from './shelf'
import { chooseTakes } from './pick'
import { alikeGroups } from './similar'
import { whenOf } from './tasks'
import SoundGallery from './SoundGallery'
import StockGallery from './StockGallery'
import { DoodleGrid, DrawingStyle } from './DoodlePanel'
import { ShapeGrid } from './ShapePanel'
import { STICKERS } from './stickers'
import { StyleSample } from './TextPanel'

const TABS = [
  { id: 'video', label: 'Medios', icon: SquarePlay }, { id: 'audio', label: 'Audio', icon: AudioLines }, { id: 'text', label: 'Texto', icon: Type },
  { id: 'talk', label: 'Voz', icon: TextSelect }, { id: 'sticker', label: 'Pegatinas', icon: Smile }, { id: 'effect', label: 'Efectos', icon: Sparkles }, { id: 'transition', label: 'Transiciones', icon: Blend }, { id: 'captions', label: 'Subtítulos', icon: Captions }, { id: 'filter', label: 'Filtros', icon: WandSparkles },
]
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-2 gap-y-2.5'
const SHELF = 'flex flex-wrap gap-1.5 after:grow-[999] after:content-[""]'
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Pestañas del módulo: van en su barra. */
export function MediaTabs({ tab, onTab }) {
  return (
    <div role="tablist" className="@container flex min-w-0 flex-1 overflow-x-auto py-1 [scrollbar-width:none]">
      {TABS.map(({ id, label, icon }) => {
        const Shape = icon
        return (
          <button key={id} type="button" role="tab" aria-selected={tab === id} aria-label={label} title={label} onClick={() => onTab(id)} className={`flex h-12 min-w-8 flex-auto flex-col items-center justify-center gap-1.5 rounded-lg px-1 text-[10px] leading-none transition-colors @min-[34rem]:text-[11px] ${tab === id ? 'text-link' : 'text-muted-foreground hover:text-foreground'}`}>
            <Shape className="h-[18px] w-[18px]" strokeWidth={1.6} /><span className={tab === id ? '' : '@max-[22rem]:hidden'}>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

const ROW = 96 // alto de cada fila
function Card({ item, tall, used, proxy, common, disabled, chosen, carried, onChoose, onAdd, onCommon }) {
  const ref = useRef(null)
  const [info, setInfo] = useState(null)
  useEffect(() => {
    let alive = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      card(item).then((c) => alive && setInfo(c)).catch(() => alive && setInfo({ broken: true }))
    })
    observer.observe(ref.current)
    return () => { alive = false; observer.disconnect() }
  }, [item.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const broken = info?.broken
  const [ratio, setRatio] = useState(tall ? 9 / 16 : 16 / 9)
  const name = item.file.name
  const drag = {
    draggable: !broken, title: broken ? `${name}: no se puede leer` : name,
    onClick: (e) => { if (!e.target.closest('button')) onChoose(item, e.ctrlKey || e.metaKey) },
    onDragStart: (e) => { e.dataTransfer.setData('text/editator', item.id); carryFiles(e, carried); e.dataTransfer.effectAllowed = 'copy' },
    onDoubleClick: () => !broken && !disabled && onAdd(item),
  }
  const star = <button type="button" aria-label={`${common ? 'Quitar de' : 'Guardar en'} comunes: ${name}`} title={common ? 'Quitar de comunes' : 'Tenerlo en todos los proyectos'} aria-pressed={common} onClick={() => onCommon(item)} className={`rounded-full p-1 focus-visible:opacity-100 group-hover:opacity-100 ${common ? 'text-[#ffd60a]' : 'opacity-0'}`}><Star className={`h-3.5 w-3.5 ${common ? 'fill-current' : ''}`} /></button>
  const plus = !broken && <button type="button" aria-label={`Añadir ${name}`} disabled={disabled} onClick={() => onAdd(item)} className="rounded-full bg-primary p-1 text-primary-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"><Plus className="h-3.5 w-3.5" strokeWidth={2.5} /></button>
  if (item.kind === 'audio') {
    return (
      <li ref={ref} {...drag} className={`group flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] hover:bg-foreground/[.07] ${broken ? 'opacity-40' : 'cursor-grab'} ${chosen ? 'bg-foreground/[.1]' : ''}`}>
        <AudioLines className={`h-4 w-4 shrink-0 ${used ? 'text-link' : 'text-muted-foreground'}`} strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate">{name.replace(/\.[^.]+$/, '')}</span>
        {star}{plus}
        <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{info?.duration ? clock(info.duration) : ''}</span>
      </li>
    )
  }
  // En filas de la misma altura, cada una con su forma: nada se recorta ni queda con negro.
  return (
    <li ref={ref} {...drag} style={{ flex: `${ratio} 1 ${ratio * ROW}px`, height: ROW, maxWidth: ratio * ROW * 1.6 }} className={`group relative overflow-hidden rounded-md bg-foreground/[.06] ${broken ? 'opacity-40' : 'cursor-grab'} ${chosen ? 'outline-2 -outline-offset-2 outline-link' : ''}`}>
      {info?.url && <img src={info.url} alt="" draggable="false" onLoad={(e) => setRatio(clamp(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight, 0.5, 2.4))} className="h-full w-full animate-appear object-cover" />}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-1 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-5 text-[10px] font-medium tabular-nums text-[#fff]">
        {used && <Check aria-label="Está en el montaje" className="h-3 w-3" strokeWidth={3} />}
        {proxy !== undefined && proxy < 1 && <span title="Copia ligera para editar">{Math.round(proxy * 100)} %</span>}
        <span className="ml-auto">{info?.duration ? clock(info.duration) : ''}</span>
      </span>
      <span className="absolute right-1 top-1 flex items-center gap-0.5 text-[#fff] [&_svg]:drop-shadow">{star}{plus}</span>
    </li>
  )
}

/** Los que has guardado tú, según la pestaña. */
function Presets({ list, onUse }) {
  const mine = usePresets().filter((p) => p.list === list)
  if (!mine.length) return null
  return (
    <section className="mb-3">
      <h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">Tuyos</h3>
      <div className={GRID}>
        {mine.map((p) => (
          <span key={p.id} className="group relative block">
            <button type="button" aria-label={`Preajuste ${p.name}`} title={list === 'texts' ? 'Poner este texto' : 'Ponérselo a lo elegido'} onClick={() => onUse(p.id)} className="w-full text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded-md outline-2 -outline-offset-2 outline-transparent transition-[outline-color] hover:outline-link">{list === 'texts' ? <StyleSample style={p.item} label={(p.item.text ?? p.name).slice(0, 12)} /> : list === 'clips' ? <Sample filter={p.item.filter} color={p.item.color} grade={p.item.grade} /> : <span className="flex aspect-video items-center justify-center bg-surface-elevated"><Star className="h-5 w-5 text-link" /></span>}</span><span className="block truncate">{p.name}</span></button>
            <button type="button" aria-label={`Borrar el preajuste ${p.name}`} title="Borrar" onClick={() => dropPreset(p.id)} className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-[#fff] opacity-0 focus:opacity-100 group-hover:opacity-100"><Trash2 className="h-3 w-3" /></button>
          </span>
        ))}
      </div>
    </section>
  )
}

/** Lo que se puede añadir al montaje. `files`: [{ id, file, kind }]. */
export default function MediaPanel({ project, onShelf, files, proxyOf, common, onCommon, folder, canFolder, used, busy, onFolder, onPick, onDropFiles, onAdd, onPeek, onText, onTransition, onFilter, onEffect, onSticker, onShape, onSound, onStock, canSfx, onPreset, onMulticam, onBands, onCollage, onWindows, onBeat, onDrawing, onOwnDoodle, onReplica, talk, narrator, tab, children }) {
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState('project') // de qué archivos se muestran
  const starred = new Set(common.map((f) => f.id))
  const tall = FORMATS[project.format][0] < FORMATS[project.format][1]
  const isMedia = tab === 'video' || tab === 'audio'
  const sounds = tab === 'audio' && canSfx && ['efectos', 'musica'].includes(place) ? place : null
  const stock = tab === 'video' && place === 'stock'
  const reading = tab === 'audio' && canSfx && place === 'narrador'
  const [here, setHere] = useState('') // carpeta abierta
  const [naming, setNaming] = useState(null) // carpeta a la que se le escribe el nombre
  const [bursts, setBursts] = useState(false) // «Al ritmo», partiendo algunas tomas en golpes
  const [picked, setPicked] = useState([]) // archivos elegidos, para moverlos juntos
  const shown = (place === 'common' ? common.filter((f) => !f.file.missing) : files).filter((f) => (tab === 'video' ? ['video', 'image'].includes(f.kind) : f.kind === tab) && f.file.name.toLowerCase().includes(query.trim().toLowerCase()))
  // Al buscar se mira en todas las carpetas.
  const sorted = isMedia && place === 'project' && !query.trim() ? lookIn(project, shown, folder, here) : null
  const [alike, setAlike] = useState(null) // { groups } o { busy } mientras se miran
  const inside = sorted ? sorted.files : shown
  const grouped = tab === 'video' && place === 'project' && alike?.groups
  const visible = grouped ? inside.filter((f) => !grouped.some((g) => g.includes(f.id))) : inside
  const looking = Boolean(alike?.busy)
  /** Mira los archivos que falten y hace algo con ellos. `then(archivos)` devuelve lo que queda en `alike`. */
  async function lookAt(then) {
    const seen = files.filter((f) => ['video', 'image'].includes(f.kind))
    setAlike({ busy: 'Mirando los archivos…' })
    try {
      await study(seen, ['look'])
      while (progress()?.total) { const p = progress(); setAlike((now) => now && { busy: `Mirando los archivos… ${p.hechos} de ${p.total}` }); await new Promise((r) => setTimeout(r, 700)) }
      await Promise.all(seen.map((f) => whenOf(f).catch(() => null)))
      const found = await then(seen)
      setAlike((now) => now && found)
    } catch (e) { console.error('Parecidas:', e); setAlike(null) }
  }
  const findAlike = () => (alike ? setAlike(null) : lookAt(async (seen) => ({ groups: await alikeGroups(seen.map((f) => f.id)) })))
  const pickTakes = () => lookAt(async (seen) => { setPicked((await chooseTakes(seen, project.format)).chosen.map((f) => f.id)); return null })
  const together = picked.filter((id) => files.some((f) => f.id === id && ['video', 'image'].includes(f.kind)))
  const cameras = picked.filter((id) => files.some((f) => f.id === id && f.kind === 'video'))
  const choose = ({ id, ...item }, more) => {
    setPicked((list) => (!more ? [id] : list.includes(id) ? list.filter((i) => i !== id) : [...list, id]))
    if (!more) onPeek({ id, ...item })
  }
  function newFolder() {
    const [, id] = addFolder(project, 'Carpeta nueva') // el id se decide fuera, para poder escribir el nombre
    onShelf((p) => putIn({ ...p, folders: [...(p.folders ?? []), { id, name: 'Carpeta nueva', ...(here && { parent: here }) }] }, picked, id))
    setPicked([])
    setNaming(id)
  }
  const cardOf = (item) => <Card key={item.id} tall={tall} item={item} chosen={picked.includes(item.id)} carried={picked.includes(item.id) ? picked : [item.id]} onChoose={choose} used={used.has(item.id)} proxy={proxyOf(item.id)} common={starred.has(item.id)} onCommon={onCommon} disabled={busy} onAdd={onAdd} />
  return (
    <div className="flex min-h-0 flex-1 flex-col" onDrop={(e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); onDropFiles(e.dataTransfer) }}>
      {isMedia && !reading && (
        <div className="flex shrink-0 items-center gap-2 p-2">
          {canFolder && !folder ? <button type="button" onClick={onFolder} className={`flex shrink-0 items-center gap-1.5 ${PRIMARY}`}><FolderOpen className="h-4 w-4" strokeWidth={1.75} />Elegir carpeta</button> : null}
          <button type="button" disabled={busy} onClick={() => { if (sounds || stock) setPlace('project'); onPick(tab, place === 'common') }} className={`shrink-0 ${SECONDARY}`}>Importar</button>
          <span className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><input type="search" aria-label="Buscar en los medios" placeholder={stock ? 'Buscar en Pexels y Pixabay' : 'Buscar'} value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-7`} /></span>
          {place === 'project' && <Icon icon={FolderPlus} label="Carpeta nueva" title={picked.length ? `Carpeta nueva con ${picked.length === 1 ? 'el elegido' : `los ${picked.length} elegidos`}` : 'Carpeta nueva. Arrastra archivos dentro.'} onClick={newFolder} />}
          {tab === 'video' && place === 'project' && files.length > 2 && <Icon icon={Layers2} label="Juntar las tomas parecidas" title="Juntar las tomas que enseñan casi lo mismo, para quedarte con la mejor" active={Boolean(alike)} onClick={findAlike} />}
          {tab === 'video' && place === 'project' && files.length > 2 && <Icon icon={ListChecks} label="Elegir las tomas" title="Elegir una toma de cada momento, sin repetidas" disabled={looking} onClick={pickTakes} />}
          {tab === 'video' && place === 'project' && files.some((f) => f.kind === 'video') && <Icon icon={CopyPlus} label="Replicar un vídeo" title="Replicar un vídeo: los mismos cortes y encuadres con tus tomas" onClick={onReplica} />}
        </div>
      )}
      {tab === 'video' && together.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pb-2 text-xs text-muted-foreground">
          {(together.length <= 5 || together.length % 3 === 0) && <button type="button" disabled={busy} title={`${together.length > 5 ? 'De tres en tres' : 'A la vez en pantalla'}, uno encima de otro (en columnas si el vídeo es horizontal), desde el cabezal`} onClick={() => { onBands(together); setPicked([]) }} className={`flex-1 ${SECONDARY}`}>Poner en bandas</button>}
          {together.length > 2 && together.length <= 20 && <button type="button" disabled={busy} title="Van cayendo una encima de otra, al ritmo de la música, desde el cabezal" onClick={() => { onCollage(together); setPicked([]) }} className={`flex-1 ${SECONDARY}`}>Collage</button>}
          {together.length === 2 && <button type="button" disabled={busy} title="El segundo se ve por ventanas sobre el primero, desde el cabezal" onClick={() => { onWindows(together); setPicked([]) }} className={`flex-1 ${SECONDARY}`}>Por ventanas</button>}
          <span title="Seguidos, en el orden en que los has elegido, cambiando con la canción del montaje">Al ritmo, cada</span>
          {[1, 2, 4, 8].map((n) => <button key={n} type="button" disabled={busy} aria-label={n === 1 ? 'Montar al ritmo, cada golpe' : `Montar al ritmo, cada ${n} golpes`} onClick={() => { onBeat(together, n, bursts); setPicked([]) }} className={`!px-2.5 ${SECONDARY}`}>{n}</button>)}
          <span>golpes</span>
          {together.length > 4 && <Icon icon={Zap} label="Partir algunas tomas en golpes" title="Partir una de cada cinco tomas en dos golpes que saltan hacia delante" active={bursts} onClick={() => setBursts(!bursts)} />}
        </div>
      )}
      {tab === 'video' && cameras.length > 1 && cameras.length <= 9 && <div className="px-2 pb-2"><button type="button" disabled={busy} title="Grabaron lo mismo a la vez: se ponen en hora por el sonido" onClick={() => { onMulticam(cameras); setPicked([]) }} className={`w-full ${PRIMARY}`}>Crear multicámara con los {cameras.length}</button></div>}
      {isMedia && <div className={`px-2 pb-1 ${reading ? 'pt-2' : ''}`}><Segmented label="Archivos" options={[{ id: 'project', label: 'Este vídeo' }, { id: 'common', label: 'Comunes' }, ...(tab === 'video' ? [{ id: 'stock', label: 'Stock' }] : []), ...(tab === 'audio' && canSfx ? [{ id: 'efectos', label: 'Efectos' }, { id: 'musica', label: 'Música' }, { id: 'narrador', label: 'Narrador' }] : [])]} value={sounds ?? (reading ? 'narrador' : stock ? 'stock' : place === 'common' ? 'common' : 'project')} onChange={setPlace} /></div>}
      {sorted?.trail.length > 0 && <Trail trail={sorted.trail} onOpen={setHere} change={onShelf} />}
      <div key={`${tab}-${place}`} className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {isMedia && place === 'common' && !shown.length && <p className="p-3 text-center text-xs text-muted-foreground">Lo que marques con la estrella estará en todos los proyectos.</p>}
        {stock && <StockGallery query={query} tall={tall} busy={busy} onAdd={onStock} />}
        {sounds && <SoundGallery key={sounds} kind={sounds} query={query} busy={busy} onAdd={onSound} />}
        {isMedia && !sounds && !reading && place === 'project' && !files.some((f) => (tab === 'video' ? ['video', 'image'].includes(f.kind) : f.kind === tab)) && (
          <button type="button" onClick={() => (canFolder && !folder ? onFolder() : onPick(tab))} className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground hover:border-link hover:text-foreground">
            <FolderOpen className="h-7 w-7" strokeWidth={1.4} />
            <span>{canFolder && !folder ? 'Elegir carpeta' : tab === 'audio' ? 'Añadir audio' : 'Añadir vídeos y fotos'}</span>
          </button>
        )}
        {sorted?.trail.length > 0 && !sorted.files.length && !sorted.folders.length && <p className="p-3 text-center text-xs text-muted-foreground">Vacía</p>}
        {alike?.busy && tab === 'video' && <p role="status" className="pb-2 text-center text-xs text-muted-foreground">{alike.busy}</p>}
        {grouped && !grouped.length && <p className="pb-2 text-center text-xs text-muted-foreground">No hay tomas parecidas.</p>}
        {grouped && grouped.map((ids) => { const list = ids.map((id) => shown.find((f) => f.id === id)).filter(Boolean); return list.length > 1 && <section key={ids[0]} aria-label="Tomas parecidas" className="mb-3 rounded-lg bg-surface-elevated p-2"><h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">{list.length} parecidas</h3><ul className={SHELF}>{list.map(cardOf)}</ul></section> })}
        {grouped && grouped.length > 0 && visible.length > 0 && <h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">Únicas</h3>}
        {sorted?.folders.length > 0 && !sounds && !reading && <ul className={`mb-3 ${GRID}`}>{sorted.folders.map((f) => <FolderCard key={f.id} folder={f} naming={naming === f.id} onNaming={setNaming} onOpen={(id) => { setHere(id); setPicked([]) }} change={onShelf} />)}</ul>}
        {isMedia && !sounds && !reading && !stock && <ul className={tab === 'audio' ? 'space-y-0.5' : SHELF}>{visible.map(cardOf)}</ul>}
        {tab === 'talk' && talk}
        {reading && narrator}
        <Presets list={{ text: 'texts', filter: 'clips', audio: 'audio', effect: 'effects' }[tab]} onUse={onPreset} />
        {tab === 'text' && (
          <div className={GRID}>
            {TEXT_STYLES.map(({ id, label, values }) => <button key={id} type="button" aria-label={label} {...draggable('text', id)} onClick={() => onText(id)} className="overflow-hidden rounded-md outline-2 -outline-offset-2 outline-transparent transition-[outline-color] hover:outline-link"><StyleSample style={values} label={label} /></button>)}
          </div>
        )}
        {tab === 'sticker' && (
          <div className="mb-4 space-y-3">
            <h2 className="text-sm font-semibold">Dibujos</h2>
            <DrawingStyle drawing={project.drawing} onChange={onDrawing} />
            <DoodleGrid drawing={project.drawing} own={[...new Map(project.texts.filter((t) => t.parts).map((t) => [JSON.stringify(t.parts), t])).values()]} onPick={(id) => onShape(`doodle:${id}`)} onOwn={onOwnDoodle} extra={(id) => draggable('shape', `doodle:${id}`)} />
          </div>
        )}
        {tab === 'sticker' && <div className="space-y-3"><h2 className="text-sm font-semibold">Formas</h2><ShapeGrid onPick={onShape} extra={(kind) => draggable('shape', kind)} /><h2 className="pt-1 text-sm font-semibold">Emojis</h2></div>}
        {tab === 'sticker' && <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1">{STICKERS.map((s) => <button key={s} type="button" aria-label={`Pegatina ${s}`} {...draggable('sticker', s)} onClick={() => onSticker(s)} className="aspect-square rounded text-3xl leading-none hover:bg-surface-elevated">{s}</button>)}</div>}
        {tab === 'effect' && (
          <>
            <div className="mb-3 grid grid-cols-3 gap-1.5">
              <button type="button" title="Desenfoca o tapa una cara, una matrícula…" {...draggable('effect', 'zone')} onClick={() => onEffect('zone')} className={SECONDARY}>Tapar</button>
              <button type="button" {...draggable('effect', 'adjust')} onClick={() => onEffect('adjust')} className={SECONDARY}>Ajuste</button>
              <button type="button" title="Amplía un detalle, como una lupa" {...draggable('effect', 'lens')} onClick={() => onEffect('lens')} className={SECONDARY}>Lupa</button>
            </div>
            <EffectGrid grid={GRID} onPick={onEffect} extra={(id) => draggable('effect', id)} />
          </>
        )}
        {tab === 'captions' && children}
        {tab === 'transition' && (
          [...new Set(TRANSITIONS.slice(1).map((t) => t.group))].map((group) => <section key={group} className="mb-3"><h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">{group}</h3><div className={GRID}>
            {TRANSITIONS.filter((t) => t.group === group).map(({ id, label }) => <button key={id} type="button" {...draggable('transition', id)} onClick={() => onTransition(id)} className="text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded-md outline-2 -outline-offset-2 outline-transparent transition-[outline-color] hover:outline-link"><Sample transition={id} /></span>{label}</button>)}
          </div></section>)
        )}
        {tab === 'filter' && (
          <>
          <button type="button" title="Cambia el color de todo lo que tenga debajo" {...draggable('effect', 'adjust')} onClick={() => onEffect('adjust')} className={`mb-2.5 w-full ${SECONDARY}`}>Capa de ajuste</button>
          {[...new Set(FILTERS.map((f) => f.group))].map((group) => <section key={group} className="mb-3"><h3 className="mb-1.5 text-xs font-semibold text-foreground-secondary">{group}</h3><div className={GRID}>
            {FILTERS.filter((f) => f.group === group).map(({ id, label }) => <button key={label} type="button" {...draggable('filter', id)} onClick={() => onFilter(id)} className="text-left text-[11px] text-muted-foreground hover:text-foreground"><span className="mb-1 block overflow-hidden rounded-md outline-2 -outline-offset-2 outline-transparent transition-[outline-color] hover:outline-link"><Sample filter={{ id, amount: 1 }} /></span>{label}</button>)}
          </div></section>)}
          </>
        )}
      </div>
      {folder && isMedia && place === 'project' && (
        <button type="button" title={folder} onClick={onFolder} className={`flex shrink-0 items-center gap-2 border-t border-border ${QUIET} !rounded-none`}>
          <FolderOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} /><span className="truncate">{folder.split(/[\\/]/).filter(Boolean).at(-1)}</span>
        </button>
      )}
    </div>
  )
}
