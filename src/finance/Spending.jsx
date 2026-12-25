import { useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { CARD, ErrorNote, FIELD, PRIMARY, SAVE_ERROR, SECONDARY, Sheet } from '../components/ui'
import { formatMonth, formatShort, fromISO } from '../lib/dates'
import { unwrap } from '../lib/db'
import { euros } from '../lib/numbers'
import Subscriptions from './Subscriptions'
import { UNKNOWN, byMonth, categoryList, categoryOf, placeOf } from './months'

const PAGE = 30
const monthDate = (month) => fromISO(`${month}-01`)

/** Los últimos meses: enseña cuánto gastaste y sirve para elegir mes. */
function MonthPicker({ months, value, onChange }) {
  const top = Math.max(...months.map((m) => m.spent), 1)
  return (
    <div className="flex h-28 items-end gap-2" role="group" aria-label="Mes">
      {months.map((m) => (
        <button
          key={m.month}
          type="button"
          aria-pressed={m.month === value}
          aria-label={`${formatMonth(monthDate(m.month))}: ${euros(m.spent)}`}
          onClick={() => onChange(m.month)}
          className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2 text-xs"
        >
          <span className={`mx-auto w-full max-w-12 rounded-sm transition-colors ${m.month === value ? 'bg-primary' : 'bg-border hover:bg-muted-foreground'}`} style={{ height: `${Math.max(3, (m.spent / top) * 78)}%` }} />
          <span className={m.month === value ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{monthDate(m.month).toLocaleDateString('es-ES', { month: 'short' })}</span>
        </button>
      ))}
    </div>
  )
}

function CategorySheet({ transaction, categories, onPick, onClose }) {
  const [name, setName] = useState('')
  const current = categoryOf(transaction)
  return (
    <Sheet title={transaction.description} onClose={onClose}>
      <p className="-mt-3 mb-6 text-muted-foreground">{euros(transaction.amount)} · {formatShort(transaction.date)}</p>
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button key={c} type="button" aria-pressed={c === current} onClick={() => onPick(c)} className={c === current ? PRIMARY : SECONDARY}>{c}</button>
        ))}
      </div>
      <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onPick(name.trim()) }}>
        <input aria-label="Nueva categoría" placeholder="Nueva categoría" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
        <button type="submit" disabled={!name.trim()} className={`shrink-0 ${PRIMARY}`}>Crear</button>
      </form>
    </Sheet>
  )
}

export default function Spending({ transactions, subscriptions, setData }) {
  const months = useMemo(() => byMonth(transactions), [transactions])
  const categories = useMemo(() => categoryList(transactions), [transactions])
  const [picked, setPicked] = useState(null)
  const [filter, setFilter] = useState(null)
  const [shown, setShown] = useState(PAGE)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')

  const current = months.find((m) => m.month === picked) ?? months.at(-1)
  const list = useMemo(() => transactions
    .filter((t) => t.date.startsWith(current?.month) && (!filter || categoryOf(t) === filter))
    .sort((a, b) => b.date.localeCompare(a.date)), [transactions, current, filter])

  const show = (category) => { setFilter(category); setShown(PAGE) }

  async function setCategory(category) {
    // Lo mismo para lo que aún no tenga categoría y sea del mismo sitio.
    const same = transactions.filter((t) => t.id === editing.id || (categoryOf(t) === UNKNOWN && placeOf(t) === placeOf(editing)))
    const ids = new Set(same.map((t) => t.id))
    setEditing(null)
    try {
      setError('')
      await unwrap(supabase.from('finance_transactions').update({ category }).in('id', [...ids]))
      setData((d) => ({ ...d, transactions: d.transactions.map((t) => (ids.has(t.id) ? { ...t, category } : t)) }))
    } catch (e) {
      console.error('Gastos:', e)
      setError(SAVE_ERROR)
    }
  }

  return (
    <div className="space-y-3">
      <ErrorNote>{error}</ErrorNote>
      {!current ? (
        <p className="py-16 text-center text-muted-foreground">Importa el CSV de Trade Republic para ver tus gastos.</p>
      ) : (
        <>
          <section className={CARD}>
            <p className="text-sm text-muted-foreground">{formatMonth(monthDate(current.month))}</p>
            <p className="text-4xl font-semibold tabular-nums">{euros(current.spent)}</p>
            <p className="mb-6 mt-1 text-sm text-muted-foreground">Ingresos <span className="tabular-nums">{euros(current.income)}</span></p>
            <MonthPicker months={months.slice(-6)} value={current.month} onChange={(m) => { setPicked(m); show(null) }} />
          </section>

          <section className={CARD}>
            <ul className="space-y-1">
              {current.categories.map(([name, amount]) => (
                <li key={name}>
                  <button type="button" aria-pressed={filter === name} onClick={() => show(filter === name ? null : name)} className={`w-full py-2 text-left transition-opacity ${filter && filter !== name ? 'opacity-40' : ''}`}>
                    <span className="flex justify-between gap-4">
                      <span className={name === UNKNOWN ? 'text-red-500' : ''}>{name}</span>
                      <span className="tabular-nums">{euros(amount)}</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 rounded-full bg-border">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(amount / current.categories[0][1]) * 100}%` }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg bg-surface">
            <ul className="divide-y divide-border">
              {list.slice(0, shown).map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setEditing(t)} className="flex min-h-16 w-full items-center gap-4 px-4 py-2 text-left sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{t.description}</span>
                      <span className="text-sm text-muted-foreground">{formatShort(t.date)} · <span className={categoryOf(t) === UNKNOWN ? 'text-red-500' : ''}>{categoryOf(t)}</span></span>
                    </span>
                    <span className={`shrink-0 tabular-nums ${t.amount > 0 ? 'text-emerald-400' : ''}`}>{t.amount > 0 ? '+' : ''}{euros(t.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE * 2)} className="h-14 w-full border-t border-border text-link">Ver más</button>}
          </section>
        </>
      )}

      <Subscriptions subscriptions={subscriptions} setData={setData} onError={setError} />
      {editing && <CategorySheet transaction={editing} categories={categories} onPick={setCategory} onClose={() => setEditing(null)} />}
    </div>
  )
}
