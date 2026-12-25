// Copia de seguridad de tus datos en un archivo JSON.
//   { action: "save" }  La llama el cron cada domingo (x-cron-secret): guarda el archivo en el
//                       almacén privado `backups` y deja solo los 8 últimos.
//   { action: "get" }   Con sesión: devuelve una copia recién hecha, para descargarla.
// Las fotos no van dentro: siguen en su propio almacén privado.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const KEEP = 8
// Todo lo tuyo. Fuera quedan las claves (push_config, finance_settings) y los dispositivos.
const TABLES = [
  'bible_readings', 'books', 'chronopath_data', 'daily_log', 'finance_investments', 'finance_movements', 'finance_subscriptions', 'finance_trades',
  'gym_routines', 'gym_sessions', 'gym_sets', 'meals', 'media_items',
  // De versiones anteriores
  'calendars', 'events', 'finance_category_rules', 'finance_history', 'finance_transactions', 'gym_logs', 'notes', 'trellos_boards', 'trellos_cards', 'trellos_columns',
]
const MISSING = ['42P01', 'PGRST205'] // la tabla ya no existe

async function dump(user: string) {
  const tables: Record<string, unknown[]> = {}
  for (const name of TABLES) {
    const all: unknown[] = []
    for (let from = 0; ; from += 1000) {
      // Sin un orden fijo, las páginas podrían repetir o saltarse filas.
      const order = name === 'daily_log' ? 'log_date' : name === 'bible_readings' ? 'reading_id' : name === 'gym_routines' ? 'routine' : name === 'finance_trades' ? 'external_id' : 'id'
      const { data, error } = await admin.from(name).select('*').eq('user_id', user).order(order).range(from, from + 999)
      if (error && MISSING.includes(error.code)) break
      if (error) throw new Error(`${name}: ${error.message}`)
      all.push(...data)
      if (data.length < 1000) break
    }
    if (all.length) tables[name] = all
  }
  const { data } = await admin.auth.admin.getUserById(user)
  return { app: 'pedrOS', created_at: new Date().toISOString(), settings: { weight_goal: data.user?.user_metadata?.weight_goal ?? null }, tables }
}

const count = (copy: { tables: Record<string, unknown[]> }) => Object.fromEntries(Object.entries(copy.tables).map(([name, list]) => [name, list.length]))

async function save(user: string) {
  const bucket = admin.storage.from('backups')
  const copy = await dump(user)
  const path = `${user}/${copy.created_at.slice(0, 10)}.json`
  const { error } = await bucket.upload(path, JSON.stringify(copy), { contentType: 'application/json', upsert: true })
  if (error) throw error
  const { data: files, error: listError } = await bucket.list(user, { limit: 100, sortBy: { column: 'name', order: 'desc' } })
  if (listError) throw listError
  const old = files.slice(KEEP).map((f) => `${user}/${f.name}`)
  if (old.length) await bucket.remove(old)
  return { kept: Math.min(files.length, KEEP), rows: count(copy) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action } = await req.json().catch(() => ({}))
    if (action === 'save') {
      const { data: config } = await admin.from('push_config').select('cron_secret').eq('id', 1).single()
      if (!config || req.headers.get('x-cron-secret') !== config.cron_secret) return json({ error: 'No autorizado' }, 401)
      const { data, error } = await admin.auth.admin.listUsers()
      if (error) throw error
      const results = []
      for (const user of data.users) results.push(await save(user.id))
      return json(results)
    }
    if (action === 'get') {
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return json({ error: 'No autorizado' }, 401)
      return json(await dump(data.user.id))
    }
    return json({ error: 'Acción desconocida' }, 400)
  } catch (e) {
    console.error('backup', e)
    return json({ error: 'Error interno' }, 500)
  }
})
