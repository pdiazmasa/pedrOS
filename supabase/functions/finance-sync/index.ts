// Finanzas automáticas.
//   Valor diario     POST {"action":"sync"}. Lo llama el cron cada mañana (x-cron-secret) o el botón
//                    Actualizar (sesión). Lee Indexa (secreto INDEXA_TOKEN) y calcula Trade Republic.
//   Compras          POST con el CSV de Trade Republic como cuerpo (Content-Type text/csv). Solo se
//                    guardan las compras y ventas; el resto del archivo se ignora.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Papa from 'npm:papaparse@5.5.3'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/** Error cuyo mensaje se puede enseñar al usuario. */
class UserError extends Error {
  constructor(message: string, public code = 'error', public status = 400) { super(message) }
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const INDEXA = Deno.env.get('INDEXA_URL') ?? 'https://api.indexacapital.com'
const PRICES = Deno.env.get('PRICES_URL') ?? 'https://www.ls-tc.de'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as Row[]
}

const round = (n: number) => Math.round(n * 100) / 100

// ── Quién llama ─────────────────────────────────────────────────

async function authorize(req: Request): Promise<string> {
  const [settings] = await rows(admin.from('finance_settings').select('user_id, import_key').eq('id', 1))
  if (!settings) throw new UserError('Falta la configuración de Finanzas.', 'config', 500)

  const cron = req.headers.get('x-cron-secret')
  if (cron) {
    const [config] = await rows(admin.from('push_config').select('cron_secret').eq('id', 1))
    if (config && cron === config.cron_secret) return settings.user_id
  }
  const key = req.headers.get('x-import-key')
  if (key && key === settings.import_key) return settings.user_id

  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data } = await admin.auth.getUser(token)
  if (data?.user && data.user.id === settings.user_id) return settings.user_id
  throw new UserError('No autorizado', 'auth', 401)
}

// ── Indexa Capital ──────────────────────────────────────────────

async function indexaGet(path: string) {
  const response = await fetch(INDEXA + path, { headers: { 'X-AUTH-TOKEN': Deno.env.get('INDEXA_TOKEN')!, Accept: 'application/json' } })
  if (response.status === 401 || response.status === 403) throw new UserError('Indexa ha rechazado el token. Genera uno nuevo.', 'token')
  if (!response.ok) throw new UserError(`Indexa no responde (${response.status}).`, 'indexa', 502)
  return await response.json()
}

/** "20261224" o "2026-12-24" → "2026-12-24" */
function isoDay(raw: string) {
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  return digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}` : null
}

async function findInvestment(userId: string, source: string, isOnly: boolean) {
  const all = await rows(admin.from('finance_investments').select('*').eq('user_id', userId))
  const linked = all.find((i) => i.source === source)
  if (linked) return linked.id

  const existing = isOnly && all.find((i) => !i.source && /indexa/i.test(i.name))
  if (existing) {
    await rows(admin.from('finance_investments').update({ source }).eq('id', existing.id).select())
    return existing.id
  }
  const [created] = await rows(admin.from('finance_investments')
    .insert({ user_id: userId, name: isOnly ? 'Indexa' : `Indexa ${source.split(':')[1]}`, color: '#3b82f6', source }).select())
  return created.id
}

async function syncIndexa(userId: string) {
  if (!Deno.env.get('INDEXA_TOKEN')) throw new UserError('Indexa aún no está conectada.', 'no-token')

  const me = await indexaGet('/users/me')
  const accounts: Row[] = me.accounts ?? []
  if (!accounts.length) throw new UserError('Indexa no devuelve ninguna cuenta.', 'indexa', 502)

  let added = 0
  let lastDate = ''
  for (const account of accounts) {
    const performance = await indexaGet(`/accounts/${account.account_number}/performance`)
    const result: Row = performance.return ?? {}
    const daily = Object.entries(result.total_amounts ?? {})
      .map(([day, value]) => ({ date: isoDay(day), value: Number(value) }))
      .filter((d): d is { date: string; value: number } => d.date !== null && Number.isFinite(d.value) && d.value > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
    if (!daily.length) continue

    const investmentId = await findInvestment(userId, `indexa:${account.account_number}`, accounts.length === 1)
    const [latest] = await rows(admin.from('finance_movements').select('date')
      .eq('investment_id', investmentId).order('date', { ascending: false }).limit(1))

    // Solo días nuevos: lo ya guardado (incluidas tus aportaciones) no se toca.
    const last = daily.at(-1)!
    // Aportado = entradas − salidas. Si no cuadra con valor − ganancia, se usa esto último.
    const derived = Number.isFinite(Number(result.pl)) && result.pl !== null ? round(last.value - Number(result.pl)) : null
    const net = Number(result.inflows) - Number(result.outflows)
    const invested = Number.isFinite(net) && (derived === null || Math.abs(net - derived) < 5) ? round(net) : derived
    const fresh = daily.filter((d) => !latest || d.date > latest.date).map((d) => ({
      user_id: userId, investment_id: investmentId, date: d.date, type: 'actualizacion_valor',
      amount: 0, new_total_value: round(d.value), total_aportado: d === last ? invested : null,
    }))
    for (let i = 0; i < fresh.length; i += 500) {
      await rows(admin.from('finance_movements')
        .upsert(fresh.slice(i, i + 500), { onConflict: 'investment_id,date', ignoreDuplicates: true }).select('id'))
    }
    if (!fresh.length && invested !== null) {
      await rows(admin.from('finance_movements').update({ total_aportado: invested })
        .eq('investment_id', investmentId).eq('date', last.date).eq('type', 'actualizacion_valor').select('id'))
    }
    added += fresh.length
    if (last.date > lastDate) lastDate = last.date
  }
  return { added, lastDate }
}

// ── Trade Republic ──────────────────────────────────────────────

/** Admite "1234.56", "1.234,56" y "1,234.56". */
function parseAmount(raw: unknown) {
  let text = String(raw ?? '').replace(/[^\d.,-]/g, '')
  if (!text) return 0
  if (text.lastIndexOf(',') > text.lastIndexOf('.')) text = text.replace(/\./g, '').replace(',', '.')
  else text = text.replace(/,/g, '')
  return Number(text)
}

function parseDay(row: Row) {
  const raw = String(row.date || row.datetime || '').trim()
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return iso[0]
  const local = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/)
  return local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : null
}

function parseTradeRepublic(text: string) {
  const { data, meta } = Papa.parse(text.replace(/^\uFEFF/, ''), {
    header: true, skipEmptyLines: true, transformHeader: (h: string) => h.trim().toLowerCase(),
  }) as { data: Row[]; meta: { fields?: string[] } }
  const missing = ['date', 'category', 'type', 'symbol', 'shares', 'amount', 'transaction_id'].filter((c) => !meta.fields?.includes(c))
  if (missing.length) throw new UserError(`El archivo no es el CSV de transacciones de Trade Republic (falta: ${missing.join(', ')}).`, 'format')

  const trades = new Map<string, Row>()
  for (const row of data) {
    const id = String(row.transaction_id ?? '').trim()
    const date = parseDay(row)
    const amount = round(parseAmount(row.amount) + parseAmount(row.fee) + parseAmount(row.tax))
    // Los dividendos también llevan participaciones, pero no cambian las que tienes.
    const isTrade = String(row.category).trim().toUpperCase() !== 'CASH' && parseAmount(row.shares)
    if (!id || !date || !Number.isFinite(amount) || !isTrade) continue
    trades.set(id, { external_id: id, date, isin: String(row.symbol).trim(), name: String(row.name ?? '').replace(/\s+/g, ' ').trim(), shares: Number(row.shares), amount })
  }
  return [...trades.values()]
}

async function importTradeRepublic(userId: string, text: string) {
  const trades = parseTradeRepublic(text)
  const known = new Set((await rows(admin.from('finance_trades').select('external_id').eq('user_id', userId))).map((t) => t.external_id))
  const fresh = trades.filter((t) => !known.has(t.external_id))
  if (fresh.length) {
    await rows(admin.from('finance_trades').upsert(fresh.map((t) => ({ user_id: userId, ...t })), { onConflict: 'user_id,external_id' }).select('external_id'))
    await syncTradeRepublic(userId, true)
  }
  return fresh.length
}

/** Precio de cierre diario en euros en Lang & Schwarz, una bolsa con la que trabaja Trade Republic. */
async function priceHistory(isin: string): Promise<[string, number][]> {
  const get = async (path: string) => {
    const response = await fetch(PRICES + path, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!response.ok) throw new UserError('No se han podido leer los precios de hoy.', 'prices', 502)
    return await response.json()
  }
  const found: Row[] = await get(`/_rpc/json/.lstc/instrument/search/main?q=${encodeURIComponent(isin)}&localeId=2`)
  const instrument = found.find((f) => f.isin === isin)
  if (!instrument) throw new UserError(`No hay precio para ${isin}.`, 'prices', 502)
  const chart = await get(`/_rpc/json/instrument/chart/dataForInstrument?instrumentId=${instrument.instrumentId}&series=history&type=mini&localeId=2`)
  const points: [number, number][] = chart?.series?.history?.data ?? []
  if (!points.length) throw new UserError(`No hay precio para ${isin}.`, 'prices', 502)
  return points.map(([time, price]) => [new Date(time).toISOString().slice(0, 10), Number(price)])
}

/** Valor de las inversiones de Trade Republic: participaciones de cada día por su precio. */
async function syncTradeRepublic(userId: string, full = false) {
  const trades = await rows(admin.from('finance_trades').select('date, isin, shares, amount').eq('user_id', userId).order('date'))
  if (!trades.length) return
  const investments = await rows(admin.from('finance_investments').select('*').eq('user_id', userId))
  let investment = investments.find((i) => i.source === 'traderepublic') ?? investments.find((i) => !i.source && /trade republic/i.test(i.name))
  if (!investment) {
    [investment] = await rows(admin.from('finance_investments').insert({ user_id: userId, name: 'Trade Republic', color: '#10b981', source: 'traderepublic' }).select())
  } else if (!investment.source) {
    full = true // primera vez: se calcula desde la primera compra
    await rows(admin.from('finance_investments').update({ source: 'traderepublic' }).eq('id', investment.id).select())
  }

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const start = full ? trades[0].date : new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)
  const isins = [...new Set(trades.map((t) => t.isin))]
  // Lo que ya vendiste antes del periodo no necesita precio.
  const needed = isins.filter((isin) => {
    const own = trades.filter((t) => t.isin === isin)
    return own.some((t) => t.date >= start) || Math.abs(own.reduce((sum, t) => sum + Number(t.shares), 0)) > 1e-6
  })
  const prices = new Map(await Promise.all(needed.map(async (isin) => [isin, await priceHistory(isin)] as const)))

  const output: Row[] = []
  for (let time = Date.parse(start); ; time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10)
    if (date > today) break
    const past = trades.filter((t) => t.date <= date)
    if (!past.length) continue
    let value = 0
    for (const [isin, history] of prices) {
      const shares = past.reduce((sum, t) => (t.isin === isin ? sum + Number(t.shares) : sum), 0)
      if (Math.abs(shares) < 1e-6) continue
      const price = history.findLast(([day]) => day <= date)?.[1]
      if (price) value += shares * price
    }
    // Aportado = lo que costaron las participaciones que aún tienes, como en la app de Trade Republic.
    const held = new Map<string, { shares: number; cost: number }>()
    for (const t of past) {
      const h = held.get(t.isin) ?? { shares: 0, cost: 0 }
      const shares = Number(t.shares)
      h.cost = shares > 0 ? h.cost - Number(t.amount) : h.shares > 0 ? Math.max(0, h.cost * (1 + shares / h.shares)) : 0
      h.shares += shares
      held.set(t.isin, h)
    }
    const invested = [...held.values()].reduce((sum, h) => sum + h.cost, 0)
    output.push({ user_id: userId, investment_id: investment!.id, date, type: 'actualizacion_valor', amount: 0, new_total_value: round(value), total_aportado: round(invested) })
  }
  for (let i = 0; i < output.length; i += 500) {
    await rows(admin.from('finance_movements').upsert(output.slice(i, i + 500), { onConflict: 'investment_id,date' }).select('id'))
  }
}

// ── Entrada ─────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const userId = await authorize(req)
    const body = await req.text()

    if (body.trimStart().startsWith('{')) {
      const { action } = JSON.parse(body)
      if (action === 'sync') {
        // Cada fuente va por su lado: si falla una, la otra se actualiza igual.
        const [indexa, trade] = await Promise.allSettled([syncIndexa(userId), syncTradeRepublic(userId)])
        if (indexa.status === 'rejected') throw indexa.reason
        if (trade.status === 'rejected') throw trade.reason
        return json(indexa.value)
      }
      throw new UserError('Acción desconocida')
    }
    const added = await importTradeRepublic(userId, body)
    return json({ added, message: added ? `${added} ${added === 1 ? 'compra nueva' : 'compras nuevas'}` : 'No hay compras nuevas' })
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message, code: e.code, message: e.message }, e.status)
    console.error('finance-sync', e)
    return json({ error: 'Error interno', code: 'internal', message: 'Error interno' }, 500)
  }
})
