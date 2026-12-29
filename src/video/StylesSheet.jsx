import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Sheet } from '../components/ui'
import { Toggle } from './controls'
import { FIELD, Icon, PRIMARY, Segmented } from './kit'
import { loadStyles, saveStyle, STYLES } from './styles'

/** Cómo edita el usuario: lo que Pedrito lee antes de montar. Se puede cambiar a mano. */
export default function StylesSheet({ current, onCurrent, learning, onLearning, onClose }) {
  const [all, setAll] = useState(null)
  const [open, setOpen] = useState(current ?? STYLES[0].id)
  const [state, setState] = useState('')
  useEffect(() => { loadStyles().then(setAll, (e) => setState(e.message)) }, [])
  const style = all?.find((s) => s.id === open)
  const change = (values) => { setAll((list) => list.map((s) => (s.id === open ? { ...s, ...values, dirty: true } : s))); setState('') }
  async function save() {
    try {
      for (const s of all.filter((x) => x.dirty)) await saveStyle(s)
      setAll((list) => list.map((s) => ({ ...s, dirty: false })))
      setState('Guardado')
    } catch (e) { console.error('Estilos:', e); setState('No se ha podido guardar. Comprueba la conexión.') }
  }
  return (
    <Sheet title="Así editas" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <label className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Estilo de este proyecto</span><select aria-label="Estilo de este proyecto" value={current ?? ''} onChange={(e) => { onCurrent(e.target.value || undefined); if (e.target.value) setOpen(e.target.value) }} className={`${FIELD} !w-44`}><option value="">Que elija Pedrito</option>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        <Segmented label="Estilo" options={STYLES} value={open} onChange={setOpen} />
        {style ? (
          <>
            <textarea aria-label="Guía" value={style.guide} maxLength={20000} rows={14} onChange={(e) => change({ guide: e.target.value })} placeholder="Escribe aquí cómo te gusta editar este tipo de vídeos." className={`${FIELD} !h-auto resize-y py-2 text-[13px] leading-relaxed`} />
            <section>
              <h3 className="pb-1 font-semibold">Aprendido de tus retoques</h3>
              {!style.lessons.length && <p className="text-xs text-muted-foreground">Nada todavía. Cuando retoques un montaje de Pedrito y lo exportes, lo apuntará aquí.</p>}
              <ul>{style.lessons.map((l) => <li key={l.id} className="flex items-center gap-2 border-t border-border/60 py-1.5 text-[13px]"><span className="min-w-0 flex-1">{l.text}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{l.times === 1 ? '1 vez' : `${l.times} veces`}</span><Icon icon={Trash2} label={`Quitar: ${l.text}`} title="Quitar" onClick={() => change({ lessons: style.lessons.filter((x) => x !== l) })} /></li>)}</ul>
            </section>
          </>
        ) : <p className="py-6 text-center text-muted-foreground">{state || 'Cargando…'}</p>}
        <Toggle label="Aprender de mis retoques al exportar" checked={learning} onChange={onLearning} />
        <div className="flex items-center justify-end gap-3"><span role="status" className="text-xs text-muted-foreground">{all && state}</span><button type="button" disabled={!all?.some((s) => s.dirty)} onClick={save} className={PRIMARY}>Guardar</button></div>
      </div>
    </Sheet>
  )
}
