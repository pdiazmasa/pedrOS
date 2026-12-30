import { useEffect, useMemo, useRef, useState } from 'react'
import { Scissors } from 'lucide-react'
import { progress, study } from './catalog'
import { PRIMARY, QUIET, SECONDARY } from './kit'
import { layout, lengthOf } from './model'
import { canTranscribe } from './speech'
import { findFillers } from './talk'
import { cleanTalk, dropParts, dropWords, repeatsIn, wordsIn } from './tasks'
import { useTime } from './useTime'

const PAUSE = 0.5
/** Dónde se busca la voz: en los vídeos del montaje o, si no suenan, en las grabaciones de audio. */
function voicesOf(project) {
  const clips = layout(project).map((p) => p.clip).filter((c) => !c.hold && !c.reverse && c.volume > 0 && ['video', 'nest'].includes(project.media[c.media]?.kind))
  return clips.length ? clips : [...project.audio].filter((a) => !/^(Música|Efecto) - /.test(project.media[a.media]?.name ?? '')).sort((a, b) => a.at - b.at)
}

/** Marca la palabra que suena, sin volver a pintar todo el texto. */
function Follow({ clock, words, box }) {
  const now = useTime(clock, (t) => { let [a, b] = [0, words.length]; while (a < b) { const m = (a + b) >> 1; if (words[m].at <= t + 0.02) a = m + 1; else b = m } return a - 1 })
  useEffect(() => {
    const word = box.current?.querySelector(`[data-i="${now}"]`)
    if (!word) return undefined
    word.classList.add('!bg-link', '!text-[#fff]')
    if (!box.current.contains(document.activeElement)) word.scrollIntoView({ block: 'nearest' })
    return () => word.classList.remove('!bg-link', '!text-[#fff]')
  }, [now, box, words])
  return null
}

/** Montar leyendo: se borra una palabra o una frase y el vídeo se corta por ahí. */
export default function TalkPanel({ project, files, clock, edit, onSeek, onCover, onShort }) {
  const [data, setData] = useState(null) // { words, missing } (ver wordsIn)
  const [turn, setTurn] = useState(0)
  const [chosen, setChosen] = useState(null) // [primera, última]
  const [said, setSaid] = useState('')
  const box = useRef(null)
  const drag = useRef(null)
  const voices = useMemo(() => voicesOf(project), [project])
  useEffect(() => {
    let alive = true
    wordsIn(project, voices).then((found) => { if (alive) setData(found) }, (e) => { console.error('Texto:', e); if (alive) setSaid(e.message) })
    return () => { alive = false }
  }, [voices, turn]) // eslint-disable-line react-hooks/exhaustive-deps
  const working = Boolean(progress()?.total)
  const waiting = working && data?.missing.length > 0
  useEffect(() => {
    if (!waiting) return undefined
    const timer = setInterval(() => setTurn((n) => n + 1), 2000)
    return () => clearInterval(timer)
  }, [waiting])

  const words = useMemo(() => {
    const all = (data?.words ?? []).map((w, i, list) => { const next = list[i + 1]; return { ...w, tone: '', pause: next?.item === w.item && next.in - w.out > PAUSE ? next.in - w.out : 0 } })
    for (const r of repeatsIn(all)) for (const w of r.gone) w.tone = 'text-[#ff7a70]'
    for (const f of findFillers(all)) for (let k = f.from; k < f.to; k++) all[k].tone = 'text-[#ffb340]'
    return all
  }, [data])
  const texts = useMemo(() => words.reduce((groups, w, i) => { if (groups.at(-1)?.[0].w.item !== w.item) groups.push([]); groups.at(-1).push({ w, i }); return groups }, []), [words])

  /** Quita las palabras de la `a` a la `b`. */
  function erase(a, b) {
    const gone = words.slice(a, b + 1)
    edit((p) => dropWords(p, gone))
    setChosen(null)
  }
  const span = chosen ? words[chosen[1]].at - words[chosen[0]].at : 0
  function cover(beep) {
    setSaid('')
    onCover(words.slice(chosen[0], chosen[1] + 1).map((w) => ({ id: w.item.id, in: w.in, out: w.out })), beep).then(() => { setChosen(null); setSaid(beep ? 'Pitido puesto' : 'Silenciado') }, (e) => { console.error('Tapar palabras:', e); setSaid(e.message) })
  }
  const hush = (w) => edit((p) => dropParts(p, w.item.id, [[w.out + 0.12, w.list[w.n + 1].in - 0.1]]))
  async function clean(options, what) {
    setSaid('')
    try {
      const [next, { segundos_quitados: cut }] = await cleanTalk(project, voices.map((v) => v.id), { silencio: 1e6, muletillas: false, repeticiones: false, ...options })
      if (cut > 0.05) edit(() => next)
      setSaid(cut > 0.05 ? `${what}: ${String(Math.round(cut * 10) / 10).replace('.', ',')} s menos` : `No hay ${what.toLowerCase()}`)
    } catch (e) { setSaid(e.message) }
  }

  const indexAt = (event) => { const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-i]'); return el && box.current.contains(el) ? Number(el.dataset.i) : null }
  function down(event) {
    if (event.button || event.target.closest('button')) return
    const i = indexAt(event)
    box.current.focus({ preventScroll: true })
    if (i === null) { setChosen(null); return }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = event.shiftKey && chosen ? chosen[0] : i
    setChosen([Math.min(drag.current, i), Math.max(drag.current, i)])
    if (!event.shiftKey) onSeek(words[i].at + 0.01)
  }
  function move(event) {
    if (drag.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const i = indexAt(event)
    if (i !== null) setChosen([Math.min(drag.current, i), Math.max(drag.current, i)])
  }
  function key(event) {
    if (!chosen) return
    if (event.key === 'Delete' || event.key === 'Backspace') erase(...chosen)
    else if (event.key === 'Escape') setChosen(null)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  if (!voices.length) return <p className="p-3 text-center text-sm text-muted-foreground">Pon en el montaje un vídeo o una grabación con voz.</p>
  if (!data) return <p role="status" className="p-3 text-center text-sm text-muted-foreground">Leyendo…</p>
  const missing = data.missing
  return (
    <div className="space-y-2">
      {missing.length > 0 && (
        <div className="space-y-2 rounded-lg bg-surface-elevated p-3 text-sm">
          <p>{!words.length ? 'Escucho lo que se dice y te lo enseño escrito. Al borrar una frase, el vídeo se corta solo.' : `Falta escuchar ${missing.length === 1 ? 'un archivo' : `${missing.length} archivos`}.`}</p>
          {waiting ? <p role="status" className="text-muted-foreground">Escuchando… Puedes seguir editando.</p>
            : canTranscribe() ? <button type="button" onClick={() => { const known = missing.map((id) => files.find((f) => f.id === id) ?? { id, kind: project.media[id].kind, file: { name: project.media[id].name } }); study(known, ['listen'], 'es').then(() => setTurn((n) => n + 1), (e) => setSaid(e.message)) }} className={`w-full ${PRIMARY}`}>Pasar a texto</button> : <p className="text-muted-foreground">Hace falta el programa de Windows.</p>}
        </div>
      )}
      {words.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" title="Las de más de medio segundo. Respeta el principio y el final." onClick={() => clean({ silencio: PAUSE }, 'Pausas')} className={SECONDARY}>Quitar pausas</button>
            <button type="button" title="«Eh», «o sea», «en plan»… En amarillo." onClick={() => clean({ muletillas: true }, 'Muletillas')} className={SECONDARY}>Muletillas</button>
            <button type="button" title="Lo que se dice dos veces seguidas. En rojo." onClick={() => clean({ repeticiones: true }, 'Repeticiones')} className={SECONDARY}>Repeticiones</button>
          </div>
          {chosen ? <button type="button" onClick={() => erase(...chosen)} className={`flex w-full items-center justify-center gap-1.5 ${PRIMARY}`}><Scissors className="h-4 w-4" />{chosen[0] === chosen[1] ? 'Quitar la palabra' : `Quitar ${chosen[1] - chosen[0] + 1} palabras`} (Supr)</button>
            : <p role="status" className="py-1 text-xs text-muted-foreground">{said || 'Marca palabras con el ratón y pulsa Supr.'}</p>}
          {chosen && (
            <div className="grid grid-cols-3 gap-1.5">
              <button type="button" title="Suena un pitido encima y lo dicho no se oye" onClick={() => cover(true)} className={SECONDARY}>Pitido</button>
              <button type="button" title="Se quedan en silencio, sin cortar el vídeo" onClick={() => cover(false)} className={SECONDARY}>Silenciar</button>
              <button type="button" disabled={span < 1} title="Un vídeo aparte, en vertical, solo con lo elegido" onClick={() => onShort(words[chosen[0]].at - 0.1, words[chosen[1]].at + words[chosen[1]].out - words[chosen[1]].in + 0.2)} className={SECONDARY}>Sacar corto</button>
            </div>
          )}
          <div ref={box} role="textbox" aria-readonly="true" aria-multiline="true" aria-label="Lo que se dice" tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} onKeyDown={key} className="cursor-text touch-none select-none space-y-2 rounded-lg text-[14px] leading-7 outline-none">
            {texts.map((group) => (
              <p key={group[0].w.item.id} className="border-l-2 border-border pl-2">
                {group.map(({ w, i }) => <span key={i}><span data-i={i} className={`rounded px-[3px] py-0.5 ${chosen && i >= chosen[0] && i <= chosen[1] ? 'bg-link/40' : 'hover:bg-foreground/[.08]'} ${w.tone}`}>{w.w}</span>{w.pause > 0 ? <button type="button" aria-label={`Quitar la pausa de ${Math.round(w.pause * 10) / 10} segundos`} title="Quitar esta pausa" onClick={() => hush(w)} className="mx-0.5 rounded bg-foreground/[.08] px-1 text-[10px] tabular-nums text-muted-foreground hover:bg-red-500/30 hover:text-foreground">{String(Math.round(w.pause * 10) / 10).replace('.', ',')} s</button> : ' '}</span>)}
              </p>
            ))}
          </div>
          <Follow clock={clock} words={words} box={box} />
          <p className={`!h-auto text-center text-[11px] ${QUIET} pointer-events-none`}>{words.length} palabras · {Math.round(voices.reduce((n, v) => n + lengthOf(v), 0))} s</p>
        </>
      )}
      {!words.length && !missing.length && <p className="p-3 text-center text-sm text-muted-foreground">Aquí no habla nadie.</p>}
    </div>
  )
}
