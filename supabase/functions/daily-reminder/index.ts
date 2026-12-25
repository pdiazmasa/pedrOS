// Avisos al móvil.
//   { action: "key" }    Un usuario con sesión pide la clave pública para suscribirse.
//   { action: "night" }  Cada noche: lo que falta (lectura, proteína, entreno). Si no falta nada, no avisa.
//   { action: "week" }   Los domingos: resumen de la semana.
// Las dos últimas las llama el cron (cabecera x-cron-secret). Con { dry: true } no envían nada.
// Las claves VAPID se generan solas la primera vez y se guardan en push_config,
// una tabla sin políticas RLS: solo la lee esta función.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const url = Deno.env.get('SUPABASE_URL')!
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function getConfig() {
  const { data, error } = await admin.from('push_config').select('*').eq('id', 1).single()
  if (error) throw error
  if (data.vapid_public) return data

  const keys = webpush.generateVAPIDKeys()
  await admin.from('push_config')
    .update({ vapid_public: keys.publicKey, vapid_private: keys.privateKey })
    .eq('id', 1).is('vapid_public', null)
  // Se vuelve a leer: si dos llamadas coinciden, vale la primera que escribió.
  const again = await admin.from('push_config').select('*').eq('id', 1).single()
  if (again.error) throw again.error
  return again.data
}

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
type Message = { title: string; body?: string; url: string }

const DAY = 86400000
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10)
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length
const number = (n: number, decimals = 0) => n.toLocaleString('es-ES', { maximumFractionDigits: decimals })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as Row[]
}
const table = (name: string, columns: string, user: string, dateColumn: string, from: string) =>
  rows(admin.from(name).select(columns).eq('user_id', user).gte(dateColumn, from))

/** Igual que en src/lib/energy.js y src/lib/food.js. */
const proteinTarget = (weight: number) => Math.round((weight * 1.8) / 10) * 10
const powderGrams = (missing: number) => Math.min(60, Math.round(missing / 0.86 / 5) * 5)

export function nightMessage(today: string, data: { bible: Row[]; days: Row[]; meals: Row[]; sessions: Row[] }): Message | null {
  const unread = !data.bible.some((r) => r.read_on === today)
  const weights = data.days.filter((d) => d.weight_kg != null).sort((a, b) => a.log_date.localeCompare(b.log_date))
  const eaten = data.meals.filter((m) => m.log_date === today)
  // Sin comidas apuntadas no se sabe cuánta proteína falta.
  const grams = weights.length && eaten.length
    ? powderGrams(proteinTarget(Number(weights.at(-1)!.weight_kg)) - eaten.reduce((sum, m) => sum + m.protein_g, 0)) : 0
  const todo = [
    grams >= 10 && `${grams} g de polvo`,
    !data.sessions.some((s) => s.session_date === today) && data.days.find((d) => d.log_date === today)?.went_gym == null && 'apuntar el entreno',
  ].filter(Boolean) as string[]

  const list = todo.join(' y ')
  if (unread) return { title: 'Toca leer la Biblia', body: list && `También: ${list}`, url: '/biblia' }
  if (list) return { title: list[0].toUpperCase() + list.slice(1), url: `/?registro=${today}` }
  return null
}

export function weekMessage(today: string, data: { bible: Row[]; days: Row[]; meals: Row[]; sessions: Row[]; goal?: Row }): Message | null {
  const monday = addDays(today, -6)
  const average = (from: string, to: string) => {
    const list = data.days.filter((d) => d.weight_kg != null && d.log_date >= from && d.log_date <= to).map((d) => Number(d.weight_kg))
    return list.length >= 2 ? mean(list) : null
  }
  const [now, before, older] = [0, 7, 14].map((back) => average(addDays(monday, -back), addDays(today, -back)))
  const change = now !== null && before !== null ? now - before : null

  const byDay = new Map<string, number>()
  for (const m of data.meals) if (m.log_date >= monday) byDay.set(m.log_date, (byDay.get(m.log_date) ?? 0) + m.protein_g)
  const workouts = data.sessions.filter((s) => s.session_date >= monday).length
  const readings = data.bible.filter((r) => r.read_on >= monday).length
  if (now === null && !byDay.size && !workouts && !readings) return null

  let advice = ''
  if (change !== null && now !== null) {
    if (data.goal && now <= data.goal.weight) advice = 'Has llegado a tu objetivo.'
    else if (change < -0.01 * now) advice = older === null ? 'Al principio se baja más rápido: es normal.' : 'Bajas muy rápido: come unas 200 kcal más.'
    else if (change <= -0.15) advice = 'Vas bien: sigue igual.'
    else if (older !== null && now - older > -0.2) advice = 'Dos semanas sin bajar: come unas 150 kcal menos.'
    else advice = 'El peso casi no se ha movido: dale otra semana.'
  }
  const facts = [
    plural(workouts, 'entreno', 'entrenos'),
    byDay.size > 0 && `${number(mean([...byDay.values()]))} g de proteína al día`,
    readings > 0 && plural(readings, 'lectura', 'lecturas'),
  ].filter(Boolean).join(' · ')
  const sign = change !== null && change > 0 ? '+' : ''
  return { title: change === null ? 'Tu semana' : `Tu semana: ${sign}${number(change, 1)} kg`, body: [facts, advice].filter(Boolean).join('\n'), url: '/salud' }
}

async function buildFor(user: string, action: string, today: string) {
  const from = addDays(today, -28)
  const [bible, days, meals, sessions] = await Promise.all([
    table('bible_readings', 'read_on', user, 'read_on', from),
    table('daily_log', 'log_date, weight_kg, went_gym', user, 'log_date', from),
    table('meals', 'log_date, protein_g', user, 'log_date', addDays(today, -7)),
    table('gym_sessions', 'session_date', user, 'session_date', addDays(today, -7)),
  ])
  if (action === 'night') return nightMessage(today, { bible, days, meals, sessions })
  const { data } = await admin.auth.admin.getUserById(user)
  return weekMessage(today, { bible, days, meals, sessions, goal: data.user?.user_metadata?.weight_goal })
}

async function sendAll(config: Row, action: string, dry: boolean) {
  webpush.setVapidDetails('https://github.com/pdiazmasa/pedrOS', config.vapid_public, config.vapid_private)
  const subscriptions = await rows(admin.from('push_subscriptions').select('*'))
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })

  const messages = new Map<string, Message | null>()
  for (const user of new Set(subscriptions.map((s) => s.user_id as string))) messages.set(user, await buildFor(user, action, today))
  if (dry) return { messages: [...messages.values()] }

  let sent = 0
  await Promise.all(subscriptions.map(async (s) => {
    const message = messages.get(s.user_id)
    if (!message) return
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...message, tag: action }), { TTL: 7200, urgency: 'high' })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      console.error('push', status, (e as Error).message)
      // El dispositivo ya no existe o desactivó el aviso.
      if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
    }
  }))
  return { sent, total: subscriptions.length }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action, dry } = await req.json().catch(() => ({}))

    if (action === 'key') {
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return json({ error: 'No autorizado' }, 401)
      return json({ publicKey: (await getConfig()).vapid_public })
    }
    if (action === 'night' || action === 'week') {
      const config = await getConfig()
      if (req.headers.get('x-cron-secret') !== config.cron_secret) return json({ error: 'No autorizado' }, 401)
      return json(await sendAll(config, action, dry === true))
    }
    return json({ error: 'Acción desconocida' }, 400)
  } catch (e) {
    console.error('daily-reminder', e)
    return json({ error: 'Error interno' }, 500)
  }
})
