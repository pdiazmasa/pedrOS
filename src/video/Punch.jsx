import { useState } from 'react'
import { Group, Slider } from './controls'
import { calmDown, hitsIn, mainMusic, punch, PUNCHES, WHEN } from './hits'
import { PRIMARY, SECONDARY, Segmented } from './kit'

/** Que un título, una foto o un clip se mueva en los golpes de la canción. */
export default function Punch({ project, item, list, edit }) {
  const [effect, setEffect] = useState(list === 'texts' ? 'crecer' : 'latido')
  const [when, setWhen] = useState('fuertes')
  const [force, setForce] = useState({ crecer: 1.2, latido: list === 'clips' ? 1.07 : 1.15, sacudida: 4 })
  const [said, setSaid] = useState('')
  if (!mainMusic(project)) return null
  const moved = ['size', 'zoom', 'angle'].some((p) => item.keys?.[p])
  async function apply() {
    setSaid('Escuchando la canción…')
    try {
      const times = await hitsIn(project, item.id, when)
      edit((p) => punch(p, item.id, times, effect, force[effect]))
      setSaid(times.length === 1 ? 'Puesto en 1 golpe.' : `Puesto en ${times.length} golpes.`)
    } catch (e) { console.error('Al golpe:', e); setSaid(e.message) }
  }
  return (
    <Group title="Al golpe de la música">
      <div className="space-y-2">
        <Segmented label="Qué hace" options={PUNCHES} value={effect} onChange={setEffect} />
        <Segmented label="En qué golpes" options={WHEN} value={when} onChange={setWhen} />
        {effect === 'sacudida'
          ? <Slider label="Cuánto gira" value={force.sacudida} rest={4} min={1} max={20} step={0.5} scale={1} digits={1} suffix="°" onChange={(v) => setForce({ ...force, sacudida: v })} />
          : <Slider label={effect === 'crecer' ? 'Crece en cada golpe' : 'Fuerza'} value={force[effect] - 1} min={0.02} max={0.8} step={0.01} onChange={(v) => setForce({ ...force, [effect]: 1 + v })} />}
        <div className="flex gap-2">
          <button type="button" onClick={apply} className={`flex-1 ${PRIMARY}`}>Aplicar</button>
          {moved && <button type="button" onClick={() => { edit((p) => calmDown(p, item.id)); setSaid('') }} className={SECONDARY}>Quitar</button>}
        </div>
        {said && <p role="status" className="text-xs text-muted-foreground">{said}</p>}
      </div>
    </Group>
  )
}
