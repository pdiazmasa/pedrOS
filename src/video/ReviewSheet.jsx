import { useEffect, useState } from 'react'
import { Sheet } from '../components/ui'
import { PRIMARY, SECONDARY } from './kit'
import { review } from './review'
import { minutes } from './useTime'

const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`)
/** Lo que conviene mirar antes de exportar. Al pulsar un segundo, el cabezal va allí. */
export default function ReviewSheet({ project, onSeek, onMute, onClose }) {
  const [state, setState] = useState(null) // { report } o { error }
  const [quiet, setQuiet] = useState(false)
  useEffect(() => {
    let alive = true
    review(project).then((report) => alive && setState({ report }), (e) => { console.error('Repasar:', e); if (alive) setState({ error: e.message }) })
    return () => { alive = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const r = state?.report
  const go = (t) => <button key={t} type="button" onClick={() => { onSeek(t); onClose() }} className="rounded bg-surface-elevated px-1.5 py-0.5 text-xs tabular-nums text-link hover:underline">{minutes(t)}</button>
  const shots = r && (r.sin_habla ?? r.hablado)
  const noisy = r?.suenan_bajo_la_cancion
  const list = r && [
    [`Dura ${minutes(r.duracion)}. ${count(shots.cuantos, 'plano', 'planos')}, casi siempre de ${String(shots.mediana).replace('.', ',')} s.`],
    r.cortes_en_el_golpe && [`Cortes en el golpe de la música: ${r.cortes_en_el_golpe}.`, (r.fuera_del_golpe ?? []).map((c) => c.en)],
    [r.huecos_negros.length ? `${count(r.huecos_negros.length, 'hueco negro', 'huecos negros')}.` : 'Sin huecos negros.', r.huecos_negros.map(([a]) => a)],
    [r.tomas_repetidas.length ? `${count(r.tomas_repetidas.length, 'trozo repetido', 'trozos repetidos')}.` : 'Sin trozos repetidos.', r.tomas_repetidas.map((t) => t.en[1])],
    r.horizontales_con_negro && [`${count(r.horizontales_con_negro.length, 'plano horizontal', 'planos horizontales')} con negro arriba y abajo.`, r.horizontales_con_negro.map((c) => c.en)],
    r.tomas_parecidas && [`${count(r.tomas_parecidas.length, 'grupo de tomas que enseñan', 'grupos de tomas que enseñan')} casi lo mismo.`, r.tomas_parecidas.flatMap((g) => g.map((t) => t.en))],
    r.sin_transcribir && [`Sin escuchar todavía: ${r.sin_transcribir.join(', ')}. En esos no se sabe si se habla.`],
  ].filter(Boolean)
  return (
    <Sheet title="Repasar el montaje" onClose={onClose}>
      {!state && <p role="status" className="text-sm text-muted-foreground">Mirando el montaje…</p>}
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error[0].toUpperCase() + state.error.slice(1)}.</p>}
      {list && <ul className="mb-4 space-y-3 text-sm">{list.map(([text, times = []]) => <li key={text}>{text}{times.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{[...new Set(times)].slice(0, 30).map(go)}</span>}</li>)}</ul>}
      {noisy && (
        <div className="mb-4 rounded-lg bg-surface-elevated p-3 text-sm">
          <p>{noisy.cuantos === 1 ? 'Un plano suena' : `${noisy.cuantos} planos suenan`} con el ruido de la cámara debajo de la música.</p>
          <button type="button" disabled={quiet} onClick={() => { onMute(noisy.clips); setQuiet(true) }} className={`mt-2 w-full ${SECONDARY}`}>{quiet ? 'Hecho' : 'Quitarles el sonido'}</button>
        </div>
      )}
      <button type="button" onClick={onClose} className={`w-full ${PRIMARY}`}>Cerrar</button>
    </Sheet>
  )
}
