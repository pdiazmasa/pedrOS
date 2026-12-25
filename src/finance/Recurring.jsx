import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { FIELD, Fold, PRIMARY, SAVE_ERROR, Segmented } from '../components/ui'
import { unwrap, userId } from '../lib/db'
import { euros, parseNumber } from '../lib/numbers'

const CYCLES = [{ id: 'monthly', label: 'Al mes' }, { id: 'yearly', label: 'Al año' }]
const monthly = (s) => Number(s.cost) / (s.cycle === 'yearly' ? 12 : 1)

/** Gastos que se repiten, apuntados a mano. */
export default function Recurring({ subscriptions, setData, onError }) {
  const [name, setName] = useState('')
  const [cost, setCost] = useState('')
  const [cycle, setCycle] = useState('monthly')
  const amount = parseNumber(cost)
  const sorted = [...subscriptions].sort((a, b) => monthly(b) - monthly(a))
  const valid = name.trim() && amount > 0

  async function attempt(action) {
    try {
      onError('')
      await action()
    } catch (e) {
      console.error('Gastos fijos:', e)
      onError(SAVE_ERROR)
      window.scrollTo(0, 0)
    }
  }

  const add = (event) => {
    event.preventDefault()
    attempt(async () => {
      const row = await unwrap(supabase.from('finance_subscriptions').insert({ user_id: await userId(), name: name.trim(), cost: amount, cycle }).select().single())
      setData((d) => ({ ...d, subscriptions: [...d.subscriptions, row] }))
      setName('')
      setCost('')
    })
  }
  const remove = (s) => window.confirm(`¿Quitar ${s.name}?`) && attempt(async () => {
    await unwrap(supabase.from('finance_subscriptions').delete().eq('id', s.id))
    setData((d) => ({ ...d, subscriptions: d.subscriptions.filter((x) => x.id !== s.id) }))
  })

  return (
    <Fold title="Gastos fijos" detail={subscriptions.length ? `${euros(subscriptions.reduce((sum, s) => sum + monthly(s), 0))} al mes` : ''}>
      <ul className="divide-y divide-border">
        {sorted.map((s) => (
          <li key={s.id} className="flex min-h-12 items-center gap-3">
            <span className="flex-1">{s.name}</span>
            <span className="text-sm tabular-nums text-muted-foreground">{euros(s.cost)} {s.cycle === 'yearly' ? 'al año' : 'al mes'}</span>
            <button type="button" aria-label={`Quitar ${s.name}`} onClick={() => remove(s)} className="-mr-2 p-2 text-muted-foreground hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-4 space-y-2">
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <input aria-label="Nombre" placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
          <input aria-label="Precio" placeholder="€" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className={FIELD} />
        </div>
        <Segmented label="Cada cuánto" options={CYCLES} value={cycle} onChange={setCycle} />
        <button type="submit" disabled={!valid} className={`w-full ${PRIMARY}`}>Añadir</button>
      </form>
    </Fold>
  )
}
