import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import PageHeader from './components/PageHeader'
import { ErrorNote, LoadError, Page, QUIET } from './components/ui'
import Investments from './finance/Investments'
import Recurring from './finance/Recurring'
import { toISO } from './lib/dates'
import { fetchAll, unwrap } from './lib/db'
import { importTradeRepublic, syncInvestments } from './lib/finance'
import { useData } from './lib/useData'

async function load() {
  const [investments, movements, trades, subscriptions] = await Promise.all([
    unwrap(supabase.from('finance_investments').select('*').order('created_at')),
    fetchAll(() => supabase.from('finance_movements').select('*').order('date').order('id')),
    fetchAll(() => supabase.from('finance_trades').select('external_id, date, name, amount').order('date').order('external_id')),
    unwrap(supabase.from('finance_subscriptions').select('*').order('created_at')),
  ])
  return { investments, movements, trades, subscriptions }
}

let synced = false // una vez por visita

export default function Finanzas() {
  const { data, setData, reload, failed } = useData('finance', load)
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
      await reload()
    } catch (e) {
      setError(e.message)
    } finally {
      setImporting(false)
    }
  }

  return (
    <Page>
      <PageHeader title="Finanzas" />
      <LoadError failed={failed} onRetry={reload} />
      <ErrorNote>{error}</ErrorNote>
      {data && (
        <div className="space-y-3">
          <Investments {...data} />
          <Recurring subscriptions={data.subscriptions} setData={setData} onError={setError} />
        </div>
      )}

      {/* Indexa se actualiza sola; Trade Republic no deja leer las compras y hay que subir su CSV. */}
      {data && (
        <div className="mt-4 text-center">
          <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className={QUIET}>{importing ? 'Importando…' : 'Subir compras de Trade Republic'}</button>
          {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
          <input ref={fileRef} type="file" accept=".csv,text/csv" aria-label="CSV de Trade Republic" onChange={handleFile} className="hidden" />
        </div>
      )}
    </Page>
  )
}
