import { useState } from 'react'
import { Sheet } from '../components/ui'
import { Toggle } from './controls'
import { FIELD, PRIMARY, SECONDARY } from './kit'

/** Elegir qué vídeo se replica y con qué tomas. `videos`: [{ id, name }]. `onRun({ ref, takes, sound, color }, onProgress)`. */
export default function ReplicaSheet({ videos, onPick, onRun, onFinish, canFinish, onClose }) {
  const [ref, setRef] = useState('')
  const [out, setOut] = useState([]) // tomas que no se usan
  const [sound, setSound] = useState(true)
  const [color, setColor] = useState(true)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const takes = videos.filter((v) => v.id !== ref && !out.includes(v.id))
  async function run() {
    setBusy(true)
    setSaid('Empezando…')
    try { setDone(await onRun({ ref, takes: takes.map((t) => t.id), sound, color }, (text, p) => setSaid(`${text} · ${Math.round(p * 100)} %`))); setSaid('') } catch (e) { console.error('Replicar:', e); setSaid(e.message) } finally { setBusy(false) }
  }
  if (done) {
    return (
      <Sheet title="Replicar un vídeo" onClose={onClose}>
        <p className="mb-4 text-sm">{done.planos === 1 ? '1 plano' : `${done.planos} planos`} de {done.tomas === 1 ? '1 toma' : `${done.tomas} tomas`}.</p>
        {canFinish && <button type="button" onClick={onFinish} className={`mb-2 w-full ${PRIMARY}`}>Copiar también textos y efectos</button>}
        <button type="button" onClick={onClose} className={`w-full ${canFinish ? SECONDARY : PRIMARY}`}>Ver el montaje</button>
      </Sheet>
    )
  }
  return (
    <Sheet title="Replicar un vídeo" onClose={busy ? () => {} : onClose}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="mb-1 block font-semibold">Vídeo que imitar</span><span className="flex gap-1.5"><select aria-label="Vídeo que imitar" value={ref} disabled={busy} onChange={(e) => setRef(e.target.value)} className={FIELD}><option value="">Elige uno…</option>{videos.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select><button type="button" disabled={busy} onClick={async () => { const id = await onPick(); if (id) setRef(id) }} className={`shrink-0 ${SECONDARY}`}>Otro archivo…</button></span></label>
        {ref && (
          <fieldset disabled={busy}>
            <legend className="mb-1 font-semibold">Tus tomas ({takes.length})</legend>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg bg-surface-elevated p-2">{videos.filter((v) => v.id !== ref).map((v) => <label key={v.id} className="flex items-center gap-2"><input type="checkbox" checked={!out.includes(v.id)} onChange={(e) => setOut((l) => (e.target.checked ? l.filter((i) => i !== v.id) : [...l, v.id]))} className="accent-[#0a84ff]" /><span className="truncate">{v.name}</span></label>)}</div>
          </fieldset>
        )}
        <Toggle label="Con su sonido y su música" checked={sound} onChange={setSound} />
        <Toggle label="Acercarse a su color" checked={color} onChange={setColor} />
        <button type="button" disabled={busy || !ref || !takes.length} onClick={run} className={`w-full ${PRIMARY}`}>{busy ? 'Trabajando…' : 'Replicar'}</button>
        <p role="status" className="min-h-5 text-center text-xs text-muted-foreground">{said}</p>
      </div>
    </Sheet>
  )
}
