import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Play, Square } from 'lucide-react'
import { Slider } from './controls'
import { FIELD, PRIMARY, SECONDARY } from './kit'
import { canSpeak, speak, VOICES } from './speak'

const KEY = 'editator-narrador'
const saved = () => { try { return { voice: 'alba', speed: 1, captions: false, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return { voice: 'alba', speed: 1, captions: false } } }

/** Escribir y que lo lea una voz. `onDone(resultado, { captions })`: lo pone en el montaje. `text`: con qué empieza. */
export default function SpeakPanel({ folder, text: first = '', short = false, onDone }) {
  const [text, setText] = useState(first)
  const [how, setHow] = useState(saved)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [trying, setTrying] = useState(false)
  const player = useRef(null)
  const hush = () => { player.current?.pause(); player.current = null; setTrying(false) }
  useEffect(() => () => player.current?.pause(), [])
  const change = (values) => setHow((h) => { const next = { ...h, ...values }; localStorage.setItem(KEY, JSON.stringify(next)); return next })
  async function run(work) {
    setBusy(true)
    setSaid('')
    try { await work() } catch (e) { console.error('Voz:', e); setSaid(e.message) } finally { setBusy(false) }
  }
  const sample = () => run(async () => {
    hush()
    const { data } = await speak(text.trim().slice(0, 160) || 'Hola. Así suena mi voz cuando leo tus textos.', how, null, setSaid)
    const url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
    player.current = Object.assign(new Audio(url), { onended: hush })
    setTrying(true)
    setSaid('')
    await player.current.play()
  })
  const make = () => run(async () => { hush(); const made = await speak(text, how, folder, setSaid); await onDone(made, how); setSaid('Puesto en el montaje.') })
  if (!canSpeak) return <p className="p-3 text-center text-sm text-muted-foreground">Para esto hace falta la última versión del programa de Windows. Ciérralo y vuelve a abrirlo.</p>
  return (
    <div className="space-y-2.5">
      {!short && <textarea aria-label="Texto que leer" rows={6} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} placeholder="Escribe o pega aquí lo que quieres que se lea…" className={`${FIELD} !h-auto resize-y py-2 leading-relaxed`} />}
      <div className="flex gap-1.5">
        <select aria-label="Voz del narrador" value={how.voice} onChange={(e) => { hush(); change({ voice: e.target.value }) }} className={FIELD}>
          <optgroup label="Mujer">{VOICES.filter((v) => v.woman).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
          <optgroup label="Hombre">{VOICES.filter((v) => !v.woman).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
        </select>
        <button type="button" disabled={busy} onClick={trying ? hush : sample} className={`flex shrink-0 items-center gap-1.5 ${SECONDARY}`}>{trying ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}{trying ? 'Parar' : 'Probar'}</button>
      </div>
      <Slider label="Velocidad" value={how.speed} min={0.7} max={1.5} step={0.05} scale={1} digits={2} rest={1} suffix="×" onChange={(speed) => change({ speed })} />
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={how.captions} onChange={(e) => change({ captions: e.target.checked })} className="accent-[#0a84ff]" />Poner también los subtítulos</label>
      <button type="button" disabled={busy || !text.trim()} onClick={make} className={`flex w-full items-center justify-center gap-1.5 ${PRIMARY}`}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}Leer en voz alta</button>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">{said || (short ? '' : 'La primera vez se baja la voz (130 MB). Después funciona sin internet.')}</p>
    </div>
  )
}
