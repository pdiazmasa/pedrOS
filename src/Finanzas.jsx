import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, SECONDARY, Segmented } from './components/ui'
import Investments from './finance/Investments'
import Spending from './finance/Spending'
import { toISO } from './lib/dates'
import { fetchAll, unwrap } from './lib/db'
import { importTradeRepublic, syncInvestments } from './lib/finance'
import { useData } from './lib/useData'

const TABS = [
  { id: 'investments', label: 'Inversiones' },
  { id: 'spending', label: 'Gastos' },
]

async function load() {
  const [investments, movements, trades, transactions, subscriptions] = await Promise.all([
    unwrap(supabase.from('finance_investments').select('*').order('created_at')),
    fetchAll(() => supabase.from('finance_movements').select('*').order('date').order('id')),
    fetchAll(() => supabase.from('finance_trades').select('external_id, date, name, amount').order('date').order('external_id')),
    fetchAll(() => supabase.from('finance_transactions').select('*').order('date').order('id')),
    unwrap(supabase.from('finance_subscriptions').select('*').order('created_at')),
  ])
  return { investments, movements, trades, transactions, subscriptions }
}

let synced = false // una vez por visita

export default function Finanzas() {
  const { data, setData, reload, failed } = useData('finance', load)
  const [tab, setTab] = useState('investments')
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef(null)

  // Los valores se actualizan solos cada mañana. Si hoy no ha ocurrido, se piden al entrar.
  const latest = data?.movements.at(-1)?.date
  useEffect(() => {
    if (synced || !latest || latest >= toISO()) return
    synced = true
    syncInvestments().then(reload).catch((e) => setError(`Los valores son del último día guardado. ${e.message}`))
  }, [latest, reload])

  async function handleFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setNotice('')
    setError('')
    try {
      const { message } = await importTradeRepublic(file)
      setNotice(message)
      setTab('spending')
      await reload()
    } catch (e) {
      setError(e.message)
    } finally {
      setImporting(false)
    }
  }

  return (
    <Page>
      <PageHeader title="Finanzas">
        <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className={SECONDARY}>{importing ? 'Importando…' : 'Importar CSV'}</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} className="hidden" />
      </PageHeader>
      <div className="mb-6"><Segmented label="Sección" options={TABS} value={tab} onChange={setTab} /></div>
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>
      {notice && <p role="status" className="mb-4 text-center text-sm text-muted-foreground">{notice}</p>}

      {data && (tab === 'investments' ? <Investments {...data} /> : <Spending {...data} setData={setData} />)}
    </Page>
  )
}
